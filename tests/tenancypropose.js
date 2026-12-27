// @suite fast
// Proposing a tenancy (VB-2205; design 06: Proposing a tenancy, Spare land is let; Kim, 14 Dec 2026): an owner proposes a field let at its
// avrad to a household it picks, which may refuse; a yes passes the field to the tenant's farm, owned by the owner and worked by the
// tenant, a lease like a foreclosed field's. A field the head would let go is proposed to the household with the most hands to spare
// instead. On a small constructed village.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { issue } = VB['sim/commands'],
  T = VB['sim/tenancy'],
  { DAY } = VB['sim/rules'];
function world() {
  const st = tinyState(
    tinyWorld(Array(16).fill('.'.repeat(40)), { seed: 7 }),
    [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }],
    {
      seed: 7,
    },
  );
  const O = st.households[0],
    f = st.farmsteads[O.farmstead],
    fd = f.fields.find((x) => VB['sim/fieldplans'].letGoWhy(st, f, x) === null);
  assert.ok(fd, 'an idle field of the owner');
  // the neighbours hold fewer fields than their heads want
  for (const h of st.households.slice(1)) st.farmsteads[h.farmstead].fields.length = 1;
  return { st, O, f, fd };
}
const offer = (st, O, to, tile) =>
  issue(st, {
    actor: O.holder,
    verb: 'offer',
    target: to.holder,
    args: { basis: 'tenancy', gives: { field: tile } },
    source: 'player',
  });
{
  // proposed to the household with hands to spare: it says yes, and the field is let
  const { st, O, f, fd } = world();
  const to = T.tenantFor(st, O);
  assert.ok(to && to.id !== O.id, 'a household with hands to spare');
  const g = st.farmsteads[to.farmstead],
    n = g.fields.length;
  const r = offer(st, O, to, fd.tile);
  assert.strictEqual(r, true, 'proposed: ' + JSON.stringify(r));
  Sim.advance(st, 2 * DAY);
  const t = st.titles.get(fd.tile);
  assert.ok(t && t.basis === 'let' && t.owner.id === O.id && t.user.id === to.id, `let: ${JSON.stringify(t)}`);
  assert.ok(t.rent > 0, 'at its avrad');
  assert.ok(g.fields.length === n + 1 && !f.fields.includes(fd), "the field passes to the tenant's farm");
  assert.ok(T.isTenancy(st, t), 'a tenancy like a foreclosed one: its lease, notice and rent');
  assert.deepStrictEqual(checkState(st), [], 'invariants after the letting');
}
{
  // a household whose head wants no other field is not asked, whatever hands it has: with none in want the field is let go
  const { st, O, fd } = world(),
    { fieldsWanted } = VB['sim/fieldplans'];
  for (const h of st.households.slice(1)) {
    const g = st.farmsteads[h.farmstead];
    while (g.fields.length < fieldsWanted(st, h)) g.fields.push({ ...g.fields[0], id: 90 + g.fields.length });
  }
  assert.strictEqual(T.tenantFor(st, O), null, 'nobody wants another field');
  let proposed = false;
  VB['sim/events'].emit(st, 'fieldSpare', { household: O.id, field: fd, proposed: () => (proposed = true) });
  assert.ok(!proposed, 'so it is not kept for one');
}
{
  // no tenant is forced: in enmity with the owner it refuses, and the field stays the owner's
  const { st, O, f, fd } = world();
  const to = st.households[1];
  const R = VB['sim/relations'];
  for (let i = 0; i < 20 && R.opinionOf(st, to.holder, O.holder) >= T.TENANCY.enmity; i++)
    R.remember(st, to.holder, O.holder, 'tookField');
  const before = R.opinionOf(st, to.holder, O.holder);
  assert.ok(before < T.TENANCY.enmity, `in enmity (${before})`);
  {
    offer(st, O, to, fd.tile);
    Sim.advance(st, 2 * DAY);
    assert.ok(f.fields.includes(fd) && !(st.titles && st.titles.get(fd.tile)), 'refused: the field stays');
  }
}
{
  // a field the head would let go is proposed instead
  const { st, O, fd } = world();
  let proposed = false;
  VB['sim/events'].emit(st, 'fieldSpare', { household: O.id, field: fd, proposed: () => (proposed = true) });
  assert.ok(proposed, 'proposed as a tenancy, not let go');
  Sim.advance(st, 2 * DAY);
  const t = st.titles && st.titles.get(fd.tile);
  assert.ok(t && t.basis === 'let' && t.owner.id === O.id, 'and let');
}
{
  // proposed to a played household, it is kept for it while it thinks, a second planning day too; after a no the next household has it
  const { st, O, fd } = world(),
    to = T.tenantFor(st, O);
  assert.strictEqual(Sim.inhabit(st, to.holder), true);
  const spare = () => {
    let kept = false;
    VB['sim/events'].emit(st, 'fieldSpare', { household: O.id, field: fd, proposed: () => (kept = true) });
    return kept;
  };
  assert.ok(spare() && Sim.offersTo(st, to.holder).length === 1, 'the player is asked');
  assert.ok(spare() && Sim.offersTo(st, to.holder).length === 1, 'still kept, and asked once');
  assert.strictEqual(Sim.answer(st, to.holder, st.offers[0].id, false), true);
  const next = T.tenantFor(st, O);
  assert.ok(next === null || next.id !== to.id, 'not proposed to the one who said no');
  assert.strictEqual(spare(), next !== null, 'but to the next, if any');
  assert.deepStrictEqual(checkState(st), [], 'invariants after a no');
}
{
  // a field of a farm owned by another is not its tenant's to let, nor to let go: the farm's title holds it
  const { st, O, f, fd } = world(),
    Own = VB['sim/ownership'],
    [to, X] = st.households.filter((h) => h !== O);
  Own.transfer(st, f.house, 'own', { type: 'household', id: X.id }, 'foreclosed', 'test');
  Own.grant(st, f.house, 'use', { type: 'household', id: O.id }, 33, 'test');
  assert.match(String(offer(st, O, to, fd.tile)), /not its own/);
  const go = { actor: O.holder, verb: 'letField', target: O.id, args: { field: fd.id }, source: 'player' };
  assert.match(String(issue(st, go)), /not its own/);
  assert.ok(f.fields.includes(fd) && Own.ownerOf(st, fd.tile).id === X.id, "the field stays its owner's");
}
{
  // a tenancy refused at a handover ends with the owner short of hands: the next tenant is asked, and one in enmity with the owner never
  // (Kim, 26 Dec 2026: no tenant is ever forced)
  for (const enemy of [false, true]) {
    const { st, O, f, fd } = world(),
      R = VB['sim/relations'],
      first = T.tenantFor(st, O),
      next = st.households.find((h) => h !== O && h !== first);
    assert.strictEqual(offer(st, O, first, fd.tile), true);
    Sim.advance(st, DAY);
    assert.strictEqual(st.titles.get(fd.tile)?.user.id, first.id, 'let to the first');
    // the owner's hands few: it is left alone, with no team and no grain to hire for
    const { FIELDS } = VB['sim/rules'],
      oxen = FIELDS.oxenHands;
    FIELDS.oxenHands = 0;
    for (const id of [...O.members]) if (id !== O.holder) VB['sim/lifecycle'].killPawn(st, id, 'illness');
    VB['sim/heirs'].refreshRoles(st);
    O.grain = { barley: 0 }; // lint-allow: owner a test's empty store
    VB['sim/stores'].put(st, next, 'grain/barley', 200, 'start'); // and grain to hire for, so it has hands to spare
    if (enemy)
      for (let i = 0; i < 20 && R.opinionOf(st, next.holder, O.holder) >= T.TENANCY.enmity; i++)
        R.remember(st, next.holder, O.holder, 'tookField');
    st.tenancyEnds = new Map([[fd.tile, 'refused']]); // lint-allow: owner a test ends the tenancy
    T.endTenancies(st);
    FIELDS.oxenHands = oxen;
    Sim.advance(st, 1);
    const t = st.titles.get(fd.tile);
    if (enemy) assert.ok(!t && f.fields.includes(fd), `the owner keeps it: ${JSON.stringify(t)}`);
    else assert.ok(t && t.user.id === next.id && t.basis === 'let', `let to the next: ${JSON.stringify(t)}`);
    assert.deepStrictEqual(checkState(st), [], 'invariants after the end');
  }
}
console.log('tenancypropose: ok');
