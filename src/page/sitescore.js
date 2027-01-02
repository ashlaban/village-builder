// @sys page/sitescore: the House sites overlay (Kim, 14 Dec 2026): each tile shaded by what it carries as a house site (sim/livelihood
// siteCarried: the hours a person a year that feeding a household takes there), with a small label per tile near the played farm
// ---- the House sites overlay ----
// A tile's worth is sim/carry's: the household of CARRY.people fed from the ways to food round the site (its fields within reach, not
// the house's own tile, the fishing, the meadows it could make) filled best first, with what its water lacks. The label: the number the shade
// reads (hours a person a year, start-up spread in; Kim, 23 Dec 2026), greyed the ways it fills (fields, fish, meadow), then the whole
// start-up in hours (sim/livelihood siteStartup), which that number already counts a share of, so no plus sign; a site that cannot
// carry the household is labelled with why (no land, more fields than two hands can till, more hours than they can work) and shaded the
// poorest. Land in use (a house, a field, a meadow, the green) is no site and lends nothing. The shade is a place on one ramp (viridis,
// poor to good) between the most hours and the fewest on the map, the HSSITE_ENDS most extreme sites at each end left out: the few worst
// stretched the scale, and were not among the first scored, so the colours jumped when they came. Scoring a medium map takes about 2 s, so
// it goes on over the frames, a few ms in each: first the tiles round the played farm, then a few all over the map, which give the scale,
// then the rest from the middle of the view outward, shaded as they come (Kim, 2 Jan 2027: nothing was seen until all was scored). The
// scores outlive the overlay being put away; once the land in use has changed (looked for every HSSITE_EVERY seconds) only the tiles near
// enough to the change to read it are scored again. The shade is drawn again only when a tile's band changed.
const HSSITE_RAMP = [0x440154, 0x46327e, 0x365c8d, 0x277f8e, 0x1fa187, 0x4ac16d, 0xa0da39, 0xfde725], // poor to good (viridis)
  HSSITE_EVERY = 5,
  HSSITE_MS = [12, 3], // ms of a frame for the scoring: of a map not scored before, and of one that is
  HSSITE_SCALE = 48, // one tile in so many gives the scale before the rest is scored
  HSSITE_ENDS = 0.02, // the share of the sites beyond each end of the scale
  HSSITE_SHOW = 250, // ms between two drawings of the shade as it comes, at least
  HSSITE_STEPS = 6;
let hsSiteMesh = null, // the shades, one mesh (page/overlays hexShade)
  hsSiteOn = false,
  hsSiteAt = -1,
  hsSiteFor = null,
  hsSiteBand = null,
  hsSiteWorths = null,
  hsSiteRange = null, // [fewest, most] hours of the scale; null until known
  hsSiteRound = null, // the scoring under way
  hsSiteRead = null, // what the last round read: {used, wells, t}
  hsSiteLaid = 0, // rounds done: the labels are laid again after each
  hsSiteRun = null, // the run the sites were scored on: the game's, or the editor's (edit.sim), or the bare world's
  hsBare = null, // the world with nobody on it (sim/scenarios bareState), for the editor before anything is laid (Kim, 20 Dec 2026)
  hsSiteLabels = null,
  hsNewG = null; // the line beyond which a new farm founds a village
// The run the sites are read from: the game's or the editor's laid run, else the bare world's, made once a world.
function hsRunNow() {
  if (st) return st;
  if (!hsBare || hsBare.w !== w) hsBare = VB['sim/scenarios'].bareState(w);
  return hsBare;
}
// Every tile's worth as a house site: [tile, Carry] for the tiles where a house may stand, with the map's least and most hours a person.
// What the water at tile i lacks, in hours a year: the less of the land's own (sim/water siteLack) and of the walk to a village's well.
function hsSiteLack(i, wells) {
  const Wa = VB['sim/water'],
    { hexSteps } = VB['sim/hex'],
    speed = VB['sim/rules'].SPEED;
  let f = Wa.siteLack(w, i);
  for (const c of wells) f = Math.min(f, Wa.lack(hexSteps(w, i, c) / speed));
  return f;
}
// What an overlay shows of a site: of its reckoning only this is kept (Kim's Populous game crashed on opening it, 31 Dec 2026: every
// field and meadow each of 15,000 sites could have was kept too, 180 MB).
/** @typedef {{cost: number | null, startup: number | null, short: string | null, used: {kind: string}[]}} HsSite */
// The ways of a site, one list for all the sites with the same.
const hsSiteKinds = new Map();
function hsSiteUsed(used) {
  const k = used.map((u) => u.kind).join();
  let list = hsSiteKinds.get(k);
  if (!list) hsSiteKinds.set(k, (list = used.map(({ kind }) => ({ kind }))));
  return list;
}
const hsSiteWells = (run) =>
  run.villages.filter((v) => v.well !== null && w.fresh[v.well] === VB['world/water'].FRESH.WELL).map((v) => v.well);
// Scores `tiles` into `out` one at a time, resting after each.
/** @param {Iterable<number>} tiles @param {Map<number, HsSite>} out */
function* hsSiteScores(run, tiles, wells, out) {
  const Lv = VB['sim/livelihood'],
    free = (t) => !run.used.has(t),
    houses = Lv.housesOf(run),
    built = VB['sim/fieldplans'].builtTiles(run);
  for (const i of tiles) {
    const s = Lv.siteCarried(run, i, free, hsSiteLack(i, wells), houses, built);
    if (s) {
      const startup = Lv.siteStartup(run, i, s);
      out.set(i, { cost: Lv.siteYearly(s, startup), startup, short: s.short, used: hsSiteUsed(s.used) });
    } else out.delete(i);
    yield;
  }
}
// Every tile once, in the order they are scored: those round the played farm (its labels and the build menu's card read them), one in
// HSSITE_SCALE all over the map, then the rest from the middle of the view outward. `scale`: how many come before the rest.
function hsSiteTiles() {
  const { hexSteps } = VB['sim/hex'],
    f = st && played() >= 0 ? farmOf(st.pawns[played()]) : null,
    far = new Float64Array(w.N),
    all = Array.from({ length: w.N }, (_, i) => i);
  let scale = 0;
  for (const i of all) {
    if (f && hexSteps(w, i, f.house) <= HSSITE_STEPS) far[i] = -2;
    else if (i % HSSITE_SCALE === 0) far[i] = -1;
    else far[i] = (w.hx[i] - cam.x) ** 2 + (w.hy[i] - cam.y) ** 2;
    if (far[i] < 0) scale++;
  }
  return { tiles: all.sort((a, b) => far[a] - far[b] || a - b), scale };
}
// The tiles whose worth may read a change on tiles `changed`: as far as a meadow is looked for, or as two houses share a water.
function hsSiteNearTo(changed) {
  const { bfs } = VB['sim/hex'],
    reach = Math.max(VB['sim/meadows'].MEADOW_FAR, 2 * (VB['sim/rules'].FISH.reach + 1)),
    out = new Set();
  for (const c of changed) for (const i of bfs(w, c, reach, () => true).dist.keys()) out.add(i);
  return out;
}
// The shade reads the hours a person a year with the start-up spread over the head's making years (sim/livelihood siteYearly; Kim, 20 Dec).
// fewer hours the better: the fewest at the ramp's top; a site that carries nobody at its foot
const hsSiteBandOf = (v, lo, hi) =>
  v === null
    ? 0
    : Math.max(0, Math.min(HSSITE_RAMP.length - 1, Math.floor(((hi - v) / (hi - lo || 1)) * HSSITE_RAMP.length)));
// Begins a round if there is anything to score: every tile for another run or world, or a year's season on (the waters' fish), or a
// well dug or dry; else those near the land taken in use or left since the last.
function hsBeginSites() {
  hsSiteAt = time;
  const run = hsRunNow(),
    wells = hsSiteWells(run),
    read = { used: new Set(run.used), wells: wells.join(), t: run.t || 0 },
    was = hsSiteRead,
    whole =
      !was ||
      hsSiteFor !== w ||
      run !== hsSiteRun ||
      was.wells !== read.wells ||
      Math.abs(read.t - was.t) > Sim.SEASON_DAYS * Sim.DAY;
  /** @type {Iterable<number>} */
  let tiles,
    scale = 0;
  if (whole) ({ tiles, scale } = hsSiteTiles());
  else {
    const changed = [...read.used]
      .filter((i) => !was.used.has(i))
      .concat([...was.used].filter((i) => !read.used.has(i)));
    if (!changed.length) return;
    tiles = hsSiteNearTo(changed);
  }
  if (hsSiteFor !== w || run !== hsSiteRun) hsSiteWorths = hsSiteRange = null;
  hsSiteFor = w;
  hsSiteRun = run;
  hsSiteRead = read;
  const first = !hsSiteWorths; // the map not scored before: shown as it comes
  hsSiteWorths = hsSiteWorths || new Map(); // read as it fills
  hsSiteRound = {
    steps: hsSiteScores(run, tiles, wells, hsSiteWorths),
    n: 0,
    of: whole ? w.N : 0,
    first,
    scale,
    next: 0,
  };
  hsLayNewLine(run);
}
// The round goes on for this frame's share; done, the shades are drawn, and of a map not scored before as they come too.
function hsScoreSites() {
  const r = hsSiteRound,
    until = performance.now() + HSSITE_MS[r.first ? 0 : 1];
  do {
    if (r.steps.next().done) {
      hsSiteRound = null;
      hsShowSites(true);
      return;
    }
    r.n++;
  } while (performance.now() < until);
  if (!r.first || r.n < r.scale || performance.now() < r.next) return;
  const t0 = performance.now();
  hsShowSites(!hsSiteRange);
  const t1 = performance.now();
  r.next = t1 + Math.max(HSSITE_SHOW, 10 * (t1 - t0));
}
// The sites scored so far shown: the shades, the labels and, `scale`, the scale taken from them.
function hsShowSites(scale) {
  if (scale) hsScaleSites();
  hsSiteLaid++;
  hsDrawSites();
  redraw('marks');
}
// The scale: the fewest and the most hours of the sites scored, but for HSSITE_ENDS of them at each end.
function hsScaleSites() {
  const costs = Float64Array.from([...hsSiteWorths.values()].filter((s) => s.cost !== null).map((s) => s.cost)).sort(),
    at = (share) => costs[Math.round(share * (costs.length - 1))];
  if (costs.length) hsSiteRange = [at(HSSITE_ENDS), at(1 - HSSITE_ENDS)];
  else hsSiteRange = hsSiteRound ? null : [Infinity, -Infinity]; // none feeds anybody, of the few scored first or of them all
  hsSiteKey();
}
function hsDrawSites() {
  if (!hsSiteRange) return;
  const [lo, hi] = hsSiteRange,
    band = new Uint8Array(w.N).fill(255);
  for (const [i, s] of hsSiteWorths) band[i] = hsSiteBandOf(s.cost, lo, hi);
  if (hsSiteBand && band.every((b, i) => b === hsSiteBand[i])) return;
  hsSiteBand = band;
  if (!hsSiteMesh) {
    hsSiteMesh = hexShade(HSSITE_RAMP, 0.6);
    L.sitescore.addChildAt(hsSiteMesh.mesh, 0);
  }
  hsSiteMesh.lay(band);
}
// The line beyond which a new farm founds a village of its own (Kim, 27 Dec 2026): round the land nearer than that to a village's centre
// (sim/torp newLand), over land alone; dark under gold, so that it reads on every shade.
const HS_GOLD = 0xffc93c,
  HS_LINE = 0x3a2a12;
let hsNewLine = [], // its pieces, each the corners it goes through, [x, y, x, y, ...], and whether it closes on itself
  hsNewZ = 0; // the zoom it is drawn for: it is never thinner on the screen than a few pixels
function hsLayNewLine(run) {
  const { newLand } = VB['sim/torp'],
    far = new Uint8Array(w.N);
  const edges = [];
  hsNewLine = [];
  hsNewZ = 0;
  if (!run.villages.some((v) => !v.dissolved)) return;
  for (let i = 0; i < w.N; i++) far[i] = newLand(run, i) ? 1 : 0;
  for (let i = 0; i < w.N; i++)
    if (!far[i])
      for (let d = 0; d < 6; d++) {
        const j = w.nb[i * 6 + d];
        if (j >= 0 && far[j] && !(w.water[i] && w.water[j]))
          edges.push([corner(i, EDGE[d] - 30, 1), corner(i, EDGE[d] + 30, 1)]);
      }
  hsNewLine = hsJoined(edges);
}
// Edges joined end to end into pieces: at any corner two of them meet, or one ends (at the water). A line of loose edges with round ends
// took 30 MB, made anew at each step of a zoom.
function hsJoined(edges) {
  const key = ([x, y]) => `${Math.round(x * 4)},${Math.round(y * 4)}`,
    at = new Map(),
    left = new Set(edges),
    out = [];
  for (const e of edges) for (const p of e) at.set(key(p), [...(at.get(key(p)) || []), e]);
  const walk = (e0, from) => {
    const pts = [...from];
    let e = e0,
      p = from;
    while (e) {
      left.delete(e);
      p = key(e[0]) === key(p) ? e[1] : e[0];
      pts.push(...p);
      e = at.get(key(p)).find((x) => left.has(x));
    }
    const closed = key(p) === key(from);
    out.push({ pts: closed ? pts.slice(0, -2) : pts, closed });
  };
  for (const e of edges) for (const p of e) if (left.has(e) && at.get(key(p)).length === 1) walk(e, p); // from its open ends
  for (const e of edges) if (left.has(e)) walk(e, e[0]); // the rest are rings
  return out;
}
function hsDrawNewLine() {
  if (hsNewZ && Math.abs(Math.log(cam.z / hsNewZ)) < 0.15) return;
  hsNewZ = cam.z;
  if (!hsNewG) {
    hsNewG = new PIXI.Graphics();
    L.sitescore.addChild(hsNewG);
  }
  hsNewG.clear();
  for (const [width, color] of [
    [Math.max(w.R * 0.3, 6 / cam.z), HS_LINE],
    [Math.max(w.R * 0.17, 3.5 / cam.z), HS_GOLD],
  ]) {
    for (const { pts, closed } of hsNewLine) hsNewG.poly(pts, closed);
    if (hsNewLine.length) hsNewG.stroke({ width, color });
  }
}
// Why a site carries nobody, in a word.
const HSSITE_SHORT = { land: 'no land', fields: 'few hands', hands: 'few hands' };
// The key: every band of the ramp, best first, each with the most hours a person in it (Kim, 17 Dec 2026: more gradations); the poorest
// holds the sites that feed nobody too.
function hsSiteKey() {
  const known = !!hsSiteRange,
    [lo, hi] = hsSiteRange || [0, 0],
    n = HSSITE_RAMP.length,
    sw = (c) => `<i class="rock" style="background:${hex6(c)};opacity:0.6"></i>`,
    // band k holds hours from hi - (k + 1) (hi - lo) / n to hi - k (hi - lo) / n: its worst edge
    upTo = (k) => Math.round(hi - (k * (hi - lo)) / n),
    rows = [];
  if (lo <= hi)
    for (let k = n - 1; k >= 0; k--)
      rows.push(
        `<li data-mark="${!known ? '…' : k ? `${upTo(k)}h` : `>${upTo(1)}h`}">${sw(HSSITE_RAMP[k])} ` +
          (!known
            ? 'reading the land'
            : k === n - 1
              ? `best: up to ${upTo(k)}h a person a year`
              : k === 0
                ? `poorest: more than ${upTo(1)}h, or feeds nobody`
                : `up to ${upTo(k)}h`) +
          '</li>',
      );
  if (hsRunNow().villages.length)
    rows.push(
      `<li data-mark="new village"><i class="line" style="border-color:${hex6(HS_GOLD)}"></i> beyond it a new farm founds a village</li>`,
    );
  $('siteKey').innerHTML =
    '<h2 class="menu-label">House sites</h2><ul>' +
    (rows.join('') || '<li>No site on this map</li>') +
    '</ul><p>Colour: hours a person a year to feed a household of five here, with the start-up spread over ' +
    `${VB['sim/fieldplans'].SITE.years} years, fewer the better. Label: the same hours, what feeds it, and the whole start-up: the hours ` +
    'to build the house and make its fields (felling, grubbing, clearing, breaking) before the first harvest.</p>';
}
function hsSetSites(on) {
  hsSiteOn = on;
  L.sitescore.visible = on;
  if (on) {
    if (hsSiteWorths && !hsSiteBand) hsDrawSites(); // scored before the overlay was let go of
    if (!hsSiteRound) hsBeginSites();
    hsSiteKey();
  }
}
function hsRefreshSites() {
  if (!hsSiteOn) return;
  const run = hsRunNow(),
    other = run !== hsSiteRun || hsSiteFor !== w;
  if (other || (!hsSiteRound && time - hsSiteAt >= HSSITE_EVERY)) hsBeginSites();
  if (hsSiteRound) hsScoreSites();
  hsDrawNewLine();
  // the editor has no played farm to label round: every tile in view is labelled when zoomed in, as the terrain overlays are; zoomed
  // out, there as in the game, each group of tiles by the best site in it
  if (hsSiteBand && !u2Editing && !groupLevel()) {
    if (hsSiteLabels) hsSiteLabels.clear();
  } else if (hsSiteBand) {
    if (!hsSiteLabels) hsSiteLabels = tileLabels(L.sitescore);
    hsSiteLabels.lay(
      {
        value: (i) => hsSiteWorths.get(i) || null,
        label: (s) =>
          s.cost === null
            ? HSSITE_SHORT[s.short] || s.short
            : [`${Math.round(s.cost)}h`, '\n', `(${Math.round(s.startup)}h)`],
        join: (vs) => vs.reduce((a, b) => ((b.cost ?? Infinity) < (a.cost ?? Infinity) ? b : a)),
        least: 0,
      },
      `${hsSiteLaid}|${hsSiteRange}`,
    );
  }
}
// Let go of while put away (page/overlays): the drawing goes, the scores stay, some 1 MB, as they take seconds to make again.
function hsReleaseSites() {
  hsSiteBand = null;
  if (hsSiteMesh) hsSiteMesh.clear();
  if (hsSiteLabels) hsSiteLabels.clear();
}
function hsResetSites() {
  hsReleaseSites();
  hsSiteFor = hsSiteWorths = hsSiteRange = hsSiteRound = hsSiteRead = hsSiteRun = null;
  hsSiteNear = { house: -1, tiles: [] };
  if (hsSiteOn) hsBeginSites();
}
// The ways a site's food comes from, as icons: grain for fields, fish, and butter for the meadows' herd.
const HSSITE_ICON = { field: 'grain', fish: 'fish', meadow: 'butter' };
const hsSiteWays = (s) => s.used.map((u) => goodIcon(HSSITE_ICON[u.kind] || u.kind)).join('');
// ---- the labels: the tiles within HSSITE_STEPS steps of the played farm's house, as marks on the land (page/ui2land landMarks) ----
let hsSiteNear = { house: -1, tiles: [] };
function hsSiteMarks(f) {
  if (!hsSiteOn || !f || !hsSiteWorths) return [];
  if (hsSiteNear.house !== f.house) {
    const dist = VB['sim/hex'].bfs(w, f.house, HSSITE_STEPS, () => true).dist;
    hsSiteNear = { house: f.house, tiles: [...dist.keys()] };
  }
  const out = [];
  for (const i of hsSiteNear.tiles) {
    const s = hsSiteWorths.get(i);
    if (!s) continue;
    out.push({
      id: `s${i}`,
      tile: i,
      cls: 'u2-ylab',
      html:
        s.cost === null
          ? `<span class="dull">${HSSITE_SHORT[s.short] || s.short}</span>`
          : `<span>${Math.round(s.cost)}h</span><span class="dull">(${hsSiteWays(s)})</span>` +
            `<span>${actIcon('build')}${Math.round(s.startup)}h</span>`,
    });
  }
  return out;
}
registerOverlay({
  id: 'sitescore',
  name: 'House sites',
  icon: 'plots',
  group: 'people',
  set: hsSetSites,
  refresh: hsRefreshSites,
  reset: hsResetSites,
  release: hsReleaseSites,
  layer: L.sitescore,
  keyEl: $('siteKey'),
});
