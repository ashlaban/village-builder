// @suite fast
// A marriage's terms (VB-276; sim/terms), on a constructed state (tests/lib/tiny.js): the offer carries its terms {dowry, gift}, the
// defaults by the valuation; an unplayed spokesman's range; the asking side's own terms; the close leads and lays the dowry and books it
// as an advance, subtracted at the next division; the morning gift becomes the widow's and goes with her; the head's match for a member.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, YEAR, SEASON_DAYS, ASK } = VB['sim/rules'];
const { issue } = VB['sim/commands'];
const Terms = VB['sim/terms'],
  Stores = VB['sim/stores'],
  R = VB['sim/records'];
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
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
// Village 0: household 0 (holder 0, daughters 2 to 5), household 1 (holder 6, children 8 to 10); village 1, household 2.
function world() {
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
    [4, 20],
    [5, 19],
    [8, 22],
    [10, 20],
  ]) {
    st.pawns[id].born = st.t - y * YEAR - DAY;
    st.pawns[id].age = y;
  }
  for (const h of st.households) h.grain.barley += 2000;
  // the custom fixed, so that every check below runs: her share is half a son's, and the farm is bought out (shares paid)
  const C = VB['sim/customs'];
  for (const [key, v] of [
    ['heirCount', 'buyout'],
    ['daughterShare', 'half'],
  ]) {
    const k = C.IDX[key];
    for (const s of st.cenv.settlements) s.practice[k] = C.DIMS[k].opts.findIndex((o) => o[0] === v);
  }
  VB['sim/heirs'].refreshRoles(st);
  return st;
}
const roundNoon = (st) => {
  const y = Math.floor(st.t / YEAR) * YEAR,
    t = y + (2 * SEASON_DAYS + ASK.day) * DAY + 12;
  return t > st.t ? t : t + YEAR;
};
const offer = (st, due, terms, actor = 6, target = 0) =>
  issue(st, {
    actor,
    verb: 'offer',
    target,
    args: {
      basis: 'match',
      gives: { man: 8, home: 1 },
      wants: { woman: 2 },
      due,
      round: true,
      ...(terms ? { terms } : {}),
    },
    source: 'player',
  });

// 1. The defaults: half her share of her house's movable worth, and the lesser of a cow's worth and a tenth of his house's
{
  const st = world();
  const n0 = VB.count.termsValued,
    d = Terms.defaults(st, 8, 2, 1);
  assert.strictEqual(VB.count.termsValued - n0, 2, 'one valuation of each of the two households');
  // half the share the division would pay her that day: sim/heirs transfer's own reckoning, on a copy
  const st2 = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st)))),
    before = st2.pawns[2].stake || 0;
  VB['sim/heirs'].transfer(st2, st2.households[0], 4, 'retirement');
  const due = (st2.pawns[2].stake || 0) - before;
  assert.ok(due > 0, `the division pays her a share (${due})`);
  assert.ok(Math.abs(d.dowry - due / 2) <= 1, `the dowry is half her share that day: ${d.dowry} of ${due}`);
  assert.strictEqual(
    d.gift,
    Math.round(Math.min(40, Terms.movableWorth(st, st.households[1]) / 10)),
    'the morning gift',
  );
  assert.ok(d.dowry > 0 && d.gift === 40, `both given here: ${JSON.stringify(d)}`);
  assert.strictEqual(Terms.defaults(st, 8, 2, 0).dowry, 0, 'no dowry where she stays at home');
}

// 2. The offer carries its terms; the side that asks sets its own; an unplayed spokesman says yes within half to twice the defaults
{
  const st = world(),
    due = roundNoon(st),
    d = Terms.defaults(st, 8, 2, 1);
  const n0 = VB.count.termsValued;
  assert.strictEqual(offer(st, due), true);
  assert.strictEqual(
    VB.count.termsValued - n0,
    2,
    'an offer values the two households once, not at its check and again at its run',
  );
  assert.deepStrictEqual(st.offers[0].terms, d, 'the defaults, valued once');
  assert.strictEqual(st.offers[0].set, undefined, "the asking side's own terms are not kept beside the terms");
  assert.strictEqual(st.offers[0].norms, undefined, 'no norms beside the defaults');
  assert.ok(Terms.fair(st.offers[0]), 'the defaults are fair');
  st.offers.length = 0;
  st.pawns[8].ask = null;
  assert.strictEqual(typeof offer(st, due, { dowry: 5 }), 'string', "the man's side sets only the morning gift");
  assert.strictEqual(offer(st, due, { gift: 70 }), true);
  const o = st.offers[0];
  assert.deepStrictEqual([o.terms.gift, o.norms.gift], [70, 40], 'its own gift, the defaults kept beside it');
  assert.ok(Terms.fair(o), 'within twice the default');
  o.terms.gift = 90;
  assert.ok(!Terms.fair(o), 'beyond twice it, no');
  o.terms.gift = 15;
  assert.ok(!Terms.fair(o), 'below half, no');
}

// 3. The close: the dowry from her house, laid and borne, booked as an advance; the gift booked to her. The next division subtracts
// the advance. The widow's gift is hers, and goes with her.
{
  const st = world(),
    t = { dowry: 300, gift: 40 },
    g0 = Stores.grainOf(st.households[0]),
    g1 = Stores.grainOf(st.households[1]);
  assert.strictEqual(issue(st, { actor: 8, verb: 'marry', target: 2, args: { home: 1 }, source: 'debug' }), true);
  Terms.settle(st, 8, 2, t, 0);
  const paid = g0 - Stores.grainOf(st.households[0]);
  assert.ok(paid > 0 && paid <= 300, `the dowry left her house: ${paid}`);
  assert.deepStrictEqual(st.pawns[2].advance, { household: 0, n: paid }, 'an advance on her share');
  assert.strictEqual(st.pawns[2].morningGift, 40, 'the morning gift is booked to her');
  assert.ok(
    Stores.grainOf(st.households[1]) <= g1 + 1e-9,
    'nothing teleported in: the grain lies at her old house, to be borne',
  );
  sound(st, 'after the close');
  // the division: daughters 2 and 5 weigh alike; 2's share is less by her advance
  const shares = {};
  const rec = VB['sim/heirs'];
  const g = (q) => st.pawns[q].stake || 0;
  const s0 = { 2: g(2), 5: g(5) };
  rec.transfer(st, st.households[0], 4, 'retirement');
  for (const q of [2, 5]) shares[q] = g(q) - s0[q];
  assert.ok(shares[5] > paid, `a share for her sister (${shares[5]})`);
  assert.ok(Math.abs(shares[5] - shares[2] - paid) <= 1, `less by the advance: ${JSON.stringify(shares)}`);
  assert.strictEqual(st.pawns[2].advance, undefined, 'the advance is spent');
  // widowed: her gift is hers, and goes with her when she moves
  VB['sim/lifecycle'].killPawn(st, 8, 'killed');
  assert.deepStrictEqual(
    st.pawns[2].dower,
    { household: 1, n: 40 },
    'the widow holds her gift, owed by the house she was widowed in',
  );
  assert.strictEqual(st.pawns[2].morningGift, undefined, 'no longer a gift booked');
  const h1 = Stores.grainOf(st.households[1]);
  assert.strictEqual(
    issue(st, { actor: 2, verb: 'move', target: 0, args: { reason: 'home' }, source: 'succession' }),
    true,
  );
  assert.strictEqual(st.pawns[2].household, 0, 'she moved home');
  assert.strictEqual(st.pawns[2].dower, undefined, 'she took it with her');
  assert.ok(Stores.grainOf(st.households[1]) < h1, 'from the house she left');
  sound(st, 'after the widow moved');
}

// 4. The head's match for a member: a wish as the pawn's own, with its terms, offered at the round by the head
{
  const st = world();
  assert.strictEqual(Sim.inhabit(st, 0), true);
  assert.strictEqual(
    typeof Sim.wish(st, st.player.pawn, 'match', 8, { for: 2, terms: { gift: 5 } }),
    'string',
    'her side gives the dowry',
  );
  assert.strictEqual(
    typeof Sim.wish(st, st.player.pawn, 'match', 8, { for: 6 }),
    'string',
    'only for one it speaks for',
  );
  assert.strictEqual(Sim.wish(st, st.player.pawn, 'match', 8, { for: 2, terms: { dowry: 200 } }), true);
  assert.deepStrictEqual(
    st.pawns[0].proposal,
    { for: 2, partner: 8, terms: { dowry: 200 } },
    'on the pawn, as any pawn could hold',
  );
  assert.strictEqual(st.player.proposal, undefined, 'the player frame holds none');
  VB['sim/round'].matchDay(st); // offered on the day it is made (Kim, 9 Dec 2026)
  const o = st.offers.find((x) => x.basis === 'match' && x.wants.woman === 2);
  assert.strictEqual(o, undefined, 'answered at once by the unplayed side');
  assert.strictEqual(R.spouseOf(st, 2), 8, 'married on the day');
  const adv = st.pawns[2].advance;
  assert.ok(
    adv && adv.household === 0 && adv.n > 0 && adv.n <= 200,
    `the dowry the head set, given: ${JSON.stringify(adv)}`,
  );
  assert.strictEqual(st.pawns[0].proposal, undefined, 'the proposal ends with the marriage');
  // an unplayed spokesman's proposal, written on the pawn, is offered the same way
  const st3 = world();
  st3.pawns[6].proposal = { for: 8, partner: 2, terms: null };
  VB['sim/round'].matchDay(st3);
  assert.ok(
    R.spouseOf(st3, 8) === 2 || st3.offers.some((x) => x.basis === 'match' && x.from === 6 && x.gives.man === 8),
    "an unplayed head's match for his son is offered on the day",
  );
}
// 4b. The played pawn's wish is offered on the day it is made whichever of the two wishes and wherever each lives (sim/round matchDay)
{
  const across = (who, partner) => {
    const st = world(),
      son = st.households[2].members.find((id) => R.spouseOf(st, id) === null);
    Object.assign(st.pawns[son], { sex: 'm', born: st.t - 23 * YEAR - DAY, age: 23 });
    st.households[2].grain.barley += 5e4; // the means to marry
    VB['sim/heirs'].refreshRoles(st);
    const [w, x] = [who === 'son' ? son : who, partner === 'son' ? son : partner];
    assert.strictEqual(Sim.inhabit(st, w), true);
    assert.strictEqual(Sim.wish(st, w, 'match', x), true);
    assert.strictEqual(VB['sim/matching'].matchBar(st, w, x).why, undefined, 'the rules allow the pair');
    VB['sim/round'].matchDay(st);
    const pair = VB['sim/unwed'].betrothedOf(st, w);
    VB['sim/round'].matchDay(st); // betrothed to the one it wished for, it is not told the next day that the wish was passed over
    assert.ok(!st.record.some((e) => e.kind === 'wishLapsed'), 'a wish come to a betrothal is under way');
    return pair;
  };
  assert.ok(across('son', 2), 'he wishes for a woman of another village: offered and answered on the day');
  assert.ok(across(2, 'son'), 'she wishes for a man of another village: offered and answered on the day');
}
// 4c. A match refused is offered again on the asking day of the one it is for, not every day, or at once when it is wished anew
{
  const refusals = (st) => st.record.filter((e) => e.kind === 'matchRefused' && !e.self).length;
  const check = (what, set) => {
    const st = world();
    for (const k of ['refusedKin', 'hardBargain', 'refusedUs', 'refusedThem']) {
      const rel = st.pawns[2].rel;
      if (!rel.get(8)) rel.set(8, { mem: {} });
      rel.get(8).mem[k] = { v: -1, t: st.t }; // she holds him at enmity
    }
    st.t = 8 * DAY + ASK.hour; // his asking day (sim/wishes askingAfter)
    set(st);
    VB['sim/round'].matchDay(st);
    assert.strictEqual(refusals(st), 1, `${what}: offered and refused`);
    for (let d = 1; d < SEASON_DAYS; d++) {
      st.t += DAY;
      VB['sim/round'].matchDay(st);
    }
    assert.strictEqual(refusals(st), 1, `${what}: not offered again before his next asking day`);
    st.t += DAY;
    VB['sim/round'].matchDay(st);
    assert.strictEqual(refusals(st), 2, `${what}: offered again on it`);
    set(st);
    VB['sim/round'].matchDay(st);
    assert.strictEqual(refusals(st), 3, `${what}: set anew, offered at once`);
  };
  check('a wish', (st) => {
    if (!st.player) Sim.inhabit(st, 8);
    assert.strictEqual(Sim.wish(st, 8, 'match', 2), true);
  });
  check("a head's match for his son", (st) => {
    if (!st.player) Sim.inhabit(st, 6);
    assert.strictEqual(Sim.wish(st, 6, 'match', 2, { for: 8 }), true);
  });
}
// 5. A widow's dower when her household dissolves: paid her from its grain before the estate is taken; no later household owes it;
// her death ends it
{
  const st = world();
  assert.strictEqual(issue(st, { actor: 8, verb: 'marry', target: 2, args: { home: 1 }, source: 'debug' }), true);
  Terms.settle(st, 8, 2, { dowry: 0, gift: 40 }, 0);
  VB['sim/lifecycle'].killPawn(st, 8, 'killed');
  assert.deepStrictEqual(st.pawns[2].dower, { household: 1, n: 40 });
  const hh = st.households[1],
    held = st.pawns[2].stake || 0;
  Terms.dissolving(st, hh);
  assert.strictEqual(st.pawns[2].dower, undefined, 'paid as the house breaks up');
  assert.strictEqual((st.pawns[2].stake || 0) - held, 40, 'into her own hands');
  st.pawns[2].dower = { household: 0, n: 10 };
  VB['sim/lifecycle'].killPawn(st, 2, 'killed');
  assert.strictEqual(st.pawns[2].dower, undefined, 'her death ends it');
  sound(st, 'after the dower');
}

// 6. When a child's lot is paid (the custom lotPaid, Kim, 8 Dec 2026): at the death, no dowry; part as she leaves, TERMS.dowryShare of
// her share (the default); in full, all of it, booked as paid out, so that she takes no part in the division. The estate counts its
// livestock at customary worth.
{
  const C = VB['sim/customs'],
    set = (st, v) => {
      const k = C.IDX.lotPaid;
      for (const s of st.cenv.settlements) s.practice[k] = C.DIMS[k].opts.findIndex((o) => o[0] === v);
    };
  const st = world(),
    hh = st.households[0],
    H = VB['sim/herds'];
  const before = Terms.estateWorth(st, hh);
  (H.herdOf(st, hh, 'sheep') || H.makeHerd(st, hh, 'sheep')).ewes += 5;
  assert.strictEqual(
    Terms.estateWorth(st, hh) - before,
    5 * VB['sim/norms'].norm('worth', 'sheep'),
    'the estate counts its livestock',
  );
  set(st, 'full');
  const share = Terms.defaults(st, 8, 2, 1).dowry; // in full: all of her share
  assert.ok(share > 0, `a share to give (${share})`);
  set(st, 'part');
  assert.strictEqual(
    Terms.defaults(st, 8, 2, 1).dowry,
    Math.round(share * Terms.TERMS.dowryShare),
    'part: the default',
  );
  set(st, 'death');
  assert.strictEqual(Terms.defaults(st, 8, 2, 1).dowry, 0, 'at the death: no dowry');
  set(st, 'full');
  Terms.addAdvance(st, 4, hh.id, 30);
  assert.deepStrictEqual(Terms.sharers(st, hh, [2, 4]), [2], 'paid out in full: no part in the division');
  Terms.addAdvance(st, 4, hh.id, 30); // booked again (the division spent it)
  assert.ok(Terms.defaults(st, 8, 2, 1).dowry > share, "a sister paid out takes no part: her sisters' shares grow");
  sound(st, 'after the lots');
}

// 7. A portion for a child leaving for new land (the Decision endow, Kim, 8 Dec 2026): the part of the lot paid at leaving, in grain
// only, as far as the household can spare it above its reserve, the rest never owed; booked as an advance. A head not played weighs it
// at its season review (VB-1793; here the review is called with the threshold at 0, or past every weight); a played head is offered the
// Decision for a season. Nothing under 'death'; a move for any other reason gives nothing.
{
  const C = VB['sim/customs'],
    set = (st, v) => {
      const k = C.IDX.lotPaid;
      for (const s of st.cenv.settlements) s.practice[k] = C.DIMS[k].opts.findIndex((o) => o[0] === v);
    };
  const Ch = VB['sim/decisions'],
    review = (st, take = 0) => {
      const was = Ch.DECIDE.take;
      Ch.DECIDE.take = take;
      Ch.reviewDecisions(st, 0);
      Ch.DECIDE.take = was;
    };
  const settle = (st, id) =>
    issue(st, { actor: id, verb: 'move', target: 2, args: { reason: 'settle' }, source: 'found' });
  {
    // a head not played: nothing at once; held back below its threshold; given at its review past it
    const st = world(),
      hh = st.households[0];
    const due = Math.round(Terms.defaults(st, 8, 2, 1).dowry); // her part at leaving, as a dowry is ('part')
    const g0 = Stores.grainOf(hh);
    assert.strictEqual(settle(st, 2), true, 'she leaves for new land');
    assert.ok(due > 0, `a part due (${due})`);
    assert.strictEqual(Stores.grainOf(hh), g0, 'nothing given as she leaves');
    review(st, 2);
    assert.strictEqual(Stores.grainOf(hh), g0, 'held back below the threshold');
    assert.ok(Terms.giftWeight(st, 0, 2) > 0, 'a weight of the gift');
    review(st);
    assert.strictEqual(g0 - Stores.grainOf(hh), due, 'the household gives her part in grain');
    assert.deepStrictEqual(st.pawns[2].advance, { household: 0, n: due }, 'booked as an advance');
    assert.strictEqual(st.pawns[2].portion, undefined, 'nothing waits');
    issue(st, { actor: 4, verb: 'move', target: 2, args: { reason: 'marriage' }, source: 'found' });
    assert.strictEqual(st.pawns[4].advance, undefined, 'a move for another reason: no portion');
    sound(st, 'after the portion');
  }
  {
    // only what it can spare above its floor; the rest is not owed
    const st = world(),
      hh = st.households[0];
    set(st, 'full');
    settle(st, 2);
    hh.grain.barley -= Stores.grainOf(hh) - (VB['sim/hunger'].floorOf(st, hh) + 20.5);
    review(st);
    assert.strictEqual(st.pawns[2].advance.n, 20, `the 20 above the floor (${JSON.stringify(st.pawns[2].advance)})`);
    assert.ok(st.pawns[2].advance.full, 'paid out under full');
  }
  {
    // a portion that would leave the household short of food to the harvest weighs nothing
    const st = world(),
      hh = st.households[0];
    settle(st, 2);
    const K = VB['sim/decisions'].KINDS.endow,
      fr = VB['sim/foodneed'].foodReach(st, hh);
    hh.grain.barley -= Math.max(0, fr.held - fr.reach - 1);
    assert.strictEqual(K.weigh(st, 0, { to: 2 }), 0, 'short of food: it weighs nothing');
  }
  {
    // at the death: nothing given, nothing waits
    const st = world(),
      hh = st.households[0];
    set(st, 'death');
    const g0 = Stores.grainOf(hh);
    settle(st, 2);
    assert.strictEqual(Stores.grainOf(hh), g0, 'death: no portion');
    assert.strictEqual(st.pawns[2].advance, undefined, 'death: no advance');
  }
  {
    // only a child of the head or of its spouse: a brother or sister who leaves is given none, and the played head is told of none
    const st = world();
    VB['sim/heirs'].transfer(st, st.households[0], 2, 'retirement');
    VB['sim/heirs'].refreshRoles(st);
    VB['sim/player'].inhabit(st, 2);
    settle(st, 4);
    assert.strictEqual(st.pawns[4].portion, undefined, "the head's sister waits for no portion");
    assert.ok(!st.record.some((e) => e.kind === 'portionDue'), 'and nobody is told of one');
  }
  {
    // the played head: offered the Decision, gives when it takes it, and the offer lapses after a year (Kim, 11 Dec 2026)
    const st = world(),
      hh = st.households[0];
    VB['sim/player'].inhabit(st, 0);
    const g0 = Stores.grainOf(hh);
    settle(st, 2);
    assert.strictEqual(Stores.grainOf(hh), g0, 'played: nothing given before the Decision');
    const ds = Sim.decisions(st, 0).filter((d) => d.key === 'endow');
    assert.ok(ds.length === 1 && ds[0].band === 'ready' && ds[0].args.to === 2, `ready (${JSON.stringify(ds)})`);
    const pv = ds[0].preview;
    assert.ok(
      pv[0].k === 'given' &&
        pv[0].pawn === 2 &&
        pv[0].good === 'grain' &&
        pv[0].n > 0 &&
        pv[1].k === 'counted' &&
        pv[1].n === pv[0].n,
      `the preview as data: given and counted (${JSON.stringify(pv)})`,
    );
    assert.strictEqual(
      issue(st, { actor: 0, verb: 'choose', args: { key: 'endow', args: ds[0].args }, source: 'player' }),
      true,
      'given',
    );
    assert.ok(Stores.grainOf(hh) < g0 && st.pawns[2].advance.n === g0 - Stores.grainOf(hh), 'given and booked');
    assert.strictEqual(Sim.decisions(st, 0).filter((d) => d.key === 'endow').length, 0, 'given once');
    settle(st, 4);
    assert.strictEqual(Sim.decisions(st, 0).filter((d) => d.key === 'endow').length, 1, 'the sister waits too');
    sound(st, 'after the played portion');
    st.t += 13 * DAY;
    assert.strictEqual(Sim.decisions(st, 0).filter((d) => d.key === 'endow').length, 1, 'still open after a season');
    st.t += 36 * DAY;
    assert.strictEqual(Sim.decisions(st, 0).filter((d) => d.key === 'endow').length, 0, 'lapsed after a year');
  }
}

console.log('terms ok');
