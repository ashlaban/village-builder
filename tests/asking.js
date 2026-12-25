// @suite fast
// The asking day (VB-823; docs/plans/VB-682.md, sections 2, 3 and 7), on a constructed state (tests/lib/tiny.js): the queue of askings
// (st.asking, sim/wishes) and each pawn's day by its id; no offer while one is open; the cap of ASK.held open matches on one woman, and of
// ASK.pool candidates weighed; an offer that lapses at the asker's next asking when the one asked has married another; the played
// pawn's match is asked as any pawn's; the invariants hold throughout.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, YEAR, SEASON_DAYS, ASK } = VB['sim/rules'];
const { seek, seedAsking } = VB['sim/wishes'];
const { askFor, askMatch, dueRound, dueAnswer } = VB['sim/asking'];
const { issue } = VB['sim/commands'];
const R = VB['sim/records'];
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const SEASON = SEASON_DAYS * DAY;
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
// Two villages: village 0 holds households 0 (holder 0, daughters 2 to 5) and 1 (holder 6, children 8 to 10); village 1 household 2.
// Aged as each case needs: daughters 2 (21), 4 (20), 5 (19); sons 8 (22) and 10 (20); 9 young.
function world() {
  const st = tinyState(
    tinyWorld(map),
    [
      { at: [3, 5], farms: 2 },
      { at: [11, 2], farms: 1 },
    ],
    { seed: 2 },
  ); // seed 2 since VB-1951 moved the draws
  const aged = (id, years) => {
    st.pawns[id].born = st.t - years * YEAR - DAY;
    st.pawns[id].age = years;
  };
  aged(2, 21);
  aged(4, 20);
  aged(5, 19);
  aged(10, 20);
  aged(8, 22);
  for (const h of st.households) h.grain.barley += 5000;
  VB['sim/heirs'].refreshRoles(st);
  seedAsking(st); // the ages were changed after the state was seeded
  return st;
}
const entry = (st, id) => st.asking.find((e) => e.pawn === id);
// The clock run on until just past time t (each asking due by then held by its entry of the calendar)
const until = (st, t) => VB.sim.advance(st, Math.ceil((t - st.t) * 10 + 1) / 10);
const onItsDay = (id, t) => Math.abs(((((t - ASK.hour) % SEASON) + SEASON) % SEASON) - (id % SEASON_DAYS) * DAY) < 1e-6;

// 1. The queue: one entry each who seeks or will, on its own day of the season at ASK.hour; a child's at the first after its 18th birthday
{
  const st = world();
  sound(st, 'seeded');
  for (const e of st.asking) assert.ok(onItsDay(e.pawn, e.t), `pawn ${e.pawn}: due ${e.t}, on its day`);
  for (const id of [2, 4, 5, 8, 10]) {
    const e = entry(st, id);
    assert.ok(e && e.t > st.t && e.t <= st.t + SEASON, `pawn ${id} seeks: within the season`);
  }
  const child = st.pawns[9],
    grown = child.born + 18 * YEAR;
  assert.ok(entry(st, 9).t >= grown && entry(st, 9).t < grown + SEASON, 'the child: at its coming of age');
  assert.ok(!entry(st, 0) && !entry(st, 6), 'the married holders seek nothing');
  // the asking day: taken from the head, and written for the next season
  const t8 = entry(st, 8).t;
  until(st, t8);
  assert.strictEqual(entry(st, 8).t, t8 + SEASON, 'asked, and due again a season on');
  assert.ok(st.asking[0].t > st.t, 'nothing due is left at the head');
  // a death drops the entry, and writes the widowed spouse's
  assert.ok(!entry(st, 1), 'the holder of household 0 is married');
  VB['sim/lifecycle'].killPawn(st, 0);
  assert.ok(!entry(st, 0) && entry(st, 1) && onItsDay(1, entry(st, 1).t), 'the widow seeks, on her own day');
  sound(st, 'after the askings and a death');
}

// 2. An asking makes the offer of its best open rung, a match answered within the asked side's days; no second offer while it is open
{
  const st = world();
  st.rng.society.fix = 0.1;
  assert.strictEqual(askFor(st, 8), 'match', 'a man of age asks a match');
  const o = st.offers.find((x) => x.id === st.pawns[8].ask);
  assert.ok(o && o.basis === 'match' && o.gives.man === 8 && !o.round, 'his spokesman offered him');
  assert.strictEqual(o.due, dueAnswer(st), "answered within the asked side's days, not at the round (Kim, 5 Dec 2026)");
  assert.ok(
    o.answers.every((a) => a.yes === null),
    'nobody answers before the round',
  );
  delete st.rng.society.fix;
  sound(st, 'an offer made at an asking');
  const n = st.offers.length;
  assert.strictEqual(askFor(st, 8), 'held', 'holding an open offer, he asks nothing');
  assert.strictEqual(st.offers.length, n, 'no second offer');
}

// 2b. The one asked waits out the days to answer, then answers what it holds best first (Kim, 7 Dec 2026): at the first offer's due,
//     every open match it is asked in is answered, by its side's score, the best first; once it has married the rest lapse
{
  const st = world(),
    her = 10;
  for (const id of [3, 4]) {
    st.pawns[id].born = st.t - (22 + id) * YEAR - DAY; // two brothers of age, of another farm
    st.pawns[id].age = R.age(st, st.pawns[id]);
  }
  const ask = (man) =>
    issue(st, {
      actor: R.spokesmanOf(st, man),
      verb: 'offer',
      target: R.spokesmanOf(st, her),
      args: {
        basis: 'match',
        gives: { man, home: st.pawns[man].household },
        wants: { woman: her },
        due: dueAnswer(st),
      },
      source: 'asking',
    });
  assert.strictEqual(ask(3), true, 'the first asks');
  st.t += DAY;
  const r2 = ask(4);
  assert.strictEqual(r2, true, `a second asks a day later: ${r2}`);
  const open = st.offers.filter((o) => o.basis === 'match' && o.wants.woman === her);
  const order = VB['sim/offers'].BASES.match.together(st, open[0]);
  const { sideScore } = VB['sim/matching'],
    by = R.spokesmanOf(st, her),
    read = (o) => sideScore(st, st.pawns[o.gives.man], st.pawns[her], 0.5, by, R.spokesmanOf(st, o.gives.man));
  assert.ok(order.length === 2 && read(order[0]) >= read(order[1]), 'both answered together, the best first');
  st.t = open[0].due;
  VB['sim/offers'].dueOffers(st);
  assert.ok(
    !st.offers.some((o) => o.basis === 'match' && o.wants.woman === her),
    'at the first due, the later offer is answered too',
  );
}

// 3. Caps: a woman asked by ASK.held open matches is asked by no more (the next asker turns to his next best); at most ASK.pool
// candidates are weighed at one asking
{
  const st = world();
  const her = 2,
    fake = [];
  for (let k = 0; k < ASK.held; k++)
    fake.push({ id: 1000 + k, basis: 'match', gives: { man: -1, home: 0 }, wants: { woman: her }, answers: [] });
  st.offers.push(...fake); // the count of those asking her is all that is read
  const why = issue(st, {
    actor: 6,
    verb: 'offer',
    target: 0,
    args: { basis: 'match', gives: { man: 8, home: 1 }, wants: { woman: her }, due: dueRound(st), round: true },
    source: 'asking',
  });
  assert.ok(typeof why === 'string' && /asked by 5/.test(why), `a sixth is refused: ${why}`);
  const w0 = VB.count.asksWeighed;
  const r = askMatch(st, 8, dueRound(st));
  const o = st.offers.find((x) => x.id === st.pawns[8].ask);
  assert.ok(r !== 'made' || o.wants.woman !== her, `he turns to another: ${r}`);
  assert.ok(VB.count.asksWeighed - w0 <= ASK.pool, 'at most ASK.pool weighed');
  // the rule: only her
  for (const x of fake) st.offers.splice(st.offers.indexOf(x), 1);
  if (o) VB['sim/offers'].conclude(st, o, 'the test');
  assert.strictEqual(askMatch(st, 8, dueRound(st), { only: her }), 'made', 'asked by fewer, she may be asked');
}

// 4. A lapse: the one asked marries another; the offer lapses at the asker's next asking, and he asks again on his day after
{
  const st = world();
  st.rng.society.fix = 0.1;
  assert.strictEqual(askFor(st, 8), 'match');
  const o = st.offers.find((x) => x.id === st.pawns[8].ask),
    her = o.wants.woman;
  delete st.rng.society.fix;
  assert.strictEqual(
    issue(st, { actor: 10, verb: 'marry', target: her, args: { home: 1 }, source: 'debug' }),
    true,
    'she marries his brother',
  );
  until(st, entry(st, 8).t);
  assert.ok(!st.offers.includes(o), 'his offer lapsed');
  assert.ok(st.pawns[8].ask !== o.id, 'his ask is cleared (he may have asked anew on his day)');
  assert.ok(entry(st, 8).t > st.t, 'he asks again on his next day');
  sound(st, 'after the lapse');
}

// 5. The played pawn: its match is asked as any pawn's (VB-693), by its spokesman or by itself, unless it wishes not this year
{
  const st = world();
  st.rng.society.fix = 0.1;
  assert.strictEqual(VB.sim.inhabit(st, 8), true);
  assert.strictEqual(st.player && st.player.pawn, 8, 'the player plays the son');
  const spoken = R.spokesmanOf(st, 8);
  assert.strictEqual(askFor(st, 8), 'match', `his match is asked, by pawn ${spoken}`);
  const mine = st.offers.find((x) => x.id === st.pawns[8].ask);
  assert.ok(
    mine.answers.every((a) => a.yes === null),
    'and the player answers it, as the others, by the round',
  );
  VB['sim/offers'].conclude(st, mine, 'the test');
  VB.sim.wish(st, st.player.pawn, 'match', false);
  assert.notStrictEqual(askFor(st, 8), 'match', 'not this year: no match is asked for him');
  VB.sim.wish(st, st.player.pawn, 'match', null);
  assert.strictEqual(VB.sim.inhabit(st, 6), true);
  assert.strictEqual(
    askFor(st, 8),
    'match',
    'his spokesman played: the match is asked, and the player answers for his side',
  );
  delete st.rng.society.fix;
  sound(st, 'the played pawn');
}
const { twins } = require('./lib/twins.js');
// VB-1776: on automatic with nothing queued, the played son asks through the season as the same son unplayed (his wish his own
// choosing, sim/asking askFor; a call where his asking found nobody, callAround; the answers his judgement's, sim/offers make)
twins(world, 8, (st) => VB.sim.advance(st, SEASON), 'a season of asking');
twins(world, 4, (st) => VB.sim.advance(st, SEASON), 'a season of asking, the daughter played');
// The two rules of the asking day the season above may not reach (review of VB-1776, F1), each made to act. askFor: the son hungry
// on his asking day, his own choosing puts off the match ("not this year"), played or not, and he asks none. callAround: his asking
// finds nobody (every woman of his village too hungry to marry), and he calls at the farm of one of age in the other village.
const askingOf = (st, id) => {
  // his entry due now, at the head of the queue (the others later in the season): the asking day holds it at once (sim/asking askingDay)
  const e = st.asking.find((x) => x.pawn === id);
  st.asking = [{ ...e, t: st.t }, ...st.asking.filter((x) => x !== e)];
  VB['sim/asking'].askingDay(st);
};
{
  const [a] = twins(
    world,
    8,
    (st) => {
      st.rng.society.fix = 0.1;
      st.pawns[8].hunger = 0.6;
      askingOf(st, 8);
    },
    'askFor, the son hungry',
  );
  assert.ok(!Number.isInteger(a.pawns[8].ask), 'hungry: no match is asked, played or not');
  assert.strictEqual(VB['sim/wishes'].wishOf(a, 8, 'match'), false, 'his own choosing: not this year');
}
{
  const hungry = () => {
    const st = world();
    st.pawns[13].born = st.t - 20 * YEAR - DAY;
    st.pawns[13].age = 20;
    for (const id of [2, 4, 5, 13]) st.pawns[id].hunger = 0.6; // the women of age: too hungry to be asked, not to be called on
    for (const v of st.villages) v.crowded = 1; // no plot to ask for at home (a plot is asked when asked, Kim 9 Dec 2026)
    seedAsking(st);
    return st;
  };
  const [a] = twins(hungry, 8, (st) => askingOf(st, 8), 'callAround, his asking finding nobody');
  assert.strictEqual(a.pawns[8].called, a.t, 'he calls at her farm, played or not (sim/occasions callAt)');
}
// 6. The Decision "Ask for the hand" is open for no one of a settlers' party (sim/sites), as an asking asks nobody for it; nor for one
// who holds an open offer of another basis about its future, whose match offer the verb would refuse
{
  const asks = (st, by) => VB.sim.decisions(st, by).some((d) => d.key === 'ask' && d.args.for === 8);
  const st = world(),
    by = R.spokesmanOf(st, 8);
  assert.ok(asks(st, by), 'a son of age may be asked for');
  st.sites = [{ id: 0, leader: 8, party: { all: [8], followers: [] } }];
  assert.ok(!asks(st, by), 'not while he is of a party building a new farm');
  st.sites = [];
  assert.ok(asks(st, by), 'and again when he is not');
  const plot = VB['sim/farmclaims'].askLand(st, 8, 0, { plot: 0 }, dueAnswer(st), false);
  assert.strictEqual(plot, true, `he asks for a plot: ${plot}`);
  assert.ok(!asks(st, by), 'not while he waits for the answer to it');
}
console.log('asking: the queue and its days, an offer a seeker, the caps, a lapse, the played pawn');
