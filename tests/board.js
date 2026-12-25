// @suite fast
// The notice board of a night's planning (sim/board; Kim, 25 Dec 2026, "Are there queries that are repeated across many households?"):
// what a household shows its neighbours is worked out once while the heads plan through the night. A buyer reads what the seller showed
// as it was first asked; what has gone since is not promised again; by day nothing is on the board, and the buyer sees what is there.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR, DAY, TICKS } = VB['sim/rules'],
  { MORNING } = VB['sim/plandays'];
const Board = VB['sim/board'],
  Food = VB['sim/foodbuy'],
  Stores = VB['sim/stores'];

// Household `buyer` short of grain with tar to pay for it, and `seller` with more than two years' food
function setting() {
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(40))),
    [{ at: [6, 8], farms: 2, sizes: [5, 5] }],
    { seed: 4 },
  );
  st.t = YEAR + 5 * DAY; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
  const [buyer, seller] = st.households;
  Stores.take(st, buyer, 'grain', Stores.grainOf(buyer) * 0.8, 'away');
  Stores.put(st, seller, 'grain', 1500, { kind: 'plot' }, { barley: 1500 });
  Stores.put(st, buyer, 'tar', 4, 'away');
  return { st, buyer, seller };
}

// ---- an answer is worked out once a night, for each question and household ----
{
  const { st, buyer, seller } = setting();
  let asked = 0;
  const ask = (hh, what = 'a') => Board.shown(st, what, hh, () => ++asked);
  assert.deepStrictEqual([ask(seller), ask(seller)], [1, 2], 'with no board each asks for itself');
  assert.strictEqual(st.board, undefined, 'and nothing is written');
  Board.open(st);
  assert.deepStrictEqual([ask(seller), ask(seller), ask(buyer), ask(seller, 'b')], [3, 3, 4, 5]);
  Board.close(st);
  assert.strictEqual(ask(seller), 6, 'taken down, each asks for itself again');
}

// ---- grain that went during the night: still shown, never promised; by day the buyer sees that it is gone ----
{
  const { st, buyer, seller } = setting(),
    best = () => Food.bestBuy(st, buyer, Food.shortOf(st, buyer));
  Board.open(st);
  assert.strictEqual(best()?.from, seller, 'the seller shows grain to spare');
  Stores.take(st, seller, 'grain', Stores.grainOf(seller) * 0.9, 'away');
  assert.strictEqual(best(), null, 'what is gone is not promised, whatever the board shows');
  Stores.put(st, seller, 'grain', 3000, { kind: 'plot' }, { barley: 3000 });
  assert.strictEqual(best()?.from, seller);
  Board.close(st);
  Stores.take(st, seller, 'grain', Stores.grainOf(seller) * 0.9, 'away');
  VB.resetCounts();
  assert.strictEqual(best(), null, 'by day the buyer sees that it is gone');
}

// ---- the board is up from the villages' step to the asks between households ----
{
  const { st } = setting();
  const up = [];
  for (let k = 0; k <= MORNING.from + MORNING.last; k++) {
    if (st.board) up.push(k - MORNING.from);
    Sim.advance(st, 1 / TICKS);
  }
  assert.deepStrictEqual(
    [up[0], up.at(-1), up.length],
    [0, MORNING.last - 1, MORNING.last],
    'while the heads plan, and no longer',
  );
  assert.strictEqual(st.board, undefined, 'and down once the asks between households are made');
}
console.log('board: ok');
