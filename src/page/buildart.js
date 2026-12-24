// @sys page/buildart: the motions of building, breaking stone and firing: their tools and props (parts of page/rigs) and poses
// Kim's picks, 24 Dec 2026: turf laid on a roof from a ladder, a log lifted into the wall, a pick swung, wood fed to the fire. A pose
// may stand by a prop, drawn with the pawn: `prop`, its part; `up`, how high above the prop's foot the pawn is.
const BP = {
  haft: 'rgb(122,92,60)',
  rail: 'rgb(140,84,56)',
  rung: 'rgb(222,178,116)',
  iron: ['rgb(120,124,130)', 'rgb(186,190,196)'],
  turf: ['rgb(98,72,48)', 'rgb(112,150,64)'], // the earth of a sod and its grass
  bark: ['rgb(150,106,64)', 'rgb(178,132,84)'],
  end: 'rgb(236,214,164)', // a log's sawn end
  stone: ['rgb(176,168,158)', 'rgb(206,198,186)', 'rgb(96,88,82)'],
  fire: ['rgb(236,140,56)', 'rgb(252,216,120)'],
  pot: 'rgb(184,112,76)',
};
const HALF_ROOF = [100, 84]; // the canvas of a building whose roof is being laid
// The drawings by part name, as page/workart's WORK_TOOLS: [width, height, paint].
/** @type {Record<string, [number, number, (g: any) => void]>} */
const BUILD_TOOLS = {
  sod: [
    26,
    14,
    (g) => {
      partBox(g, BP.turf[0], 1, 4, 24, 9, 3);
      partBox(g, BP.turf[1], 1, 1.5, 24, 5.5, 2.6);
    },
  ],
  log: [
    64,
    12,
    (g) => {
      partLine(g, BP.bark[0], 9, 6, 6, 56, 6);
      partLine(g, BP.bark[1], 1.4, 8, 4, 54, 4);
      loadRound(g, BP.end, 58, 6, 3.4, 4.6);
    },
  ],
  block: [
    24,
    18,
    (g) => {
      partBox(g, BP.stone[0], 1, 1, 22, 16, 5);
      partBox(g, BP.stone[1], 3, 2, 16, 6, 3);
    },
  ],
  pick: [
    34,
    44,
    (g) => {
      partLine(g, BP.haft, 2.8, 17, 2, 17, 38);
      loadLine(g, BP.iron[0], 3.6, [
        [3, 42],
        [10, 36, 17, 36],
        [24, 36, 31, 42],
      ]);
      partLine(g, BP.iron[1], 1, 9, 38, 17, 35.4);
    },
  ],
  billet: [
    24,
    9,
    (g) => {
      partLine(g, BP.bark[0], 6.4, 4, 4.5, 19, 4.5);
      loadRound(g, BP.end, 20, 4.5, 2.4, 3.2);
    },
  ],
  ladder: [
    30,
    84,
    (g) => {
      partLine(g, BP.rail, 3, 6, 82, 13, 2);
      partLine(g, BP.rail, 3, 19, 82, 26, 2);
      for (let k = 0; k < 7; k++) partLine(g, BP.rung, 2.2, 7 + k, 74 - k * 11, 20 + k, 74 - k * 11);
    },
  ],
  rock: [66, 40, rockArt],
  pitFire: [54, 38, pitFireArt],
};
// Where a tool is held, as its anchor (page/workart TOOL_GRIP), and where a prop stands from the pawn: [x, its anchor's x].
const BUILD_GRIP = { sod: [0.35, 0.5], log: [0.3, 0.5], block: [0.4, 0.4], pick: [0.5, 0.05], billet: [0.12, 0.5] },
  PROP_AT = { ladder: 9, rock: 52, pitFire: 38 };
function partLine(g, c, wd, x0, y0, x1, y1) {
  loadLine(g, c, wd, [
    [x0, y0],
    [x1, y1],
  ]);
}
function partBox(g, c, x, y, wd, ht, r) {
  g.fillStyle = c;
  rr(g, x, y, wd, ht, r);
  g.fill();
}
const partShape = (g, c, pts) =>
  loadShape(g, c, (q) => pts.forEach(([x, y], k) => (k ? q.lineTo(x, y) : q.moveTo(x, y))));
function rockArt(g) {
  partShape(g, BP.stone[0], [
    [6, 39],
    [9, 23],
    [23, 8],
    [43, 4],
    [59, 18],
    [63, 39],
  ]);
  partShape(g, BP.stone[1], [
    [23, 8],
    [43, 4],
    [40, 19],
    [27, 22],
  ]);
  loadLine(g, BP.stone[2], 1.3, [
    [27, 22],
    [31, 30],
    [26, 38],
  ]);
}
// Pots fired without a kiln: heaped over a wood fire on the open ground.
function pitFireArt(g) {
  for (const [x, y] of [
    [19, 12],
    [33, 11],
    [26, 7],
  ])
    loadRound(g, BP.pot, x, y, 6.5, 5.5);
  for (const [x, s] of [
    [14, 0.9],
    [26, 1.2],
    [38, 0.95],
  ])
    for (const [k, f] of [1, 0.55].entries())
      loadShape(g, BP.fire[k], (q) => {
        q.moveTo(x - 6 * s * f, 32);
        q.quadraticCurveTo(x - 6 * s * f, 32 - 9 * s * f, x, 32 - 18 * s * f);
        q.quadraticCurveTo(x + 6 * s * f, 32 - 9 * s * f, x + 6 * s * f, 32);
      });
  partLine(g, BP.bark[0], 4.5, 8, 34, 44, 31);
  partLine(g, BP.bark[1], 4.5, 10, 31, 46, 34.5);
}
// ---- the poses, as page/workart's WORK_POSE ----
// There and back within a cycle u: 0 to 1 until `top`, held until `hold`, then back.
const thereAndBack = (u, top, hold) =>
  u < top ? swing((u / top) * Math.PI, 0, 1) : u < hold ? 1 : swing(((u - hold) / (1 - hold)) * Math.PI, 1, 0);
const LIFT_LEGS = (k) => ({ legF: -0.75 + k * 0.3, legB: 0.3, kneeF: 0.8 - k * 0.45, kneeB: 0.55 - k * 0.4 });
// What is held in both hands lies level however the arm is turned.
const level = (lean, armF) => -(lean * 1.17 + armF);
const BUILD_POSE = {
  // up the ladder, a sod laid on the roof
  roof(cyc) {
    const u = (cyc * 0.42) % 1,
      k = thereAndBack(u, 0.45, 0.6),
      lean = 0.12 + k * 0.2,
      armF = -0.7 - k * 1.25;
    const legs = { legF: -0.55, legB: 0.05, kneeF: 0.75, kneeB: 0.1 };
    return {
      lean,
      armF,
      armB: armF + 0.12,
      tool: u < 0.56 ? 'sod' : null,
      toolR: level(lean, armF) - k * 0.5,
      ...legs,
      prop: 'ladder',
      up: 34,
    };
  },
  // a log heaved up from the ground and set in the wall
  lift(cyc) {
    const u = (cyc * 0.36) % 1,
      k = thereAndBack(u, 0.5, 0.68),
      lean = 0.42 - k * 0.32,
      armF = -0.75 - k * 1.05;
    return { lean, armF, armB: armF + 0.25, tool: u < 0.64 ? 'log' : null, toolR: level(lean, armF), ...LIFT_LEGS(k) };
  },
  // a stone carried up against the body, then set down at the foot of the wall
  heave(cyc) {
    const u = (cyc * 0.36) % 1,
      k = thereAndBack(u, 0.35, 0.5),
      lean = 0.6 - k * 0.45,
      armF = -0.95 - k * 0.25;
    return { lean, armF, armB: armF + 0.2, tool: u < 0.85 ? 'block' : null, toolR: level(lean, armF), ...LIFT_LEGS(k) };
  },
  pick(cyc) {
    const k = strike(cyc * 0.84);
    const legs = { legF: -0.45, legB: 0.34, kneeF: 0.4, kneeB: 0.15 },
      armF = -0.95 - k * 1.95;
    return { lean: 0.42 - k * 0.4, armF, armB: armF + 0.2, tool: 'pick', toolR: -0.05, ...legs, prop: 'rock' };
  },
  // crouched at a furnace's or a kiln's mouth, wood fed to the fire
  stoke(cyc) {
    const u = (cyc * 0.42) % 1,
      k = thereAndBack(u, 0.5, 0.5),
      lean = 0.35 + k * 0.35,
      armF = -0.75 - k * 0.55;
    const legs = { legF: -0.95, legB: 0.1, kneeF: 1, kneeB: 1 };
    return { lean, armF, armB: armF + 0.1, tool: u < 0.52 ? 'billet' : null, toolR: 0.4 + level(lean, armF), ...legs };
  },
  // the same at an open fire of pots
  pitfire: (cyc) => ({ ...BUILD_POSE.stoke(cyc), prop: 'pitFire' }),
};
// ---- a building whose roof is being laid: its walls stand, the birch bark lies on the roof and the turf half way up it ----
function halfRoofCanvas() {
  const K = artKit(...HALF_ROOF, 5),
    { ink, poly } = K;
  K.shadow(52, 77, 44, 5);
  logWall(K, 14, 88, 44, 4, 7.4, MP.logs[0]);
  poly([
    [4, 46],
    [20, 8],
    [84, 8],
    [98, 46],
  ]);
  ink([206, 176, 122], 1);
  for (const x of [32, 46, 60, 74]) K.pole(x, 9, x + (x - 52) * 0.35, 32, MP.board, 1.6);
  poly([
    [4, 46],
    [11, 29],
    [92, 29],
    [98, 46],
  ]);
  ink([112, 142, 66], 1);
  return K.c;
}
