// @suite fast
// Make hay on any grass tile (Kim, 2 Dec 2026): a tile of grass the farm may mow that is none of its meadows takes the hay goal as a place
// of the year (sim/meadows' hay `at`: {m: null, wild: true}); before the haymaking its goal waits, with no act; once the haymaking opens
// the goal's act is the verb mowWild, which lays the place out in f.wild, and the goal then stands on it as on a meadow. A tile of water,
// the house's or one another farm mows is refused.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  { issue } = VB['sim/commands'],
  { HAYING } = VB['sim/windows'],
  { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const { state } = require('./lib/probe.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('HAYWILD FAIL:', m);
  }
};
const st = state(),
  f = st.farmsteads.find((x) => x.household !== null),
  hid = f.household,
  id = st.households[hid].holder,
  hay = K.GOALS.hay;
const at = (doy) => (st.t = Math.floor(st.t / Sim.YEAR) * Sim.YEAR + doy * Sim.DAY + 8);
at(HAYING[0] - 3); // before the haymaking
const meadows = new Set(f.meadows.map((m) => m.tile));
let t = -1;
for (const [x, d] of bfs(st.w, f.house, 4, walkable(st.w)).dist) {
  if (d < 2 || meadows.has(x)) continue;
  const w = hay.at(st, hid, x);
  if (w && w.wild) {
    t = x;
    break;
  }
}
check(t >= 0, 'a tile of grass near the farm takes the hay goal');
if (t >= 0) {
  const where = hay.at(st, hid, t);
  check(where.m === null && where.tile === t, `the grass tile ${t} is no place yet: ${JSON.stringify(where.m)}`);
  check(K.goalWhy(st, id, 'hay', t) === null, `hay may be planned at ${t}: ${K.goalWhy(st, id, 'hay', t)}`);
  check(hay.act(st, id, where, t) === null, 'no act before the haymaking');
  const S = K.goalSteps(st, hid, 'hay', t);
  check(
    S && S.steps.map((s) => s.kind).join() === 'mow,hay',
    `its steps: mow, then carry: ${S && S.steps.map((s) => s.kind)}`,
  );
  check(
    issue(st, { actor: id, verb: 'mowWild', target: t, source: 'player' }) !== true,
    'mowWild refused before the haymaking',
  );
  at(HAYING[0] + 1);
  const cmd = hay.act(st, id, hay.at(st, hid, t), t);
  check(cmd && cmd.verb === 'mowWild' && cmd.target === t, `the act in the haymaking: ${JSON.stringify(cmd)}`);
  check(issue(st, cmd) === true, `mowWild at ${t}: ${issue(st, cmd)}`);
  const m = (f.wild || []).find((x) => x.tile === t);
  check(!!m && m.stage === 'grass', `a place of the year at ${t}`);
  const again = hay.at(st, hid, t);
  check(again && again.m === m && !again.wild, 'the goal stands on the place now');
  // its hay home, the task that mowed it is done, though more grass stands there than a mowing asks; planned again it is a new mowing
  {
    const was = { ...m };
    Object.assign(m, { stage: 'aftermath', held: 0 });
    VB['sim/grazing'].setGrass(st, t, VB['sim/grazing'].grassCap(st.w, t));
    const task = (more) => ({ kind: 'hay', site: t, ...more }),
      gone = (tk) => K.goalGone(st, hid, 'hay', t, tk);
    check(gone(task()) === 'home', `the first task leaves with its hay home: ${gone(task())}`);
    check(K.goalWhy(st, id, 'hay', t) === null, `the grown tile may be planned again: ${K.goalWhy(st, id, 'hay', t)}`);
    const next = task(hay.args({ hay: t }, st, id));
    check(gone(next) === null, `the second task is not done by the first mowing: ${gone(next)}`);
    const act = hay.act(st, id, hay.at(st, hid, t, next), t);
    check(act && issue(st, act) === true, `the second mowing laid out: ${JSON.stringify(act)}`);
    const m2 = f.wild[f.wild.length - 1];
    check(m2 !== m && hay.at(st, hid, t, next).m === m2 && gone(next) === null, 'the second task stands on it');
    Object.assign(m2, { stage: 'aftermath' });
    check(gone(next) === 'home', `and leaves with its hay home: ${gone(next)}`);
    VB['sim/grazing'].setGrass(st, t, 0);
    check(/is in$/.test(K.goalWhy(st, id, 'hay', t)), `mown short, it is refused: ${K.goalWhy(st, id, 'hay', t)}`);
    f.wild.pop();
    Object.assign(m, was);
  }
  // another farm may not take it
  const g = st.farmsteads.find((x) => x !== f && x.household !== null);
  if (g) {
    const other = st.households[g.household].holder;
    check(
      issue(st, { actor: other, verb: 'mowWild', target: t, source: 'player' }) !== true,
      'a tile mown by another farm',
    );
  }
  check(
    issue(st, { actor: id, verb: 'mowWild', target: f.house, source: 'player' }) !== true,
    'the house tile is refused',
  );
}
if (failed) {
  console.error(`haywild: ${failed} failed`);
  process.exit(1);
}
console.log(`haywild: tile ${t} taken as a place of the year in the haymaking, not before; refusals hold`);
