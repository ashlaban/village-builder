// @suite integration
// Hay meadows (VB-132): founders with animals make meadows by the end of year 1 (VB-780: it was by summer's end), each on a valid tile within reach; generated
// (populous) farms with animals start with theirs; farms without animals make none; the state invariants hold.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  M = VB['sim/meadows'],
  { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const { generated } = require('./lib/worlds.js');
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('MEADOWS FAIL:', m);
  }
};
const world = (seed) => {
  return generated(seed, { cols: 120, rows: 85 });
};
const B = VB['world/biomes'].B,
  SITES = [B.MEADOW, B.MARSH, B.HEATH];
function validMeadows(st, f, hh, what) {
  const reach = bfs(st.w, f.house, 12, walkable(st.w)).dist;
  for (const m of f.meadows) {
    check(reach.has(m.tile), `${what}: ${f.name}'s meadow ${m.tile} is beyond 12 steps`);
    check(
      SITES.includes(st.w.biome[m.tile]) && !st.w.river[m.tile] && !st.w.water[m.tile],
      `${what}: ${f.name}'s meadow ${m.tile} on biome ${st.w.biome[m.tile]}`,
    );
    check(
      st.owner[m.tile] === st.owner[f.house] && st.w.dev[m.tile] === 1 && st.used.has(m.tile),
      `${what}: ${f.name}'s meadow ${m.tile} not owned or used`,
    );
    const H = Sim.HERD.herding; // heath .. wet open meadow, cleared (Kim, 2 Dec)
    check(
      m.inherent >= 0.6 * H.cleared - 1e-9 && m.inherent <= H.wet * H.cleared + 1e-9,
      `${what}: meadow site value ${m.inherent}`,
    );
  }
}
const lines = [],
  noSite = [];
const late = [];
// a household keeps animals when a herd of it holds a head (an emptied sheep herd's record stays, with no ewe, ram or lamb in it)
const keeps = (st, hh) =>
  hh.herds.some((i) => {
    const h = st.herds[i];
    return h && (h.species === 'cattle' ? h.head.length > 0 : h.ewes + h.rams + h.lambs > 0);
  });
for (const seed of [7, 42]) {
  const st = Sim.seed(world(seed), seed, 'founders');
  check(
    st.farmsteads.every((f) => !f.meadows.length),
    `founders ${seed}: a meadow at the start`,
  );
  // to the end of year 1 (VB-353: five or six fields to break first, for the courses). It was the end of autumn, in time for the first
  // winter's hay; on the forested island (VB-780) open ground near the village is scarce, the first farm's meadows are poor heath and marsh
  // and take more tiles, and at seeds 7 and 42 the second farm with animals makes its first meadow in winter (a shortfall, docs/tuning.md)
  const founded = new Set(st.households.map((hh) => hh.id)); // the founders' farms; a household set up in the year breaks its fields later
  Sim.advance(st, 24 * Sim.SEASON_DAYS * 4);
  for (const hh of st.households) {
    const f = st.farmsteads[hh.farmstead];
    // on the forested island (VB-780) a farm may find no open ground for a meadow within reach: then it has none, and it is counted
    if (keeps(st, hh) && !f.meadows.length) noSite.push(`founders ${seed} ${f.name}`);
    // a wood broken to a field (VB-1525) is felled, grubbed and its timber carried home before the next field opens, so a farm breaking
    // its courses' fields in forest may come to its meadow in the spring of year 2 (a shortfall, docs/tuning.md): checked a season on
    if (founded.has(hh.id) && keeps(st, hh) && !f.meadows.length && M.chooseMeadow(st, f) >= 0) late.push([st, f]);
    // a household without animals may make a first meadow, for a cow it wants (VB-428), by the rule of tests/cowwant.js
    validMeadows(st, f, hh, `founders ${seed}`);
  }
  check(!checkState(st).length, `founders ${seed}: ` + checkState(st).slice(0, 3).join('; '));
  // VB-1653 (wood in two steps): at seed 42 Norrgården, which had no site in reach at the year's end before, finds one late in the year
  // (a tile of the wood cut bare, the woods felled on other tiles than before) and makes its meadow in the summer of year 2: two seasons
  if (late.length) Sim.advance(st, 2 * 24 * Sim.SEASON_DAYS);
  for (const [, f] of late.splice(0))
    check(
      // or it mows unclaimed land or the outland for its hay this year (f.wild; Kim, 2 Dec), its hands breaking fields first
      f.meadows.length >= 1 || M.chooseMeadow(st, f) < 0 || (f.wild ?? []).length > 0,
      `founders ${seed}: ${f.name} keeps animals and a site lies in reach, but has no meadow by the summer of year 2`,
    );
  lines.push(
    `founders ${seed}: ` +
      st.households
        .map(
          (hh) =>
            `${st.farmsteads[hh.farmstead].meadows.length}/${Math.round(M.expectedHay(st.farmsteads[hh.farmstead]))}h`,
        )
        .join(' '),
  );
}
const st = Sim.seed(world(3), 3, 'populous');
// no meadow is made on grass another farm mows this year (Kim, 26 Dec 2026)
{
  const f = st.farmsteads.find((x) => M.chooseMeadow(st, x) >= 0),
    other = st.farmsteads.find((x) => x !== f),
    t = M.chooseMeadow(st, f),
    was = other.wild;
  other.wild = [{ tile: t, phase: 'cut' }]; // lint-allow: owner a test's mown place
  check(M.chooseMeadow(st, f) !== t, 'the place a neighbour mows is passed over');
  check(
    /another farm mows/.test(String(M.meadowWhy(st, f, st.households[f.household], t))),
    `and refused: ${M.meadowWhy(st, f, st.households[f.household], t)}`,
  );
  other.wild = was; // lint-allow: owner a test's mown place
  check(M.chooseMeadow(st, f) === t, 'free again once it is no longer mown');
}
let withHerds = 0,
  covered = 0;
for (const hh of st.households) {
  const f = st.farmsteads[hh.farmstead];
  validMeadows(st, f, hh, 'populous 3');
  if (!hh.herds.length) {
    check(!f.meadows.length, `populous: ${f.name} keeps no animals but has meadows`);
    continue;
  }
  withHerds++;
  if (f.meadows.length) covered++;
  else {
    noSite.push(`populous 3 ${f.name}`);
    check(M.chooseMeadow(st, f) < 0, `populous: ${f.name} keeps animals and a site lies in reach, but has no meadow`);
  }
}
check(!checkState(st).length, 'populous: ' + checkState(st).slice(0, 3).join('; '));
{
  // near home first; only with nothing free within 6 steps, up to 12 (Kim, 27 Dec 2026)
  const M = VB['sim/meadows'],
    { gateSteps } = VB['sim/entrances'],
    st = Sim.seed(world(3), 3, 'populous');
  let near = 0,
    far = 0;
  for (const f of st.farmsteads) {
    const steps = gateSteps(st.w, f.house, 12),
      free = (t) => VB['sim/territory'].freeFor(st, t, f.village),
      a = M.chooseMeadow(st, f),
      b = M.chooseMeadow(st, f, (t) => free(t) && steps.get(t) > 6);
    if (a >= 0 && steps.get(a) <= 6) near++;
    else check(a === b, `${f.name}: with nothing near, the best of the farther land`);
    if (b >= 0) {
      far++;
      check(steps.get(b) > 6 && steps.get(b) <= 12, `${f.name}: ${steps.get(b)} steps off`);
    }
  }
  check(near > 0 && far > 0, `farms with land near ${near}, and farther ${far}`);
}
if (failed) process.exit(1);
console.log(
  `meadows ok: ${lines.join('; ')}; populous 3 tiny: ${covered} of ${withHerds} farms with animals have meadows; with animals and no site for one in reach: ${noSite.join(', ') || 'none'}`,
);
