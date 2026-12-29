// @suite integration
// Marriage offers (VB-293, VB-693; design.md, Marriage as a negotiation, The round as offers): a match is an offer a spokesman makes at
// an asking, kept in st.offers until the moving round, which the two who would marry and their spokesmen answer: each by its own
// judgement at the round, the played pawn whenever it likes before. Yes marries them in the offer's home and the handover follows; no
// leaves both unmarried, and a young pawn that refuses its head's match costs the head's opinion; the played pawn's silence lets
// it lapse with no hard feelings (Kim, 26 Dec 2026); a death lets it lapse; a save with an offer open plays on as the unbroken run.
const holdWeddings = require('./lib/wed.js');
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  R = VB['sim/records'],
  L = VB['sim/lifecycle'],
  N = VB['sim/skip'];
const { opinionOf } = VB['sim/relations'];
const { canon, kept } = require('./lib/canon.js'),
  { checkState } = require('./lib/invariants.js');
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const { island, scenario } = require('./lib/probe.js'),
  SEED = 8; // 18 until a house could no longer block the way past a cliff (25 Dec 2026), 20 until the natural landmarks (22 Dec 2026), 1 until frost hollows and south slopes went into the normal (21 Dec 2026: of 2 to 19 none has the scene), 12 until rivers laid silt (20 Dec 2026), 1 until marsh stood at any height (20 Dec 2026), 6 until lakes stood at their own level (20 Dec 2026), 51 until crops answered the summers' warmth (19 Dec 2026)
// every chance comes up (sim/rng's fix), for the round only
const roll = (st, f) => {
  const rs = new Set(Object.values(st.rng));
  rs.forEach((r) => {
    r.fix = 0;
  });
  try {
    f();
  } finally {
    rs.forEach((r) => {
      delete r.fix;
    });
  }
};
const told = (st, from, kind) =>
  st.record.slice(from).filter((e) => typeof e === 'object' && !e.self && e.kind === kind);
// Populous on the small island (VB-854) at seed 51 (37 before walking read the terrain's layers, 17 Dec 2026: of seeds 38 to 50 none
// has the scene; 17 before the high ground's tundra went by temperature, 17 Dec 2026: of seeds 1 to 36
// only 37 has the scene; 4 before houses and fields could clear a wood, 16 Dec: of seeds 1 to 24 only 17 has the scene; 20 before house sites were scored by what they carry; 12 before VB-329 switched the discomfort on, 29 Nov: of seeds 1 to 24 only 20 has the
// scene; 9 before VB-1951's gates moved the farms; was 42 until VB-888 dropped the empty villages, and on the 120 by 85 island 54: the scene needs a bride who speaks for herself),
// natural deaths off, every household given the means to marry; `before(st)` runs first (to play a pawn). The year's askings are held
// now, due at noon today (askAll), and with `round` the moving round is run at once, which answers them.
const { askFor } = VB['sim/asking'];
const noonOf = (st) => Math.floor(st.t / Sim.DAY) * Sim.DAY + 12;
const askAll = (st) =>
  roll(st, () => {
    for (const e of [...st.asking]) if (st.pawns[e.pawn].alive) askFor(st, e.pawn, noonOf(st));
  });
function scene(before = () => {}, round = true) {
  const st = scenario('populous', SEED);
  st.naturalDeaths = false;
  for (const h of st.households) h.grain.barley += 5000;
  for (const f of st.farmsteads) f.rung = 'timber'; // room for couples, as the scenes were found (sim/matching homeOk)
  before(st);
  const mark = st.record.length;
  askAll(st);
  if (round) roll(st, () => Sim.askAll(st));
  if (round) holdWeddings(st);
  return { st, mark };
}
// The round with no player: its first marriage of a son of the house (his father speaks for him) and a woman who speaks for herself, and
// the farm passes to him at the marriage (the handover custom 'marriage'). The first such, not the round's first marriage: since the
// villages' order turns by the year (VB-280), which village asks first depends on the year, so the scene is found, not assumed.
const plain = scene(),
  start = scenario('populous', SEED);
const wed = told(plain.st, plain.mark, 'married').find(
  (e) =>
    R.spokesmanOf(start, e.other) === e.other &&
    start.households[e.household].holder !== e.pawn &&
    R.spokesmanOf(start, e.pawn) === start.households[e.household].holder,
);
assert.ok(wed, 'the scene: a marriage in the round with a bride who speaks for herself');
const man = wed.pawn,
  woman = wed.other,
  home = wed.household,
  head = start.households[home].holder;
assert.ok(
  man !== undefined && head !== man && plain.st.households[home].holder === man,
  'the scene: a son marries and takes over the farm',
);
// (a place in service offered meanwhile, basis 'place', is answered on its own day, not the round's)
assert.deepStrictEqual(
  plain.st.offers.filter((o) => o.basis !== 'place'),
  [],
  "no player: every match asked is answered or lapsed by the round's end",
);
const play = (id) => (st) => {
  assert.strictEqual(Sim.inhabit(st, id), true);
  Sim.setAuto(st, id, false);
}; // the player answers for it (VB-1776: on automatic, its pawn's judgement answers at once)

// 1. spokesmanOf: a son of the house is spoken for by its holder; a holder, and one who speaks for itself, by itself.
{
  const st = scenario('populous', SEED);
  assert.strictEqual(R.spokesmanOf(st, man), head, 'a son of the house: the holder speaks');
  assert.strictEqual(R.spokesmanOf(st, head), head, 'a holder speaks for itself');
  assert.strictEqual(R.spokesmanOf(st, woman), woman, 'the bride speaks for herself');
  const servant = st.pawns.find((p) => p.alive && p.servant);
  if (servant) assert.strictEqual(R.spokesmanOf(st, servant.id), servant.id, 'a servant speaks for itself');
}

// 2. The played pawn is the man: his match is asked as any pawn's and open until the round; every answer is still to give.
const offered = () => {
  const s = scene(play(man), false),
    o = s.st.offers.find((x) => x.basis === 'match' && x.gives.man === man && x.wants.woman === woman);
  assert.ok(o && o.gives.home === home, `his match is open: ${JSON.stringify(s.st.offers)}`);
  return { ...s, o };
};
const round = (st) => roll(st, () => Sim.askAll(st));
{
  const { st, mark, o } = offered();
  assert.deepStrictEqual(
    o.answers.map((a) => [a.key, a.by, a.yes]),
    [
      ['man', man, null],
      ['manSide', head, null],
      ['woman', woman, null],
    ],
  );
  assert.ok(
    o.judged === noonOf(st) && o.due === o.made + VB['sim/offers'].PROPOSAL.marriage * Sim.DAY,
    'it stands for the player to answer; the others answer at the round, once it has (Kim, 26 Dec 2026)',
  );
  assert.ok(
    typeof o.fancy === 'number' && o.fancy >= 0 && o.fancy <= 1,
    'the fancy drawn at the asking is kept on the offer',
  );
  assert.strictEqual(R.spouseOf(st, man), null);
  assert.strictEqual(R.spouseOf(st, woman), null);
  assert.ok(
    told(st, mark, 'offered').some((e) => e.pawn === man && e.other === woman),
    'the offer is told',
  );
  for (const id of [man, woman])
    assert.ok(
      Sim.recordOf(st, { pawn: id, life: true }).some((e) => e.kind === 'offered'),
      `in the life of ${id}`,
    );
  sound(st, 'an offer open');
  // only a pawn with an answer still to give answers, once, and only an open offer (VB-690: the verb is any pawn's)
  const none = st.living.find((id) => !o.answers.some((a) => a.by === id));
  assert.ok(
    /no answer to give/.test(
      Sim.command(st, { actor: none, verb: 'answer', target: o.id, args: { yes: true }, source: 'player' }),
    ),
  );
  assert.ok(/no open offer/.test(Sim.answer(st, st.player.pawn, st.offerSeq, true)));
  assert.ok(/cannot answer/.test(Sim.answer(st, st.player.pawn, o.id, 'yes')));
}

// 3. Yes is his answer; the others give theirs at the round, which betroths them; he marries them in the offer's home by his Decision, and the handover follows as it would
// have, once the played heir says yes to it.
{
  const { st, o } = offered();
  assert.strictEqual(Sim.answer(st, st.player.pawn, o.id, true), true);
  assert.ok(st.offers.includes(o) && R.spouseOf(st, man) === null, 'the others answer at the round');
  assert.strictEqual(o.due, noonOf(st), 'due at the round again');
  round(st);
  assert.ok(
    VB['sim/unwed'].betrothedOf(st, man) && R.spouseOf(st, man) === null,
    'betrothed: the played man marries by his Decision',
  );
  holdWeddings.read(st, man);
  assert.strictEqual(
    Sim.command(st, { actor: man, verb: 'choose', args: { key: 'wed', args: {} }, source: 'player' }),
    true,
    'he takes "Marry and move" (Kim, 5 Dec 2026)',
  );
  assert.strictEqual(R.spouseOf(st, man), null, 'their day is named, some days ahead');
  holdWeddings(st, man);
  assert.strictEqual(R.spouseOf(st, man), woman);
  assert.strictEqual(st.pawns[woman].household, home);
  assert.strictEqual(st.pawns[man].household, home);
  // the handover the marriage brings is the holder's offer, which the played heir answers (VB-692)
  const h = st.offers.find((x) => x.basis === 'handover');
  assert.ok(
    h && h.to === man && st.offers.filter((x) => x.basis !== 'place').length === 1, // a place in service is its own
    `the handover asks the played heir: ${JSON.stringify(st.offers)}`,
  );
  sound(st, 'the handover offered');
  assert.strictEqual(Sim.answer(st, st.player.pawn, h.id, true), true);
  assert.strictEqual(
    st.households[home].holder,
    plain.st.households[home].holder,
    'the farm passes to him as at the round',
  );
  assert.deepStrictEqual(
    st.offers.filter((x) => x.basis !== 'place'),
    [],
  );
  sound(st, 'an offer accepted');
}

// 4. No closes it at once, leaves both unmarried and logs the refusal; the father, whose match it was, thinks less of his son by 0.2, as
// his honour feels it (VB-520).
{
  const { st, o } = offered(),
    was = opinionOf(st, head, man);
  assert.strictEqual(Sim.answer(st, st.player.pawn, o.id, false), true);
  assert.strictEqual(R.spouseOf(st, man), null);
  assert.strictEqual(R.spouseOf(st, woman), null);
  const ev = told(st, 0, 'matchRefused');
  assert.ok(
    ev.length === 1 &&
      ev[0].pawn === man &&
      ev[0].other === woman &&
      ev[0].by === man &&
      ev[0].text.startsWith(Sim.fullName(st.pawns[man])),
    'the refusal names who refused',
  );
  for (const id of [man, woman])
    assert.ok(
      Sim.recordOf(st, { pawn: id, life: true }).some((e) => e.kind === 'matchRefused'),
      `in the life of ${id}`,
    );
  // a breach, felt by the head's honour (VB-520: TRAITS.acts.honour.breach, 0.5 to 1.5 times the memory's -0.2)
  const fall = 0.2 * VB['sim/traits'].act(st, head, 'honour', 'breach');
  assert.ok(
    Math.abs(opinionOf(st, head, man) - (was - fall)) < 1e-9,
    `the head's opinion falls by 0.2 times his honour's (${fall}; ${was} to ${opinionOf(st, head, man)})`,
  );
  assert.strictEqual(st.households[home].holder, head, 'no marriage, no handover');
  assert.ok(!st.offers.includes(o));
  assert.ok(/no open offer/.test(Sim.answer(st, st.player.pawn, o.id, true)), 'a closed offer takes no answer');
  sound(st, 'an offer refused');
}

// 5. No answer: the match stands past the round, on automatic too, and then lapses with no hard feelings: nobody marries, no opinion
// falls, and the same match is not made again for a while (Kim, 26 Dec 2026).
{
  const { PROPOSAL, turnedDown } = VB['sim/offers'];
  const { st, mark, o } = offered(),
    was = opinionOf(st, head, man);
  Sim.setAuto(st, man, true);
  round(st);
  assert.ok(st.offers.includes(o) && !VB['sim/unwed'].betrothedOf(st, man), 'the round does not answer for the player');
  assert.strictEqual(o.answers.find((a) => a.by === man).yes, null, 'nor does his judgement, on automatic');
  st.t = o.due; // no days are played: his opinion of others stands still
  VB['sim/offers'].dueOffers(st);
  assert.ok(!st.offers.includes(o) && R.spouseOf(st, man) === null, 'unanswered to its end: closed, nobody married');
  assert.ok(
    told(st, mark, 'offerLapsed').some((e) => e.pawn === man && /nobody answered/.test(e.text)),
    'told as lapsed',
  );
  assert.ok(
    Math.abs(opinionOf(st, head, man) - was) < 0.01,
    'no hard feelings (old memories fade a little in the days)',
  );
  assert.ok(turnedDown(st, o), 'not made again at once');
  st.t += PROPOSAL.again * Sim.DAY;
  assert.ok(!turnedDown(st, o), 'but after a while');
}

// 6. The player as head: a son's match is asked as any, and waits for the head's answer with the others'.
{
  const { st } = scene(play(head), false),
    o = st.offers.find((x) => x.basis === 'match' && x.gives.man === man && x.wants.woman === woman);
  assert.ok(
    o && o.answers.some((a) => a.key === 'manSide' && a.by === head && a.yes === null),
    "the son's match waits for the head",
  );
  const was = opinionOf(st, head, man);
  assert.strictEqual(Sim.answer(st, st.player.pawn, o.id, false), true);
  assert.strictEqual(opinionOf(st, head, man), was, 'refusing as a spokesman is remembered by no one');
  assert.strictEqual(R.spouseOf(st, man), null);
}

// 7. The man dies with the offer open: at the round it lapses, and says why.
{
  const { st, mark } = offered();
  Sim.killPawn(st, man, 'illness');
  round(st);
  const ev = told(st, mark, 'offerLapsed').filter((e) => e.pawn === man);
  assert.ok(
    ev.length >= 1 && ev.every((e) => /has died/.test(e.text)),
    `each offer he was in lapses: ${ev.map((e) => e.text)}`,
  );
  assert.notStrictEqual(R.spouseOf(st, woman), man);
  sound(st, 'an offer lapsed');
}

// 8. A save made with an offer open loads and plays on as the unbroken run.
{
  const { st, o } = offered(),
    text = JSON.stringify(Sim.save(st));
  const back = Sim.load(island(SEED), JSON.parse(text));
  assert.ok(
    back.offers.some((x) => x.id === o.id && x.fancy === o.fancy),
    'the open offer is saved, with its fancy',
  );
  for (const s of [st, back]) {
    Sim.advance(s, 3);
    assert.strictEqual(Sim.answer(s, man, o.id, true), true);
    round(s);
    Sim.advance(s, 2 * Sim.DAY);
  }
  const bad = [...new Set([...Object.keys(kept(st)), ...Object.keys(kept(back))])].filter(
    (k) => k !== 'w' && canon(st[k]) !== canon(back[k]),
  );
  assert.deepStrictEqual(bad, [], 'the loaded run plays as the unbroken one');
  const b = VB['sim/unwed'].betrothedOf(back, man);
  assert.ok(b && b.woman === woman, 'betrothed in the loaded run too (the played man marries by his Decision)');
}

// 9. A skip stops on an offer that waits for the played pawn's answer, but not on one open when it began.
{
  const st = scenario('populous', SEED);
  st.naturalDeaths = false;
  for (const h of st.households) h.grain.barley += 5000;
  for (const f of st.farmsteads) f.rung = 'timber'; // room for couples, as the scene was found (sim/matching homeOk)
  Sim.inhabit(st, man);
  Sim.setAuto(st, man, false); // the player answers for it (VB-1776: on automatic, its pawn's judgement answers at once)
  const from = Sim.skipFrom(st);
  assert.strictEqual(from.offer, st.offerSeq);
  askAll(st);
  let stop;
  for (let k = 0; k < 1000 && (stop = Sim.skipStop(st, from)) && stop.why !== 'offer' && stop.why !== 'year'; k++);
  assert.ok(stop && stop.why === 'offer' && N.SKIP.offer, `the skip stops on the offer: ${JSON.stringify(stop)}`);
  const later = Sim.skipFrom(st);
  assert.ok(later.offer > st.offers.find((x) => x.gives && x.gives.man === man).id, 'the open offer is noted');
  stop = Sim.skipStop(st, later);
  assert.ok(!stop || stop.why !== 'offer', 'an offer open at the start does not stop the skip');
}
console.log(
  `offers ok: a match asked is open until the round; the played man's yes, no and silence (the handover` +
    " following); the head answers for a son; refusing a head's match costs 0.2 of its opinion, times its honour's; a death lapses it; saved and loaded; a skip stops on it",
);

// 10. Opinion in the negotiation (VB-275): the score, the young's no and the spokesmen's no, with opinions set through relations' remember.
// Enmity: two kinds of memory that together pass SOCIAL.enemy (claim -0.45 and border -0.3 at most).
{
  const { MARRIAGE } = VB['sim/rules'],
    { SOCIAL } = VB['sim/ties'],
    { remember } = VB['sim/relations'],
    { matchScore } = VB['sim/matching'];
  const hate = (st, a, b) => {
    // quarrels until a is b's enemy (three of each did at seed 20; how far depends on what a thought of b before)
    for (let k = 0; k < 6 && opinionOf(st, a, b) > SOCIAL.enemy; k++) {
      remember(st, a, b, 'claim');
      remember(st, a, b, 'border');
      if (k >= 3) remember(st, a, b, 'crop'); // past what claims and borders reach alone
    }
    assert.ok(opinionOf(st, a, b) <= SOCIAL.enemy, `${a} is an enemy of ${b}: ${opinionOf(st, a, b)}`);
  };
  const asked = (st, from) => told(st, from, 'matchRefused');
  // (a) liking moves matchScore by the mean of the two opinions.
  {
    const st = scenario('populous', SEED),
      M = st.pawns[man],
      F = st.pawns[woman];
    const score = () => matchScore(st, M, F, 0.5, false),
      rest = () => score() - (MARRIAGE.liking * (opinionOf(st, man, woman) + opinionOf(st, woman, man))) / 2;
    const s0 = score(),
      r0 = rest();
    remember(st, man, woman, 'bull');
    remember(st, man, woman, 'bull');
    remember(st, woman, man, 'bull');
    const mean = (opinionOf(st, man, woman) + opinionOf(st, woman, man)) / 2;
    assert.ok(mean > 0.05, `the opinions are set: ${mean}`);
    assert.ok(
      Math.abs(score() - (s0 + MARRIAGE.liking * mean)) < 1e-9,
      'liking moves the score by the mean of the two opinions',
    );
    assert.ok(Math.abs(rest() - r0) < 1e-9, 'and by nothing else');
    hate(st, man, woman); // one-sided enmity: the mean falls by half of it
    assert.ok(Math.abs(rest() - r0) < 1e-9, 'a one-sided opinion counts half');
  }
  // The match of the scene, offered by the man's spokesman with the fancy at its mean and due at the round, and the round run.
  const matched = (before) => {
    const st = scenario('populous', SEED);
    st.naturalDeaths = false;
    for (const h of st.households) h.grain.barley += 5000;
    before(st);
    const mark = st.record.length;
    assert.strictEqual(
      Sim.command(st, {
        actor: head,
        verb: 'offer',
        target: woman,
        source: 'asking',
        args: { basis: 'match', gives: { man, home }, wants: { woman }, due: noonOf(st), round: true, fancy: 0.5 },
      }),
      true,
    );
    round(st);
    return { st, mark };
  };
  // (b) an unplayed young pawn at enmity or below answers no at the round, and its spokesman's opinion of him falls (refusedMatch).
  {
    let was;
    const { st, mark } = matched((s) => {
      hate(s, man, woman);
      was = opinionOf(s, head, man);
    });
    assert.notStrictEqual(R.spouseOf(st, man), woman, 'the young man at enmity does not marry her');
    const no = asked(st, mark).find((e) => e.pawn === man && e.other === woman);
    assert.ok(
      no && no.by === man && no.reason === 'enmity',
      `the refusal is told: ${asked(st, mark).map((e) => e.text)}`,
    );
    assert.ok(no.text.startsWith(Sim.fullName(st.pawns[man])), 'by the one at enmity');
    // he remembers the refusal (refusedMatch, fading from the round on), and his opinion falls (the check was 0.15 or more at seed 20)
    const mem = st.pawns[head].rel.get(man)?.mem.refusedMatch;
    assert.ok(
      mem && mem.v < 0 && opinionOf(st, head, man) < was - 0.1,
      `the spokesman's opinion falls by refusedMatch: ${was} to ${opinionOf(st, head, man)} (${mem && mem.v})`,
    );
    sound(st, 'a young pawn refused');
  }
  // (c) a spokesman weighs the other side's spokesman in the score as he reads it, MARRIAGE.headsLiking a point of his opinion (VB-693):
  // enmity alone no longer says no for him.
  {
    const { sideScore } = VB['sim/matching'];
    const st = scenario('populous', SEED),
      M = st.pawns[man],
      F = st.pawns[woman],
      read = () => sideScore(st, M, F, 0.5, head, woman);
    const s0 = read(),
      o0 = opinionOf(st, head, woman);
    hate(st, head, woman);
    assert.ok(
      Math.abs(read() - (s0 + MARRIAGE.headsLiking * (opinionOf(st, head, woman) - o0))) < 1e-9,
      'the score as he reads it falls by half a point a point',
    );
    assert.strictEqual(
      sideScore(st, M, F, 0.5, woman, woman),
      matchScore(st, { ...M, age: R.age(st, M) }, { ...F, age: R.age(st, F) }, 0.5, false),
      'one who speaks for both adds nothing',
    );
    const { st: s2 } = matched((s) => hate(s, head, woman));
    holdWeddings(s2);
    assert.strictEqual(
      R.spouseOf(s2, man),
      woman,
      'a father at enmity with the bride still makes a match that reaches the lowest score',
    );
  }
  // control: the same scene with only mild dislike (above the line) marries.
  {
    const { st } = matched((s) => {
      remember(s, man, woman, 'claim');
      assert.ok(opinionOf(s, man, woman) > SOCIAL.enemy);
    });
    holdWeddings(st);
    assert.strictEqual(R.spouseOf(st, man), woman, 'dislike above the line still says yes');
  }
}
console.log("offers ok: opinion in the answers: the young's no at enmity, the spokesmen's liking in the score");
