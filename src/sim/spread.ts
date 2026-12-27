// @sys sim/spread [material]: forest spread into open land (VB-091): the front of open tiles beside woodland, where scrub grows to forest unless
import type { ProjectPlan, State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { B, treeStage, wooded } from '../world/biomes.ts';
import { fullTrees } from '../gen/cover.ts';
import { DAY, YEAR_DAYS } from './rules.ts';
import { on } from './events.ts';
import { costChanged } from './routes.ts';
import * as Projects from './projects.ts';
import { woodTaken } from './territory.ts';
import { forestType } from '../world/terrain.ts';
import { FELL_HOURS, GRUB_HOURS, treesTo, coverTo, opened, grown } from './forest.ts';
import { yearScale } from './grazing.ts';
import * as Land from './land.ts';
// farming, work or grazing keeps the land open; the hours scrub adds to clearing; a field let go, wild ground again after its years (VB-1527)

// @tunable GRAZE: grazing pressure (VB-136; read by forest spread, VB-091): a tile at or above keepsOpen stays open; at or above thins, its trees
// are thinned. Pressure is 1 a cow-hour (HERD.herding), halving each game year (sim/grazing). At populous medium, seed 7, year 5, the
// grazed tiles' pressure runs p10 15, p50 87, p90 219, p99 385, max 628: keepsOpen is a herd's half day on the tile, or a pasture's
// neighbour, within about a year (87% of grazed tiles); thins is a small herd's week a year, kept up (about the 90th percentile). ----
const GRAZE = { keepsOpen: 20, thins: 200 };
// design.md, Land and ecology, Forest spread (Decided; rates Agreed, Kim, 30 Oct; QUESTION_ARCHIVE.md, VB-091): open land next to forest,
// or to scrub at half cover or more, gains trees as regrowth does, full cover in `years` game years (a quarter, scrub, in about 8); at full
// cover it is forest. Grazing at or above GRAZE.thins takes trees off at `thin` of that rate. Work on a tile keeps it open `tendedDays`
// game days. Land is scrub from `scrub` of full cover (an empty farm's field is then 'scrub', sim/fields). Clearing scrub below `half`
// cover adds `scrubHours` to the clearing; at half or more it is felled and grubbed as forest.
const SPREAD = { years: 30, thin: 0.2, scrub: 0.25, half: 0.5, tendedDays: YEAR_DAYS, scrubHours: 10 };
const RATE = 1 / (SPREAD.years * YEAR_DAYS); // of full cover, a game day
// Open land the forest may take: meadow or heath (an empty farm's field lies on it), not water, a green or a house.
const open = (w: World, t: number) =>
  (w.biome[t] === B.MEADOW || w.biome[t] === B.HEATH) && !w.water[t] && w.dev[t] < 2;
// Scrub at half cover or more: it seeds its neighbours, is cut for firewood (sim/territory), and is felled and grubbed when cleared.
// @reads w.treesMax: a tile's full cover, read for each tile of the front once a game day (a hot loop; sim/forest owns and writes it)
const thick = (w: World, t: number) => !wooded(w, t) && w.treesMax[t] > 0 && w.trees[t] >= SPREAD.half * w.treesMax[t];
// Whether a neighbour of t seeds it: a forest tile, or thick scrub.
function seeded(w: World, t: number) {
  for (let d = 0; d < 6; d++) {
    const j = w.nb[t * 6 + d];
    if (j >= 0 && (wooded(w, j) || thick(w, j))) return true;
  }
  return false;
}
// @state st.front: Set of tile indexes; the open tiles the forest may take (open land beside forest or thick scrub, and every scrub
//   tile), visited once a game day (spreadForest); a tile that no longer qualifies is dropped when visited. Made at seed and at the load
//   of an older save (initFront); joined by a tile cut bare (the event cutBare of sim/forest), a house's razed, and the open neighbours of a tile that
//   becomes thick scrub or forest. Written here only.
// @state w.tended: Int32Array per tile; the game day of the last work on the tile (a clearing step, a field or meadow made, a field
//   reclaimed) plus 1, 0 for none; work keeps a tile open SPREAD.tendedDays. Written here only (tended).
// @notstock w.tended: when a tile was last worked (a day, not an amount; sim/spread)
// A field a scenario lays out gone to scrub (a ruin's) has the trees of scrub, a quarter of full cover.
function initFront(st: State) {
  const w = st.w;
  if (!w.tended) w.tended = new Int32Array(w.N);
  for (const f of st.farmsteads)
    for (const fd of f.fields)
      if (fd.stage === 'scrub' && open(w, fd.tile) && w.treesMax[fd.tile] === 0) {
        const max = fullTrees(w.seed, fd.tile, forestType(w, fd.tile));
        coverTo(w, fd.tile, max, SPREAD.scrub * max);
      }
  st.front = new Set();
  st.lapsed = new Set();
  for (let t = 0; t < w.N; t++) if (open(w, t) && (w.trees[t] > 0 || seeded(w, t))) st.front.add(t);
}
// Tile t, open land now, joins the forest's front where a wood seeds it.
function joinFront(st: State, t: number) {
  if (st.front && open(st.w, t) && seeded(st.w, t)) st.front.add(t);
}
on('cutBare', 'sim/spread', (st: State, e) => joinFront(st, e.tile));
on('razed', 'sim/spread', (st: State, e) => joinFront(st, e.tile));
// Work on tile t today keeps it open (a clearing step, a field or meadow made, a field reclaimed).
function tended(st: State, t: number) {
  st.w.tended[t] = Math.floor(st.t / DAY) + 1;
}
// @tunable LAPSE: abandoned fields (VB-1527; Kim, 23 Nov): a field let go is developed ground `grass` game years untended, then wild
// ground of its terrain again (Kim, 27 Dec 2026: a field nobody uses goes back to meadow or heath; fields turn to meadow within 1 to 2
// years, as an empty farm's do). Its soil has rested enough to be ground never farmed only after `years`, when scrub would stand on open land
// beside a wood (SPREAD.scrub of SPREAD.years), and a field a farm holds unused leaves it then (sim/fields lapseFields); estimates.
const LAPSE = { grass: 2, years: 8 };
// @state st.lapsed: Set of tile indexes; the tiles of fields let go (sim/fields' letGo) in nobody's use, visited once a game
//   day (spreadForest): developed ground (w.dev 1) that reverts (w.dev 0) LAPSE.grass years untended, and leaves it after LAPSE.years; a
//   tile farmed or built on again leaves it too. Made at seed; at the load of an older save, on the first day, from the developed tiles in nobody's use.
//   Written here only.
// Tile t was let go: it lapses from its last use (`day`, the game day of the last work on its field; today when that is not known
// and no work on the tile is dated); open land a wood seeds joins the forest's front. Lapsing is the ground's, whoever held it.
function lapse(st: State, t: number, day?: number) {
  const w = st.w;
  if (day !== undefined && Number.isInteger(day)) w.tended[t] = Math.max(w.tended[t], day + 1);
  else if (!w.tended[t]) tended(st, t);
  lapsedOf(st).add(t);
  joinFront(st, t);
}
// The lapsed ground; an older save's is found once: every developed tile (w.dev 1) in nobody's use, lapsing from today.
function lapsedOf(st: State) {
  if (st.lapsed) return st.lapsed;
  const w = st.w;
  st.lapsed = new Set();
  if (w.dev) for (let t = 0; t < w.N; t++) if (w.dev[t] === 1 && !st.used.has(t)) lapse(st, t);
  return st.lapsed;
}
VB.counter(
  'lapsedTile',
  'Tiles of fields let go visited by spreadForest, once a game day, until they revert or are used again (sim/spread; VB-1527)',
);
// Once a game day: lapsed ground taken into use again is no longer lapsed; LAPSE.grass years untended, it is wild ground of its terrain,
// walked and drawn as its biome, and after LAPSE.years never farmed to whoever breaks it next (its stones do not come back). Ground gone
// wild and claimed for a new field stays lapsed until it is broken, so that its soil is known for what it is (farmed).
function revert(st: State, day: number) {
  const w = st.w,
    lapsed = lapsedOf(st);
  for (const t of lapsed) {
    VB.count.lapsedTile++;
    if (w.dev[t] > 1 || (w.dev[t] === 1 && st.used.has(t))) {
      lapsed.delete(t);
      continue;
    }
    const idle = day - (w.tended[t] - 1);
    if (idle >= LAPSE.grass * YEAR_DAYS) wild(st, t);
    if (idle >= LAPSE.years * YEAR_DAYS) lapsed.delete(t);
  }
}
// Whether tile t is farmed land to whoever breaks it: developed ground, or gone wild fewer than LAPSE.years ago. A world being generated
// has no run, and nothing lapsed.
const farmed = (st: Pick<State, 'w'> & Partial<Pick<State, 'lapsed'>>, t: number) =>
  !!st.w.dev?.[t] || !!st.lapsed?.has(t);
// Tile t, developed ground (a field's) in nobody's use, is wild ground of its terrain again: walked and drawn as its biome.
function wild(st: State, t: number) {
  const w = st.w;
  if (w.dev[t] !== 1) return;
  Land.ground(st, t, Land.GROUND.wild);
  st.treeDirty.add(t);
  joinFront(st, t);
}
// The hours the trees on tile t add to clearing it: none without trees, SPREAD.scrubHours for scrub below half cover, a felling and a
// grubbing for thick scrub or forest (as forest, VB-031; a plot fells and grubs as steps of their own, before its clearing).
const scrubHours = (st: Pick<State, 'w'>, t: number) => {
  const w = st.w;
  if (!(w.trees[t] > 0)) return 0;
  return wooded(w, t) || thick(w, t) ? FELL_HOURS + GRUB_HOURS : SPREAD.scrubHours;
};
// Tile t is cleared of its scrub (a clearing step done, a field reclaimed): its trees are gone, and it is tended today. A field of an
// empty farm that went to forest is meadow again.
function clearScrub(st: State, t: number) {
  const w = st.w;
  tended(st, t);
  if (!(w.trees[t] > 0) && !wooded(w, t)) return;
  const wood = wooded(w, t);
  opened(w, t, wood);
  if (wood) {
    st.biomeDirty.add(t);
    st.regrow.delete(t);
  }
  st.treeDirty.add(t);
  if (wood) costChanged(st, t); // told after the tile's writes (VB-1685)
  woodTaken(st, t); // a village whose wood held it reckons its wood again, as for a tile cut bare (sim/forest)
}
// Whether farming or work keeps tile t open today: work within SPREAD.tendedDays; a household's field (in use, or its to reclaim), its
// meadow mown within the year, or other land it uses; an empty farm's field or meadow under restoration (`restoring`, made on first need).
function kept(st: State, t: number, day: number, ctx: { restoring: Set<number> | null }) {
  const w = st.w;
  if (w.tended[t] && day - (w.tended[t] - 1) < SPREAD.tendedDays) return true;
  if (!st.used.has(t)) return false;
  if (!st.owner) throw new Error('kept: st.owner is not set (sim/ownership)');
  const n = st.owner[t];
  if (n > 0) {
    const hh = st.households[n - 1];
    if (hh.dissolved || hh.farmstead === null || hh.farmstead === undefined) return true;
    const f = st.farmsteads[hh.farmstead];
    for (const fd of f.fields) if (fd.tile === t) return true;
    for (const m of f.meadows || []) if (m.tile === t) return m.mown !== null && day - m.mown < YEAR_DAYS;
    return true;
  }
  if (ctx.restoring === null) {
    const restoring = new Set<number>();
    ctx.restoring = restoring;
    Projects.forEach(st, (plan: ProjectPlan) => {
      if (plan.farm === undefined || plan.farm === null) return;
      const f = st.farmsteads[plan.farm];
      for (const fd of f.fields) restoring.add(fd.tile);
      for (const m of f.meadows || []) restoring.add(m.tile);
    });
  }
  return ctx.restoring.has(t);
}
// The trees of front tile t set to n (0 to its full cover); a tile that becomes thick scrub opens the front to its neighbours (`join`).
function setTrees(st: State, t: number, n: number, join: number[]) {
  const w = st.w,
    was = treeStage(w, t),
    wasThick = thick(w, t),
    had = w.trees[t] > 0;
  treesTo(w, t, Math.max(0, Math.min(w.treesMax[t], n)));
  if (had && !(w.trees[t] > 0)) woodTaken(st, t); // thinned bare: it leaves a village's wood
  if (!wasThick && thick(w, t)) join.push(t);
  if (treeStage(w, t) !== was) st.treeDirty.add(t);
}
// Front tile t reaches full cover: it is a wood of its place's forest type (sim/forest grown), its trees at full cover as generated
// forest's.
function becomeForest(st: State, t: number, join: number[]) {
  const w = st.w;
  grown(w, t);
  if (!st.front) throw new Error('becomeForest: st.front is not set (initFront, sim/spread)');
  st.front.delete(t);
  st.treeDirty.add(t);
  st.biomeDirty.add(t);
  costChanged(st, t);
  join.push(t);
}
VB.counter('frontTile', 'Tiles of the forest front visited by spreadForest, once a game day (sim/spread; VB-091)');
// Once a game day: each tile of the front gains trees, or is kept open, or is thinned by grazing; one that no longer qualifies leaves it.
function spreadForest(st: State) {
  const w = st.w,
    front = st.front,
    day = Math.floor(st.t / DAY),
    ctx = { restoring: null },
    join: number[] = [],
    scale = yearScale(st); // the pressure now is w.graze over the year's scale (sim/grazing, grazeOf), taken once for the pass
  revert(st, day);
  if (!front) throw new Error('spreadForest: st.front is not set (initFront, sim/spread)');
  for (const t of front) {
    VB.count.frontTile++;
    if (!open(w, t) || !(w.trees[t] > 0 || seeded(w, t))) {
      front.delete(t);
      continue;
    }
    const g = w.graze[t] / scale;
    if (g >= GRAZE.thins) {
      if (w.trees[t] > 0) setTrees(st, t, w.trees[t] - w.treesMax[t] * RATE * SPREAD.thin, join);
      continue;
    }
    if (g >= GRAZE.keepsOpen || kept(st, t, day, ctx)) continue;
    if (w.treesMax[t] === 0) coverTo(w, t, fullTrees(w.seed, t, forestType(w, t)), w.trees[t]);
    const n = w.trees[t] + w.treesMax[t] * RATE;
    if (n >= w.treesMax[t]) becomeForest(st, t, join);
    else setTrees(st, t, n, join);
  }
  // the open neighbours of new thick scrub and new forest join the front, to be visited from tomorrow
  for (const t of join)
    for (let d = 0; d < 6; d++) {
      const j = w.nb[t * 6 + d];
      if (j >= 0 && open(w, j)) front.add(j);
    }
}
export { GRAZE, SPREAD, LAPSE, initFront, spreadForest, tended, lapse, farmed, wild, scrubHours, clearScrub, thick };
