// @sys page/edcliff: the archipelago editor's Cliff brush: a cliff drawn by a drag along the tiles' sides, turned round by a tap, erased
// A cliff lies on the side between two tiles (world/cliffs), so its brush follows the tiles' corners, not the tiles: a press takes the
// corner nearest the pointer, and a drag walks from corner to corner after it, each step a side (Kim, 21 Dec 2026: the brush after the
// generated cliffs, so that a manor can stand on a spot with cliffs on three sides). Going back over the last steps takes them back.
// The whole stroke has its top on one side of the way it was drawn: the side where the land is the higher in all, as a cliff that
// turned its face half way would read as two. A tap on a cliff turns its whole run round. The heights are not moved.
// edit.cliff: what was laid by hand, a Map of side key to what stands there (gen/cliffs keyOf, get), laid again as cover is (edApply).
const HandCliffs = VB['gen/cliffs'];
// the stroke under way: the corner it has reached and those before it, its steps, and what stood on every side it has touched
let edCrag = null;

// Corner c of tile i lies between its directions c and c + 1 (w.nb's order, counter-clockwise from the east).
const cornerAt = (wd, i, c) => {
  const a = ((60 * c + 30) * Math.PI) / 180;
  return [wd.hx[i] + wd.R * Math.cos(a), wd.hy[i] - wd.R * Math.sin(a)];
};
// The three steps from corner c of tile i: the corner reached {i, c}, the side walked (tile t, direction d), and whether tile t lies on
// the left of the way.
function cornerSteps(wd, i, c) {
  const j = wd.nb[i * 6 + c],
    out = [
      { i, c: (c + 1) % 6, t: i, d: (c + 1) % 6, left: true },
      { i, c: (c + 5) % 6, t: i, d: c, left: false },
    ];
  if (j >= 0) out.push({ i: j, c: (c + 1) % 6, t: j, d: (c + 2) % 6, left: false });
  return out;
}
const sameSpot = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
// The corner of the land nearest (x, y) on the map, {i, c}, or null off the map.
function cornerNear(wd, x, y) {
  const i = loc(x, y, [0, 0]);
  if (i < 0) return null;
  let best = 0,
    bd = Infinity;
  for (let c = 0; c < 6; c++) {
    const [cx, cy] = cornerAt(wd, i, c),
      d = Math.hypot(cx - x, cy - y);
    if (d < bd) ((bd = d), (best = c));
  }
  return { i, c: best };
}
// The key of the side nearest (x, y), or -1 where none is within a third of a tile's radius.
function sideNear(wd, x, y) {
  const i = loc(x, y, [0, 0]);
  if (i < 0) return -1;
  let key = -1,
    bd = wd.R / 3;
  for (let d = 0; d < 6; d++) {
    const a = (d * Math.PI) / 3, // how far the point stands inside the side toward d
      off = wd.HW / 2 - ((x - wd.hx[i]) * Math.cos(a) - (y - wd.hy[i]) * Math.sin(a));
    if (off < bd) ((bd = off), (key = HandCliffs.keyOf(wd, i, d)));
  }
  return key;
}
// Which way the stroke's steps have their top: true on the left of the way, by the land's height in all; level land counts as the left's.
function topLeft(wd, steps) {
  const high = (t) => (wd.water[t] ? 0 : wd.he[t]);
  let sum = 0;
  for (const s of steps) {
    const o = wd.nb[s.t * 6 + s.d];
    if (o >= 0) sum += (high(s.t) - high(o)) * (s.left ? 1 : -1);
  }
  return sum >= 0;
}
// Side `key` laid as `to` by hand, and its tiles named in `done` to be painted again.
function edCliffSet(key, to, done) {
  const wd = edit.wd;
  if (!HandCliffs.set(wd, key, to)) return;
  edit.cliff.delete(key);
  edit.cliff.set(key, HandCliffs.get(wd, key));
  done.add((key / 6) | 0).add(wd.nb[key]);
}
// The stroke's steps laid afresh: what stood before it put back on every side it touched, then its steps, all with one top.
function edCliffLay(done) {
  const wd = edit.wd,
    left = topLeft(wd, edCrag.steps),
    want = new Map();
  for (const s of edCrag.steps) {
    const key = HandCliffs.keyOf(wd, s.t, s.d);
    if (key < 0) continue;
    if (!edCrag.was.has(key)) edCrag.was.set(key, HandCliffs.get(wd, key));
    want.set(key, (s.left === left) === (((key / 6) | 0) === s.t) ? 1 : 2);
  }
  for (const [key, v] of edCrag.was) edCliffSet(key, want.get(key) ?? v, done);
}
// The stroke walked on toward (x, y): from corner to corner as long as each is nearer than the last.
function edCliffWalk(x, y) {
  const wd = edit.wd,
    far = (p) => Math.hypot(p[0] - x, p[1] - y);
  let walked = false;
  for (;;) {
    const at = edCrag.spots[edCrag.spots.length - 1];
    let best = null,
      bd = far(cornerAt(wd, at.i, at.c)) - 1; // nearer by a map unit at least, so that a pointer at rest midway does not waver
    for (const s of cornerSteps(wd, at.i, at.c)) {
      const d = far(cornerAt(wd, s.i, s.c));
      if (d < bd) ((bd = d), (best = s));
    }
    if (!best) return walked;
    walked = true;
    const back = edCrag.spots[edCrag.spots.length - 2];
    if (back && sameSpot(cornerAt(wd, back.i, back.c), cornerAt(wd, best.i, best.c))) {
      edCrag.spots.pop();
      edCrag.steps.pop();
    } else {
      edCrag.spots.push({ i: best.i, c: best.c });
      edCrag.steps.push(best);
    }
  }
}
// A tap on a cliff turns its whole run round: every cliff joined to it corner by corner, but those on a shore, where the land is the top.
function edCliffTurn(first, done) {
  const wd = edit.wd,
    seen = new Set([first]),
    todo = [first];
  while (todo.length) {
    const key = todo.pop(),
      i = (key / 6) | 0,
      d = key % 6;
    for (const c of [d, (d + 5) % 6])
      for (const s of cornerSteps(wd, i, c)) {
        const k = HandCliffs.keyOf(wd, s.t, s.d);
        if (k >= 0 && !seen.has(k) && HandCliffs.get(wd, k)) (seen.add(k), todo.push(k));
      }
  }
  for (const key of seen) edCliffSet(key, 3 - HandCliffs.get(wd, key), done);
}
// page/editor's edStroke, for the Cliff brush: the stroke at (x, y) on the map; `first`, `from` its last point. The tiles to paint again.
function edCliffStroke(x, y, first, from) {
  const wd = edit.wd,
    done = new Set();
  if (!edBrush.cliff) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) / (wd.R / 3)));
    for (let s = 1; s <= steps; s++) {
      const key = sideNear(wd, from[0] + ((x - from[0]) * s) / steps, from[1] + ((y - from[1]) * s) / steps);
      if (key >= 0) edCliffSet(key, 0, done);
    }
    return [...done];
  }
  if (first) {
    const at = cornerNear(wd, x, y);
    edCrag = at && { spots: [at], steps: [], was: new Map(), tap: sideNear(wd, x, y), moved: false };
  } else if (edCrag && edCliffWalk(x, y)) {
    edCrag.moved = true;
    edCliffLay(done);
  }
  return [...done];
}
// The stroke ends: one that never left its corner was a tap, and turns the cliff under it round. The tiles to paint again.
function edCliffEnd() {
  const crag = edCrag,
    done = new Set();
  edCrag = null;
  if (crag && !crag.moved && crag.tap >= 0 && HandCliffs.get(edit.wd, crag.tap)) edCliffTurn(crag.tap, done);
  return [...done];
}
