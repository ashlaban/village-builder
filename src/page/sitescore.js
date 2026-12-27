// @sys page/sitescore: the House sites overlay (Kim, 14 Dec 2026): each tile shaded by what it carries as a house site (sim/livelihood
// siteCarried: the hours a person a year that feeding a household takes there), with a small label per tile near the played farm
// ---- the House sites overlay ----
// A tile's worth is sim/carry's: the household of CARRY.people fed from the ways to food round the site (its fields within reach, not
// the house's own tile, the fishing, the meadows it could make) filled best first, with what its water lacks. The label: the number the shade
// reads (hours a person a year, start-up spread in; Kim, 23 Dec 2026), greyed the ways it fills (fields, fish, meadow), then the whole
// start-up in hours (sim/livelihood siteStartup), which that number already counts a share of, so no plus sign; a site that cannot
// carry the household is labelled with why (no land, more fields than two hands can till, more hours than they can work) and shaded the
// poorest. Land in use (a house, a field, a meadow, the green) is no site and lends nothing. The shade is a place on one ramp (viridis,
// poor to good) between the most hours and the fewest on the map. Scoring the map takes a few hundred milliseconds on a small map, so
// it is scored again only when the land in use changed (checked every HSSITE_EVERY seconds), and drawn again only when a tile's band
// changed.
const HSSITE_RAMP = [0x440154, 0x46327e, 0x365c8d, 0x277f8e, 0x1fa187, 0x4ac16d, 0xa0da39, 0xfde725], // poor to good (viridis)
  HSSITE_EVERY = 5,
  HSSITE_STEPS = 6;
let hsSiteG = null,
  hsSiteOn = false,
  hsSiteAt = -1,
  hsSiteFor = null,
  hsSiteBand = null,
  hsSiteWorths = null,
  hsSiteRange = [0, 0],
  hsSiteUsed = -1,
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
function hsSiteScores() {
  const Lv = VB['sim/livelihood'],
    run = hsRunNow(),
    free = (t) => !run.used.has(t),
    houses = Lv.housesOf(run),
    built = VB['sim/fieldplans'].builtTiles(run),
    wells = run.villages
      .filter((v) => v.well !== null && w.fresh[v.well] === VB['world/water'].FRESH.WELL)
      .map((v) => v.well),
    out = new Map();
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < w.N; i++) {
    const s = Lv.siteCarried(run, i, free, hsSiteLack(i, wells), houses, built);
    if (!s) continue;
    const startup = Lv.siteStartup(run, i, s),
      cost = Lv.siteYearly(s, startup);
    out.set(i, { ...s, startup, cost });
    if (cost === null) continue;
    lo = Math.min(lo, cost);
    hi = Math.max(hi, cost);
  }
  return { out, lo, hi };
}
// The shade reads the hours a person a year with the start-up spread over the head's making years (sim/livelihood siteYearly; Kim, 20 Dec).
// fewer hours the better: the fewest at the ramp's top; a site that carries nobody at its foot
const hsSiteBandOf = (v, lo, hi) =>
  v === null
    ? 0
    : Math.max(0, Math.min(HSSITE_RAMP.length - 1, Math.floor(((hi - v) / (hi - lo || 1)) * HSSITE_RAMP.length)));
function hsDrawSites() {
  if (!w) return;
  hsSiteAt = time;
  const run = hsRunNow(),
    usedNow = run.used.size;
  if (hsSiteFor === w && hsSiteWorths && usedNow === hsSiteUsed && run === hsSiteRun) return;
  hsSiteUsed = usedNow;
  hsSiteRun = run;
  const { out, lo, hi } = hsSiteScores(),
    band = new Uint8Array(w.N).fill(255);
  for (const [i, s] of out) band[i] = hsSiteBandOf(s.cost, lo, hi);
  hsSiteWorths = out;
  hsSiteRange = [lo, hi];
  if (hsSiteFor === w && hsSiteBand && band.every((b, i) => b === hsSiteBand[i])) return;
  hsSiteFor = w;
  hsSiteBand = band;
  if (!hsSiteG) {
    hsSiteG = new PIXI.Graphics();
    L.sitescore.addChild(hsSiteG);
  }
  const g = hsSiteG,
    tiles = HSSITE_RAMP.map(() => []);
  g.clear();
  for (let i = 0; i < w.N; i++) if (band[i] !== 255) tiles[band[i]].push(i);
  tiles.forEach((ts, k) => {
    if (!ts.length) return;
    for (const i of ts) g.poly(hexPoly(i));
    g.fill({ color: HSSITE_RAMP[k], alpha: 0.6 });
  });
  hsLayNewLine(run);
  hsSiteKey();
}
// The line beyond which a new farm founds a village of its own (Kim, 27 Dec 2026): round the land nearer than that to a village's centre
// (sim/torp newLand), over land alone; dark under gold, so that it reads on every shade.
const HS_GOLD = 0xffc93c,
  HS_LINE = 0x3a2a12;
let hsNewLine = [], // its edges, [tile, direction]
  hsNewZ = 0; // the zoom it is drawn for: it is never thinner on the screen than a few pixels
function hsLayNewLine(run) {
  const { newLand } = VB['sim/torp'],
    far = new Uint8Array(w.N);
  hsNewLine = [];
  hsNewZ = 0;
  if (!run.villages.some((v) => !v.dissolved)) return;
  for (let i = 0; i < w.N; i++) far[i] = newLand(run, i) ? 1 : 0;
  for (let i = 0; i < w.N; i++)
    if (!far[i])
      for (let d = 0; d < 6; d++) {
        const j = w.nb[i * 6 + d];
        if (j >= 0 && far[j] && !(w.water[i] && w.water[j])) hsNewLine.push([i, d]);
      }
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
    for (const [i, d] of hsNewLine) edge(hsNewG, i, d);
    if (hsNewLine.length) hsNewG.stroke({ width, color, cap: 'round' });
  }
}
// Why a site carries nobody, in a word.
const HSSITE_SHORT = { land: 'no land', fields: 'few hands', hands: 'few hands' };
// The key: every band of the ramp, best first, each with the most hours a person in it (Kim, 17 Dec 2026: more gradations); the poorest
// holds the sites that feed nobody too.
function hsSiteKey() {
  const [lo, hi] = hsSiteRange,
    n = HSSITE_RAMP.length,
    sw = (c) => `<i class="rock" style="background:${hex6(c)};opacity:0.6"></i>`,
    // band k holds hours from hi - (k + 1) (hi - lo) / n to hi - k (hi - lo) / n: its worst edge
    upTo = (k) => Math.round(hi - (k * (hi - lo)) / n),
    rows = [];
  if (lo <= hi)
    for (let k = n - 1; k >= 0; k--)
      rows.push(
        `<li data-mark="${upTo(k)}h">${sw(HSSITE_RAMP[k])} ` +
          (k === n - 1
            ? `best: ${Math.round(lo)} to ${upTo(k)}h a person a year`
            : k === 0
              ? `poorest: up to ${upTo(k)}h, or feeds nobody`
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
  hsSiteFor = null;
  if (on) hsDrawSites();
}
function hsRefreshSites() {
  if (!hsSiteOn) return;
  if (time - hsSiteAt >= HSSITE_EVERY || (u2Editing && hsRunNow() !== hsSiteRun)) hsDrawSites();
  hsDrawNewLine();
  // the editor has no played farm to label round: every tile in view is labelled when zoomed in, as the terrain overlays are; zoomed
  // out, there as in the game, each group of tiles by the best site in it
  if (hsSiteWorths && !u2Editing && !groupLevel()) {
    if (hsSiteLabels) hsSiteLabels.clear();
  } else if (hsSiteWorths) {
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
      `${hsSiteUsed}|${hsSiteRange}`,
    );
  }
}
function hsResetSites() {
  hsSiteFor = null;
  hsSiteWorths = null;
  hsSiteUsed = -1;
  hsSiteRun = null;
  if (hsSiteG) hsSiteG.clear();
  if (hsSiteLabels) hsSiteLabels.clear();
  if (hsSiteOn) hsDrawSites();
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
  layer: L.sitescore,
  keyEl: $('siteKey'),
});
