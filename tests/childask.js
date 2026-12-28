// @suite integration
// A child's say (design.md section 5; Kim, 28 Dec 2026; sim/childask): a played pawn under age asks its head for work of the household's instead of
// ordering it. A yes puts the work in the household's plan; a no says why and is remembered; an ask at any age, a small child humoured
// less; one whose wishes still stand is heeded less; a head's dealings with others are not asked for; work the child may take itself
// goes into its own plan; and nothing is asked by one of age.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { CHILDASK, askedHead, answerTo } = VB['sim/childask'],
  { opinionOf, remember } = VB['sim/relations'],
  { YEAR } = VB['sim/rules'];
const aged = (st, id, years) => {
  st.pawns[id].born = st.t - years * YEAR - 1;
  st.pawns[id].age = years;
};
const make = (years = 12) => {
  const st = tinyState(tinyWorld(Array(20).fill('.'.repeat(36))), [{ at: [8, 10], farms: 2, sizes: [5, 4] }], {
    seed: 2,
  });
  Sim.advance(st, 3);
  const A = st.households[0],
    f = st.farmsteads[A.farmstead],
    kid = A.members.find((id) => id !== A.holder && st.pawns[id].age < 18);
  assert.ok(Number.isInteger(kid), 'household A has a child');
  aged(st, kid, years);
  Sim.inhabit(st, kid);
  Sim.setAuto(st, kid, false);
  return { st, A, f, kid, tile: VB['sim/fieldplans'].pickField(st, f, A) };
};
const tasks = (st, id) => Sim.planView(st, id).tasks.map((t) => `${t.kind}@${t.site}`);

// ---- a yes: the work is the household's, not the child's ----
{
  const { st, A, kid, tile } = make(),
    was = checkState(st); // what making the pawn a child has already set askew
  assert.strictEqual(askedHead(st, kid), A.holder);
  assert.strictEqual(askedHead(st, A.holder), null, 'a head asks nobody');
  assert.ok(answerTo(st, kid, A.holder, { plant: tile }).yes, 'a child of 12 its head has nothing against');
  assert.strictEqual(Sim.plan(st, kid, 'add', { plant: tile }), true);
  assert.ok(tasks(st, A.holder).includes(`plant@${tile}`), 'in the plan of the household');
  assert.ok(!tasks(st, kid).includes(`plant@${tile}`), "not in the child's own");
  assert.match(String(Sim.plan(st, kid, 'add', { plant: tile })), /plan/, 'asked for once');
  assert.deepStrictEqual(checkState(st), was, 'invariants after a yes');
  Sim.advance(st, 24);
  assert.ok(tasks(st, A.holder).includes(`plant@${tile}`), 'it stands the day after');
}
// ---- a no: said with its reason, remembered, nothing planned ----
{
  const { st, A, kid, tile } = make(),
    was = checkState(st);
  for (const k of ['marriedAgainst', 'refusedMatch', 'claim', 'refusedUs', 'crop', 'hardBargain'])
    remember(st, A.holder, kid, k);
  const before = opinionOf(st, kid, A.holder);
  assert.match(String(Sim.plan(st, kid, 'add', { plant: tile })), /says no: the two of you are not close enough$/);
  assert.ok(!tasks(st, A.holder).includes(`plant@${tile}`));
  const after = opinionOf(st, kid, A.holder);
  assert.ok(after < before, 'the child remembers the no');
  assert.match(String(Sim.plan(st, kid, 'add', { plant: tile })), /says no/);
  assert.strictEqual(opinionOf(st, kid, A.holder), after, 'asked again the same day, it is the same no');
  assert.deepStrictEqual(checkState(st), was, 'invariants after a no');
}
// ---- what the answer weighs: age, and the wishes that still stand ----
{
  const { st, A, kid, tile } = make(12),
    base = CHILDASK.base,
    task = { plant: tile },
    says = () => answerTo(st, kid, A.holder, task).yes;
  try {
    // the base at which the answer turns, by halving: the lower, the more willing
    const turn = () => {
      let lo = -3,
        hi = 3;
      for (let k = 0; k < 20; k++) {
        CHILDASK.base = (lo + hi) / 2;
        if (says()) hi = CHILDASK.base;
        else lo = CHILDASK.base;
      }
      return hi;
    };
    const at12 = turn();
    aged(st, kid, 4);
    assert.ok(turn() > at12 + 0.2, 'a small child is humoured less');
    aged(st, kid, 12);
    CHILDASK.base = 3;
    assert.strictEqual(Sim.plan(st, kid, 'add', task), true);
    task.plant = VB['sim/fieldplans'].pickField(st, st.farmsteads[A.farmstead], A);
    assert.ok(turn() > at12 + CHILDASK.wishes / 2, 'a wish that still stands makes the next harder');
  } finally {
    CHILDASK.base = base;
  }
}
// ---- a head's dealings are its own; a grown pawn does not ask ----
{
  const { st, A, kid, tile } = make();
  const other = st.farmsteads[st.households[1].farmstead].house;
  assert.match(String(Sim.plan(st, kid, 'add', { give: other, n: 5 })), /to settle$/);
  assert.match(String(Sim.plan(st, kid, 'add', { publicwork: tile, what: 'chapel' })), /to settle$/, 'nor its gifts');
  aged(st, kid, 18);
  assert.strictEqual(askedHead(st, kid), null);
  assert.notStrictEqual(Sim.plan(st, kid, 'add', { plant: tile }), true, 'one of age plans nothing for its head');
  assert.ok(!tasks(st, A.holder).includes(`plant@${tile}`));
}
console.log('childask ok');
