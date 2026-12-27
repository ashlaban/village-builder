// Where a game day goes, read from the game's own tables, so that nothing is left out as systems come and go (Kim, 4 Dec): every row of
// the calendar (sim/clock CALENDAR, by its owner and note), every part of the 6-minute step (the pawns' step, their day's tasks, their
// own time), every event listener (by the event and the module that listens), every stage of a household's review (VB.reviewStage) and every verb (its check and its run, apart). Time is
// exclusive: a listener or a verb run inside a calendar row counts for itself, not for the row. What no part holds, the clock's own
// loops, is the last line, measured as the rest of the whole. Nothing is added to src/: the loader wraps what modules register and
// export as they load (tests/lib/load.js), and a probe on the calendar's compiled entries.
// usage: node tools/where.js [--map small|medium] [--seed N] [--scenario populous] [--warm DAYS] [--days DAYS] [--top N] [--json]
//   [--load SAVE]  go on from a save (tools/sim.js --save; .gz gzipped), its seed and map with it: a late, populous year (--warm counts on)
//   defaults: populous medium at seed 7, 48 untimed game days (a year), then 24 timed; the top 40 lines (--top 0: all)
//   --by group     one line a group (calendar, step, event, review, verb) and the rest
// Takes about a minute on the medium map. Timing adds its own cost (a few percent): read the shares, not the absolute ms.
require('./help.js')(__filename);
const path = require('path');
const { loadModules } = require('../tests/lib/load.js');
const SIZES = { tiny: [120, 85], small: [180, 130], medium: [280, 200], large: [380, 270] };
const now = () => Number(process.hrtime.bigint()) / 1e6;
const acc = new Map(),
  stack = [];
let active = false;
// f, timed under `name` in `group`, exclusive of the timed calls inside it.
function timed(f, group, name) {
  const key = `${group}\t${name}`;
  let a = acc.get(key);
  if (!a) acc.set(key, (a = { group, name, ms: 0, calls: 0 }));
  const lap = (run) => {
    const t0 = now();
    stack.push(0);
    try {
      return run();
    } finally {
      const total = now() - t0,
        inner = stack.pop();
      if (stack.length) stack[stack.length - 1] += total;
      a.ms += total - inner;
    }
  };
  return function (...args) {
    if (!active) return f.apply(this, args);
    a.calls++;
    const r = lap(() => f.apply(this, args));
    if (typeof r?.next !== 'function') return r;
    // a pass that rests part way (sim/rests): each stretch between two rests is timed
    return (function* () {
      for (;;) {
        const x = lap(() => r.next());
        if (x.done) return x.value;
        yield x.value;
      }
    })();
  };
}
const rowName = (e) => `${e.owner}: ${e.note.length > 70 ? e.note.slice(0, 67) + '...' : e.note}`;
function load() {
  const step = (name) => (fn) => timed(fn, 'step', name);
  globalThis.VB_WHERE_CALENDAR = (e) => timed(e.run, 'calendar', rowName(e));
  try {
    return loadModules({
      wrap: {
        'sim/events': { on: (on) => (kind, owner, fn) => on(kind, owner, timed(fn, 'event', `${kind} <- ${owner}`)) },
        'sim/commands': {
          register: (register) => (verb, V) =>
            register(verb, {
              ...V,
              check: timed(V.check, 'verb', `${verb}: check`),
              run: timed(V.run, 'verb', `${verb}: run`),
            }),
        },
        'sim/agents': {
          stepAgents: step('pawns: walking and working (stepAgents)'),
          rest: step('pawns: left free look again (rest)'),
        },
        'sim/player': { playerStep: step("the player's queue (playerStep)") },
        'sim/day': {
          takeDay: step("pawns take their day's tasks (takeDay)"),
          dutyRound: step('pawns on duty or lent (dutyRound)'),
          abed: step('the ill keep to bed (abed)'),
        },
        'sim/pastimes': { ownTime: step('pawns in their own time (ownTime)') },
        'sim/journeys': { siteLodgers: step('lodgers at a site (siteLodgers)'), dayAway: step('pawns away (dayAway)') },
      },
      source: {
        'sim/clock': (js) => {
          const probe = 'run: e.run,';
          if (js.split(probe).length !== 2)
            throw new Error(`tools/where.js: sim/clock's compile no longer has one "${probe}"`);
          return js.replace(probe, 'run: globalThis.VB_WHERE_CALENDAR ? globalThis.VB_WHERE_CALENDAR(e) : e.run,');
        },
      },
    });
  } finally {
    delete globalThis.VB_WHERE_CALENDAR;
  }
}
function main(argv) {
  const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
  const map = arg('--map', 'medium'),
    seed = Number(arg('--seed', 7)),
    scenario = arg('--scenario', 'populous'),
    warm = Number(arg('--warm', 48)),
    days = Number(arg('--days', 24)),
    top = Number(arg('--top', 40)),
    by = arg('--by', 'part');
  if (!SIZES[map]) throw new Error(`no map ${map}: ${Object.keys(SIZES).join(', ')}`);
  const VB = load(),
    Sim = VB.sim,
    from = arg('--load', null);
  for (const s of VB.REVIEW_STAGES) s.run = timed(s.run, 'review', `review ${s.at} ${s.owner}: ${s.note}`);
  let save = null;
  if (from) {
    const fs = require('fs'),
      zlib = require('zlib'),
      raw = fs.readFileSync(from),
      d = JSON.parse((from.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8'));
    save = d && d.build && d.save ? d.save : d; // a page save wraps the run
  }
  const it = VB.gen.generate(save ? save.seed : seed, {
    cols: save ? save.cols : SIZES[map][0],
    rows: save ? save.rows : SIZES[map][1],
    ...(save && save.lat != null ? { lat: save.lat } : {}),
  });
  let r;
  while (!(r = it.next()).done);
  const st = save ? Sim.load(r.value, save) : Sim.seed(r.value, seed, scenario);
  Sim.advance(st, Sim.DAY * warm);
  active = true;
  const t0 = now();
  Sim.advance(st, Sim.DAY * days);
  const total = now() - t0;
  active = false;
  let rows = [...acc.values()].filter((a) => a.calls > 0);
  const inParts = rows.reduce((s, a) => s + a.ms, 0);
  rows.push({ group: 'clock', name: "the clock's own loops (the rest)", ms: total - inParts, calls: 0 });
  if (by === 'group') {
    const g = new Map();
    for (const a of rows) {
      const e = g.get(a.group) || { group: a.group, name: '', ms: 0, calls: 0 };
      e.ms += a.ms;
      e.calls += a.calls;
      g.set(a.group, e);
    }
    rows = [...g.values()];
  }
  rows.sort((a, b) => b.ms - a.ms);
  const out = rows.map((a) => ({
    group: a.group,
    name: a.name,
    msPerDay: +(a.ms / days).toFixed(2),
    share: +((100 * a.ms) / total).toFixed(1),
    calls: a.calls,
  }));
  if (argv.includes('--json')) {
    console.log(
      JSON.stringify({ map, seed, scenario, days, living: st.living.length, msPerDay: total / days, rows: out }),
    );
    return;
  }
  console.log(
    `where a game day goes: ${from ? `from ${from}, year ${Math.floor(st.t / Sim.YEAR)}` : `${scenario} ${map}, seed ${seed}`}, ${st.living.length} living, ${(total / days).toFixed(0)} ms a game day (timed)`,
  );
  for (const o of top > 0 ? out.slice(0, top) : out)
    console.log(
      `${o.share.toFixed(1).padStart(5)}% ${o.msPerDay.toFixed(1).padStart(7)} ms  ${o.group.padEnd(8)} ${o.name}`,
    );
  if (top > 0 && out.length > top) {
    const rest = out.slice(top);
    console.log(
      `${rest
        .reduce((s, o) => s + o.share, 0)
        .toFixed(1)
        .padStart(5)}% in ${rest.length} more lines (--top 0)`,
    );
  }
}
if (require.main === module) main(process.argv.slice(2));
module.exports = { load, main };
