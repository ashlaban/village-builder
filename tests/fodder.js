// @suite integration
// Spare grain for the animals (sim/fodder; Kim, 27 Dec 2026): where the hay is short, grain a household holds beyond its need to the
// harvest after next stands for up to half of it, four rations a hay unit, mixed in day by day so that the hay lasts the stall; a farm with
// none to spare slaughters as before. On the small island of tests/lib/probe.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  probe = require('./lib/probe.js');
const F = VB['sim/fodder'],
  Byre = VB['sim/byre'],
  Stores = VB['sim/stores'],
  { herdsOf, dailyHay } = VB['sim/herds'],
  { spare } = VB['sim/spare'],
  { dailyNeed, floorOf } = VB['sim/hunger'],
  { HERD, YEAR_DAYS, cal } = VB['sim/rules'],
  { setClock } = require('./lib/clock.js');
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-6, `${m}: ${a}, not ${b}`);
// a household with a herd on day `doy`, `hay` winters of hay and, given `grain`, that much to spare
const setup = (doy, hay, grain) => {
  const st = probe.state();
  setClock(st, doy * 24);
  const hh = st.households.find((h) => !h.dissolved && h.herds.length),
    day = herdsOf(st, hh).reduce((n, hd) => n + dailyHay(hd), 0);
  assert(day > 0);
  hh.goods.hay = 0;
  Stores.put(st, hh, 'hay', hay * day * HERD.stallDays, 'mow');
  hh.grain = { barley: floorOf(st, hh) };
  if (grain) {
    hh.grain = { barley: 1e5 };
    hh.grain = { barley: 1e5 - spare(st, hh, 'feed') + grain };
  }
  return { st, hh, day };
};
const heads = (st, hh) =>
  herdsOf(st, hh).reduce((n, h) => n + (h.species === 'cattle' ? h.head.length : h.ewes + h.rams + h.lambs), 0);
const culls = (st, hh) => herdsOf(st, hh).reduce((n, h) => n + (h.cull || []).reduce((k, e) => k + (e.lot || 1), 0), 0);
{
  // what it feeds: hay alone with none to spare; with it, the grain at its rate, never more than the hay's own share again
  const none = setup(31, 0.8, 0),
    some = setup(31, 0.8, 8),
    much = setup(31, 0.4, 5000);
  near(F.fodderHeld(none.st, none.hh), none.hh.goods.hay, 'hay alone');
  near(F.fodderHeld(some.st, some.hh), some.hh.goods.hay + 8 / F.FODDER.perHay, 'and the grain');
  near(F.fodderHeld(much.st, much.hh), 2 * much.hh.goods.hay, 'half of it hay');
  much.hh.goods.hay = 0;
  assert.strictEqual(F.fodderHeld(much.st, much.hh), 0, 'no beast lives on grain alone');
}
{
  // spare is what stays though the next harvest fails, and eating to the harvest takes nothing from it
  const { st, hh } = setup(31, 1, 0);
  hh.grain = { barley: floorOf(st, hh) + 1.5 * YEAR_DAYS * dailyNeed(st, hh) };
  assert.strictEqual(spare(st, hh, 'feed'), 0, "a year and a half's food is not spare");
  const rich = setup(33, 1, 100);
  setClock(rich.st, 40 * 24);
  rich.hh.grain.barley -= 7 * dailyNeed(rich.st, rich.hh);
  near(spare(rich.st, rich.hh, 'feed'), 100, 'as much a week on');
  rich.hh.grain.barley -= 60;
  rich.hh.goods.flour = (rich.hh.goods.flour || 0) + 60;
  near(spare(rich.st, rich.hh, 'feed'), 100, 'and as much with some of it ground');
}
{
  // a stall day: with enough hay, hay alone; short of it, grain from the first day, so that the same mix lasts to the end
  const full = setup(33, 1, 5000),
    fullGrain = Sim.grainOf(full.hh);
  assert(F.feed(full.st, full.hh, full.day, 10));
  near(Sim.grainOf(full.hh), fullGrain, 'no grain while the hay lasts');
  const { st, hh, day } = setup(33, 1, 5000);
  hh.goods.hay = 7.5 * day; // for ten days
  const g0 = Sim.grainOf(hh);
  for (let left = 10; left > 0; left--) assert(F.feed(st, hh, day, left), `fed with ${left} days left`);
  near(hh.goods.hay, 0, 'the hay used up on the last');
  near(g0 - Sim.grainOf(hh), 2.5 * day * F.FODDER.perHay, 'the grain for what was short');
}
{
  // the autumn count and the short barn in winter: the farm with grain to spare keeps what the other must slaughter
  const count = (grain) => {
    const { st, hh } = setup(31, 0.6, grain);
    Byre.autumnCount(st, hh);
    return heads(st, hh) - culls(st, hh);
  };
  assert(count(5000) > count(0), `kept ${count(5000)} with grain, ${count(0)} without`);
  const winter = (grain) => {
    const { st, hh } = setup(33, 0.6, grain);
    Byre.byreDay(st, cal(st.t));
    return culls(st, hh);
  };
  assert(winter(0) > 0, 'the hay runs short');
  assert.strictEqual(winter(5000), 0, 'and with grain none need go');
}
console.log('fodder: ok');
