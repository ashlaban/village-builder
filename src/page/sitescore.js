// @sys page/sitescore: the Site overlay (Kim, 14 Dec 2026): each tile shaded by its worth as a house site, scored from the land round it
// (sim/layout siteWorth), with a small label per tile near the played farm: the grain a year its farm would give and, greyed, the hours a
// year it would cost
// ---- the Site overlay ----
// A tile's worth is sim/layout siteWorth's: the best three tiles a field may lie on within a farm's reach (FIELD_REACH), not the house's
// own, their grain a year (barley on their land) over the hours a year (their work, the walks out to them, a couple's day's water). Land
// in use (a house, a field, a meadow, the green) is no site and lends no field. The shade is a place on one ramp (viridis, poor to good)
// by the worth's place between the poorest and the best site on the map. The worths change only with the land in use, so the map is
// scored again at most every HSSITE_EVERY seconds and drawn again only when a tile's band changed.
const HSSITE_RAMP = [0x440154, 0x46327e, 0x365c8d, 0x277f8e, 0x1fa187, 0x4ac16d, 0xa0da39, 0xfde725], // poor to good (viridis)
  HSSITE_EVERY = 5,
  HSSITE_STEPS = 6;
let hsSiteG = null,
  hsSiteOn = false,
  hsSiteAt = -1,
  hsSiteFor = null,
  hsSiteBand = null,
  hsSiteWorths = null,
  hsSiteRange = [0, 0];
// Every tile's worth as a house site: [tile, {grain, hours, score}] for the tiles where a house may stand, with the map's least and most.
// The day's water of a couple at tile i: the less of the land's own (sim/water siteFetch) and the walk to a village's well, by the steps.
function hsSiteFetch(i, wells) {
  const Wa = VB['sim/water'],
    n = VB['sim/layout'].sitePeople(),
    { hexSteps } = VB['sim/hex'],
    speed = VB['sim/rules'].SPEED;
  let f = Wa.siteFetch(w, i, n);
  for (const c of wells) f = Math.min(f, Wa.dayFetch(hexSteps(w, i, c) / speed, n).hours);
  return f;
}
function hsSiteScores() {
  const L = VB['sim/layout'],
    free = (t) => !st || !st.used.has(t),
    wells = st
      ? st.villages
          .filter((v) => v.well !== null && w.fresh[v.well] === VB['world/water'].FRESH.WELL)
          .map((v) => v.well)
      : [],
    out = new Map();
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < w.N; i++) {
    const s = L.siteWorth(w, i, free, hsSiteFetch(i, wells));
    if (!s) continue;
    out.set(i, s);
    lo = Math.min(lo, s.score);
    hi = Math.max(hi, s.score);
  }
  return { out, lo, hi };
}
const hsSiteBandOf = (v, lo, hi) =>
  Math.max(0, Math.min(HSSITE_RAMP.length - 1, Math.floor(((v - lo) / (hi - lo || 1)) * HSSITE_RAMP.length)));
function hsDrawSites() {
  if (!w) return;
  hsSiteAt = time;
  const { out, lo, hi } = hsSiteScores(),
    band = new Uint8Array(w.N).fill(255);
  for (const [i, s] of out) band[i] = hsSiteBandOf(s.score, lo, hi);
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
  hsSiteKey();
}
// The worth as the key and the labels give it: rations of grain an hour.
const hsSiteNumber = (v) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1));
function hsSiteKey() {
  const [lo, hi] = hsSiteRange,
    sw = (c) => `<i class="rock" style="background:${hex6(c)};opacity:0.6"></i>`;
  $('siteKey').innerHTML =
    '<h2 class="menu-label">House sites</h2><ul>' +
    `<li>${sw(HSSITE_RAMP[0])} poorest, ${hsSiteNumber(lo)} ${goodIcon('grain')} an hour</li>` +
    `<li>${sw(HSSITE_RAMP[HSSITE_RAMP.length - 1])} best, ${hsSiteNumber(hi)} ${goodIcon('grain')} an hour</li></ul>` +
    '<p>A farm here: its three best fields within reach, not the house tile. Label: grain a year, (hours a year).</p>';
}
function hsSetSites(on) {
  hsSiteOn = on;
  L.sitescore.visible = on;
  hsSiteFor = null;
  if (on) hsDrawSites();
}
function hsRefreshSites() {
  if (hsSiteOn && time - hsSiteAt >= HSSITE_EVERY) hsDrawSites();
}
function hsResetSites() {
  hsSiteFor = null;
  hsSiteWorths = null;
  if (hsSiteG) hsSiteG.clear();
  if (hsSiteOn) hsDrawSites();
}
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
      html: `<span>${Math.round(s.grain)}${goodIcon('grain')}</span><span class="dull">(${Math.round(s.hours)}h)</span>`,
    });
  }
  return out;
}
registerOverlay({
  id: 'sitescore',
  name: 'House sites',
  icon: 'land',
  group: 'people',
  set: hsSetSites,
  refresh: hsRefreshSites,
  reset: hsResetSites,
  layer: L.sitescore,
  keyEl: $('siteKey'),
});
