// @suite fast
// Cliffs by hand (Kim, 21 Dec 2026: the editor's Cliff brush; gen/cliffs keyOf, get, set) and cliffs in play: a side laid is a cliff on
// both its tiles with the top asked for, whatever the heights, the land over the water, and none between two water tiles; taken away it
// leaves nothing. In a land full of cliffs no walk of any pawn over many days steps across one, and a farm walled in on every side by
// hand lives on without a walk out.
const assert = require('assert');
const VB = require('../src/load.js');
const Sim = VB.sim;
const { cliffBetween, cliffTop, cliffList } = VB['world/cliffs'];
const { keyOf, get, set } = VB['gen/cliffs'];
const raise = (opt) => {
  const it = VB.gen.generate(3, opt);
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
// the walks under way, looked at every hour for `days` days: {steps, over: those across a cliff}
function walks(st, days) {
  const w = st.w;
  let steps = 0,
    over = 0;
  for (let h = 0; h < 24 * days; h++) {
    Sim.advance(st, 1);
    for (const a of st.agents)
      for (let k = 1; a.path && k < a.path.length; k++) {
        steps++;
        if (cliffBetween(w, a.path[k - 1], a.path[k])) over++;
      }
  }
  return { steps, over };
}

// 1. a side laid by hand
{
  const w = raise({ cols: 60, rows: 44, cliffs: 0 });
  let laid = 0,
    shore = 0;
  for (let i = 0; i < w.N; i++)
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j < i) continue;
      const key = keyOf(w, i, d),
        e = (d + 3) % 6;
      assert.strictEqual(key, keyOf(w, j, e), 'a side has one key, from either of its tiles');
      for (const to of [1, 2]) {
        set(w, key, to);
        if (w.water[i] && w.water[j]) assert.strictEqual(get(w, key), 0, 'no cliff between two water tiles');
        else {
          const top = w.water[i] ? 2 : w.water[j] ? 1 : to;
          assert.strictEqual(get(w, key), top, 'the top asked for, or the land over the water');
          assert(cliffBetween(w, i, j) && cliffBetween(w, j, i), 'a cliff on both its tiles');
          assert.strictEqual(cliffTop(w, i, d), top === 1);
          assert.strictEqual(cliffTop(w, j, e), top === 2);
          laid++;
          if (w.water[i] || w.water[j]) shore++;
        }
      }
      set(w, key, 0);
    }
  assert(laid > 0 && shore > 0, 'sides laid on land and on the shore');
  assert(w.cliff.every((c) => !c) && w.brow.every((c) => !c), 'taken away, a cliff leaves nothing');
}

// 2. a land full of cliffs, lived in
{
  const w = raise({ cols: 120, rows: 85, cliffs: 12 }),
    n = cliffList(w).length,
    { steps, over } = walks(Sim.seed(w, 3, 'populous'), 6);
  assert(n > 200 && steps > 1000, `many cliffs (${n}) and many steps (${steps})`);
  assert.strictEqual(over, 0, `no walk steps across a cliff (${over} of ${steps} do)`);
}

// 3. a farm walled in by hand
{
  const w = raise({ cols: 60, rows: 44, cliffs: 0 }),
    blob = (i) => [i, ...[0, 1, 2, 3, 4, 5].map((d) => w.nb[i * 6 + d])],
    dry = (t) => t >= 0 && !w.water[t] && !(w.river[t] > 0);
  let home = -1;
  for (let i = 0; i < w.N && home < 0; i++) if (blob(i).every(dry)) home = i;
  assert(home >= 0, 'a dry patch for the farm');
  const inside = new Set(blob(home));
  for (const t of inside)
    for (let d = 0; d < 6; d++) {
      const j = w.nb[t * 6 + d];
      if (j >= 0 && !inside.has(j)) set(w, keyOf(w, t, d), t < j ? 1 : 2);
    }
  const st = Sim.seed(w, 3, 'manual', [{ farm: home }]);
  assert.strictEqual(st.farmsteads.length, 1, 'the farm stands');
  const { over } = walks(st, 6);
  assert.strictEqual(over, 0, 'no walk leaves the walled farm over its cliffs');
}
console.log('cliffhand ok');
