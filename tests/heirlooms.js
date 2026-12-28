// @suite fast
// Whose a house's hangings are (VB-2290, sim/heirlooms): the one a bride brings by custom and those named in the terms, borne by her and hers
// where she lives; those she takes along or leaves to her daughters; the house's dealt among the children at a division, and counted;
// and a member's own when the household dies out. Two villages (tests/lib/tiny.js).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, YEAR } = VB['sim/rules'],
  { issue } = VB['sim/commands'],
  Terms = VB['sim/terms'],
  Bargain = VB['sim/bargain'],
  L = VB['sim/heirlooms'],
  Hang = VB['sim/hangings'],
  Heirs = VB['sim/heirs'],
  Stores = VB['sim/stores'],
  { killPawn } = VB['sim/lifecycle'];
const map = [
  '..............',
  '...FF.........',
  '...FF.........',
  '..............',
  '..........FF..',
  '..............',
  '.........^^...',
  '..............',
  '~.............',
  '~~............',
];
// Village 0: household 0 (holder 0, daughters 2 to 5) and household 1 (holder 6, children 8 to 10); village 1: household 2
function world(heirCount = 'buyout') {
  const st = tinyState(
    tinyWorld(map),
    [
      { at: [3, 5], farms: 2, sizes: [6, 5] },
      { at: [11, 2], farms: 1, sizes: [4] },
    ],
    { seed: 982 },
  );
  for (const [id, y] of [
    [2, 21],
    [3, 20],
    [4, 20],
    [5, 19],
    [8, 22],
    [10, 20],
  ])
    Object.assign(st.pawns[id], { born: st.t - y * YEAR - DAY, age: y });
  for (const h of st.households) h.grain.barley += 2000; // lint-allow: owner a test's grain
  const C = VB['sim/customs'];
  for (const [key, v] of [
    ['heirCount', heirCount],
    ['daughterShare', 'equal'],
  ]) {
    const k = C.IDX[key],
      at = C.DIMS[k].opts.findIndex((o) => o[0] === v);
    assert(at >= 0 || key === 'daughterShare', v);
    if (at >= 0) for (const s of st.cenv.settlements) s.practice[k] = at;
  }
  Heirs.refreshRoles(st);
  return st;
}
const hang = (st, h, ...grades) =>
  grades.forEach((grade) => Stores.put(st, st.households[h], 'hanging', 1, { kind: 'plot', grade }));
const held = (st, h) => [0, 1, 2, 3, 4].map((g) => Stores.gradeHeld(st.households[h], 'hanging', g));
const own = (st, id) => st.pawns[id].heirlooms;
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const marry = (st, man, woman, home, terms, from, his) => {
  assert.strictEqual(issue(st, { actor: man, verb: 'marry', target: woman, args: { home }, source: 'debug' }), true);
  Terms.settle(st, man, woman, terms, from, his);
};
// every hanging there is: in stores, on the road, set down, or lying
const everywhere = (st) => {
  let n = 0;
  for (const h of st.households) if (!h.dissolved) n += Stores.heldOf(h, 'hanging');
  for (const j of [...st.away, ...st.consignments])
    if (j.gift?.stops) {
      if (j.gift.good === 'hanging') n += j.gift.held;
      for (const s of j.gift.stops) if (s.good === 'hanging' && !s.hold) n += s.left;
    }
  for (const l of st.lying || []) if (l.of?.good === 'hanging') n += l.n;
  return n;
};
const arrives = (st, h) => {
  const until = st.t + 8 * DAY;
  while (st.t < until && !Stores.heldOf(st.households[h], 'hanging')) Sim.advance(st, 1);
  assert(Stores.heldOf(st.households[h], 'hanging') > 0, 'brought within days');
};
const worth = L.worthOf(1);

// 1. By custom: of two or more the least goes with the bride, where her dowry is worth it; the last one never by itself
{
  assert.deepStrictEqual(L.customary([0, 1, 0, 0, 0], 1e4), [0, 0, 0, 0, 0], 'the only one stays');
  assert.deepStrictEqual(L.customary([0, 1, 0, 1, 0], 1e4), [0, 1, 0, 0, 0], 'the least of two');
  assert.deepStrictEqual(L.customary([0, 2, 0, 0, 0], worth - 1), [0, 0, 0, 0, 0], 'not beyond the dowry');
  const st = world(),
    before = Terms.estateWorth(st, st.households[0]),
    wealth = (x) => Math.round(Sim.wealthOf(x, x.households[0].holder).total),
    was = wealth(st);
  hang(st, 0, 1, 3);
  assert.strictEqual(Terms.estateWorth(st, st.households[0]) - before, worth + L.worthOf(3), 'counted in the estate');
  assert.strictEqual(wealth(st) - was, worth + L.worthOf(3), 'and once in what the house is worth');
  marry(st, 8, 2, 1, { dowry: worth + 30, gift: 0 }, 0, 1);
  assert.deepStrictEqual(own(st, 2), [0, 1, 0, 0, 0], 'hers');
  assert.deepStrictEqual(held(st, 0), [0, 0, 0, 1, 0], 'the finer one stays');
  assert.strictEqual(st.pawns[2].advance.n, worth + 30, 'an advance on her share');
  assert.strictEqual(everywhere(st), 2);
  assert.match(st.record.filter((e) => e && e.pawn === 2).at(-1).text, /with a hanging with a border of knots/);
  sound(st, 'after a dowry');
}
// 1b. By custom it comes on top of the usual dowry, however little that is worth (VB-2291); one gone since the yes is not owed in grain
{
  const fresh = (...grades) => {
    const st = world();
    hang(st, 0, ...grades);
    return [st, Terms.defaults(st, 8, 2, 1)];
  };
  const [, one] = fresh(1);
  assert.strictEqual(one.piece, undefined, 'the only one stays');
  const [st, t] = fresh(1, 3);
  assert.strictEqual(t.piece, 1, 'the least of two');
  const none = world();
  for (const x of [st, none]) for (const s of x.cenv.settlements) s.practice[VB['sim/customs'].IDX.lotPaid] = 0;
  const usual = Terms.defaults(st, 8, 2, 1);
  assert.strictEqual(Terms.defaults(none, 8, 2, 1).dowry, 0);
  assert.deepStrictEqual([usual.dowry, usual.piece], [worth, 1], 'even where the custom gives no dowry');
  assert.deepStrictEqual(Terms.withSet(t, { gift: 5 }).piece, 1, 'a word on the gift leaves it');
  assert.strictEqual(Terms.withSet(t, { dowry: 5 }).piece, undefined, 'one on the dowry sets it anew');
  const small = { dowry: worth + 7, gift: 0, piece: 1 };
  marry(st, 8, 2, 1, small, 0, 1);
  assert.deepStrictEqual(own(st, 2), [0, 1, 0, 0, 0]);
  assert.strictEqual(st.pawns[2].advance.n, worth + 7, 'the usual dowry beside it');
  sound(st, 'after a hanging on top of the dowry');
  const [gone] = fresh(3);
  marry(gone, 8, 2, 1, small, 0, 1);
  assert.strictEqual(own(gone, 2), undefined);
  assert.strictEqual(gone.pawns[2].advance.n, 7, 'no grain for the hanging that is gone');
}
// 2. Named in the terms: the last one too, by its grade; hers where she lives, shown there, and neither given nor paid with
{
  const st = world(),
    home = st.households[1];
  hang(st, 0, 3);
  const o = { gives: { man: 8, home: 1 }, wants: { woman: 2 }, terms: { dowry: 100, gift: 0 } };
  assert.strictEqual(Terms.spareOf(st, st.households[0], home)['hanging/3'], 1);
  assert.strictEqual(Bargain.setBar(st, o, { dowry: { 'hanging/3': 1 } }), null, 'it can be named');
  assert.match(Bargain.setBar(st, o, { dowry: { 'hanging/3': 2 } }), /no such hanging/);
  assert.match(Bargain.setBar(st, o, { dowry: { 'hanging/1': 1 } }), /no such hanging/);
  const t = Terms.withSet(o.terms, { dowry: { 'hanging/3': 1, grain: 10 } });
  assert.strictEqual(t.dowry, L.worthOf(3) + 10, 'worth what its grade is');
  marry(st, 8, 2, 1, t, 0, 1);
  assert.strictEqual(everywhere(st), 1);
  // a farm of the same village: one of her new household fetches it there
  arrives(st, 1);
  assert.strictEqual(Hang.ownOf(st, home), 1, 'it hangs in her new home');
  assert.deepStrictEqual(L.freeOf(st, home), [0, 0, 0, 0, 0], "and is not the house's to give");
  assert(!Terms.spareOf(st, home, null)['hanging/3']);
  assert.match(
    issue(st, { actor: 6, verb: 'give', target: 0, args: { good: 'hanging', n: 1 }, source: 'player' }),
    /0|hold|only/,
    'nor given away',
  );
  assert.deepStrictEqual(L.hangingOwners(st, home), [{ pawn: 2, grade: 3, n: 1 }]);
  // she moves on, and takes it along
  assert.strictEqual(
    issue(st, { actor: 2, verb: 'move', target: 0, args: { reason: 'home' }, source: 'succession' }),
    true,
  );
  assert.deepStrictEqual(own(st, 2), [0, 0, 0, 1, 0]);
  assert.deepStrictEqual(held(st, 1), [0, 0, 0, 0, 0]);
  assert.strictEqual(everywhere(st), 1);
  sound(st, 'after she moved');
}
// 3. A hanging as the morning gift is hers outright: nothing more is owed for it when she is widowed
{
  const st = world();
  hang(st, 1, 1);
  marry(st, 8, 2, 1, { dowry: 0, gift: worth + 20, goods: { gift: { 'hanging/1': 1, grain: 20 } } }, 0, 1);
  assert.deepStrictEqual(own(st, 2), [0, 1, 0, 0, 0]);
  assert.deepStrictEqual(held(st, 1), [0, 1, 0, 0, 0], 'it stays on the wall');
  assert.strictEqual(st.pawns[2].morningGift, 20);
  assert.deepStrictEqual(st.pawns[2].giftGoods, { grain: 20 });
  sound(st, 'after a hanging as the morning gift');
  // her death with no daughter: the house's
  killPawn(st, 2, 'killed');
  assert.strictEqual(own(st, 2), undefined);
  assert.deepStrictEqual(L.freeOf(st, st.households[1]), [0, 1, 0, 0, 0]);
}
// 4. The goods an unplayed head asks for: grain and beasts first, a hanging only where they do not reach; and gives it up last
{
  const spare = { 'hanging/3': 1, 'hanging/1': 1, cow: 1, grain: 50 };
  assert.deepStrictEqual(Terms.moreOf({}, spare, 80), { grain: 50, cow: 1 });
  assert.deepStrictEqual(Terms.moreOf({}, spare, 200), { grain: 50, cow: 1, 'hanging/1': 1 });
  assert.deepStrictEqual(Terms.lessOf({ 'hanging/1': 1, cow: 1, grain: 5 }, 40), { 'hanging/1': 1 });
}
// 5. A mother's own go to her daughters, each in turn, the finest to the eldest; the house's stay
{
  const st = world(),
    m = st.households[0].members.find(
      (id) => st.pawns[id].sex === 'f' && VB['sim/records'].childrenOf(st, id).length > 1,
    );
  assert(m !== undefined && m !== st.households[0].holder, 'a mother in the house');
  hang(st, 0, 1, 1, 2);
  st.pawns[m].heirlooms = [0, 1, 1, 0, 0]; // lint-allow: owner a test's own
  const girls = VB['sim/records']
    .childrenOf(st, m)
    .filter((q) => st.pawns[q].alive && st.pawns[q].sex === 'f')
    .sort((a, b) => st.pawns[a].born - st.pawns[b].born || a - b);
  killPawn(st, m, 'killed');
  assert.deepStrictEqual(own(st, girls[0]), [0, 0, 1, 0, 0]);
  assert.deepStrictEqual(own(st, girls[1]), [0, 1, 0, 0, 0]);
  assert.deepStrictEqual(L.freeOf(st, st.households[0]), [0, 1, 0, 0, 0]);
  sound(st, "after a mother's death");
}
// 6. A division: dealt in turn, the heir first, each sibling's counted against its lot; one hanging alone stays with the farm
for (const n of [1, 3]) {
  const st = world(),
    hh = st.households[0],
    heir = 2,
    sibs = VB['sim/records'].siblingsOf ? VB['sim/records'].siblingsOf(st, heir) : [3, 4, 5];
  hang(st, 0, ...[3, 1, 1].slice(0, n));
  const value = Terms.estateWorth(st, hh);
  Heirs.transfer(st, hh, heir, 'retirement');
  Heirs.refreshRoles(st);
  assert.strictEqual(hh.holder, heir);
  const theirs = sibs.filter((q) => own(st, q));
  assert.strictEqual(theirs.length, Math.min(n - 1, sibs.length), `${n} dealt`);
  assert.strictEqual(L.freeOf(st, hh)[3], 1, 'the heir has the finest');
  assert.strictEqual(everywhere(st), n);
  const got = (q) => (own(st, q) ? L.total(own(st, q)) : 0);
  const paid = sibs.map((q) => {
    const owed = st.obligations
      ? VB['sim/obligations']
          .due(st, { type: 'pawn', id: q }, 'creditor', 'share')
          .reduce((s, o) => s + VB['sim/obligations'].left(o), 0)
      : 0;
    return got(q) + (st.pawns[q].stake || 0) + owed;
  });
  if (n > 1)
    for (const x of paid)
      assert(Math.abs(x - paid[0]) <= 1, `each has the same worth: ${paid}, of an estate of ${value}`);
  sound(st, 'after a division');
}
// 7. A household that dies out: a member's own goes with her, the house's with the estate
{
  const st = world(),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  hang(st, 0, 1, 2);
  st.pawns[3].heirlooms = [0, 0, 1, 0, 0]; // lint-allow: owner a test's own
  Heirs.extinct(st, hh);
  assert(hh.dissolved);
  const at = st.pawns[3].household;
  assert(at !== null && at !== hh.id, 'she has a new home');
  assert.deepStrictEqual(own(st, 3), [0, 0, 1, 0, 0]);
  const l = st.lying.find((x) => x.of?.good === 'hanging');
  assert(l && l.tile === f.house && l.owner.id === at && l.of.grade === 2, 'hers lies there to be fetched');
  sound(st, 'after a household died out');
}
// 8. A bride to another village bears it herself on her way, and it hangs there when she is come
{
  const st = world(),
    son = st.households[2].members.find((id) => VB['sim/records'].spouseOf(st, id) === null);
  Object.assign(st.pawns[son], { sex: 'm', born: st.t - 23 * YEAR - DAY, age: 23 });
  hang(st, 0, 1, 2);
  marry(st, son, 2, 2, { dowry: worth + 60, gift: 0 }, 0, 2);
  const j = st.away.find((x) => x.pawn === 2);
  assert(
    j && j.why === 'fetch' && j.gift.stops.length === 1 && j.gift.stops[0].good === 'hanging',
    'she bears it, and no grain',
  );
  arrives(st, 2);
  assert.deepStrictEqual(held(st, 2), [0, 1, 0, 0, 0], 'on the wall of her new home');
  assert.deepStrictEqual(own(st, 2), [0, 1, 0, 0, 0]);
  sound(st, 'after the wedding journey');
}
console.log(
  'heirlooms ok: with a bride, by custom or named, hers and her daughters',
  'and the rest dealt among the children',
);
