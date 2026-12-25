// @suite fast
// VB-713: who may hunt where, a rule of the culture (PRACTICES.hunting: free, landed, leave). A household between its own village's wood and
// a neighbour's hunts both under `free`, only its own under `landed`, and neither under `leave` without the alderman's leave (the verb
// grantHunt, at the autumn meeting); with no alderman `leave` acts as `landed`. A constructed state.
const assert = require('assert');
const VB = require('../src/load.js'),
  D = VB['sim/deer'],
  { PRACTICES } = VB['sim/customs'],
  { DEER } = VB['sim/rules'];
const { reachTiles } = VB['sim/walking'],
  { setOwner } = VB['sim/ownership'],
  { issue } = VB['sim/commands'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const rows = Array.from({ length: 14 }, (_, i) =>
  i < 3 ? 'FFFFFFFFFFFFFFFFFF' : i === 3 ? 'FFFF..........FFFF' : '..................',
);
const st = tinyState(tinyWorld(rows), [{ at: [9, 9], farms: 3, sizes: [6, 5, 4] }], { seed: 1 });
assert.strictEqual(PRACTICES.hunting.opts.length, 3, 'three options');
assert.strictEqual(PRACTICES.hunting.base, 'free', 'free is the base');
const hh = st.households[0],
  f = st.farmsteads[hh.farmstead],
  v = st.villages[f.village],
  w = st.w;
const edges = reachTiles(w, f.house, DEER.hunt.reach).filter((t) => D.edgeTile(w, t) && !w.dev[t]);
assert.ok(edges.length > 2, 'edge tiles within reach');
const nearT = edges[0],
  farT = edges[1];
for (const t of edges) setOwner(st, t, { type: 'village', id: f.village + 1 }); // a neighbour's wood, the nearer
setOwner(st, farT, { type: 'village', id: f.village }); // its own village's
const rule = (r) => {
  for (const c of Object.values(st.cenv.cultures)) c.practices = { ...(c.practices || {}), hunting: r }; // lint-allow: owner a constructed state
};
const g = () => D.ground(st, f.house, hh, f);
const said = () => st.record.filter((e) => e && e.kind === 'hunt').length;
rule('free');
assert.strictEqual(g(), nearT, 'free: the nearest edge, whoever holds it');
rule('landed');
assert.strictEqual(g(), farT, "landed: only its own village's");
setOwner(st, farT, { type: 'village', id: f.village + 2 });
assert.strictEqual(g(), -1, 'landed: none of its own in reach');
setOwner(st, farT, { type: 'household', id: hh.id });
assert.strictEqual(g(), farT, "landed: the household's own");
rule('leave');
setOwner(st, farT, { type: 'village', id: f.village });
v.alderman = null;
assert.strictEqual(g(), farT, 'leave without an alderman acts as landed');
assert.strictEqual(said(), 0, 'asking says nothing: the page asks too');
const look = () =>
  VB['sim/kinds'].KINDS.hunt.available(st, hh, f, { season: 2, sday: 1, doy: 25, day: 25, hour: 8 }, () => {});
look();
assert.strictEqual(said(), 1, 'said as the household looks for game');
look();
assert.strictEqual(said(), 1, 'said once a village');
const a = st.households[st.farmsteads[v.farmsteads[0]].household].holder;
v.alderman = a;
assert.strictEqual(g(), -1, 'leave: neither without the grant');
const give = (actor) =>
  issue(st, { actor, verb: 'grantHunt', target: v.id, args: { households: [hh.id] }, source: 'meeting' });
assert.notStrictEqual(give(a + 1000), true, 'only the alderman gives leave');
assert.strictEqual(give(a), true, 'the alderman gives leave');
assert.strictEqual(g(), farT, 'leave: its own land, with the grant');
setOwner(st, farT, { type: 'village', id: f.village + 2 });
assert.strictEqual(g(), -1, "leave: not a neighbour's, even with the grant");
console.log('hunting ok');
