// @suite fast
// A farm's yard on the 49 small hexes of its tile (world/yards; Kim, 27 Dec 2026), for each side a gate can be on: 1. no two buildings stand on
// one small hex, and all lie on the tile; 2. from the gate one walks over open small hexes to the middle and to the front of every building;
// 3. turning the gate moves no building; 4. a walk in goes round the buildings.
const assert = require('assert');
const VB = require('../src/load.js'),
  { YARDS, GROUND, placeIn, onGround } = VB['world/yards'],
  { spotOn } = VB['world/grid'],
  { FINE, beside, cellAt } = VB['world/nested'],
  { builtOver } = VB['sim/foot'],
  { smallRoute } = VB['sim/smallhex'],
  { faceGate, turnGate, gatePoint } = VB['sim/entrances'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { w } = tinyState(tinyWorld(Array(15).fill('.'.repeat(21))), [{ at: [2, 12], farms: 1 }]),
  t = 5 * w.COLS + 12,
  middle = (s) => [w.hx[t] + FINE.x[s] * w.HW, w.hy[t] + FINE.y[s] * w.HW];
w.dev[t] = 3;
for (let side = 0; side < 6; side++) {
  w.gate[t] = w.yard[t] = side;
  const kept = {};
  for (let s = 0; s < 49; s++) {
    const inside = Object.keys(GROUND).filter((k) => {
      const [px, py] = YARDS[side][k],
        [wide, deep] = GROUND[k],
        [x, y] = [FINE.x[s] * w.HW, FINE.y[s] * w.HW];
      return Math.abs(x - px) <= wide / 2 && y <= py && y >= py - deep;
    });
    assert(inside.length < 2, `side ${side}: ${inside.join(' and ')} stand on one small hex`);
    if (inside.length) kept[inside[0]] = (kept[inside[0]] || 0) + 1;
    assert.strictEqual(onGround(side, FINE.x[s] * w.HW, FINE.y[s] * w.HW), inside[0] || null);
  }
  assert.deepStrictEqual(Object.keys(kept).sort(), Object.keys(GROUND).sort(), `side ${side}: each has its ground`);
  // the open small hexes walked to from the gate
  const wall = builtOver(w, t),
    [gx, gy] = gatePoint(w, t),
    first = cellAt(w, t, gx, gy) - t * 49,
    seen = new Set([first]);
  assert(!wall[first], `side ${side}: the gate is clear`);
  for (const s of seen)
    for (let d = 0; d < 6; d++) {
      const n = beside(w, t * 49 + s, d) - t * 49;
      if (n >= 0 && n < 49 && !wall[n]) seen.add(n);
    }
  assert(seen.has(cellAt(w, t, w.hx[t], w.hy[t]) - t * 49), `side ${side}: the middle is open to the gate`);
  for (const k of Object.keys(GROUND)) {
    const [px, py] = placeIn(w, t, k),
      front = [...seen].some((s) => Math.abs(FINE.x[s] * w.HW - px) < 7 && Math.abs(FINE.y[s] * w.HW - py - 3) < 5);
    assert(front, `side ${side}: one comes to the front of the ${k}`);
  }
  // 4. a walk in to the middle and to the door
  const from = w.nb[t * 6 + side];
  for (const [x, y] of [[w.hx[t], w.hy[t]], spotOn('door', w, { ox: 0, oy: 0 }, t)]) {
    const way = smallRoute(w, [from, t], w.hx[from], w.hy[from], x, y),
      through = way.slice(0, -1).filter((c) => Math.floor(c / 49) === t && wall[c - t * 49]);
    assert.strictEqual(through.length, 0, `side ${side}: the walk in goes through a building`);
  }
}
// 3. laid by its gate, and there it stays
faceGate(w, t, t + 3);
const laid = placeIn(w, t, 'house');
assert.strictEqual(w.yard[t], w.gate[t]);
turnGate(w, t, (w.gate[t] + 3) % 6);
assert.deepStrictEqual(placeIn(w, t, 'house'), laid, 'the house stands where it stood');
console.log('yards ok');
