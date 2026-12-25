// @suite fast
// Name the heir (Kim, 25 Dec 2026; sim/heirname): a head names, in life, which of its children follows it: the first in the line for the
// farm and the one the player goes on as. Free under the custom "Chosen by the parent"; under another the child passed over and those of
// the village who hold by it remember it. A head not played names by the same verb. At its death nothing is asked. On a tiny village.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Customs = VB['sim/customs'],
  { heirRanking, successorOf, firstHeir, customHeir } = VB['sim/heirranking'],
  { NAMING, frowning } = VB['sim/heirname'],
  { issue } = VB['sim/commands'],
  { reviewDecisions } = VB['sim/decisions'],
  { opinionOf } = VB['sim/relations'],
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const rows = Array.from({ length: 14 }, (_, i) =>
  i < 2 ? 'F'.repeat(22) : i === 13 ? '~'.repeat(22) : '.'.repeat(22),
);
// household 0: a head of 58 with a son of 25, a daughter of 22 and a son of 19, and a child of 5; two neighbours
function families(R, farms, K) {
  const P = (sex, age, o = {}) => K.person(R, { sex, age, ...o });
  const a = P('m', 58),
    aw = P('f', 50),
    of = { father: a, mother: aw };
  K.marry(R, a, aw, 30);
  const members = [a, aw, P('m', 25, of), P('f', 22, of), P('m', 19, of), P('f', 5, of)],
    hh = [K.makeHousehold(R, 0, farms[0], members, a)];
  for (const k of [1, 2]) {
    const m = P('m', 45),
      w = P('f', 40);
    K.marry(R, m, w, 18);
    hh.push(K.makeHousehold(R, k, farms[k], [m, w], m));
  }
  return hh;
}
function world(order, sex = 'any') {
  const st = tinyState(tinyWorld(rows, { seed: 7 }), [{ at: [8, 8], farms: 3, sizes: [5, 4, 4] }], {
    seed: 7,
    people: families,
  });
  const set = (dim, opt) => (st.cenv.settlements[0].practice[Customs.IDX[dim]] = Customs.optIndex(dim, opt));
  set('birthOrder', order);
  set('heirSex', sex);
  const hh = st.households[0],
    [head, wife, eldest, daughter, son] = hh.members;
  for (const o of [1, 2]) for (const id of st.households[o].members) VB['sim/ties'].addTie(st, id, head, 0.5);
  return { st, hh, head, wife, eldest, daughter, son };
}
const options = (st, id) => Sim.decisions(st, id).filter((d) => d.key === 'heir');
const name = (st, actor, to, source = 'player') =>
  issue(st, { actor, verb: 'choose', args: { key: 'heir', args: { to } }, source });
const mem = (st, a, b, k) => {
  const r = st.pawns[a].rel.get(b);
  return !!(r && r.mem[k]);
};

// free under the parent's choice: the named is first, whole ranking and first alone, and is whom the player goes on as; nobody minds
{
  const { st, hh, head, eldest, daughter, son } = world('chosen');
  assert.strictEqual(heirRanking(st, hh)[0], eldest, 'unnamed, the eldest at home');
  const O = options(st, head);
  assert(O.some((d) => d.args.to === son) && O.every((d) => d.args.to !== eldest), 'the others may be named');
  assert(
    O.every((d) => d.band === 'any'),
    'a standing Decision: neither ready nor counted',
  );
  const d = O.find((x) => x.args.to === son);
  assert.deepStrictEqual(d.preview, [{ k: 'follows', pawn: son }], 'and it costs nothing');
  assert.strictEqual(name(st, head, son), true);
  assert.strictEqual(heirRanking(st, hh)[0], son);
  assert.strictEqual(firstHeir(st, hh), son);
  assert.strictEqual(successorOf(st, head), son);
  assert.deepStrictEqual(heirRanking(st, hh).slice(1, 3), [eldest, daughter], 'the rest keep their order');
  assert.strictEqual(customHeir(st, hh), eldest, 'the custom’s own is read without the word');
  assert(!mem(st, eldest, head, 'passedOver'), 'free: the eldest holds nothing against it');
  assert.strictEqual(name(st, head, eldest), true, 'the word may be changed');
  assert.strictEqual(heirRanking(st, hh)[0], eldest);
  assert(/not yet/.test(name(st, head, eldest)), 'the first in line is not named again');
  assert(/not this pawn's/.test(name(st, eldest, son)), 'a member who is not the head names nobody');
}
// elsewhere: the one passed over and the village hold it; naming the custom's own again costs the village nothing more
{
  const { st, hh, head, eldest, daughter } = world('eldest', 'sonsFirst');
  const chosen = Customs.optIndex('birthOrder', 'chosen'),
    [a, b] = st.households[1].members;
  st.pawns[a].leans[Customs.IDX.birthOrder] = Customs.optIndex('birthOrder', 'eldest');
  st.pawns[b].leans[Customs.IDX.birthOrder] = chosen;
  const minds = frowning(st, hh);
  assert(minds.includes(a) && !minds.includes(b), 'those who would leave it to the parent do not mind');
  const before = opinionOf(st, eldest, head),
    d = options(st, head).find((x) => x.args.to === daughter);
  assert.deepStrictEqual(
    d.preview.map((e) => e.k),
    ['follows', 'resents', 'frowned'],
    'the cost is shown before',
  );
  assert.strictEqual(name(st, head, daughter), true);
  assert.strictEqual(heirRanking(st, hh)[0], daughter, 'a daughter named comes before the sons');
  assert(mem(st, eldest, head, 'passedOver') && opinionOf(st, eldest, head) < before);
  assert(mem(st, a, head, 'setCustomAside') && !mem(st, b, head, 'setCustomAside'));
  const m = { ...st.pawns[a].rel.get(head).mem.setCustomAside };
  assert.strictEqual(name(st, head, eldest), true);
  assert.deepStrictEqual({ ...st.pawns[a].rel.get(head).mem.setCustomAside }, m, 'back to the custom: no new offence');
  assert(!mem(st, daughter, head, 'passedOver'), 'nor to the one named against it');
}
// an elder child with a farm of its own: the next stands first for this one, and may be named, free, to be whom the player goes on as too
{
  const { st, hh, head, wife, eldest, daughter, son } = world('eldest', 'sonsFirst');
  st.households[1].holder = eldest;
  VB['sim/records'].noteHolder(st, st.households[1]);
  hh.members.splice(hh.members.indexOf(eldest), 1);
  st.households[1].members.push(eldest);
  st.pawns[eldest].household = 1;
  while (st.farmsteads[1].fields.length < st.farmsteads[0].fields.length) st.farmsteads[0].fields.pop();
  assert.strictEqual(heirRanking(st, hh)[0], son);
  assert.strictEqual(successorOf(st, head), eldest);
  assert.deepStrictEqual(options(st, head).find((d) => d.args.to === son).preview, [{ k: 'follows', pawn: son }]);
  assert.strictEqual(name(st, head, son), true);
  assert.strictEqual(successorOf(st, head), son, 'the player goes on as the one named');
  assert(
    options(st, head).every((d) => d.args.to !== son),
    'and is not named twice',
  );
  // the word stands for the one left, until it names another
  assert.strictEqual(successorOf(st, wife), son, 'the widow’s line follows her husband’s word');
  VB['sim/heirranking'].nameHeir(st, wife, daughter);
  assert.strictEqual(successorOf(st, wife), daughter, 'then her own');
}
// under "sons only" the line holds no daughter to name
{
  const { st, head, daughter } = world('eldest', 'sons');
  assert(options(st, head).every((d) => d.args.to !== daughter));
}
// a head not played judges for itself, by the same verb: a far fitter child under the parent's choice, and not against a strong custom,
// nor over one already betrothed
{
  const set = (st, id, v) => {
    for (const k of ['body', 'husbandry', 'wits']) st.pawns[id].traits[VB['sim/traits'].IDX[k]] = v;
  };
  const judge = (order, fit, before = () => {}) => {
    const w = world(order);
    for (const id of w.hh.members) set(w.st, id, 0.4);
    set(w.st, w.son, 0.4 + fit);
    before(w);
    reviewDecisions(w.st, w.head);
    return w.st.pawns[w.head].heir === w.son;
  };
  assert(judge('chosen', 0.5), 'the fitter son is named');
  assert(!judge('chosen', 0), 'between like children nothing is changed');
  assert(!judge('eldest', (0.5 - NAMING.base) / NAMING.fit + 0.05), 'the custom holds against a small gain');
  assert(
    !judge('chosen', 0.5, ({ st, eldest }) => {
      const mate = st.pawns.find((q) => q.alive && q.sex === 'f' && q.household === 1);
      st.betrothals = [{ man: eldest, woman: mate.id, home: 0, terms: {}, courted: false, since: st.t }];
    }),
    'nor over one betrothed',
  );
}
// the death of a played head: the player goes on as the one named, and nothing is offered at that moment
{
  const { st, head, son } = world('chosen');
  VB['sim/player'].inhabit(st, head);
  assert.strictEqual(name(st, head, son), true);
  Sim.killPawn(st, head, 'illness');
  const next = Sim.successor(st, head);
  assert.strictEqual(next && next.id, son, 'the player goes on as the one named');
  assert.strictEqual(options(st, head).length, 0, 'no choice at death');
}
console.log(
  'heirname ok: named in life, free under the parent’s choice, held against the head elsewhere, judged by a head not played',
);
