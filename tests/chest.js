// @suite fast
// The chest (sim/chest): a house with grain beyond its need means to lay metal by, one short of food lets it go; the chest is counted in the
// estate, and what is given of it is fetched as metal and kept by the house that has it; who needs iron for tools is served before who saves.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR_DAYS } = VB['sim/rules'];
const Stores = VB['sim/stores'],
  Terms = VB['sim/terms'],
  Targets = VB['sim/targets'],
  { CHEST, give } = VB['sim/chest'];
const { dailyNeed } = VB['sim/hunger'];
const IRON = 'metal/iron',
  COPPER = 'metal/copper',
  worth = (good) => VB['sim/norms'].norm('worth', good),
  near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a}, not ${b}`);
const stage = VB.REVIEW_STAGES.find((s) => s.owner === 'sim/chest');
const map = [
  '..............',
  '...FF.........',
  '...FF.........',
  '..............',
  '..............',
  '..............',
];
const st = tinyState(tinyWorld(map), [{ at: [3, 4], farms: 2, sizes: [5, 4] }], { seed: 7 });
const [a, b] = st.households,
  look = (hh) =>
    stage.run(st, { plan: st.plans.households.get(hh.id) ?? { holder: { type: 'household', id: hh.id } } }),
  year = (hh) => dailyNeed(st, hh) * YEAR_DAYS,
  setGrain = (hh, n) => (hh.grain = { barley: n });

// plenty of grain: at most a step a season, and the iron is part of what the house needs
setGrain(a, 10 * year(a));
const use = Targets.useOf(st, a, IRON);
look(a);
assert.deepStrictEqual(a.chest, { [IRON]: CHEST.step }, 'a step laid by, of iron where no copper is to be had');
near(Targets.need(st, a, IRON), use + CHEST.step, 'it is iron the house now lacks');
assert.ok(!Targets.saves(st, a, IRON) || use === 0, 'its tools lack iron first');
look(a);
assert.deepStrictEqual(a.chest, { [IRON]: CHEST.step }, 'what it still waits for is not asked for twice');
Stores.put(st, a, IRON, use, 'start');
assert.ok(Targets.saves(st, a, IRON), 'its tools served, it lacks only its savings');
Stores.put(st, a, IRON, CHEST.step, 'start');
look(a);
assert.deepStrictEqual(a.chest, { [IRON]: 2 * CHEST.step }, 'the next step once it has the first');

// a maker's reserve is for who needs iron, not for who saves it, and its own savings come after it
const spec = Targets.madeOf(IRON),
  reserve = 5;
Targets.MADE.set(IRON, { ...spec, reserve: () => reserve });
assert.strictEqual(Targets.leftFor(st, a, b, IRON, 7), 2, 'a saver has what is beyond the reserve');
assert.strictEqual(Targets.leftFor(st, b, a, IRON, 7), 7, 'one who needs it has all');
near(Targets.need(st, a, IRON), use, "a maker's savings hold nothing back from its buyers while its reserve is short");
Targets.MADE.set(IRON, spec);

// counted in the estate, no more than is held; iron and copper together, to the nearest whole pieces
assert.strictEqual(Terms.chestWorth(a), CHEST.step * worth(IRON));
const estate = Terms.estateWorth(st, a),
  chest = a.chest;
a.chest = undefined;
assert.strictEqual(estate - Terms.estateWorth(st, a), CHEST.step * worth(IRON), 'the estate counts it');
a.chest = { ...chest, [COPPER]: 2 };
Stores.put(st, a, COPPER, 2, 'start');
assert.deepStrictEqual(Terms.chestLots(a, 75).lots, { [IRON]: 1, [COPPER]: 1 }, 'the pieces nearest from below');
assert.strictEqual(Terms.fromChest(a, 1000, Terms.chestWorth(a) - 29), 0, 'what is promised is not promised twice');

// given: out of the one store, and the other means to keep it
const held = Stores.heldOf(a, IRON);
assert.strictEqual(give(st, a, b, 75), 70);
near(Stores.heldOf(a, IRON), held - 1, 'a bloom out of the store');
assert.deepStrictEqual(a.chest, { [IRON]: 2 * CHEST.step - 1, [COPPER]: 1 });
assert.deepStrictEqual(b.chest, { [IRON]: 1, [COPPER]: 1 });

// short of food: let go
setGrain(b, 0);
look(b);
assert.strictEqual(b.chest, undefined, 'a hungry house keeps no savings');

// one maker of iron with room for three blooms, a saver who asks for three first, and a neighbour whose tools need one: the maker takes the
// order for use besides, and its one bloom at the gathering goes to use though the saver asked first
{
  const st = tinyState(tinyWorld(map.map((r) => r + r)), [{ at: [3, 4], farms: 3, sizes: [5, 4, 4] }], { seed: 7 });
  const [maker, saver, user] = st.households,
    Asks = VB['sim/asks'],
    { DAY } = VB['sim/rules'];
  const spec = Targets.madeOf(IRON);
  Targets.MADE.set(IRON, {
    ...spec,
    need: (s, hh) => (hh === user ? 1 : 0),
    most: (s, hh) => (hh === maker ? 3 : 0),
    reserve: undefined,
  });
  for (const hh of st.households) Stores.take(st, hh, IRON, Stores.heldOf(hh, IRON), 'start');
  saver.chest = { [IRON]: 3 }; // lint-allow: owner a test lays by
  Asks.review(st, saver);
  Asks.review(st, user);
  const ofMaker = () => Asks.openOf(st, IRON).filter((x) => x.maker === maker.id);
  assert.deepStrictEqual(
    ofMaker().map((x) => [x.household, x.n]),
    [
      [saver.id, 3],
      [user.id, 1],
    ],
    'an order for savings holds no room from one for use',
  );
  st.asks.open[IRON].reverse(); // lint-allow: owner a test puts the saver where it was once served first
  for (const [hh, lots] of [
    [maker, [{ good: IRON, n: 1 }]],
    [saver, []],
    [user, []],
  ]) {
    st.pawns[hh.holder].load = { household: hh.id, until: st.t + DAY, cap: 40, lots }; // lint-allow: owner a test packs a load
    (st.fair ??= { loads: [], round: 0 }).loads.push(hh.holder); // lint-allow: owner a test packs a load
    st.agents[hh.holder].occasion = 99; // lint-allow: owner a test stands them at a gathering
  }
  VB['sim/events'].emit(st, 'fairMeets', { dealers: [maker.holder] });
  assert.strictEqual(VB['sim/fair'].inHand(st, user.holder, IRON), 1, 'the bloom is for the one who needs it');
  assert.deepStrictEqual(
    ofMaker().map((x) => x.household),
    [saver.id],
    'the saver waits',
  );
  Targets.MADE.set(IRON, spec);
}

// a house that lacks iron for its tools and means to save besides orders and is sold only what its tools lack (F1, F2 of the review)
{
  const st = tinyState(tinyWorld(map.map((r) => r + r)), [{ at: [3, 4], farms: 3, sizes: [5, 4, 4] }], { seed: 7 });
  const [maker, both, gone] = st.households,
    Asks = VB['sim/asks'];
  const spec = Targets.madeOf(IRON);
  Targets.MADE.set(IRON, {
    ...spec,
    need: (s, hh) => (hh === both ? 1 : 0),
    most: (s, hh) => (hh === maker ? 3 : 0),
    reserve: undefined,
  });
  for (const hh of st.households) Stores.take(st, hh, IRON, Stores.heldOf(hh, IRON), 'start');
  both.chest = { [IRON]: 3 }; // lint-allow: owner a test lays by
  Asks.review(st, both);
  assert.deepStrictEqual(
    Asks.openOf(st, IRON).map((x) => [x.household, x.n, x.maker]),
    [[both.id, 1, maker.id]],
    'its order is for use alone, and fits the maker',
  );
  gone.chest = { [IRON]: 3 }; // lint-allow: owner a test lays by
  gone.dissolved = true; // lint-allow: owner a test ends a household
  assert.strictEqual(Targets.saves(st, gone, IRON), false, 'a household that is gone saves nothing');
  Targets.MADE.set(IRON, spec);
}

// the verb: a played head lays by and lets go as any other, and what it lets go is spare; a share owed at the reckoning is paid in metal,
// and the one paid is told; what was given and is not home yet stays laid by
{
  const st = tinyState(tinyWorld(map.map((r) => r + r)), [{ at: [3, 4], farms: 2, sizes: [5, 4] }], { seed: 7 });
  const [from, to] = st.households,
    { issue } = VB['sim/commands'],
    Fair = VB['sim/fair'],
    Obligations = VB['sim/obligations'],
    layBy = (hh, args, actor = hh.holder) => issue(st, { actor, verb: 'layBy', target: hh.id, args, source: 'player' });
  Stores.put(st, from, IRON, Targets.useOf(st, from, IRON) - Stores.heldOf(from, IRON) + 4, 'start');
  assert.strictEqual(layBy(from, { good: IRON, n: 4 }), true);
  assert.ok(Fair.spare(st, from, IRON) < 1e-9, 'what is laid by is not spare');
  assert.strictEqual(layBy(from, { good: IRON, n: 0 }), true);
  near(Fair.spare(st, from, IRON), 4, 'what is let go is');
  assert.strictEqual(typeof layBy(from, { good: 'cloth', n: 1 }), 'string', 'metal alone');
  assert.strictEqual(typeof layBy(from, { good: IRON, n: 1 }, to.holder), 'string', 'by its own head alone');
  layBy(from, { good: IRON, n: 4 });

  Obligations.oweShare(st, from, to.holder, 95);
  setGrain(from, 0); // no grain: the metal pays what it can
  VB['sim/paying'].payDues(st);
  const share = Obligations.due(st, { type: 'pawn', id: to.holder }, 'creditor', 'share')[0];
  assert.ok(!share || Obligations.left(share) <= 5 + 1e-9, 'three blooms pay 90 of the 95');
  assert.deepStrictEqual([from.chest, to.chest], [{ [IRON]: 1 }, { [IRON]: 3 }], 'from chest to chest');
  setGrain(to, 60 * dailyNeed(st, to));
  stage.run(st, { plan: { holder: { type: 'household', id: to.id } } });
  assert.deepStrictEqual(to.chest, { [IRON]: 3 }, 'still laid by while it is being fetched');

  // a dowry of a worth is paid partly in it, by the metal's part of what the house has
  Stores.put(st, from, IRON, 5, 'start');
  layBy(from, { good: IRON, n: 6 });
  setGrain(from, 0);
  Terms.settle(st, to.holder, to.holder, { dowry: 60, gift: 0 }, from.id);
  assert.ok(to.chest[IRON] > 3, 'blooms with the bride');
}
console.log('CHEST OK: laid by after the tools are served, counted, given and let go');
