// @suite integration
// The one rule by which a head builds a workshop (sim/workshops; design.md, When a workshop is worth building): the smithy, the two
// furnaces and the pottery alike are built where what they save and what neighbours pay repays them within WORKSHOP.repay years, an hour of
// craft costing nothing until it is taken from the fields, by one of the best few hands of a neighbourhood where it works for others.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  { fitHomes, setTools, setHours } = require('./lib/tools.js');
const S = VB['sim/workshops'],
  I = VB['sim/ironwork'],
  Records = VB['sim/facilityrecords'],
  Stores = VB['sim/stores'],
  Targets = VB['sim/targets'],
  { hexSteps } = VB['sim/hex'],
  { landRate } = VB['sim/crops'];
const { WORKSHOP, SHOPS } = S;
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`);
assert.deepStrictEqual(
  [...SHOPS.keys()],
  ['furnace/bloomery', 'furnace/copper', 'pottery', 'smithy', 'tilekiln'],
  'the workshops',
);

const st = Sim.seed(island(7), 7, 'populous');
fitHomes(st); // no ironware ordered: the tools' work alone
for (const fac of st.facilities) if (fac && SHOPS.has(fac.kind)) Records.raze(st, st.farmsteads[fac.farm], fac.kind);
const hs = st.liveHouseholds
  .map((id) => st.households[id])
  .filter((h) => h.farmstead !== null && h.holder !== null && st.farmsteads[h.farmstead].household === h.id);
const farm = (h) => st.farmsteads[h.farmstead],
  reach = (a, b) => hexSteps(st.w, farm(a).house, farm(b).house) <= WORKSHOP.reach,
  skill = (h, level) => {
    for (const id of h.members) st.pawns[id].skills = { smithing: { level, at: st.t } };
  };
const hold = (h, good, n) => {
  Stores.take(st, h, good, Stores.heldOf(h, good), 'plot');
  if (n > 0) Stores.put(st, h, good === 'stone' ? 'stone/granite' : good, n, 'plot');
};
for (const h of hs) setHours(h, 250); // a farm's year of tool work

// --- the smithy: its neighbours' pay counts, where only its own tools did
const a = hs.map((h) => [hs.filter((o) => o !== h && reach(h, o)).length, h]).sort((x, y) => y[0] - x[0])[0][1],
  W = SHOPS.get('smithy');
const alone = I.smithyBrings(st, a, farm(a));
assert.ok(
  alone.paid > 0 && alone.saves > 0 && alone.hours > 0,
  `it saves its own and earns of others: ${JSON.stringify(alone)}`,
);
near(alone.paid / alone.hours, I.smithRate(), "neighbours' mendings paid by the hour");
assert.ok(
  S.gainOf(st, a, farm(a), W) * WORKSHOP.repay >= S.costOf(W),
  'with many neighbours and no forge, a smithy repays',
);
// what another smith covers is no demand (Kim, 24 Dec 2026), be this one the better; what is beyond his hours is
for (const h of hs) skill(h, 0.1);
skill(a, 0.9);
const b = hs.find((o) => o !== a && reach(a, o));
Records.seedOn(st, farm(b), 'smithy');
const second = I.smithyBrings(st, a, farm(a)),
  clients = I.clientsOf(st, b, farm(b)).filter((o) => o !== a && reach(a, o));
assert.ok(clients.length > 0 && second.paid < alone.paid, `the forge covers its own: ${second.paid} of ${alone.paid}`);
const spare = Targets.TARGET.spareHours;
Targets.TARGET.spareHours = 0;
const all = I.smithyBrings(st, a, farm(a)).paid,
  tools = (I.yearBlooms(st, b) / I.TOOLS.mendIron) * I.TOOLS.mendHours * I.smithRate();
near(all, alone.paid - tools, 'a smith with no hours to spare covers nothing but his own');
Targets.TARGET.spareHours = 1;
const part = I.smithyBrings(st, a, farm(a)).paid;
assert.ok(part > second.paid && part < all, `one with a few covers a part: ${part}`);
Targets.TARGET.spareHours = spare;
Records.raze(st, farm(b), 'smithy');

// --- an hour of craft costs nothing beside the fields, and what land work brings beyond (Kim, 24 Dec 2026)
{
  const spare = Targets.hands(st, a) * Targets.TARGET.spareHours,
    upkeep = Records.FACILITY.smithy.upkeep, // of the hours it takes
    shop = (hours) => ({ ...W, brings: () => ({ saves: 0, paid: 1000, hours: hours - upkeep }) });
  near(S.gainOf(st, a, farm(a), shop(spare)), 1000, 'idle hours are free');
  near(S.gainOf(st, a, farm(a), shop(spare + 10)), 1000 - 10 * landRate(), 'hours taken from the fields are not');
  near(
    S.gainOf(st, a, farm(a), { ...shop(0), brings: () => ({ saves: 5, paid: 0, hours: 0, once: 30 }) }),
    5 + 30 / WORKSHOP.repay,
    'what comes once is spread over the years',
  );
}

// --- the best few hands of a neighbourhood think of one that works for neighbours; a furnace is for its own farm
{
  const by = hs.filter((o) => o !== a && reach(a, o));
  assert.ok(by.length >= WORKSHOP.rivals, 'neighbours enough');
  skill(a, 0.4);
  by.forEach((o, i) => skill(o, i < WORKSHOP.rivals - 1 ? 0.8 : 0.1));
  assert.ok(S.wantedNow(st, a, 'smithy') > 0, 'the third best hand thinks of a smithy');
  skill(by[WORKSHOP.rivals - 1], 0.8);
  assert.strictEqual(S.wantedNow(st, a, 'smithy'), 0, 'the fourth does not');
  skill(by[WORKSHOP.rivals - 1], 0.1);
}

// --- the furnaces weigh their cost: with ore, for iron short; not with iron enough and nobody asking, nor with no ore
{
  const B = 'furnace/bloomery';
  hold(a, 'ore/bog', 0);
  assert.strictEqual(S.wantedNow(st, a, B), 0, 'no ore: no bloomery');
  hold(a, 'ore/bog', I.oreLoads('bog'));
  setTools(a, 0.3);
  setHours(a, 500);
  hold(a, 'metal/iron', 0);
  const P = st.plans.households.get(a.id);
  VB['sim/seasonal'].goodTargets(st, P, a);
  assert.ok(S.wantedNow(st, a, B) > 0, 'ore, and iron to buy else: a bloomery');
  setTools(a, 1);
  setHours(a, 20); // little tool work: hardly any iron a year
  VB['sim/seasonal'].goodTargets(st, P, a);
  assert.strictEqual(S.wantedNow(st, a, B), 0, 'hardly any iron used: it does not repay');
  // asked for by a neighbour no maker serves, it does
  const o = st.farmsteads.find(
    (g) => g.village === farm(a).village && g.household !== null && g.household !== a.id,
  ).household;
  (st.asks ||= { open: {}, tally: {} }).open['metal/iron'] = [
    { household: o, n: 2, made: st.t, basis: 'swap', maker: null, sought: 0 },
  ];
  assert.ok(S.unserved(st, a, 'metal/iron').pay > 0 && S.wantedNow(st, a, B) > 0, "a neighbour's ask counts");
  st.asks.open['metal/iron'][0].maker = b.id;
  assert.strictEqual(S.unserved(st, a, 'metal/iron').n, 0, 'one a maker has taken on does not');
  delete st.asks.open['metal/iron'];
  setHours(a, 250);
}

// --- the loads: all four gather the stone they lack and fetch clay from afar; the smithy's iron is beyond the tools'
{
  setTools(a, 0.4);
  hold(a, 'stone', 0);
  delete a.workshops;
  assert.ok(!S.wantsStone(st, a), 'none meant: no stone gathered');
  for (const [what, shop] of SHOPS) {
    a.workshops = { [what]: 1 };
    assert.ok(S.wantsStone(st, a), `${what}: its stone gathered`);
    hold(a, 'stone', shop.takes.stone);
    assert.ok(!S.wantsStone(st, a), `${what}: the stone home, no more`);
    hold(a, 'stone', 0);
  }
  a.workshops = { smithy: 1 };
  assert.strictEqual(S.keeps(a, 'metal/iron'), I.SMITHY.iron, 'iron kept for the anvil');
  delete a.workshops;
  hold(a, 'stone', I.SMITHY.stone);
  hold(a, 'metal/iron', I.SMITHY.iron);
  const why = () => VB['sim/makings'].makingOf('smithy').why(st, a, farm(a));
  assert.match(why() || '', /^a smithy needs 1 more bloom of iron$/, "the tools' mending comes first");
  // the same as data (sim/makings needs): a row a good, met or not, how much is held of how much is needed
  const needs = () => VB['sim/makings'].makingOf('smithy').needs(st, a, farm(a));
  const row = (good) => needs().find((p) => p.k === good);
  assert.deepStrictEqual(
    needs().map((p) => [p.k, p.sort, p.unit, p.met]),
    [
      ['stone', 'material', 'loads', true],
      ['metal/iron', 'material', 'blooms', false],
    ],
    `the smithy's needs: ${JSON.stringify(needs())}`,
  );
  assert.strictEqual(row('metal/iron').have, I.SMITHY.iron, 'the iron held');
  near(row('metal/iron').need, I.SMITHY.iron + I.mendingNeed(st, a), "the anvil's and the mending's");
  a.goal = 'smithy';
  near(row('metal/iron').need, I.SMITHY.iron, 'the goal goes before the mending');
  delete a.goal;
  hold(a, 'metal/iron', I.SMITHY.iron + I.mendingNeed(st, a));
  assert.strictEqual(why(), null, 'the iron beyond it: it may be begun');
  assert.ok(
    needs().every((p) => p.met),
    'every need met',
  );
  for (const what of SHOPS.keys()) assert.ok(VB['sim/makings'].makingOf(what).needs, `${what}: its needs as data`);
}
// what the page reads: each with its cost, its gain and what is lacking
for (const V of S.workshopsView(st, a.id)) {
  assert.ok(V.cost > 0 && V.gain >= 0, `${V.what}: ${JSON.stringify(V)}`);
  assert.strictEqual(V.repays, V.gain * WORKSHOP.repay >= V.cost - 1e-9, `${V.what}: whether it repays`);
}
console.log('workshops ok: one rule of cost and gain for the smithy, the furnaces and the pottery');
