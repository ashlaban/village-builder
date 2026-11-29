// @suite integration
// Dated steps of the days ahead (VB-1772; design.md section 7, Plans at four scales: The days ahead; How a step becomes work;
// Replanning): a step with a `from` and a `by` for a windowed kind (plowing, sowing, reaping, hauling), written by the head's default
// author when the window opens or placed through the verb plan's op `dated`; at the head's review one its hands cannot finish by the
// window's end at the low end of the head's range is given further members, then asks hands of the neighbours (sim/hands datedHelp);
// the household's days ahead are its dated steps, its leave granted and its levies' named days, three days binding, six shown. On a
// small constructed state: three farms on open ground, a ripe field of barley at the first days of spring.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  D = VB['sim/day'],
  Steps = VB['sim/steps'],
  Hands = VB['sim/hands'];
const { issue } = VB['sim/commands'],
  { emit } = VB['sim/events'],
  { DAY } = VB['sim/rules'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const make = () => {
  const s = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  s.makeFields = false;
  s.naturalDeaths = false;
  for (const fd of s.farmsteads[s.households[0].farmstead].fields)
    Object.assign(fd, { crop: 'barley', stage: 'ripe', sown: 0 });
  return s;
};
const st = make();
Sim.advance(st, 4.5);
const hh = st.households[0],
  plan = st.plans.households.get(0),
  c = () => Sim.cal(st.t),
  day = () => Math.floor(st.t / DAY);
const reaps = () => [...(st.jobsBy.get('household:0') || [])].filter((j) => j.kind === 'reap');
const review = () => emit(st, 'planReviewed', { plan, c: c(), why: 'day' });
const dated = () => plan.ahead.filter((s) => s.what.dated !== undefined);
const listed = (id, kind) =>
  (plan.day.lists[id] || []).some(
    (k, i) =>
      st.jobs.has(k) && st.jobs.get(k).kind === kind && (plan.day.fits[id][i] === null || plan.day.fits[id][i] > 0),
  );
assert.strictEqual(reaps().length, 3, 'three fields to reap');

// 1. A window open: the default author's dated step, from today by the window's end, its tasks the household's open reaping.
{
  review();
  const s = Steps.datedOf(plan, 'reap');
  assert.ok(
    s && s.author === 'custom' && s.from <= day() && s.by >= day() && Number.isInteger(s.by),
    `the reaping's step: ${JSON.stringify(s)}`,
  );
  assert.deepStrictEqual(s.why, { custom: 'window' });
  assert.strictEqual(dated().filter((x) => x.what.dated === 'reap').length, 1, 'one a kind');
  review();
  assert.strictEqual(dated().filter((x) => x.what.dated === 'reap').length, 1, 'a review writes none twice');
  assert.deepStrictEqual(checkState(st), [], 'invariants');
}

// 2. The reaping too long for its hands by the window's end: at the review further members are given to it, the best rate first, and
// still short at the low end of the head's range the step is at risk, the morning asking the neighbours for the rest (datedHelp).
{
  for (const j of reaps()) j.hours = 3000;
  VB['sim/work'].reckonAll(st); // their ends anew
  D.allot(st, hh, c());
  // the day sends every member to the reaping; one it had kept at other work (its hours at the reaping none) is a further hand
  const m = hh.members[hh.members.length - 1],
    L = plan.day.lists[m];
  for (let i = 0; i < L.length; i++) if (st.jobs.get(L[i]).kind === 'reap') plan.day.hours[m][i] = 0; // lint-allow: test a day's hours laid on by hand
  const n = VB.count.datedHand;
  review();
  const s = Steps.datedOf(plan, 'reap');
  assert.ok(VB.count.datedHand > n && s.who.includes(m), `the member kept at other work given (${s.who})`);
  assert.ok(
    hh.members.every((id) => id === m || !s.who.includes(id)),
    'none at the reaping already given',
  );
  for (const id of s.who) assert.ok(hh.members.includes(id) && st.pawns[id].died === null, 'a living member');
  assert.ok(s.state === 'at-risk' && s.risk.short > 0, `at risk: ${JSON.stringify(s.risk)}`);
  assert.ok(Hands.datedHelp(st, plan) > 0, 'hands asked of the neighbours');
  const f = VB.count.datedFirst;
  D.allot(st, hh, c());
  assert.ok(
    s.who.every((id) => listed(id, 'reap')),
    'each further hand has the reaping in its day',
  );
  assert.ok(VB.count.datedFirst > f, 'put after the best hand, counted');
  assert.deepStrictEqual(checkState(st), [], 'invariants');
}

// 3. The verb plan's op `dated`: its checks, an authored step in place of the rule's, its tasks out of the day until its `from` day.
{
  const head = hh.holder,
    op = (args, actor = head) =>
      issue(st, {
        actor,
        verb: 'plan',
        target: { kind: 'household', id: 0 },
        args: { op: 'dated', ...args },
        source: 'player',
      });
  assert.match(String(op({ kind: 'wood', from: day(), by: day() + 2 })), /kind with a window/);
  assert.match(String(op({ kind: 'reap', from: day() + 2, by: day() })), /day from and a day by/);
  assert.match(String(op({ kind: 'reap', from: day() - 3, by: day() - 1 })), /past/);
  assert.match(
    String(op({ kind: 'reap', from: day(), by: day() + 2, who: [st.households[1].members[0]] })),
    /not a living member/,
  );
  assert.strictEqual(op({ kind: 'reap', from: day() + 1, by: day() + 5, kept: true }), true, 'the head places one');
  const s = Steps.datedOf(plan, 'reap');
  assert.ok(s.author === 'pawn' && s.kept && s.from === day() + 1 && s.why === null, `authored: ${JSON.stringify(s)}`);
  assert.strictEqual(dated().filter((x) => x.what.dated === 'reap').length, 1, "in place of the rule's");
  D.allot(st, hh, c());
  assert.ok(!hh.members.some((id) => listed(id, 'reap')), 'nothing reaped before its from day');
  const n = VB.count.datedHand;
  review();
  assert.ok(
    Steps.datedOf(plan, 'reap') === s && VB.count.datedHand === n,
    'the review keeps it, and gives a kept step no hands',
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants');
}

// 4. The days ahead and the decision point `dated`: the dated steps and the leave granted, binding within three days, shown for six.
{
  const m = hh.members.find((id) => id !== hh.holder),
    d = day();
  plan.grants = {
    season: {},
    dated: [
      [m, d + 1, 1, (d + 1) * DAY, null, -1],
      [m, d + 4, 1, (d + 4) * DAY, null, -1],
      [m, d + 7, 1, (d + 7) * DAY, null, -1],
    ],
  }; // lint-allow: test a head's grants laid on by hand
  const A = D.daysAhead(st, hh),
    leave = A.filter((x) => x.what === 'leave');
  assert.deepStrictEqual(
    leave.map((x) => [x.from, x.binds]),
    [
      [d + 1, true],
      [d + 4, false],
    ],
    `six days shown, three binding: ${JSON.stringify(A)}`,
  );
  assert.ok(
    A.some((x) => x.what === 'dated' && x.kind === 'reap' && x.from === d + 1 && x.binds),
    'the dated step',
  );
  for (let i = 1; i < A.length; i++) assert.ok(A[i - 1].from <= A[i].from, 'the earliest first');
  const pt = Sim.decisions(st, hh.holder).find((x) => x.point === 'dated' && x.body.id === 0);
  assert.ok(
    pt && pt.steps.length && pt.grants.length === 2 && pt.deadline === plan.nextReview,
    `the point dated: ${JSON.stringify(pt)}`,
  );
  delete plan.grants;
}

// 5. Off, no dated step is written; saved and loaded with the plan; no random draw.
{
  const back = Sim.load(tinyWorld(rows), JSON.parse(JSON.stringify(Sim.save(st))));
  assert.strictEqual(
    canon(back.plans.households.get(0).ahead),
    canon(plan.ahead),
    'the dated steps come back as saved',
  );
  assert.strictEqual(sha(canon(kept(back))), sha(canon(kept(st))), 'the loaded state is the saved one');
  D.SWITCH.dated = false;
  const off = make();
  Sim.advance(off, 4.5);
  D.SWITCH.dated = true;
  assert.ok(!off.plans.households.get(0).ahead.some((x) => x.what.dated !== undefined), 'off: none written');
}
console.log(
  `dated ok (VB-1772): the reaping's step written at its window, ${Steps.datedOf(plan, 'reap') ? 'placed by the head' : '-'}; further hands and the neighbours' ask when short; six days shown, three binding`,
);
