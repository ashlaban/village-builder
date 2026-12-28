// @suite fast
// One of a played head's house who takes over another farm asks its head first (Kim, 28 Dec 2026; sim/moving, sim/leave headAsked): a
// married son who claims an empty farm asks as he sets about mending it, and goes, unsaid, once it is mended and the days are out; kept, his
// claim ends and neither of the two claims another while the no holds; to the old family's own farm kin go unasked; and a farm handed on to
// nobody's heir is not his at once. On the scene of tests/keephome.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const aged = require('./lib/aged.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { DAY, TICKS, YEAR } = VB['sim/rules'],
  { movingDay, LEAVE } = VB['sim/moving'],
  FC = VB['sim/farmclaims'],
  { issue } = VB['sim/commands'],
  Graph = VB['sim/graph'];
const map = Array.from({ length: 10 }, () => '.'.repeat(14));
const later = (st, h) => {
  st.tick = Math.round((st.t + h) * TICKS);
  st.t = st.tick / TICKS;
};
const HEAD = 6,
  SON = 8,
  WIFE = 4;
// Household 1 (holder 6) with a grown son 8 wed to 4, of household 0; farm 2 empty
function world(play, empty = true) {
  const st = tinyState(
    tinyWorld(map),
    [
      { at: [3, 5], farms: 3, sizes: [6, 5, 4] },
      { at: [11, 2], farms: 1, sizes: [4] },
    ],
    { seed: 982 },
  );
  for (const h of st.households) h.grain.barley += 5000;
  const home = st.households[1];
  assert.ok(home.holder === HEAD && home.members.includes(SON), 'setup: the son at home');
  aged(st, st.pawns[SON], 24);
  aged(st, st.pawns[WIFE], 22);
  const R = VB['sim/records'];
  R.leaveHousehold(st, WIFE);
  R.joinHousehold(st, home, WIFE, false);
  st.unions.push({ id: st.unions.length, a: SON, b: WIFE, start: st.t, end: null, kind: 'marriage' });
  Graph.wed(st, SON, WIFE);
  const f = st.farmsteads[2];
  if (empty) {
    VB['sim/heirs'].extinct(st, st.households[2]);
    assert.strictEqual(f.household, null, 'setup: the farm empty');
    f.condition = 0.7;
  }
  VB['sim/heirs'].refreshRoles(st);
  VB['sim/wishes'].seedAsking(st);
  if (play) Sim.inhabit(st, HEAD);
  return { st, home, f };
}
// the clock is set on by hand (later), so what falls due by the hour is late
const sound = (st) => checkState(st).filter((x) => !/^(leg|agent)?Due/i.test(x));
const claim = (st, f, id = SON) =>
  assert.strictEqual(issue(st, { actor: id, verb: 'claim', target: f.id, source: 'round' }), true, 'he claims it');
const mend = (st, f) => FC.restored(st, { farm: f, claim: FC.claimOn(st, f) }); // the mending done, which tells sim/moving
const keeps = (st) => Sim.decisions(st, HEAD).filter((d) => d.key === 'keepHome');
const at = (st, id = SON) => st.pawns[id].household;
{
  const { st, f } = world(false);
  claim(st, f);
  mend(st, f);
  assert.ok(at(st) !== 1 && at(st, WIFE) === at(st), 'of an unplayed house the couple goes at once');
}
{
  const { st, f } = world(true);
  claim(st, f);
  movingDay(st);
  const [d] = keeps(st);
  assert.ok(d && d.args.to === SON && d.band === 'ready', 'he asks as he begins the mending');
  assert.ok(d.title.includes(`take over ${f.name} with ${st.pawns[WIFE].given}`), `who goes, and where: ${d.title}`);
  assert.strictEqual(d.lapses, null, 'nobody goes before it is mended');
  later(st, DAY);
  mend(st, f);
  assert.strictEqual(at(st), 1, 'mended before the days are out: he waits');
  assert.ok(keeps(st)[0].lapses > st.t, 'until when');
  later(st, LEAVE.days * DAY);
  movingDay(st);
  assert.ok(at(st) !== 1 && at(st, WIFE) === at(st) && f.household === at(st), 'unsaid, they go');
  assert.deepStrictEqual(sound(st), [], 'invariants, gone');
}
{
  const { st, f } = world(true);
  claim(st, f);
  movingDay(st);
  const r = issue(st, {
    actor: HEAD,
    verb: 'choose',
    args: { key: 'keepHome', args: keeps(st)[0].args },
    source: 'player',
  });
  assert.strictEqual(r, true, String(r));
  assert.ok(FC.claimOn(st, f) === null && keeps(st).length === 0, 'kept, the claim is given up');
  st.demand = [SON, WIFE];
  assert.deepStrictEqual(FC.claimants(st, f, [SON, WIFE], 'anyone'), [], 'neither claims a farm while the no holds');
  later(st, YEAR + DAY);
  assert.strictEqual(FC.claimants(st, f, [SON, WIFE], 'anyone').length, 1, 'then one of them may again');
  assert.deepStrictEqual(sound(st), [], 'invariants, kept');
}
{
  // kin of the old family, by birthright: it is theirs, and nobody's no holds
  const { st, f } = world(true);
  VB['sim/claims'].clearClaims(st, f.house);
  FC.birthright(st, f, HEAD); // the farm was the head's own family's
  assert.strictEqual(FC.byRight(st, f, SON), true, 'setup: kin of the old family');
  claim(st, f);
  movingDay(st);
  assert.strictEqual(keeps(st).length, 0, 'an heir asks nobody');
  mend(st, f);
  assert.notStrictEqual(at(st), 1, 'and goes');
}
{
  // a farm whose holder marries away, with no heir: one of a played house does not have it the same day
  for (const play of [false, true]) {
    const { st, f } = world(play, false),
      own = st.households[2];
    for (const id of own.members.filter((m) => m !== own.holder)) {
      VB['sim/records'].leaveHousehold(st, id);
      Object.assign(st.pawns[id], { alive: false, died: st.t }); // no heir left
    }
    st.demand = [SON];
    VB['sim/heirs'].handOn(st, own, own.holder, 3, 'marriage');
    if (play) assert.ok(at(st) === 1 && f.household === null, 'he stays, and the farm is there to be claimed');
    else assert.strictEqual(f.household, at(st), 'of an unplayed house he takes it over');
  }
}
console.log("ok: a played head's word on who takes over a farm");
