// @sys page/ground: the Ground overlay: each land tile's bedrock as a tint, its deposit as a mark, and a key of the kinds the map has
// ---- the Ground overlay (gen/geology): what lies in the ground ----
// Bedrock tints the tile; a deposit is a mark in its kind's colour: a disc for an ore, a square for clay and peat, a diamond for salt,
// flint and amber; a ring goes round a source that does not run out.
// Every deposit is known to all (Kim, 21 Dec: veins are open knowledge). The marks stand for the deposit, not its loads left, so the
// ground is redrawn only for a new world.
let groundG = null,
  groundOn = false,
  groundFor = null,
  groundAt = -1;
const ROCK_COLOUR = [0, 0xc98a8a, 0xf0e8c8, 0xe0a050, 0x56627a, 0xffffff, 0x6fae8e]; // by ROCK code: granite..soapstone
const DEPOSIT_COLOUR = [
  0, 0xc4552d, 0x8a5a2a, 0x33363c, 0x1fa98a, 0xdfe6ee, 0x7fb4e6, 0xf5c518, 0xffffff, 0x4a3526, 0x5d6675, 0xff9d1c,
]; // by DEPOSIT code: clay..amber
const DEPOSIT_MARK = ['', 'earth', 'ore', 'ore', 'ore', 'ore', 'ore', 'ore', 'gem', 'earth', 'gem', 'gem'];
const hex6 = (c) => '#' + c.toString(16).padStart(6, '0');
// A rock's or deposit's word on the key strip (page/ui2key): its name, short ("Bog iron ore" bog iron, "Salt spring" salt).
const groundWord = (name) =>
  name
    .toLowerCase()
    .replace(/ ore$/, '')
    .replace(/^lead and silver$/, 'silver')
    .replace(/ spring$/, '');
function drawGround() {
  if (!w || !w.rock) return;
  if (groundFor === w) return;
  if (!groundG) {
    groundG = new PIXI.Graphics();
    L.ground.addChild(groundG);
  }
  const g = groundG,
    R = w.R,
    rocks = Strata.ROCKS.map(() => 0),
    deps = Strata.DEPOSITS.map(() => 0);
  g.clear();
  groundFor = w;
  groundAt = time;
  for (let r = 1; r < Strata.ROCKS.length; r++) {
    for (let i = 0; i < w.N; i++)
      if (w.rock[i] === r) {
        g.poly(hexPoly(i));
        rocks[r]++;
      }
    if (rocks[r]) g.fill({ color: ROCK_COLOUR[r], alpha: 0.5 });
  }
  for (let d = 1; d < Strata.DEPOSITS.length; d++) {
    let n = 0;
    for (let i = 0; i < w.N; i++) {
      if (w.deposit[i] !== d) continue;
      n++;
      const x = w.hx[i],
        y = w.hy[i],
        m = DEPOSIT_MARK[d];
      if (m === 'earth') g.rect(x - R * 0.38, y - R * 0.38, R * 0.76, R * 0.76);
      else if (m === 'gem') g.poly([x, y - R * 0.52, x + R * 0.52, y, x, y + R * 0.52, x - R * 0.52, y]);
      else g.circle(x, y, R * 0.44);
    }
    if (!n) continue;
    deps[d] += n;
    g.fill({ color: DEPOSIT_COLOUR[d] }).stroke({ width: R * 0.09, color: 0x2a1a0c });
  }
  let endless = 0;
  for (let i = 0; i < w.N; i++)
    if (w.deposit[i] && w.depositLeft[i] === Strata.ENDLESS) {
      g.circle(w.hx[i], w.hy[i], R * 0.68);
      endless++;
    }
  if (endless) g.stroke({ width: R * 0.1, color: 0x2a1a0c });
  // the key: only the kinds the viewer sees on this map
  const row = (cls, colour, name) =>
    `<li data-word="${groundWord(name)}"><i class="${cls}" style="background:${hex6(colour)}"></i>${name}</li>`;
  $('groundKey').innerHTML =
    '<h2 class="menu-label">Bedrock</h2><ul>' +
    Strata.ROCKS.map((r, k) => (rocks[k] ? row('rock', ROCK_COLOUR[k], r.name) : '')).join('') +
    '</ul><h2 class="menu-label">Deposits</h2><ul>' +
    (Strata.DEPOSITS.map((d, k) => (deps[k] ? row(DEPOSIT_MARK[k], DEPOSIT_COLOUR[k], d.name) : '')).join('') ||
      '<li>None on this map</li>') +
    (endless ? '<li data-word="endless"><i class="ore endless"></i>Does not run out</li>' : '') +
    '</ul>';
}
function setGround(on) {
  groundOn = on;
  L.ground.visible = on;
  if (on) drawGround();
}
// Each frame while the overlay is on: a new world redraws it, looked for at most twice a second.
function refreshGround() {
  if (groundOn && time - groundAt >= 0.5) {
    groundAt = time;
    drawGround();
  }
}
// A new world: the old one's ground is wiped, and drawn anew if the overlay is on.
function resetGround() {
  groundFor = null;
  if (groundG) groundG.clear();
  if (groundOn) drawGround();
}
registerOverlay({
  id: 'ground',
  name: 'Bedrock and deposits',
  key: 'o',
  icon: 'ground',
  group: 'nature',
  set: setGround,
  refresh: refreshGround,
  reset: resetGround,
  layer: L.ground,
  keyEl: $('groundKey'),
});
