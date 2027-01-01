// @suite fast
// VB-329: a standing crop is crossed at a discomfort (Kim, 29 Nov: D = 3). Each hex of crop or hay off a way (sim/passage w.shut 1, worn
// below OPEN_WAY) adds DISCOMFORT.crop meadow steps to the route's choice, flat and times the load; a worn path cancels it. The six test
// maps of the discomfort thread (project files crop-discomfort/v2-D3), on a bare odd-r meadow grid, at the general weight 0 and 1.
const VB = require('../src/load.js'),
  { B } = VB['world/biomes'],
  { findRoute } = VB['sim/routes'],
  { DISCOMFORT } = VB['sim/walking'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('CROP DISCOMFORT FAIL:', m);
  }
};
const grid = (COLS, ROWS) => {
  const N = COLS * ROWS,
    nb = new Int32Array(N * 6).fill(-1);
  for (let i = 0; i < N; i++) {
    const c = i % COLS,
      r = (i / COLS) | 0,
      o = r & 1 ? 1 : 0;
    const cand = [
      [c - 1, r],
      [c + 1, r],
      [c - 1 + o, r - 1],
      [c + o, r - 1],
      [c - 1 + o, r + 1],
      [c + o, r + 1],
    ];
    cand.forEach(([x, y], k) => {
      if (x >= 0 && x < COLS && y >= 0 && y < ROWS) nb[i * 6 + k] = y * COLS + x;
    });
  }
  return {
    N,
    COLS,
    nb,
    water: new Uint8Array(N),
    biome: new Uint8Array(N).fill(B.MEADOW),
    river: new Uint8Array(N),
    crossing: new Uint8Array(N),
    shut: new Uint8Array(N),
    worn: new Uint8Array(N),
  };
};
const strip = (c0, L, r0, T = 1) => {
  const o = [];
  for (let t = 0; t < T; t++) for (let k = 0; k < L; k++) o.push([c0 + k, r0 + t]);
  return o;
};
// A map: its size, the crop hexes, the worn hexes over them, A and B. The route chosen: its steps and the crop hexes it crosses off a way.
function walk(COLS, ROWS, crop, worn, a, b, cls = 0) {
  const w = grid(COLS, ROWS),
    at = ([c, r]) => r * COLS + c;
  for (const t of crop) w.shut[at(t)] = 1;
  for (const t of worn) w.worn[at(t)] = 2;
  const p = findRoute(w, at(a), at(b), Infinity, cls);
  return { steps: p.length - 1, crop: p.filter((i) => w.shut[i] === 1 && w.worn[i] < 2).length, path: p };
}
// the quickest with no crop at all: the steps the walker's straight way takes
const straight = (COLS, ROWS, a, b) => walk(COLS, ROWS, [], [], a, b).steps;
const weight0 = DISCOMFORT.weight;
try {
  check(DISCOMFORT.crop === 3, `D is 3 meadow hexes (Kim, 29 Nov): ${DISCOMFORT.crop}`);
  for (const weight of [0, 1]) {
    DISCOMFORT.weight = weight;
    const at = `weight ${weight}`;
    // (1) one crop hex on the straight line: round it, in the same steps (ties go round)
    {
      const r = walk(9, 7, [[4, 3]], [], [4, 0], [4, 6]);
      check(
        r.crop === 0 && r.steps === straight(9, 7, [4, 0], [4, 6]),
        `${at}, 1: one hex is gone round in as many steps: ${JSON.stringify(r)}`,
      );
    }
    // (2) a strip 1 thick, A and B 1 hex off it: round at length 4 (+2 steps), across at 5 (+4 against D = 3)
    {
      const s = straight(11, 5, [5, 1], [5, 3]),
        r4 = walk(11, 5, strip(3, 4, 2), [], [5, 1], [5, 3]),
        r5 = walk(11, 5, strip(3, 5, 2), [], [5, 1], [5, 3]);
      check(r4.crop === 0 && r4.steps === s + 2, `${at}, 2a: a strip of 4 is gone round (+2): ${JSON.stringify(r4)}`);
      check(r5.crop === 1 && r5.steps === s, `${at}, 2b: a strip of 5 is crossed: ${JSON.stringify(r5)}`);
      // a cart minds it 2.5 times (7.5 steps): it goes round the strip of 5 (+4)
      const cart = walk(11, 5, strip(3, 5, 2), [], [5, 1], [5, 3], 2);
      check(cart.crop === 0, `${at}, 2b: a cart goes round the strip of 5: ${JSON.stringify(cart)}`);
    }
    // (3) the same strip, A and B 6 hexes off: round at 8 (+2), across at 9 (+4)
    {
      const r8 = walk(15, 13, strip(3, 8, 6), [], [7, 0], [7, 12]),
        r9 = walk(15, 13, strip(3, 9, 6), [], [7, 0], [7, 12]);
      check(r8.crop === 0, `${at}, 3a: far off, a strip of 8 is gone round: ${JSON.stringify(r8)}`);
      check(r9.crop === 1, `${at}, 3b: far off, a strip of 9 is crossed: ${JSON.stringify(r9)}`);
    }
    // (4) a strip 2 thick (crossing counts 6), A and B 1 hex off: round at 6 (+5), across at 7 (+7)
    {
      const r6 = walk(13, 6, strip(3, 6, 2, 2), [], [6, 1], [6, 4]),
        r7 = walk(15, 6, strip(4, 7, 2, 2), [], [7, 1], [7, 4]);
      check(r6.crop === 0, `${at}, 4a: a strip 2 thick and 6 long is gone round: ${JSON.stringify(r6)}`);
      check(r7.crop === 2, `${at}, 4b: a strip 2 thick and 7 long is crossed: ${JSON.stringify(r7)}`);
    }
    // (5) a worn path through a field 3 thick: kept to
    {
      const way = [
          [6, 3],
          [6, 4],
          [6, 5],
        ],
        r = walk(13, 9, strip(2, 9, 3, 3), way, [6, 0], [6, 8]),
        on = way.map(([c, rr]) => rr * 13 + c);
      check(
        r.crop === 0 && on.every((t) => r.path.includes(t)),
        `${at}, 5: the walker keeps to the path: ${JSON.stringify(r)}`,
      );
    }
    // (6) harvested or fallow: straight across
    {
      const r = walk(13, 9, [], [], [6, 0], [6, 8]);
      check(r.steps === 8, `${at}, 6: straight across: ${JSON.stringify(r)}`);
    }
  }
} finally {
  DISCOMFORT.weight = weight0;
}
if (failed) {
  console.error(`crop-discomfort: ${failed} failed`);
  process.exit(1);
}
console.log('crop-discomfort ok: D = 3, the six maps at weight 0 and 1, a cart minds it more');
