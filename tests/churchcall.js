// @suite integration
// A church the alderman calls for himself, no vote asked (Kim, 28 Dec 2026: "Alderman plans a church"; sim/parish callWhy, verb layOut): who may,
// which sizes and where, and that a played alderman's village raises it by the days its farms owe. On a small constructed state.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState, aldermen } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR, DAY } = VB['sim/rules'],
  Parish = VB['sim/parish'],
  Works = VB['sim/works'],
  Stone = VB['sim/churchstone'],
  { due } = VB['sim/obligations'];
const rows = Array.from({ length: 20 }, (_, y) => (y < 5 ? 'F'.repeat(24) : '.'.repeat(18) + '^'.repeat(6)));
Works.WORKS.on.church = Works.WORKS.on.bridge = false; // no farm gives one alone here
Parish.PARISH.piety = 2; // nor does a meeting vote one
for (const k of Works.CHURCHES) Works.WORKS.flock[k] = 5;

// A village of four farms, its alderman planned or, `hand`, played by hand: nothing of the village's is begun by a rule of his own
function made(hand) {
  const st = tinyState(tinyWorld(rows, { seed: 3 }), [{ at: [11, 10], farms: 4, sizes: [6, 6, 5, 6] }], { seed: 5 }),
    v = st.villages[0],
    houses = v.farmsteads.map((id) => st.households[st.farmsteads[id].household]);
  st.w.metres ??= 300;
  aldermen(st);
  for (const hh of houses) hh.grain.barley += 3000;
  if (hand) st.pawns[v.alderman].control = { auto: false, queue: [] }; // lint-allow: owner a test plays the alderman by hand
  const call = (actor, args) =>
    Sim.command(st, { actor, verb: 'layOut', target: v.id, args: { what: 'church', ...args }, source: 'player' });
  // days until `done`, and how many of the farms owed days on it
  const raise = (years, done) => {
    const start = st.t,
      owed = new Set();
    while (st.t < start + years * YEAR && !done()) {
      Sim.advance(st, DAY / 4);
      for (const o of due(st, { type: 'village', id: v.id }, 'creditor', 'days'))
        if (o.source === 'routine') owed.add(o.debtor.id);
    }
    assert.ok(done(), `done within ${years} years`);
    checkState(st);
    return { days: Math.round((st.t - start) / DAY), owed: owed.size };
  };
  return { st, v, houses, call, raise };
}
const { st, v, houses, call, raise } = made(true),
  boss = v.alderman;

// who may, and what
const site = Works.villageSite(st, v, 'chapel');
assert.ok(site >= 0);
assert.match(call(houses.find((hh) => hh.holder !== boss).holder, { kind: 'chapel', tile: site }), /not the alderman/);
assert.match(call(boss, {}), /no church/, 'the meeting has agreed to none, and he names none');
assert.match(call(boss, { kind: 'barn' }), /no church called/);
assert.match(call(boss, { kind: 'church', tile: site }), /more than 4 farms can do in 2 years/);
assert.match(call(boss, { kind: 'chapel', tile: v.center }), /near the green|in use/);
assert.match(call(boss, { kind: Stone.WHAT }), /no church stands there/);
const flock = Works.WORKS.flock.chapel;
Works.WORKS.flock.chapel = 500;
assert.match(call(boss, { kind: 'chapel', tile: site }), /too few people/);
Works.WORKS.flock.chapel = flock;
const least = Parish.PARISH.farms;
Parish.PARISH.farms = 5;
assert.match(call(boss, { kind: 'chapel', tile: site }), /5 farms or more/);
Parish.PARISH.farms = least;

// on a hex of his choosing, not the one the village would take
const other = Array.from({ length: st.w.N }, (_, t) => t).findLast(
  (t) => t !== site && Works.villageWhy(st, v, 'chapel', t) === null,
);
v.parish = { kind: 'chapel', year: 0 }; // the meeting agrees too, and its alderman begins it
assert.strictEqual(call(boss, { kind: 'chapel', tile: other }), true);
assert.strictEqual(v.parish, undefined);
const fac = Works.churchOf(st, v.id);
assert.strictEqual(fac.tile, other);
assert.deepStrictEqual(fac.owner, { type: 'village', id: v.id });
assert.match(call(boss, { kind: 'chapel', tile: site }), /at work on its church/);

// raised by the village, its alderman played by hand, and then its walls in stone the same way, with no years to wait
const wood = raise(2, () => fac.built !== null);
assert.strictEqual(call(v.alderman, { kind: Stone.WHAT }), true);
const stone = raise(3, () => fac.walls === 'stone');

// of an alderman who plans for himself the farms are asked for days of work too
const own = made(false);
assert.strictEqual(own.call(own.v.alderman, { kind: 'chapel' }), true, 'where the village would have it');
const lots = own.raise(2, () => !!Works.churchOf(own.st, own.v.id).built);
assert.ok(lots.owed >= 3, 'its farms owe days');
console.log(
  `churchcall ok: a chapel in ${wood.days} days by an alderman played by hand, its walls in stone in ${stone.days}; ` +
    `in ${lots.days} by ${lots.owed} farms' owed days by one who plans`,
);
