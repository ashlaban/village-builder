// @suite integration
// The hands' cap binds no planned field (Kim, 11 Dec 2026: the player and a head are free to overreach; the cap is the head's estimate
// for the fields it chooses itself). The playtest of 10 Dec: a lone settler's second Plant was cleared and broken, then held by "the
// household's hands till 1 field", and closed unsown at the window's end.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const st = Sim.seed(island(3), 3, 'solo', null, {}); // seed 3 (7 until lakes stood at their own level, 20 Dec 2026: its settler then walked hours to water)
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
assert.strictEqual(hh.members.length, 1, 'a lone settler');
// a team, as the lone settler had before it came with no oxen (Kim, 12 Dec): hoeing by hand alone sows one field a spring, so the cap's
// test needs the plough's pace to sow past it
{
  const cattle = hh.herds.map((h) => st.herds[h]).find((h) => h.species === 'cattle');
  for (let k = 0; k < 2; k++) VB['sim/herds'].addHead(st, cattle, 'm', st.t - 5 * Sim.YEAR, 'ox');
}
const tiles = [];
for (const [t, d] of bfs(st.w, f.house, 4, walkable(st.w)).dist)
  if (d >= 1 && tiles.length < 3 && !(st.w.trees[t] > 0) && K.goalWhy(st, id, 'plant', t) === null) tiles.push(t);
assert.strictEqual(tiles.length, 3, 'three open tiles to plant, past the cap');
for (const t of tiles) assert.strictEqual(Sim.plan(st, id, 'add', { plant: t }), true);
// a new field planned on free ground has the same hours in crop planning as on the ring and in Who goes where (Kim, 2 Jan 2027)
for (const t of tiles) {
  const [a, b] = [Sim.newGround(st, f.id, t, 'barley').hours, Sim.whoOffer(st, id, 'plant', t)];
  assert(a > 0 && Math.abs(a - b) < 1e-6, `a new field at ${t}: ${a} h in crop planning, ${b} h in Who goes where`);
}
// and a new hay meadow the same hours in animal planning
for (const m of Sim.newMeadows(st, hh.id, 4)) {
  const b = Sim.whoOffer(st, id, 'hay', m.tile);
  assert(
    b > 0 && Math.abs(m.hours - b) < 1e-6,
    `a meadow at ${m.tile}: ${m.hours} h in animal planning, ${b} h elsewhere`,
  );
}
// and a building the same hours on the build menu as in Who goes where: its work and its timber fetched, by the head's own estimate
{
  const { RUNGS } = VB['sim/ladder'],
    { STAGES } = VB['sim/timberhouse'],
    { hours, timber } = VB['sim/rules'].BUILD.timberHouse,
    list = STAGES.map((kind, i) => ({ kind, hours: hours[i], ...(i ? {} : { timber }) })),
    a = VB['sim/upgrade'].buildWork(st, id, list),
    b = Sim.whoOffer(st, id, 'upgrade', f.house, 1, 'timber');
  assert(f.rung !== 'shelter' ? Math.abs(a - b) < 1e-6 : b === 0, `a farmhouse: ${a} h on the menu, ${b} h elsewhere`);
  assert(a > RUNGS.timber.needs.hours, 'its timber is fetched too');
  assert(VB['sim/upgrade'].buildWork(st, id, list, true) >= a, 'all of it felled, where none from home is used');
}
const rules = new Set();
for (let h = 0; h < 26 * 24; h++) {
  Sim.advance(st, 1);
  for (const t of Sim.planView(st, id).tasks) if (t.waits && t.waits.why === 'unposted') rules.add(t.waits.rule);
}
const cap = Math.max(1, VB['sim/steps'].targetOf(st.plans.households.get(hh.id), 'fields').workable);
const sown = tiles.filter((t) => ['sown', 'growing'].includes((f.fields.find((x) => x.tile === t) || {}).stage));
assert(!rules.has('hands'), `no planned field held by the hands' cap: ${[...rules]}`);
assert(sown.length > cap, `more fields sown (${sown.length}) than the cap (${cap})`);
console.log(
  `plantcap: ${sown.length} of 3 planned fields sown past a cap of ${cap}; holds seen: ${[...rules].join(', ')}`,
);
