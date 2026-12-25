// @suite fast
// The water's current (Kim, 20 Dec 2026; gen/currents): on a closed basin of still depth the wind piles the water against the far shore
// and none leaves it, so the water that runs with the wind in the shallows comes back against it in the deep; open water drifts with
// the wind at about 2% of its speed (the rule of thumb for wind drift), turned right of it by the earth's turn; a gap in a wall across a channel runs faster than the open water.
const assert = require('assert'),
  VB = require('../src/load.js');
const { generated } = require('./lib/worlds.js');
const { currents, CURRENTS } = VB['gen/currents'],
  { DIR_EVEN, DIR_ODD } = VB['world/grid'];

// a still grid of COLS by ROWS tiles, he(c, r) its elevation (below 0 water, metres a unit), and an even wind (wx, wy) in open winds
function grid(COLS, ROWS, he, [wx, wy]) {
  const N = COLS * ROWS,
    nb = new Int32Array(6 * N),
    h = new Float32Array(N),
    water = new Uint8Array(N),
    flow = new Float32Array(2 * N);
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c,
        dirs = r & 1 ? DIR_ODD : DIR_EVEN;
      for (let d = 0; d < 6; d++) {
        const c2 = c + dirs[d][0],
          r2 = r + dirs[d][1];
        nb[6 * i + d] = c2 >= 0 && c2 < COLS && r2 >= 0 && r2 < ROWS ? r2 * COLS + c2 : -1;
      }
      h[i] = he(c, r);
      water[i] = h[i] < 0 ? 1 : 0;
      flow[2 * i] = wx;
      flow[2 * i + 1] = wy;
    }
  return [{ N, COLS, ROWS, nb, he: h, water, metres: 100 }, flow];
}
const ux = (cur, i) => cur[2 * i];

// 1. a closed basin, the wind from the west: shallow (2 m) along its north and south shores, deep (15 m) down its middle
{
  const [t, flow] = grid(
    40,
    21,
    (c, r) => (c === 0 || c === 39 || r === 0 || r === 20 ? 1 : r < 5 || r > 15 ? -0.02 : -0.15),
    [1, 0],
  );
  const { current } = currents(t, flow);
  let shallow = 0,
    deep = 0,
    net = 0;
  const c = 20;
  for (let r = 1; r < 20; r++) {
    const i = r * 40 + c,
      d = -t.he[i] * t.metres;
    net += ux(current, i) * Math.min(CURRENTS.mix, d);
    if (d < 5) shallow += ux(current, i);
    else deep += ux(current, i);
  }
  assert(shallow > 0, `the shallows run with the wind (${shallow.toFixed(4)})`);
  assert(deep < 0, `the deep middle runs back against it (${deep.toFixed(4)})`);
  const gross = Array.from({ length: 19 }, (_, k) => Math.abs(ux(current, (k + 1) * 40 + c))).reduce((a, b) => a + b);
  assert(
    Math.abs(net) < 0.15 * gross * CURRENTS.mix,
    `no water leaves the basin across a section (net ${net.toFixed(4)})`,
  );
}
// 2. open water, open at every edge, of one depth: it drifts with the wind at about 2% of the wind's speed
{
  const [t, flow] = grid(30, 20, () => -0.1, [1, 0]);
  const { current } = currents(t, flow),
    i = 10 * 30 + 15,
    share = ux(current, i) / CURRENTS.windSpeed;
  assert(share > 0.01 && share < 0.04, `open water drifts at ${(100 * share).toFixed(1)}% of the wind`);
  // the earth's turn: at 59 degrees north, in 10 m of water, 45 degrees right of the wind (y grows southwards); on the equator none
  const turn = (Math.atan2(current[2 * i + 1], current[2 * i]) * 180) / Math.PI;
  assert(Math.abs(turn - 45) < 3, `the drift turns right of the wind by ${turn.toFixed(1)} degrees`);
  const still = currents({ ...t, lat: 0 }, flow).current;
  assert(Math.abs(still[2 * i + 1]) < 1e-4, 'and on the equator runs straight downwind');
}
// 3. a wall across an open channel with a gap of one tile: the gap runs faster than the open water
{
  const [t, flow] = grid(40, 21, (c, r) => (c === 20 && r !== 10 ? 1 : -0.1), [1, 0]);
  const { current } = currents(t, flow),
    gap = Math.hypot(current[2 * (10 * 40 + 20)], current[2 * (10 * 40 + 20) + 1]),
    open = Math.hypot(current[2 * (10 * 40 + 5)], current[2 * (10 * 40 + 5) + 1]);
  assert(
    gap > 2 * open,
    `the gap runs at ${(100 * gap).toFixed(1)} cm/s, the open water at ${(100 * open).toFixed(1)}`,
  );
  for (let i = 0; i < t.N; i++) if (!t.water[i]) assert(!current[2 * i] && !current[2 * i + 1], 'land has no current');
}
// a lake above the sea is as deep as its water stands over its bed, not as its bed lies under the sea: the basin of 1 raised by 50 m, its
// surface with it, runs as it did
{
  const basin = (c, r) => (c === 0 || c === 39 || r === 0 || r === 20 ? 1 : r < 5 || r > 15 ? -0.02 : -0.15),
    [low, flow] = grid(40, 21, basin, [1, 0]),
    high = { ...low, he: low.he.map((h) => h + 0.5), level: Float32Array.from(low.water, (x) => x * 0.5) },
    [a, b] = [low, high].map((t) => currents(t, flow).current);
  const off = Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  assert(off < 1e-4, `the same lake in the hills runs otherwise, by up to ${(100 * off).toFixed(2)} cm/s`);
}
// 4. a river into the head of a long, still, closed bay: its water runs out down the bay, and a lake with no outlet stays still
{
  const [t, flow] = grid(30, 9, (c, r) => (r === 0 || r === 8 || c === 0 ? 1 : -0.05), [0, 0]);
  const river = new Uint16Array(t.N),
    riverTo = new Int32Array(t.N).fill(-1);
  river[4 * 30] = 60000; // a large river's catchment, on the land at the bay's head
  riverTo[4 * 30] = 4 * 30 + 1;
  const { current } = currents(t, flow, { river, riverTo }),
    mid = 4 * 30 + 15;
  assert(current[2 * mid] > 0, `the river's water runs out down the bay (${(100 * current[2 * mid]).toFixed(3)} cm/s)`);
  const [lake, still] = grid(12, 9, (c, r) => (r === 0 || r === 8 || c === 0 || c === 11 ? 1 : -0.05), [0, 0]),
    lr = new Uint16Array(lake.N),
    lto = new Int32Array(lake.N).fill(-1);
  lr[4 * 12] = 60000;
  lto[4 * 12] = 4 * 12 + 1;
  const l = currents(lake, still, { river: lr, riverTo: lto });
  assert(l.rounds < 4 * 12, `a closed lake's inflow is balanced, so its surface settles (${l.rounds} rounds)`);
}
// 5. a generated world carries it, and its open sea drifts mostly with the wind, turned right of it
{
  const w = generated(3, { cols: 120, rows: 85 });
  assert(w.current && w.current.length === 2 * w.N, 'the world has a current per tile');
  let withWind = 0,
    sea = 0;
  for (let i = 0; i < w.N; i++)
    if (w.ocean[i] && w.landDist[i] > 6) {
      sea++;
      // the wind turned 45 degrees right (y grows southwards): the open sea's drift
      const rx = (w.flow[2 * i] - w.flow[2 * i + 1]) / Math.SQRT2,
        ry = (w.flow[2 * i + 1] + w.flow[2 * i]) / Math.SQRT2;
      if (w.current[2 * i] * rx + w.current[2 * i + 1] * ry > 0) withWind++;
    }
  assert(withWind > 0.8 * sea, `open sea away from land drifts with the wind, turned right: ${withWind} of ${sea}`);
}
console.log('currents ok');
