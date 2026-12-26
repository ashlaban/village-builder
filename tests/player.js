// @suite fast
// The player inhabits a pawn (VB-169): its queued commands go before the pawn's own logic, at the planner's four sites; left to itself the
// pawn does what any pawn would; with the automatic behaviour off it takes no work but still goes home at the end of work; a command
// refused when its turn comes is dropped with its reason; the player and its queue are saved with the run.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { WORK } = VB['sim/rules'],
  { QUEUE_MAX } = VB['sim/player'];
const { setAutoOff } = require('./lib/byhand.js')(VB);
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js'),
  { checkState } = require('./lib/invariants.js');
const { dropKind } = require('./lib/record.js');
// One village of three farms under a forest; household 0 is a farmer (pawn 0), his wife (1), a son and five daughters, the grown ones
// hoeing in spring. Seed 4: at most other seeds someone else is free and fetches the firewood before the farmer looks up (villages laid
// out by their land, the fields beside the houses; Kim, 12 Nov).
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
// noLand: no household starts a field or meadow project, so the grown ones are all at the hoeing (part 3)
const make = (hours = 0, noLand = false, seed = 4) => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed });
  if (noLand) st.makeFields = false;
  if (hours) Sim.advance(st, hours);
  return st;
};
const hash = (st) => sha(canon(kept(st)));
const hour = (st) => Sim.cal(st.t).hour;
const jobOf = (st, kind, hh = 0) =>
  [...st.jobs.values()].find((j) => j.kind === kind && j.owner.type === 'household' && j.owner.id === hh);
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const FARMER = 0,
  WIFE = 1;

// 1. Inhabited, left to itself and given no command, the pawn is indistinguishable: five game days hash as the run with no player, once
// the player and the event that records it are taken out.
{
  const plain = make(),
    played = make();
  assert.strictEqual(plain.player, null, 'no one plays a new run');
  assert.strictEqual(Sim.inhabit(played, FARMER), true);
  assert.deepStrictEqual(played.player, { pawn: FARMER, left: null, ended: null, last: null, days: [] });
  assert.deepStrictEqual(
    played.pawns[FARMER].control,
    { auto: true, queue: [], refused: null },
    'its controller (VB-1745)',
  );
  for (const st of [plain, played]) Sim.advance(st, 5 * Sim.DAY);
  sound(played, 'inhabited and left alone');
  const marks = (list) => list.filter((e) => e.kind === 'player');
  assert.strictEqual(marks(played.record).length, 1);
  assert.strictEqual(marks(Sim.recordOf(played, { pawn: FARMER, life: true })).length, 1);
  assert.strictEqual(marks(played.record)[0].text, 'Played by the player');
  dropKind(played, 'player');
  // a help refused is told only where the player is one of the two (sim/hands refused): a line of the record, not of behaviour
  dropKind(played, 'offerRefused');
  played.player = null;
  played.pawns[FARMER].control = undefined;
  played.controlled = undefined;
  played.queued = undefined;
  assert.strictEqual(hash(played), hash(plain), 'an inhabited pawn with no commands changes nothing in five days');
  assert.ok(typeof Sim.inhabit(plain, 9999) === 'string', 'only a living pawn is inhabited');
}

// 2. A queued work command is carried out before the planner's choice: nobody of the second farm fetches its firewood on this spring
// day, its farmer does when told (the first farm's son fetches its own in the night since the wood trip took its worth, sim/value).
{
  const plain = make(4.5),
    st = make(4.5);
  const H = st.households[1].holder,
    wood = jobOf(st, 'wood', 1),
    a = st.agents[H];
  assert.ok(wood && !wood.claims.length && a.job && a.job.kind === 'plow', 'the farmer hoes, and the firewood waits');
  Sim.advance(plain, 1);
  assert.strictEqual(jobOf(plain, 'wood', 1).claims.length, 0, 'the planner leaves the firewood');
  Sim.inhabit(st, H);
  // (the felling its head planned, sim/ways, of one trip more: the job is done with the load home)
  for (const t of VB['sim/steps'].householdTasks(st, 1, false)?.tasks || [])
    if (t.kind === 'wood') t.n = (t.got || 0) + 1;
  assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: H, verb: 'work', target: wood.key }), true);
  assert.strictEqual(Sim.controlOf(st, st.player.pawn).queue[0].source, 'player');
  assert.strictEqual(Sim.controlOf(st, st.player.pawn).queue[0].begun, null);
  Sim.advance(st, 0.1);
  assert.strictEqual(a.job, wood, 'the head of the queue is issued at the next step');
  assert.ok(
    Sim.controlOf(st, st.player.pawn).queue.length === 1 && Sim.controlOf(st, st.player.pawn).queue[0].begun !== null,
    'and stays the head while its act lasts',
  );
  sound(st, 'a command under way');
  // it lasts until the wood is home: the farmer is not given other work on the way
  let steps = 0;
  while (Sim.controlOf(st, st.player.pawn).queue.length && steps++ < 100) {
    assert.ok(a.job === wood, `on the firewood until it is done (${a.job && a.job.kind})`);
    Sim.advance(st, 0.1);
    if (st.jobs.get(wood.key) !== wood) break;
  }
  Sim.advance(st, 0.3);
  assert.ok(
    steps < 100 && st.jobs.get(wood.key) !== wood && !Sim.controlOf(st, st.player.pawn).queue.length,
    'the firewood is brought home, and the command is done',
  );
  assert.ok(
    a.job || !!a.homeward || a.inside,
    'left to itself again, the pawn does as the others: more work, or home at the end of it',
  );
}

// 3. Called off (sim/jobs, allot; VB-466): the woodpile falls low, the head's day is allotted anew at the full hour, and a son leaves the
// field for the woods while the farmer keeps hoeing (design.md section 7, More urgent work); told to hoe, the son stays.
{
  const plain = make(4.5, true),
    st = make(4.5, true),
    hoes = (s, id) => s.agents[id].job && s.agents[id].job.kind === 'plow';
  // a grown child at the hoeing (VB-1951: pawn 4 until the draws moved); VB-1771: it holds the wood as its duty, so the trip is its first
  // whoever else fits it (the rule's review may give it to another)
  const SON = plain.households[0].members.find((id) => id !== FARMER && id !== WIFE && hoes(plain, id)),
    a = st.agents[SON];
  const low = (st) => {
    const hh = st.households[0];
    VB['sim/steps'].giveDuty(st, st.plans.households.get(0), 'wood', SON);
    st.plans.households.get(0).woke = null; // no store has had it reviewed today
    // his brothers and sisters are ill, so the trip is his
    for (const id of hh.members) if (![FARMER, WIFE, SON].includes(id)) st.pawns[id].ill = { since: st.t };
    // the woodpile out and the grain plenty: the trip's worth (sim/value) above the hoeing's (food counts above warmth)
    VB['sim/stores'].put(st, hh, 'grain', 2000, { kind: 'harvest' }, { barley: 2000 });
    VB['sim/stores'].take(st, hh, 'wood', hh.goods.wood, 'burn');
    Sim.advance(st, 0.7); // past its step of the full hour's reviews (sim/plandays HOURLY)
  };
  assert.ok(SON !== undefined && hoes(st, SON), 'a grown child hoes');
  low(plain);
  assert.strictEqual(plain.agents[SON].job.kind, 'wood', 'unplayed, the son leaves the field for the woods');
  assert.strictEqual(plain.agents[FARMER].job.kind, 'plow', 'and the farmer keeps hoeing');
  const field = a.job;
  Sim.inhabit(st, SON);
  Sim.queue(st, st.player.pawn, { actor: SON, verb: 'work', target: field.key });
  Sim.advance(st, 0.3);
  assert.ok(a.job === field && a.leg && a.leg.kind === 'work' && hour(st) < 11, 'back at the hoeing before the hour');
  low(st);
  assert.ok(hour(st) > 11 && a.job === field, "the player's command is not left for more urgent work");
}

// 4. The call to cook (sim/jobs, allot: a task with a deadline today calls its hand; VB-466): the wife is called off the field at 14:00; on the player's command she stays, and the
// next cook is called.
{
  const hungry = (st) => {
    st.households[0].goods.meals = 0;
    Sim.advance(st, 0.7); // past its step of the full hour's reviews (sim/plandays HOURLY)
  };
  const plain = make(7.5),
    st = make(7.5),
    a = st.agents[WIFE];
  hungry(plain);
  assert.strictEqual(plain.agents[WIFE].job.kind, 'cook', 'unplayed, the wife is called to cook');
  const field = a.job;
  Sim.inhabit(st, WIFE);
  Sim.queue(st, st.player.pawn, { actor: WIFE, verb: 'work', target: field.key });
  hungry(st);
  assert.strictEqual(a.job, field, "the player's pawn is not called off to cook");
  const cook = jobOf(st, 'cook');
  assert.ok(cook && cook.claims.length === 1 && cook.claims[0] !== WIFE, 'another of the household is called');
}

// 5. With the automatic behaviour off the pawn takes no work in working hours, and still goes home at the end of work.
{
  const st = make(1),
    a = st.agents[FARMER],
    green = st.villages[0].center;
  Sim.inhabit(st, FARMER);
  assert.strictEqual(setAutoOff(st, st.player.pawn), true);
  Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'walkTo', target: green });
  while (hour(st) < WORK[1] - 0.2) {
    Sim.advance(st, 0.1);
    assert.strictEqual(a.job, null, `no job at ${hour(st).toFixed(1)}`);
  }
  assert.ok(
    !Sim.controlOf(st, st.player.pawn).queue.length && !a.inside && !a.path,
    'it walked to the green and stands there',
  );
  assert.ok(
    st.agents.some((b) => b.job),
    'while the others work',
  );
  Sim.advance(st, 0.3);
  assert.ok(!!a.homeward || a.inside, 'at the end of work it goes home'); // on its way, or home already (12 tiles an hour)
  Sim.advance(st, 1);
  assert.ok(a.inside, 'and is indoors by dark');
  sound(st, 'the automatic behaviour off');
}

// 6. A walk under way at the end of work is carried out, not cut off; then the pawn goes home, as needs have it.
{
  const st = make(WORK[1] - 6 - 0.2),
    a = st.agents[FARMER],
    far = 11 * st.w.COLS + 1; // the far corner of the map
  Sim.inhabit(st, FARMER);
  Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'walkTo', target: far });
  Sim.advance(st, 0.3);
  assert.ok(
    hour(st) > WORK[1] &&
      a.path &&
      !a.job &&
      !a.homeward &&
      !a.journey &&
      Sim.controlOf(st, st.player.pawn).queue.length === 1,
    'still walking after the end of work',
  );
  assert.ok(
    st.agents.every((b) => b === a || b.inside || !!b.homeward || b.load > 0),
    'while the others go home',
  );
  let steps = 0;
  while (a.path && steps++ < 200) Sim.advance(st, 0.1);
  assert.ok(Math.hypot(a.x - st.w.hx[far], a.y - st.w.hy[far]) < 1, 'it arrives where it was sent');
  Sim.advance(st, 0.1);
  assert.ok(!!a.homeward && !Sim.controlOf(st, st.player.pawn).queue.length, 'and then goes home');
}

// 7. A command is checked when its turn comes: one refused then is dropped with its reason, and the next is issued. The queue itself
// refuses a ninth command, an unknown verb and another pawn's command; a command can be taken off.
{
  const st = make(4.5),
    a = st.agents[FARMER];
  assert.ok(/there is no pawn -1/.test(Sim.queue(st, -1, { verb: 'goHome' })), 'no queue without a pawn');
  Sim.inhabit(st, FARMER);
  assert.strictEqual(
    Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'work', target: 'no-such-job' }),
    true,
    'not checked when queued',
  );
  assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'idle', args: { until: st.t + 1 } }), true);
  assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'goHome' }), true);
  const at = st.t;
  Sim.advance(st, 0.1);
  assert.strictEqual(Sim.controlOf(st, st.player.pawn).refused.verb, 'work');
  assert.ok(/there is no job/.test(Sim.controlOf(st, st.player.pawn).refused.why));
  assert.ok(Sim.controlOf(st, st.player.pawn).refused.t > at);
  assert.deepStrictEqual(
    Sim.controlOf(st, st.player.pawn).queue.map((c) => c.verb),
    ['idle', 'goHome'],
    'the refused command is dropped',
  );
  assert.ok(Sim.controlOf(st, st.player.pawn).queue[0].begun !== null && a.job === null, 'and the next is under way');
  sound(st, 'a refused command');
  assert.strictEqual(Sim.unqueue(st, st.player.pawn, 1), true);
  assert.deepStrictEqual(
    Sim.controlOf(st, st.player.pawn).queue.map((c) => c.verb),
    ['idle'],
  );
  assert.ok(typeof Sim.unqueue(st, st.player.pawn, 5) === 'string');
  Sim.advance(st, 0.5);
  assert.strictEqual(a.job, null, 'idling as told, in working hours');
  Sim.advance(st, 0.8);
  assert.ok(!Sim.controlOf(st, st.player.pawn).queue.length && a.job, 'until its time is up');
  while (Sim.controlOf(st, st.player.pawn).queue.length < QUEUE_MAX)
    assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'goHome' }), true);
  assert.ok(
    /full/.test(Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'goHome' })),
    'a ninth command is refused',
  );
  Sim.unqueue(st, st.player.pawn, 0);
  assert.ok(
    /no verb fly/.test(Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'fly' })),
    'an unknown verb is refused',
  );
  assert.ok(
    /no verb skip/.test(Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'skip', args: { hours: 1 } })),
    "time is not a pawn's to skip",
  );
  assert.ok(
    /is not pawn/.test(Sim.queue(st, st.player.pawn, { actor: WIFE, verb: 'goHome' })),
    "another pawn's command is refused",
  );
  assert.strictEqual(
    Sim.controlOf(st, st.player.pawn).queue.length,
    QUEUE_MAX - 1,
    'refusals leave the queue as it was',
  );
  // the player moves on: the pawn is its own again, and both are on record
  assert.strictEqual(Sim.inhabit(st, WIFE), true);
  assert.deepStrictEqual(
    Sim.recordOf(st, { pawn: FARMER, life: true })
      .filter((e) => e.kind === 'player')
      .map((e) => e.text),
    ['Played by the player', 'No longer played by the player'],
  );
  assert.strictEqual(st.pawns[FARMER].control, undefined, 'its controller ended with the play');
  assert.strictEqual(Sim.uninhabit(st), true);
  assert.strictEqual(st.player, null);
  assert.ok(typeof Sim.uninhabit(st) === 'string');
}

// 8. A save keeps the player, its queue and the command under way; the loaded run goes on as the saved one does.
{
  const st = make(4.5),
    H = st.households[1].holder; // the second farm's farmer, whose firewood waits (2. above)
  Sim.inhabit(st, H);
  setAutoOff(st, st.player.pawn);
  // a felling of one trip planned by hand (its head's own, sim/ways, went with the plan cleared), its job posted
  const wood0 = st.villages[0].wood.find((t) => st.w.trees[t] > 0);
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { wood: wood0, n: 1 }), true);
  for (let i = 0; i < 30 && !jobOf(st, 'wood', 1); i++) Sim.advance(st, 0.1);
  Sim.queue(st, st.player.pawn, { actor: H, verb: 'work', target: jobOf(st, 'wood', 1).key });
  Sim.queue(st, st.player.pawn, {
    actor: H,
    verb: 'walkTo',
    target: st.villages[0].center,
    args: { x: 300, y: 310 },
  });
  Sim.queue(st, st.player.pawn, { actor: H, verb: 'work', target: 'no-such-job' });
  Sim.advance(st, 0.1);
  const data = JSON.parse(JSON.stringify(Sim.save(st))),
    back = Sim.load(tinyWorld(rows), data);
  assert.strictEqual(canon(back.player), canon(st.player), 'the player comes back as saved');
  assert.strictEqual(canon(back.pawns[H].control), canon(st.pawns[H].control), 'and its controller');
  assert.strictEqual(
    back.agents[H].job,
    back.jobs.get(Sim.controlOf(st, st.player.pawn).queue[0].target),
    'on the job its command names',
  );
  for (const s of [st, back]) Sim.advance(s, Sim.DAY);
  assert.strictEqual(hash(back), hash(st), 'the loaded run and the saved one agree a day later');
  assert.ok(
    Sim.controlOf(st, st.player.pawn).refused && !Sim.controlOf(st, st.player.pawn).queue.length,
    'the queue ran out, its last command refused',
  );
  sound(back, 'loaded');
}
console.log(
  'player ok: an inhabited pawn left alone changes nothing in 5 days; queued work goes before the planner, looking up and the call to cook; ' +
    'automatic off takes no work and goes home; a walk outlasts the end of work; a refused command is dropped with its reason; saved and loaded',
);
