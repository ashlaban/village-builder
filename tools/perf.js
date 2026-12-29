// The profile report (VB-143): milliseconds per system per game day. Nothing is added to src/: this loader requires the modules in
// load.js's order and, right after each registers, wraps the coarse entry points listed in SYSTEMS in a timer, so the modules loaded after it
// destructure the wrapped functions. Time is exclusive (a wrapped call inside another counts for the inner one). Per-pawn steps (moving,
// working) are far too many to time one by one: the agents' step is timed whole, once a step (VB-205), and what is left of Sim.advance (the
// clock's own loops, the calendar's entries outside the named systems) is the remainder, reported as "agents and walking".
// Used by tools/sim.js: `const { load, result } = require('./perf.js')`; `load()` replaces require('../src/load.js').
require('./help.js')(__filename);
const { loadModules } = require('../tests/lib/load.js');
// @merge union: its entries merge by name: a system a key; the order is only the report's (tools/merge.js, VB-1679)
const SYSTEMS = {
  'jobs refresh and matching': {
    'sim/jobs': ['refreshJobs', 'refreshSteps', 'morningReview'],
    'sim/day': ['takeDay', 'dutyRound'],
  },
  // VB-108: the plans' share of the jobs line: a holder's review (sim/plans reviewed) and its land step, run inside refreshJobs and
  // timed apart (exclusive), so the jobs line above no longer holds them; the two together are the jobs line of before
  'plans: reviews': { 'sim/plans': ['reviewed', 'landStep'] },
  'talk and contacts': { 'sim/relations': ['talkHour'], 'sim/encounters': ['outdoors', 'partners'] },
  'daily life and births': {
    'sim/lifecycle': ['dailyLife', 'dailyDeaths'],
    'sim/meetings': ['nightCulture'],
    'sim/births': ['dailyBirths'],
  },
  'hunger and meals': { 'sim/hunger': ['feedHousehold', 'spoilGrain'], 'sim/help': ['askFood'] },
  // Slice 1, kin help booked (VB-219): what it added to help, the gift's check (the floor and the allowance) and goodwill's booking,
  // handovers and ends. Help's daily ask and the gift's moves and events (settleGift, help's gift until VB-216) stay in hunger and meals.
  // VB-304: the gathering (its choice at the autumn meetings, the border cases heard, the goers' packing) and the fair's hours
  'gathering and fair': {
    'sim/gathering': ['chooseGathering', 'settleGatherings', 'packStep', 'hearBorders'],
    'sim/fair': ['fairHour'],
  },
  'kin help and goodwill': { 'sim/exchange': ['assessGift'], 'sim/relations': ['book', 'passGoodwill', 'endGoodwill'] },
  herds: { 'sim/herds': ['herdsDay', 'spring'] },
  byre: { 'sim/byre': ['byreDay', 'autumnCounts'] },
  meadows: { 'sim/meadows': ['meadowsSpring', 'hayDecay'] },
  'paths and routes': { 'sim/paths': ['fadeWear'], 'sim/routes': ['refreshRoutes'] },
  trees: { 'sim/forest': ['growTrees'] },
  'the village year': { 'sim/round': ['villageYear'] }, // the year's reading, once in autumn (the moving round is off the clock)
  meetings: { 'sim/meetings': ['meetingStage'] },
  // VB-205: the agents' six-minute step (walking, working, and who wants work), and the strolls of those the planner found nothing for.
  'agents: walking and working': { 'sim/agents': ['stepAgents'] },
  'agents: idle strolls': { 'sim/pastimes': ['ownTime'] },
  // Slice 6a (VB-365, VB-2119): the crafts' own entry points, taken out of the lines that call them. Skills and occupations are called
  // once a working pawn's step (sim/work), so their line carries the timer's own cost of many small calls; textiles and smelting are
  // mostly reckoned inside their kinds' steps (the agents' line), and only the head's reads that other modules call are timed here.
  'slice 6a: skills and occupations': { 'sim/occupations': ['worked'], 'sim/skills': ['practise'] },
  'slice 6a: facilities': { 'sim/facilities': ['villageUpkeep', 'villageWork', 'offerUpkeep'] },
  'slice 6a: textiles': { 'sim/textile': ['rank'] },
  'slice 6a: tools and smelting': { 'sim/ironwork': ['wants', 'mended'] },
};
const now = () => Number(process.hrtime.bigint()) / 1e6;
const acc = {},
  stack = [];
let active = false;
function timed(f, name, system) {
  const a = (acc[system] = acc[system] || { ms: 0, calls: 0, longest: 0, longestName: '' });
  const lap = (run) => {
    const t0 = now();
    stack.push(0);
    try {
      return run();
    } finally {
      const total = now() - t0,
        inner = stack.pop(),
        self = total - inner;
      if (stack.length) stack[stack.length - 1] += total;
      a.ms += self;
      a.calls++;
      if (total > a.longest) {
        a.longest = total;
        a.longestName = name;
      }
    }
  };
  return function (...args) {
    if (!active) return f.apply(this, args);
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
function load() {
  const wrap = {};
  for (const [system, mods] of Object.entries(SYSTEMS))
    for (const [key, names] of Object.entries(mods)) {
      const group = (wrap[key] ||= {});
      for (const name of names) group[name] = (fn) => timed(fn, name, system);
    }
  return loadModules({ wrap });
}
// timeAdvance(Sim, st, hours): advances while timing; returns the wall time of the call in ms.
function timeAdvance(Sim, st, hours) {
  active = true;
  const t0 = now();
  try {
    Sim.advance(st, hours);
  } finally {
    active = false;
  }
  return now() - t0;
}
function reset() {
  for (const a of Object.values(acc)) Object.assign(a, { ms: 0, calls: 0, longest: 0, longestName: '' });
}
function result(totalMs, days) {
  const rows = Object.entries(acc).map(([system, a]) => ({
    system,
    ms: +a.ms.toFixed(1),
    msPerDay: +(a.ms / days).toFixed(2),
    share: 0,
    calls: a.calls,
    longestMs: +a.longest.toFixed(2),
    longestCall: a.longestName,
  }));
  const inSystems = rows.reduce((s, r) => s + r.ms, 0);
  rows.push({
    system: 'agents and walking (the rest of Sim.advance)',
    ms: +(totalMs - inSystems).toFixed(1),
    msPerDay: +((totalMs - inSystems) / days).toFixed(2),
    share: 0,
    calls: 0,
    longestMs: 0,
    longestCall: '',
  });
  for (const r of rows) r.share = +((100 * r.ms) / totalMs).toFixed(1);
  rows.sort((a, b) => b.ms - a.ms);
  return { totalMs: +totalMs.toFixed(1), days, msPerDay: +(totalMs / days).toFixed(2), systems: rows };
}
module.exports = { load, timeAdvance, result, reset };
