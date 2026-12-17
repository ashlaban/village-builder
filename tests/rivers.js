// @suite integration
// @suite extended --extended
// Rivers (VB-111): courses, catchment and sources; nothing built on a river; watered fields; village sites near rivers; decorations clear.
// Fords (VB-112): deterministic, each joins two banks, one on every course of 5 land tiles or more; routes cross rivers only at fords.
// Every rule on two 48 by 34 islands of tests/lib/probe.js (VB-856). --extended, at night: the default island at seeds 7 and 42, where
// the counts are a statistic of whole islands' generated geography (ten sources or more, a course through a lake, more than 20 crossings).
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  Rv = VB['gen/rivers'],
  Dr = VB['draw/rivers'],
  Flow = VB['world/rivers'];
const { RIVER, GROUND, fertility, byRiver } = VB['sim/crops'],
  { findRoute } = VB['sim/routes'],
  { passable } = VB['sim/walking'],
  { siteScore } = VB['sim/layout'],
  { bfs, land, landComponents } = VB['sim/hex'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('RIVERS FAIL:', m);
  }
};
const EXT = process.argv.includes('--extended'),
  { island, generate, ROOMY, RIVER_GATHERS } = require('./lib/probe.js');
const GATHERS = EXT ? Rv.RIVERS.gathers : RIVER_GATHERS;
const world = (seed) => (EXT ? generate(seed, {}) : island(seed, ROOMY)),
  anew = (seed) => (EXT ? world(seed) : generate(seed, ROOMY));
const SOURCES = [VB['world/biomes'].B.HILLS, VB['world/biomes'].B.MOUNTAIN, VB['world/biomes'].B.MARSH];
let lakeCourses = 0,
  watered = 0,
  fords = 0,
  crossed = 0,
  made = 0;
for (const seed of EXT ? [7, 42] : [11, 13]) {
  const w = world(seed),
    again = anew(seed);
  check(
    Buffer.compare(Buffer.from(w.river.buffer), Buffer.from(again.river.buffer)) === 0,
    `seed ${seed}: river differs between generations`,
  );
  check(
    Buffer.compare(Buffer.from(w.riverTo.buffer), Buffer.from(again.riverTo.buffer)) === 0,
    `seed ${seed}: riverTo differs between generations`,
  );
  // the name by flow (world/rivers, Kim, 23 November) is the name the drawn width gave at R = 28, on the island and at every flow
  const byWidth = (x, i) =>
    !x.river[i] ? null : Dr.width(x, i) < 8 ? 'Brook' : Dr.width(x, i) < 16 ? 'Stream' : 'River';
  const all = { HW: w.HW, river: Uint16Array.from({ length: 65536 }, (_, k) => k) };
  check(
    w.R === 28 &&
      Array.from(w.river.keys()).every((i) => Flow.kind(w, i) === byWidth(w, i)) &&
      Array.from(all.river.keys()).every((i) => Flow.kind(all, i) === byWidth(all, i)),
    `seed ${seed}: a river's name by flow differs from its name by drawn width at R = 28`,
  );
  const up = new Int32Array(w.N);
  for (let i = 0; i < w.N; i++) if (w.riverTo[i] >= 0) up[w.riverTo[i]]++;
  const comp = landComponents(w),
    sources = [];
  for (let i = 0; i < w.N; i++) {
    const to = w.riverTo[i];
    if (w.river[i]) check(!w.water[i] && to >= 0, `seed ${seed}: river tile ${i} is water or has no course`);
    if (to < 0) continue;
    check(w.nb.slice(i * 6, i * 6 + 6).includes(to), `seed ${seed}: tile ${i} drains to ${to}, not a neighbour`);
    if (w.water[i]) {
      check(w.biome[i] === VB['world/biomes'].B.LAKE, `seed ${seed}: course through sea tile ${i}`);
      lakeCourses++;
      continue;
    }
    // every course runs on, without a loop, to the sea
    let j = i,
      n = 0;
    while (j >= 0 && !w.ocean[j] && n++ < w.N) j = w.riverTo[j];
    check(j >= 0 && w.ocean[j], `seed ${seed}: the course from tile ${i} does not reach the sea`);
    if (!w.water[to])
      check(
        w.river[to] >= w.river[i],
        `seed ${seed}: catchment falls from ${w.river[i]} to ${w.river[to]} at tile ${to}`,
      );
    if (!up[i]) {
      sources.push(i);
      // in the hills, or where the water first gathers enough when its valley has no hills
      check(
        SOURCES.includes(w.biome[i]) || w.river[i] >= Math.round(GATHERS),
        `seed ${seed}: river rises at tile ${i} in biome ${w.biome[i]} gathering ${w.river[i]}`,
      );
    }
  }
  check(sources.length >= (EXT ? 10 : 1), `seed ${seed}: only ${sources.length} river sources`);
  // by drainage basin (VB-342): the mouth of the map's largest catchment is a river's, and it carries that catchment
  const { down, order } = Rv.drainage(w),
    acc = new Float64Array(w.N);
  for (const i of order) acc[i] = w.water[i] ? 1 : 0.5 + w.hm[i];
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    if (!w.ocean[down[i]]) acc[down[i]] += acc[i];
  }
  let mouth = -1;
  for (const i of order) if (!w.water[i] && w.ocean[down[i]] && (mouth < 0 || acc[i] > acc[mouth])) mouth = i;
  check(
    w.river[mouth] === Math.round(acc[mouth]),
    `seed ${seed}: the largest basin (${Math.round(acc[mouth])}) has river ${w.river[mouth]} at its mouth`,
  );
  // a river wherever enough water gathers (Kim, 15 Dec 2026): a land tile whose catchment reaches RIVERS.gathers is on a course,
  // unless its water meets the sea, a lake or a river within RIVERS.own land tiles
  for (const i of order) {
    if (w.water[i] || acc[i] < GATHERS || w.riverTo[i] >= 0) continue;
    let own = 0;
    for (let j = i; !w.ocean[j] && w.riverTo[j] < 0; j = down[j]) if (!w.water[j]) own++;
    check(
      own < Rv.RIVERS.own,
      `seed ${seed}: tile ${i} gathers ${Math.round(acc[i])} and runs ${own} tiles, but no river`,
    );
  }
  // a lake that gathers enough has its outlet course, however short its way to the sea
  for (const i of order)
    if (w.water[i] && !w.ocean[i] && !(w.water[down[i]] && !w.ocean[down[i]]) && acc[i] >= GATHERS)
      check(w.riverTo[i] >= 0, `seed ${seed}: the lake at tile ${i} gathers ${Math.round(acc[i])} but has no outlet`);
  // fords: the same every time; each joins two banks; every reach of 5 land tiles or more (from a source or a confluence down to the
  // next confluence, a lake or the sea) has one
  check(
    Buffer.compare(Buffer.from(w.crossing.buffer), Buffer.from(again.crossing.buffer)) === 0,
    `seed ${seed}: fords differ between generations`,
  );
  const walked = new Uint8Array(w.N);
  for (let i = 0; i < w.N; i++)
    if (w.crossing[i]) {
      fords++;
      check(
        w.river[i] && !w.water[i] && w.crossing[i] === 1,
        `seed ${seed}: crossing ${w.crossing[i]} at tile ${i}, river ${w.river[i]}`,
      );
      const dry = [0, 1, 2, 3, 4, 5].map((k) => {
        const j = w.nb[i * 6 + k];
        return j >= 0 && !w.water[j] && !w.river[j];
      });
      check(
        dry.filter((d, k) => d && !dry[(k + 5) % 6]).length >= 2,
        `seed ${seed}: ford ${i} does not join two banks`,
      );
    }
  for (let s = 0; s < w.N; s++) {
    if (
      !w.river[s] ||
      w.water[s] ||
      (up[s] === 1 && !w.water[w.nb.slice(s * 6, s * 6 + 6).find((j) => j >= 0 && w.riverTo[j] === s)])
    )
      continue;
    const reach = [];
    for (let i = s; i >= 0 && w.river[i] && !w.water[i] && (i === s || up[i] < 2) && !walked[i]; i = w.riverTo[i]) {
      walked[i] = 1;
      reach.push(i);
    }
    check(
      reach.length < 5 || reach.some((i) => w.crossing[i]),
      `seed ${seed}: a reach of ${reach.length} tiles from ${s} has no ford`,
    );
  }
  // routes between the banks of a ford step on no river tile but a ford
  for (let i = 0, n = 0; i < w.N && n < 40; i++) {
    if (!w.crossing[i]) continue;
    const banks = w.nb.slice(i * 6, i * 6 + 6).filter((j) => j >= 0 && passable(w, j) && !w.river[j]);
    const a = banks[0],
      b = banks.find((j) => !w.nb.slice(a * 6, a * 6 + 6).includes(j) && j !== a);
    if (b === undefined) continue;
    const p = findRoute(w, a, b);
    check(
      p && p.every((t) => !w.river[t] || w.crossing[t]),
      `seed ${seed}: the route between the banks of ford ${i} wades the river elsewhere`,
    );
    if (p && p.some((t) => w.crossing[t])) crossed++;
    n++;
  }
  // a site 1 to 3 steps over land from a river scores RIVER.site[steps] higher than it would without that term
  let site = -1,
    steps = 0;
  for (let i = 0; i < w.N && site < 0; i++) {
    if (w.biome[i] !== VB['world/biomes'].B.MEADOW || w.river[i] || siteScore(w, i) < 0) continue;
    for (const [j, d] of bfs(w, i, 3, land(w)).dist)
      if (w.river[j] && (site < 0 || d < steps)) {
        site = i;
        steps = d;
      }
  }
  const keep = RIVER.site.slice(),
    withRiver = siteScore(w, site);
  RIVER.site.fill(0);
  const without = siteScore(w, site);
  keep.forEach((x, k) => {
    RIVER.site[k] = x;
  });
  check(
    site >= 0 && RIVER.site[steps] > 0 && Math.abs(withRiver - without - RIVER.site[steps]) < 1e-9,
    `seed ${seed}: site ${site}, ${steps} steps from a river, gains ${withRiver - without}`,
  );
  // decorations: an item in the middle of a river line goes, one well away from any river stays
  const t = sources[0],
    b = Dr.lines(w, t)[0][5],
    far = w.river.findIndex((x, i) => !x && !w.water[i] && !byRiver(w, i));
  const items = [
    { t: 'stone', x: b[0], y: b[1] },
    { t: 'stone', x: w.hx[far], y: w.hy[far] },
  ];
  check(
    Dr.thin(w, items, VB['world/grid'].hexLocator(w)).length === 1 && items[0].x === w.hx[far],
    `seed ${seed}: thin keeps ${items.length} items`,
  );
  // nothing built on a river; fields carry their watered fertility, also after a season of making new fields (a year at night)
  for (const scenario of ['founders', 'heirs']) {
    const st = Sim.seed(world(seed), seed, scenario);
    const n0 = st.farmsteads.reduce((n, f) => n + f.fields.length, 0);
    Sim.advance(st, EXT ? Sim.YEAR : Sim.SEASON_DAYS * Sim.DAY);
    made += st.farmsteads.reduce((n, f) => n + f.fields.length, 0) - n0;
    for (const v of st.villages)
      check(!st.w.river[v.center], `seed ${seed} ${scenario}: village ${v.name} has its green on a river`);
    for (const f of st.farmsteads) {
      check(!st.w.river[f.house], `seed ${seed} ${scenario}: ${f.name} stands on a river`);
      for (const fd of f.fields) {
        check(!st.w.river[fd.tile], `seed ${seed} ${scenario}: a field of ${f.name} lies on a river`);
        // its ground's fertility: a wood broken to a field is meadow now (VB-1525)
        const gb = VB['world/biomes'].BIOMES.findIndex((b) => b.key === fd.ground),
          base = GROUND.soil[st.w.soil[fd.tile]].inherent * (GROUND.wood[gb] ?? 1),
          wet = byRiver(st.w, fd.tile);
        check(
          Math.abs(fd.inherent - fertility(st.w, fd.tile, gb)) < 1e-9 &&
            Math.abs(fd.inherent - base * (wet ? 1 + RIVER.irrigation : 1)) < 1e-9,
          `seed ${seed} ${scenario}: a field of ${f.name} has fertility ${fd.inherent}, by the river ${wet}`,
        );
        if (wet) {
          watered++;
          check(
            fd.inherent > base,
            `seed ${seed} ${scenario}: a watered field of ${f.name} is no more fertile (${fd.inherent})`,
          );
        }
      }
    }
  }
}
// A course through a lake keeps to the water: a beach below the lake's spill level is no shortcut out of the lake and back in.
// Tiles: 0 sea, 1 the outlet, 2, 4 and 5 one lake, 3 a low beach between the outlet and lake tile 4 (Kim, 15 Dec: odd rivers on the
// shores of large lakes, Founders medium seed 951576).
{
  const links = [[1], [0, 2, 3], [1, 5], [1, 4], [3, 5], [2, 4]],
    nb = new Int32Array(36).fill(-1);
  links.forEach((js, i) => js.forEach((j, k) => (nb[i * 6 + k] = j)));
  const he = Float64Array.from([-1, 0.1, -0.1, 0.01, -0.1, -0.1]),
    water = Uint8Array.from([1, 0, 1, 0, 1, 1]),
    ocean = Uint8Array.from([1, 0, 0, 0, 0, 0]);
  const { down } = Rv.drainage({ N: 6, nb, he, water, ocean });
  check(down[4] === 5, `lake tile 4 drains to ${down[4]}, not through the lake (5)`);
  check(down[3] === 1 || down[3] === 4, `the beach drains to ${down[3]}`);
}
if (EXT) check(lakeCourses > 0, 'no river runs through a lake at seeds 7 and 42');
check(watered > 0, 'no field is watered by a river');
check(made > 0, 'no field is made in play');
check(crossed > (EXT ? 20 : 0), `only ${crossed} routes between the banks of a ford take a ford`);
if (failed) process.exit(1);
console.log(
  `rivers ok: ${lakeCourses} lake tiles on courses, ${watered} watered fields, ${fords} fords, ${crossed} crossings, ${made} fields made in play`,
);
