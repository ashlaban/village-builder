// @suite fast
// The bargaining over a match (Kim, 26 Dec 2026; sim/bargain), on a constructed state (tests/lib/tiny.js): goods beyond custom's terms sway a
// head by the days they feed its household; one who falls short names the terms it would take, and the other side answers; the two to marry
// are not swayed; the player's own terms by the verb bargain, answered within a day; the named goods are what is led and laid.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, YEAR, MARRIAGE } = VB['sim/rules'];
const { issue } = VB['sim/commands'];
const Terms = VB['sim/terms'],
  B = VB['sim/bargain'],
  Offers = VB['sim/offers'],
  R = VB['sim/records'];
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
// Household 0 (holder 0, daughter 2), household 1 (holder 6, son 8), of one village; `gap` years between the two to marry beyond the
// gap custom likes
function world(gap = 0) {
  const st = tinyState(tinyWorld(map), [{ at: [3, 5], farms: 2, sizes: [6, 5] }], { seed: 982 });
  const years = { 2: 21, 4: 20, 5: 19, 8: 21 + MARRIAGE.ageGap + gap, 10: 20 };
  for (const id of [2, 4, 5, 8, 10])
    Object.assign(st.pawns[id], { born: st.t - years[id] * YEAR - DAY, age: years[id] });
  for (const h of st.households) h.grain.barley += 4000;
  const C = VB['sim/customs'],
    k = C.IDX.heirCount;
  for (const s of st.cenv.settlements) s.practice[k] = C.DIMS[k].opts.findIndex((o) => o[0] === 'buyout');
  VB['sim/heirs'].refreshRoles(st);
  return st;
}
const ask = (st, terms, due = st.t + 2 * DAY) =>
  issue(st, {
    actor: 6,
    verb: 'offer',
    target: 0,
    args: { basis: 'match', gives: { man: 8, home: 1 }, wants: { woman: 2 }, due, ...(terms ? { terms } : {}) },
    source: 'player',
  });
const comeDue = (st) => {
  st.tick = Math.ceil(st.offers[0].due * 10);
  st.t = st.tick / 10;
  Offers.dueOffers(st);
};
const betrothed = (st) => (st.betrothals || []).some((b) => b.man === 8 && b.woman === 2) || R.spouseOf(st, 2) === 8;
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
// the age gap at which the match falls `points` short to both heads
const gapFor = (points) => {
  const st = world();
  ask(st);
  const above = B.matchAbove(st, st.offers[0], 'woman');
  return Math.ceil((above + points) / MARRIAGE.gapWeight);
};

// 1. Custom's terms add nothing; more of what a side gets sways it, more of what it gives the other way
{
  const st = world();
  assert.strictEqual(ask(st), true);
  const o = st.offers[0],
    d = o.terms,
    lean = (t, side) => B.leaning(st, { ...o, terms: t, norms: d }, side),
    at = B.leaning(st, o, 'woman');
  assert.ok(Math.abs(at - B.matchAbove(st, o, 'woman')) < 1e-12, 'the default terms add nothing');
  assert.ok(lean({ ...d, gift: d.gift + 50 }, 'woman') > at, 'her head likes a greater gift');
  assert.ok(lean({ ...d, dowry: d.dowry + 50 }, 'woman') < at, 'and a greater dowry less');
  assert.ok(lean({ ...d, dowry: d.dowry + 50 }, 'man') > B.leaning(st, o, 'man'), 'his head likes the greater dowry');
}
// 2. A match a little short: her head names terms, his answers them, and both say yes in the end or neither
{
  const st = world(gapFor(0.4));
  assert.strictEqual(ask(st), true);
  const o = st.offers[0],
    d = { ...o.terms };
  assert.ok(!B.willing(st, o, 'woman'), 'short at the default terms');
  const t = B.counterTerms(st, o, 'woman');
  assert.ok(t && (t.gift > d.gift || t.dowry < d.dowry), `more for her side: ${JSON.stringify(t)}`);
  assert.ok(B.leaning(st, { ...o, terms: t, norms: d }, 'woman') >= -1e-9, 'which she would take');
  const n0 = VB.count.counterOffers;
  comeDue(st);
  assert.ok(VB.count.counterOffers > n0, 'the one asked names terms');
  assert.strictEqual(st.offers.length, 0, 'answered the same day, neither played');
  sound(st, 'after the haggling');
}
// 3. Goods do not sway the one to marry: a match far too poor is refused whatever is offered
{
  const st = world(gapFor(B.BARGAIN.bear + 1));
  assert.strictEqual(ask(st, { gift: 3000 }), true);
  assert.ok(B.willing(st, st.offers[0], 'woman'), 'her head would');
  comeDue(st);
  assert.ok(!betrothed(st), 'she would not');
}
// 3b. Nor one who speaks for itself, with no head between: a match short at all is refused, the gift as it may be
{
  const st = world(gapFor(0.4)),
    k = VB['sim/customs'].IDX.matchBy;
  for (const s of st.cenv.settlements)
    s.practice[k] = VB['sim/customs'].DIMS[k].opts.findIndex((o) => o[0] === 'couple');
  assert.strictEqual(
    issue(st, {
      actor: 8,
      verb: 'offer',
      target: 2,
      args: {
        basis: 'match',
        gives: { man: 8, home: 1 },
        wants: { woman: 2 },
        due: st.t + 2 * DAY,
        terms: { gift: { grain: 900 } },
      },
      source: 'player',
    }),
    true,
  );
  assert.ok(B.willing(st, st.offers[0], 'woman'), 'the goods would sway a head');
  comeDue(st);
  assert.ok(!betrothed(st), 'they do not sway her');
}
// 3c. A worth beyond what the house holds is no more to be named than the goods
{
  const st = world();
  assert.strictEqual(typeof ask(st, { gift: 1e6 }), 'string', 'no gift of what is not there');
}
// 3d. Over the sea nothing is led or borne with her: no dowry stands, is named or sways
{
  const row = '...FF...~~~...FF...',
    dry = '........~~~........',
    st = tinyState(
      tinyWorld([dry, dry, row, row, dry, dry, dry, dry, dry]),
      [
        { at: [2, 5], farms: 1, sizes: [6] },
        { at: [14, 5], farms: 1, sizes: [6] },
      ],
      { seed: 3 },
    ),
    o = { gives: { man: 8, home: 1 }, wants: { woman: 2 } };
  st.households[0].grain.barley += 4000;
  assert.strictEqual(Terms.defaults(st, 8, 2, 1).dowry, 0, 'no dowry over the sea');
  assert.strictEqual(typeof B.setBar(st, o, { dowry: { grain: 10 } }), 'string', 'nor one named');
}
// 4. The player asks with goods named; the head asked who falls short names other terms, and the offer waits for the player's word
{
  const st = world(gapFor(0.4));
  VB.sim.inhabit(st, 6);

  assert.strictEqual(ask(st), true);
  const id = st.offers[0].id;
  // the asker has said yes to its own asking
  for (const a of st.offers[0].answers) if (a.by === 6) a.yes = true;
  comeDue(st);
  const o = st.offers.find((x) => x.id === id);
  assert.ok(o, 'the same offer stays open');
  assert.ok(o.rounds === 1 && o.norms, 'with terms of hers');
  assert.strictEqual(o.answers.find((a) => a.by === 6).yes, null, 'his head has the next word');
  assert.strictEqual(o.answers.find((a) => a.by === 0).yes, true, 'hers has given it');
  const T = VB.sim.bargainTable(st, 6, id);
  assert.ok(T && T.side === 'man' && T.them === 0 && T.lean >= -1e-9, 'the table shows her head willing');
  sound(st, 'while it waits');
  // named again, a little less: she answers within a day, and may name terms once more, or say yes or no
  const less = VB.sim.bargainTable(st, 6, id, { gift: { grain: 1 } });
  assert.ok(less.lean < T.lean, 'less given, less willing');
  assert.strictEqual(
    typeof issue(st, {
      actor: 6,
      verb: 'bargain',
      target: id,
      args: { terms: { gift: { ox: 900 } } },
      source: 'player',
    }),
    'string',
    'nobody names what is not there',
  );
  assert.strictEqual(
    issue(st, { actor: 6, verb: 'bargain', target: id, args: { terms: { gift: { grain: 1 } } }, source: 'player' }),
    true,
  );
  assert.ok(o.due <= st.t + B.BARGAIN.reply * DAY && o.answers.find((a) => a.by === 0).yes === null, 'hers to answer');
  sound(st, 'after the new terms');
  comeDue(st);
  assert.strictEqual(o.rounds, 2, 'she names terms again');
  assert.strictEqual(issue(st, { actor: 6, verb: 'answer', target: id, args: { yes: true }, source: 'player' }), true);
  comeDue(st); // the two to marry answer
  assert.ok(betrothed(st), 'a yes to her terms betroths the two');
  sound(st, 'betrothed');
}
// 5. The goods named are the ones given: the ewes led, the grain laid
{
  const st = world(),
    herds = VB['sim/herds'],
    hh = st.households[0];
  const fl = herds.herdOf(st, hh, 'sheep') || herds.makeHerd(st, hh, 'sheep');
  fl.ewes = 4;
  hh.goods.hay = 1000;
  assert.strictEqual(issue(st, { actor: 8, verb: 'marry', target: 2, args: { home: 1 }, source: 'debug' }), true);
  const set = { dowry: { ewe: 2, grain: 30 } },
    t = Terms.withSet({ dowry: 0, gift: 0 }, set),
    g0 = VB['sim/stores'].grainOf(hh);
  assert.strictEqual(t.dowry, Terms.worthOf(set.dowry), 'worth the goods named');
  Terms.settle(st, 8, 2, t, 0, 1);
  assert.strictEqual(fl.ewes, 2, 'two ewes led away');
  assert.strictEqual(g0 - VB['sim/stores'].grainOf(hh), 30, 'and thirty rations laid');
  assert.strictEqual(st.pawns[2].advance.n, t.dowry, 'all of it an advance on her share');
}
// 6. Where the couple lives is part of the proposal (Kim, 27 Dec 2026): either farm one of them holds or is first in line for; another than
//    custom's begins from custom's goods for it, and costs the head whose child leaves what it gains the other
{
  const st = world();
  VB.sim.inhabit(st, 6);
  assert.strictEqual(ask(st), true);
  assert.deepStrictEqual(B.homesOf(st, st.offers[0]), [1], 'a full cottage is no home for one more');
  st.farmsteads[0].rung = 'timber';
  const o = st.offers[0],
    T = VB.sim.bargainTable(st, 6, o.id);
  assert.deepStrictEqual([T.home, T.homes, T.heir], [1, [1, 0], null], "custom's home, and hers beside it");
  const at = (home) => VB.sim.bargainTable(st, 6, o.id, { home });
  const H = at(0);
  assert.ok(H.home === 0 && H.heir === 8, 'at her farm his heir is gone');
  assert.ok(Math.abs(H.lean - T.lean - B.BARGAIN.home) < 1e-9, 'which her head likes, the goods as custom has them');
  assert.ok(H.terms.dowry === 0 && !Object.keys(H.spare.dowry).length, 'no dowry is led from the farm they live at');
  assert.deepStrictEqual(at(1).terms, T.terms, "custom's own home named changes nothing");
  const bid = (terms) => issue(st, { actor: 6, verb: 'bargain', target: o.id, args: { terms }, source: 'player' });
  assert.match(String(bid({ home: 77 })), /cannot live there/);
  assert.strictEqual(bid({ home: 0 }), true);
  assert.strictEqual(Terms.homeAt(o), 0);
  const his = { ...o, terms: { ...o.terms, home: undefined } };
  assert.ok(B.leaning(st, o, 'man') < B.leaning(st, his, 'man'), 'his own head would think the less of it');
  sound(st, 'a home named');
  comeDue(st);
  if (st.offers.includes(o)) comeDue(st);
  assert.ok(betrothed(st), 'agreed');
  const b = (st.betrothals || []).find((x) => x.man === 8);
  assert.strictEqual(b ? b.home : st.pawns[8].household, 0, 'to live at her farm');
  sound(st, 'betrothed to live there');
}
// 6b. Named in the asking itself; and an unplayed head who loses its heir by it counts it against the match
{
  const st = world();
  st.farmsteads[0].rung = 'timber';
  VB.sim.inhabit(st, 0);
  const args = { for: 2, partner: 8 },
    T = VB.sim.askTable(st, 0, args),
    hands = () =>
      VB.sim
        .handsFor(st, 0, 8)
        .filter((r) => r.for === 2)
        .map((r) => [r.for, r.no, r.offer && r.offer.id]);
  // asked from his own panel (Kim, 1 Jan 2027): for her, whoever the Decisions would show; never for one of his sex, or of one's own house
  assert.deepStrictEqual(hands(), [[2, null, null]], JSON.stringify(hands()));
  assert.ok(VB.sim.handsFor(st, 0, 8).every((r) => st.pawns[r.for].sex !== st.pawns[8].sex));
  assert.deepStrictEqual(VB.sim.handsFor(st, 0, 2), [], 'not for one of its own house');
  st.pawns[2].hunger = VB['sim/rules'].HUNGER.marryBelow;
  assert.deepStrictEqual(hands(), [[2, 'fed', null]], 'too hungry');
  st.pawns[2].hunger = 0;
  if (T) {
    const own = VB.sim.askTable(st, 0, args, { home: 0 });
    assert.ok(own.home === 0 && Math.abs(own.lean - T.lean + B.BARGAIN.home) < 1e-9, 'his head would lose him');
    const r = issue(st, {
      actor: 0,
      verb: 'choose',
      args: { key: 'ask', args: { ...args, terms: { home: 0 } } },
      source: 'player',
    });
    assert.strictEqual(r, true, String(r));
    assert.ok(st.offers[0].terms.home === 0, 'asked to live at hers');
    assert.deepStrictEqual(hands(), [[2, null, st.offers[0].id]], 'asked: the offer stands there');
    sound(st, 'asked');
  } else assert.fail('the ask has a table');
}
console.log('bargain: terms weighed, countered, named by the player, and paid in the goods named');
