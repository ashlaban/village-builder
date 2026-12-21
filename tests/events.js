// @suite integration
// VB-229: the event channel. Every kind has an emitter and a subscriber; subscribers run at once, in the order they registered; registering
// closes with the registries; a subscriber whose command is refused changes nothing further.
const assert = require('assert');
const { scan, problems } = require('../tools/events.js');
const kinds = scan();
assert.deepStrictEqual(problems(kinds), []);
for (const k of ['claimTaken', 'border', 'bullLent'])
  assert(
    kinds[k] && kinds[k].subscribers.every((s) => s.startsWith('sim/relations') || s.startsWith('sim/stories')),
    k,
  ); // sim/stories: a story of it (VB-523)
assert.strictEqual(
  problems({ x: { emitters: ['a:1'], subscribers: [] }, y: { emitters: [], subscribers: ['b:2'] } }).length,
  2,
  'both kinds of orphan fail',
);

const VB = require('../src/load.js'),
  Events = VB['sim/events'],
  { issue } = VB['sim/commands'],
  Sim = VB.sim,
  G = VB.gen;
const { generated } = require('./lib/worlds.js');
const seen = [];
Events.on('test', 'test', (st, d) => seen.push(['a', d.n]));
Events.on('test', 'test', (st, d) => seen.push(['b', d.n]));
Events.emit({}, 'test', { n: 1 });
Events.emit({}, 'none', { n: 2 });
assert.deepStrictEqual(
  seen,
  [
    ['a', 1],
    ['b', 1],
  ],
  'at once, in registration order; an unheard kind does nothing',
);

// VB-2123: subscribers run in the order of their modules' names, a module's own in the order it subscribed, never in the load order
const ran = [];
Events.on('ordered', 'sim/b', () => ran.push('b1'));
Events.on('ordered', 'sim/a', () => ran.push('a1'));
Events.on('ordered', 'sim/b', () => ran.push('b2'));
Events.on('ordered', 'sim/a', () => ran.push('a2'));
Events.emit({}, 'ordered', {});
assert.deepStrictEqual(ran, ['a1', 'a2', 'b1', 'b2'], 'by owner, then as subscribed');

// a subscriber that issues a command and is refused changes nothing further, and the next subscriber still runs
let why, st, before;
const dump = () => JSON.stringify(st, (k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));
Events.on('refuse', 'test', (s) => {
  before = dump();
  why = issue(s, { actor: 999999, verb: 'work', target: -1, args: {}, source: 'planner' });
});
Events.on('refuse', 'test', () => seen.push('after'));
const island = generated(7, { cols: 120, rows: 85 });
st = Sim.seed(island, 7, 'heirs');
assert.throws(
  () => Events.on('late', 'test', () => {}),
  /load time/,
  'sealed with the registries (the seed sealed them)',
);
Events.emit(st, 'refuse', {});
assert.strictEqual(typeof why, 'string', 'the command is refused with a reason');
assert.strictEqual(dump(), before, 'a refused command changes nothing');
assert.strictEqual(seen[seen.length - 1], 'after', 'the next subscriber still runs');
console.log(`events: ${Object.keys(kinds).length} kinds, each emitted and subscribed; a refused command is inert`);
