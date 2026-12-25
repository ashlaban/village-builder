// @suite fast
// The finer coast's trial (src/coast; Kim, 25 Dec 2026): off, it is nowhere; on, it changes only the line between a land tile and a water tile, each
// keeping its middle; walkers keep out of its water; and it is named only in the few files of HOOKS, so that it can be taken out again.
const fs = require('fs'),
  path = require('path'),
  assert = require('node:assert');
const VB = require('../src/load.js'),
  { generated } = require('./lib/worlds.js');
const Shape = VB['coast/shape'],
  Paint = VB['coast/paint'],
  { FINE, beside } = VB['world/nested'],
  Foot = VB['sim/foot'];
// Every file outside src/coast that names it, and what for.
const HOOKS = {
  'src/draw/bake.ts': 'the ground painted, and what stands on it kept dry',
  'src/sim/foot.ts': 'what a small hex costs to walk',
  'src/page/chunks.js': "the tiles' outlines in the grid",
  'src/page/loader.js': 'the choice told to a new or loaded world',
  'src/page/editor.js': 'the choice in the editor',
  'src/page/start.js': 'the choice in Play a Scenario',
  'src/page/input.js': 'that choice handed to the build',
  'src/body.html': 'its controls',
  'src/load.js': 'generated',
};
const root = path.join(__dirname, '..'),
  naming = fs
    .readdirSync(path.join(root, 'src'), { recursive: true })
    .map((f) => 'src/' + String(f).split(path.sep).join('/'))
    .filter((f) => !f.startsWith('src/coast') && /\.(ts|js|html)$/.test(f))
    .filter((f) => /coast\/(shape|paint)|edCoast|genCoast/.test(fs.readFileSync(path.join(root, f), 'utf8')));
assert.deepStrictEqual(naming.sort(), Object.keys(HOOKS).sort(), 'the files that name the trial');

const w = generated(7, { cols: 60, rows: 45 });
if (!w.dev) VB['sim/paths'].initWear?.(w);
w.dev ||= new Uint8Array(w.N);
for (let t = 0; t < w.N; t++) assert.strictEqual(Shape.marks(w, t), null, 'no finer coast unless a world asks for it');
assert.strictEqual(Paint.shoreLocator(w).off, undefined);
Shape.begin(w, { cols: 60 });
assert.strictEqual(Shape.isFine(w), false);
Shape.begin(w, { coast: 'fine' });

const kinds = [0, 0];
let given = 0;
for (let t = 0; t < w.N; t++) {
  const m = Shape.marks(w, t);
  if (!m) continue;
  const own = w.water[t] ? 0 : 1;
  kinds[own]++;
  assert.ok(
    [0, 1, 2, 3, 4, 5].some((d) => w.water[w.nb[t * 6 + d]] !== w.water[t]),
    'only a tile on the coast is changed',
  );
  for (let s = 0; s < 49; s++) {
    if (m[s] !== own) given++;
    if (Math.hypot(FINE.x[s], FINE.y[s]) * w.HW < Shape.COAST.heart) assert.strictEqual(m[s], own, "a tile's middle");
  }
  assert.deepStrictEqual(Shape.marks(w, t), m, 'the same each time it is asked');
}
assert.ok(kinds[0] > 20 && kinds[1] > 20 && given > 500, `the coast moves both ways: ${kinds} tiles, ${given} hexes`);

// from every land tile's middle to its land neighbours' the small hexes are dry all the way: no land is parted
const landAt = (c) => {
  const t = Math.floor(c / 49),
    m = Shape.marks(w, t);
  return m ? m[c - t * 49] === 1 : !w.water[t];
};
for (let t = 0; t < w.N; t += 3) {
  if (w.water[t] || !Shape.marks(w, t)) continue;
  const seen = new Set([t * 49]),
    near = new Set([t]);
  for (let d = 0; d < 6; d++) near.add(w.nb[t * 6 + d]);
  for (const c of seen)
    for (let d = 0; d < 6; d++) {
      const n = beside(w, c, d);
      if (n >= 0 && near.has(Math.floor(n / 49)) && landAt(n)) seen.add(n);
    }
  for (const j of near) if (j >= 0 && !w.water[j]) assert.ok(seen.has(j * 49), `land from tile ${t} to ${j}`);
}

// a tile in use keeps its whole hexagon
const at = Array.from({ length: w.N }, (_, t) => t).find((t) => !w.water[t] && Shape.marks(w, t));
w.dev[at] = 1;
assert.strictEqual(Shape.marks(w, at), null, 'a field is not cut by the coast');
w.dev[at] = 0;

// the painter's answer: a tile's middle is its own, and its sign is land or water, at every zoom
for (const level of [0, 1, 2]) {
  const find = Paint.shoreLocator(w, level),
    o = [0, 0];
  for (let t = 0; t < w.N; t += 7) {
    assert.strictEqual(find(w.hx[t], w.hy[t], o), t);
    assert.strictEqual(find.off > 0, !w.water[t]);
  }
}
// walkers: a small hex under water costs what water does
const wet = Shape.marks(w, at).indexOf(0);
if (!w.foot) Foot.initFoot(w);
const costs = Foot.costsOf(w);
Foot.price(w, costs, at);
assert.strictEqual(costs.fine[costs.slot[at] * 49 + wet], Foot.SMALL.water);
console.log(`coast: ok (${kinds[1]} land and ${kinds[0]} water tiles changed, ${given} small hexes)`);
