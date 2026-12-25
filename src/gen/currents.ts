// @sys gen/currents [kernel]: the prevailing water current of a generated world, driven by its wind over the sea and the lakes
import { axialOf, rowOf } from '../world/grid.ts';
import { groupOf } from '../world/groups.ts';
import { settled } from './steady.ts';
// ===== Currents: the wind drives the water, the water piles up against the shores and runs back where it is deep =====
// Listed before gen.js, which calls it with the world's tiles once the wind over the relief is known (gen/climate winds).

// The Baltic has next to no tide (a few cm), so the currents of a Swedish archipelago are the wind's (Kim, 20 Dec 2026: a calculation
// and an overlay). The model is the classic steady wind-driven flow of shallow water (as Csanady's for lakes and coastal seas): in each
// water tile the wind's stress on the surface, the slope of the water's own surface and a linear friction of the bed balance, and no
// water is made or lost between tiles. The wind stress is rho_air Cd U |U| (`airRho`, `dragAir`, U the wind at the tile, w.flow times
// `windSpeed` m/s, the open wind of gen/climate); the bed takes `friction` m/s times the water's speed (a drag of 0.0025 on a typical
// 0.2 m/s). Only the upper `mix` metres move (the layer above the summer thermocline; deeper water lies still), and no water is
// shallower than `least`. So open water drifts with the wind at some 2% of its speed (the rule of thumb for wind drift); where water
// gathers against a shore its surface rises and pushes it back, out through the deeper water, so a bay's shallows run with the wind and
// its deep middle against it; and a sound, where the same water passes through less room, runs faster. The map's edge is open sea at
// still level, and water passes it freely; land is a wall. Lakes carry their own, closed, circulation.
// Rivers (Kim, 20 Dec 2026: yes) pour their water in where they meet the sea or a lake, and a lake's outlet takes it out again: a river's
// catchment in tiles (gen/rivers, at the world's mean rain) times a tile's area times `runoff` metres a year (Sweden's ~300 mm). They are
// small at this scale: the largest river on a generated world brings some 0.3 m3/s, a few mm/s at its mouth. A closed body of water
// (none of it at the map's edge) gives out what it takes in, spread over its tiles (a lake with no outlet loses its water to the air).
// The earth's turn (Kim, 20 Dec 2026: yes) bends water the wind drives to the right in the north, by f = 2 Omega sin(latitude)
// (`omega`; 1.25e-4 a second at 59 degrees). Against the bed's friction over depth (friction / h) it turns the drift by
// atan(f h / friction): some 14 degrees in 1 m of water, 45 in 4 m, and at most `turnMost` (45 degrees, the surface drift's
// Ekman turn; real surface drift runs 20 to 45 degrees right of the wind). Only the wind's push is turned: the water's return down the
// slope of its own surface still runs straight down it, so the solution stays one symmetric system (a full geostrophic balance would
// add coastal jets, at the cost of a lopsided system the solver does not settle).
// Static: one prevailing current per world, as the wind is.
const CURRENTS = Object.freeze({
  windSpeed: 6,
  airRho: 1.25,
  waterRho: 1025,
  dragAir: 0.0013,
  friction: 5e-4,
  mix: 20,
  least: 1,
  hexMetres: 150,
  g: 9.81,
  tolerance: 1e-7,
  runoff: 0.3,
  year: 365.25 * 86400,
  omega: 7.292e-5,
  turnMost: Math.PI / 4,
});

// the six neighbours' directions (w.nb's order: east, then turning by 60 degrees towards the north; y grows southwards)
const NX = [0, 1, 2, 3, 4, 5].map((k) => Math.cos((-k * Math.PI) / 3)),
  NY = [0, 1, 2, 3, 4, 5].map((k) => Math.sin((-k * Math.PI) / 3));

type CurrentTiles = {
  N: number;
  COLS: number;
  ROWS: number;
  nb: Int32Array;
  he: Float32Array;
  water: Uint8Array;
  metres: number;
  level?: Float32Array; // the water's surface, in he's units (0 when not given: the sea's)
  lat?: number; // degrees north (59 when not given): the earth's turn
};
type CurrentRivers = { river: Uint16Array; riverTo: Int32Array };

// Each water face's (6 per tile) a, how readily the surface's slope moves water across it (g h^2 / L, 0 on a wall), and s, the water
// the wind sends across it (h times the stress along it); the face's depth is the shallower side's, the map's edge the tile's own.
// sum and push: a and s summed over each tile's faces.
function faces(t: CurrentTiles, flow: Float32Array) {
  const C = CURRENTS,
    { N, nb, he, water, level, metres } = t,
    tau = (C.airRho * C.dragAir) / C.waterRho, // kinematic stress per (m/s)^2 of wind
    f = 2 * C.omega * Math.sin(((t.lat ?? 59) * Math.PI) / 180),
    h = new Float64Array(N),
    a = new Float64Array(6 * N),
    s = new Float64Array(6 * N),
    sum = new Float64Array(N),
    push = new Float64Array(N);
  for (let i = 0; i < N; i++)
    if (water[i]) h[i] = Math.min(C.mix, Math.max(C.least, ((level ? level[i] : 0) - he[i]) * metres));
  for (let i = 0; i < N; i++) {
    if (!water[i]) continue;
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j >= 0 && !water[j]) continue;
      const hf = j >= 0 ? Math.min(h[i], h[j]) : h[i],
        wx = (j >= 0 ? (flow[2 * i] + flow[2 * j]) / 2 : flow[2 * i]) * C.windSpeed,
        wy = (j >= 0 ? (flow[2 * i + 1] + flow[2 * j + 1]) / 2 : flow[2 * i + 1]) * C.windSpeed,
        turn = Math.min(C.turnMost, Math.atan((f * hf) / C.friction)),
        // turned right by turn: with y southwards, right of (x, y) is (-y, x)
        ux = wx * Math.cos(turn) - wy * Math.sin(turn),
        uy = wy * Math.cos(turn) + wx * Math.sin(turn),
        st = tau * Math.hypot(ux, uy) * (ux * NX[k] + uy * NY[k]);
      a[6 * i + k] = (C.g * hf * hf) / C.hexMetres;
      s[6 * i + k] = hf * st;
      sum[i] += a[6 * i + k];
      push[i] += hf * st;
    }
  }
  return { a, s, sum, push };
}
type Faces = ReturnType<typeof faces>;

// The water each water tile takes in from rivers, m3/s (out, below 0, at a lake's outlet); each closed body of water nets to nothing.
function inflow(t: CurrentTiles, rv?: CurrentRivers) {
  const C = CURRENTS,
    { N, nb, water } = t,
    q = new Float64Array(N);
  if (!rv) return q;
  const perTile = ((Math.sqrt(3) / 2) * C.hexMetres * C.hexMetres * C.runoff) / C.year;
  for (let i = 0; i < N; i++) {
    const j = rv.riverTo[i];
    if (j < 0) continue;
    if (!water[i] && water[j]) q[j] += rv.river[i] * perTile;
    else if (water[i] && !water[j]) q[i] -= rv.river[j] * perTile;
  }
  // the closed bodies: flood each from a tile with water in or out, and spread its net over its tiles
  const body = new Int32Array(N).fill(-1);
  for (let s0 = 0; s0 < N; s0++) {
    if (!q[s0] || body[s0] >= 0) continue;
    const tiles = [s0];
    let net = 0,
      edge = false;
    body[s0] = s0;
    for (let k = 0; k < tiles.length; k++) {
      const i = tiles[k];
      net += q[i];
      for (let d = 0; d < 6; d++) {
        const j = nb[i * 6 + d];
        if (j < 0) edge = true;
        else if (water[j] && body[j] < 0) ((body[j] = s0), tiles.push(j));
      }
    }
    if (!edge) for (const i of tiles) q[i] -= net / tiles.length;
  }
  return q;
}

// The water's surface eta, metres above still water (0 beyond the map's edge): each tile's net outflow nil, sum_j a (eta_j - eta_i) =
// sum_j s - friction Q / side, Q the rivers' water in (inflow); settled over the tiles and their nested groups of seven (gen/steady) until
// no tile moves by `tolerance` metres. A lake's is measured from one of its tiles.
function surface(t: CurrentTiles, { a, sum, push }: Faces, q: Float64Array) {
  const { N, nb, water } = t,
    side = CURRENTS.hexMetres / Math.sqrt(3), // a hex's side: the width of a face
    start = new Int32Array(N + 1),
    to = new Int32Array(6 * N),
    by = new Float64Array(6 * N);
  let n = 0;
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (!a[6 * i + k] || j < 0 || !water[j]) continue;
      to[n] = j;
      by[n++] = a[6 * i + k];
    }
    start[i + 1] = n;
  }
  const put = push.map((s, i) => (CURRENTS.friction * q[i]) / side - s),
    { x: eta, rounds } = settled(
      { sum, start, to, by },
      put,
      (i) => [axialOf(t, i), rowOf(t, i)],
      groupOf,
      CURRENTS.tolerance,
    );
  return { eta, rounds };
}

// The current of each tile, x then y, in m/s (0 on land), the water's surface eta and the solver's rounds. t: the world's tiles,
// their elevation and the water's level (w.metres a unit); flow, the wind over the relief (w.flow, in open winds); rivers, w.river and
// w.riverTo. The speed across each face is (stress - g h slope) / friction, and the tile's current is read from its six faces (on
// a hex, a uniform current u gives faces u.e_k, and the sum of (u.e_k) e_k is 3u).
function currents(t: CurrentTiles, flow: Float32Array, rivers?: CurrentRivers) {
  const C = CURRENTS,
    { N, nb, water } = t,
    f = faces(t, flow),
    { eta, rounds: done } = surface(t, f, inflow(t, rivers)),
    out = new Float32Array(2 * N);
  for (let i = 0; i < N; i++) {
    if (!water[i]) continue;
    let x = 0,
      y = 0;
    for (let k = 0; k < 6; k++) {
      const e = 6 * i + k;
      if (!f.a[e]) continue;
      const j = nb[i * 6 + k],
        hf = Math.sqrt((f.a[e] * C.hexMetres) / C.g),
        q = (f.s[e] - f.a[e] * ((j >= 0 ? eta[j] : 0) - eta[i])) / C.friction; // m2/s across the face, per metre of it
      x += (q / hf) * NX[k];
      y += (q / hf) * NY[k];
    }
    out[2 * i] = x / 3;
    out[2 * i + 1] = y / 3;
  }
  return { current: out, eta, rounds: done };
}

export { CURRENTS, currents };
