// @sys page/crash: the crash report: a running log of the page kept in localStorage, and what is told after an error or a page thrown away
// ======== the crash report (Kim, 31 Dec 2026) ========
// An error in the page is caught and told at once. A page the phone kills, for its memory say, runs nothing at that moment: so while it
// is open the page keeps a line of itself in localStorage (what was tapped last, the game, the speed, the memory), and the next opening
// reads a line that no page lives behind any more. A page that is left takes its line away (pagehide). What is left of the others tells
// two ends apart: thrown away behind another app, which phones do and the game comes back from (page/saves reopen), is only listed; one
// stopped in front of the player is told of. No browser tells why, so neither does the report.
// Each open page holds a lock by the name of its line for as long as it lives, so that a second tab is not taken for a dead one.
const RUN_KEY = 'vb.run.', // the line of a page, by its id
  CRASH_KEY = 'vb.crash', // the last report, to copy later (page/drawer)
  ENDS_KEY = 'vb.ends', // how the latest pages thrown away ended
  CRASH_BEAT = 5000, // ms between two writings of the line; every tap writes it as well
  CRASH_ANSWER = 1000, // ms after a tap: the page still running then, it was not the tap's own work that stopped it
  CRASH_TAPS = 15,
  CRASH_ENDS = 10,
  CRASH_ERRORS = 5; // different errors kept
/**
 * What a page writes of itself; times are Date.now().
 * @typedef {{t: number, on: string, x: number, y: number, ran: boolean}} RunTap ran: the page still ran CRASH_ANSWER later
 * @typedef {{t: number, text: string, stack: string, n: number}} RunError
 * @typedef {{t: number, total: number, parts: Record<string, number>}} RunMemory
 * @typedef {{id: string, code: string, device: string, from: number, at: number, hidden: boolean, opening: boolean, speed: string,
 *   when: string, game: string, taps: RunTap[], errors: RunError[], memory: RunMemory[], frames: number[], app: boolean,
 *   away: number | null}} Run
 */
/** @type {Run} */
const run = {
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  code: `commit ${COMMIT}`,
  device:
    `${navigator.userAgent}; ${innerWidth}x${innerHeight}, the stage ${stage.clientWidth}x${stage.clientHeight}, ` +
    `of ${screen.width}x${screen.height} at ${devicePixelRatio}`,
  from: Date.now(),
  at: Date.now(),
  hidden: document.visibilityState === 'hidden',
  opening: false, // a world was being raised
  speed: '',
  when: '',
  game: '',
  taps: [],
  errors: [],
  memory: [], // each beat's, the last minute's
  frames: [], // each beat's longest time from one frame to the next, in ms
  app: matchMedia('(display-mode: standalone)').matches || !!(/** @type {any} */ (navigator).standalone), // opened from the home screen
  away: null, // MB held once the page was left and had let go of what it can (page/chunks)
};
let runGone = false, // the page is being left: its line is taken away and not written again
  runFrame = 0,
  runLongest = 0;
const stored = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch (e) {
    return null;
  }
};
const store = (key, v) => {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch (e) {
    /* no storage: only errors are told of */
  }
};
// The game as it stands. An error may come before the page is whole, or from the very state read here: then nothing is said of it.
function runGame() {
  try {
    if (!st || demo) return { speed: '', when: '', game: '' };
    const c = Sim.cal(st.t),
      me = played();
    return {
      speed: speedName(String(speed)),
      when: `Year ${Sim.shownYearOf(c.year, c.doy)}, ${Sim.SEASONS[c.season]} day ${c.sday + 1}`,
      game: `${gameLines()}\nPlayed: ${me < 0 ? 'nobody' : `pawn ${me}`}; ${$('landing').hidden ? 'in the game' : 'on the main menu'}.`,
    };
  } catch (e) {
    return { speed: '', when: '', game: '' };
  }
}
function keepRun() {
  if (runGone) return;
  Object.assign(run, runGame(), { at: Date.now(), hidden: document.visibilityState === 'hidden', opening: building });
  store(RUN_KEY + run.id, run);
}
function beatRun() {
  if (document.visibilityState === 'hidden') return;
  perfOutside('notes for a crash report');
  const m = memReady() ? memoryNow() : null; // page/memory: none in the first moments of a game, while it is counted
  if (m) run.memory = [...run.memory, { t: Date.now(), ...m }].slice(-12);
  run.frames = [...run.frames, Math.round(runLongest)].slice(-12);
  runLongest = 0;
  keepRun();
}
setInterval(beatRun, CRASH_BEAT);
app.ticker.add(() => {
  const now = performance.now();
  if (runFrame) runLongest = Math.max(runLongest, now - runFrame);
  runFrame = now;
});
// What a tap was on, in the words the player saw
function runTapOn(t) {
  if (t === app.canvas) return 'the map';
  const b = t instanceof Element ? t.closest('button, a, [data-hud], [id]') : null;
  if (!b) return 'the page';
  const said =
    b.getAttribute('aria-label') || (b.matches('button, a') ? b.textContent : '') || b.id || b.tagName.toLowerCase();
  return said.replace(/\s+/g, ' ').trim().slice(0, 60);
}
// Written before the tap is answered: if its answer stops the page, the line says which tap it was.
window.addEventListener(
  'pointerdown',
  (e) => {
    const tap = {
      t: Date.now(),
      on: runTapOn(e.target),
      x: Math.round(e.clientX),
      y: Math.round(e.clientY),
      ran: false,
    };
    run.taps = [...run.taps, tap].slice(-CRASH_TAPS);
    keepRun();
    setTimeout(() => {
      tap.ran = true;
      keepRun();
    }, CRASH_ANSWER);
  },
  { capture: true, passive: true },
);
document.addEventListener('visibilitychange', () => {
  runFrame = 0; // no frames are drawn meanwhile: that is no long one
  run.away = null;
  keepRun();
  if (document.visibilityState !== 'hidden') return;
  const m = memoryNow(); // after page/chunks, which listens before, has let go
  run.away = m && m.total;
  keepRun();
});
window.addEventListener('pagehide', () => {
  runGone = true;
  store(RUN_KEY + run.id, null);
});
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  runGone = false;
  keepRun();
});

// ---- the errors of this page ----
// The same error again only counts: one in each frame is one error, told of once.
function noteError(text, stack = '') {
  const said = text.slice(0, 300),
    was = run.errors.find((x) => x.text === said);
  if (was) was.n++;
  if (was || run.errors.length >= CRASH_ERRORS) return false;
  run.errors.push({ t: Date.now(), text: said, stack: stack.slice(0, 1500), n: 1 });
  keepRun();
  return true;
}
// where: the file and line, for an error that came without a stack
function crashError(err, where = '') {
  const text = String((err && err.message) || err);
  if (!noteError(text, String((err && err.stack) || where))) return;
  store(CRASH_KEY, { ...run, live: true });
  showCrash('Something went wrong', text.slice(0, 160), () => crashReport(run, true));
}
window.addEventListener('error', (e) => {
  // a browser's own notice that a watched size changed again within a frame, which breaks nothing
  if (/^ResizeObserver loop/.test(e.message)) return;
  // All a browser says of an error in a script of another site. The page's own scripts are told of whole (PixiJS's too, by its crossorigin
  // in body.html), so it is somebody else's, such as a browser extension's: told in the report alone (Kim's iPhone, 1 Jan 2027)
  if (!e.error && /^Script error\.?$/.test(e.message))
    return void noteError(
      "An error in a script that is not the game's, such as a browser extension: the browser tells no more of it",
    );
  crashError(e.error || e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : '');
});
window.addEventListener('unhandledrejection', (e) => crashError(e.reason));
// The graphics card let go of the map (Pixi builds it anew): told in the report alone
app.canvas.addEventListener('webglcontextlost', () => {
  noteError('The browser took the graphics card away from the map');
});

// ---- the report ----
const agoText = (ms) => (ms < 90e3 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60e3)} min`);
// What the log says of the end; the cause itself no browser tells.
function endWords(r) {
  if (r.hidden)
    return 'It was thrown away behind another app or with the screen off, or closed by hand in the app switcher.';
  if (r.opening) return 'It stopped while a game was being opened.';
  const tap = r.taps[r.taps.length - 1];
  if (tap && !tap.ran) return `It stopped within a second of a tap on “${tap.on}”.`;
  return `It stopped within ${CRASH_BEAT / 1000} seconds of its last sign of life, with no tap under way.`;
}
// r: the line of a page; live: this page's own, after an error, and not one that ended
function crashReport(r, live) {
  const mb = (m) =>
      `${m.total} MB (${Object.entries(m.parts || {})
        .map(([k, x]) => `${k} ${x}`)
        .join(', ')})`,
    end = live ? Date.now() : r.at,
    out = [
      '# Crash report from the village builder (ashlaban/village-builder)',
      live
        ? 'An error was caught in the page (src/page/crash.js); the game may have gone on.'
        : `The browser stopped the page without the page leaving. ${endWords(r)} The browser does not say why: too much memory, ` +
          'or a page that did not answer for long, are the usual causes. Written by src/page/crash.js.',
      `Code: ${r.code}. Opened ${new Date(r.from).toISOString()}, ${live ? 'reported' : 'last sign of life'} ` +
        `${new Date(end).toISOString()}, after ${agoText(end - r.from)}.\nDevice: ${r.device}.`,
      r.game ? `${r.game}\nSpeed: ${r.speed}.` : 'No game was open.',
    ];
  if (r.errors.length)
    out.push(
      '## Errors',
      ...r.errors.map((e) => `${agoText(end - e.t)} before, ${e.n} times: ${e.text}\n\`\`\`\n${e.stack}\n\`\`\``),
    );
  out.push(
    '## The latest taps',
    r.taps.length
      ? table(
          ['before the end', 'on', 'x, y', 'the page ran a second later'],
          [...r.taps]
            .reverse()
            .map((t) => row(agoText(end - t.t), t.on.replace(/\|/g, '/'), `${t.x}, ${t.y}`, t.ran ? 'yes' : 'no')),
        )
      : 'None.',
    `## The last minute, every ${CRASH_BEAT / 1000} seconds, the latest last`,
    `Longest time between two frames, ms: ${r.frames.join(', ') || 'none measured'}.`,
    r.memory.length
      ? `Memory the page knows it holds: ${r.memory.map((m) => m.total).join(', ')} MB; the last ${mb(r.memory[r.memory.length - 1])}.`
      : 'Memory: not measured.',
  );
  const ends = pastEnds();
  if (ends.length) out.push('## Pages the browser threw away before, the latest last', endsReport(ends));
  return out.join('\n\n') + '\n';
}
/**
 * How the latest pages thrown away ended, the latest last.
 * @returns {{t: number, how: string, after: number, memory: number | null, words: string,
 *   when: string, speed: string, code?: string, app?: boolean, away?: number | null, found?: number}[]}
 */
const pastEnds = () => stored(ENDS_KEY) || [];
const endsReport = (ends) =>
  table(
    [
      'last sign of life',
      'opened again',
      'code',
      'in',
      'how',
      'open for',
      'game',
      'speed',
      'MB in front',
      'MB once left',
      'end',
    ],
    ends.map((e) =>
      row(
        new Date(e.t).toISOString().slice(0, 19),
        e.found ? `${agoText(e.found - e.t)} later` : '?',
        e.code || '?',
        e.app === undefined ? '?' : e.app ? 'home screen app' : 'browser',
        e.how,
        agoText(e.after),
        e.when || 'none',
        e.speed,
        e.memory ?? '?',
        e.away ?? '?',
        e.words.replace(/\|/g, '/'),
      ),
    ),
  );
// The last report, to copy later, or null
function lastCrash() {
  const r = stored(CRASH_KEY);
  return r && crashReport(r, r.live);
}

// ---- the pages that ended ----
// Every line that no living page holds: listed, taken away, and the latest one that ended in front of the player is told of.
async function readEnds(again) {
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(RUN_KEY) && k !== RUN_KEY + run.id);
  if (!keys.length) return;
  const held = navigator.locks ? (await navigator.locks.query()).held.map((l) => l.name) : [],
    dead = keys
      .filter((k) => !held.includes(k))
      .map((k) => {
        const r = /** @type {Run | null} */ (stored(k));
        store(k, null);
        return r;
      })
      .filter((r) => r && r.taps && r.errors)
      .sort((a, b) => a.at - b.at);
  // the lock of a page just killed may not be free yet
  if (dead.length < keys.length && !again) setTimeout(() => readEnds(true).catch(() => {}), 4000);
  if (!dead.length) return;
  const ends = dead.map((r) => ({
    t: r.at,
    how: r.hidden ? 'in the background' : 'in front',
    after: r.at - r.from,
    memory: r.memory.length ? r.memory[r.memory.length - 1].total : null,
    words: endWords(r),
    when: r.when,
    speed: r.speed,
    code: r.code,
    app: r.app,
    away: r.away,
    found: Date.now(),
  }));
  const front = dead.filter((r) => !r.hidden).pop();
  if (front) store(CRASH_KEY, front);
  const report = front && crashReport(front, false); // before this end is listed among those before it
  store(ENDS_KEY, [...pastEnds(), ...ends].slice(-CRASH_ENDS));
  if (!front) return;
  const words = endWords(front).replace(/^It/, front.when ? `${front.when}, ${front.speed}: it` : 'It');
  showCrash('The game stopped last time', words, () => report);
}
// Its line's lock is held until the page is gone
if (navigator.locks) navigator.locks.request(RUN_KEY + run.id, () => new Promise(() => {})).catch(() => {});
keepRun();
readEnds(false).catch(() => {}); // no storage: nothing to tell

// ---- the card ----
let crashText = () => '';
function showCrash(title, words, text) {
  crashText = text;
  $('crashTitle').textContent = title;
  $('crashWords').textContent = words;
  $('crashReport').hidden = true;
  $('crashCard').hidden = false;
}
$('crashCopy').addEventListener('click', () =>
  copyReport(crashText(), /** @type {HTMLTextAreaElement} */ ($('crashReport')), $('crashCopy')),
);
$('crashClose').addEventListener('click', () => ($('crashCard').hidden = true));
// A report on the clipboard; where the browser refuses it, in a box, selected, to copy by hand. The button says what became of it.
async function copyReport(text, box, b) {
  const label = b.dataset.label || (b.dataset.label = b.textContent);
  try {
    await navigator.clipboard.writeText(text);
    box.hidden = true;
    b.textContent = 'Copied';
  } catch (e) {
    box.value = text;
    box.hidden = false;
    box.focus();
    box.select();
    b.textContent = 'Copy the text below';
  }
  setTimeout(() => (b.textContent = label), 2500);
}
