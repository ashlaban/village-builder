// @suite fast
// Natural landmarks (design.md section 17, Natural landmarks; Kim 19 Dec 2026): the generator lays a few to an archipelago (gen/landmarks
// PLACING), each named and kept apart; the tile is never a field; a giant oak's bonuses (world/landmarks BONUS) reach its ring for
// gathering and two rings for a talk; a seal skerry's for fishing three rings out; a spring keeps its ring free of snow; a cairn by an erratic boulder stands for good, and a farm in reach carves its memorial on it; the
// editor's setLandmark refuses water.
const VB = require('../src/load.js'),
  { island, scenario } = require('./lib/probe.js'),
  L = VB['world/landmarks'],
  P = VB['gen/landmarks'].PLACING;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('LANDMARKS FAIL:', m);
  }
};
const w = island(7),
  all = L.landmarks(w);
let land = 0;
for (let i = 0; i < w.N; i++) if (!w.water[i]) land++;
for (const k of [L.LANDMARK.OAK, L.LANDMARK.BOULDER]) {
  const n = all.filter((i) => w.landmark[i] === k).length,
    want = Math.max(P.least, Math.min(P.most, Math.round(land / P.per)));
  check(n >= 1 && n <= want, `${L.LANDMARKS[k].key}: ${n} laid, want 1 to ${want}`);
}
for (const i of all) {
  check(!w.water[i], `landmark on water at ${i}`);
  check(L.nameOf(w, i) !== '', `landmark at ${i} has no name`);
  const C = VB['sim/crops'];
  check(C.farmable(w, i) === (w.landmark[i] === L.LANDMARK.MEADOW), `landmark tile ${i} is farmable`);
  check(!C.openGround(w, i) && !C.clearable(w, i), `landmark tile ${i} may be settled`);
}
check(new Set(all.map((i) => L.nameOf(w, i))).size === all.length, 'two landmarks share a name');
// names on any map: of a kind no two are the same while there are names for all, whatever tiles they stand on
{
  const few = { seed: 7, landmark: new Uint8Array(200) },
    names = (tiles) => {
      few.landmark.fill(0);
      for (const t of tiles) few.landmark[t] = L.LANDMARK.OAK;
      return new Set(tiles.map((t) => L.nameOf(few, t))).size;
    };
  check(names([101, 103, 112]) === 3, `three oaks have ${names([101, 103, 112])} names between them`);
  for (let k = 0; k < 100; k++)
    check(names([k, k + 7, k + 20, k + 31, k + 55, k + 90]) === 6, `six oaks from tile ${k} share a name`);
  check(names([1, 2, 3, 4, 5, 6, 7, 8]) === 6, 'eight oaks do not take all six names');
}
// the oak's reach
const oak = all.find((i) => w.landmark[i] === L.LANDMARK.OAK);
check(oak !== undefined, 'seed 7 has an oak');
if (oak !== undefined) {
  const ring1 = w.nb.slice(oak * 6, oak * 6 + 6).filter((n) => n >= 0),
    ring2 = new Set();
  for (const n of ring1) for (let d = 0; d < 6; d++) ring2.add(w.nb[n * 6 + d]);
  for (const n of [oak, ...ring1]) ring2.delete(n);
  ring2.delete(-1);
  const r2 = [...ring2].filter((n) => !ring1.includes(n) && n !== oak);
  check(
    L.forageBonus(w, oak) === L.BONUS.forage && ring1.every((n) => L.forageBonus(w, n) === L.BONUS.forage),
    'forage on the ring',
  );
  check(
    r2.every((n) => L.forageBonus(w, n) === 1 || L.near(w, n, L.LANDMARK.OAK, 1)),
    'forage beyond the ring',
  );
  check(
    r2.every((n) => L.talkBonus(w, n) === L.BONUS.talk),
    'talk two rings out',
  );
}
// the editor's tool
const sea = w.water.findIndex((x) => x);
check(!L.setLandmark(w, sea, L.LANDMARK.OAK), 'an oak on the sea');
const cold = w.water.findIndex((x, i) => !x && !w.landmark[i]),
  gdd = w.gdd[cold];
w.gdd[cold] = VB['gen/biomes'].COVER.oakGdd - 1;
check(!L.setLandmark(w, cold, L.LANDMARK.OAK), 'an oak north of the oak line');
check(L.setLandmark(w, cold, L.LANDMARK.BOULDER), 'a boulder north of the oak line');
const inland = w.water.findIndex(
  (x, i) => !x && !w.landmark[i] && w.nb.slice(i * 6, i * 6 + 6).every((j) => j >= 0 && !w.water[j]),
);
check(!L.setLandmark(w, inland, L.LANDMARK.SEAL), 'a seal skerry inland');
check(L.setLandmark(w, inland, L.LANDMARK.SPRING), 'a spring inland');
L.setLandmark(w, inland, L.LANDMARK.NONE);
w.gdd[cold] = gdd;
// an erratic boulder: a cairn beside it stands for good
const boulder = all.find((i) => w.landmark[i] === L.LANDMARK.BOULDER);
check(
  L.lastingCairn(w, boulder) && w.nb.slice(boulder * 6, boulder * 6 + 6).every((n) => n < 0 || L.lastingCairn(w, n)),
  'cairns by the boulder last',
);
check(!L.lastingCairn(w, oak), 'a cairn by the oak lasts');
// a rune stone carved on a boulder in reach of a farm: no load taken, one to a boulder, BONUS.stone times a granite stone's standing
{
  const st = scenario('populous', 7),
    M = VB['sim/memorial'],
    f = st.farmsteads.find((x) => x.household !== null),
    hh = st.households[f.household],
    at = w.nb.slice(f.house * 6, f.house * 6 + 6).find((n) => n >= 0 && !st.w.water[n] && !L.kindAt(st.w, n));
  L.setLandmark(st.w, at, L.LANDMARK.BOULDER);
  check(M.boulderOf(st, f) === at, 'the farm finds the boulder by its house');
  const heir = hh.holder,
    dead = st.pawns.find((p) => p && p.id !== heir).id,
    stone = JSON.stringify(hh.stone);
  st.pawns[heir].inherited = { t: st.t, farm: f.id, dead };
  check(M.raise(st, hh, null, at), 'the rune stone is carved');
  const m = M.memorialsOf(f).at(-1);
  check(m && m.boulder === at && m.kind === 'granite', 'carved on the boulder, as granite');
  check(JSON.stringify(hh.stone) === stone, 'no load of stone taken');
  check(M.boulderOf(st, f) !== at, 'one carving to a boulder');
  const plain = { ...m, boulder: undefined };
  check(Math.abs(M.stoneTerm(st, m) - L.BONUS.stone * M.stoneTerm(st, plain)) < 1e-12, 'the rune stone stands higher');
}
// a seal skerry (the 120 by 85 map at seed 7 has two): a small bare islet out at sea; fishing within BONUS.fishRing gets BONUS.fish
{
  const it = VB.gen.generate(7, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  const m = r.value,
    skerries = L.landmarks(m).filter((i) => m.landmark[i] === L.LANDMARK.SEAL);
  check(skerries.length >= 1 && skerries.length <= P.seals, `seal skerries: ${skerries.length}`);
  for (const i of skerries) {
    const sea = m.nb.slice(i * 6, i * 6 + 6).filter((j) => j >= 0 && m.water[j]);
    check(!m.water[i] && sea.length >= 3, `the skerry at ${i} lies out in the sea`);
    check(
      sea.every((j) => L.fishBonus(m, j, false) === L.BONUS.fish),
      'fishing by the skerry',
    );
  }
  // one is raised off a farmed coast (gen/skerry): two tiles of bare rock, a sound between, the coast's water in the fishing ring
  const raised = skerries.filter((i) => m.he[i] === Math.fround(VB['gen/skerry'].RAISED.height / m.metres));
  check(raised.length === 1, `raised skerries: ${raised.length}`);
  for (const i of raised) {
    const isle = [i, ...m.nb.slice(i * 6, i * 6 + 6)].filter((j) => !m.water[j]),
      sea = m.nb.slice(i * 6, i * 6 + 6).find((j) => m.water[j]);
    check(isle.length === 2, `the raised islet has ${isle.length} tiles`);
    check(
      isle.every((j) => m.biome[j] === VB['world/biomes'].B.ROCKS && VB['world/terrain'].biomeOf(m, j) === m.biome[j]),
      'the raised islet is bare rock',
    );
    check(m.landDist[i] === 0 && m.landDist[sea] === 1 && m.ocean[sea] === 1, 'the sea lies round it');
    const coast = m.water.findIndex(
      (x, j) =>
        !x && !isle.includes(j) && m.nb.slice(j * 6, j * 6 + 6).some((k) => L.fishBonus(m, k, false) > 1 && m.water[k]),
    );
    check(coast >= 0, 'a bank in the fishing ring of the raised skerry');
  }
  const far = m.water.findIndex((x, i) => x && !L.near(m, i, L.LANDMARK.SEAL, L.BONUS.fishRing));
  check(L.fishBonus(m, far, true) === 1, 'fishing away from the skerry');
  // a never-freezing spring (one): in a deep valley, its ring at a January mean of BONUS.springJan or more, no snow there, and more
  // growing degree-days than the tiles beyond; the spring's own tile never a field
  const springs = L.landmarks(m).filter((i) => m.landmark[i] === L.LANDMARK.SPRING),
    C = VB['sim/climate'];
  check(springs.length === P.springs, `springs: ${springs.length}`);
  for (const i of springs) {
    const ring = Array.from(m.nb.slice(i * 6, i * 6 + 6)).filter((j) => j >= 0 && !m.water[j]);
    check(!VB['sim/crops'].farmable(m, i), 'the spring is a field');
    for (const j of [i, ...ring]) {
      check(m.tJan[j] >= L.BONUS.springJan - 1e-6, `tile ${j} by the spring: January ${m.tJan[j]}`);
      check(C.normalDates(m, j).frost === null, `snow lies by the spring at ${j}`);
    }
  }
}
// salmon rapids (one): on a river that drops PLACING.steep or more, with no fall between them and the sea; while the salmon run the river
// there gives BONUS.salmon, a house in reach fishes there first, and the rest of the year they are a river like another
{
  const it = VB.gen.generate(6, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  const m = r.value,
    Rv = VB['world/rivers'],
    Fi = VB['sim/fish'],
    DAY = VB['sim/rules'].DAY,
    rapids = L.landmarks(m).filter((i) => m.landmark[i] === L.LANDMARK.RAPIDS),
    at = rapids[0];
  check(rapids.length === 1, `salmon rapids: ${rapids.length}`);
  check(m.river[at] >= Rv.KIND.brook && Rv.dropOf(m, at) >= P.steep, 'the rapids stand on a steep river');
  let j = at;
  for (; !m.ocean[j]; j = m.riverTo[j]) check(Rv.whiteOf(m, j) !== 2, `a fall at ${j} below the rapids`);
  check(L.fishBonus(m, at, true) === L.BONUS.salmon && L.fishBonus(m, at, false) === 1, 'more only while they run');
  const run = L.BONUS.run,
    days = [run.from - 1, run.from, run.to, run.to + 1].map((sday) => L.salmonRun({ season: run.season, sday }));
  check(days.join() === 'false,true,true,false', `the run's days: ${days}`);
  const st = VB.sim.seed(m, 6, 'populous'),
    from = (day) => {
      st.t = day * DAY + 8;
      return st.farmsteads.filter((f) => {
        const g = f.household !== null && Fi.ground(st, f.house);
        return g && L.near(m, g.water, L.LANDMARK.RAPIDS, L.BONUS.salmonRing);
      }).length;
    },
    summer = run.season * VB['sim/rules'].SEASON_DAYS;
  check(from(summer + run.from) > from(summer), 'farms in reach fish the rapids while the salmon run');
  // the calendar's row: for the farms that can fish the rapids, and only for them
  const reached = st.farmsteads.filter((f) => Fi.salmonInReach(m, f.house));
  check(
    reached.length >= from(summer + run.from) && reached.length < st.farmsteads.length,
    `${reached.length} in reach`,
  );
  st.t = (summer + run.from) * DAY + 8;
  const n = Fi.expected(st, at);
  check(n === VB['sim/rules'].FISH.trip * L.BONUS.salmon && Fi.landCatch(st, at) === n, `a trip brings ${n}`);
  check(Fi.stock(st, at) < 1, 'and the stock runs down');
  const says = L.effects(m, at).map((e) => `${e.name} ${e.much}`);
  check(says.includes('Salmon ×3') && says.includes('Salmon run Summer II'), `the rapids tell: ${says}`);
  // by hand: on a river, not on dry land nor a brook
  const dry = m.water.findIndex((x, i) => !x && !m.river[i]),
    brook = m.river.findIndex((x) => x > 0 && x < Rv.KIND.brook),
    river = m.river.findIndex((x, i) => x >= Rv.KIND.brook && !m.landmark[i]);
  check(!L.setLandmark(m, dry, L.LANDMARK.RAPIDS), 'rapids on dry land');
  check(!L.setLandmark(m, brook, L.LANDMARK.RAPIDS), 'rapids on a brook');
  check(L.setLandmark(m, river, L.LANDMARK.RAPIDS), 'rapids on a river');
}
// a flower meadow (one, where there is limestone): on grass a plough could take; the hay is more within BONUS.hayRing; a farm may mow it or
// break it to a field, not build on it; a head reckons the hay lost, and the plough destroys it
{
  const it = VB.gen.generate(3, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  const m = r.value,
    G = VB['sim/grazing'],
    Land = VB['sim/land'],
    NG = VB['sim/newground'],
    meadows = L.landmarks(m).filter((i) => m.landmark[i] === L.LANDMARK.MEADOW),
    at = meadows[0];
  check(meadows.length === 1, `flower meadows: ${meadows.length}`);
  check(m.rock[at] === VB['world/geology'].ROCK.LIMESTONE && VB['sim/crops'].farmable(m, at), 'on limestone, tillable');
  const ring = Array.from(m.nb.slice(at * 6, at * 6 + 6));
  check(
    [at, ...ring].every((j) => L.hayBonus(m, j) === L.BONUS.hay),
    'more hay on it and round it',
  );
  const says = L.effects(m, at).map((e) => e.name);
  check(says.includes('Hay') && says.includes('Ploughed'), `the flower meadow tells: ${says}`);
  const st = VB.sim.seed(m, 3, 'populous'),
    f = st.farmsteads.find((x) => x.household !== null && x.meadows.some((q) => ring.includes(q.tile))),
    mown = f.meadows.find((q) => ring.includes(q.tile)),
    before = mown.inherent;
  check(m.landmark[at] === L.LANDMARK.MEADOW, 'it stands when the farms are laid');
  const why = (use) =>
    Land.bar(
      st,
      at,
      use,
      () => true,
      new Set(),
      () => true,
    );
  const field = why('field'),
    hay = why('meadow');
  check(!/landmark/.test(`${field}${hay}`), `the landmark bars a field or a meadow: ${field}, ${hay}`);
  const lost = G.flowerHay(m, at);
  check(lost > 5 && lost < 30, `the hay lost, in rations: ${lost}`);
  check(NG.ploughUp(st, at) !== '' && NG.ploughUp(st, at) === '', 'ploughed up once');
  check(!L.kindAt(m, at) && L.hayBonus(m, ring[0]) === 1 && G.flowerHay(m, at) === 0, 'ploughed up, it is gone');
  check(Math.abs(mown.inherent * L.BONUS.hay - before) < 1e-9, `the meadow beside it: ${before} to ${mown.inherent}`);
}
// a spring and an oak painted by hand keep what they do through a save, and one taken away gets it back when the land is put back (undo)
{
  const make = () => {
      const it = VB.gen.generate(7, { cols: 120, rows: 85 });
      let r;
      while (!(r = it.next()).done);
      return r.value;
    },
    m = make(),
    free = (i) => !m.water[i] && !m.river[i] && !m.landmark[i] && !m.dev?.[i],
    at = m.water.findIndex((x, i) => free(i) && m.tJan[i] < 0),
    tree = m.water.findIndex((x, i) => i > at + 5 * m.COLS && free(i) && m.gdd[i] > VB['gen/biomes'].COVER.oakGdd + 50),
    Cl = VB['sim/climate'];
  check(Cl.normalDates(m, at).frost !== null, 'frost before the spring');
  L.setLandmark(m, at, L.LANDMARK.SPRING);
  L.setLandmark(m, tree, L.LANDMARK.OAK);
  L.layNormal(m, [at, tree]);
  const WC = VB['world/climate'],
    some = [at, tree, m.N - 1],
    whole = WC.tiles(m),
    part = WC.tiles(m, some); // layNormal asks for the tiles it lays alone
  check(
    ['tJan', 'tJul', 'gdd'].every((k) => some.every((i) => part[k][i] === whole[k][i])),
    'the normal of a few tiles is not as reckoned with all of them',
  );
  check(Cl.normalDates(m, at).frost === null, 'the painted spring bars the frost at once');
  check(Cl.tileDates(m, -1).dates[6 * at] === 255, 'nor does it freeze in the hardest winter');
  const data = JSON.parse(JSON.stringify(VB['sim/saves'].save(VB.sim.seed(m, 7, 'founders')))),
    back = make();
  VB['sim/saves'].load(back, data);
  check(back.tJan[at] >= L.BONUS.springJan - 1e-6, `the painted spring after a load: January ${back.tJan[at]}`);
  check(L.forageBonus(back, tree) === L.BONUS.forage, 'the painted oak after a load');
  const again = make(),
    base = VB['gen/cover'].keep(again),
    old = L.landmarks(again).find((i) => again.landmark[i] === L.LANDMARK.OAK);
  L.setLandmark(again, old, L.LANDMARK.NONE);
  check(L.forageBonus(again, old) === 1, 'no bonus once the oak is gone');
  VB['gen/cover'].restore(again, base);
  check(L.forageBonus(again, old) === L.BONUS.forage, 'the oak put back gives again');
  // what the tile panel says of them, and nothing by hand stands on them
  check(
    L.effects(again, old).some((e) => e.name === 'Foraging' && e.much === '×1.5'),
    'the oak tells its bonus',
  );
  check(!L.effects(again, sea).some((e) => e.kind === L.LANDMARK.OAK), 'no oak told of out at sea');
  let laid = null;
  try {
    laid = VB.sim.seed(again, 7, 'manual', [{ farm: old }]);
  } catch (e) {
    check(e.place !== undefined, `a farm on the oak: ${e.message}`);
  }
  check(!laid || !laid.farmsteads.some((f) => f.house === old), 'a farm placed by hand on the oak');
}
// switched off (page/options): a world with none, no islet raised and no ground warmed; a save says so, so that a load raises the same land
{
  const make = (landmarks) => {
      const it = VB.gen.generate(6, { cols: 120, rows: 85, landmarks });
      let r;
      while (!(r = it.next()).done);
      return r.value;
    },
    [on, off] = [make(true), make(false)],
    data = JSON.parse(JSON.stringify(VB['sim/saves'].save(VB.sim.seed(off, 6, 'founders')))),
    land = (m) => m.water.reduce((n, x) => n + (x ? 0 : 1), 0);
  check(L.landmarks(off).length === 0 && L.landmarks(on).length > 0, 'landmarks switched off');
  check(land(on) === land(off) + 2, `the raised islet: ${land(on)} tiles of land against ${land(off)}`);
  check(data.landmarks === false, 'the save tells of no landmarks');
  const back = make(data.landmarks !== false);
  VB['sim/saves'].load(back, data);
  check(L.landmarks(back).length === 0 && land(back) === land(off), 'loaded without landmarks');
  check(VB['sim/saves'].save(VB.sim.seed(on, 6, 'founders')).landmarks === true, 'the save tells of landmarks');
}
// the share of farm country round a tile (summed by rows) is that of a walk over the neighbours, at the map's edges and corners too
{
  const share = VB['gen/landmarks'].farmCountry(w),
    { SOIL, VEG } = VB['world/terrain'],
    good = (i) => !w.water[i] && !w.river[i] && w.soil[i] === SOIL.TILL && w.veg[i] === VEG.GRASS;
  let off = 0,
    some = 0;
  for (const reach of [6, 9])
    for (let i = 0; i < w.N; i += i < 3 * w.COLS || i > w.N - 3 * w.COLS ? 1 : 7) {
      const seen = new Set([i]);
      let ring = [i];
      for (let r = 0; r < reach; r++) {
        const next = [];
        for (const t of ring)
          for (let d = 0; d < 6; d++) {
            const j = w.nb[t * 6 + d];
            if (j >= 0 && !seen.has(j)) (seen.add(j), next.push(j));
          }
        ring = next;
      }
      seen.delete(i);
      const n = [...seen].filter(good).length / (3 * reach * (reach + 1));
      if (n > 0) some++;
      if (n !== share(i, reach)) off++;
    }
  check(some > 100 && !off, `farm country counted wrong round ${off} tiles (${some} have some)`);
}
if (failed) {
  console.error(`${failed} landmark checks failed`);
  process.exit(1);
}
console.log(`landmarks ok: ${all.map((i) => `${L.nameOf(w, i)} (${L.LANDMARKS[w.landmark[i]].key})`).join(', ')}`);
