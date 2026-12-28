// @sys page/workart: the motions of tar burning, salt boiling and hunting: their tools (parts of page/rigs), poses, and where the work is
// Kim's picks, 24 Dec 2026: turf shovelled over the tar pit, the brine stirred in its pan, the bow drawn on a roe deer. A kind's `anim`
// (sim/kinds) names its pose here.
const WP = {
  haft: 'rgb(122,92,60)',
  blade: 'rgb(160,122,78)',
  iron: 'rgb(120,124,130)',
  turf: ['rgb(92,68,46)', 'rgb(104,142,62)'], // the earth of a sod and its grass
  paddle: 'rgb(176,132,82)',
  bow: 'rgb(150,100,56)',
  string: 'rgb(236,228,206)',
  arrow: 'rgb(206,176,124)',
  pan: [96, 98, 106],
  brine: [232, 238, 238],
};
const BOW_DRAWS = [0, 9, 17]; // how far the string is pulled in each drawing of the bow
// A tool's drawings by part name: [width, height, paint], the grip at the top as the other tools' unless TOOL_GRIP has it elsewhere.
/** @type {Record<string, [number, number, (g: any) => void]>} */
const WORK_TOOLS = {
  shovel: [22, 52, (g) => shovelArt(g, false)],
  shovelTurf: [22, 52, (g) => shovelArt(g, true)],
  paddle: [
    14,
    50,
    (g) => {
      loadLine(g, WP.paddle, 2.6, [
        [3.5, 2],
        [3.5, 36],
      ]);
      loadRound(g, WP.paddle, 5, 41, 4.4, 8);
    },
  ],
  ...Object.fromEntries(BOW_DRAWS.map((pull, k) => [`bow${k}`, [40, 60, (g) => bowArt(g, pull)]])),
  ...BUILD_TOOLS, // page/buildart
};
const TOOL_GRIP = { ...Object.fromEntries(BOW_DRAWS.map((_, k) => [`bow${k}`, [0.74, 0.5]])), ...BUILD_GRIP },
  GRIP = [0.25, 0.05]; // any other tool's
function shovelArt(g, turf) {
  loadLine(g, WP.haft, 2.6, [
    [5.5, 2],
    [5.5, 38],
  ]);
  g.fillStyle = WP.blade;
  rr(g, 1.4, 36, 8.6, 13, 3);
  g.fill();
  loadLine(g, WP.iron, 2, [
    [2.6, 48.6],
    [8.8, 48.6],
  ]);
  if (!turf) return;
  g.fillStyle = WP.turf[0];
  rr(g, 7, 36, 9, 12, 3.4);
  g.fill();
  loadLine(g, WP.turf[1], 3, [
    [15.4, 38],
    [15.4, 46],
  ]);
}
// The bow, held at its middle, its string pulled back by `pull` with an arrow on it (none while it is slack).
function bowArt(g, pull) {
  const bend = pull * 0.22,
    top = [22 - bend, 3 + bend],
    foot = [22 - bend, 57 - bend],
    nock = 22 - pull;
  loadLine(g, WP.string, 1, [top, [nock, 30], foot]);
  loadLine(g, WP.bow, 3, [top, [28, 9, 30, 22], [31.4, 30, 30, 38], [28, 51, ...foot]]);
  if (!pull) return;
  loadLine(g, WP.arrow, 1.6, [
    [nock, 30],
    [37, 30],
  ]);
  loadLine(g, WP.iron, 3, [
    [36, 30],
    [39, 30],
  ]);
  for (const y of [28.4, 31.6])
    loadLine(g, WP.string, 1.4, [
      [nock + 1, y],
      [nock + 5, y],
    ]);
}
function workCanvases(k) {
  const P = {};
  for (const [name, [wd, ht, paint]] of Object.entries(WORK_TOOLS)) {
    const c = makeCanvas(wd * k, ht * k),
      g = c.getContext('2d');
    g.scale(k, k);
    paint(g);
    P[name] = contoured(c, 0.8 * k);
  }
  return P;
}
// ---- the poses, by anim: the rig's angles (page/rigs pose) at the work's own time `cyc`; draw: the far arm's length, drawn back ----
const WORK_POSE = {
  // a sod is lifted on the shovel and thrown over the pit
  turf(cyc) {
    const u = (cyc * 0.42) % 1,
      lift = u < 0.4 ? swing((u / 0.4) * Math.PI, 0, 1) : Math.max(0, 1 - (u - 0.4) / 0.15),
      cast = u < 0.4 ? 0 : u < 0.55 ? (u - 0.4) / 0.15 : swing(((u - 0.55) / 0.45) * Math.PI, 1, 0),
      lean = 0.38 - lift * 0.2 + cast * 0.12,
      armF = -0.6 - cast * 0.75,
      toolR = 0.65 - lean * 1.17 - cast * 0.25 + lift * 0.25;
    const legs = { legF: -0.45, legB: 0.32, kneeF: 0.4, kneeB: 0.15 };
    return { lean, armF, armB: armF + 0.4, tool: u < 0.5 ? 'shovelTurf' : 'shovel', toolR, ...legs };
  },
  // the paddle goes round in the pan
  stir(cyc) {
    const u = cyc * 0.84 * 2 * Math.PI,
      armF = -1.3 + 0.12 * Math.sin(u),
      toolR = 0.28 + 0.26 * Math.cos(u);
    const legs = { legF: -0.25, legB: 0.2, kneeF: 0.15 };
    return { lean: 0.24 + 0.06 * Math.sin(u), armF, armB: armF + 0.25, tool: 'paddle', toolR, ...legs };
  },
  // the bow is raised, drawn, held and loosed, and the far hand goes back for the next arrow
  bow(cyc) {
    const u = (cyc * 0.32) % 1,
      pulled = u < 0.15 || u >= 0.75 ? 0 : Math.min(1, (u - 0.15) / 0.35),
      lean = -0.03 * pulled,
      armB = u < 0.75 ? -1.5 : swing(((u - 0.75) / 0.25) * Math.PI, -1.9, -1.5),
      tool = `bow${pulled < 0.15 ? 0 : pulled < 0.7 ? 1 : 2}`;
    return { lean, armF: -1.5, armB, tool, toolR: 1.5 - lean * 1.17, legF: -0.28, legB: 0.28, draw: 1 - 0.62 * pulled };
  },
  ...BUILD_POSE,
};
// ---- the work's place on the tile: the tar pit, the salt pan, the building or the fire worked at, and those at it round it ----
/** @type {[number, number][]} */
const [PIT_AT, PAN_AT] = [
  [8, 6], // the tar pit's middle, from its tile's
  [5, 5], // the foot of the salt pan, over its spring
];
// Where each stands at the work, from its tile's middle, and the way it faces: the first on the left, the second on the right.
const sides = ([x, y], dx, dy) => [
  [x - dx, y + dy, 1],
  [x + dx, y + dy, -1],
];
// Round a building `half` as wide as a side, its foot at (x, y): on either side of it, then before it.
const round = ([x, y], half) => [...sides([x, y], half, 0.5), ...sides([x, y], half * 0.5, 3)];
const AT_PIT = sides(PIT_AT, 12, -2.5),
  AT_PAN = sides(PAN_AT, 11, -2.5);
// At a craft building's fire, `from` its foot, on the left of it: one alone, more behind the first.
const atFire = (kind, from) => (j) => {
  const [x, y] = craftAt(j.farm, kind);
  return [[x + from, y + 1, 1]];
};
const atYard = (key, half) => (j) => round(yardAt({ house: j.site }, key), half);
const atHouse = atYard('house', 12); // the cottage, or the farmhouse in its place
const atHall = (j) => round(VB['world/yards'].dwellingIn(st.w, j.site, true), 18); // in its court (sim/court)
// The stands by the kind of work, each a function of the job, so that the places drawn (page/settlement, page/craftart) are known by then.
const STANDS = {
  burntar: () => AT_PIT,
  burncharcoal: () => AT_PIT,
  boilsalt: () => AT_PAN,
  boilaway: () => AT_PAN,
  roof: atHouse,
  timberroof: atHouse,
  hallroof: atHall,
  halldecor: atHall,
  laytiles: atHouse,
  newroof: atHouse,
  rebuildroof: atHouse,
  foundation: atHouse,
  raise: atHouse,
  wallstone: (j) => (j.farm.rung === 'hall' ? atHall : atHouse)(j),
  barnbase: atYard('barn', 11),
  barnroof: atYard('barn', 12),
  byreroof: atYard('byre', 11),
  storeroof: atYard('storehouse', 9),
  raisestage: (j) => round(plotAt(j), 13),
  givewalls: () => round([0, 13], 8),
  enlargechurch: () => round([0, 13], 13),
  wallchurch: () => round([0, 13], 13),
  smelt: atFire('furnace/bloomery', -7),
  smeltcopper: atFire('furnace/copper', -7),
  kilnfire: atFire('pottery', -4),
  tilefire: atFire('tilekiln', -5),
};
// The foot, from its tile's middle, of the facility being raised by job j (page/facilityart).
function plotAt(j) {
  const fac = (st.facilities || []).find((q) => q.tile === j.site && q.built === null);
  if (!fac || fac.farm === undefined) return [0, 13];
  const f = st.farmsteads[fac.farm];
  return OUTBUILDING.has(fac.kind) ? yardAt(f, fac.kind) : (CRAFT[fac.kind] && craftAt(f, fac.kind)) || [0, 13];
}
const standing = (a) => !!(a.job && a.leg && a.leg.kind === 'work' && !a.path && !a.inside && STANDS[a.job.kind]);
// The place of a pawn at such work, as rowPlace gives a field's (page/animate), or null; the simulation has it anywhere by its site. The
// first hand there takes the first place: `taken` counts, for this frame, those placed at each work so far.
function standPlace(a, taken) {
  if (!standing(a)) return null;
  const { kind, site } = a.job,
    places = STANDS[kind](a.job),
    key = `${kind}@${site}`,
    before = taken.get(key) || 0,
    [dx, dy, face] = places[before % places.length],
    back = 4 * Math.floor(before / places.length); // more hands than places: a step behind those there
  taken.set(key, before + 1);
  return [w.hx[site] + dx - face * back, w.hy[site] + dy, face, 0];
}
// The wide iron pan of brine on its stones, over the fire.
function saltPanCanvas() {
  const K = artKit(100, 62, 5),
    { ink, pole, poly } = K;
  K.shadow(50, 55, 42, 5);
  for (const [x, y] of [
    [24, 52],
    [76, 52],
    [30, 46],
    [70, 46],
  ])
    oval(K, x, y, 7, 6, MP.stone, 0.7);
  pole(36, 54, 62, 50, MP.logs[1], 4);
  pole(40, 50, 66, 55, MP.logs[2], 4);
  for (const [x, s] of [
    [42, 1],
    [52, 1.35],
    [61, 0.95],
  ])
    flame(K, x, 53, s);
  poly([
    [10, 24],
    [90, 24],
    [83, 39],
    [17, 39],
  ]);
  ink(WP.pan, 1);
  oval(K, 50, 24, 40, 6, WP.pan, 0.9);
  oval(K, 50, 24.6, 35, 4.2, WP.brine, 0.5);
  return K.c;
}
// A pan over each salt spring, there while salt is boiled at it (page/animate's fires).
function drawSaltPans(wd) {
  for (const tile of VB['sim/saltpan'].springs(wd)) {
    const x = wd.hx[tile] + PAN_AT[0],
      y = wd.hy[tile] + PAN_AT[1],
      pan = place(art.saltPan, x, y, 0.5, 0.9, L.objects, 0.19);
    pan.visible = false;
    addFire({ tile, jobs: ['boilsalt', 'boilaway'], x, y: y - 8, tint: 0xf4f6f6, show: (lit) => (pan.visible = lit) });
  }
}
