// @suite fast
// Charcoal (VB-2246, sim/charcoal; design.md, Goods, production and animals; Kim, 24 Dec 2026: "charcoal should already be in the game?"): a
// burning fells trees of the village's wood and gives sacks, carried home; a household with a smithy or a furnace wants it, burns it itself
// or buys it, and the woodpile is never touched. A smelting takes charcoal for its firewood at the same cost in wood and hours; the work at a
// forge burns a little of the smith's, and waits without. On tiny villages: one by a wood, one with none.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js'),
  { setTools } = require('./lib/tools.js');
const { CHARCOAL, KINDS } = VB['sim/charcoal'],
  I = VB['sim/ironwork'],
  Stores = VB['sim/stores'],
  Targets = VB['sim/targets'],
  Goods = VB['sim/goods'],
  Fair = VB['sim/fair'],
  Sale = VB['sim/woodsale'],
  { ECON, YEAR, cal } = VB['sim/rules'];
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a}, not ${b}`);
const village = (land, farms = 3) =>
  tinyState(
    tinyWorld(Array.from({ length: 12 }, () => land.repeat(4) + '.'.repeat(36))),
    [{ at: [8, 6], farms, sizes: [6, 5, 5].slice(0, farms) }],
    { seed: 4 },
  );
const smithyAt = (st, hh) => VB['sim/facilityrecords'].seedOn(st, st.farmsteads[hh.farmstead], 'smithy');
const posts = (st, kind, hh) => {
  const out = [];
  VB['sim/kinds'].KINDS[kind].available(st, hh, st.farmsteads[hh.farmstead], cal(st.t), (key, site, x) =>
    out.push({ key, site, ...x }),
  );
  return out;
};
const review = (st, hh) => {
  for (const x of st.plans.households.get(hh.id).season)
    if (x.what.target && x.what.target.good === 'charcoal') x.what.target.level = Targets.need(st, hh, 'charcoal');
};
const pile = (st) => st.households.map((h) => h.goods.wood);

// --- wanted by who burns it, burnt in the village's wood on any day of the year, the woodpile left alone
{
  const st = village('F'),
    [smith, other] = st.households;
  smithyAt(st, smith);
  review(st, smith);
  assert.strictEqual(Targets.need(st, smith, 'charcoal'), I.SMITHY.stock, 'a smithy keeps a stock');
  assert.strictEqual(Targets.need(st, other, 'charcoal'), 0, 'a farm without a forge or a furnace wants none');
  assert.ok(VB['sim/deal'].needValue(st, smith, 'charcoal', 1) > 0, 'its lack is a want like any other');
  assert.strictEqual(posts(st, 'burncharcoal', other).length, 0, 'and burns none');
  const t0 = st.t;
  for (const season of [0, 1, 2, 3]) {
    st.t = YEAR + (season * YEAR) / 4 + 10; // lint-allow: owner a test sets the clock
    assert.strictEqual(posts(st, 'burncharcoal', smith).length, 1, `burnt in season ${season}`);
  }
  st.t = t0;
  const [p] = posts(st, 'burncharcoal', smith),
    v = st.villages[0],
    site = KINDS.burncharcoal.draw(st, { ...p, kind: 'burncharcoal', owner: { type: 'household', id: smith.id } });
  assert.ok(v.wood.includes(site), "on a tile of the village's wood");
  const trees = st.w.trees[site],
    piles = pile(st),
    a = {};
  KINDS.burncharcoal.make(st, a, { site }, 1, smith);
  near(st.w.trees[site], trees - CHARCOAL.trees, 'its trees felled');
  near(a.load, CHARCOAL.sacks, 'its sacks in the hand');
  assert.strictEqual(Stores.heldOf(smith, 'charcoal'), 0, 'none in the store before it is carried home');
  const home = KINDS.burncharcoal.methods[0].steps.find((x) => x.prim === 'unload');
  home.deliver(st, null, smith, st.farmsteads[smith.farmstead], a);
  near(Stores.heldOf(smith, 'charcoal'), CHARCOAL.sacks, 'carried home');
  assert.strictEqual(posts(st, 'burncharcoal', smith).length, 0, 'the stock held: no more burnt');
  assert.deepStrictEqual(pile(st), piles, 'no firewood burnt to charcoal');
  // a last tree gives its part; a bare tile nothing
  st.w.trees[site] = 1;
  KINDS.burncharcoal.make(st, a, { site }, 1, smith);
  near(a.load, CHARCOAL.sacks / CHARCOAL.trees, 'one tree, its part');
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants');
}

// --- a bloom costs what it did: the wood of two trees, 6 loads of firewood, and the hours of felling and cutting them
{
  const loads = 6,
    was = { trees: loads / ECON.woodPerTrip, hours: loads * 1.5 },
    burnings = I.IRON.charcoal / CHARCOAL.sacks,
    now = { trees: burnings * CHARCOAL.trees, hours: burnings * CHARCOAL.hours };
  for (const k of ['trees', 'hours'])
    assert.ok(Math.abs(now[k] / was[k] - 1) <= 0.1, `a bloom's ${k}: ${was[k]} before, ${now[k]} now`);
}

// --- the forge's fire: the smith's charcoal, by the hour; without it no iron work, and the tools mended in wood alone
{
  const st = village('F'),
    [smith, client] = st.households;
  smithyAt(st, smith);
  for (const h of [smith, client]) {
    setTools(h, 0.6);
    Stores.put(st, h, 'metal/iron', 2, 'smelt');
  }
  assert.strictEqual(I.forgeOf(st, client).household, smith.id, "the client's tools go to the smith");
  assert.strictEqual(I.mended(st, client, 'axe'), 0, 'no charcoal at the forge: a sound tool waits');
  assert.strictEqual(I.forged(st, smith, smith.holder, 'axe'), 0, 'nor is a tool forged');
  assert.strictEqual(posts(st, 'forge', smith).length + posts(st, 'mendtools', client).length, 0, 'nor posted');
  setTools(client, 0.4);
  assert.strictEqual(I.ceiling(st, client, 'axe'), 0.5, 'mended to a wooden one');
  setTools(client, 0.6);
  Stores.put(st, smith, 'charcoal', 2, 'charburn');
  assert.strictEqual(I.mended(st, client, 'axe'), 1, 'with charcoal it is mended');
  const burnt = I.mendHoursOf('axe') * I.SMITHY.fuel;
  near(Stores.heldOf(smith, 'charcoal'), 2 - burnt, "the smith's charcoal burnt");
  assert.strictEqual(I.forged(st, smith, smith.holder, 'axe'), 1, 'and forged');
  near(Stores.heldOf(smith, 'charcoal'), 2 - burnt - I.forgeHoursOf('axe') * I.SMITHY.fuel, 'the hours of the forging');
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants');
}

// --- where there is no wood it is bought at a neighbour's door, and is a good of the gathering
{
  const g = Goods.goodOf('charcoal');
  assert.ok(g.unit === 'sack' && g.quantum === CHARCOAL.sacks && Fair.FAIR.goods.includes('charcoal'), 'a back load');
  const perHour = VB['sim/norms'].norm('worth', 'charcoal') / CHARCOAL.hours;
  near(perHour, 0.5, "customary worth by its hours, as tar's");
  const st = village('.'),
    [seller, smith] = st.households;
  smithyAt(st, smith);
  review(st, smith);
  Stores.put(st, seller, 'charcoal', 2 * CHARCOAL.sacks, 'away');
  for (const h of st.households) Stores.put(st, h, 'grain', 400, 'harvest', { barley: 400 });
  assert.strictEqual(posts(st, 'burncharcoal', smith).length, 0, 'no wood: none burnt');
  assert.ok(
    Sale.goodShort(st, smith, 'charcoal') > 0 && Sale.spare(st, seller, 'charcoal') > 0,
    'one lacks, one spares',
  );
  const sold = () => (st.woodSales && st.woodSales.charcoal ? st.woodSales.charcoal.sales : 0);
  for (let d = 0; d < 48 && !sold(); d++) Sim.advance(st, YEAR / 48);
  assert.ok(sold() >= 1 && st.woodSales.charcoal.rations > 0, `sold at the door: ${JSON.stringify(st.woodSales)}`);
}

// --- played on: the smith's household burns its own
{
  const st = village('F'),
    [smith] = st.households;
  smithyAt(st, smith);
  const got = () => smith.ledger.concat(smith.totals || []).some((e) => e.kind === 'charburn' && e.n > 0);
  for (let d = 0; d < 48 && !got(); d++) Sim.advance(st, YEAR / 48);
  assert.ok(got(), 'a burning within the year');
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants');
}
console.log(
  'charcoal ok: burnt in the wood, for the smithy and the furnaces, by the hour of work; bought where no wood is',
);
