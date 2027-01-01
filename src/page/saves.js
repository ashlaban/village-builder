// @sys page/saves: saves in the browser (VB-214): one auto slot and each archipelago's three by hand, in IndexedDB, named by their build
// ---- saves ----
// A page save is {build, savedAt, label, land, watching, save: Sim.save(st)}, as gzipped JSON; watching: the player chose Watch only
// (page/choose), else a game with nobody played asks whom to play when it is loaded. An archipelago (scenario, seed and size) has three
// slots written by hand, 1 to 3. There is one auto slot for them all, written when the page is hidden: a new game's first takes the place
// of the last game's (Kim, 30 Dec 2026). A slot is overwritten in place and no older save is kept.
// The database keeps each slot's line (`saves`) apart from its bytes (`blobs`), so a list never reads the bytes.
const BUILD = '__BUILD_ID__',
  SAVE_SLOTS = ['auto', '1', '2', '3'];
// The options a planned or an editor's land was made with (w.made) tell its archipelago from another of its seed and size: a short sum of them.
const madeKey = (made) =>
  made
    ? `-${[...JSON.stringify(made)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`
    : '';
const archOf = (s) => `${s.scenario}-${s.w.seed}-${s.w.COLS}x${s.w.ROWS}${madeKey(s.w.made)}`;
const sizeKey = (cols, rows) => Object.keys(SIZES).find((k) => SIZES[k][0] === cols && SIZES[k][1] === rows);
// The islands, the coast and the goods a world was asked for with, as build takes them (page/loader).
const askedLand = (made) => ({
  isles: !!(made && made.isles),
  coast: (made && made.coast) || '',
  goods: (made && made.goods) || '',
  gap: (made && made.isles && made.isles.gap) || 0,
});
// The size of SIZES a world was asked for at, whatever its islands, their distance, coast and goods; none for an editor's own land.
const sizeOf = (w) =>
  !w.made
    ? sizeKey(w.COLS, w.ROWS)
    : Object.keys(SIZES).find((k) => JSON.stringify(w.made) === JSON.stringify(sizeOpt(k, askedLand(w.made))));
const SIZE_NAMES = { t: 'tiny', s: 'small', m: 'medium', l: 'large' };
function saveLabel(s) {
  const c = Sim.cal(s.t),
    pl = s.player ? `, playing ${Sim.fullName(s.pawns[s.player.pawn])}` : '';
  return (
    `${s.w.name} (${s.scenario}, seed ${s.w.seed}, ${SIZE_NAMES[sizeOf(s.w)] || `${s.w.COLS} by ${s.w.ROWS}`}): ` +
    `year ${Sim.shownYearOf(c.year, c.doy)}, ${Sim.SEASONS[c.season]}${pl}`
  );
}
// A save of any build whose format this one reads can be loaded (Kim, 30 Dec 2026; until then only this build's own). A save lies on its
// island as this build raises it from the seed, so it carries a short sum of the land as raised: on another land it is refused (page/loader).
// A slot's line of before says no format: its save is read, and refused then if it must be.
const READS = VB['sim/saves'].READS;
const opens = (l) => l.format === undefined || READS.includes(l.format);
const landSum = (wd) => VB['sim/rests'].finish(landSumSteps(wd));
function* landSumSteps(wd) {
  let h = 7;
  for (const a of [wd.elev, wd.water, wd.region]) {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < b.length; i++) {
      h = Math.imul(h ^ b[i], 16777619) >>> 0;
      if (i % 65536 === 65535) yield;
    }
  }
  return h;
}
const gzip = (texts) => new Response(new Blob(texts).stream().pipeThrough(new CompressionStream('gzip'))).blob();
const gunzip = (blob) => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
// A save written out: what storeSave keeps of it and its JSON, in `texts`, strings and Blobs to be joined. It may rest on the way
// (sim/rests), while the game stands still (autosaveDue).
function* saveTexts(s) {
  const savedAt = Date.now(),
    label = saveLabel(s),
    save = yield* Sim.saveSteps(s),
    texts = [''];
  const land = yield* landSumSteps(s.w);
  yield* jsonSteps({ build: BUILD, savedAt, label, land, watching, save }, JSON_DEEP, texts);
  return { savedAt, label, format: save.format, texts };
}
// JSON.stringify(v) added to texts, with a rest after each part: an object's values down to `deep` objects in, a list's a few at a time.
const JSON_DEEP = 5,
  JSON_FEW = 16,
  JSON_TEXT = 1 << 20; // characters a text, about: a Blob of a hundred thousand is slow
function* jsonSteps(v, deep, texts) {
  const add = (t) => {
    const last = texts.length - 1;
    texts[last] += t;
    if (texts[last].length < JSON_TEXT) return;
    texts[last] = new Blob([texts[last]]); // now, or the whole of them took 80 ms at the end
    texts.push('');
  };
  if (Array.isArray(v) && v.length > JSON_FEW) {
    for (let i = 0; i < v.length; i += JSON_FEW) {
      add((i ? ',' : '[') + JSON.stringify(v.slice(i, i + JSON_FEW)).slice(1, -1));
      yield;
    }
    add(']');
  } else if (deep && v && typeof v === 'object' && !Array.isArray(v)) {
    let first = true;
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined) continue;
      add((first ? '{' : ',') + JSON.stringify(k) + ':');
      first = false;
      yield* jsonSteps(x, deep - 1, texts);
    }
    add(first ? '{}' : '}');
  } else {
    add(JSON.stringify(v));
    yield;
  }
}
const packSave = (s) => VB['sim/rests'].finish(saveTexts(s));
let saveDb = null;
const openSaves = () =>
  saveDb ||
  (saveDb = new Promise((res, rej) => {
    const r = indexedDB.open('village-builder', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('saves', { keyPath: 'key' });
      r.result.createObjectStore('blobs', { keyPath: 'key' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
// One transaction over both stores: f gets them and returns the request whose result is wanted, or nothing.
async function saveTx(mode, f) {
  const d = await openSaves();
  return new Promise((res, rej) => {
    const t = d.transaction(['saves', 'blobs'], mode),
      q = f(t.objectStore('saves'), t.objectStore('blobs'));
    t.oncomplete = () => res(q ? q.result : undefined);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
const listSaves = () => saveTx('readonly', (m) => m.getAll());
const deleteSaves = (keys) =>
  saveTx('readwrite', (m, b) => {
    for (const k of keys) {
      m.delete(k);
      b.delete(k);
    }
  });
// made: the save already written out (autosaveDue), or it is written here and now, whole.
async function storeSave(slot, made = null) {
  if (!st || demo || unsaved || building || !SAVE_SLOTS.includes(slot)) return null;
  roundSteps = null; // a round's save under way would be older than this one
  const s = st,
    arch = archOf(s),
    key = `${arch}:${slot}`,
    p = made || packSave(s),
    blob = await gzip(p.texts);
  const line = {
    key,
    arch,
    slot,
    build: BUILD,
    format: p.format,
    savedAt: p.savedAt,
    label: p.label,
    name: s.w.name,
    scenario: s.scenario,
    seed: s.w.seed,
    size: sizeOf(s.w),
    ...askedLand(s.w.made),
    bytes: blob.size,
  };
  const others = slot === 'auto' ? (await listSaves()).filter((l) => l.slot === 'auto' && l.key !== key) : [];
  await saveTx('readwrite', (m, b) => {
    for (const l of others) {
      m.delete(l.key);
      b.delete(l.key);
    }
    m.put(line);
    b.put({ key, blob });
  });
  return line;
}
// The save of a slot, read and checked: {save} to load, or {refused} with why. A save of a format this
// build does not read is refused. land: the sum of the land it was made on (landSum), where it says.
async function readSave(blob) {
  let d;
  try {
    const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    d = JSON.parse(head[0] === 0x1f && head[1] === 0x8b ? await gunzip(blob) : await blob.text());
  } catch (e) {
    return { refused: 'This is not a save of the game.' };
  }
  if (!d || !(d.save || (d.format && d.state))) return { refused: 'This is not a save of the game.' };
  if (!d.save || !READS.includes(d.save.format)) return { refused: OTHER_BUILD };
  return { save: d.save, land: d.land, label: d.label, watching: !!d.watching };
}
// Goes on from a save read from a slot or a file; a file's run takes no slot until it is saved (Kim, 10 Nov).
async function loadBlob(blob) {
  const r = blob ? await readSave(blob) : { refused: 'That save is gone.' };
  if (r.save && !building) {
    openPanel(null);
    await build(
      r.save.seed,
      r.save.scenario,
      sizeOf({ made: r.save.made, COLS: r.save.cols, ROWS: r.save.rows }),
      r.save,
      false,
      {},
      r.land,
      r.label,
      r.watching,
    );
  }
  return r;
}
const loadStored = async (key) => {
  const rec = await saveTx('readonly', (m, b) => b.get(key));
  return loadBlob(rec && rec.blob);
};
async function saveToFile() {
  if (!st || demo || unsaved || building) return;
  const s = st,
    blob = await gzip(packSave(s).texts),
    a = document.createElement('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `${s.w.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${s.scenario}-${s.w.seed}-year${Sim.shownYear(s.t)}.json.gz`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// ---- the Saves overlay (Kim, 10 Nov), opened from the menu and from the generation screen: the open archipelago first, with its four
// slots to save to, then each other archipelago's saves, newest first. Continue and Delete a save, or delete an archipelago's saves at
// once. A save this build cannot read (opens) offers Delete it, and Start a new game on the same archipelago. ----
const savedWhen = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const OTHER_BUILD = 'Made by another version of the game; it cannot be loaded.';
const slotName = (slot) => (slot === 'auto' ? 'Auto' : `Slot ${slot}`);
const saveBtn = (act, value, text) => `<button type="button" data-${act}="${esc(value)}">${text}</button>`;
function slotRow(slot, l, open) {
  const what = !l
    ? '<small>empty</small>'
    : `${esc(l.label.split('): ')[1] || l.label)}<small>${savedWhen(l.savedAt)}, ${(l.bytes / 1048576).toFixed(
        2,
      )} MB</small>${!opens(l) ? `<small class="save-other">${OTHER_BUILD}</small>` : ''}`;
  const acts =
    (open && slot !== 'auto' ? saveBtn('save', slot, l ? 'Overwrite' : 'Save') : '') +
    (!l
      ? ''
      : opens(l)
        ? saveBtn('load', l.key, 'Continue') + saveBtn('del', l.key, 'Delete')
        : saveBtn('del', l.key, 'Delete it') + (l.size ? saveBtn('new', l.key, 'Start a new game') : ''));
  return `<div class="save-slot"><b>${slotName(slot)}</b><span>${what}</span><div class="save-acts">${acts}</div></div>`;
}
const stOpen = () => st; // the game open, which the showcase island is not
let saveMsg = '',
  saveLines = [];
async function drawSaves() {
  const box = $('savesBody'),
    st = demo || unsaved ? null : stOpen(),
    fromEditor = !demo && unsaved && stOpen();
  try {
    saveLines = await listSaves();
  } catch (e) {
    box.innerHTML = '<p class="save-msg">Saves are not available in this browser.</p>';
    return;
  }
  const archs = new Map(),
    open = st ? archOf(st) : null;
  for (const l of saveLines) {
    if (!archs.has(l.arch)) archs.set(l.arch, []);
    archs.get(l.arch).push(l);
  }
  const newest = (ls) => Math.max(...ls.map((l) => l.savedAt));
  const section = (arch, head, ls, isOpen) =>
    `<section class="save-arch"><h3>${esc(head)}${
      ls.length ? saveBtn('delarch', arch, 'Delete archipelago') : ''
    }</h3>${SAVE_SLOTS.map((s) => [s, ls.find((l) => l.slot === s)])
      .filter((x) => isOpen || x[1])
      .map(([s, l]) => slotRow(s, l, isOpen))
      .join('')}</section>`;
  const others = [...archs].filter(([a]) => a !== open).sort((a, b) => newest(b[1]) - newest(a[1]));
  box.innerHTML =
    (st ? section(open, saveLabel(st).split('): ')[0] + '), the game open now', archs.get(open) || [], true) : '') +
    others.map(([a, ls]) => section(a, ls[0].label.split('): ')[0] + ')', ls, false)).join('') +
    (fromEditor
      ? '<p class="save-msg">The game open now is on land painted by hand in the editor, and cannot be saved yet.</p>'
      : '') +
    (st || others.length ? '' : '<p class="save-msg">No saved games yet.</p>') +
    `<div class="save-acts save-files">${st ? saveBtn('file', 'save', 'Save to file') : ''}${saveBtn('file', 'load', 'Load file')}</div>` +
    (saveMsg ? `<p class="save-msg" role="status">${esc(saveMsg)}</p>` : '');
}
function showSaves(on) {
  // It opens from the main menu (VB-307; the game's own Saves button went with its menu panel, VB-338), and closes back to it: Saves while
  // a game is open, which can be saved there; Load archipelago over the showcase island.
  const menu = !$('landing').hidden;
  $('savesScreen').hidden = !on;
  if (on) {
    $('savesTitle').textContent = st && !demo ? 'Saves' : 'Load archipelago';
    saveMsg = '';
    openPanel(null);
    drawSaves();
    $('savesClose').focus();
  } else if (menu) $('landLoad').focus();
}
const saveFile = document.createElement('input');
saveFile.type = 'file';
saveFile.accept = '.gz,.json,application/gzip,application/json';
saveFile.hidden = true;
document.body.appendChild(saveFile);
// Goes on from a slot or a file, and closes the overlay; a refusal is said in it.
async function loadFrom(blobOf) {
  if (building) return;
  $('savesScreen').hidden = true;
  const r = await blobOf();
  if (r.refused) {
    showSaves(true);
    saveMsg = r.refused;
    drawSaves();
  }
}
saveFile.addEventListener('change', () => {
  const f = saveFile.files[0];
  saveFile.value = '';
  if (f) loadFrom(() => loadBlob(f));
});
$('savesBody').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || building || skipping) return;
  const d = b.dataset;
  try {
    if (d.save) {
      const l = await storeSave(d.save);
      saveMsg = l ? `Saved to ${slotName(l.slot).toLowerCase()}.` : '';
    } else if (d.load) {
      loadFrom(() => loadStored(d.load));
      return;
    } else if (d.del) {
      await deleteSaves([d.del]);
      saveMsg = '';
    } else if (d.delarch) {
      await deleteSaves(saveLines.filter((l) => l.arch === d.delarch).map((l) => l.key));
      saveMsg = '';
    } else if (d.new) {
      const l = saveLines.find((x) => x.key === d.new);
      if (l) {
        showSaves(false);
        build(l.seed, l.scenario, l.size, null, false, { isles: l.isles, gap: l.gap, coast: l.coast, goods: l.goods });
      }
      return;
    } else if (d.file === 'save') {
      await saveToFile();
      saveMsg = 'Saved to a file.';
    } else if (d.file === 'load') {
      saveFile.click();
      return;
    }
  } catch (err) {
    console.warn('save failed', err);
    saveMsg = 'The save could not be written.';
  }
  drawSaves();
});
$('savesClose').addEventListener('click', () => showSaves(false));
$('savesScreen').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.stopPropagation();
    showSaves(false);
  }
});
// ---- back in the game after a phone threw the page away (Kim, 30 Dec 2026) ----
// A phone may drop a page left for another app, and load it anew on return. When a phone's page is hidden with a game open, its auto slot
// and where the camera stood are kept in localStorage, and the next opening of the page goes on from there, paused, in place of the main
// menu (page/frame). What is kept is taken away as it is read, so that a game which stops the page while it opens is not opened again by
// itself; it is kept once more if the page is left before the game is open.
const LEFT_KEY = 'vb.left';
let reopening = null,
  leaving = false; // the page is being loaded anew for an update, and what to go back to is kept already
// Before the page loads a new version (page/update), on any device and from the menu too: go back to the game open, or to the menu.
function leaveFor(game) {
  const left = { key: `${game ? archOf(st) : ''}:auto`, x: cam.x, y: cam.y, z: cam.z, update: true };
  if (game) localStorage.setItem(LEFT_KEY, JSON.stringify(left));
  else localStorage.removeItem(LEFT_KEY);
  leaving = true;
}
function keepLeft() {
  if (leaving) return;
  const left = building
    ? reopening
    : st && !demo && !unsaved && $('landing').hidden && $('genScreen').hidden && $('editor').hidden
      ? { key: `${archOf(st)}:auto`, x: cam.x, y: cam.y, z: cam.z }
      : null;
  try {
    if (left) localStorage.setItem(LEFT_KEY, JSON.stringify(left));
    else localStorage.removeItem(LEFT_KEY);
  } catch (e) {
    /* no storage: the page opens on the main menu */
  }
}
function takeLeft() {
  try {
    const left = JSON.parse(localStorage.getItem(LEFT_KEY) || 'null');
    localStorage.removeItem(LEFT_KEY);
    return left && (coarse || left.update) && typeof left.key === 'string' ? left : null;
  } catch (e) {
    return null;
  }
}
async function reopen(left) {
  reopening = left;
  loaderShows('load');
  setLoad('Reading the save', 0);
  let r;
  try {
    r = await loadStored(left.key);
  } catch (e) {
    console.warn('The game left could not be opened', e);
    r = { refused: 'That save could not be loaded.' };
  }
  reopening = null;
  if (r.refused) {
    showLanding();
    startDemo();
    showSaves(true);
    saveMsg = r.refused;
    drawSaves();
  } else if (st && !demo && [left.x, left.y, left.z].every(Number.isFinite)) {
    intro = null;
    cam.x = left.x;
    cam.y = left.y;
    cam.z = zt = left.z;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && coarse) keepLeft();
});
// When the page is hidden the run is saved to its auto slot, unless no time has passed since the last one and the player has touched
// nothing: a paused game changes too, by who is played and what is planned (Kim, 1 Jan 2027: a pawn just taken was lost).
let autoAt = -1,
  autoOf = null,
  touched = false, // a press or a key since the last save
  touchAt = 0; // when a press last began or ended, or a key was last pressed
for (const k of ['pointerdown', 'pointerup', 'click', 'keydown'])
  document.addEventListener(
    k,
    () => {
      touched = true;
      touchAt = performance.now();
      roundSteps = null; // what the press does may change the game half written out: it begins again
    },
    true,
  );
document.addEventListener('visibilitychange', () => {
  if (
    document.visibilityState !== 'hidden' ||
    !st ||
    demo ||
    building ||
    skipping ||
    (autoOf === st && autoAt === st.t && !touched)
  )
    return;
  autoOf = st;
  autoAt = st.t;
  touched = false;
  roundDue = 0;
  storeSave('auto').catch((err) => console.warn('autosave failed', err));
});
// Each autumn, after the village year's reading (once the moving round's place; VB-215; a save at the late reference takes 278 ms,
// VB-226): the step that crosses its step, in whatever way the run went (a step, a frame of steps, the uncapped speed), makes a save of
// the auto slot due. A skip does not. Written out in one frame the state held a phone for 0.45 s in a small game and 0.57 s in a large one
// (Kim, 26 Dec 2026, 1 Jan 2027), so it waits for the game to stand still, until the player, or an event's card, pauses it, and is then
// written ROUND_MS a frame; a press, or the game going on, throws it away half done. When the page is hidden, and after ROUND_WAIT of a
// game never still for long enough, it is written whole.
const ROUND_WAIT = 180e3, // ms
  ROUND_STILL = 400, // ms the game has stood paused and untouched: the tap that paused it has been answered
  ROUND_MS = 8; // ms of a frame
const roundEnd = (year) => {
  const { ASK, SEASON_DAYS, YEAR, DAY, TICKS } = VB['sim/rules'];
  return year * YEAR + (2 * SEASON_DAYS + ASK.day) * DAY + 18 + 1 / TICKS;
};
let autoRound = null,
  roundDue = 0, // when the save became due, 0: none is
  stillAt = 0, // since when the game has stood paused, 0: it runs
  roundSteps = null; // the save half written out (saveTexts)
function autosaveRound(from) {
  if (!st || demo || building || skipping || autoRound) return;
  const end = roundEnd(Math.floor(st.t / VB['sim/rules'].YEAR));
  if (!(from < end && st.t >= end)) return;
  roundDue = performance.now();
  autoOf = st;
}
// Each frame (page/frame): the save that is due, once the game stands still.
function autosaveDue() {
  const now = performance.now();
  stillAt = speed === 0 ? stillAt || now : 0;
  if (!stillAt || autoOf !== st) roundSteps = null;
  if (!roundDue) return;
  if (autoOf !== st) return void (roundDue = 0); // another game's
  if (demo || building || skipping || autoRound || drag || pinch) return;
  if (now - touchAt < ROUND_STILL || (stillAt ? now - stillAt < ROUND_STILL : now - roundDue < ROUND_WAIT)) return;
  let made = null;
  if (stillAt) {
    roundSteps ||= saveTexts(st);
    do {
      const r = roundSteps.next();
      if (r.done) made = r.value;
    } while (!made && performance.now() - now < ROUND_MS);
    if (!made) return;
  }
  roundDue = 0;
  autoAt = st.t;
  touched = false;
  autoRound = storeSave('auto', made)
    .catch((err) => console.warn('autosave failed', err))
    .finally(() => (autoRound = null));
}
