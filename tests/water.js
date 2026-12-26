// @suite fast
// A farm's water (design.md, Water by the site). On drawn maps (tests/lib/tiny.js): a farm's source is the first its household may draw at,
// by the walk (VB-1582: running water on its own tile, a lake from its bank, its village's well, a well of its own; marsh only when no
// good water lies within WATER.marshShy further). Water is no task (Kim, 26 Dec 2026): good water, the better the nearer, spares part of
// the illnesses and the deaths they bring; marsh water, or none in reach, costs HEALTH.marsh a day, and the meal restores. The wells a run
// starts with are sources on the map.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Water = VB['sim/water'];
const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { FRESH, WELL } = VB['world/water'];
const { DAY, HEALTH } = VB['sim/rules'];
const Rules = VB['sim/registry'];
const { KINDS } = VB['sim/kinds'];
const { WATER, source } = Water;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('WATER FAIL:', m);
  }
};
const near = (x, y, e = 0.01) => Math.abs(x - y) <= e;
const meadow = (cols, rows) => Array.from({ length: rows }, () => '.'.repeat(cols));
// a brook on tile i of a drawn world, as the generator lays one: no crossing, so it is walked to and not through
const brook = (w, i) => {
  w.river[i] = 1;
  w.fresh[i] = FRESH.BROOK;
};

// ---- 1. the source of a house, by the search alone ----
{
  const w = tinyWorld(meadow(24, 9)),
    at = (c, r) => tileAt(w, c, r),
    house = at(4, 4);
  check(source(w, house, null).tile === -1, 'open meadow with no water: no source in reach');
  brook(w, at(11, 4));
  const far = source(w, house, null);
  check(
    far.tile === at(11, 4) && far.cls === FRESH.BROOK && near(far.walk, 0.875),
    `a brook 7 steps of meadow off is the source, 0.875 hours away (${JSON.stringify(far)})`,
  );
  check(near(Water.near(far.walk), 0.125), `so far off it is worth little: ${Water.near(far.walk)}`);
  brook(w, at(5, 4));
  const by = source(w, house, null);
  check(
    by.tile === at(5, 4) && near(by.walk, 0.125),
    `a brook beside the house is the source, a step off (${JSON.stringify(by)})`,
  );
  check(near(Water.near(by.walk), 0.875), `and nearly as good as at the door: ${Water.near(by.walk)}`);
  // a well: its village's on the green, not another's; its own on the house's tile
  const w2 = tinyWorld(meadow(24, 9));
  brook(w2, at(11, 4));
  w2.fresh[at(6, 4)] = FRESH.WELL;
  const own = source(w2, house, { well: at(6, 4), center: at(6, 4) }),
    other = source(w2, house, { well: at(20, 8), center: at(20, 8) });
  check(
    own.tile === at(6, 4) && own.cls === FRESH.WELL && near(own.walk, 0.25),
    `its village's well, 2 steps off (${JSON.stringify(own)})`,
  );
  check(
    other.tile === at(11, 4),
    `another village's well is not drawn at: the brook beyond it (${JSON.stringify(other)})`,
  );
  w2.fresh[house] = FRESH.WELL;
  check(
    source(w2, house, null).tile === house && source(w2, house, null).walk === 0,
    'a well of its own, by the door: no walk',
  );
}
// ---- 2. marsh is a last resort: good water within the half hour further is drawn at, not the nearer marsh ----
{
  const rows = meadow(24, 9);
  rows[4] = '..m.....................'; // marsh at column 2; the house at 4: the marsh's edge is a step off
  const w = tinyWorld(rows),
    at = (c, r) => tileAt(w, c, r),
    house = at(4, 4);
  const alone = source(w, house, null);
  check(
    alone.cls === FRESH.MARSH && near(alone.walk, 0.125),
    `with no other water the marsh is drawn at, from its edge (${JSON.stringify(alone)})`,
  );
  brook(w, at(13, 4)); // 9 steps: 1.125 hours, more than the half hour beyond the marsh's 0.125
  check(source(w, house, null).cls === FRESH.MARSH, 'a brook more than half an hour further than the marsh: the marsh');
  brook(w, at(8, 4)); // 4 steps: 0.5 hours, within the half hour further
  const good = source(w, house, null);
  check(
    good.tile === at(8, 4) && good.cls === FRESH.BROOK && good.walk - alone.walk <= WATER.marshShy,
    `a brook within the half hour further is drawn at, not the nearer marsh (${JSON.stringify(good)})`,
  );
  // a lake is drawn at from its bank
  const lr = meadow(24, 9);
  lr[4] = '.......oo...............';
  const wl = tinyWorld(lr),
    lake = source(wl, house, null);
  check(
    lake.cls === FRESH.LAKE && lake.tile === tileAt(wl, 6, 4) && near(lake.walk, 0.25),
    `a lake, from its bank (${JSON.stringify(lake)})`,
  );
}
// ---- 3. good water spares illness and its deaths: the more the nearer (a lone farm, its brook 1 or 7 steps of meadow off) ----
const farmBy = (steps) => {
  const w = tinyWorld(meadow(30, 13));
  if (steps) brook(w, tileAt(w, 8, 6) + steps); // the house's row
  const st = tinyState(w, [{ house: [8, 6], sizes: [3] }], { seed: 7, gates: false }),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  w.fresh[f.house] = FRESH.NONE; // a test's write: without the well a farm that has stood 7 steps off starts with (case 4)
  Water.find(st, f);
  return { st, hh, f, p: st.pawns[hh.holder] };
};
{
  const by = farmBy(1),
    far = farmBy(7),
    none = farmBy(0);
  check(by.f.water.cls === FRESH.BROOK && near(by.f.water.walk, 0.125), `the brook (${JSON.stringify(by.f.water)})`);
  for (const [o, good] of [
    [by, 0.875],
    [far, 0.125],
    [none, 0],
  ]) {
    const { st, f, p } = o,
      left = 1 - WATER.ill * good;
    check(near(Water.goodness(st, f), good), `goodness ${good} (${Water.goodness(st, f)})`);
    check(near(Water.illness(st, p), left), `of its people's illness ${left} is left (${Water.illness(st, p)})`);
    o.rate = [Rules.value(st, 'illness.incidence', p), Rules.value(st, 'death.hazard', p)];
  }
  for (const k of [0, 1])
    check(
      by.rate[k] < far.rate[k] && far.rate[k] < none.rate[k] && near(by.rate[k] / none.rate[k], 1 - WATER.ill * 0.875),
      `${k ? 'death' : 'illness'} the rarer the better the water (${by.rate[k]}, ${far.rate[k]}, ${none.rate[k]})`,
    );
  // nobody walks for it: a day's tasks hold no water
  const { st } = far,
    kinds = new Set();
  for (let k = 0; k < 48; k++) {
    Sim.advance(st, 0.5);
    for (const j of st.jobs.values()) kinds.add(j.kind);
  }
  check(!kinds.has('water') && !kinds.has('drink') && !kinds.has('cook'), `the day's tasks: ${[...kinds]}`);
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
// ---- 4. no water in reach: the page is told so ----
{
  const w = tinyWorld(meadow(20, 9)),
    st = tinyState(w, [{ at: [8, 4], farms: 1, sizes: [2] }], { seed: 7, gates: false }),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  // the farm has stood for years, so it starts with a well of its own where its ground has one (At the start)
  check(w.fresh[f.house] === FRESH.WELL, 'a farm that has stood far from water starts with a well on its house tile');
  const W = Sim.waterOf(st, f);
  check(
    Water.sourceOf(st, f).tile === f.house && W.walk === 0 && near(W.good, 1 - W.silt, 1e-9),
    `and draws there, its water as good as its silt leaves it ( ${JSON.stringify(W)})`,
  );
  // without it: none in reach
  w.fresh[f.house] = FRESH.NONE; // a test's write
  Water.find(st, f);
  const N = Sim.waterOf(st, f);
  check(f.water.tile === -1 && N.none && N.good === 0, `no source in reach (${JSON.stringify(N)})`);
  const bad = checkState(st).filter((m) => m.includes('water'));
  check(!bad.length, `invariants with no source: ${bad.slice(0, 2).join('; ')}`);
  f.water.tile = f.house; // a test's write: a tile that is no source
  check(
    checkState(st).some((m) => m.includes('water')),
    'the invariant sees a source that is none',
  );
}
// ---- 5. a village that starts with its green: its well is a source on the green's tile, and its farms draw there ----
{
  const w = tinyWorld(meadow(24, 12)),
    st = tinyState(w, [{ at: [10, 5], farms: 3 }], { seed: 7, gates: false }),
    v = st.villages[0];
  check(
    v.well === v.center && w.fresh[v.well] === FRESH.WELL,
    'the starting village has its well on the map, on the green',
  );
  for (const id of v.farmsteads) {
    const s = Water.sourceOf(st, st.farmsteads[id]);
    check(
      s.cls === FRESH.WELL && (s.tile === v.center || s.tile === st.farmsteads[id].house),
      `farm ${id} draws at a well (${JSON.stringify(s)})`,
    );
    check(
      s.tile !== v.center || s.walk <= WELL.startWalk,
      `farm ${id} draws at the green within ${WELL.startWalk} h or has its own (${s.walk})`,
    );
  }
  // a save keeps the wells
  const again = Sim.load(tinyWorld(meadow(24, 12)), JSON.parse(JSON.stringify(Sim.save(st))));
  check(again.w.fresh[v.center] === FRESH.WELL, 'a loaded run has its wells on the map');
}
// ---- 6. poor water: a marsh, or none in reach, costs each at home HEALTH.marsh a day, and the meal restores ----
{
  const day = (cls) => {
    const { st, hh, f, p } = farmBy(1);
    f.water = cls === null ? { ...f.water, tile: -1, cls: FRESH.NONE } : { ...f.water, cls }; // a test's write
    p.health = 50;
    p.hunger = 0;
    p.hungerLog.length = 0;
    hh.goods.wood = 50;
    st.t += DAY; // a test's clock: the next midnight
    VB['sim/hunger'].feedHousehold(st, hh, 1);
    return p.health - 50;
  };
  const clean = day(FRESH.BROOK),
    marsh = day(FRESH.MARSH),
    none = day(null);
  check(
    near(clean - marsh, HEALTH.marsh, 1e-9) && marsh > 0 && none === marsh,
    `poor water costs ${HEALTH.marsh}, and the meal restores (${clean}, ${marsh}, ${none})`,
  );
}
if (failed) process.exit(1);
console.log(
  'water ok: sources by the walk, marsh a last resort; good water spares illness, the more the nearer; poor water costs health',
);
