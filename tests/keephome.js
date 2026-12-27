// @suite fast
// A played head may refuse a child leaving home (Kim, 27 Dec 2026; sim/moving, the Decision keepHome): the child, promised a place in
// service, asks and waits the head's days; kept, it stays, and its head's yes is missing, until the refusal has run out; unsaid, it goes;
// the child of an unplayed head goes at once. On the scene of tests/courting.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const aged = require('./lib/aged.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { DAY, TICKS } = VB['sim/rules'],
  { movingDay, LEAVE } = VB['sim/moving'],
  { issue } = VB['sim/commands'];
const map = Array.from({ length: 10 }, () => '.'.repeat(14));
const later = (st, h) => {
  st.tick = Math.round((st.t + h) * TICKS);
  st.t = st.tick / TICKS;
};
const HEAD = 6,
  CHILD = 8;
// Household 1 (holder 6) with a grown son 8 and other grown hands
function world(play) {
  const st = tinyState(
    tinyWorld(map),
    [
      { at: [3, 5], farms: 2, sizes: [6, 5] },
      { at: [11, 2], farms: 1, sizes: [4] },
    ],
    { seed: 982 },
  );
  for (const h of st.households) h.grain.barley += 5000;
  const home = st.households[1];
  assert.ok(home.holder === HEAD && home.members.includes(CHILD), 'setup: the son at home');
  for (const id of home.members)
    if (id !== HEAD && st.pawns[id].father === HEAD) aged(st, st.pawns[id], id === CHILD ? 22 : 20);
  VB['sim/heirs'].refreshRoles(st);
  VB['sim/wishes'].seedAsking(st);
  if (play) Sim.inhabit(st, HEAD);
  VB['sim/service'].askPlace(st, CHILD, st.t, { anyHands: true });
  return st;
}
const keeps = (st) => Sim.decisions(st, HEAD).filter((d) => d.key === 'keepHome' && d.args.to === CHILD);
const at = (st) => st.pawns[CHILD].household;
{
  const st = world(false);
  assert.notStrictEqual(at(st), 1, 'the child of an unplayed head goes at once');
  assert.ok(!st.pawns[CHILD].leaving, 'and asks nothing');
}
{
  const st = world(true);
  assert.strictEqual(at(st), 1, 'the child of a played head waits for its word');
  const [d] = keeps(st);
  assert.ok(d && d.band === 'ready', 'the head may keep it');
  assert.ok(/service at/.test(d.title), `the row says where it goes: ${d.title}`);
  assert.strictEqual(d.lapses, st.t + LEAVE.days * DAY, 'and until when');
  later(st, (LEAVE.days - 1) * DAY);
  movingDay(st);
  assert.strictEqual(at(st), 1, 'it waits all its days');
  later(st, DAY);
  movingDay(st);
  assert.notStrictEqual(at(st), 1, 'unsaid, it goes');
  assert.deepStrictEqual(checkState(st), [], 'invariants, gone');
}
{
  const st = world(true);
  const r = issue(st, {
    actor: HEAD,
    verb: 'choose',
    args: { key: 'keepHome', args: keeps(st)[0].args },
    source: 'player',
  });
  assert.strictEqual(r, true, String(r));
  assert.strictEqual(keeps(st).length, 0, 'said once');
  const row = Sim.decisions(st, CHILD).find((x) => x.key === 'move');
  assert.ok(row && row.prereqs.some((x) => x.k === "the head's yes" && !x.met), "the head's yes is missing");
  later(st, (LEAVE.days + 1) * DAY);
  movingDay(st);
  assert.strictEqual(at(st), 1, 'kept at home');
  st.pawns[CHILD].leaving.since = st.t - LEAVE.again - 1;
  movingDay(st);
  assert.ok(at(st) === 1 && keeps(st).length === 1, 'the refusal run out, it asks again');
  assert.deepStrictEqual(checkState(st), [], 'invariants, kept');
}
console.log('ok: a played head keeps a child at home, or lets it go');
