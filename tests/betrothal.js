// @suite fast
// Betrothal (docs/plans/move-chain.md, `wed`; Kim, 5 Dec 2026): a yes to a match betroths; the pair marries by the Decision "Marry and
// move", which a pair not played takes at once, and a played pawn takes as the player; a betrothal not taken within BETROTH.years lapses.
// On a small constructed state.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { state } = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js');
const R = VB['sim/records'],
  U = VB['sim/unwed'],
  B = VB['sim/betrothal'],
  { issue } = VB['sim/commands'],
  { BASES } = VB['sim/offers'],
  { YEAR, DAY } = VB['sim/rules'];
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
// two unmarried adults of other households, a man and a woman, made of age, and the yes of a match between them
function pair(st, skip = []) {
  const free = (sex) =>
    st.pawns.find(
      (p) => p.alive && p.sex === sex && R.spouseOf(st, p.id) === null && p.household !== null && !skip.includes(p.id),
    );
  const m = free('m'),
    f = st.pawns.find(
      (p) =>
        p.alive &&
        p.sex === 'f' &&
        R.spouseOf(st, p.id) === null &&
        p.household !== null &&
        p.household !== m.household &&
        !skip.includes(p.id),
    );
  for (const p of [m, f]) {
    p.born = Math.min(p.born, st.t - 22 * YEAR - DAY);
    p.age = R.age(st, p);
    p.hunger = 0;
  }
  return { m: m.id, f: f.id };
}
const yes = (st, m, f) =>
  BASES.match.settle(st, {
    basis: 'match',
    gives: { man: m, home: st.pawns[m].household },
    wants: { woman: f },
    answers: [],
  });

// 1. not played: betrothed and married at once, as a yes married before
{
  const st = state();
  const { m, f } = pair(st);
  assert.strictEqual(yes(st, m, f), true, 'the yes');
  assert.strictEqual(R.spouseOf(st, m), f, 'a pair not played marries at once');
  assert.ok(!U.betrothedOf(st, m), 'and is betrothed no more');
  sound(st, 'married at once');
}
// 2. played: the pair waits, betrothed; "Marry and move" is ready to the played pawn, and marries them when taken
{
  const st = state();
  const { m, f } = pair(st);
  assert.strictEqual(Sim.inhabit(st, m), true);
  assert.strictEqual(Sim.controlOf(st, m).auto, true, 'on automatic, as at the start of a game');
  assert.strictEqual(yes(st, m, f), true, 'the yes');
  assert.ok(U.betrothedOf(st, m) && R.spouseOf(st, m) === null, 'betrothed, not yet married');
  B.betrothalDay(st);
  assert.ok(U.betrothedOf(st, m), 'the day does not marry a played pair');
  const d = Sim.decisions(st, m).find((x) => x.key === 'wed');
  assert.ok(d && d.band === 'ready' && /^Marry /.test(d.title), `the Decision is ready: ${JSON.stringify(d)}`);
  assert.ok(
    !Sim.decisions(st, m).some((x) => x.key === 'ask' && x.args.for === m),
    'one betrothed asks for no other hand',
  );
  assert.strictEqual(issue(st, { actor: m, verb: 'choose', args: { key: 'wed', args: {} }, source: 'player' }), true);
  assert.strictEqual(R.spouseOf(st, m), f, 'married when taken');
  assert.ok(!U.betrothedOf(st, m), 'the betrothal ends');
  sound(st, 'married by the Decision');
}
// 3. a betrothal not taken within BETROTH.years lapses, told to both
{
  const st = state();
  const { m, f } = pair(st);
  Sim.inhabit(st, m);
  Sim.setAuto(st, m, false);
  yes(st, m, f);
  st.t += B.BETROTH.years * YEAR + DAY;
  B.betrothalDay(st);
  assert.ok(!U.betrothedOf(st, m) && R.spouseOf(st, m) === null, 'lapsed, unmarried');
  assert.ok(
    [m, f].every((id) => st.pawns[id].events.some((i) => st.record[i].kind === 'betrothalLapsed')),
    'told to both',
  );
}
// 4. a betrothal whose home has died out ends, told to both: they are free to be betrothed anew
{
  const st = state();
  const { m, f } = pair(st);
  Sim.inhabit(st, m);
  yes(st, m, f);
  VB['sim/heirs'].extinct(st, st.households[st.pawns[m].household]);
  B.betrothalDay(st);
  assert.ok(R.spouseOf(st, m) === null && !U.betrothedOf(st, m) && !U.betrothedOf(st, f), 'ended, unmarried');
  assert.ok(
    [m, f].every((id) => st.pawns[id].events.some((i) => st.record[i].kind === 'betrothalLapsed')),
    'told to both',
  );
}
// 5. a partner who dies: "Marry and move" is ready no more, and is refused before the day's round has dropped the betrothal
{
  const st = state();
  const { m, f } = pair(st);
  Sim.inhabit(st, m);
  yes(st, m, f);
  VB['sim/lifecycle'].killPawn(st, f, 'illness');
  assert.ok(U.betrothedOf(st, m), 'the betrothal is still kept');
  assert.ok(!Sim.decisions(st, m).some((x) => x.key === 'wed' && x.band === 'ready'), 'not ready with the dead');
  assert.strictEqual(
    typeof issue(st, { actor: m, verb: 'choose', args: { key: 'wed', args: {} }, source: 'player' }),
    'string',
    'and refused',
  );
}
console.log(
  'betrothal: a yes betroths; not played they marry at once, played by "Marry and move"; a betrothal lapses after its years',
);
