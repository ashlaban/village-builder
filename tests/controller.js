// @suite fast
// A controller per pawn (VB-1745; docs/plans/four-scales/README.md, section 4, the path's step 2): an empty controller on every pawn
// (automatic on, nothing queued) runs to the same state as none, but for the controller records; two pawns with automatic behaviour off
// at once are both left alone by the planner; any pawn's queue runs, from the index of the queues that hold a command; the verbs refuse
// what is not the pawn's; a death ends the controller; a save keeps them.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { QUEUE_MAX, controlOf } = VB['sim/controller'];
const { clearKept } = require('./lib/byhand.js')(VB);
const { issue } = VB['sim/commands'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const make = (hours = 0) => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  if (hours) Sim.advance(st, hours);
  return st;
};
const hash = (st) => sha(canon(kept(st)));
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const own = (st, id, verb, args) => issue(st, { actor: id, verb, target: null, args, source: 'pawn' });
const unctl = (st) => {
  for (const p of st.pawns) p.control = undefined;
  st.controlled = undefined;
  st.queued = undefined;
};

// 1. An empty controller on every living pawn changes nothing: ten days hash as the run with none, once the records are taken out.
{
  const plain = make(),
    ctl = make();
  for (const id of ctl.living) assert.strictEqual(own(ctl, id, 'auto', { on: true }), true);
  assert.deepStrictEqual(
    ctl.controlled,
    [...ctl.living].sort((x, y) => x - y),
    'every living pawn has one',
  );
  assert.deepStrictEqual(ctl.queued, [], 'and nothing is queued');
  for (const st of [plain, ctl]) Sim.advance(st, 10 * Sim.DAY);
  sound(ctl, 'an empty controller on every pawn');
  unctl(ctl);
  assert.strictEqual(hash(ctl), hash(plain), 'an empty controller on every pawn changes nothing in ten days');
}

// 2. Two pawns with automatic behaviour off at once, neither played: the planner leaves both alone through a working day, while their
// household's others work; each is given a walk queued, and both walks run from the index.
{
  const st = make(4.5),
    hh = st.households[0],
    [a, b] = hh.members.filter((id) => st.pawns[id].alive).slice(0, 2);
  for (const id of [a, b]) {
    VB['sim/agents'].release(st, st.agents[id]);
    const had = st.plans.pawns.has(id);
    assert.strictEqual(own(st, id, 'auto', { on: false }), true);
    clearKept(st, id, had);
  }
  assert.strictEqual(st.player, null, 'no pawn is played');
  let took = 0,
    others = 0;
  for (let n = 0; n < 80; n++) {
    Sim.advance(st, 0.1);
    for (const id of [a, b]) if (st.agents[id].job) took++;
    others += hh.members.filter((id) => id !== a && id !== b && st.agents[id] && st.agents[id].job).length;
  }
  assert.strictEqual(took, 0, 'neither takes work of the planner');
  assert.ok(others > 0, 'the others of the household work as before');
  sound(st, 'two with automatic off');
  const to = st.villages[0].center;
  for (const id of [a, b]) assert.strictEqual(own(st, id, 'queue', { cmd: { verb: 'walkTo', target: to } }), true);
  assert.deepStrictEqual(
    st.queued,
    [a, b].sort((x, y) => x - y),
    'both queues in the index',
  );
  assert.strictEqual(controlOf(st, a).queue[0].source, 'pawn', 'the command keeps who queued it');
  Sim.advance(st, 0.1);
  for (const id of [a, b])
    assert.ok(controlOf(st, id).queue[0].begun !== null && st.agents[id].path, `pawn ${id} walks as queued`);
  for (let n = 0; n < 100 && st.queued.length; n++) Sim.advance(st, 0.1);
  assert.deepStrictEqual(st.queued, [], 'the walks done, the index is empty');
  for (const id of [a, b])
    assert.ok(!controlOf(st, id).queue.length && !controlOf(st, id).auto, 'the switch stays off');
  sound(st, 'two queues run');
  // a save keeps the controllers and the index
  const back = Sim.load(tinyWorld(rows), JSON.parse(JSON.stringify(Sim.save(st))));
  assert.strictEqual(canon(back.pawns[a].control), canon(st.pawns[a].control), 'a controller comes back as saved');
  assert.deepStrictEqual(back.controlled, st.controlled);
  for (const s of [st, back]) Sim.advance(s, Sim.DAY);
  assert.strictEqual(hash(back), hash(st), 'the loaded run and the saved one agree a day later');
}

// 3. The verbs: the pawn's own, and checked; a death ends the controller and takes it out of the index.
{
  const st = make(4.5),
    id = st.households[0].holder;
  assert.ok(/on or off/.test(own(st, id, 'auto', { on: 'yes' })), 'auto takes a boolean');
  assert.ok(/no verb fly/.test(own(st, id, 'queue', { cmd: { verb: 'fly' } })), 'an unknown verb is not queued');
  assert.ok(/no verb queue/.test(own(st, id, 'queue', { cmd: { verb: 'queue' } })), 'nor a controller verb');
  assert.ok(
    /no verb skip/.test(own(st, id, 'queue', { cmd: { verb: 'skip', args: { hours: 1 } } })),
    "nor the world's",
  );
  assert.ok(/no command 0/.test(own(st, id, 'unqueue', { i: 0 })), 'an empty queue has nothing to take off');
  assert.strictEqual(st.pawns[id].control, undefined, 'refusals make no controller');
  for (let n = 0; n < QUEUE_MAX; n++)
    assert.strictEqual(own(st, id, 'queue', { cmd: { verb: 'idle', args: { until: st.t + 1 } } }), true);
  assert.ok(/full/.test(own(st, id, 'queue', { cmd: { verb: 'goHome' } })), 'the queue holds QUEUE_MAX');
  assert.strictEqual(own(st, id, 'unqueue', { i: QUEUE_MAX - 1 }), true);
  assert.strictEqual(controlOf(st, id).queue.length, QUEUE_MAX - 1);
  sound(st, 'a queue filled');
  VB['sim/lifecycle'].killPawn(st, id);
  assert.ok(
    st.pawns[id].control === undefined && !st.controlled.includes(id) && !st.queued.includes(id),
    'ended at its death',
  );
  assert.ok(
    /not a living pawn/.test(String(own(st, id, 'auto', { on: false }))),
    'a dead pawn has no controller to switch',
  );
  sound(st, 'its pawn dead');
  // played, a pawn's controller starts fresh, and the player's leaving ends it (VB-1745 review, F2)
  const b = st.households[0].members.find((m) => st.pawns[m].alive && m !== id);
  const hadB = st.plans.pawns.has(b);
  own(st, b, 'auto', { on: false });
  clearKept(st, b, hadB);
  own(st, b, 'queue', { cmd: { verb: 'goHome' } });
  assert.strictEqual(Sim.inhabit(st, b), true);
  assert.deepStrictEqual(
    st.pawns[b].control,
    { auto: true, queue: [], refused: null },
    'inhabited, its controller starts fresh',
  );
  assert.strictEqual(Sim.setAuto(st, st.player.pawn, false), true);
  assert.strictEqual(Sim.uninhabit(st), true);
  assert.strictEqual(st.pawns[b].control, undefined, 'left, its controller ends: its own logic again');
  // the played pawn dead (F4): no controller, so the switch reads on and cannot be set until the player goes on as another
  Sim.inhabit(st, b);
  Sim.setAuto(st, st.player.pawn, false);
  VB['sim/lifecycle'].killPawn(st, b);
  assert.strictEqual(st.player.pawn, b, 'the player keeps its dead pawn');
  assert.ok(controlOf(st, b).auto && !controlOf(st, b).queue.length, 'its switch reads on, nothing queued');
  assert.ok(
    /not a living pawn/.test(String(Sim.setAuto(st, st.player.pawn, true))),
    'the switch of a dead pawn is refused',
  );
  sound(st, 'the played pawn dead');
}
// 3. VB-2090: the played head's plan is the household's. With automatic planning off, a task naming its wife is posted for her alone
// within the hour, she takes it at her next free hour and nobody else does, and the head passes it; an unnamed task goes to the free
// member of the best fit; an empty plan posts no sowing, reaping, hay or firewood of the household's in a game week, which the same seed
// posts with it on. The tiny village's farmer, its head, at the first spring morning.
{
  const FIELD = ['sow', 'reap', 'hay', 'firewood', 'cutpile', 'plow', 'mow', 'wood'];
  const week = (auto) => {
    const st = make(3),
      hh = st.households[0],
      seen = new Set();
    Sim.inhabit(st, hh.holder);
    const had = st.plans.pawns.has(hh.holder);
    Sim.setAuto(st, hh.holder, auto);
    if (!auto) clearKept(st, hh.holder, had);
    for (let n = 0; n < 4 * 24; n++) {
      Sim.advance(st, 1);
      for (const j of st.jobsBy.get('household:0') || []) if (FIELD.includes(j.kind)) seen.add(j.kind);
    }
    return { st, hh, seen };
  };
  const off = week(false),
    on = week(true);
  assert.ok(VB['sim/steps'].byHand(off.st, 0) && !VB['sim/steps'].byHand(on.st, 0), 'by hand only with it off');
  assert.deepStrictEqual(
    [...off.seen].filter((k) => k !== 'plow' && k !== 'wood'),
    [],
    'an empty plan posts none of the field work in a week',
  );
  assert.ok(
    on.seen.has('plow') && on.seen.has('firewood'),
    `with it on the household's rules post them: ${[...on.seen]}`,
  );
  // named and unnamed, on a fresh state: the head's own sowing first, its wife's ploughing, and a sowing for whoever fits best
  const st = make(3),
    hh = st.households[2], // a farm whose first day ploughs two of its three fields
    head = hh.holder;
  Sim.inhabit(st, head);
  const had = st.plans.pawns.has(head);
  Sim.setAuto(st, head, false);
  clearKept(st, head, had);
  Sim.advance(st, 24);
  const f = st.farmsteads[hh.farmstead],
    tile = (stage) => f.fields.filter((fd) => fd.stage === stage).map((fd) => fd.tile);
  // three fields to sow: how many the first day sowed is the morning allotment's
  for (const fd of f.fields)
    if (tile('stubble').length < 3 && fd.stage !== 'stubble') Object.assign(fd, { stage: 'stubble', sown: null });
  // and none of them begun: the first day's hoeing is taken down
  for (const j of [...st.jobsBy.get(`household:${hh.id}`)]) if (j.kind === 'plow') VB['sim/agents'].dropJob(st, j);
  for (const fd of f.fields) delete fd.patches;
  const [mine, free, stub] = tile('stubble');
  const wife = hh.members.find((id) => id !== head && st.pawns[id].sex === 'f' && st.pawns[id].role !== 'child');
  assert.ok(
    mine !== undefined && free !== undefined && stub !== undefined && wife !== undefined,
    'three fields to sow, a wife',
  );
  assert.match(String(Sim.plan(st, head, 'add', { plant: stub, hand: 99 })), /no living member/);
  assert.match(String(Sim.plan(st, wife, 'add', { plant: stub, hand: head })), /only the household's head/);
  assert.strictEqual(Sim.plan(st, head, 'add', { plant: mine, hand: head }), true);
  assert.strictEqual(Sim.plan(st, head, 'add', { plant: stub, hand: wife }), true);
  assert.strictEqual(Sim.plan(st, head, 'add', { plant: free }), true);
  {
    // the op hand (Kim, 2 Dec, from the plan strip): a task given anew, or to none; on a copy, the run below unchanged
    const c = structuredClone(st),
      who = (i) => VB['sim/steps'].taskPlan(c, head).steps[i].who;
    assert.match(String(Sim.plan(c, head, 'hand', { i: 9, hand: wife })), /no task 9/);
    assert.match(String(Sim.plan(c, wife, 'hand', { i: 0, hand: head })), /no task 0|only the household's head/);
    assert.strictEqual(Sim.plan(c, head, 'hand', { i: 2, hand: wife }), true);
    assert.deepStrictEqual(who(2), [wife], 'given to the wife');
    assert.strictEqual(Sim.plan(c, head, 'hand', { i: 1, hand: null }), true);
    assert.deepStrictEqual(who(1), [], 'given to none');
    // given to several (Kim, 2 Dec): they work it together, and its estimate is shortened by their hands
    const hours = () => Sim.agenda(c, head).plan[1].hours.mid,
      alone = (Sim.plan(c, head, 'hand', { i: 1, hand: head }), hours());
    assert.match(String(Sim.plan(c, head, 'hand', { i: 1, hand: [wife, wife] })), /named twice/);
    assert.strictEqual(Sim.plan(c, head, 'hand', { i: 1, hand: [head, wife] }), true);
    assert.deepStrictEqual(who(1), [head, wife], 'given to two');
    assert.ok(hours() < alone * 0.8, `two hands shorten it: ${hours().toFixed(1)} h against ${alone.toFixed(1)} alone`);
    // given to the wife alone, it is laid apart from the head's own days, where her list of the household's day puts it, else after
    // that list (Kim, 3 Dec: one timetable; sim/ahead layAway)
    Sim.plan(c, head, 'hand', { i: 1, hand: wife });
    const e = Sim.agenda(c, head).plan[1],
      row = Sim.strip(c, { type: 'household', id: hh.id }, 'today', head).rows.find((r) => r.id === wife),
      L = row && row.list ? row.list.entries.filter((x) => !x.side) : [],
      hers = L.find((x) => x.key === e.key),
      from = hers ? hers.start.mid : L.length ? L[L.length - 1].end.mid : 0,
      at = VB['sim/ahead'].past(c.t, from, VB['sim/steps'].taskPlan(c, head).sleep);
    // she is at another field now, which her day has put off for this one: she ends her day there, and this one waits for the next morning
    // (Kim, 28 Dec: no pawn at two tasks at once; the case below has them take it so)
    const [open, close] = VB['sim/rules'].WORK,
      other = c.agents[wife].job && c.agents[wife].job.key !== e.key,
      day = (Math.floor(c.t / 24) + 1) * 24;
    if (other)
      assert.ok(
        e.starts >= day + open && e.starts < day + close,
        `her task waits for the morning: ${e.starts} on ${c.t}`,
      );
    else
      assert.ok(
        Math.abs(e.starts - at) < 1e-6,
        `the wife's task begins where her day leaves her (${e.starts} vs ${at})`,
      );
  }
  {
    // the ploughing given to the wife and another grown member: both take it, nobody else does
    const c = structuredClone(st),
      two = [wife, hh.members.find((id) => id !== head && id !== wife && c.pawns[id].age >= 14)];
    assert.ok(two[1] !== undefined, 'another grown member');
    assert.strictEqual(Sim.plan(c, head, 'hand', { i: 1, hand: two }), true);
    const took = new Set();
    // into the next morning: a hand first ends its day at the field it has begun
    for (let n = 0; n < 240; n++) {
      Sim.advance(c, 0.1);
      for (const id of hh.members) if (c.agents[id] && c.agents[id].job && c.agents[id].job.site === stub) took.add(id);
    }
    assert.deepStrictEqual([...took].sort(), [...two].sort(), `the two take the ploughing: ${[...took]}`);
  }
  const who = new Map(),
    firstAt = new Map(),
    at = (t) => [...st.jobsBy.get(`household:${hh.id}`)].find((j) => j.site === t);
  let firstWife = null,
    ranked = null,
    given = null;
  for (let n = 0; n < 120; n++) {
    Sim.advance(st, 0.1);
    const j = at(free);
    if (j && !ranked) {
      // the free members' fits for the unnamed sowing as it is posted (no task in hand, or this one taken at once, and hours of their levy left: a levied member
      // past it is on its own hours, VB-1762), the allotment's score, best first
      const c = Sim.cal(st.t),
        L = VB['sim/levies'];
      const levyLeft = (p) => !L.levied(st, hh, p) || L.capacity(st, hh, p, c) > 1e-9;
      ranked = hh.members
        .filter(
          (id) =>
            id !== head && st.agents[id] && [null, undefined, j].includes(st.agents[id].job) && levyLeft(st.pawns[id]),
        )
        .map((id) => [VB['sim/fit'].score(st, st.pawns[id], j, c, new Map()) ?? -1, id])
        .sort((x, y) => y[0] - x[0] || x[1] - y[1]);
    }
    const day = st.plans.households.get(hh.id).day;
    if (j && given === null) {
      const first = hh.members.filter((id) => day.lists[id] && day.lists[id][0] === j.key && day.hours[id][0] > 0);
      if (first.length) given = first; // a field's hoeing and sowing is work for several
    }
    for (const id of hh.members) {
      const a = st.agents[id];
      if (a && a.job && a.job.owner.type === 'household' && [mine, free, stub].includes(a.job.site)) {
        if (!who.has(a.job.site)) who.set(a.job.site, new Set());
        who.get(a.job.site).add(id);
        if (a.job.site === free && !firstAt.has(id)) firstAt.set(id, n);
        if (a.job.site === stub && firstWife === null) firstWife = n / 10;
      }
    }
  }
  assert.strictEqual(at(stub) && at(stub).named && at(stub).named[0], wife, "the ploughing is posted as the wife's");
  assert.deepStrictEqual([...(who.get(stub) || [])], [wife], 'she takes it and nobody else does');
  assert.ok(firstWife !== null && firstWife <= 2, `at her next free hour (${firstWife} h)`);
  assert.deepStrictEqual([...(who.get(mine) || [])], [head], "the head's own sowing is its own");
  // a free member takes it too, at the same step as the head or before (Kim, 4 Dec: work arriving in the day fills free hours; when the
  // head's own sowing ends first is the other households' play too)
  const firstFree = Math.min(...[...firstAt].filter(([id]) => id !== head).map(([, n]) => n)),
    takers = [...firstAt.keys()].filter((id) => id !== head && firstAt.get(id) === firstFree);
  assert.ok(takers.length, `the unnamed sowing taken by a free member: ${[...firstAt]}`);
  // the allotment gives its work first to the free member of the best fit, who takes it (another may join where hours are left)
  // the household's day gives its work first to the free member of the best fit; a member may still keep its levied hours for itself
  // (sim/levies takes, VB-1762), and the next free member takes it
  assert.ok(
    given && given.includes(ranked[0][1]),
    `the day gives it to the best fit: ${given}, ${JSON.stringify(ranked)}`,
  );
  // the member given it takes it (another, its own task done, may take it before: no member looks for work, the day calls; Kim, 11 Dec)
  assert.ok(firstAt.has(ranked[0][1]), `the member given it takes it: ${JSON.stringify([...firstAt])}`);
  assert.match(JSON.stringify(Sim.waits(st, head)), /'s to do/, "the head passes its wife's task");
  sound(st, 'planned by hand');
  // the named hand dies (review F1): her task is taken back by the household's plan, named for nobody, and no job of it names her
  const st2 = make(3),
    hh2 = st2.households[0],
    head2 = hh2.holder;
  Sim.inhabit(st2, head2);
  const had2 = st2.plans.pawns.has(head2);
  Sim.setAuto(st2, head2, false);
  clearKept(st2, head2, had2);
  Sim.advance(st2, 24);
  const stub2 = st2.farmsteads[hh2.farmstead].fields.find((fd) => fd.stage === 'stubble').tile;
  const wife2 = hh2.members.find((id) => id !== head2 && st2.pawns[id].sex === 'f' && st2.pawns[id].role !== 'child');
  assert.strictEqual(Sim.plan(st2, head2, 'add', { plant: stub2, hand: wife2 }), true);
  Sim.advance(st2, 1);
  VB['sim/lifecycle'].killPawn(st2, wife2);
  Sim.advance(st2, 72);
  for (const j of st2.jobs.values()) assert.ok(!(j.named || []).includes(wife2), `job ${j.key} names the dead wife`);
  sound(st2, 'its named hand dead');
}
console.log(
  `controller ok: an empty controller on every pawn changes nothing in 10 days; two with automatic off left alone and their ` +
    `queues run from the index; refusals make no controller; ended at a death; saved and loaded; by hand, a named task its hand's alone`,
);
