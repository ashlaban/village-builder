// @sys gen/settle [kernel]: a steady flow over many cells settled from groups of cells down to the single ones: the wind and the water
// ===== Kim, 25 Dec 2026: the wind over the relief (gen/climate) and the sea's surface (gen/currents) are each one level a cell such that
// what flows out of it nets to what is put in. Going over the cells again and again carries a change one cell a round, so a map twice as
// wide took twice the rounds. Here the cells are also taken in groups, those in groups again and so on: what is still wrong is settled
// over the widest groups first, handed down, and smoothed at every step, so a change crosses the map at once. =====

// How readily it flows: `sum`, all a cell's ways out (0: a cell apart, left at level 0), and its neighbours, `to` with `by` how readily
// to each, from start[i] to start[i + 1]. A way out counted in `sum` alone leads beyond the map, where the level is 0.
type Flows = { sum: Float64Array; start: Int32Array; to: Int32Array; by: Float64Array };
type Place = [number, number];
// One width of groups: its flows, the group each cell lies in, and room to reckon in (over the groups: `x` their levels, `b` what is put in).
type Level = { a: Flows; group: Int32Array; rest: Float64Array; x: Float64Array; b: Float64Array };

// @tunable SETTLE: few: this many groups or fewer are settled by `sweeps` rounds over them; over: how much further than reckoned a group's
// correction is carried, since moving whole groups in steps falls short of the smooth change; most: the rounds at the most
const SETTLE = { few: 120, sweeps: 30, over: 1.8, most: 200 };

// The flows between groups: those between their cells, summed.
function between(a: Flows, group: Int32Array, n: number): Flows {
  const sum = new Float64Array(n),
    links = new Map<number, number>();
  for (let i = 0; i < group.length; i++) {
    if (!a.sum[i]) continue;
    const g = group[i];
    sum[g] += a.sum[i];
    for (let p = a.start[i]; p < a.start[i + 1]; p++) {
      const h = group[a.to[p]];
      if (h === g) sum[g] -= a.by[p];
      else links.set(g * n + h, (links.get(g * n + h) ?? 0) + a.by[p]);
    }
  }
  const start = new Int32Array(n + 1),
    to = new Int32Array(links.size),
    by = new Float64Array(links.size);
  for (const k of links.keys()) start[Math.floor(k / n) + 1]++;
  for (let g = 0; g < n; g++) start[g + 1] += start[g];
  const next = start.slice();
  for (const [k, v] of links) {
    const p = next[Math.floor(k / n)]++;
    to[p] = k % n;
    by[p] = v;
  }
  return { sum, start, to, by };
}
// The levels of groups over the cells: `place` a cell's two whole numbers, `up` those of the group a cell or a group lies in.
function levelsOf(a: Flows, place: (i: number) => Place, up: (x: number, y: number) => Place): Level[] {
  const out: Level[] = [];
  let places = Array.from(a.sum, (_, i) => place(i));
  while (places.length > SETTLE.few) {
    const at = new Map<number, number>(),
      groups: Place[] = [],
      group = Int32Array.from(places, ([x, y]) => {
        const g = up(x, y),
          key = g[0] * 1e6 + g[1];
        let k = at.get(key);
        if (k === undefined) {
          at.set(key, (k = groups.length));
          groups.push(g);
        }
        return k;
      }),
      n = groups.length;
    out.push({ a, group, rest: new Float64Array(places.length), x: new Float64Array(n), b: new Float64Array(n) });
    a = between(a, group, n);
    places = groups;
  }
  out.push({ a, group: new Int32Array(0), rest: new Float64Array(0), x: new Float64Array(0), b: new Float64Array(0) });
  return out;
}
// One round over the cells and one back: each set to the level at which its own flows balance.
function smooth({ sum, start, to, by }: Flows, x: Float64Array, b: Float64Array) {
  const n = sum.length;
  for (let q = 0; q < 2 * n; q++) {
    const i = q < n ? q : 2 * n - 1 - q;
    if (!sum[i]) continue;
    let s = b[i];
    for (let p = start[i], end = start[i + 1]; p < end; p++) s += by[p] * x[to[p]];
    x[i] = s / sum[i];
  }
}
// What flows out of each cell at the levels x.
function outflow({ sum, start, to, by }: Flows, x: Float64Array, out: Float64Array) {
  for (let i = 0; i < sum.length; i++) {
    let s = sum[i] * x[i];
    for (let p = start[i], end = start[i + 1]; p < end; p++) s -= by[p] * x[to[p]];
    out[i] = s;
  }
}
// x brought nearer the balance with b: smoothed, what is still wrong settled over the groups (twice over, but for the cells), smoothed.
function correct(levels: Level[], l: number, x: Float64Array, b: Float64Array) {
  const { a, group, rest, x: gx, b: gb } = levels[l];
  if (l === levels.length - 1) {
    for (let k = 0; k < SETTLE.sweeps; k++) smooth(a, x, b);
    return;
  }
  smooth(a, x, b);
  for (let k = 0; k < (l ? 2 : 1); k++) {
    outflow(a, x, rest);
    gb.fill(0);
    gx.fill(0);
    for (let i = 0; i < x.length; i++) if (a.sum[i]) gb[group[i]] += b[i] - rest[i];
    correct(levels, l + 1, gx, gb);
    for (let i = 0; i < x.length; i++) if (a.sum[i]) x[i] += SETTLE.over * gx[group[i]];
  }
  smooth(a, x, b);
}
// The flows with one cell of each body of cells that nothing leaves (a lake) held at level 0: such a body balances at any level alike.
function held(a: Flows): Flows {
  const sum = a.sum.slice(),
    seen = new Uint8Array(sum.length);
  for (let s = 0; s < sum.length; s++) {
    if (seen[s] || !sum[s]) continue;
    const body = [s];
    let open = false;
    seen[s] = 1;
    for (let k = 0; k < body.length; k++) {
      const i = body[k];
      let within = 0;
      for (let p = a.start[i]; p < a.start[i + 1]; p++) {
        const j = a.to[p];
        within += a.by[p];
        if (!seen[j]) ((seen[j] = 1), body.push(j));
      }
      if (sum[i] - within > 1e-9 * a.sum[i]) open = true;
    }
    if (!open) sum[s] *= 2;
  }
  return { ...a, sum };
}
const dot = (a: Float64Array, b: Float64Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
// The level of each cell at which its outflow is what is put in, b (which must net to nothing in a body of cells that nothing leaves), and
// the rounds it took: until no cell moves by `tolerance` (conjugate gradients, each step corrected over the groups).
function settled(
  flows: Flows,
  b: Float64Array,
  place: (i: number) => Place,
  up: (x: number, y: number) => Place,
  tolerance: number,
) {
  const a = held(flows),
    levels = levelsOf(a, place, up),
    n = b.length,
    x = new Float64Array(n),
    rest = b.map((v, i) => (a.sum[i] ? v : 0)),
    fix = new Float64Array(n),
    out = new Float64Array(n);
  correct(levels, 0, fix, rest);
  const way = fix.slice();
  let left = dot(rest, fix),
    rounds = 0;
  while (left > 0 && rounds < SETTLE.most) {
    rounds++;
    outflow(a, way, out);
    const step = left / dot(way, out);
    let most = 0;
    for (let i = 0; i < n; i++) {
      const d = step * way[i];
      x[i] += d;
      rest[i] -= step * out[i];
      most = Math.max(most, Math.abs(d));
    }
    if (most < tolerance) break;
    fix.fill(0);
    correct(levels, 0, fix, rest);
    const now = dot(rest, fix),
      on = now / left;
    left = now;
    for (let i = 0; i < n; i++) way[i] = fix[i] + on * way[i];
  }
  return { x, rounds };
}
export type { Flows };
export { SETTLE, settled };
