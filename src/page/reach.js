// @sys page/reach: the Reach overlay: land banded by one-way walking hours from the selected tile, with contours and a key
// ---- the Reach overlay (sim/routes): how far a walk is from one place ----
// The land is coloured by the walking time from an origin, by the rule the pawns choose their ways by (sim/routes reachCosts, as
// findRoute: terrain, slope, worn paths, fords and bridges, discomfort, and the ground of the season, the ice that bears included;
// unladen, one way). In a game that is the ground as it stands now; in the editor, with no run, the ground a normal winter has at
// the start date chosen (sim/climate normalGroundAt), as the map is painted. A band ends at an hour the rules compare a walk
// against, read from the rules so that it follows their tuning; a dark line runs where one band meets the next. Land further than
// the route search goes is grey, land with no way to it by land is left as it is. The origin is the
// played pawn's farm until a tile is tapped, then the tile last tapped (a house or a green as well); it is measured again every
// REACH_EVERY seconds, since paths wear and bridges are built, and drawn again
// only when a tile's band has changed. The lines are a drawing of their own, made again when the zoom halves or doubles, so that
// they stay at least REACH_LINE pixels wide. The bands are the hours of the way a walker chooses (time weighed with discomfort,
// VB-448), from the one origin only (Kim, 19 Dec 2026: one source, no way drawn between two clicks).
const REACH_COLOUR = [0xf0f921, 0xfdb42f, 0xed7953, 0xcc4778, 0x9c179e, 0x5c01a6, 0x0d0887]; // near to far (the plasma ramp)
const REACH_BEYOND = 0x5a5a5a,
  REACH_NONE = 255,
  REACH_EVERY = 2,
  REACH_LINE = 2;
let reachG = null,
  reachLines = null,
  reachZoom = 0,
  reachOn = false,
  reachFrom = -1,
  reachFor = null,
  reachAt = -1,
  reachBand = null,
  reachCost = [];
// The bands' far edges in walking hours, nearest first, each with what the rules or the design hold at it.
function reachBands() {
  const R = VB['sim/rules'],
    raw = [
      [0.25, ''],
      [0.5, ''],
      [1, 'about the next village'],
      [R.BUILD.stoneWalk, 'stone for a house'],
      [R.CLAIMS.farmHours, 'there and back in a day'],
      [R.TRAVEL.dayWalk, "a day's walk"],
      [VB['sim/routes'].ROUTE.hours, 'as far as routes go'],
    ].sort((a, b) => a[0] - b[0]),
    out = [];
  for (const [h, what] of raw) {
    const last = out[out.length - 1];
    if (last && h - last.h < 1e-9) last.what = [last.what, what].filter(Boolean).join(', ');
    else out.push({ h, what });
  }
  return out;
}
const reachTime = (h) => (h < 1 ? `${Math.round(h * 60)} min` : `${+h.toFixed(1)} h`);
// The band of every tile from `from`: its index in `bands`, bands.length beyond the last edge, REACH_NONE with no way by land.
function reachMeasure(from, bands) {
  const { reachCosts } = VB['sim/routes'],
    { passable } = VB['sim/walking'],
    speed = VB['sim/rules'].SPEED,
    targets = [],
    band = new Uint8Array(w.N).fill(REACH_NONE);
  const measure = () => {
    for (let i = 0; i < w.N; i++) if (passable(w, i)) targets.push(i);
    reachCost = reachCosts(w, from, Infinity, targets, reachCost);
  };
  const at = typeof edStartT === 'function' ? edStartT() : null;
  if (at === null) measure();
  else VB['sim/walking'].withGround(w, VB['sim/climate'].normalGroundAt(w, at), measure);
  for (let t = 0; t < targets.length; t++) {
    const c = reachCost[t];
    if (c === null) continue;
    let k = 0;
    while (k < bands.length && c / speed > bands[k].h) k++;
    band[targets[t]] = k;
  }
  return band;
}
// A band's far edge on the key strip: minutes under the hour, then hours, to the route search's reach (Kim, 17 Dec 2026).
const reachMark = (h) => (h < 1 ? `${Math.round(h * 60)}m` : `${+h.toFixed(1)}h`);
// Every band, from 0 to as far as routes go, whether or not the land shows it, so that the strip reads as one scale (Kim, 17 Dec 2026).
function reachKey(bands, seen) {
  const row = (colour, text, mark) =>
    `<li data-mark="${mark}"><i class="rock" style="background:${hex6(colour)}"></i>${text}</li>`;
  const rows =
    bands
      .map((b, k) =>
        row(
          REACH_COLOUR[k],
          `Within ${reachTime(b.h)}${b.what ? `: ${b.what}` : ''}${reachFrom >= 0 && !seen[k] ? ' (none here)' : ''}`,
          reachMark(b.h),
        ),
      )
      .join('') + row(REACH_BEYOND, 'Further, by land', `&gt;${reachMark(bands[bands.length - 1].h)}`);
  $('reachKey').innerHTML =
    reachFrom < 0
      ? `<h2 class="menu-label">Walking time</h2><ul>${rows}</ul><p>Click a tile on land to measure from it.</p>`
      : `<h2 class="menu-label">Walking time from tile ${Grid.colOf(w, reachFrom)}, ${Grid.rowOf(w, reachFrom)}</h2><ul>${rows}</ul>` +
        '<p>One way, on foot, by the way a walker chooses. No colour: no way by land.</p>';
}
function drawReach() {
  if (!w) return;
  if (!reachG) {
    reachG = hexShade([], 1);
    reachLines = new PIXI.Graphics();
    L.reach.addChild(reachG.mesh, reachLines);
  }
  const bands = reachBands().slice(0, REACH_COLOUR.length),
    from = reachFrom >= 0 && reachFrom < w.N ? reachFrom : -1,
    band = from >= 0 ? reachMeasure(from, bands) : null;
  reachAt = time;
  if (band && reachFor === w && reachBand && band.every((b, i) => b === reachBand[i])) return;
  reachG.clear();
  reachLines.clear();
  reachFor = w;
  reachBand = band;
  if (!band) {
    reachFrom = -1;
    reachKey(bands, []);
    return;
  }
  reachG.paint([...REACH_COLOUR.slice(0, bands.length), REACH_BEYOND], 0.62);
  const seen = reachG.lay(band);
  drawReachLines();
  reachKey(bands, seen);
}
// The contours: each edge between a tile and a neighbour of a further band, drawn once, from the nearer side; and a ring at the origin.
const reachZoomStep = () => Math.round(Math.log2(cam.z));
function drawReachLines() {
  const g = reachLines,
    band = reachBand,
    from = reachFrom,
    px = Math.max(w.R * 0.2, REACH_LINE / cam.z);
  g.clear();
  reachZoom = reachZoomStep();
  if (!band) return;
  let lines = 0;
  for (let i = 0; i < w.N; i++) {
    if (band[i] === REACH_NONE) continue;
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j < 0 || band[j] === REACH_NONE || band[j] <= band[i]) continue;
      edge(g, i, d);
      lines++;
    }
  }
  if (lines) g.stroke({ width: px, color: 0x1a0c2a, alpha: 0.9, cap: 'round' });
  g.circle(w.hx[from], w.hy[from], w.R * 0.75).stroke({ width: px * 1.6, color: 0x1a0c2a });
  g.circle(w.hx[from], w.hy[from], w.R * 0.75).stroke({ width: px * 0.7, color: 0xffffff });
}
// The tile to measure from, if a walk can start there; -1 keeps the origin as it is. In play it is the tile tapped, or the one whose panel
// is open (the farmstead's, a green's), and with no origin yet the played pawn's own farm, so that the overlay is never empty. Elsewhere
// it is the tile a click selected; a selected person keeps the origin.
function reachPick() {
  let t = selectionPinned && selPawn < 0 ? sel : -1;
  if (u2Live() && st && !choose) {
    const { f } = playedHouse();
    t = ui.at >= 0 ? ui.at : ui.panel && ui.panel.tile >= 0 ? ui.panel.tile : reachFrom < 0 && f ? f.house : -1;
  }
  return t >= 0 && t < w.N && VB['sim/walking'].passable(w, t) ? t : -1;
}
function setReach(on) {
  reachOn = on;
  L.reach.visible = on;
  if (!on || !w) return;
  const pick = reachPick();
  if (pick >= 0) reachFrom = pick;
  reachBand = null;
  drawReach();
}
// Each frame while the overlay is on: a newly selected tile is measured from at once, the same one again every REACH_EVERY seconds.
function refreshReach() {
  if (!reachOn || !w) return;
  const pick = reachPick();
  if (pick >= 0 && pick !== reachFrom) {
    reachFrom = pick;
    drawReach();
  } else if (reachFrom >= 0 && time - reachAt >= REACH_EVERY) drawReach();
  if (reachBand && reachZoomStep() !== reachZoom) drawReachLines();
}
// A new world: the old one's reach is wiped, and its origin forgotten.
function resetReach() {
  reachFrom = -1;
  reachBand = null;
  reachFor = null;
  if (reachG) {
    reachG.clear();
    reachLines.clear();
  }
  if (reachOn) drawReach();
}
// The H the old button named is the eye's, which hides the interface (page/input), so walking time is J, for a journey.
registerOverlay({
  id: 'reach',
  name: 'Walking time',
  key: 'j',
  icon: 'reach',
  group: 'ways',
  set: setReach,
  refresh: refreshReach,
  reset: resetReach,
  layer: L.reach,
  keyEl: $('reachKey'),
});
