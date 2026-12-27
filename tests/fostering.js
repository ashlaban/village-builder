// @suite fast
// Send a child away (Kim, 25 Dec 2026; sim/fostering): a head sends a child of its own of 7 to 13 to another house, to be raised or to
// learn a craft; the other head answers; a teacher is paid by the year; the child keeps its place in the line and comes home at 14, a
// pupil at 18, or sooner. A head not played sends by its own judgement. On a tiny village.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { YEAR, DAY } = VB['sim/rules'],
  { heirRanking } = VB['sim/heirranking'],
  { oweTeachers, fosterDay, placesFor, houseNo, FOSTER } = VB['sim/fostering'],
  { fosterOf } = VB['sim/fosterlings'],
  { reviewDecisions } = VB['sim/decisions'],
  { issue } = VB['sim/commands'],
  Skills = VB['sim/skills'],
  Traits = VB['sim/traits'],
  Customs = VB['sim/customs'],
  Obligations = VB['sim/obligations'],
  { opinionOf } = VB['sim/relations'],
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 14 }, (_, i) =>
  i < 2 ? 'F'.repeat(22) : i === 13 ? '~'.repeat(22) : '.'.repeat(22),
);
// household 0: a couple with a girl of 9, a boy of 8 and a child of 3; household 1: a smith and his wife; household 2: a plain couple
function families(R, farms, K) {
  const P = (sex, age, o = {}) => K.person(R, { sex, age, ...o });
  const a = P('m', 40),
    aw = P('f', 36),
    of = { father: a, mother: aw };
  K.marry(R, a, aw, 14);
  const hh = [K.makeHousehold(R, 0, farms[0], [a, aw, P('f', 9, of), P('m', 8, of), P('m', 3, of)], a)];
  for (const k of [1, 2]) {
    const m = P('m', 45),
      w = P('f', 40);
    K.marry(R, m, w, 18);
    hh.push(K.makeHousehold(R, k, farms[k], [m, w], m));
  }
  return hh;
}
function world() {
  const st = tinyState(tinyWorld(rows, { seed: 7 }), [{ at: [8, 8], farms: 3, sizes: [5, 4, 4] }], {
    seed: 7,
    people: families,
  });
  const [hh, forge, plain] = st.households,
    [head, wife, girl, boy, small] = hh.members,
    smith = forge.holder;
  st.pawns[smith].skills = { smithing: { level: 0.7, at: st.t } };
  return { st, hh, forge, plain, head, wife, girl, boy, small, smith };
}
const take = (st, actor, key, args) => issue(st, { actor, verb: 'choose', args: { key, args }, source: 'player' });
const at = (st, t) => (st.t = t);
const mem = (st, a, b, k) => !!st.pawns[a].rel.get(b)?.mem[k];
const wages = (st, id) => Obligations.due(st, { type: 'pawn', id }, 'creditor', 'wage');
const sane = (st) =>
  assert.deepStrictEqual(
    checkState(st).filter((x) => /foster/.test(x)),
    [],
  );

// a child whose own farm the house holds in trust stays with its trustee (a populous run, seed 7, year 17: sent off, the farm's holder no
// longer lived with those who held it)
{
  const { st, hh, plain, head, girl, boy } = world();
  plain.holder = boy;
  st.trusts = [{ id: 0, household: plain.id, trustee: hh.id, ward: boy, people: [boy], told: [], start: st.t, end: null, why: null }]; // prettier-ignore
  st.liveTrusts = [0];
  const P = placesFor(st, head);
  assert(P.some((x) => x.to === girl) && P.every((x) => x.to !== boy), 'his sister may go, he may not');
}

// who may be sent, and where; a pupil sent and paid
{
  const { st, hh, forge, head, wife, girl, boy, small, smith } = world(),
    P = placesFor(st, head);
  assert(
    P.some((x) => x.to === girl && x.house === forge.id && x.craft === 'smithing'),
    'the smith near is offered',
  );
  assert(
    P.every((x) => x.to !== small),
    'a child of 3 is not sent',
  );
  for (const c of [girl, boy]) assert(P.filter((x) => x.to === c).length <= FOSTER.most);
  const D = Sim.decisions(st, head).filter((d) => d.key === 'send');
  assert(D.length && D.every((d) => d.band === 'any' || d.prereqs.some((x) => !x.met)), 'never an alert');
  assert(/not this pawn's/.test(take(st, wife, 'send', P[0])));
  assert(/not yet/.test(take(st, head, 'send', { to: small, house: forge.id, craft: 'smithing' })));
  assert(/not yet/.test(take(st, head, 'send', { to: girl, house: hh.id, craft: null })), 'not to its own house');
  const line = heirRanking(st, hh);
  assert.strictEqual(take(st, head, 'send', { to: girl, house: forge.id, craft: 'smithing' }), true);
  const e = fosterOf(st, girl);
  assert(e && e.teacher === smith && st.pawns[girl].household === forge.id, 'she lives at the smith’s');
  assert(
    mem(st, head, smith, 'tookMyChild') && mem(st, smith, head, 'trustedMe'),
    'the heads think better of each other',
  );
  assert.deepStrictEqual(heirRanking(st, hh), line, 'she keeps her place in the line');
  st.cenv.settlements[0].practice[Customs.IDX.birthOrder] = Customs.optIndex('birthOrder', 'chosen');
  st.cenv.settlements[0].practice[Customs.IDX.heirSex] = Customs.optIndex('heirSex', 'any');
  assert.strictEqual(heirRanking(st, hh)[0], girl, 'also where those at home come first');
  assert(/not yet/.test(take(st, head, 'send', { to: girl, house: st.households[2].id, craft: null })), 'she is away');
  sane(st);
  // she learns at his side, and he is owed by the time
  Skills.learn(st, smith, 'heavy', 'smithing', 60, []);
  assert(Skills.level(st, girl, 'smithing') > 0.02, 'she learns at the smith’s side');
  at(st, st.t + YEAR / 2);
  oweTeachers(st);
  assert.deepStrictEqual(
    wages(st, smith).map((o) => [o.debtor.id, o.owes.rations]),
    [[hh.id, FOSTER.pay / 2]],
    'half a year, half the pay',
  );
  // a year unpaid sends her home
  at(st, st.t + YEAR);
  oweTeachers(st);
  assert.strictEqual(fosterOf(st, girl).child, girl, 'half a year owed is borne');
  at(st, st.t + YEAR / 4);
  oweTeachers(st);
  assert.strictEqual(fosterOf(st, girl), null, 'a year unpaid sends her home');
  assert.strictEqual(st.pawns[girl].household, hh.id);
  assert(mem(st, girl, smith, 'raisedMe') && mem(st, smith, girl, 'raisedThem'), 'they remember each other');
  sane(st);
}
// home at 14 where raised, at 18 where taught; called home before, the year's pay owed whole
{
  const { st, hh, forge, plain, head, girl, boy, smith } = world();
  assert.strictEqual(take(st, head, 'send', { to: boy, house: plain.id, craft: null }), true);
  assert.strictEqual(take(st, head, 'send', { to: girl, house: forge.id, craft: 'smithing' }), true);
  fosterDay(st);
  assert(fosterOf(st, boy) && fosterOf(st, girl), 'nobody comes home at once');
  st.pawns[boy].born = st.pawns[girl].born = st.t - 14 * YEAR - DAY;
  fosterDay(st);
  assert(!fosterOf(st, boy) && st.pawns[boy].household === hh.id, 'raised, home at 14');
  assert(fosterOf(st, girl), 'a pupil stays');
  const before = Skills.level(st, girl, 'smithing');
  Skills.learn(st, smith, 'heavy', 'smithing', 60, []);
  assert(Skills.level(st, girl, 'smithing') > before, 'and learns on at his side');
  const D = Sim.decisions(st, head).filter((d) => d.key === 'callHome');
  assert(D.length === 1 && D[0].band === 'any' && D[0].args.to === girl);
  st.pawns[girl].born = st.t - 18 * YEAR - DAY;
  fosterDay(st);
  assert(!fosterOf(st, girl) && st.pawns[girl].household === hh.id, 'home at 18');
  assert.strictEqual(wages(st, smith).length, 0, 'nothing owed for the day');
  sane(st);
  st.pawns[girl].born = st.t - 9 * YEAR;
  assert.strictEqual(take(st, head, 'send', { to: girl, house: forge.id, craft: 'smithing' }), true);
  assert.strictEqual(take(st, head, 'callHome', { to: girl }), true);
  assert(!fosterOf(st, girl) && st.pawns[girl].household === hh.id);
  assert.strictEqual(wages(st, smith)[0].owes.rations, FOSTER.pay, 'the year’s pay is owed whole');
}
// the other head's no: hungry, or thinking ill of the asker; a hungry house sends the child home; its raiser gone or grown apart
{
  const { st, hh, forge, plain, head, boy } = world(),
    hunger = (h, x) => h.members.forEach((id) => (st.pawns[id].hunger = x));
  hunger(plain, 0.9);
  assert.strictEqual(houseNo(st, plain, head), 'hungry');
  assert.strictEqual(take(st, head, 'send', { to: boy, house: plain.id, craft: null }), true);
  assert.strictEqual(fosterOf(st, boy), null, 'a hungry house says no');
  hunger(plain, 0);
  assert.strictEqual(take(st, head, 'send', { to: boy, house: plain.id, craft: null }), true);
  assert(fosterOf(st, boy));
  hunger(plain, 0.9);
  fosterDay(st);
  assert.strictEqual(fosterOf(st, boy), null, 'hunger sends him home');
  assert.strictEqual(st.pawns[boy].household, hh.id);
  VB['sim/relations'].remember(st, forge.holder, head, 'refusedKin');
  assert(opinionOf(st, forge.holder, head) < 0 && houseNo(st, forge, head) === 'ill');
}
// the values come by the years: each birthday counts the house of the most of that year
{
  const { st, forge, plain, head, wife, boy } = world(),
    born = st.t - 8 * YEAR,
    p = st.pawns[boy],
    held = [forge.holder, forge.members[1]].sort((a, b) => a - b);
  p.born = born;
  at(st, born + 8.2 * YEAR);
  assert.strictEqual(take(st, head, 'send', { to: boy, house: forge.id, craft: null }), true);
  at(st, born + 9 * YEAR);
  Traits.yearRaised(st, boy);
  assert.deepStrictEqual(
    [...p.raised.at(-1)].sort((a, b) => a - b),
    held,
    'most of the year at the other house',
  );
  at(st, born + 9.8 * YEAR);
  assert.strictEqual(take(st, head, 'callHome', { to: boy }), true);
  at(st, born + 10 * YEAR);
  Traits.yearRaised(st, boy);
  assert.deepStrictEqual(
    [...p.raised.at(-1)].sort((a, b) => a - b),
    held,
    'home for the last of it changes nothing',
  );
  at(st, born + 11 * YEAR);
  Traits.yearRaised(st, boy);
  assert.deepStrictEqual(
    [...p.raised.at(-1)].sort((a, b) => a - b),
    [head, wife].sort((a, b) => a - b),
  );
  assert.strictEqual(p.raisedIn, undefined);
  assert(plain.members.length === 2);
}
// home for the most of the year in two stays: the year is home's
{
  const { st, forge, head, wife, boy } = world(),
    p = st.pawns[boy],
    born = (p.born = st.t - 8 * YEAR);
  at(st, born + 8.3 * YEAR);
  assert.strictEqual(take(st, head, 'send', { to: boy, house: forge.id, craft: null }), true);
  at(st, born + 8.7 * YEAR);
  assert.strictEqual(take(st, head, 'callHome', { to: boy }), true);
  at(st, born + 9 * YEAR);
  Traits.yearRaised(st, boy);
  assert.deepStrictEqual(
    [...p.raised[0]].sort((a, b) => a - b),
    [head, wife].sort((a, b) => a - b),
  );
}
// called home after a reckoning: no more than the year begun is owed; a teacher gone sends the pupil home
{
  const { st, hh, forge, plain, head, girl, smith } = world(),
    owed = () => wages(st, smith).reduce((n, o) => n + o.owes.rations, 0),
    go = () => assert.strictEqual(take(st, head, 'send', { to: girl, house: forge.id, craft: 'smithing' }), true);
  go();
  at(st, st.t + YEAR / 4);
  oweTeachers(st);
  at(st, st.t + DAY);
  assert.strictEqual(take(st, head, 'callHome', { to: girl }), true);
  assert.strictEqual(owed(), FOSTER.pay, 'one year in all');
  st.pawns[girl].born = st.t - 9 * YEAR;
  go();
  const was = owed(),
    move = { actor: smith, verb: 'move', target: plain.id, args: { reason: 'care' }, source: 'succession' };
  forge.holder = forge.members.find((id) => id !== smith);
  assert.strictEqual(issue(st, move), true);
  oweTeachers(st);
  fosterDay(st);
  assert(!fosterOf(st, girl) && st.pawns[girl].household === hh.id, 'home: her teacher is gone');
  assert.strictEqual(owed(), was);
}
// what the row says: the word the child could come home with is what the years at the teacher's side make of it, never above the teacher's; a
// value the house has more of; what a call home adds
{
  for (const t of [0.2, 0.3, 0.6, 0.9]) {
    const { st, head, girl, smith } = world();
    st.pawns[smith].skills.smithing.level = t;
    const d = Sim.decisions(st, head).find(
        (x) => x.key === 'send' && x.args.to === girl && x.args.craft === 'smithing',
      ),
      said = d.preview.find((x) => x.k === 'taught').word,
      from = st.t;
    issue(st, {
      actor: girl,
      verb: 'move',
      target: st.pawns[smith].household,
      args: { reason: 'foster' },
      source: 'pawn',
    });
    for (let y = 1; y <= 9; y++) {
      at(st, from + y * YEAR);
      st.pawns[smith].skills.smithing = { level: t, at: st.t };
      for (let k = 0; k < 12; k++)
        if (Skills.level(st, girl, 'smithing') < t) Skills.practise(st, girl, 'smithing', FOSTER.hours / 12, [smith]);
    }
    assert.strictEqual(said, Skills.wordOf(Math.min(t, Skills.level(st, girl, 'smithing'))), `a teacher of ${t}`);
  }
  const { st, hh, forge, head, girl, smith } = world();
  for (const id of forge.members) st.pawns[id].traits[Traits.IDX.piety] = 0.95;
  for (const id of hh.members) st.pawns[id].traits[Traits.IDX.piety] = 0.4;
  const d = Sim.decisions(st, head).find((x) => x.key === 'send' && x.args.house === forge.id),
    marks = d.preview.find((x) => x.k === 'raised').marks;
  assert.deepStrictEqual(
    marks.find((m) => m.trait === 'piety'),
    { trait: 'piety', high: true, word: 'more piety' },
  );
  assert.strictEqual(take(st, head, 'send', { to: girl, house: forge.id, craft: 'smithing' }), true);
  at(st, st.t + 0.75 * YEAR);
  oweTeachers(st);
  const E = Sim.decisions(st, head).find((x) => x.key === 'callHome').preview,
    before = wages(st, smith).reduce((n, o) => n + o.owes.rations, 0);
  assert.strictEqual(take(st, head, 'callHome', { to: girl }), true);
  assert.strictEqual(
    wages(st, smith).reduce((n, o) => n + o.owes.rations, 0) - before,
    E[0].n,
    'the call adds what it said',
  );
}
// a head short of the pay may still have its child raised at the teacher's house, for nothing
{
  const { st, hh, forge, plain, head, girl } = world();
  for (const id of forge.members) for (const k of Traits.VALUES) st.pawns[id].traits[Traits.IDX[k]] = 0.95;
  const free = () => placesFor(st, head).some((x) => x.to === girl && x.house === forge.id && x.craft === null);
  assert(!free(), 'with the pay, it is raised where it is taught');
  for (const c of Object.keys(hh.grain)) hh.grain[c] = 0;
  assert(free() && plain);
}
// a head not played sends a gifted child to a teacher near, and keeps one with no gift for it; a played head is asked
{
  const { st, head, girl, boy, forge } = world();
  st.pawns[forge.holder].skills.smithing.level = 0.95;
  const set = (id, k, v) => (st.pawns[id].traits[Traits.IDX[k]] = v);
  set(girl, 'hands', 0.95);
  set(boy, 'hands', 0.1);
  reviewDecisions(st, head);
  const e = fosterOf(st, girl);
  assert(e && e.house === forge.id && e.craft === 'smithing', 'the gifted one goes to the smith');
  assert.strictEqual(fosterOf(st, boy), null, 'one a season, and the other stays');
}
{
  const { st, head, girl, forge, smith } = world();
  assert.strictEqual(issue(st, { actor: smith, verb: 'auto', args: { on: false }, source: 'player' }), true);
  assert.strictEqual(take(st, head, 'send', { to: girl, house: forge.id, craft: 'smithing' }), true);
  assert(!fosterOf(st, girl) && VB['sim/offers'].askOf(st, girl) !== null, 'a player is asked, and has days to answer');
}
console.log(
  'fostering ok: sent and taught, paid by the year, home at 14 or 18 or sooner, the other head’s no, the years counted, judged',
);
