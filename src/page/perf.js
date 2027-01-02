// @sys page/perf: what the game's time goes to, kept for the last two minutes, and the report of it to paste to Claude (the debug drawer)
// ======== the performance report (Kim, 25 Dec 2026) ========
// Always on, so that a stutter just seen is already in it: nothing to start first. It keeps numbers alone, of the page's frames by part
// (perfLap) and of the simulation's steps by part (sim/clock PARTS, told to perfPart), never in st or a save.
// The running game and the paused one are kept apart, two minutes of each, or a pause to think would drive out what was slow before it.
const COMMIT = '__COMMIT__',
  PERF_KEEP = 120e3, // ms kept of each
  PERF_SPAN = 5e3, // ms in a stretch, the unit that is dropped
  PERF_SLOW = 50; // ms from one frame to the next from which it is told on its own, among the longest
const PERF_PARTS = {
  camera: 'moving the camera',
  ground: 'painting the ground and trees',
  simulation: 'the simulation (sim/)',
  map: 'pawns, fields, paths and overlays on the map',
  interface: 'the panels and buttons (page/ui2*)',
  saving: 'writing out the yearly save (page/saves autosaveDue)',
  counting: 'counting what the page holds in memory (page/memory memRound)',
  drawing: 'Pixi drawing the frame',
};
const SIM_PARTS = VB['sim/clock'].PARTS;
const perfNew = () => ({ run: [], paused: [] });
let perf = perfNew(), // its stretches, oldest first
  perfSt = null, // the game they are of
  perfOn = false,
  frameAt = 0, // when the frame under way began; 0: none to reckon from
  lapAt = 0,
  frameSteps = 0,
  frameTick = 0,
  frameMode = null, // {paused, speed} of the frame under way
  stepAt = 0,
  partAt = 0;
const frameParts = Object.fromEntries(Object.keys(PERF_PARTS).map((k) => [k, 0])),
  frameSim = new Float64Array(SIM_PARTS.length);
// What a part was made of, told by perfPiece, and what passed outside the page's own work: {name: ms}, named only in the longest frames.
let framePieces = {},
  frameOut = {},
  pieceAt = 0;
const perfPaused = () => speed === 0 && !skipping;
// The stretch now being filled: of the last two minutes of its kind, the older ones let go.
function perfStretch(now) {
  const list = perfPaused() ? perf.paused : perf.run,
    last = list[list.length - 1];
  if (last && now - last.from < PERF_SPAN) {
    last.to = now;
    return last;
  }
  if (last) last.counts = countsSince(last.counted);
  const b = {
    from: now,
    to: now,
    speeds: {}, // speed -> {gaps, works}: ms from frame to frame, and of the page's own work in it
    parts: Object.fromEntries(Object.keys(PERF_PARTS).map((k) => [k, 0])),
    slow: [],
    steps: 0,
    stepMax: 0,
    simFrame: 0, // the most of a frame the simulation took
    sim: new Float64Array(SIM_PARTS.length),
    simMax: new Float64Array(SIM_PARTS.length),
    hours: new Float64Array(Sim.DAY),
    hourSteps: new Float64Array(Sim.DAY),
    counted: { ...VB.count },
    counts: null,
  };
  list.push(b);
  let kept = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    kept += list[i].to - list[i].from;
    if (kept > PERF_KEEP) {
      list.splice(0, i);
      break;
    }
  }
  return b;
}
const countsSince = (was) => Object.fromEntries(Object.entries(VB.count).map(([k, n]) => [k, n - was[k]]));
// A frame begins: the one before it is booked, its length known only now.
function perfFrame() {
  beat();
  const now = performance.now();
  if (st !== perfSt) {
    perfSt = st;
    perf = perfNew();
    frameAt = 0;
  }
  // the menu's showcase island, a world being raised, and a skip (whose frames are days apart; its steps are still booked) are no frames
  perfOn = !!st && !demo && !building;
  if (perfOn && !skipping && frameAt && frameMode.paused === perfPaused()) bookFrame(now);
  frameAt = perfOn && !skipping ? now : 0;
  lapAt = pieceAt = now;
  held = 0;
  framePieces = {};
  frameOut = {};
  frameSteps = 0;
  frameTick = st ? st.tick : 0;
  frameMode = { paused: perfPaused(), speed };
  for (const k in frameParts) frameParts[k] = 0;
  frameSim.fill(0);
}
function bookFrame(now) {
  const b = perfStretch(now),
    gap = now - frameAt,
    s = (b.speeds[frameMode.speed] ||= { gaps: [], works: [] });
  let work = 0;
  for (const k in frameParts) {
    work += frameParts[k];
    b.parts[k] += frameParts[k];
  }
  s.gaps.push(gap);
  s.works.push(work);
  b.simFrame = Math.max(b.simFrame, frameParts.simulation);
  if (gap < PERF_SLOW) return;
  b.slow.push({
    at: now,
    gap,
    work,
    held,
    speed: frameMode.speed,
    tick: frameTick,
    steps: frameSteps,
    parts: { ...frameParts },
    pieces: framePieces,
    out: frameOut,
    sim: topOf(frameSim, 3).map((i) => [i, frameSim[i]]),
  });
  b.slow.sort((x, y) => y.gap - x.gap);
  b.slow.length = Math.min(b.slow.length, 6);
}
// The time since the last lap went to part k of the frame.
function perfLap(k) {
  const now = performance.now();
  frameParts[k] += now - lapAt;
  lapAt = pieceAt = now;
}
// The time since the last piece, or lap, went to `name`.
function perfPiece(name) {
  const now = performance.now();
  framePieces[name] = (framePieces[name] || 0) + now - pieceAt;
  pieceAt = now;
}
// Of the drawing, the pictures sent to the graphics card: new ones, and those painted again. Told as one piece, with how many.
let sentN = 0,
  sentMs = 0;
const perfCard = /** @type {any} */ (app.renderer).texture,
  cardSend = perfCard?.onSourceUpdate;
if (cardSend)
  perfCard.onSourceUpdate = function (source) {
    const t0 = performance.now();
    cardSend.call(this, source);
    sentN++;
    sentMs += performance.now() - t0;
  };
function perfDrawn() {
  if (sentN) framePieces[`${sentN} pictures to the card`] = sentMs;
  sentN = sentMs = 0;
}
// ---- between the frames ----
// A timer beats while the page's thread is free. In a long frame of little work a long silence says that something held the thread (the
// browser clearing memory, say), a short one that the thread was free and the browser came late for the next picture (the graphics card).
let beatAt = 0,
  held = 0; // the longest silence in the frame under way
function beat() {
  const now = performance.now();
  held = Math.max(held, now - Math.max(beatAt, frameAt));
  beatAt = now;
}
setInterval(beat, 10);
// A second thread, with nothing of the game's to do, beats too, and tells of each silence of its own. In a long frame where it stood still
// as well, the phone held the whole page (its memory being moved, another program); where it went on, what the page itself did held it.
const STILL_MS = 40;
let stills = []; // the latest silences: {from, to}, by the clock the threads share
try {
  const beats =
    'const t = () => performance.timeOrigin + performance.now(); let at = t();' +
    `setInterval(() => { const n = t(); if (n - at > ${STILL_MS}) postMessage({ from: at, to: n }); at = n; }, 20);`;
  const url = URL.createObjectURL(new Blob([beats], { type: 'text/javascript' })),
    second = new Worker(url);
  second.onmessage = ({ data }) => (stills = [...stills.slice(-199), data]);
  second.onerror = () => (stills = null);
} catch (e) {
  stills = null; // no second thread to be had: the report says so
}
// How long of the `ms` up to `at` (performance.now()) the second thread stood still, or a dash where there is none.
function stillIn(at, ms) {
  if (!stills) return '-';
  const to = performance.timeOrigin + at,
    from = to - ms;
  return Math.round(stills.reduce((n, s) => n + Math.max(0, Math.min(to, s.to) - Math.max(from, s.from)), 0));
}
// A tap's own work runs between two frames, and the browser lays the page out and paints it after one: a message sent as either begins comes
// back once it is over, so the time between is its length, whatever else the browser did meanwhile included.
const perfAfter = new MessageChannel(),
  afterwards = []; // what waits for its message: {name, at}, in order
perfAfter.port1.onmessage = () => {
  const { name, at } = afterwards.shift();
  frameOut[name] = (frameOut[name] || 0) + performance.now() - at;
};
function perfOutside(name) {
  afterwards.push({ name, at: performance.now() });
  perfAfter.port2.postMessage(0);
}
const tapName = (t) => {
  const b = t instanceof Element && t.closest('button, [data-hud], [id]');
  return b ? b.getAttribute('aria-label') || b.getAttribute('data-hud') || b.id || b.tagName.toLowerCase() : 'the page';
};
for (const type of ['pointerdown', 'pointerup', 'click', 'keydown'])
  window.addEventListener(type, (e) => perfOutside(`${type} on ${tapName(e.target).slice(0, 40)}`), {
    capture: true,
    passive: true,
  });
let restAt = 0; // when the step under way last rested (page/speed runSteps)
const perfRest = () => (restAt = performance.now());
// Told by the clock as each part of a step ends (sim/clock watch).
function perfPart(i) {
  if (!perfOn) return;
  const now = performance.now();
  if (i === -1) {
    stepAt = partAt = now;
    return;
  }
  if (i === -2) {
    // the step goes on after a rest: the frames drawn meanwhile are no part's
    stepAt += now - restAt;
    partAt += now - restAt;
    return;
  }
  const b = perfStretch(now),
    ms = now - partAt;
  partAt = now;
  b.sim[i] += ms;
  if (ms > b.simMax[i]) b.simMax[i] = ms;
  frameSim[i] += ms;
  if (i < SIM_PARTS.length - 1) return;
  const all = now - stepAt,
    hour = Math.floor(st.t) % Sim.DAY;
  b.steps++;
  frameSteps++;
  b.hours[hour] += all;
  b.hourSteps[hour]++;
  if (all > b.stepMax) b.stepMax = all;
}
VB['sim/clock'].watch(perfPart);
// the browser draws no frames while the page is hidden: that is no slow frame
document.addEventListener('visibilitychange', () => {
  frameAt = 0;
  if (document.visibilityState === 'hidden') aways = [...aways.slice(1 - AWAYS), { left: Date.now(), back: 0 }];
  else if (aways.length) aways[aways.length - 1].back = Date.now();
});
// When the page was left, for another app or with the screen off, and come back to: a phone may have put its memory away meanwhile, and
// fetches it again as it is used, which makes the first seconds stutter whatever the page does (Kim's report of 2 Jan 2027, 03:22: stops of
// up to 184 ms with no work in them, and no telling whether the page had just been come back to). By Date.now: the page's own clock may rest.
const AWAYS = 5;
let aways = []; // the latest: {left, back}, ms
function awayReport() {
  const ago = (t) => `${Math.round((Date.now() - t) / 1000)} s ago`,
    been = aways.filter((a) => a.back);
  if (!been.length) return 'The page has been in sight since it was opened.';
  return `The page was out of sight, the latest first: ${been
    .map((a) => `${Math.round((a.back - a.left) / 1000)} s, back ${ago(a.back)}`)
    .reverse()
    .join('; ')}.`;
}

// ---- the report ----
const topOf = (a, n) =>
  [...a.keys()]
    .filter((i) => a[i] > 0)
    .sort((i, j) => a[j] - a[i])
    .slice(0, n);
const total = (a) => a.reduce((x, y) => x + y, 0);
const ms1 = (x) => (x >= 100 ? String(Math.round(x)) : x.toFixed(1));
const STEPS_A_DAY = () => Sim.DAY * VB['sim/rules'].TICKS;
// The stretches of a list as one.
function perfSum(list) {
  const speeds = {},
    parts = {},
    counts = {},
    sum = (k) => SIM_PARTS.map((p, i) => total(list.map((b) => b[k][i]))),
    byHour = (k) => Array.from({ length: Sim.DAY }, (_, h) => total(list.map((b) => b[k][h])));
  for (const b of list) {
    for (const v in b.speeds) {
      const s = (speeds[v] ||= { gaps: [], works: [] });
      s.gaps.push(...b.speeds[v].gaps);
      s.works.push(...b.speeds[v].works);
    }
    for (const k in b.parts) parts[k] = (parts[k] || 0) + b.parts[k];
    for (const [k, n] of Object.entries(b.counts || countsSince(b.counted))) counts[k] = (counts[k] || 0) + n;
  }
  return {
    speeds,
    parts,
    counts,
    frames: total(Object.values(speeds).map((s) => s.gaps.length)),
    slow: list.flatMap((b) => b.slow).sort((a, b) => b.gap - a.gap),
    steps: total(list.map((b) => b.steps)),
    stepMax: Math.max(0, ...list.map((b) => b.stepMax)),
    simFrame: Math.max(0, ...list.map((b) => b.simFrame)),
    sim: sum('sim'),
    simMax: SIM_PARTS.map((p, i) => Math.max(0, ...list.map((b) => b.simMax[i]))),
    hours: byHour('hours'),
    hourSteps: byHour('hourSteps'),
  };
}
const dayCost = (s) => (total(s.sim) / s.steps) * STEPS_A_DAY();
const fpsOf = (s) => (1000 * s.gaps.length) / total(s.gaps);
// The debug drawer's line.
function perfLine() {
  const now = perfSum(perf[perfPaused() ? 'paused' : 'run'].slice(-2)),
    run = perfSum(perf.run),
    gaps = Object.values(now.speeds).flatMap((s) => s.gaps),
    said = [];
  if (gaps.length) said.push(`${Math.round(fpsOf({ gaps }))} frames a second`);
  if (run.steps) said.push(`${Math.round(dayCost(run))} ms to reckon a day`);
  return said.join(', ') || 'Nothing measured yet.';
}
const row = (...cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(...head), row(...head.map(() => '---')), ...rows].join('\n');
const speedName = (v) => (v === '0' ? 'paused' : v === 'Infinity' ? 'uncapped' : `${v}x`);
// The smallest step of the browser's clock: Safari's is a whole ms, and a part shorter than that is right only summed over many.
function clockGrain() {
  let least = Infinity,
    last = performance.now();
  for (const end = last + 12; last < end;) {
    const now = performance.now();
    if (now > last) least = Math.min(least, now - last);
    last = now;
  }
  return least;
}
function graphicsCard() {
  try {
    const gl = /** @type {any} */ (app.renderer).gl,
      ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch (e) {
    return 'unknown';
  }
}
// The game open, its moment and its view (the crash report's too, page/crash)
function gameLines() {
  const alive = st.pawns.filter((p) => p.alive).length,
    c = Sim.cal(st.t),
    made = st.w.made ? `, made with ${JSON.stringify(st.w.made).slice(0, 300)}` : '';
  return [
    `Game: ${st.scenario}, seed ${st.w.seed}, ${st.w.COLS}x${st.w.ROWS} tiles (${SIZE_NAMES[sizeOf(st.w)] || 'own size'}${made}).`,
    `Now: year ${Sim.shownYearOf(c.year, c.doy)}, ${Sim.SEASONS[c.season]} day ${c.sday + 1}, hour ${Math.floor(c.hour)} (step ${st.tick}); ` +
      `${alive} pawns living of ${st.pawns.length} ever, ${st.households.length} households ever, ${st.villages.length} villages.`,
    `View: ${Math.round(app.screen.width)}x${Math.round(app.screen.height)} px at ${app.renderer.resolution || 1} px a point, ` +
      `zoom ${cam.z.toFixed(2)} (detail level ${T}), overlay ${overlayOn ? overlayOn.id : 'none'}, decorations ${decor}, ${chunks.size} areas painted.`,
  ].join('\n');
}
function perfPlace() {
  const memory = /** @type {any} */ (performance).memory;
  return [
    `Code: commit ${COMMIT}, build ${BUILD}. Taken ${new Date().toISOString()}.`,
    gameLines(),
    `Device: ${navigator.userAgent}; ${navigator.hardwareConcurrency || '?'} cores; graphics ${graphicsCard()}; ` +
      `clock grain ${clockGrain().toFixed(3)} ms${memory ? `; JS memory ${Math.round(memory.usedJSHeapSize / 1048576)} MB` : ''}.`,
  ].join('\n');
}
function framesReport(s) {
  const speeds = Object.keys(s.speeds).map((v) => {
    const { gaps, works } = s.speeds[v],
      g = [...gaps].sort((a, b) => a - b),
      at = (q) => ms1(g[Math.min(g.length - 1, Math.floor(q * g.length))]);
    return row(
      speedName(v),
      g.length,
      fpsOf({ gaps }).toFixed(0),
      at(0.5),
      at(0.95),
      at(0.99),
      at(1),
      ms1(total(works) / g.length),
    );
  });
  const all = total(Object.values(s.parts)),
    parts = Object.keys(PERF_PARTS)
      .sort((a, b) => s.parts[b] - s.parts[a])
      .map((k) =>
        row(k, PERF_PARTS[k], ms1(s.parts[k] / s.frames), `${((100 * s.parts[k]) / (all || 1)).toFixed(0)}%`),
      );
  return `${table(['speed', 'frames', 'fps', 'median ms', '95%', '99%', 'longest', 'page work ms (mean)'], speeds)}

${table(['part of a frame', 'what', 'ms a frame', 'share'], parts)}`;
}
// The four longest of {name: ms}, in words; a tap's name is a button's own, which may hold what a table's row may not.
const longestOf = (o) =>
  Object.entries(o)
    .filter(([, x]) => x >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, x]) => `${k.replace(/[|\n]/g, '/')} ${Math.round(x)}`)
    .join(', ');
function slowReport(slow) {
  const now = performance.now();
  return table(
    [
      's ago',
      'ms',
      'page work',
      'thread held at a time',
      'a second, idle thread stood still',
      'speed',
      'game hour',
      'steps',
      'parts (ms)',
      'longest in the simulation (ms)',
      'pieces of the map, the interface (ms)',
      'outside the page work (ms)',
    ],
    slow.slice(0, 12).map((late) =>
      row(
        Math.round((now - late.at) / 1000),
        Math.round(late.gap),
        Math.round(late.work),
        Math.round(late.held),
        stillIn(late.at, late.gap),
        speedName(String(late.speed)),
        ((late.tick / VB['sim/rules'].TICKS) % Sim.DAY).toFixed(1),
        late.steps,
        Object.entries(late.parts)
          .filter(([, x]) => x >= 1)
          .sort((a, b) => b[1] - a[1])
          .map(([k, x]) => `${k} ${Math.round(x)}`)
          .join(', '),
        late.sim
          .filter(([, x]) => x >= 1)
          .map(([i, x]) => `${SIM_PARTS[i].owner} ${Math.round(x)}`)
          .join(', '),
        longestOf(late.pieces),
        longestOf(late.out),
      ),
    ),
  );
}
function simReport(s) {
  const days = s.steps / STEPS_A_DAY(),
    all = total(s.sim),
    parts = topOf(s.sim, 15).map((i) => {
      const p = SIM_PARTS[i];
      return row(
        p.owner,
        `${p.every}${p.at ? `, ${p.at}` : ''}`,
        p.note.slice(0, 90).replace(/\|/g, '/'),
        ms1(s.sim[i] / days),
        `${((100 * s.sim[i]) / all).toFixed(0)}%`,
        ms1(s.simMax[i]),
      );
    });
  const hours = s.hours.map((x, h) => (s.hourSteps[h] ? `${h}h ${ms1(x / s.hourSteps[h])}` : '')).filter(Boolean);
  const counts = Object.entries(s.counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([k, n]) => `${k} ${Math.round(n / days)}`);
  // a long step rests between frames (page/speed): its whole length is no frame's
  const longest = `longest step ${ms1(s.stepMax)} ms, spread over frames, at most ${ms1(s.simFrame)} ms in one`;
  return `${days.toFixed(2)} game days measured, ${Math.round(dayCost(s))} ms a game day (the budget is 200); ${longest}.${
    days < 1 ? ' Less than a whole day, and the hours differ much: read the a-day numbers with care.' : ''
  }

${table(['module', 'when', 'what', 'ms a game day', 'share', 'longest ms'], parts)}

Mean ms a 6-minute step, by hour of the day: ${hours.join(', ')}.

Work counters a game day (VB.counter): ${counts.join(', ')}.`;
}
// How long the game open took to open (page/loader `opened`), the time the page was hidden told apart.
function openedReport() {
  const s = opened.steps.map(([text, t, hidden]) => [text, t - hidden]),
    sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
  if (s.length < 2) return 'Not measured.';
  const away = opened.steps[s.length - 1][2] - opened.steps[0][2];
  return (
    `${sec(s[s.length - 1][1] - s[0][1])} behind the loading screen, the land ${opened.kept ? 'read from the device' : 'raised'}: ` +
    `${s
      .slice(0, -1)
      .map(([text, t], i) => `${text} ${sec(s[i + 1][1] - t)}`)
      .join(', ')}. The first line came ${sec(s[0][1])} after the page began to load.` +
    (away >= 50 ? ` The game was left for ${sec(away)} meanwhile, which is not counted.` : '')
  );
}
// The whole report, as Markdown.
function perfReport() {
  const run = perfSum(perf.run),
    paused = perfSum(perf.paused),
    again =
      `node tools/sim.js --scenario ${st.scenario} --seed ${st.w.seed} --map ${SIZE_NAMES[sizeOf(st.w)] || 'medium'} ` +
      `--years ${Math.max(1, Math.ceil(st.t / VB['sim/rules'].YEAR))} --report perf`;
  const out = [
    '# Performance report from the village builder (ashlaban/village-builder)',
    perfPlace(),
    'Measured in the page by src/page/perf.js, over at most the last two minutes of running and of paused play. "ms" of a frame is the ' +
      'time to the next one; "page work" is the JavaScript in it; the rest is the graphics card, the browser, taps and waiting. ' +
      "Frames that keep to 33 ms with little work in them are the phone's own limit: an iPhone in Low Power Mode draws 30 a second.",
  ];
  out.push('## Memory', memReport()); // page/memory
  out.push('## Opening the game', openedReport());
  if (run.frames) out.push('## Frames while running', framesReport(run));
  if (run.steps) out.push('## Simulation', simReport(run));
  if (paused.frames) out.push('## Frames while paused', framesReport(paused));
  const slow = [...run.slow, ...paused.slow].sort((a, b) => b.gap - a.gap);
  if (slow.length) out.push(`## Longest frames (over ${PERF_SLOW} ms)`, awayReport(), slowReport(slow));
  if (taps.length) out.push(`## The latest taps (the picture is ${innerWidth}x${innerHeight})`, tapsReport()); // page/taps
  const ends = pastEnds(); // page/crash
  if (ends.length) out.push('## Pages the browser threw away, the latest last', endsReport(ends));
  out.push(
    `To look closer in Node: \`${again}\`. It is the same land, not the same play where a player has acted; ` +
      'the very game is in a save file (Menu, Saves, Save to file).',
  );
  return out.join('\n\n') + '\n';
}
