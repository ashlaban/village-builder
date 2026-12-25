// @suite fast
// The head's tasks in the household's plan (Kim, 3 Dec: the pawn and the player plan through one interface; the head's tasks are the
// household's plan, its own plan its own hours): the verb `plan` on a household body adds, hands, moves and removes tasks, checked as the
// head's; the work they carry is posted for a household planned by hand; the played head's feeder takes a household task named for it
// or for no one, and passes one named for another; the hour's housekeeping drops a task whose goal is gone.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const Steps = VB['sim/steps'];
const { GOALS } = VB['sim/kinds'];
const { DAY } = VB['sim/rules'];
const { tinyWorld } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const start = (scenario = 'solo') => {
  const st = Sim.seed(tinyWorld(rows), 7, scenario, null, scenario === 'solo' ? { hand: true } : undefined);
  st.naturalDeaths = false;
  const id = st.households[0].holder;
  Sim.inhabit(st, id);
  Sim.setAuto(st, id, false);
  assert.strictEqual(Sim.plan(st, id, 'sleep', { from: 21, until: 6 }), true);
  return st;
};
const hhOp = (st, actor, hid, op, args) =>
  Sim.command(st, {
    actor,
    verb: 'plan',
    target: { type: 'household', id: hid },
    args: { op, ...args },
    source: 'player',
  });
const woodTile = (st) => {
  const f = st.farmsteads[0];
  return st.villages[f.village].wood.find((t) => st.w.trees[t] >= 3);
};

// 1. The head adds a fell task to the household's plan: it is the household's, not its own plan's; its work is posted; the head's
// feeder takes it.
{
  const st = start(),
    id = st.player.pawn,
    hid = st.pawns[id].household,
    tile = woodTile(st);
  assert.strictEqual(hhOp(st, id, hid, 'add', { wood: tile, n: 2 }), true);
  const hp = Steps.householdTasks(st, hid);
  assert(
    hp && hp.tasks.length === 1 && hp.tasks[0].kind === 'wood' && hp.tasks[0].site === tile,
    'the household holds the task',
  );
  assert.strictEqual(hp.steps[0].author, 'pawn', 'authored through the verb');
  assert.strictEqual(Steps.pawnPlan(st, id).tasks.length, 0, "not the head's own plan's");
  assert.notStrictEqual(hhOp(st, id, hid, 'add', { wood: tile, n: 2 }), true, 'one fell task a tile');
  Sim.advance(st, 30);
  const fell = GOALS.wood.kinds,
    posted = [...st.jobs.values()].some((j) => fell.includes(j.kind) && j.owner && j.owner.id === hid),
    took =
      st.pawns[id].control.queue.some((c) => c.plan && c.plan.goal === 'wood') ||
      (st.agents[id].job && fell.includes(st.agents[id].job.kind));
  assert(posted || took, 'its work is posted for the household planned by hand');
  assert(took || Steps.householdTasks(st, hid) === null, 'the head works it (or it is done)');
  sound(st, 'a household task worked');
}

// 2. Only the head plans the household's tasks; a task handed to another cannot name a stranger; remove takes it out.
{
  const st = start('founders'),
    id = st.player.pawn,
    hid = st.pawns[id].household,
    other = st.pawns.find((p) => p.alive !== false && p.died === null && p.household !== hid),
    tile = woodTile(st);
  assert(other, 'a pawn of another household');
  assert.notStrictEqual(hhOp(st, other.id, hid, 'add', { wood: tile }), true, 'not its head: refused');
  assert.strictEqual(hhOp(st, id, hid, 'add', { wood: tile }), true);
  assert.notStrictEqual(hhOp(st, id, hid, 'hand', { i: 0, hand: other.id }), true, 'no member of the household');
  assert.strictEqual(hhOp(st, id, hid, 'hand', { i: 0, hand: id }), true);
  assert.deepStrictEqual(Steps.householdTasks(st, hid).steps[0].who, [id]);
  assert.strictEqual(hhOp(st, id, hid, 'remove', { i: 0 }), true);
  assert.strictEqual(Steps.householdTasks(st, hid), null, 'removed');
}

// 3. A household task named for another member is passed by the head's feeder, and its waits say whose it is.
{
  const st = start('founders'),
    id = st.player.pawn,
    hid = st.pawns[id].household,
    tile = woodTile(st),
    hh = st.households[hid];
  const q = hh.members.find((m) => m !== id && st.pawns[m].died === null);
  assert(q !== undefined, 'a second member');
  assert.strictEqual(hhOp(st, id, hid, 'add', { wood: tile, hand: q }), true);
  const C = VB['sim/controller'],
    next = C.nextOf(st, id);
  assert(!next || !(next.plan && next.plan.goal === 'wood'), "the head's feeder passes the task named for another");
  const w = C.waitsOf(st, id);
  assert.strictEqual(w.tasks.length, 1, "a head's tasks are its household's");
  assert.strictEqual(w.tasks[0].why, 'refused', `whose it is: ${JSON.stringify(w.tasks[0])}`);
  Sim.advance(st, 2);
  const fell = GOALS.wood.kinds,
    j = [...st.jobs.values()].find((x) => fell.includes(x.kind) && x.owner && x.owner.id === hid);
  assert.strictEqual(
    Steps.householdTasks(st, hid).steps[0].by,
    Math.floor(st.t / DAY),
    'dated by the hours of its hand',
  );
  assert(j, 'its work is posted');
  assert.deepStrictEqual(j.named, [q], `named for the member: ${JSON.stringify([j.key, j.named, q])}`);
  sound(st, 'a task named for a member');
}

// 4. The step of a project of the household's, named for a member by a task, is open to the whole household again once the task is removed.
{
  const st = start('founders'),
    id = st.player.pawn,
    hid = st.pawns[id].household,
    hh = st.households[hid],
    q = hh.members.find((m) => m !== id && st.pawns[m].died === null),
    house = st.farmsteads[hh.farmstead].house;
  VB['sim/projectplans'].makeProject(st, 'household', hid, {
    what: 'tarpit',
    small: true,
    steps: [{ kind: 'tarpit', place: house + 2, hours: 200, wood: 0 }],
  });
  Sim.advance(st, 2);
  const j = [...st.jobs.values()].find((x) => x.kind === 'tarpit' && x.owner.id === hid);
  assert(j && j.named === undefined, 'the step posted, named for nobody');
  assert.strictEqual(hhOp(st, id, hid, 'add', { key: j.key, hand: q }), true);
  Sim.advance(st, 1.1);
  assert.deepStrictEqual(j.named, [q], 'named by the task');
  assert.strictEqual(hhOp(st, id, hid, 'remove', { i: 0 }), true);
  Sim.advance(st, 1.1);
  assert(st.jobs.get(j.key) === j && j.named === undefined, `open to all again: ${JSON.stringify(j.named)}`);
  sound(st, 'the task that named a hand removed');
}
console.log('householdtasks ok');
