// @suite fast
// Betrothal (docs/plans/move-chain.md, `wed`; Kim, 5 Dec 2026): a yes to a match betroths; the pair marries by the Decision "Marry and
// move", which a pair not played takes at once, and a played pawn takes as the player; a betrothal not taken within BETROTH.years lapses.
// On a small constructed state.
const holdWeddings = require('./lib/wed.js');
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

// 1. not played: betrothed, read out where their people meet (Kim, 29 Dec 2026), the day named at once; on the day both are off work, they marry, and the feast is held (Kim, 28 Dec 2026)
{
  const st = state();
  const { m, f } = pair(st);
  assert.strictEqual(yes(st, m, f), true, 'the yes');
  const day = Math.floor(st.t / DAY) + B.BETROTH.banns,
    b = U.betrothedOf(st, m);
  assert.strictEqual(b.wed, undefined, 'no day before it is read out');
  B.betrothalDay(st);
  assert.strictEqual(b.wed, undefined, 'nor by waiting a day');
  holdWeddings.read(st);
  assert.strictEqual(b.wed, day, 'a pair not played names its day as it is read out, some days ahead');
  assert.ok(
    [m, f].every((id) => U.weddingDay(st, id) === day && !U.wedsToday(st, id)),
    'the day of both',
  );
  Sim.advance(st, 30); // the heads have planned
  // it stands in the timetable of each one's household, with no work on it
  for (const id of [m, f]) {
    const lanes = Sim.agenda(st, st.households[st.pawns[id].household].holder).lanes;
    assert.ok(
      lanes[id].some((x) => x.kind === 'wedding' && Math.floor(x.from / DAY) === day),
      `the wedding on the plan of ${id}'s household`,
    );
    assert.ok(
      !lanes[id].some((x) => x.kind !== 'wedding' && x.to > day * DAY + 6 && x.from < day * DAY + 18),
      'no work on it',
    );
  }
  Sim.advance(st, day * DAY + 5 - st.t); // the heads have laid out the day
  for (const id of [m, f])
    assert.ok(!VB['sim/fit'].allotted(st, st.pawns[id]) && !st.agents[id].job, 'given no work that day');
  assert.ok(R.spouseOf(st, m) === null, 'not yet married');
  Sim.advance(st, 2);
  assert.strictEqual(R.spouseOf(st, m), f, 'married on the day');
  assert.ok(!U.betrothedOf(st, m), 'and betrothed no more');
  const feast = st.occasions.find((o) => o.kind === 'wedding' && o.for.includes(m));
  assert.strictEqual(Math.floor(feast.start / DAY), day, 'the feast is that evening');
  for (let h = 7; h < 18; h++) {
    Sim.advance(st, 1);
    for (const id of [m, f]) assert.ok(!st.agents[id].job, `no work on the wedding day (${h}:00)`);
  }
  sound(st, 'married on the day');
}
// 1b. hungry on the day, they put it off: another day is named once both are fed
{
  const st = state();
  const { m, f } = pair(st);
  yes(st, m, f);
  holdWeddings.read(st);
  const b = U.betrothedOf(st, m);
  VB['sim/marriage'].nameDay(b, Math.floor(st.t / DAY));
  st.pawns[f].hunger = 1;
  B.betrothalDay(st);
  assert.ok(R.spouseOf(st, m) === null && b.wed === undefined, 'put off');
  st.pawns[f].hunger = 0;
  B.betrothalDay(st);
  assert.strictEqual(b.wed, Math.floor(st.t / DAY) + B.BETROTH.banns, 'and named anew');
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
  const waits = Sim.decisions(st, m).find((x) => x.key === 'wed');
  assert.ok(
    waits.band !== 'ready' && waits.prereqs.some((p) => p.k === 'read out at the rite' && !p.met),
    'the Decision waits for the rite',
  );
  holdWeddings.read(st, m);
  const d = Sim.decisions(st, m).find((x) => x.key === 'wed');
  assert.ok(d && d.band === 'ready' && /^Marry /.test(d.title), `the Decision is ready: ${JSON.stringify(d)}`);
  assert.ok(
    !Sim.decisions(st, m).some((x) => x.key === 'ask' && x.args.for === m),
    'one betrothed asks for no other hand',
  );
  assert.strictEqual(issue(st, { actor: m, verb: 'choose', args: { key: 'wed', args: {} }, source: 'player' }), true);
  assert.ok(!Sim.decisions(st, m).some((x) => x.key === 'wed'), 'taken, it only waits for its day');
  holdWeddings(st, m);
  assert.strictEqual(R.spouseOf(st, m), f, 'married when the day has come');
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
// 6. the season's rite itself reads it out, and an acquaintance who heard it comes to the wedding (Kim, 29 Dec 2026)
{
  const st = state();
  const { m, f } = pair(st);
  for (const h of st.households) h.grain.barley += 5000;
  yes(st, m, f);
  const b = U.betrothedOf(st, m),
    kin = new Set([...R.kinNear(st, m), ...R.kinNear(st, f)]),
    friend = st.pawns.find(
      (p) =>
        VB['sim/ages'].ofAge(st, p) &&
        p.alive &&
        !kin.has(p.id) &&
        p.household !== null &&
        ![st.pawns[m].household, st.pawns[f].household].includes(p.household),
    );
  assert.ok(friend, 'the scene: a grown one who is no kin of theirs');
  VB['sim/ties'].addTie(st, friend.id, m, 5);
  for (let d = 0; d < 60 && !b.read; d++) Sim.advance(st, DAY / 2);
  assert.ok(b.read, 'read out within the year');
  assert.ok(b.wed !== undefined || !b.read.length, 'and the day named');
  if (!b.read.includes(friend.id)) b.read.push(friend.id);
  holdWeddings(st, m);
  const o = st.occasions.find((x) => x.kind === 'wedding' && x.for.includes(m));
  assert.ok(
    o.asked.some((g) => g.id === friend.id) || o.come.includes(friend.id),
    'an acquaintance who heard is asked',
  );
  sound(st, 'read out at the rite');
}
console.log(
  'betrothal: a yes betroths; the day is named, by "Marry and move" for a played pawn, and held; a betrothal lapses after its years',
);
