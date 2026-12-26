// @suite fast
// Sleep for the played pawn (VB-1643; sim/sleep, sim/player): the hours it owes rise awake and fall asleep; the verb `sleep` sends it home
// until its hour, and the queue goes on after it; a night worked is felt in mood by SLEEP.mood; health is touched only once a whole night
// or more is owed; a save keeps the hours owed. On the tiny village of tests/player.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { WORK, TICKS } = VB['sim/rules'];
const { SLEEP, AWAKE, tiredMood, tiredHealth } = VB['sim/sleep'],
  Mood = VB['sim/mood'],
  { ate } = VB['sim/hunger'],
  { rationOf } = VB['sim/ages'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { canon } = require('./lib/canon.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const make = (hours = 0) => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.naturalDeaths = false;
  if (hours) Sim.advance(st, hours);
  return st;
};
const hour = (st) => Sim.cal(st.t).hour;
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
// The farmer's hours reckoned now: every pawn's, the played one's as any, are reckoned once an hour (VB-1776), and a check reads them between.
const reckoned = (st) => (VB['sim/sleepers'].reckon(st, FARMER), st.pawns[FARMER].sleep);
const near = (x, y, what) => assert.ok(Math.abs(x - y) < 1e-6, `${what}: ${x} against ${y}`);
const until = (st, h) => {
  while (Math.abs(hour(st) - h) > 1e-6) Sim.advance(st, 0.1);
};
const FARMER = 0;

// 1. The hours owed rise awake and fall asleep: at work in the day, each hour owes AWAKE; indoors at home at night, each pays one.
{
  const st = make(1),
    a = st.agents[FARMER];
  Sim.inhabit(st, FARMER);
  assert.deepStrictEqual(Sim.sleepOf(st), { owed: 0, asleep: false, mood: 0, health: 0 });
  VB['sim/player'].playerStep(st);
  VB['sim/player'].playerStep(st);
  assert.strictEqual(st.pawns[FARMER].sleep.owed, 0, 'reckoned once a step, however often the queue is stepped');
  Sim.advance(st, 1);
  const at9 = st.pawns[FARMER].sleep.owed;
  near(at9, AWAKE, 'an hour awake owes need / (24 - need)');
  near(AWAKE, 0.5, 'need 8: half an hour');
  until(st, WORK[1] - 1);
  assert.ok(!a.inside && st.pawns[FARMER].sleep.owed > at9, 'awake through the day, more is owed');
  until(st, 21);
  assert.ok(a.inside && st.pawns[FARMER].sleep.asleep, 'home at dark, it sleeps');
  const at21 = st.pawns[FARMER].sleep.owed;
  Sim.advance(st, 1);
  near(st.pawns[FARMER].sleep.owed, Math.max(0, at21 - 1), 'an hour asleep pays one');
  until(st, 5);
  assert.strictEqual(st.pawns[FARMER].sleep.owed, 0, 'a night pays an ordinary day off, never under 0');
  assert.strictEqual(
    Mood.of(st, FARMER).mods.some((m) => m.key === 'tired'),
    false,
    'an ordinary day is not tiring',
  );
  sound(st, 'an ordinary day and night');
}

// 2. The verb: at work in the morning, sleep for two hours leaves the job, goes home and sleeps; refused with its reasons; sleep until
// the start of work, at night, then a walk: the walk begins when the sleep ends.
{
  const st = make(3),
    a = st.agents[FARMER];
  Sim.inhabit(st, FARMER);
  assert.ok(a.job, 'the farmer works');
  st.pawns[FARMER].sleep.owed = 10;
  assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'sleep', args: { hours: 2 } }), true);
  Sim.advance(st, 0.1);
  assert.ok(!a.job && Sim.controlOf(st, st.player.pawn).queue[0].begun !== null, 'it leaves the job in hand');
  let steps = 0;
  while (a.path && steps++ < 100) Sim.advance(st, 0.1);
  Sim.advance(st, 0.1);
  assert.ok(
    reckoned(st).asleep && Sim.controlOf(st, st.player.pawn).queue.length === 1,
    'home, it sleeps under the verb',
  );
  const was = reckoned(st).owed;
  Sim.advance(st, 0.5);
  near(reckoned(st).owed, was - 0.5, 'asleep in the day, it pays');
  until(st, Sim.cal(Sim.controlOf(st, st.player.pawn).queue[0].ref.until).hour);
  Sim.advance(st, 0.1);
  assert.ok(!Sim.controlOf(st, st.player.pawn).queue.length, 'the sleep ends at its time');
  for (const [args, why] of [
    [{ hours: 0 }, /cannot sleep/],
    [{ until: 24 }, /no hour/],
  ]) {
    Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'sleep', args });
    Sim.advance(st, 0.1);
    assert.ok(
      Sim.controlOf(st, st.player.pawn).refused &&
        Sim.controlOf(st, st.player.pawn).refused.verb === 'sleep' &&
        why.test(Sim.controlOf(st, st.player.pawn).refused.why),
      `refused: ${JSON.stringify(Sim.controlOf(st, st.player.pawn).refused)}`,
    );
  }
  const homeless = st.pawns.find((p) => p.alive && p.household === null);
  if (homeless)
    assert.ok(
      /no place to sleep/.test(VB['sim/commands'].issue(st, { actor: homeless.id, verb: 'sleep', source: 'player' })),
    );
  // at 22, sleep (until the start of work by default), then walk to the green: the walk is begun at 6
  until(st, 22);
  Sim.setAuto(st, st.player.pawn, false);
  Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'sleep' });
  Sim.queue(st, st.player.pawn, { actor: FARMER, verb: 'walkTo', target: st.villages[0].center });
  Sim.advance(st, 0.1);
  const u = Sim.controlOf(st, st.player.pawn).queue[0].ref.until;
  near(u % Sim.DAY, WORK[0], 'until the start of work');
  until(st, WORK[0] - 0.1);
  assert.ok(
    Sim.controlOf(st, st.player.pawn).queue[0].verb === 'sleep' && a.inside && !a.path,
    'asleep until its hour',
  );
  Sim.advance(st, 0.2);
  assert.ok(
    Sim.controlOf(st, st.player.pawn).queue[0].verb === 'walkTo' &&
      Sim.controlOf(st, st.player.pawn).queue[0].begun === u &&
      !a.inside,
    'then the queue goes on',
  );
  sound(st, 'the verb');
}
// A sleep cut short: taken off the queue, and the pawn sent for a walk before its hour, it is awake where it comes to
{
  const st = make(3),
    a = st.agents[FARMER];
  Sim.inhabit(st, FARMER);
  Sim.setAuto(st, FARMER, false);
  Sim.queue(st, FARMER, { actor: FARMER, verb: 'sleep', args: { hours: 10 } });
  for (let n = 0; n < 100 && !(a.inside && !a.path); n++) Sim.advance(st, 0.1);
  assert.ok(a.inside && reckoned(st).asleep, 'the scene: it sleeps');
  assert.strictEqual(Sim.unqueue(st, FARMER, 0), true);
  Sim.queue(st, FARMER, { actor: FARMER, verb: 'walkTo', target: st.villages[0].center });
  Sim.queue(st, FARMER, { actor: FARMER, verb: 'idle', args: { until: st.t + 4 } });
  Sim.advance(st, 0.1);
  for (let n = 0; n < 100 && a.path; n++) Sim.advance(st, 0.1);
  assert.ok(!a.inside && !a.path && st.t < st.pawns[FARMER].sleep.until, 'the scene: out early');
  reckoned(st);
  const was = st.pawns[FARMER].sleep.owed;
  Sim.advance(st, 0.5);
  assert.ok(!reckoned(st).asleep && !Sim.sleepOf(st).asleep, 'out on the green it is awake');
  near(st.pawns[FARMER].sleep.owed, was + 0.5 * AWAKE, 'and owes for the time');
}

// 3. A night worked: kept out all night by the player's commands (the command overrides dark), the pawn owes a night at dawn, and its
// mood falls by SLEEP.mood; one that went home at dark owes nothing.
{
  const worked = make(),
    slept = make(),
    far = 11 * worked.w.COLS + 1;
  for (const st of [worked, slept]) {
    Sim.inhabit(st, FARMER);
    Sim.advance(st, WORK[1] - 1 - hour(st));
  }
  Sim.queue(worked, worked.player.pawn, { actor: FARMER, verb: 'walkTo', target: far });
  Sim.queue(worked, worked.player.pawn, { actor: FARMER, verb: 'idle', args: { until: worked.t + 13 } });
  for (const st of [worked, slept]) Sim.advance(st, 13);
  assert.ok(!worked.agents[FARMER].inside, 'out all night');
  const owed = reckoned(worked).owed,
    mood = Mood.of(worked, FARMER).mods.find((m) => m.key === 'tired');
  // within an hour's waking: reckoned once an hour, as every pawn (VB-1776), the first hour is the one it was last reckoned in
  assert.ok(Math.abs(owed - 24 * AWAKE) <= AWAKE + 1e-9, `a night lost: ${owed} owed, a day and a night's waking`);
  assert.ok(
    mood && mood.value === Math.round(tiredMood(owed)) && mood.value <= -5,
    `tired by the tunable: ${JSON.stringify(mood)}`,
  );
  assert.strictEqual(Sim.sleepOf(worked).mood, mood.value, 'the page reads the same term');
  assert.strictEqual(slept.pawns[FARMER].sleep.owed, 0, 'one that slept owes nothing');
  assert.strictEqual(
    Mood.of(slept, FARMER).mods.some((m) => m.key === 'tired'),
    false,
  );
  // the allowance and the cap
  assert.strictEqual(tiredMood(SLEEP.mood.over), 0);
  assert.strictEqual(tiredMood(SLEEP.cap), SLEEP.mood.cap);
  sound(worked, 'a night worked');
}

// 4. Health: the day's reckoning takes nothing under a whole night owed, then SLEEP.health; the played pawn's day names it; others never.
{
  const st = make(1),
    p = st.pawns[FARMER],
    need = rationOf(st, p);
  Sim.inhabit(st, FARMER);
  const meal = (owed) => {
    st.pawns[FARMER].sleep.owed = owed;
    p.health = 60;
    p.hunger = 0;
    p.hungerLog = p.hungerLog.map(() => 0);
    ate(st, p, need, need);
    return p.health;
  };
  const rested = meal(0);
  assert.strictEqual(meal(SLEEP.health.over - 0.1), rested, 'under a whole night owed, health is untouched');
  near(meal(12), rested - tiredHealth(12), 'a night and a day awake');
  near(tiredHealth(12), 1.5, 'SLEEP.health: 1.5 for 12 owed');
  const day = st.player.days[st.player.days.length - 1];
  near(day.why.tired, 1.5, "the day's why names lack of sleep");
  assert.ok(Sim.sleepOf(st).health === 1.5);
  const other = st.pawns.find((q) => q.alive && q.id !== FARMER && q.health < 100);
  if (other) {
    const h = other.health,
      keep = { ...other };
    ate(st, other, rationOf(st, other), rationOf(st, other));
    const moved = other.health - h;
    Object.assign(other, keep);
    st.pawns[FARMER].sleep.owed = 0;
    ate(st, other, rationOf(st, other), rationOf(st, other));
    near(other.health - h, moved, "another pawn's health is not touched by the player's sleep");
  }
}

// 5. A save keeps the hours owed and whether it sleeps; a save made before VB-1643 loads with none owed.
{
  const st = make(1);
  Sim.inhabit(st, FARMER);
  Sim.advance(st, 3);
  const data = JSON.parse(JSON.stringify(Sim.save(st))),
    back = Sim.load(tinyWorld(rows), data);
  assert.strictEqual(canon(back.pawns[FARMER].sleep), canon(st.pawns[FARMER].sleep), 'saved and loaded');
  for (const s of [st, back]) Sim.advance(s, 1);
  near(back.pawns[FARMER].sleep.owed, st.pawns[FARMER].sleep.owed, 'and goes on alike');
  // a save made from VB-1643 to VB-1645 kept the played pawn's hours on the player: such a save is another build's since VB-1746 (FORMAT 9)
  sound(back, 'loaded');
}

// 6. Every pawn (VB-1645): an unplayed pawn owes and pays by the same rule, reckoned each hour; kept out all night, it is tired in mood
// and health; free at the start of work owing a night, its own rule sleeps it off (owed over SLEEP.mood.over), and it works after.
{
  const st = make(),
    other = st.pawns.find(
      (p) => p.alive && p.id !== FARMER && st.agents[p.id] && p.household !== null && p.age >= 16,
    ).id;
  const a = st.agents[other];
  until(st, 21);
  assert.ok(
    st.pawns[other].sleep && st.pawns[other].sleep.asleep && a.inside,
    'home at dark, the unplayed pawn sleeps',
  );
  until(st, 5);
  assert.strictEqual(st.pawns[other].sleep.owed, 0, 'and owes nothing by morning');
  until(st, WORK[1] - 1);
  const far = 10 * st.w.COLS + 6; // near home: it is abed soon after it turns home
  VB['sim/commands'].issue(st, { actor: other, verb: 'walkTo', target: far, source: 'debug' });
  // kept out: sent back out whenever it comes in, through the night
  const keep = () => {
    if (a.inside || (!a.path && !!a.homeward))
      VB['sim/commands'].issue(st, { actor: other, verb: 'walkTo', target: far, source: 'debug' });
  };
  for (let n = 0; n < (24 + WORK[0] - 1 - (WORK[1] - 1)) * TICKS; n++) {
    keep();
    Sim.advance(st, 0.1);
  }
  const owed = st.pawns[other].sleep.owed;
  assert.ok(owed >= SLEEP.health.over, `a night out: ${owed} owed`);
  const mood = Mood.of(st, other).mods.find((m) => m.key === 'tired');
  assert.ok(mood && mood.value === Math.round(tiredMood(owed)), `the unplayed pawn is tired: ${JSON.stringify(mood)}`);
  // its health at the day's reckoning
  const p = st.pawns[other],
    need = rationOf(st, p),
    keepP = { ...p };
  p.health = 60;
  p.hunger = 0;
  p.hungerLog = p.hungerLog.map(() => 0);
  ate(st, p, need, need);
  const tiredH = 60 - p.health;
  Object.assign(p, keepP);
  p.sleep.owed = 0; // the same record: put back below
  p.health = 60;
  p.hunger = 0;
  p.hungerLog = p.hungerLog.map(() => 0);
  ate(st, p, need, need);
  near(tiredH - (60 - p.health), tiredHealth(owed), "its health pays SLEEP.health as the played pawn's does");
  Object.assign(p, keepP);
  p.sleep.owed = owed;
  // still out and free at 6:00: its own rule sends it home to sleep it off
  assert.ok(!a.inside && !a.job, 'out at dawn');
  const before = VB.count.sleepOwn;
  until(st, WORK[0]);
  Sim.advance(st, 0.1);
  {
    assert.ok(
      st.pawns[other].sleep.until > st.t,
      `owing a night at the start of work, it sleeps: ${JSON.stringify(st.pawns[other].sleep)}`,
    );
    assert.ok(VB.count.sleepOwn > before && !a.job, 'by its own rule, and takes no work');
    const ends = st.pawns[other].sleep.until;
    near(ends - Math.floor(ends), 0, 'whole hours');
    until(st, Sim.cal(ends).hour);
    Sim.advance(st, 2);
    assert.ok(st.pawns[other].sleep.owed <= SLEEP.mood.over + 1, `slept off: ${st.pawns[other].sleep.owed}`);
    assert.strictEqual(st.pawns[other].sleep.until, null, 'the sleep is over');
  }
  sound(st, 'an unplayed pawn');
}
const { twins } = require('./lib/twins.js');
// VB-1776: the played farmer on automatic sleeps and owes as the same farmer unplayed: its hours are reckoned once an hour, as any pawn's
twins(
  () => make(),
  FARMER,
  (st) => Sim.advance(st, 30),
  'a day and a night',
);
// 7. The page reads the hours as of now (VB-1840): at mid-hour, Sim.sleepOf gives what a reckoning now would, and writes nothing.
{
  const st = make(1);
  Sim.inhabit(st, FARMER);
  until(st, 10);
  Sim.advance(st, 0.5);
  const before = JSON.stringify(st.pawns[FARMER].sleep),
    seen = Sim.sleepOf(st);
  assert.strictEqual(JSON.stringify(st.pawns[FARMER].sleep), before, 'the read writes nothing');
  assert.notStrictEqual(st.pawns[FARMER].sleep.at, st.tick, 'mid-hour: not reckoned since the hour');
  const s = reckoned(st);
  near(seen.owed, s.owed, 'the owed hours read at mid-hour are those a reckoning now gives');
  assert.strictEqual(seen.asleep, s.asleep, 'and whether it sleeps');
  assert.ok(seen.owed > 0, 'at work mid-morning it owes');
}
console.log(
  'sleep ok: owed awake, paid asleep, by every pawn (an unplayed one kept out is tired, and sleeps it off by its own rule); the verb leaves the job, sleeps until its hour and the queue goes on; a night worked tires by SLEEP.mood; health past a whole night only; saved',
);
