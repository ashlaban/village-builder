// @suite fast
// @suite integration --integration
// @suite soak --extended
// Worn paths (VB-094): crossings count on open land, fields and meadows, not on houses, greens or water, the count halves in a game year, stages with a margin, the page is told,
// and in a run the wear sits where pawns walk; generated villages start worn in (VB-114); the map's trails reach their neighbours and keep
// trees off paths and lanes. Three cases: the thresholds, wear and fading on the probe village (npm test); with --integration (verify,
// VB-853) the scenarios' worn-in start and a populous season on small generated islands, then lanes laid by hand round every house and
// green for the ways' rules; with --extended (at night, as it shows what a small island cannot) the default island's populous year, whose
// statistics (the worn-in counts, a quarter of the houses with a way to their door) need a whole island's traffic.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  P = VB['sim/paths'],
  Look = VB['draw/paths'],
  Roads = VB['draw/roads'];
const { generated } = require('./lib/worlds.js');
const { YEAR_DAYS } = VB['sim/rules'],
  { PATHS } = VB['sim/walking'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('PATHS FAIL:', m);
  }
};
const probe = require('./lib/probe.js');

// Thresholds are tunables: test transitions and hysteresis around the current values.
for (let stage = 1; stage <= 3; stage++) {
  const threshold = PATHS.at[stage];
  check(P.stageOf(threshold - 1, stage - 1) === stage - 1, 'below rise threshold');
  check(P.stageOf(threshold, stage - 1) === stage, 'at rise threshold');
  check(P.stageOf((threshold * (1 + PATHS.keep)) / 2, stage) === stage, 'hysteresis retains stage');
  check(P.stageOf(threshold * PATHS.keep - 1, stage) < stage, 'below retention threshold');
}
check(P.stageOf(0, 3) === 0, 'no wear has no stage');

const st = probe.state(),
  w = st.w;
w.wear.fill(0);
w.worn.fill(0);
check(
  w.wear instanceof Float32Array && w.worn instanceof Uint8Array && w.wear.every((x) => x === 0),
  'a new world has no wear',
);
const house = st.farmsteads[0].house,
  open = w.nb.slice(house * 6, house * 6 + 6).find((j) => j >= 0 && !w.dev[j] && !w.water[j]);
const field = st.farmsteads[0].fields.length ? st.farmsteads[0].fields[0].tile : -1;
P.tread(w, house);
P.tread(w, open);
if (field >= 0) {
  P.tread(w, field);
  check(w.wear[field] === 1 && w.dev[field] === 1, 'a field counts a crossing as open land does');
  w.wear[field] = 0;
}
check(w.dev[house] === 3, 'a house is marked as a house');
check(w.wear[house] === 0 && w.wear[open] === 1, 'a house wears no path; open land counts one crossing');
// fading: a lane's count halves in a game year and the stage follows; the page hears of each change
w.wear[open] = 1000;
st.pathDirty.clear();
P.fadeWear(st);
check(w.worn[open] === 3 && st.pathDirty.has(open), 'a count of 1000 is a lane, and the page is told');
st.pathDirty.clear();
for (let d = 1; d < YEAR_DAYS; d++) P.fadeWear(st);
check(Math.abs(w.wear[open] - 500) < 1, `after a year a count of 1000 is ${w.wear[open].toFixed(1)}, not 500`);
check(w.worn[open] === 2 && st.pathDirty.has(open), 'a count of 500 is a path');
for (let d = 0; d < 5 * YEAR_DAYS; d++) P.fadeWear(st);
check(
  w.wear[open] < PATHS.at[1] * PATHS.keep && w.worn[open] === 0,
  `an unused lane is gone in five years (${w.wear[open].toFixed(1)} left)`,
);
for (let d = 0; d < 6 * YEAR_DAYS; d++) P.fadeWear(st);
check(w.wear[open] === 0, 'a count under half a crossing is dropped');

const integration = process.argv.includes('--integration'),
  extended = process.argv.includes('--extended');
if (!integration && !extended) {
  if (failed) process.exit(1);
  console.log('paths ok: crossings, excluded tiles, fading and hysteresis');
  process.exit(0);
}
// generated villages start worn in (VB-114), but the founders, who arrive on unmade land
const world = (seed) => {
  return generated(seed);
};
const island = (scenario) => (extended ? Sim.seed(world(7), 7, scenario) : probe.scenario(scenario, 7));
// (a 36 by 26 island has a tenth of the default's land: its 5 trodden tiles and a path stand for the default's 60 and 10)
const pop = island('populous'),
  pw = pop.w,
  start = P.stageCounts(pw),
  heirs = P.stageCounts(island('heirs').w);
check(
  extended ? start[1] > 60 && start[2] > 10 : start[1] > 5 && start[2] > 0,
  `populous starts with trodden/path/lane ${start.slice(1).join('/')}`,
);
check(heirs[1] + heirs[2] > 0, `heirs start with trodden/path/lane ${heirs.slice(1).join('/')}`);
check(
  P.stageCounts(island('founders').w)
    .slice(1)
    .every((n) => n === 0),
  'the founders start with worn paths',
);
// a populous run: wear where pawns walk, never on houses, greens or water, on fields and meadows too; stages agree with the counts
const ran = extended ? 'a populous year' : 'a populous season';
Sim.advance(pop, extended ? Sim.YEAR : Sim.YEAR / 4);
P.fadeWear(pop); // the day's fade: a house raised since the last one (a plot's) keeps its tile's wear till then (sim/paths fadeWear)
let worn = 0,
  onBuilt = 0,
  bad = 0,
  onFields = 0;
for (let i = 0; i < pw.N; i++) {
  if (pw.wear[i] > 0 && (pw.water[i] || pw.dev[i] > 1)) onBuilt++;
  if (pw.worn[i] && pw.dev[i] === 1) onFields++;
  if (pw.worn[i]) worn++;
  if (!(pw.wear[i] >= 0) || pw.worn[i] > 3 || (pw.worn[i] && pw.wear[i] < PATHS.at[pw.worn[i]] * PATHS.keep)) bad++;
}
check(worn > 20, `only ${worn} worn tiles after ${ran}`);
check(onBuilt === 0, `${onBuilt} worn houses, greens or water tiles`);
check(onFields > 0, `no way is worn over a field or meadow after ${ran}`);
check(bad === 0, `${bad} tiles whose stage does not fit their count`);
const counts = P.stageCounts(pw);
// On the small island too few households share a way for lanes to stand at every door and green: lay one by hand on each open tile round
// every house and green, a little more worn round the clock, so that each of the rules below has many cases.
const laid = new Set(),
  WAY = VB['world/nested'];
if (integration) {
  const lay = (c) => {
    const ring = [0, 1, 2, 3, 4, 5].map((k) => pw.nb[c * 6 + k]),
      free = (j) => j >= 0 && !pw.water[j] && !(pw.dev[j] > 1) && !pw.river[j];
    P.layWay(
      pw,
      [...ring, ring[0]].map((j) => (free(j) ? j : -1)),
      3,
    ); // the way itself, over the small hexes
    for (let k = 0; k < 6; k++) {
      const j = ring[k];
      if (!free(j) || laid.has(j)) continue;
      laid.add(j);
      pw.wear[j] = PATHS.at[3] * (1.2 + k / 10);
      pw.worn[j] = P.stageOf(pw.wear[j], 0);
    }
  };
  for (const f of pop.farmsteads) lay(f.house);
  for (const v of pop.villages) if (v.green) lay(v.center);
  // and a green of open land all round (houses close round the villages' own), so that sides beside a way join it
  const open = (j) => j >= 0 && !pw.water[j] && !pw.dev[j] && !pw.river[j] && !laid.has(j);
  const g = pw.dev.findIndex((d, i) => open(i) && [0, 1, 2, 3, 4, 5].every((k) => open(pw.nb[i * 6 + k])));
  check(g >= 0, 'no open tile for a green');
  if (g >= 0) {
    pw.dev[g] = 2;
    pw.wear[g] = 0;
    pw.worn[g] = 0;
    lay(g);
  }
  check(laid.size > 20 && [...laid].every((j) => pw.worn[j] === 3), `${laid.size} lanes laid by hand`);
}
// the roads drawn (draw/roads, Kim 22 Dec 2026): the network's curves by tile
const net = Roads.network(pw),
  all = [...net.byTile.values()].flat(),
  dist = (x, y, c) => {
    // to a curve, by points along it
    let d = Infinity;
    for (let t = 0; t <= 1; t += 0.125) {
      const u = 1 - t;
      d = Math.min(
        d,
        Math.hypot(
          u * u * c[0] + 2 * u * t * c[2] + t * t * c[4] - x,
          u * u * c[1] + 2 * u * t * c[3] + t * t * c[5] - y,
        ),
      );
    }
    return d;
  };
const drawnNear = (x, y, r) => all.some((c) => dist(x, y, c) < r);
// a house's way leaves by its gate, and by no other side
let doors = 0;
for (const f of pop.farmsteads) {
  const h = f.house,
    side = pw.gate[h];
  for (let k = 0; k < 6; k++) {
    const j = pw.nb[h * 6 + k];
    if (j < 0 || side < 0) continue;
    const there = drawnNear((pw.hx[h] + pw.hx[j]) / 2, (pw.hy[h] + pw.hy[j]) / 2, 0.15 * pw.R);
    check(!there || k === side, `house ${h}: a way crosses side ${k} of its yard, its gate is on ${side}`);
    if (there) doors++;
  }
}
// how many houses a year's traffic gives a way to their door is a statistic of a whole island (at night); laid by hand, enough have one
check(
  doors > (extended ? pop.farmsteads.length / 4 : 0),
  `only ${doors} of ${pop.farmsteads.length} houses have a way to their door`,
);
// no road runs over a yard that is not its own, or over the sea or a lake; the curves are finite and lie on their tile
const locate = VB['world/grid'].hexLocator(pw);
for (const [i, curves] of net.byTile)
  for (const c of curves) {
    check(c.every(Number.isFinite) && c[6] > 0, `tile ${i}: a broken curve ${c}`);
    check(locate(c[2], c[3], [0, 0]) === i && !pw.water[i], `tile ${i}: a curve off its tile or on water`);
  }
// a way turns gently: no piece of it bends by more than 75 degrees (where three ways meet evenly, the one run on bends by 60); and none lies in
// a river: over the water a way has a ford, whose bed is drawn on top of it
const rules = (w, name, gently = true) => {
  const { byTile, fords } = Roads.network(w),
    curves = [...byTile.values()].flat(),
    every = [...fords.values()].flat(), // a way by the edge of a tile may be at the next one's ford
    loc = VB['world/grid'].hexLocator(w);
  let sharp = 0,
    sunk = 0;
  for (const c of curves) {
    const a = [c[2] - c[0], c[3] - c[1]],
      b = [c[4] - c[2], c[5] - c[3]];
    // (a piece whose arms are shorter than half the way is wide shows no turn)
    if (
      Math.max(Math.hypot(...a), Math.hypot(...b)) > c[6] / 2 &&
      Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) > (75 / 180) * Math.PI
    )
      sharp++;
    const i = loc(c[2], c[3], [0, 0]);
    if (i < 0 || !w.river[i]) continue;
    const forded = every.some((f) => Math.hypot(c[2] - f.x, c[3] - f.y) < f.wide / 2 + 4),
      wet = VB['draw/rivers']
        .lines(w, i)
        .some((line) => line.some(([x, y, wide]) => Math.hypot(x - c[2], y - c[3]) < wide / 2 - 2)); // a way along the bank may graze the water by 2 map units
    if (wet && !forded) sunk++;
  }
  check(!gently || sharp === 0, `${name}: ${sharp} of ${curves.length} curves turn sharply`);
  check(sunk === 0, `${name}: ${sunk} of ${curves.length} curves lie in a river`);
};
rules(pw, ran);
// a network worked out again is the same, and one tile's change is told by the tiles whose curves differ
const lane = pw.worn.findIndex((s, i) => s === 3 && !pw.dev[i] && !pw.river[i]);
check(lane >= 0 || extended, 'no lane to draw');
check(Roads.changed(net, Roads.network(pw)).length === 0, 'an unchanged ground changes the roads');
// worked out in steps, as the page does over its frames, it is the network worked out whole
{
  pw.foot = new Map(pw.foot); // another wear, as the network sees it: worked out from nothing
  const steps = Roads.networkSteps(pw);
  let n = 0,
    r = steps.next();
  for (; !r.done; r = steps.next()) n++;
  check(n > 5, `the roads are worked out in ${n} steps`);
  pw.foot = new Map(pw.foot);
  check(Roads.changed(r.value, Roads.network(pw)).length === 0, 'the roads in steps are not the roads whole');
  check(r.value.byTile.size > 0, 'no roads worked out in steps');
}
if (lane >= 0) {
  // decorations: an item on a road goes; one well clear of every road stays
  const [c] = all,
    items = [{ t: 'stone', x: (c[0] + 2 * c[2] + c[4]) / 4, y: (c[1] + 2 * c[3] + c[5]) / 4 }],
    free = pw.water.findIndex((s, i) => !s && !drawnNear(pw.hx[i], pw.hy[i], 2 * pw.R));
  if (free >= 0) items.push({ t: 'stone', x: pw.hx[free], y: pw.hy[free] });
  Look.thin(pw, items, locate);
  check(items.length === (free >= 0 ? 1 : 0), `thin keeps ${items.length} items on and beside a road`);
}
// by hand, on open ground with no house or green by it: a straight way is one road along it, a lesser way beside it is no second road, a ring
// round a tile stays whole, and a few crossings draw nothing
const bare = (i) => i >= 0 && !pw.water[i] && !pw.river[i] && !pw.dev[i],
  round = (i) => [0, 1, 2, 3, 4, 5].map((k) => pw.nb[i * 6 + k]),
  hub = pw.dev.findIndex(
    (s, i) => bare(i) && round(i).every((j) => bare(j) && round(j).every((q) => !(pw.dev[q] > 1))),
  ),
  drawn = () => {
    const { byTile } = Roads.network(pw);
    return [hub, ...round(hub)].flatMap((i) => byTile.get(i) || []);
  },
  draw = (tiles, crossings) => {
    pw.foot = new Map();
    for (let k = 1; k < tiles.length; k++) VB['sim/smallhex'].laySmall(pw, [tiles[k - 1], tiles[k]], crossings);
    return drawn();
  },
  length = (curves) => curves.reduce((s, c) => s + Math.hypot(c[4] - c[0], c[5] - c[1]), 0) / pw.HW;
check(hub >= 0, 'no open ground to lay roads on');
if (hub >= 0) {
  const nb = (k) => pw.nb[hub * 6 + k],
    lane = PATHS.at[3];
  const row = draw([nb(3), hub, nb(0)], lane);
  check(
    Math.abs(length(row) - 2) < 0.35 && row.every((c) => Math.abs(c[5] - pw.hy[hub]) < 0.6 * pw.R),
    `a way over three tiles draws ${length(row).toFixed(2)} tiles, or strays from them`,
  );
  // each small hex beside the way worn too, less: still one road
  const on = [...pw.foot].flatMap(([t, { n }]) => [...n.keys()].filter((s) => n[s]).map((s) => t * 49 + s));
  for (const c of on) for (let d = 0; d < 6; d++) VB['sim/foot'].layCell(pw, WAY.beside(pw, c, d), lane / 8);
  pw.foot = new Map(pw.foot); // a new record, so the roads are worked out anew
  check(
    Math.abs(length(drawn()) - 2) < 0.6,
    `a way with lesser ways beside it draws ${length(drawn()).toFixed(2)} tiles`,
  );
  const ring = draw([0, 1, 2, 3, 4, 5, 0].map(nb), lane);
  check(length(ring) > 4, `a ring round a tile draws ${length(ring).toFixed(2)} tiles`);
  check(draw([nb(3), hub, nb(0)], 10).length === 0, 'a few crossings draw a road');
  // a house raised on a lane: the lane is gone from its yard at once, though little else of the wear has changed
  draw([nb(3), hub, nb(0)], lane);
  const over = () => (Roads.network(pw).byTile.get(hub) || []).length,
    before = over();
  pw.dev[hub] = 3;
  check(
    before > 0 && over() === 0,
    `${over()} of ${before} curves of a lane lie in the yard of the house raised on it`,
  );
  pw.dev[hub] = 0;
}
// by hand, on an island with rivers (the one above has none): a lane over a river has one ford and goes on along the banks on both sides of
// it, and lanes worn along a whole river, with the tiles beside it, keep out of the water
const rw = Sim.seed(probe.island(10, probe.ROOMY), 10, 'founders').w,
  river = [...rw.river.keys()].filter((i) => rw.river[i] && rw.crossing[i] && !rw.water[i] && !rw.dev[i]),
  land = (i) => i >= 0 && !rw.water[i] && !rw.river[i] && !rw.dev[i],
  wearDown = (ways) => {
    rw.worn.fill(0);
    rw.wear.fill(0);
    rw.foot = new Map();
    for (const way of ways) P.layWay(rw, way, 3);
    return Roads.network(rw);
  };
let over = 0;
for (const i of river)
  for (let k = 0; k < 3; k++) {
    const [a, b] = [rw.nb[i * 6 + k], rw.nb[i * 6 + k + 3]];
    if (!land(a) || !land(b)) continue;
    const { fords, byTile } = wearDown([[a, i, b]]);
    rules(rw, `a lane over the river at tile ${i}`);
    const [f, ...more] = fords.get(i) || [];
    if (!f) continue; // both tiles lie on the same bank
    const along = [...byTile.values()].flat().map((c) => (c[2] - f.x) * f.dir[0] + (c[3] - f.y) * f.dir[1]);
    check(
      !more.length && Math.min(...along) < -f.wide / 2 && Math.max(...along) > f.wide / 2,
      `a road ends in the river at tile ${i}`,
    );
    over++;
  }
check(over > 5, `only ${over} lanes laid over a river have a ford`);
wearDown(
  river.flatMap((i) => [...rw.nb.slice(6 * i, 6 * i + 6)].filter((j) => land(j) || rw.crossing[j]).map((j) => [i, j])),
);
rules(rw, 'lanes all along the rivers', false); // from bank to ford a way may turn square here: every tile about is a lane
// a way whose wear has faded wholly counts as changed (its tiles are gone from w.foot), and goes from the picture
{
  const before = Roads.network(rw);
  for (const t of [...rw.foot.keys()]) rw.foot.delete(t); // lint-allow: owner as sim/foot fadeFoot leaves a tile no one walks
  const gone = Roads.network(rw);
  check(before.byTile.size > 0 && gone.byTile.size === 0, `${gone.byTile.size} tiles still show a way faded wholly`);
}
if (failed) process.exit(1);
console.log(
  `paths ok: populous seed 7 ${extended ? 'on the default island' : 'on a 36 by 26 island'} trodden/path/lane worn in ${start
    .slice(1)
    .join(
      '/',
    )}, after ${ran} ${counts.slice(1).join('/')}${laid.size ? `, ${laid.size} lanes laid by hand round ${doors} doors` : ''}; ${all.length} curves; ${over} fords`,
);
