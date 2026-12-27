// @suite fast
// A work spot never leaves its tile (Kim, 30 November; the rule in world/grid): a spot only shifts a pawn within the tile of the work it
// does there, and going to another tile is a walk. The tile a pawn stands on is read from its x, y (sim/pose tileAt), and rules read that
// tile, so a spot over a tile edge would change the game. 1. Every named spot (WORK_SPOTS), at the widest pawn offsets. 2. The fisher's
// spot by the water, toward each of the six neighbours. 3. In a running game, every pawn at its task's spot stands on the task's tile.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  { WORK_SPOTS, PAWN_OFFSET, spotOn, onTile } = VB['world/grid'],
  { tileAt } = VB['sim/pose'],
  { KINDS } = VB['sim/kinds'];
const { generated } = require('./lib/worlds.js');
const { tinyWorld } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const w = tinyWorld(Array.from({ length: 9 }, () => '.........')),
  st = { w },
  mid = 4 * w.COLS + 4,
  // the four corners of a pawn's own offset (a.ox, a.oy), the widest any pawn has
  corners = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => ({ ox: sx * PAWN_OFFSET.x, oy: sy * PAWN_OFFSET.y })));

// 1. Every named spot, from each corner of the offset, stands on its tile (an odd row's tile and an even row's), whichever side its yard is
// laid by (world/yards).
w.yard = new Int8Array(w.N).fill(-1);
for (const [t, side] of [mid, mid + w.COLS].flatMap((t) => [0, 1, 2, 3, 4, 5].map((k) => [t, k]))) {
  w.yard[t] = side;
  for (const name of Object.keys(WORK_SPOTS))
    for (const a of corners) {
      const [x, y] = spotOn(name, w, a, t);
      assert.strictEqual(tileAt(st, x, y), t, `spot ${name} at offset ${a.ox}, ${a.oy} leaves tile ${t}, yard ${side}`);
      assert.deepStrictEqual(onTile(name)(st, a, { site: t }), [x, y], `onTile(${name}) is spotOn on the job's tile`);
    }
}
assert.throws(() => onTile('nowhere'), /no work spot/, 'an unknown spot is refused when the kind is made');

// 2. Fishing (and fishing for the rack) stands on the bank, at its edge toward the water, whichever neighbour the water is.
for (const kind of ['fish', 'rackfish'])
  for (let k = 0; k < 6; k++) {
    const water = w.nb[mid * 6 + k];
    for (const a of corners) {
      const [x, y] = KINDS[kind].spot(st, a, { site: mid, water });
      assert.strictEqual(tileAt(st, x, y), mid, `${kind} toward neighbour ${k} stands off its bank`);
    }
  }

// 3. A running game, half an hour at a time: a pawn at work at its task's spot stands on the task's tile (checkState's rule, counted
// here so that the test knows it saw pawns at their spots).
{
  const island = generated(7, { cols: 120, rows: 85 });
  const game = Sim.seed(island, 7, 'populous'),
    t0 = game.t,
    kinds = new Set();
  let atSpot = 0;
  while (game.t < t0 + 150) {
    Sim.advance(game, 0.5);
    for (const a of game.agents) {
      const j = a.job;
      if (!j || !a.leg || a.leg.kind !== 'work' || a.path || !KINDS[j.kind].spot) continue;
      const [x, y] = KINDS[j.kind].spot(game, a, j);
      if (Math.abs(a.x - x) + Math.abs(a.y - y) >= 1e-6) continue; // its work step is elsewhere (the forest of a firewood trip)
      atSpot++;
      kinds.add(j.kind);
      assert.strictEqual(tileAt(game, x, y), j.site, `${j.key}: at its spot on another tile`);
    }
  }
  assert.ok(atSpot > 1000 && kinds.size >= 10, `pawns seen at their spots: ${atSpot}, of ${kinds.size} kinds`);
  assert.deepStrictEqual(checkState(game), [], 'invariants');
}
console.log('spots ok');
