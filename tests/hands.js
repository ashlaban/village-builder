// @suite integration
// Several hands on one job (VB-102): a household of 3 adults with one stubble field in the sowing window hoes it with more than one
// pawn, each on its own row, in under 60% of the working hours one hoer takes; a carried job whose work is done is not open to others.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  { isOpen } = VB['sim/kinds'];
const { generated } = require('./lib/worlds.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('HANDS FAIL:', m);
  }
};
const island = generated(7);
const world = island;
// Heirs seed 7, Södergården: farmer, wife and their son of 29 stay; one field in stubble, the other two already sown.
function hoe(hands) {
  const keep = Sim.KINDS.plow.hands;
  Sim.KINDS.plow.hands = hands;
  try {
    const st = Sim.seed(world, 7, 'heirs', null, { spring: true }),
      hh = st.households[0],
      f = st.farmsteads[hh.farmstead],
      fd = f.fields[0];
    for (const id of hh.members.slice(3)) {
      const p = st.pawns[id];
      p.died = st.t;
      p.alive = false;
    }
    hh.members = hh.members.slice(0, 3);
    for (const q of f.fields.slice(1)) {
      q.stage = 'sown';
      q.sown = 0;
    }
    // hands of middling skill (VB-2248): what is measured is their number, and a weak hoer alone outlasts the four days
    const { SKILL } = VB['sim/skills'];
    for (const p of hh.members.map((id) => st.pawns[id])) {
      p.skill = SKILL.types.map(() => 0.5);
      for (const k of SKILL.trait) p.traits[VB['sim/traits'].IDX[k]] = 0.5;
    }
    for (const q of f.fields) q.nutrients = Sim.SOIL.cap; // nor manure to cart (VB-137): whether the heap holds a load moves with the random draws
    for (const hd of Sim.herdsOf(st, hh)) if (hd.head) hd.head = hd.head.filter((h) => h.kind !== 'ox'); // nor a team (VB-138), which speeds one hoer
    // a full woodpile: the seed's 16 sends the son to the woods first, now that its grain (ECON.startGrain 270) makes the field weigh less
    VB['sim/stores'].put(st, hh, 'wood', 100, 'cutting');
    const t0 = st.t;
    let most = 0,
      rows = 0,
      worked = 0; // working hours gone by: a hoeing of more than a day (40 h, Kim 8 Dec) is not charged its nights
    while (fd.stage === 'stubble' && st.t < t0 + 4 * Sim.DAY) {
      const hr = Sim.cal(st.t).hour;
      if (hr >= Sim.WORK[0] && hr < Sim.WORK[1]) worked += 0.5;
      Sim.advance(st, 0.5);
      const j = st.jobs.get(`plow:f${f.id}.${fd.id}`);
      if (!j) continue;
      most = Math.max(most, j.claims.length);
      // each starts on its own row: it stands at the row's start (the page walks the rows, VB-472)
      const at = j.claims.map((id) => st.agents[id]).filter((a) => a.leg && a.leg.kind === 'work');
      rows = Math.max(rows, new Set(at.map((a) => `${a.x.toFixed(1)},${a.y.toFixed(1)}`)).size);
    }
    return { hours: worked, most, rows, done: fd.stage !== 'stubble' };
  } finally {
    Sim.KINDS.plow.hands = keep;
  }
}
const one = hoe(1),
  all = hoe(Infinity);
check(one.done && all.done, `the field was not hoed within 4 days (one hoer: ${one.done}, all hands: ${all.done})`);
check(one.most === 1, `with one hand the job had ${one.most} workers`);
check(all.most > 1, `with all hands only ${all.most} pawn hoed the field`);
check(
  all.rows === all.most || all.rows >= 2,
  `workers on the field share rows (${all.rows} rows for ${all.most} workers)`,
);
check(all.hours < 0.6 * one.hours, `all hands took ${all.hours} h, one hoer ${one.hours} h; wanted under 60%`);
// a carried job whose work is done waits for its carrier: it is not open, whatever its hands
check(
  !isOpen({}, { kind: 'haul', claims: [1], done: 0.7 }) &&
    isOpen({}, { kind: 'haul', claims: [1], done: 0.3 }) &&
    !isOpen({}, { kind: 'wood', claims: [1], done: 0 }),
  'open jobs: a finished haul or a taken firewood job counts as open, or a haul with work left does not',
);
// A played head on automatic with nothing queued asks for hands as the same household unplayed does; with the switch off it does not (VB-1743)
{
  const Hands = VB['sim/hands'];
  const ask = (mode) => {
    const st = Sim.seed(world, 7, 'heirs', null, { spring: true });
    Sim.advance(st, 9);
    const hh = st.households[0];
    if (mode) {
      Sim.inhabit(st, hh.holder);
      Sim.setAuto(st, st.player.pawn, mode === 'on');
    }
    const was = VB.count.handsAsked;
    Hands.askFor(st, hh, 40, {});
    return { asks: VB.count.handsAsked - was, today: JSON.stringify(st.handsToday) };
  };
  const plain = ask(null),
    on = ask('on'),
    off = ask('off');
  check(plain.asks > 0, 'an unplayed short household asked for no hands');
  check(
    on.asks === plain.asks && on.today === plain.today,
    `played on automatic: ${JSON.stringify(on)}, unplayed: ${JSON.stringify(plain)}`,
  );
  check(
    off.asks === 0 && off.today === undefined,
    'a played head with its automatic behaviour off asked through askFor',
  );
}
console.log(
  `hands ok: one hoer ${one.hours.toFixed(1)} h, all hands ${all.hours.toFixed(1)} h with up to ${all.most} hoers on ${all.rows} rows`,
);
if (failed) process.exit(1);
