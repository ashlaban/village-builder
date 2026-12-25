// @suite fast
// VB-314: the alderman. At a village's meeting, when the office is vacant, its holders choose one (elected, or by turns a farm a year);
// a village of one farm has its holder; the office is vacated on his death or when his year ends; he presides over a tie, gains
// standing, and the village store's gift is booked as goodwill between him and the receiving holder. A constructed state.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { generated } = require('./lib/worlds.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { holdMeetings } = VB['sim/meetings'],
  { setPresider } = VB['sim/questions'];
const map = Array.from({ length: 10 }, (_, i) => (i === 4 ? '...FF.........' : '..............'));
const st = tinyState(
  tinyWorld(map),
  [
    { at: [3, 5], farms: 3 },
    { at: [11, 2], farms: 1 },
  ],
  { seed: 7 },
);
const [a, b] = st.villages;
assert.ok(a.alderman === undefined || a.alderman === null, 'no alderman before a meeting');
holdMeetings(st);
const holderOf = (v, i) => st.households[st.farmsteads[v.farmsteads[i]].household].holder;
assert.ok(a.farmsteads.map((_, i) => holderOf(a, i)).includes(a.alderman), 'the village elects one of its holders');
assert.strictEqual(b.alderman, holderOf(b, 0), 'a village of one farm has its holder');
assert.strictEqual(st.record.filter((e) => e && e.kind === 'alderman').length, 2, 'each choice is an event');
const was = a.alderman;
holdMeetings(st);
assert.strictEqual(a.alderman, was, 'the office is held until it falls vacant');
// he dies: the next meeting vacates the office and chooses again
Sim.kill ? Sim.kill(st, was) : ((st.pawns[was].alive = false), (st.pawns[was].died = st.t));
holdMeetings(st);
assert.notStrictEqual(a.alderman, was, 'after a death the meeting chooses another');
assert.ok(
  st.record.some((e) => e && e.kind === 'alderman' && e.pawn === was && e.n !== undefined),
  'the vacated office is an event',
);
// the standing the office gives is not weighed in the vote: one a little above the sitting man without it wins (Kim, 25 Dec 2026)
{
  const S = VB['sim/society'],
    old = st.pawns[a.alderman];
  S.refreshStanding(st);
  assert.ok(
    Math.abs(S.officeStanding(st, old) - VB['sim/rules'].OFFICE.standing) < 1e-9,
    'the office gives its holder standing',
  );
  const other = a.farmsteads.map((_, i) => holderOf(a, i)).find((id) => id !== old.id && st.pawns[id].alive);
  assert.strictEqual(S.officeStanding(st, st.pawns[other]), 0, 'and nobody else');
  const voice = holderOf(b, 0), // of the other village, no closer to the one than to the other
    kept = st.pawns[other].standing;
  assert.strictEqual(
    VB['sim/relations'].opinionOf(st, voice, old.id),
    VB['sim/relations'].opinionOf(st, voice, other),
    'the scene: a voice that thinks the same of both',
  );
  const cands = [old.id, other],
    q = {
      kind: 'alderman',
      body: a.id,
      current: null,
      options: 2,
      cands,
      farms: [0, 1],
      by: 'term',
      voices: [voice],
      last: null,
    },
    vote = () => cands[VB['sim/questions'].ask(st, q)];
  st.pawns[other].standing = old.standing - 0.1;
  assert.strictEqual(vote(), other, 'below him by less than the office gives: the other is chosen');
  st.pawns[other].standing = old.standing - 0.5;
  assert.strictEqual(vote(), old.id, 'below him by more: he is chosen again');
  st.pawns[other].standing = kept;
}
// every culture starts by electing for a term
assert.ok(
  st.cenv.cultures.every((c) => VB['sim/customs'].practiceOf(c, 'alderman') === 'term'),
  'elected for a term by default',
);
// by turns, a farm a year in the order of founding
for (const c of st.cenv.cultures) c.practices.alderman = 'byTurns';
const seen = [];
for (let y = 0; y < 4; y++) {
  st.t += Sim.YEAR;
  holdMeetings(st);
  seen.push(a.aldermanFarm);
}
assert.ok(!seen.includes(a.farmsteads[0]), 'the farm whose holder is dead has no turn');
assert.ok(
  seen.every((f, i) => i === 0 || f !== seen[i - 1]) && seen[2] === seen[0],
  'the others take turns, a farm a year, and round again',
);
// VB-465: elected for a term of OFFICE.term years: held through the term, vacant at its end (and chosen again)
{
  const { OFFICE } = VB['sim/rules'];
  for (const c of st.cenv.cultures) c.practices.alderman = 'term';
  const since = a.aldermanSince;
  let held = 0;
  while (a.aldermanSince === since && held < 3 * OFFICE.term) {
    st.t += Sim.YEAR;
    holdMeetings(st);
    held++;
  }
  assert.strictEqual(
    held,
    OFFICE.term,
    `the office held ${OFFICE.term} years from its holder's choosing, then filled anew`,
  );
  assert.ok(
    st.record.some((e) => e && e.kind === 'alderman' && /served his term/.test(e.text || '')),
    'the term served is told',
  );
}
// VB-465: the heir follows: the old alderman dead, his farm's next holder takes the office
{
  for (const c of st.cenv.cultures) c.practices.alderman = 'heir';
  const old = a.alderman,
    f = st.farmsteads[a.aldermanFarm],
    hh = st.households[f.household],
    heir = hh.members.find((id) => id !== old && st.pawns[id].alive);
  assert.ok(heir !== undefined, 'the alderman has a household member to follow him');
  st.pawns[old].alive = false;
  st.pawns[old].died = st.t;
  hh.holder = heir; // the farm passed to the heir (sim/heirs, not stepped here)
  st.t += Sim.YEAR;
  holdMeetings(st);
  assert.strictEqual(a.alderman, heir, 'the heir follows his father in the office');
}
// a head who holds a farm of the village and lives in another is not chosen (Kim, 25 Dec 2026: he "left the village" every year)
{
  const g = tinyState(
      tinyWorld(map),
      [
        { at: [3, 5], farms: 3 },
        { at: [11, 2], farms: 1 },
      ],
      { seed: 7 },
    ),
    [near, far] = g.villages,
    home = (v) => g.farmsteads[v.farmsteads[0]].household,
    head = g.pawns[g.households[home(far)].holder];
  const own = head.household;
  head.household = home(near);
  holdMeetings(g);
  assert.ok(far.alderman === undefined || far.alderman === null, 'the absent head is not chosen');
  head.household = own;
  holdMeetings(g);
  assert.strictEqual(far.alderman, head.id, 'moved in, he is');
}
// a game begins with each village's alderman chosen, so that he may give leave from the first day (Kim, 8 Dec 2026), and no line
// of the log tells it (it was before the start)
{
  const island = generated(7, { cols: 60, rows: 40 });
  const g = Sim.seed(island, 7, 'founders');
  assert.ok(
    g.villages.every((v) => v.alderman !== undefined && v.alderman !== null && g.pawns[v.alderman].alive),
    'every village has an alderman at the start',
  );
  assert.ok(!g.record.some((e) => e && e.kind === 'alderman'), 'the choice at the start is no event');
}
console.log('alderman: ok');
