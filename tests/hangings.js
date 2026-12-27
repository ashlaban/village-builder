// @suite fast
// Embroidered hangings (VB-2280, sim/hangings; design.md, Embroidered hangings): who wants one and who makes it, its yarn and its stints, the
// grade by the skill of all who stitched it, what each grade is worth and shows, the standing of the house's treasures, with no cap and
// each further one a little less, one stitched to order and held for its buyer, and their wear. Populous at seed 8 on the small island.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js');
const H = VB['sim/hangings'],
  F = VB['sim/finery'],
  T = VB['sim/targets'],
  Asks = VB['sim/asks'],
  Dress = VB['sim/dress'],
  Stores = VB['sim/stores'],
  Textile = VB['sim/textile'],
  Norms = VB['sim/norms'],
  Society = VB['sim/society'];
const { HANGING, GOOD } = H,
  { TREASURE } = F,
  { YEAR } = VB['sim/rules'];
const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const st = Sim.seed(island(8), 8, 'populous');
const live = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.holder !== null);
const grain = (h, n) => (h.grain = { ...h.grain, barley: n }); // lint-allow: owner a test's grain
const dress = (h, worth) => h.members.forEach((id) => (st.pawns[id].dress = { worth, at: st.t, grade: 1 })); // lint-allow: owner a test's dress
const empty = (h) => {
  for (const g of ['wool', 'yarn', 'cloth'])
    if (Stores.heldOf(h, g)) Stores.take(st, h, g, Stores.heldOf(h, g), 'away');
};
// the head's targets compiled again to the need now, as at its review
const review = (h) => {
  const plan = st.plans.households.get(h.id);
  for (const x of plan.season) if (x.what.target?.good === GOOD) x.what.target.level = T.need(st, h, GOOD);
};
const hh = live.find((h) => T.hands(st, h) > 1 && Textile.hasLoom(st, h) && Textile.weaverOf(st, h) > 0),
  holder = st.pawns[hh.holder],
  village = st.farmsteads[hh.farmstead].village,
  weaver = hh.members.find((id) => st.pawns[id].sex === 'f' && VB['sim/ages'].isHand(st, st.pawns[id]));
for (const h of live) {
  grain(h, 300);
  dress(h, 1);
  empty(h);
}

// --- who wants one: grain for years, all clothed, and the pride of it worth the price
assert(!H.wantsMore(st, hh), 'none for a house with grain like its neighbours');
grain(hh, 5000);
assert(H.wantsMore(st, hh), 'the best-off house wants one');
dress(hh, Dress.DRESS.mend / 2);
assert(!H.wantsMore(st, hh), 'not while its people want for clothes');
dress(hh, 1);

// --- what they are worth as standing: by their grade, each further one less, and no cap
const price = Norms.norm('worth', GOOD),
  shows = () => Society.standingParts(st, holder).find((x) => x[0] === 'House treasures')?.[1] ?? 0;
assert.strictEqual(shows(), 0);
const adds = [];
for (let i = 0; i < 12; i++) {
  const was = shows();
  Stores.put(st, hh, GOOD, 1, { kind: 'plot', grade: 1 });
  adds.push(shows() - was);
}
near(adds[0], TREASURE.of * Math.log(1 + price / TREASURE.worth));
assert(
  adds.every((x, i) => x > 0 && (i === 0 || x < adds[i - 1])),
  'each adds, and less than the one before',
);
assert(shows() > F.FINERY.cap, 'more than the finer goods may give');
Stores.take(st, hh, GOOD, 12, 'away');
const byGrade = [0, 1, 2, 3, 4].map((grade) => {
  Stores.put(st, hh, GOOD, 1, { kind: 'plot', grade });
  const v = shows(),
    [row] = Sim.hangingsView(st, hh.id).held;
  near(row.worth, price * Norms.norm('workmanship', grade));
  assert.strictEqual(row.motif, H.MOTIFS[grade]);
  Stores.take(st, hh, GOOD, 1, { kind: 'away', grade });
  return v;
});
assert(
  byGrade.every((v, g) => g === 0 || v > byGrade[g - 1]),
  'a finer one gives more',
);
assert.strictEqual(new Set(H.MOTIFS).size, 5, 'each grade its own motif');
assert(H.wearsOut(4) < H.wearsOut(1) && H.wearsOut(1) < H.wearsOut(0), 'and lasts longer');
near((1 - H.wearsOut(1)) ** (4 * (HANGING.life / YEAR)), Math.exp(-1));
// the head stops by itself: with some held one more is not worth its price
const fills = [];
while (H.wantsMore(st, hh) && fills.length < 20) fills.push(Stores.put(st, hh, GOOD, 1, { kind: 'plot', grade: 1 }));
assert(fills.length >= 1 && fills.length <= 4, `the best-off house stops at ${fills.length}`);
Stores.take(st, hh, GOOD, fills.length, 'away');

// --- making one: it takes the wool beyond its people's dress, kept from the loom, and 36 stints
const posts = (kind) => {
  const o = [];
  VB['sim/kinds'].KINDS[kind].available(st, hh, st.farmsteads[hh.farmstead], VB['sim/rules'].cal(st.t), (key) =>
    o.push(key),
  );
  return o.length;
};
review(hh);
assert.strictEqual(T.target(st, hh, GOOD), 1);
assert(!H.makes(st, hh) && posts('stitch') === 0, 'no wool, none begun');
const hanks = HANGING.ground + HANGING.thread;
Stores.put(st, hh, 'wool', hanks / Textile.TEXTILE.hanks, 'shear');
assert(H.makes(st, hh), 'with four fleeces to spare it can');
near(Textile.woolNeed(st, hh), hanks / Textile.TEXTILE.hanks);
while (Textile.spun(st, hh)); // spun
assert(posts('stitch') === 1 && Textile.yarnOf(hh) === hanks, 'begun once its yarn is spun');
assert(posts('weave') === 0, 'the loom leaves the yarn of the ground');
// it leaves the wool a neighbour asks for and nobody has taken on, and begins one only with enough for both
const next = live.find((h) => h !== hh && st.farmsteads[h.farmstead].village === village);
const lacks = { household: next.id, n: 1, made: st.t, basis: '', maker: null, sought: 0 };
st.asks = { open: { wool: [lacks] }, tally: {} };
assert(posts('stitch') === 0, 'none begun of the wool a neighbour lacks');
Stores.put(st, hh, 'wool', 1, 'shear');
assert(posts('stitch') === 1, 'with enough for both it can');
Stores.take(st, hh, 'wool', 1, 'away');
delete st.asks;
assert(posts('stitch') === 1);
dress(hh, Dress.DRESS.mend / 2);
Stores.take(st, hh, 'cloth', Stores.heldOf(hh, 'cloth'), 'away');
assert(posts('weave') === 1, 'but not while its people want for clothes');
dress(hh, 1);
// under way, it leaves the loom the yarn its people's clothes want
{
  const yarn = Textile.yarnOf(hh);
  H.stitched(st, hh, weaver);
  const left = Textile.yarnOf(hh) - Textile.TEXTILE.perLength;
  Stores.take(st, hh, 'yarn', left, 'away');
  while (H.hanksFor(hh.stitching.done) === 0) H.stitched(st, hh, weaver);
  dress(hh, Dress.DRESS.mend / 2);
  assert(posts('stitch') === 0 && H.stitched(st, hh, weaver) === 0, 'no yarn for it while its people want for clothes');
  assert.strictEqual(posts('weave'), 1);
  dress(hh, 1);
  hh.stitching = undefined;
  Stores.put(st, hh, 'yarn', yarn - Textile.yarnOf(hh), 'shear');
}
let takes = 0;
for (let i = 0; i < HANGING.stints; i++) {
  const was = Textile.yarnOf(hh);
  assert.strictEqual(H.stitched(st, hh, weaver), 1);
  takes += was - Textile.yarnOf(hh);
  if (i === 0) assert(posts('stitch') === 1 && hh.stitching.done === 1 && Stores.heldOf(hh, GOOD) === 0, 'under way');
}
assert.strictEqual(takes, hanks, 'all its yarn, and no more');
assert(Stores.heldOf(hh, GOOD) === 1 && hh.stitching === undefined, 'finished, in the store');
assert(H.ownOf(st, hh) === 1 && shows() > 0, 'its own, and it shows');
Stores.take(st, hh, GOOD, 1, 'away');
assert.deepStrictEqual(checkState(st), []);

// --- the grade is drawn at the mean skill of all who stitched it, not the last hand's
{
  const W = VB['sim/workmanship'],
    seen = [];
  for (const skill of [0, 1]) {
    hh.stitching = { done: HANGING.stints - 1, skill: skill * (HANGING.stints - 1), order: false }; // lint-allow: owner a test's piece
    st.rng.making.fix = 0.5;
    H.stitched(st, hh, weaver);
    seen.push(Stores.bestGrade(hh, GOOD));
    Stores.take(st, hh, GOOD, 1, 'away');
  }
  delete st.rng.making.fix;
  assert(seen[0] < seen[1] && W.WORKMANSHIP.grades[seen[1]], 'a skilled hand all through, a finer piece');
}

// --- to order: a house with no wool orders of a weaver, who begins as it hears, and keeps the piece for its buyer
{
  const maker = live.find(
    (h) =>
      h !== hh &&
      st.farmsteads[h.farmstead].village === village &&
      Textile.hasLoom(st, h) &&
      Textile.weaverOf(st, h) > 0 &&
      T.hands(st, h) > 0,
  );
  empty(hh);
  for (const h of live) if (h !== maker) empty(h);
  Stores.put(st, maker, 'wool', 8, 'shear');
  Asks.review(st, hh);
  const ask = Asks.openOf(st, GOOD).find((a) => a.household === hh.id);
  assert(ask && ask.maker === maker.id, 'ordered of the one with the wool');
  assert.strictEqual(Asks.placedOf(st.plans.households.get(maker.id), GOOD), 1, 'heard as it is made');
  assert(H.wantsMore(st, hh) && !H.wantsMore(st, maker), 'the maker stitches for others first');
  while (Textile.spun(st, maker));
  for (let i = 0; i < HANGING.stints; i++) H.stitched(st, maker, null);
  assert.strictEqual(Stores.heldOf(maker, GOOD), 1);
  assert(H.ownOf(st, maker) === 0 && H.ownWorth(st, maker) === 0, "the buyer's, not its own");
  const made = Stores.bestGrade(maker, GOOD);
  assert(made < 4);
  Stores.put(st, maker, GOOD, 1, { kind: 'plot', grade: 4 }); // and a finer one of its own
  assert.strictEqual(H.ownOf(st, maker), 1);
  st.t += 2 * YEAR;
  assert(Asks.openOf(st, GOOD).includes(ask), 'still open after two years');
  st.t -= 2 * YEAR;
  Asks.fetchOrders(st, hh);
  assert(!Asks.openOf(st, GOOD).includes(ask), 'fetched');
  assert.strictEqual(T.need(st, maker, GOOD), T.heldFor(st, maker, GOOD) + 1, 'the maker makes no third');
  // the piece gone to its buyer, one of the maker's own hangs at home: a new order leaves it there until the new piece is stitched
  assert(
    Stores.gradeHeld(maker, GOOD, 4) === 1 && T.heldFor(st, maker, GOOD, 4) === 0,
    'the buyer has the piece made for it',
  );
  Stores.take(st, maker, GOOD, 1, { kind: 'away', grade: made });
  for (const j of st.away) if (j.gift?.stops) j.gift.stops = [];
  assert.strictEqual(H.ownOf(st, maker), 1);
  Asks.review(st, hh);
  const again = Asks.openOf(st, GOOD).find((a) => a.household === hh.id);
  assert.strictEqual(again?.maker, maker.id);
  assert.strictEqual(H.ownOf(st, maker), 1, 'its own is not taken for the piece ordered');
  // with one ordered, a house that comes by the wool begins none beside it
  Stores.put(st, hh, 'wool', 8, 'shear');
  while (Textile.spun(st, hh));
  review(hh);
  assert.strictEqual(posts('stitch'), 0, 'one ordered, none begun at home');
}

// --- a household that dies out: the yarn of the one under way is in what it leaves
{
  const h = live.find(
    (x) => x.stitching === undefined && Textile.hasLoom(st, x) && Textile.weaverOf(st, x) > 0 && !x.dissolved,
  );
  h.stitching = { done: 20, skill: 10, order: false };
  const was = Textile.yarnOf(h);
  H.unpick(st, h);
  let used = 0;
  for (let i = 0; i < 20; i++) used += H.hanksFor(i);
  assert(h.stitching === undefined && Textile.yarnOf(h) - was === used, 'its yarn is back in the store');
  h.stitching = { done: 20, skill: 10, order: false };
  VB['sim/heirs'].extinct(st, h);
  assert(h.dissolved && h.stitching === undefined, 'and goes on with the rest');
}
console.log('hangings ok: made over stints, by grade, for the house or to order, shown as its treasures');
