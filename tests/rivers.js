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
  C = VB['gen/climate'],
  Dr = VB['draw/rivers'],
  Flow = VB['world/rivers'];
const { RIVER, GROUND, fertility, byRiver } = VB['sim/crops'],
  { findRoute } = VB['sim/routes'],
  { passable } = VB['sim/walking'],
  { siteScore } = VB['sim/layout'],
  { bfs, land, landComponents } = VB['sim/hex'],
  { tinyWorld, tileAt } = require('./lib/tiny.js');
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
const SOURCES = Rv.SOURCES; // by the ground's layers (Kim, 17 Dec 2026): a marsh's peat, a hillside's thin soil, bare rock
let lakeCourses = 0,
  watered = 0,
  fords = 0,
  crossed = 0,
  made = 0;
for (const seed of EXT ? [7, 42] : [10, 15]) {
  // 10, 15 (11, 13 before lakes stood at their own level and marsh spread to any height, 20 Dec 2026)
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
        SOURCES.includes(w.soil[i]) || w.river[i] >= Math.round(GATHERS),
        `seed ${seed}: river rises at tile ${i} on soil ${w.soil[i]} gathering ${w.river[i]}`,
      );
    }
  }
  check(sources.length >= (EXT ? 10 : 1), `seed ${seed}: only ${sources.length} river sources`);
  // by drainage basin (VB-342): the mouth of the map's largest catchment is a river's, and it carries that catchment
  // the world's one drainage (gen/climate drain), as the tiles read it (gen/rivers tileDrain; Kim, 19 Dec 2026)
  const raw = C.rawWet(w),
    { down, order, acc } = Rv.tileDrain(
      w,
      { ...C.drain(w.elev, w.CW, w.CH, raw), mean: C.landMean(raw, w.elev) },
      w.CW,
      w.STEP,
    );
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
      if (w.river[i] < Flow.KIND.brook) continue; // a brook is waded anywhere (Kim, 19 Dec 2026)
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
  // a mouth and a lake's outlet pass through the middle of their hex side and leave some of it on both hands (Kim, 22 Dec 2026)
  for (let i = 0; i < w.N; i++) {
    if (!w.river[i] || !w.water[w.riverTo[i]]) continue;
    const to = w.riverTo[i],
      side = [(w.hx[i] + w.hx[to]) / 2, (w.hy[i] + w.hy[to]) / 2];
    for (const line of Dr.lines(w, i).filter((l) => !l.trib)) {
      const p = line.findLast((q) => q[3] === 1);
      check(
        Math.hypot(p[0] - side[0], p[1] - side[1]) < 0.01 && p[2] < 0.8 * w.R,
        `seed ${seed}: the mouth of river tile ${i} is ${p[2]} wide at ${p[0]}, ${p[1]}, off its hex side`,
      );
    }
  }
  // the course over the small hexes (Kim, 25 Dec 2026): each inflow's from side to side of its own tile, a step at a time, and the line of the
  // tile above ends where this one's begins, its water in no other tile; a tributary ends on the course it joins
  const C2 = VB['world/courses'],
    N = VB['world/nested'],
    off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (let i = 0; i < w.N; i++) {
    if (!w.river[i]) continue;
    const to = w.riverTo[i],
      ls = Dr.lines(w, i),
      trunk = ls.find((l) => !l.trib);
    check(ls.filter((l) => !l.trib).length === 1, `seed ${seed}: river tile ${i} has no one main course`);
    for (const l of ls) {
      const wet = l.filter((p) => p[3] === 1),
        far = wet.map((p) => {
          const x = Math.abs(p[0] - w.hx[i]),
            y = Math.abs(p[1] - w.hy[i]);
          return Math.max(x, x / 2 + (y * Math.sqrt(3)) / 2) - w.HW / 2;
        });
      check(Math.max(...far) < 4, `seed ${seed}: the river of tile ${i} runs ${Math.max(...far)} outside it`);
      if (l.trib)
        check(
          Math.min(...trunk.map((p) => off(p, l[l.length - 1]))) < w.HW / 7,
          `seed ${seed}: a tributary in tile ${i} ends off the course it joins`,
        );
    }
    if (w.water[to]) continue;
    const end = trunk[trunk.length - 1];
    check(
      Dr.lines(w, to).some((l) => off(l[0], end) < 0.01),
      `seed ${seed}: the river breaks off between tiles ${i} and ${to}`,
    );
    const cells = C2.throughBed(w, to, i);
    check(
      cells.length > 0 &&
        cells.every(
          (c, k) =>
            Math.floor(c / 49) === to && (!k || [0, 1, 2, 3, 4, 5].some((d) => N.beside(w, cells[k - 1], d) === c)),
        ),
      `seed ${seed}: the small hexes of river tile ${to} do not hang together`,
    );
  }
  // white water by the drop to the next tile: none under 8 m or on a brook, rapids from 8 m, a fall from 20 m (Kim, 22 Dec 2026)
  for (let i = 0; i < w.N; i++) {
    if (!w.river[i]) continue;
    const drop = Flow.dropOf(w, i),
      want = w.river[i] < Flow.KIND.brook || drop < 8 ? 0 : drop < 20 ? 1 : 2;
    check(Flow.whiteOf(w, i) === want, `seed ${seed}: river tile ${i} drops ${drop} m and shows white water ${want}`);
  }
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
    Sim.advance(st, EXT ? Sim.YEAR : 2 * Sim.SEASON_DAYS * Sim.DAY); // the first of them in frozen ground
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
// a river out of a lake that a brook joins on its first tile: what is drawn at the middle of the tile (the chevron, a fall, the rapids'
// boulders) lies there, not out toward the lake, and in the overview the river begins at the lake's shore
{
  const w = tinyWorld(['.......', 'o.....~', '.......']),
    out = tileAt(w, 1, 1),
    lake = tileAt(w, 0, 1);
  for (let c = 1; c < 6; c++) {
    w.river[tileAt(w, c, 1)] = 200;
    w.riverTo[tileAt(w, c, 1)] = tileAt(w, c + 1, 1);
  }
  w.riverTo[lake] = out;
  const spring = [...w.nb.slice(out * 6, out * 6 + 6)].find((j) => j >= 0 && !w.water[j] && !w.river[j]);
  w.river[spring] = Flow.KIND.brook;
  w.riverTo[spring] = out;
  const main = Dr.lines(w, out).find((l) => !l.trib),
    middle = main.filter((p) => p[3] === 1)[5],
    tips = [],
    ctx = new Proxy(
      { path: [] },
      {
        get: (t, k) =>
          k === 'beginPath'
            ? () => (t.path = [])
            : k === 'lineTo'
              ? (x, y) => t.path.push([x, y])
              : k === 'stroke'
                ? () => t.strokeStyle === 'rgba(232,244,240,0.85)' && tips.push(...t.path)
                : k in t
                  ? t[k]
                  : () => ({ addColorStop() {} }),
        set: (t, k, v) => ((t[k] = v), true),
      },
    );
  Dr.drawChunk(w, ctx, VB['draw/bake'].LV[0], 0, 0, true);
  check(
    tips.some(([x, y]) => Math.hypot(x - middle[0], y - middle[1]) < 0.01),
    `the chevron of a tile out of a lake is not at its middle, ${middle.slice(0, 2)}: ${tips.join(' ')}`,
  );
  const seen = new Uint8Array(w.N),
    { heads, downstream } = VB['world/courses'],
    starts = heads(w, Flow.KIND.brook).map((h) => downstream(w, h, seen).pts[0]),
    shore = [(w.hx[lake] + w.hx[out]) / 2, (w.hy[lake] + w.hy[out]) / 2];
  check(
    starts.length === 2 && starts.some((p) => Math.hypot(p[0] - shore[0], p[1] - shore[1]) < 0.01),
    `in the overview no river begins at the lake a brook joins: ${starts.map((p) => p.slice(0, 2)).join(' ')}`,
  );
}
// the overview leaves out of a chunk only the courses that do not show there: whatever a chunk that holds the whole island draws inside a
// smaller chunk, or a texel off it, the smaller one draws too
{
  const isle = world(EXT ? 7 : 10),
    w = { ...isle, river: isle.river.map((x) => 8 * x) }, // the small island's brooks as streams, which the overview shows
    scale = 0.25,
    drawn = (size, cx, cy) => {
      const at = [],
        put = (x, y) => at.push(x, y),
        ctx = { moveTo: put, lineTo: put, createLinearGradient: () => ({ addColorStop() {} }) };
      for (const k of ['setTransform', 'beginPath', 'closePath', 'fill']) ctx[k] = () => {};
      Dr.drawChunk(w, ctx, { size, scale }, cx, cy, false);
      return at;
    },
    all = drawn(1e5, 0, 0),
    size = 400,
    px = 1 / scale;
  let missed = 0,
    fewer = 0;
  for (let cy = 0; cy * size < w.H; cy++)
    for (let cx = 0; cx * size < w.W; cx++) {
      const here = drawn(size, cx, cy),
        has = new Set();
      for (let k = 0; k < here.length; k += 2) has.add(`${here[k]},${here[k + 1]}`);
      if (here.length < all.length) fewer++;
      for (let k = 0; k < all.length; k += 2) {
        const [x, y] = [all[k] - cx * size, all[k + 1] - cy * size];
        if (x > -px && y > -px && x < size + px && y < size + px && !has.has(`${all[k]},${all[k + 1]}`)) missed++;
      }
    }
  check(all.length > 0 && fewer > 0 && !missed, `the overview's chunks miss ${missed} points of the rivers in them`);
}
if (EXT) check(lakeCourses > 0, 'no river runs through a lake at seeds 7 and 42');
check(watered > 0, 'no field is watered by a river');
check(made > 0, 'no field is made in play');
check(crossed > (EXT ? 20 : 0), `only ${crossed} routes between the banks of a ford take a ford`);
if (failed) process.exit(1);
console.log(
  `rivers ok: ${lakeCourses} lake tiles on courses, ${watered} watered fields, ${fords} fords, ${crossed} crossings, ${made} fields made in play`,
);
