// @suite fast
// Decisions (VB-1784; docs/plans/decisions.md, Kim 5 Dec 2026): the registry sim/decisions, each kind declared at load by the module whose
// state it changes, read through Sim.decisions in three bands (ready, close, later), and taken through the one verb `choose`, whose check
// is the kind's position and every prerequisite met, for any pawn alike; a Decision taken is the actor's life event on the record.
// No kind is declared in the game yet: a test kind here, declared before the first seed seals the registry. On a small constructed state.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { state } = require('./lib/probe.js');
const C = VB['sim/decisions'],
  { issue } = VB['sim/commands'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('CHOICES FAIL:', m);
  }
};
const holderOf = (st, id) => {
  const hh = st.pawns[id].household === null ? null : st.households[st.pawns[id].household];
  return hh && hh.holder === id ? hh : null;
};
// a test kind: a head holds a feast for at least n of its household; its prerequisites, the hands at home (social) and the head's years
// (position)
let taken = 0,
  weighed = 0;
// a weighed kind (VB-1793): a head not played takes the option it weighs best at its season review, when it reaches DECIDE.take
let weights = { a: 0.3, b: 0.6 };
C.declareDecision('testweigh', {
  label: 'Weigh it',
  icon: 'feast',
  who: (st, id) => !!holderOf(st, id),
  options: () => [{ o: 'a' }, { o: 'b' }],
  prereqs: () => [{ k: 'grown', sort: 'position', have: 1, need: 1, unit: '', met: true }],
  weigh: (st, id, a) => weights[a.o],
  take: (st, id, a) => {
    weighed++;
    return `took ${a.o}`;
  },
});
C.declareDecision('testfeast', {
  label: 'Hold the feast',
  icon: 'feast',
  who: (st, id) => !!holderOf(st, id),
  options: () => [{ n: 2 }, { n: 400 }],
  prereqs: (st, id, a) => {
    const have = holderOf(st, id).members.length;
    return [
      { k: 'household', sort: 'social', have, need: a.n, unit: 'person', met: have >= a.n },
      { k: 'grown', sort: 'position', have: 1, need: 1, unit: '', met: true },
    ];
  },
  take: (st, id, a) => {
    taken++;
    return `held a feast for ${a.n}`;
  },
});
const threw = (f) => {
  try {
    f();
  } catch {
    return true;
  }
  return false;
};
check(
  threw(() => C.declareDecision('testfeast', C.KINDS.testfeast)),
  'a kind is declared once',
);
check(
  threw(() => C.declareDecision('nolabel', { ...C.KINDS.testfeast, label: '' })),
  'a kind needs a label',
);
check(
  threw(() => C.declareDecision('notake', { ...C.KINDS.testfeast, take: undefined })),
  'a kind needs take',
);

const st = state(),
  hh = st.households.find((h) => h.holder !== null && h.members.length > 1),
  head = hh.holder,
  other = hh.members.find((id) => id !== head);
check(
  threw(() => C.declareDecision('late', C.KINDS.testfeast)),
  'no kind is declared once a state is seeded',
);

// the read: the head's options in their bands, nothing written; another member has none of the kind
const before = JSON.stringify(st.record.length) + JSON.stringify(hh);
const feasts = (id) => Sim.decisions(st, id).filter((x) => x.key === 'testfeast'),
  list = feasts(head);
check(JSON.stringify(st.record.length) + JSON.stringify(hh) === before, 'reading the Decisions writes nothing');
check(
  list.length === 2 && list[0].key === 'testfeast' && list[0].label === 'Hold the feast' && list[0].icon === 'feast',
  `the head's Decisions: ${JSON.stringify(list.map((x) => [x.key, x.args, x.band]))}`,
);
check(
  list[0].band === 'ready' && list[1].band === 'close',
  `two of two met is ready, one of two close: ${list.map((x) => x.band)}`,
);
check(C.bandOf([{ met: false }, { met: false }, { met: true }]) === 'later', 'one of three met is later');
check(feasts(other).length === 0, 'a member who is not the head has no such Decision');
check(Sim.decisions(st, -1).length === 0, 'no pawn, no Decisions');

// the verb: refused while a prerequisite is unmet, or to one not in the position, or for no kind; taken by any pawn alike
const choose = (actor, key, args, source = 'player') =>
  issue(st, { actor, verb: 'choose', args: { key, args }, source });
check(
  /not yet: household/.test(choose(head, 'testfeast', { n: 400 })),
  'refused with a prerequisite unmet, which is named',
);
check(/not this pawn's/.test(choose(other, 'testfeast', { n: 2 })), 'refused to a pawn not in the position');
check(/no decision/.test(choose(head, 'nosuch', {})), 'refused for a kind not declared');
check(taken === 0, 'nothing taken by a refusal');
const n0 = st.record.length;
check(choose(head, 'testfeast', { n: 2 }, 'pawn') === true, 'a head not played takes it by the same verb');
const ev = st.record[n0];
check(
  taken === 1 &&
    ev &&
    ev.kind === 'decided' &&
    ev.pawn === head &&
    ev.reason === 'testfeast' &&
    /feast for 2/.test(ev.text),
  `the record keeps the Decision taken: ${JSON.stringify(ev)}`,
);
check(st.pawns[head].events.includes(n0), "on the head's own life");
// the game's own kind `ask`, "Ask for the hand" (docs/plans/move-chain.md; Kim, 5 Dec 2026): a spokesman, for one it speaks for, the best
// few partners its asking would weigh; taken, the match offer is made, answered within the asked side's days and not at the round
{
  const asks = st.pawns
    .filter((p) => p.alive)
    .flatMap((p) =>
      Sim.decisions(st, p.id)
        .filter((x) => x.key === 'ask')
        .map((x) => ({ ...x, by: p.id })),
    );
  check(asks.length > 0, 'someone may ask for a hand');
  const a = asks.find((x) => x.band === 'ready');
  check(
    a && /^Ask for the hand of /.test(a.title) && Number.isInteger(a.args.for) && Number.isInteger(a.args.partner),
    `an ask names the partner: ${JSON.stringify(a)}`,
  );
  check(
    asks.filter((x) => x.by === a.by && x.args.for === a.args.for).length <= 3,
    'at most three partners shown for one',
  );
  const n1 = st.record.length;
  check(choose(a.by, 'ask', a.args) === true, 'the ask is taken');
  const o = st.offers.find((x) => x.basis === 'match' && x.id === st.pawns[a.args.for].ask);
  check(
    o && !o.round && o.due === st.t + VB['sim/rules'].MARRIAGE.offerDays * VB['sim/rules'].DAY,
    `its offer is open, answered within the asked side's days: ${JSON.stringify(o)}`,
  );
  check(
    st.record.slice(n1).some((e) => e.kind === 'decided' && e.reason === 'ask' && e.pawn === a.by),
    'the record keeps the ask',
  );
  check(
    !Sim.decisions(st, a.by).some((x) => x.key === 'ask' && x.args.for === a.args.for),
    'one with an open match is asked for no other',
  );
}
{
  // the season review of a head not played: the best option past DECIDE.take, none below it, never a played head's
  const head = st.households.find((h) => !h.dissolved && h.holder !== null).holder;
  const before = st.record.length;
  check(C.reviewDecisions(st, head) >= 1 && weighed === 1, 'the head takes a weighed Decision past the threshold');
  check(
    st.record.slice(before).some((e) => e.kind === 'decided' && e.pawn === head && /took b/.test(e.text)),
    'the option weighed best',
  );
  weights = { a: 0.2, b: 0.4 };
  C.reviewDecisions(st, head);
  check(weighed === 1, 'below the threshold it waits');
  weights = { a: 0.9, b: 0.1 };
  st.pawns[head].control = { kind: 'test' };
  C.reviewDecisions(st, head);
  check(weighed === 1, "a played head's Decisions are its player's");
  delete st.pawns[head].control;
}
const bad = checkState(st);
check(!bad || !bad.length, `invariants: ${JSON.stringify(bad)}`);

if (failed) {
  console.error(`choices: ${failed} failed`);
  process.exit(1);
}
console.log('choices: a test kind read in bands, refused unmet, taken by the verb and kept on the record');
