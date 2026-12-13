// @suite fast
// Places in service on a constructed state (VB-694; plan VB-682, section 4.2; tests/lib/tiny.js): a head short of hands offers a place
// and the adult answers by its own judgement; each of its reasons for a no (enmity, its home left short, the master hungrier, a parent
// there); kin before a stranger; a servant stays while its master is short; a lone holder is served; a played head is asked first and
// shown its pawn's judgement as advice. A village of five farms, each of three fields: 0 and 1 keep hands to spare, 2 and 3 are short.
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const P = VB['sim/service'],
  S = VB['sim/service'],
  Offers = VB['sim/offers'];
const { issue } = VB['sim/commands'],
  { remember } = VB['sim/relations'],
  { moveTo } = VB['sim/heirs'],
  { SOCIAL } = VB['sim/ties'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('PLACES FAIL:', m);
  }
};
const map = Array.from({ length: 10 }, () => '.'.repeat(14));
const fresh = () => tinyState(tinyWorld(map), [{ at: [6, 5], farms: 5 }], { seed: 7 });
// the head of household hh offers a place to pawn q, due now: the unplayed answer at once
const offer = (st, hh, q) =>
  issue(st, {
    actor: hh.holder,
    verb: 'offer',
    target: q,
    args: { basis: 'place', gives: { household: hh.id }, due: st.t },
    source: 'round',
  });
const placeOf = (st, hh) => st.offers.find((o) => o.basis === 'place' && o.gives.household === hh.id) || null;
// the setup this file is written on (seed 7): household 1 a couple with three grown children (pawns 6, 7, 8), household 2 short
{
  const st = fresh(),
    [h0, h1, h2, h3] = st.households;
  check(
    h1.members.includes(8) && st.pawns[8].age >= 18 && st.pawns[8].father === h1.holder,
    'setup: pawn 8 a grown child of household 1',
  );
  check(
    P.shortOf(st, h2) && P.shortOf(st, h3) && !P.shortOf(st, h0) && !P.shortOf(st, h1),
    'setup: households 2 and 3 short, 0 and 1 not',
  );
  check(P.serviceShut(st, st.pawns[8]) === null, `setup: Service open to pawn 8 (${P.serviceShut(st, st.pawns[8])})`);
}
// 1. A yes: the adult walks to the short farm as a servant, with its flag and servedSince (VB-634), counted
{
  const st = fresh(),
    [, h1, h2, h3] = st.households,
    q = st.pawns[8];
  VB.resetCounts();
  check(offer(st, h2, 8) === true, 'the head offers');
  check(
    q.household === h2.id && q.servant && q.servedSince === st.t,
    `pawn 8 serves at household 2 (${q.household}, servedSince ${q.servedSince})`,
  );
  check(VB.count.placeSettled === 1 && VB.count.placeRefused === 0, 'counted as settled');
  check(
    Sim.recordOf(st, { pawn: 8, life: true }).some((e) => e.kind === 'service'),
    'a life event of service',
  );
  // 2. A servant stays: its going would leave its master short, so Service is shut to it; a short head passes it by
  check(P.serviceShut(st, q) !== null, 'Service is shut to the servant while its master is short');
  check(P.askPlace(st, 8, st.t) === 'shut', 'it asks for no other place');
  check(
    P.headPlace(st, h3, st.t, { pool: [8] }) === 'nobody' && q.household === h2.id,
    'another short head does not take it',
  );
  check(st.pawns[7].household === h1.id, 'its brother stays home');
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
// 3. Each no of the adult, counted by its reason; the head remembers the refusal (SOCIAL.memories.refusedPlace)
const no = (why, set, counter) => {
  const st = fresh(),
    [, h1, h2] = st.households,
    q = st.pawns[8];
  set(st, h1, h2);
  VB.resetCounts();
  const r = offer(st, h2, 8);
  check(r === true, `${why}: the offer is made (${r})`);
  check(q.household === h1.id && !q.servant, `${why}: pawn 8 stays home`);
  check(VB.count.placeRefused === 1 && VB.count.placeSettled === 0, `${why}: refused`);
  for (const c of ['placeNoEnemy', 'placeNoHome', 'placeNoHunger'])
    check(VB.count[c] === (c === counter ? 1 : 0), `${why}: ${c} ${VB.count[c]}`);
  const m = st.pawns[h2.holder].rel.get(8);
  check(!!m && !!m.mem.refusedPlace, `${why}: the head remembers that pawn 8 refused the place`);
  check(!placeOf(st, h2), `${why}: the offer is closed`);
};
no(
  'enemy',
  (st, h1, h2) => {
    for (const k of ['claim', 'claim', 'claim', 'marriedAgainst']) remember(st, 8, h2.holder, k);
    check(Offers.answerOpinion(st, 8, h2.holder) <= SOCIAL.enemy, 'enemy: setup: pawn 8 at enmity with the head');
  },
  'placeNoEnemy',
);
no(
  'home',
  (st, h1) => {
    const h4 = st.households[4];
    for (const id of [6, 7]) moveTo(st, id, h4.id); // household 1 down to its couple and pawn 8: a hand a field, short without it
    check(!P.shortOf(st, h1), 'home: setup: household 1 not short with pawn 8');
  },
  'placeNoHome',
);
no(
  'hunger',
  (st, h1, h2) => {
    for (const id of h2.members) st.pawns[id].hunger = 0.6;
    for (const id of h1.members) st.pawns[id].hunger = 0.1;
  },
  'placeNoHunger',
);
no(
  'parent',
  (st, h1, h2) => {
    moveTo(st, st.pawns[8].mother, h2.id); // its mother lives at the short farm, and a grown hand of it leaves
    moveTo(
      st,
      h2.members.find((id) => id !== h2.holder && st.pawns[id].age >= 18 && id !== st.pawns[8].mother),
      st.households[4].id,
    );
    check(
      st.pawns[st.pawns[8].mother].household === h2.id && P.shortOf(st, h2),
      'parent: setup: its mother at household 2, still short',
    );
  },
  null,
);
// 4. Kin before a stranger: the head of household 3 chooses its kin (pawn 8, made its brother's son) before one it thinks better of
{
  const st = fresh(),
    h3 = st.households[3],
    head = h3.holder,
    stranger = 3;
  check(
    st.pawns[stranger].age >= 18 && P.serviceShut(st, st.pawns[stranger]) === null,
    'kin: setup: pawn 3 grown and Service open to it',
  );
  for (let n = 0; n < 6; n++) remember(st, head, stranger, 'worked');
  st.pawns[head].father = st.pawns[8].father; // the head and pawn 8's father are brothers' kin: the head is pawn 8's kin
  const kin = (id) => VB['sim/records'].kinship(st, head, id, new Map()) > 0;
  check(kin(8) && !kin(stranger), 'kin: setup: pawn 8 kin of the head, pawn 3 not');
  check(
    Offers.answerOpinion(st, head, stranger) > Offers.answerOpinion(st, head, 8),
    'kin: setup: the head thinks better of pawn 3',
  );
  check(P.headPlace(st, h3, st.t, { pool: [stranger, 8] }) === 'made', 'kin: the head offers');
  check(
    st.pawns[8].household === h3.id && st.pawns[stranger].household !== h3.id,
    'kin: his kin comes, not the stranger',
  );
  // without the kinship, the one he thinks better of
  const st2 = fresh(),
    g3 = st2.households[3];
  for (let n = 0; n < 6; n++) remember(st2, g3.holder, stranger, 'worked');
  check(
    P.headPlace(st2, g3, st2.t, { pool: [stranger, 8] }) === 'made' && st2.pawns[stranger].household === g3.id,
    'kin: of two strangers, the one he thinks better of',
  );
}
// 5. A lone holder is served: household 0's head left alone is short whatever his fields, and one comes to him
{
  const st = fresh(),
    h0 = st.households[0],
    h4 = st.households[4];
  for (const id of h0.members.filter((m) => m !== h0.holder)) moveTo(st, id, h4.id);
  check(h0.members.length === 1 && P.shortOf(st, h0), 'lone: setup: the head lives alone and is short');
  check(
    P.headPlace(st, h0, st.t, { pool: [7] }) === 'made' && st.pawns[7].household === h0.id && st.pawns[7].servant,
    'lone: pawn 7 serves the lone holder',
  );
  check(!P.shortOf(st, h0) || P.serviceShut(st, st.pawns[7]) !== null, 'lone: and stays while he would be left alone');
}
// 6. The played pawn (design.md, The round as offers): an adult asks a played head; the offer waits for his answer, his pawn's judgement
// shown as advice; his yes is the move
{
  const st = fresh(),
    h3 = st.households[3],
    head = h3.holder,
    q = st.pawns[8];
  Sim.inhabit(st, head);
  Sim.setAuto(st, head, false);
  for (let n = 0; n < 6; n++) remember(st, 8, head, 'worked'); // pawn 8 thinks best of household 3's head
  check(P.askPlace(st, 8, st.t) === 'made', 'played: pawn 8 asks');
  const o = placeOf(st, h3);
  check(!!o && q.household !== h3.id, 'played: the ask waits for the played head');
  if (o) {
    check(
      o.answers.some((a) => a.by === head && a.yes === null) && o.answers.every((a) => a.by === head || a.yes === true),
      'played: only the head has still to answer',
    );
    check(Offers.advice(st, o, head) === true, 'played: his pawn would say yes, shown as advice');
    check(
      issue(st, { actor: head, verb: 'answer', target: o.id, args: { yes: true }, source: 'player' }) === true,
      'played: he answers',
    );
    check(q.household === h3.id && q.servant, 'played: and pawn 8 comes into service');
  }
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
if (failed) process.exit(1);
console.log('places ok');
