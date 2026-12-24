// @suite integration
// Service where labour is short (VB-090, VB-694; design.md, Leaving home: Service): a head whose household is under SERVICE.short hands a
// field offers a place to an unmarried landless adult whose home keeps SERVICE.short hands a field without it, and it answers; one open
// place offer a head; nobody goes to a household where a parent lives. Here the heads' offers are made due at once (S.placeAll). Seed 7
// since the discomfort was switched on (VB-329, 29 Nov: on seed 3 the village's other short farms then took all four children).
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  R = VB['sim/records'],
  S = VB['sim/service'];
const { generated } = require('./lib/worlds.js');
const { YEAR } = VB['sim/rules'],
  { SERVICE } = VB['sim/service'],
  { moveTo, countDemand } = VB['sim/heirs'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('LABOUR FAIL:', m);
  }
};
// seed 1 (4 until crops answered the summers' warmth, 19 Dec 2026; 1 until the one drainage moved the rivers, 19 Dec 2026; 7 until house sites were scored from their surroundings: its other short
// farms took all four children; 5 until the cover went by slope, 17 Dec 2026)
const world = (() => {
  return generated(1, { cols: 120, rows: 85 });
})();
const fresh = () => {
  const st = Sim.seed(world, 2, 'populous'); // seeded at 2 on the land of seed 1 (1 until one village in four stood on a headland, 24 Dec 2026; 2 until the natural landmarks, 22 Dec 2026; 6 until rivers laid silt, 20 Dec 2026; 5 until marsh stood at any height, 20 Dec 2026; 1 until lakes stood at their own level, 20 Dec 2026)
  st.naturalDeaths = false;
  return st;
};
const vOf = (st, h) => st.farmsteads[h.farmstead].village;
const setAge = (st, p, years) => {
  p.born = st.t - years * YEAR - 1;
  p.age = years;
};
// The case: in one village, a household of 2 old holders with 4 fields (A) and a household with 4 grown, unmarried, landless children and 2
// fields (B); A's other members go to a third household C of another village.
function labourCase(st) {
  for (const a of st.households) {
    const fa = st.farmsteads[a.farmstead];
    if (fa.fields.length < 4) continue;
    // a village of at least four farms, for case 5's third farm (VB-780: the forested island's villages are smaller)
    if (st.households.filter((h) => !h.dissolved && vOf(st, h) === vOf(st, a)).length < 4) continue;
    const sp = R.spouseOf(st, a.holder);
    if (sp === null || st.pawns[sp].household !== a.id) continue;
    for (const b of st.households) {
      if (b === a || vOf(st, b) !== vOf(st, a) || st.farmsteads[b.farmstead].fields.length < 2) continue;
      const kids = b.members.filter((id) => st.pawns[id].father === b.holder);
      if (kids.length < 4) continue;
      const c = st.households.find((h) => vOf(st, h) !== vOf(st, a));
      if (!c) continue;
      for (const id of a.members.filter((m) => m !== a.holder && m !== sp)) moveTo(st, id, c.id);
      setAge(st, st.pawns[a.holder], 66);
      setAge(st, st.pawns[sp], 63);
      st.farmsteads[b.farmstead].fields.length = 2; // B farms 2 fields
      const four = kids.slice(0, 4).map((id) => st.pawns[id]);
      four.forEach((p, k) => setAge(st, p, 26 - 2 * k));
      for (const id of b.members.filter(
        (m) => !kids.slice(0, 4).includes(m) && m !== b.holder && R.spouseOf(st, b.holder) !== m,
      ))
        moveTo(st, id, c.id);
      VB['sim/heirs'].refreshRoles(st);
      return { a, b, c, four, holder: st.pawns[a.holder] };
    }
  }
  return null;
}
const round = (st) => VB['sim/service'].placeAll(st, st.t, st.demand); // each short head's place offer, answered at once
let report = '';
// 1. After the moving round one child serves at the old couple's farm, the one its head chose; A takes only one.
{
  const st = fresh(),
    c = labourCase(st);
  if (!c) {
    console.error('LABOUR FAIL: no case of an old couple and a household of four grown children');
    process.exit(1);
  }
  check(
    S.handsPerField(st, c.a) === 0 && S.handsPerField(st, c.b) > SERVICE.short,
    `setup: A short (${S.handsPerField(st, c.a)}), B to spare (${S.handsPerField(st, c.b)})`,
  );
  countDemand(st);
  const wanting = c.four.filter((p) => st.demand.includes(p.id));
  check(wanting.length >= 2, `setup: children who want land (${wanting.length})`);
  VB.resetCounts();
  round(st);
  const atA = c.four.filter((p) => p.household === c.a.id);
  check(atA.length === 1, `one child serves at the old couple's farm (${atA.length})`);
  const s = atA[0];
  if (s) {
    check(s.servant && ['farmhand', 'maid'].includes(s.role), `as farmhand or maid (${s.role})`);
    check(st.demand.includes(s.id), 'and still wants land');
    const farm = st.farmsteads[c.a.farmstead].name;
    check(
      Sim.recordOf(st, { pawn: s.id, life: true }).some((e) => e.kind === 'service' && e.text.includes(farm)),
      'an event names the farm',
    );
    report = `${R.fullName(s)} went into service at ${farm}`;
  }
  check(VB.count.placeWeighed > 0 && VB.count.placeMade > 0, 'the search is counted (placeWeighed, placeMade)');
  check(S.hands(st, c.b) / 2 >= SERVICE.short, 'B keeps a hand per field');
  const others = c.four.filter((p) => p.household !== c.b.id && p.household !== c.a.id);
  // the village first, then the nearest village within SERVICE.hours walking hours (sim/service, VB-290): where no farm of the village is
  // short, one goes to a farm of a neighbouring village (as at this seed since the villages were laid out anew, VB-402)
  const near = (p) => VB['sim/villagehours'].hoursBetween(st, vOf(st, st.households[p.household]), vOf(st, c.a));
  for (const p of others)
    check(
      p.servant && near(p) <= SERVICE.hours,
      `any other who went serves within reach (${near(p).toFixed(1)} hours)`,
    );
  report += `; ${others.length} more went to other short farms of the village`;
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
  // 2. The servant does not move again while the old couple's farm is still short; at a later round, with the farm no longer short (two
  // grown hands come home to it), the servant may go on, but never back to the parents' farm.
  if (s) {
    round(st);
    check(s.household === c.a.id, 'the servant stays while the farm is short');
    st.farmsteads[c.a.farmstead].fields.length = 1;
    for (const p of [...c.c.members].filter((id) => st.pawns[id].age >= 14 && st.pawns[id].age < 60).slice(0, 2))
      moveTo(st, p, c.a.id);
    st.demand = [s.id];
    const before = s.household;
    round(st);
    check(s.household !== c.b.id, 'the servant never goes back home by this rule');
    if (s.household !== before)
      check(S.handsPerField(st, st.households[s.household]) <= SERVICE.short, 'and goes on to a farm that was short');
    report += `; at a later round with the farm no longer short, the servant ${s.household === before ? 'stays (no short farm in reach)' : 'went on'}`;
  }
}
// 3. Nobody leaves a household it would leave under SERVICE.short hands a field: with children moved away until B is down to it, the
// ones left stay.
{
  const st = fresh(),
    c = labourCase(st);
  setAge(st, st.pawns[R.spouseOf(st, c.b.holder)], 61); // past working age: B's hands are its holder and the children
  let k = 0;
  while ((S.hands(st, c.b) - 1) / 2 >= SERVICE.short && k < 3) moveTo(st, c.four[k++].id, c.c.id);
  const left = c.four.slice(k);
  check(
    (S.hands(st, c.b) - 1) / 2 < SERVICE.short && left.length > 0,
    `setup: B at ${S.handsPerField(st, c.b)} hands per field keeps a child`,
  );
  st.demand = left.map((p) => p.id);
  round(st);
  check(
    left.every((p) => p.household === c.b.id),
    'the children of a household with no hands to spare stay',
  );
}
// 4. The full moving round (Sim.askAll) runs the rule: the old couple's farm takes a servant.
{
  const st = fresh(),
    c = labourCase(st);
  Sim.askAll(st);
  check(
    c.a.members.some((id) => st.pawns[id].servant),
    'after the moving round the old couple has a servant',
  );
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
// 5. The adult asks (VB-694): of two short farms of the village, the one seeking a place asks the head it thinks better of (it worked
// there), before the farm with fewer hands per field.
{
  const st = fresh(),
    c = labourCase(st);
  countDemand(st);
  const q = c.four.find((p) => st.demand.includes(p.id));
  const d = st.households.find(
    (h) =>
      h !== c.a &&
      h !== c.b &&
      !h.dissolved &&
      h.holder !== null &&
      vOf(st, h) === vOf(st, c.a) &&
      S.hands(st, h) > 0 &&
      !h.members.some((id) => [q.father, q.mother].includes(id)),
  );
  check(!!d, 'setup: a third farm in the village');
  if (d) {
    const fd = st.farmsteads[d.farmstead];
    while (S.handsPerField(st, d) >= SERVICE.short) fd.fields.push(fd.fields[0]); // short of hands, but less short than A
    check(S.handsPerField(st, d) > S.handsPerField(st, c.a), 'setup: A has fewer hands per field than D');
    for (let n = 0; n < 6; n++) VB['sim/relations'].remember(st, q.id, d.holder, 'worked'); // q worked at D: it thinks the better of its head
    const op = (h) => VB['sim/offers'].answerOpinion(st, q.id, h.holder),
      kin = (h) => R.kinship(st, q.id, h.holder, new Map()) > 0;
    check(
      op(d) > op(c.a) && !kin(c.a),
      `setup: it thinks better of D's head (${op(d).toFixed(2)}) than of A's (${op(c.a).toFixed(2)}), kin of neither`,
    );
    check(VB['sim/service'].askPlace(st, q.id, st.t) === 'made', 'it asks');
    check(q.household === d.id, `the one who worked at D goes to D (${q.household}, D ${d.id}, A ${c.a.id})`);
    report += `; one who worked at a farm asked its head first`;
  }
}
if (failed) process.exit(1);
console.log(`labour ok: ${report}`);
