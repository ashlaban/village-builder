// @suite fast
// The table of distances between households, and what each has to spare (Kim, 26 Dec 2026): the table says what the ground says, after a farm
// is added and a house moved too; the neighbours come nearest first; a household counts what it can spare once, as the night's planning
// begins, a buyer chooses by that count, and a seller whose store has gone since is not asked.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR, DAY, SPEED, TICKS } = VB['sim/rules'],
  { hexSteps } = VB['sim/hex'],
  { hoursBetween } = VB['sim/villagehours'],
  { MORNING } = VB['sim/plandays'];
const Ways = VB['sim/farmways'],
  ForSale = VB['sim/forsale'],
  Food = VB['sim/foodbuy'],
  Stores = VB['sim/stores'];
const plain = () => tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(40)));

// ---- the table ----
{
  const st = tinyState(
    plain(),
    [
      { at: [8, 6], farms: 4 },
      { at: [30, 6], farms: 3 },
    ],
    { seed: 3 },
  );
  const right = (when) => {
    for (const f of st.farmsteads) {
      for (const g of st.farmsteads) {
        const steps = hexSteps(st.w, f.house, g.house);
        assert.strictEqual(Ways.stepsApart(st, f, g), steps, `steps ${when}`);
        const land = hoursBetween(st, f.village, g.village, 'land');
        assert.strictEqual(Ways.hoursApart(st, f, g), Math.max(land, steps / SPEED), `hours ${when}`);
      }
      const near = [...Ways.neighbours(st, f, 1000)],
        others = st.liveHouseholds.filter((id) => st.households[id].farmstead !== f.id);
      assert.deepStrictEqual(
        near.map(([o]) => o.id).sort((a, b) => a - b),
        others,
        `every other household ${when}`,
      );
      for (const [i, [o, g, d]] of near.entries()) {
        assert.strictEqual(st.farmsteads[o.farmstead], g);
        const p = near[i - 1];
        assert(!p || p[2] < d || (p[2] === d && p[0].id < o.id), `nearest first ${when}`);
      }
      const reach = near[1][2];
      assert.deepStrictEqual(
        [...Ways.neighbours(st, f, reach)],
        near.filter((x) => x[2] <= reach),
        'none beyond the reach',
      );
    }
  };
  right('at the start');
  const f = st.farmsteads[0],
    from = f.house;
  f.house = from + 3; // lint-allow: owner a test moves a house
  VB['sim/events'].emit(st, 'houseMoved', { f, from, walk: 0 });
  right('after a house moved');
}

// ---- the count ----
{
  const st = tinyState(plain(), [{ at: [6, 8], farms: 2, sizes: [5, 5] }], { seed: 4 });
  st.t = YEAR + 5 * DAY; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
  const [buyer, seller] = st.households,
    best = () => Food.bestBuy(st, buyer, Food.shortOf(st, buyer));
  Stores.take(st, buyer, 'grain', Stores.grainOf(buyer) * 0.8, 'away');
  Stores.put(st, seller, 'grain', 1500, { kind: 'plot' }, { barley: 1500 });
  Stores.put(st, buyer, 'tar', 4, 'away');
  assert.strictEqual(best(), null, 'nobody has counted yet, so nobody is known to sell');
  ForSale.countAll(st);
  assert.strictEqual(ForSale.offered(seller, 'grain'), VB['sim/spare'].spare(st, seller, 'sell'), 'its own reckoning');
  assert.strictEqual(ForSale.offered(buyer, 'grain'), 0);
  assert.strictEqual(best()?.from, seller);
  Stores.take(st, seller, 'grain', Stores.grainOf(seller) * 0.9, 'away');
  assert(ForSale.offered(seller, 'grain') > 0, 'the count stands');
  assert.strictEqual(best(), null, 'but what has gone since is not promised');
  Sim.advance(st, (MORNING.from + 1) / TICKS);
  assert.strictEqual(ForSale.offered(seller, 'grain'), 0, 'counted again as the next planning begins');
}
console.log('farmways: ok');
