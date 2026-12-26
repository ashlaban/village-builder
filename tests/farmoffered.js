// @suite fast
// The tenancy of an empty farm offered by its owner to a landless adult (sim/farmoffered; Kim, 25 Dec 2026): one who would leave home for
// land takes it, mends the house and moves in; one who thinks ill of the owner refuses; the farm's rent is that of its fields, and a field
// the tenants clear adds its own once it has borne a crop. On a tiny state: one village of four farms, one taken for debts and emptied.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const Own = VB['sim/ownership'],
  Tenancy = VB['sim/tenancy'],
  FC = VB['sim/farmclaims'],
  { issue } = VB['sim/commands'],
  { avradOf } = VB['sim/soil'],
  { killPawn } = VB['sim/lifecycle'],
  { opinionOf, remember } = VB['sim/relations'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
function setup(bare = false) {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 4 }], { seed: 4 });
  st.makeFields = false;
  Sim.advance(st, 1);
  const [a, b] = st.households.filter((h) => !h.dissolved && h.holder !== null),
    f = st.farmsteads[a.farmstead];
  Own.transfer(st, f.house, 'own', { type: 'household', id: b.id }, 'foreclosed', 'test');
  Own.grant(st, f.house, 'use', { type: 'household', id: a.id }, 33, 'test');
  const fields = [...f.fields];
  if (bare) for (const fd of fields) VB['sim/fields'].letGo(st, f, fd, VB['sim/rules'].cal(st.t));
  for (const m of [...a.members]) killPawn(st, m);
  Sim.advance(st, 0.1);
  Tenancy.endTenancies(st);
  assert.strictEqual(FC.lettorOf(st, f), b, 'setup: an empty farm of b');
  // the landless adults would leave home for land rather than wait for it there
  for (const id of st.living)
    if (FC.barred(st, id) === null)
      st.pawns[id].wish = {
        rank: ['match', 'farm', 'plot', 'party', 'service', 'stay', 'heir'],
        farm: null,
        partner: null,
      };
  return { st, b, f, fields };
}
const offer = (st, b, f, id) =>
  issue(st, {
    actor: b.holder,
    verb: 'offer',
    target: id,
    args: { basis: 'farmTenancy', gives: { farm: f.id } },
    source: 'player',
  });
const rentOf = (st, f) => st.titles.get(f.house).rent;
{
  const { st, b, f } = setup(),
    [E] = Sim.emptyFarms(st, b, f.id);
  assert.deepStrictEqual(
    [E.farm, E.fields, E.rent, E.by],
    [f.id, f.fields.length, avradOf(st, f.fields), null],
    'the farm',
  );
  const yes = E.tenants.find((x) => !x.refuses);
  assert(yes, `setup: one who would take it, ${JSON.stringify(E.tenants)}`);
  // one that thinks ill of the owner refuses, and the farm stays empty
  const sour = setup(),
    no = Sim.emptyFarms(sour.st, sour.b, sour.f.id)[0].tenants.find((x) => !x.refuses).id;
  for (const k of ['claim', 'border', 'tookField', 'tookField']) remember(sour.st, no, sour.b.holder, k);
  assert(opinionOf(sour.st, no, sour.b.holder) < Tenancy.TENANCY.enmity, 'setup: enmity');
  offer(sour.st, sour.b, sour.f, no);
  assert(!FC.claimOn(sour.st, sour.f), 'refused');
  assert(Sim.emptyFarms(sour.st, sour.b, sour.f.id)[0].tenants.find((x) => x.id === no).refuses, 'as the list says');
  // a holder of a farm is not asked, nor a farm offered that is not one's own
  assert.match(String(offer(st, b, f, b.holder)), /holds a farm/);
  assert.match(String(offer(st, b, st.farmsteads[b.farmstead], yes.id)), /only an empty farm/);
  // taken: the house mended, the tenants in, the rent that of its fields, the lease from now
  assert.strictEqual(offer(st, b, f, yes.id), true);
  assert.strictEqual(FC.claimOn(st, f).by, yes.id, 'its new tenant mends it');
  assert.strictEqual(Sim.emptyFarms(st, b)[0].by, yes.id, 'and the list says so');
  FC.moveIn(st, f);
  assert.strictEqual(st.households[f.household].holder, yes.id, 'moved in');
  const t = st.titles.get(f.house);
  assert.deepStrictEqual([t.owner.id, t.user.id, t.rent, t.since], [b.id, f.household, avradOf(st, f.fields), st.t]);
  assert.strictEqual(Sim.emptyFarms(st, b).length, 0, 'empty no more');
  assert.deepStrictEqual(checkState(st), [], 'invariants let');
}
{
  // no field left on it: no rent, until a field its tenants cleared has borne a crop
  const { st, b, f, fields } = setup(true);
  assert.strictEqual(f.fields.length, 0, 'setup: no field');
  const [E] = Sim.emptyFarms(st, b, f.id);
  assert.strictEqual(E.rent, 0);
  assert.strictEqual(offer(st, b, f, E.tenants.find((x) => !x.refuses).id), true);
  FC.moveIn(st, f);
  assert.strictEqual(rentOf(st, f), 0, 'no field, no rent');
  const fd = { ...fields[0], reaped: null };
  delete fd.bore;
  f.fields.push(fd);
  Own.setOwner(st, fd.tile, { type: 'household', id: f.household });
  assert.strictEqual(Own.ownerOf(st, fd.tile).id, b.id, "the cleared field is the owner's");
  const lay = () => VB['sim/heirland'].layRents(st);
  lay();
  assert.strictEqual(rentOf(st, f), 0, 'no crop yet');
  fd.reaped = 1;
  lay();
  lay();
  assert.strictEqual(rentOf(st, f), avradOf(st, [fd]), 'its avrad, counted once');
  assert(VB['sim/obligations'].due(st, { type: 'household', id: b.id }, 'creditor', 'rent').length > 0, 'and owed');
}
{
  // one who wishes for one farm alone refuses any other, and takes that one
  for (const named of [false, true]) {
    const { st, b, f } = setup(),
      yes = Sim.emptyFarms(st, b, f.id)[0].tenants.find((x) => !x.refuses && x.spouse === null).id;
    assert.strictEqual(Sim.wish(st, yes, 'claim', named ? f.id : b.farmstead), true);
    const row = Sim.emptyFarms(st, b, f.id)[0].tenants.find((x) => x.id === yes);
    assert.strictEqual(row.refuses, !named, 'the list marks it');
    offer(st, b, f, yes);
    assert.strictEqual(
      !!FC.claimOn(st, f),
      named,
      named ? 'the farm it wishes for' : 'refused: not the farm it wishes for',
    );
  }
}
{
  // while a played pawn thinks of it, the farm is offered to nobody else
  const { st, b, f } = setup(),
    yes = Sim.emptyFarms(st, b, f.id)[0].tenants.filter((x) => !x.refuses);
  assert(yes.length > 1, 'setup: two who would take it');
  assert.strictEqual(Sim.inhabit(st, yes[0].id), true);
  offer(st, b, f, yes[0].id);
  assert.strictEqual(Sim.offersTo(st, yes[0].id).length, 1, 'the player is asked');
  Sim.advance(st, 3 * VB['sim/rules'].DAY); // past its owner's next planning day
  assert(!FC.claimOn(st, f), 'nobody else has taken it');
  const o = Sim.offersTo(st, yes[0].id).find((x) => x.basis === 'farmTenancy');
  assert.strictEqual(Sim.answer(st, yes[0].id, o.id, true), true);
  assert.strictEqual(FC.claimOn(st, f).by, yes[0].id, 'its yes still takes it');
}
console.log('farmoffered: ok');
