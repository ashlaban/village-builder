// @suite integration
// A field's work cut into parts (sim/parts, the plan op `cut` of sim/laying; Kim, 29 Dec 2026, thread "Review abstraction levels with Opus"):
// a cut inside a field makes two tasks of it, each its people's and its amount; each stops at the amount given and goes on to their next
// piece in the plan's order; moving a cut and joining keep what is done; the parts are told apart in the agenda, the projects and the act
// that undoes a move; a cut plan is saved and loaded as it is.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY, cal } = VB['sim/rules'],
  Steps = VB['sim/steps'],
  Parts = VB['sim/parts'];
const { tinyWorld } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
const grown = () =>
  st.households.find(
    (h) =>
      h &&
      !h.dissolved &&
      h.farmstead !== null &&
      st.farmsteads[h.farmstead].fields.length > 1 &&
      st.farmsteads[h.farmstead].fields.every((f) => f.stage === 'growing') && // sown in time
      h.members.length > 2,
  );
while (cal(st.t).season !== 1 || cal(st.t).sday < 8 || !grown()) Sim.advance(st, DAY); // late summer: the barley is not ripe yet
const hh = grown(),
  id = hh.holder,
  farm = st.farmsteads[hh.farmstead];
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const clear = () => {
  for (let i = Steps.householdTasks(st, hh.id)?.tasks.length ?? 0; i--;) Sim.plan(st, id, 'remove', { i });
};
clear();
for (let k = 0; k < 100 && !farm.fields.every((f) => f.stage === 'ripe'); k++) Sim.advance(st, 6);
clear();
assert.ok(
  farm.fields.every((f) => f.stage === 'ripe' && !f.cut),
  'the fields stand ripe, none of them reaped',
);
const hands = hh.members.filter((m) => VB['sim/ages'].isHand(st, st.pawns[m])),
  // the member who is played goes about its work by its queue, the other by the household's day: a piece each
  [me, other] = [id, hands.find((m) => m !== id)],
  [A, B] = farm.fields.map((f) => f.tile);
const steps = (s = st) => Steps.householdTasks(s, hh.id)?.steps ?? [],
  ids = () => steps().map((s) => s.id),
  // the plan's tasks: [tile, amount (null: the whole field), its people, begins a piece of its own]
  plan = () =>
    steps().map(({ what: { goal: g }, who, cut }) => [g.site, g.part === undefined ? null : g.n, who, !!cut]),
  act = (op, args) => Sim.plan(st, id, op, args),
  size = (s) => Parts.sizeOf(st, hh.id, s.what.goal).n,
  // cut at `at`, in patches from the first one's beginning; `place`: the tasks the pieces stand at
  cut = (at, hand, of = ids(), start = [], place = []) => {
    const all = steps()
        .filter((s) => of.includes(s.id))
        .reduce((n, s) => n + size(s), 0),
      ends = [...at, all];
    return act('cut', {
      ids: of,
      pieces: hand.map((h, k) => ({
        n: ends[k] - (ends[k - 1] ?? 0),
        hand: h,
        start: start[k] ?? null,
        place: place[k],
      })),
    });
  },
  done = (i) => steps()[i].what.goal.got;
assert.ok(other !== undefined && A !== B, 'two hands and two fields');
for (const tile of [A, B]) assert.strictEqual(act('add', { harvest: tile, hand: me }), true);

// ---- cut, moved, joined, shared out ----
assert.strictEqual(cut([25], [[me], [other]]), true);
assert.deepStrictEqual(
  plan(),
  [
    [A, 25, [me], false],
    [A, 24, [other], true],
    [B, null, [other], false],
  ],
  'a cut inside the first field: a part each, the second field with the later piece',
);
const names = steps().map((s) => s.what.goal.part);
assert.ok(names[0] !== undefined && names[1] !== undefined && names[0] !== names[1], 'the parts are told apart');
assert.strictEqual(cut([30], [[me], [other]]), true);
assert.deepStrictEqual(plan()[0], [A, 30, [me], false], 'the cut moved: five patches more');
assert.deepStrictEqual(
  steps().map((s) => s.what.goal.part),
  names,
  'each part is still the one it was',
);
assert.strictEqual(cut([49], [[me], [other]]), true);
assert.deepStrictEqual(
  plan(),
  [
    [A, null, [me], false],
    [B, null, [other], true],
  ],
  'a cut where a field ends leaves both whole',
);
assert.strictEqual(cut([20, 60], [[me], [other], []], ids(), [null, st.t + 5, null]), true);
assert.deepStrictEqual(
  plan(),
  [
    [A, 20, [me], false],
    [A, 29, [other], true],
    [B, 11, [other], false],
    [B, 38, [], true],
  ],
  'three pieces, the last for whoever is free',
);
assert.strictEqual(steps()[1].start, st.t + 5, 'the piece begins at the hour given');
assert.strictEqual(cut([], [[me]]), true);
assert.deepStrictEqual(
  plan(),
  [
    [A, null, [me], false],
    [B, null, [me], false],
  ],
  'joined: whole fields again',
);
// ---- refused, the plan as it was ----
{
  const was = JSON.stringify(plan());
  for (const [why, r] of [
    ['no work named', cut([25], [[me], [other]], [])],
    ['past its end', cut([98], [[me], [other]])],
    ['half a patch', cut([20.5], [[me], [other]])],
    ['two cuts at one place', cut([20, 20], [[me], [other], [me]])],
    ['less than there is', act('cut', { ids: ids(), pieces: [{ n: 20, hand: [me], start: null }] })],
    ['a place elsewhere', cut([20], [[me], [other]], ids(), [], [undefined, 0])],
    ['nobody of the household', cut([20], [[me], [999999]])],
  ])
    assert.ok(typeof r === 'string', `${why}: refused, ${r}`);
  assert.strictEqual(JSON.stringify(plan()), was);
}

// ---- other work between two pieces keeps its place in the plan, whatever is moved from the one to the other ----
{
  const wood = [...Array(st.w.N).keys()].find((i) => act('add', { wood: i, n: 2, hand: me, at: 1 }) === true),
    crop = () =>
      steps()
        .filter((s) => s.what.goal.kind === 'harvest')
        .map((s) => s.id),
    sites = () => plan().map((x) => x[0]);
  assert.ok(wood !== undefined, 'a wood to fell in');
  for (const at of [30, 60, 49]) {
    const later = steps().find((s, i) => i > sites().indexOf(wood) && s.what.goal.kind === 'harvest');
    assert.strictEqual(cut([at], [[me], [me]], crop(), [], [crop()[0], later.id]), true);
    const S = sites();
    assert.deepStrictEqual([S[0], S.at(-1)], [A, B]);
    assert.strictEqual(S.indexOf(wood), at > 49 ? 2 : 1, `cut at ${at}: the felling between the two pieces, ${S}`);
  }
  const felling = steps().find((s) => s.what.goal.kind === 'wood');
  assert.ok(typeof cut([20], [[me], [me]], [felling.id]) === 'string', 'a felling is not cut by the patch');
  assert.strictEqual(felling.what.goal.n, 2);
  assert.strictEqual(act('remove', { i: 1 }), true);
  assert.strictEqual(cut([], [[me]]), true);
}

// ---- told apart: in the agenda, the Projects panel and the acts that name a task ----
{
  assert.strictEqual(cut([20], [[me], [other]]), true);
  const { plan: E } = Sim.agenda(st, id),
    hours = (e) => e.hours.mid,
    goals = steps().map((s) => s.what.goal);
  assert.deepStrictEqual(
    E.map((e) => [e.site, e.part]),
    goals.map((g) => [g.site, g.part]),
    'the agenda has an entry a part',
  );
  assert.ok(Math.abs(hours(E[0]) / hours(E[1]) - 20 / 29) < 0.1, 'its hours by its patches');
  const reap = () =>
      Sim.projectsView(st, id)
        .projects.flatMap((P) => P.steps)
        .find((s) => s.id.endsWith('/harvest')),
    R = reap();
  assert.deepStrictEqual(
    R.tasks.map((t) => t.i),
    [0, 1, 2],
    'the harvest of the crop stands for every part',
  );
  assert.ok(Math.abs(R.tasks[0].hours / R.tasks[1].hours - 20 / 29) < 1e-6);
  assert.deepStrictEqual([...R.crew].sort(), [me, other].sort(), 'by the people of them all');
  // the bar moved: each of the two begins there, their later work behind it; undone, as it was
  const all = () => JSON.stringify(steps().map(({ what, who, start, cut: c }) => [what.goal, who, start, c])),
    was = plan(),
    had = all(),
    L = Sim.layStep(st, id, R.id, { start: R.start + 48 });
  assert.strictEqual(act('lay', L.lay), true);
  assert.deepStrictEqual(
    steps().map((s) => s.start ?? null),
    [R.start + 48, R.start + 48, null],
  );
  assert.strictEqual(act('lay', L.undo), true);
  assert.strictEqual(all(), had);
  // taken off the plan and laid back
  const off = Sim.layStep(st, id, R.id, { out: true });
  assert.strictEqual(act('lay', off.lay), true);
  assert.strictEqual(steps().length, 0);
  assert.strictEqual(act('lay', off.undo), true);
  assert.deepStrictEqual(plan(), was, 'the cuts too');
  // one part taken out, the field planned again: what is in no part
  assert.strictEqual(act('add', { harvest: A }), `the harvest at ${A} is already planned`);
  assert.strictEqual(act('remove', { i: 0 }), true);
  assert.deepStrictEqual(reap().tasks.filter((t) => t.i === null).length, 1, 'some of it is not in the plan');
  assert.strictEqual(act('add', { harvest: A, hand: me, at: 0 }), true);
  assert.deepStrictEqual(plan()[0], [A, 20, [me], false]);
  assert.strictEqual(cut([], [[me]]), true);
  assert.deepStrictEqual(plan()[0], [A, null, [me], false]);
}

// ---- one person's two parts of a field, other work of theirs between: it is done between ----
const as = (fn) => {
  // tried in a copy of the game: what follows is as if it had not been
  const s2 = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
  return fn(
    s2,
    () => steps(s2),
    (op, args) => Sim.plan(s2, id, op, args),
  );
};
const pieces = (of, list, more = {}) => [
  'cut',
  { ids: of.map((s) => s.id), pieces: list.map(([n, h]) => ({ n, hand: h, start: null })), ...more },
];
for (const who of [me, other])
  as((s2, S, doIt) => {
    assert.strictEqual(
      doIt(
        ...pieces(S(), [
          [20, [who]],
          [78, [who]],
        ]),
      ),
      true,
    );
    const wood = [...Array(s2.w.N).keys()].find((i) => doIt('add', { wood: i, n: 2, hand: who, at: 1 }) === true);
    assert.ok(wood !== undefined);
    const got = () =>
      S()
        .filter((s) => s.what.goal.site === A)
        .map((s) => s.what.goal.got);
    let felled = null;
    for (let k = 0; k < 200 && felled === null; k++) {
      Sim.advance(s2, 1);
      if (s2.agents[who].job?.kind === 'wood') felled = got();
    }
    assert.deepStrictEqual(
      felled,
      [20, 0],
      `${who === me ? 'the played one' : 'the other'}: the first piece, then the felling`,
    );
    assert.deepStrictEqual(checkState(s2), [], 'invariants');
  });

// ---- two people at one part: both work at it until it is done, then each goes on to what is next for them ----
as((s2, S, doIt) => {
  assert.strictEqual(
    doIt(
      ...pieces(
        [S()[0]],
        [
          [20, [me, other]],
          [29, [me]],
        ],
      ),
    ),
    true,
  );
  let both = false,
    left = null;
  for (let k = 0; k < 200 && left === null; k++) {
    Sim.advance(s2, 1);
    const [one, two] = S().map((s) => s.what.goal.got),
      at = [me, other].filter((m) => s2.agents[m].job?.kind === 'reap' && s2.agents[m].job.site === A);
    both ||= one > 0 && one < 20 && at.length === 2;
    if (two > 2) left = at;
  }
  assert.ok(both, 'both at the first piece');
  assert.deepStrictEqual(left, [me], "the second is the one's alone");
  assert.deepStrictEqual(checkState(s2), [], 'invariants');
});

// ---- a part taken out while the field is worked, and added again: every patch is in a part still, those reaped since the last reckoning too ----
as((s2, S, doIt) => {
  assert.strictEqual(
    doIt(
      ...pieces(
        [S()[0]],
        [
          [25, [me]],
          [24, [other]],
        ],
      ),
    ),
    true,
  );
  const reap = () => [...s2.jobs.values()].find((j) => j.kind === 'reap' && j.site === A && j.owner?.id === hh.id);
  for (let k = 0; k < 60 && !(reap()?.claims.length && s2.t % 24 > 11); k++) Sim.advance(s2, 1);
  assert.strictEqual(doIt('remove', { i: 0 }), true);
  Sim.advance(s2, 1);
  assert.strictEqual(doIt('add', { harvest: A, hand: me, at: 0 }), true);
  const g = S()
      .filter((s) => s.what.goal.site === A)
      .map((s) => s.what.goal),
    left = g.reduce((n, x) => n + x.n - x.got, 0);
  assert.ok(
    Math.abs(Parts.freeAt(s2, hh.id, 'harvest', A)) < 1,
    `${Parts.freeAt(s2, hh.id, 'harvest', A)} patches in no part of ${left}`,
  );
});

// ---- the other part taken off the plan: the one kept is worked to its amount and no further, and its person goes on to the next field ----
as((s2, S, doIt) => {
  assert.strictEqual(
    doIt(
      ...pieces(
        [S()[0]],
        [
          [15, [me]],
          [34, [other]],
        ],
      ),
    ),
    true,
  );
  assert.strictEqual(doIt('remove', { i: 1 }), true);
  const F = s2.farmsteads[hh.farmstead].fields.find((f) => f.tile === A);
  let next = false;
  for (let k = 0; k < 200 && !next; k++) {
    Sim.advance(s2, 1);
    const j = s2.agents[me].job;
    next = j?.kind === 'reap' && j.site === B;
  }
  assert.ok(next, 'at the next field');
  assert.strictEqual(F.cut, 15, 'the first is reaped as far as it was given, and no further');
  assert.deepStrictEqual(checkState(s2), [], 'invariants');
  // taken off the plan in the Projects panel once it is done, and laid back: done still
  const R = Sim.projectsView(s2, id)
      .projects.flatMap((P) => P.steps)
      .find((s) => s.id.endsWith('/harvest')),
    was = S().map((s) => [s.what.goal.site, s.what.goal.n, s.what.goal.got]),
    off = Sim.layStep(s2, id, R.id, { out: true });
  assert.strictEqual(doIt('lay', off.lay), true);
  assert.strictEqual(S().length, 0);
  assert.strictEqual(doIt('lay', off.undo), true);
  assert.deepStrictEqual(
    S().map((s) => [s.what.goal.site, s.what.goal.n, s.what.goal.got]),
    was,
  );
});

// ---- worked: each stops at the amount given and goes on to the next piece ----
// the head: 20 patches of the first field, then 10 of the second; the other: the rest of the second, then the rest of the first
assert.strictEqual(cut([20, 49, 59], [[me], [other], [me], [other]]), true);
assert.strictEqual(act('move', { from: 3, to: 1 }), true); // the other's 39 of the second field before their 29 of the first
assert.deepStrictEqual(plan(), [
  [A, 20, [me], false],
  [B, 39, [other], true],
  [A, 29, [other], true],
  [B, 10, [me], true],
]);
const part = (tile, who) => {
    const s = steps().find((x) => x.what.goal.site === tile && x.who[0] === who);
    return s ? s.what.goal.got : null;
  },
  reapOf = (tile) => [...st.jobs.values()].find((j) => j.kind === 'reap' && j.site === tile && j.owner?.id === hh.id),
  first = {}; // the hour each part was first worked at, and what it was at when its person began on another
{
  const turn = { [me]: [], [other]: [] };
  let stood = false; // nobody has reaped more of a field than the plan gives them there
  for (let k = 0; k < 120 && (part(A, me) !== null || part(B, other) !== null); k++) {
    Sim.advance(st, 2);
    for (const m of [me, other]) {
      const j = st.agents[m].job;
      if (j?.kind === 'reap' && j.owner?.id === hh.id && turn[m].at(-1) !== j.site) turn[m].push(j.site);
    }
    for (const [tile, who, n] of [
      [A, me, 20],
      [B, other, 39],
      [A, other, 29],
      [B, me, 10],
    ]) {
      const got = part(tile, who);
      if (got === null) continue;
      assert.ok(got <= n + 1e-6, `${got} of ${n} patches`);
      if (got === n) first[`${tile}/${who}`] ??= st.t;
      if (got === n && reapOf(tile)) {
        stood = true;
        assert.ok(st.agents[who].job !== reapOf(tile), 'a person whose part is done is not at the field');
      }
    }
  }
  assert.ok(stood, 'a part was done while the rest of its field was not');
  assert.deepStrictEqual(checkState(st), [], 'invariants');
  assert.deepStrictEqual(turn[other].slice(0, 2), [B, A], 'the pieces in the order of the plan');
  assert.deepStrictEqual(turn[me].slice(0, 2), [A, B], 'the played one too');
}

// ---- saved and loaded ----
{
  const s2 = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
  assert.strictEqual(JSON.stringify(steps(s2)), JSON.stringify(steps()), 'the cut plan as it was');
  for (const x of [st, s2]) Sim.advance(x, 12);
  assert.strictEqual(JSON.stringify(steps(s2)), JSON.stringify(steps()), 'and worked alike');
}

// ---- the sowing: a part each, the field sown once both are done ----
{
  while (cal(st.t).season !== 0 || !farm.fields.some((f) => f.stage === 'stubble')) Sim.advance(st, DAY);
  clear();
  const F = farm.fields.find((f) => f.stage === 'stubble');
  F.nutrients = 1; // its soil asks dung: the first step of the ploughing, shared as the ploughing is
  hh.manure = 9;
  assert.strictEqual(act('add', { plant: F.tile, hand: me }), true);
  assert.strictEqual(cut([15], [[me], [other]]), true);
  const goal = (s) => VB['sim/kinds'].goalSteps(st, hh.id, 'plant', F.tile, s.what.goal).steps,
    dungs = [];
  let bare = null;
  const sown = {};
  for (let k = 0; k < 120 && steps().length; k++) {
    Sim.advance(st, 2);
    const j = [...st.jobs.values()].find((x) => x.kind === 'manure' && x.site === F.tile);
    if (j && steps().length === 2) {
      dungs.push(steps().flatMap((s) => goal(s).filter((x) => x.kind === 'manure')));
      assert.deepStrictEqual([...j.named].sort(), [me, other].sort(), 'the dung is for the people of both parts');
    }
    if (F.patches && bare === null) bare = F.nutrients;
    for (const s of steps()) if (!Parts.leftOf(s.what.goal)) sown[s.who[0]] = F.patches ?? 0;
  }
  assert.ok(!steps().length, 'both parts are done');
  assert.strictEqual(F.stage, 'sown');
  assert.ok(dungs.length, 'the dung was asked for');
  for (const two of dungs)
    assert.ok(two.length === 2 && Math.abs(two[0].share + two[1].share - 1) < 1e-9, 'counted once over both parts');
  assert.ok(bare > 1.1, `ploughed after its dung (${bare})`);
}
