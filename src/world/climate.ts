// @sys world/climate [kernel]: the climate's normal, the January and July means by latitude, height and the open sea: what the generator
// keeps per tile (w.tJan, w.tJul: tiles), what its cover reads (gen.ts: tundra where July is cold) and what the run's climate (sim/climate)
// builds its year and its winter's dates on
import type { World } from '../types.ts';
import { rowOf } from './grid.ts';

// @tunable NORMAL (read through sim/climate CLIMATE, which holds them too): degPerRow, how much further north a row is than the row below
//   it (a compression of 200 rows to 3 degrees, as the distances are compressed); janAt56, the January mean at 56 north at sea level,
//   falling janPerDeg a degree further north; julAt56 and julPerDeg the July mean's (degrees C); lapseKm, the degrees colder a kilometre
//   up (the standard atmosphere's 6.5; the land's top is 350 m in the provinces model, 120 m in the noise model).
const NORMAL = Object.freeze({
  degPerRow: 0.015,
  janAt56: 0.5,
  janPerDeg: -1.25,
  julAt56: 17,
  julPerDeg: -0.15,
  lapseKm: 6.5,
  // The open sea (Kim, 19 Dec 2026: temperature a stored per-tile field, distance to open sea first): seaJan, the degrees milder a January
  //   and seaJul, cooler a July, right by the open sea (the outer skerries against inland at the same latitude, roughly SMHI's normals:
  //   Svenska Högarna or Söderarm against Uppsala, about 2 and 1); open, the clear water a tile of the open sea has around it (w.landDist,
  //   in tiles of 150 m); reach, the tiles in which the sea's hold falls to 1/e, over land and inner water alike (starting values).
  seaJan: 2,
  seaJul: -1,
  open: 4,
  reach: 20,
  // Growing degree-days (Kim, 19 Dec 2026: what crops and the oak line will read): growBase, the day's mean (°C) above which growth
  //   counts (5, the usual base for the northern cereals and grass); counted in REAL days, a game year standing for 365 (Uppsala's
  //   normal is about 1,500 above 5; the middle world at sea level inland gets 1,470, the far north 1,100, the southern world 1,640).
  growBase: 5,
  // Local warmth (Kim, 20 Dec 2026: frost hollows and south slopes go into the per-tile normal, so all that reads temperature gets them).
  //   A slope facing the sun takes more of it: a 10 degree south slope (tan `sunSlope`) at 59 north some 15 to 20% more direct sun in
  //   the growing season, its July mean `sunJul` warmer and its January mean `sunJan` (the low winter sun, mostly on snow); a north slope
  //   as much colder; slopes read up to tan `sunMost` (20 degrees). Cold air drains downhill on clear calm nights and pools: a hollow
  //   lies under the mean ground of the tiles within `hollowRing` steps (land at its height, water at sea level), and one `hollowDepth`
  //   metres down or more is a full frost hollow, `hollowJan` colder in its January mean and `hollowJul` in July (its nights 3 to 6
  //   degrees colder than the slopes above; the means move less). Starting values.
  sunSlope: 0.18,
  sunJul: 1,
  sunJan: 0.3,
  sunMost: 0.36,
  hollowRing: 3,
  hollowDepth: 30,
  hollowJan: 2,
  hollowJul: 0.8,
  hexMetres: 150,
});

// The curve at a latitude, at sea level: its yearly mean and half its range (the January and July means), in degrees.
function curve(lat: number) {
  const jan = NORMAL.janAt56 + NORMAL.janPerDeg * (lat - 56),
    jul = NORMAL.julAt56 + NORMAL.julPerDeg * (lat - 56);
  return { mean: (jan + jul) / 2, amp: (jul - jan) / 2 };
}
// The latitude of a row (0 the northmost) of a map of `rows` rows whose middle row lies at `lat`.
const rowLat = (lat: number, rows: number, row: number) => lat + (rows / 2 - row - 0.5) * NORMAL.degPerRow;
// The degrees colder `metres` above the sea.
const lapse = (metres: number) => (NORMAL.lapseKm * Math.max(0, metres)) / 1000;
// The July mean at a latitude, `metres` above the sea.
function julyAt(lat: number, metres: number) {
  const { mean, amp } = curve(lat);
  return mean + amp - lapse(metres);
}

// The sea's hold on each tile, 0 to 1: exp(-d / reach) of its steps d from the open sea (an ocean tile with NORMAL.open tiles of clear
// water about it), counted over land and water both, so an inner bay is held less than the fjärd outside it. 0 everywhere on a map with
// no open sea.
function seaHold(w: Pick<World, 'N' | 'nb' | 'ocean' | 'landDist'>) {
  const { N, nb, ocean, landDist } = w,
    d = new Int32Array(N).fill(-1),
    q: number[] = [];
  for (let i = 0; i < N; i++)
    if (ocean[i] && landDist[i] >= NORMAL.open) {
      d[i] = 0;
      q.push(i);
    }
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j >= 0 && d[j] < 0) {
        d[j] = d[i] + 1;
        q.push(j);
      }
    }
  }
  const hold = new Float32Array(N);
  for (let i = 0; i < N; i++) hold[i] = d[i] < 0 ? 0 : Math.exp(-d[i] / NORMAL.reach);
  return hold;
}
// The growing degree-days of a year on a curve of January mean `jan` and July mean `jul`: the real days' degrees above NORMAL.growBase,
// summed over the year's 48 game days on a cosine through January and July, each game day 365 / 48 real days.
function growDegrees(jan: number, jul: number) {
  const mean = (jan + jul) / 2,
    amp = (jul - jan) / 2,
    n = 48;
  let s = 0;
  for (let k = 0; k < n; k++) s += Math.max(0, mean - amp * Math.cos((2 * Math.PI * k) / n) - NORMAL.growBase);
  return (s * 365) / n;
}
type TempsWorld = Pick<
  World,
  'N' | 'nb' | 'ocean' | 'landDist' | 'water' | 'he' | 'metres' | 'lat' | 'ROWS' | 'COLS' | 'level' | 'hx' | 'hy'
>;
// The local warmth of every land tile (see NORMAL: local warmth): [sun, hollow], the sun as tan of the slope towards the south (the map's
// y grows southwards; negative facing north), capped at sunMost either way, and the hollow 0 to 1. The slope is the least-squares
// gradient over the tile's neighbours, a hex apart; the hollow the ground within hollowRing steps over the tile, by hollowDepth.
// only: the tiles asked for, 0 elsewhere; all of them if not given.
function localWarmth(w: TempsWorld, only?: number[]) {
  const { N, nb, he, hx, hy } = w,
    C = NORMAL,
    z = (i: number) => (w.water[i] ? (w.level ? w.level[i] : 0) : Math.max(0, he[i])) * w.metres, // a lake at its own level
    sun = new Float32Array(N),
    hollow = new Float32Array(N),
    seen = new Int32Array(N).fill(-1),
    count = only ? only.length : N;
  for (let n = 0; n < count; n++) {
    const i = only ? only[n] : n;
    if (w.water[i]) continue;
    let gy = 0,
      ee = 0;
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0) continue;
      const dx = hx[j] - hx[i],
        dy = hy[j] - hy[i],
        ey = dy / Math.hypot(dx, dy);
      gy += (z(j) - z(i)) * ey;
      ee += ey * ey;
    }
    // the gradient's y (metres a metre): sum (dz ey) / (sum ey^2 d), on a full ring sum (dz ey) / (3 d)
    if (ee > 0) sun[i] = Math.max(-C.sunMost, Math.min(C.sunMost, -gy / (ee * C.hexMetres)));
    const ring = [i];
    seen[i] = i;
    let sum = 0;
    for (let h = 0, step = 0; step < C.hollowRing; step++) {
      const end = ring.length;
      for (; h < end; h++)
        for (let k = 0; k < 6; k++) {
          const j = nb[ring[h] * 6 + k];
          if (j >= 0 && seen[j] !== i) ((seen[j] = i), ring.push(j), (sum += z(j)));
        }
    }
    if (ring.length > 1) hollow[i] = Math.max(0, Math.min(1, (sum / (ring.length - 1) - z(i)) / C.hollowDepth));
  }
  return { sun, hollow };
}
// The normal's January and July means of every tile (°C): its row's latitude (rowLat), colder with its height (lapse; a lake at its level, the sea at 0)
// and milder in winter and cooler in summer by the open sea's hold (seaHold), warmer on a south slope and colder in a frost hollow
// (localWarmth); and the growing degree-days of that curve (growDegrees). What the generator keeps as w.tJan, w.tJul and w.gdd.
// only: the tiles asked for, 0 elsewhere (world/landmarks layNormal); all of them if not given.
function tiles(w: TempsWorld, only?: number[]) {
  const { N, ROWS } = w,
    hold = seaHold(w),
    { sun, hollow } = localWarmth(w, only),
    C = NORMAL,
    tJan = new Float32Array(N),
    tJul = new Float32Array(N),
    gdd = new Float32Array(N),
    count = only ? only.length : N;
  // @reads w.lat: the world's latitude, read by the generator once a tile as it keeps the normal
  for (let n = 0; n < count; n++) {
    const i = only ? only[n] : n;
    const { mean, amp } = curve(rowLat(w.lat, ROWS, rowOf(w, i))),
      cold = lapse((w.water[i] ? (w.level ? w.level[i] : 0) : Math.max(0, w.he[i])) * w.metres); // a lake at its own level
    tJan[i] = mean - amp - cold + C.seaJan * hold[i] + (C.sunJan * sun[i]) / C.sunSlope - C.hollowJan * hollow[i];
    tJul[i] = mean + amp - cold + C.seaJul * hold[i] + (C.sunJul * sun[i]) / C.sunSlope - C.hollowJul * hollow[i];
    gdd[i] = growDegrees(tJan[i], tJul[i]);
  }
  return { tJan, tJul, gdd, hold };
}

// What is worked out once a world from its tiles' normal (w.tJan, w.tJul, w.gdd) is kept in a normalCache, so that a normal laid anew
// (the editor's hand, a save put back: world/landmarks layNormal) drops it: forgetNormal.
const caches: WeakMap<World, unknown>[] = []; // lint-allow: closure the caches themselves, derived from worlds
function normalCache<T>() {
  const m = new WeakMap<World, T>();
  caches.push(m);
  return m;
}
const forgetNormal = (w: World) => {
  for (const m of caches) m.delete(w);
};

export { normalCache, forgetNormal, NORMAL, curve, rowLat, lapse, julyAt, seaHold, localWarmth, growDegrees, tiles };
