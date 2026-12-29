// @suite fast
// Who moves and who holds what after a match (VB-1100), on a small constructed state, the case of the playtest of 16 November: a widowed
// holder with five children, the eldest a minor, marries onto a widow's farm. The five go with him, the minor takes his farm, held in
// trust by the receiving home, and the widow keeps hers. The skip stops at the offer.
const holdWeddings = require('./lib/wed.js');
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  L = VB['sim/lifecycle'];
const { tinyWorld, tinyState, ordinaryWeather } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const w = tinyWorld(Array(18).fill('.'.repeat(28)), { seed: 7 });
// Three farms of one village: Hans (0), his wife (1) and their five; a couple with three; Ingeborg's husband (11), she (12) and a son.
const st = tinyState(w, [{ at: [7, 9], farms: 3, sizes: [7, 4, 3] }]);
st.naturalDeaths = false;
ordinaryWeather(st); // the spring as the case was built on: the ground thawed, the fields hoed on its first days (VB-354)
const HANS = 0,
  INGEBORG = 12,
  SON = 13,
  KIDS = [2, 3, 4, 5, 6];
KIDS.forEach((id, i) => {
  const a = [14, 12, 10, 8, 5][i];
  st.pawns[id].born = st.t - a * Sim.YEAR - Sim.DAY;
  st.pawns[id].age = a;
});
VB['sim/wishes'].seedAsking(st); // the askings, written at their births, again for the births now set (and the queue's index by village)
assert.deepStrictEqual(
  KIDS.map((id) => st.pawns[id].father),
  KIDS.map(() => HANS),
  "the five are Hans's",
);
L.killPawn(st, 1, 'illness');
L.killPawn(st, 11, 'illness');
Sim.advance(st, Sim.DAY);
const sodergarden = st.pawns[HANS].household,
  ostergarden = st.pawns[INGEBORG].household;
assert.strictEqual(st.households[sodergarden].holder, HANS, 'Hans holds his farm, widowed');
assert.strictEqual(st.households[ostergarden].holder, INGEBORG, 'Ingeborg holds hers, widowed');
// Ingeborg is played: the skip stops for the offer and names it, so that the page opens it where it is answered.
Sim.inhabit(st, INGEBORG);
const cursor = Sim.skipFrom(st, null);
// The match, Hans's side asking, to live at Ingeborg's, due tomorrow: open until then.
assert.strictEqual(
  Sim.command(st, {
    actor: HANS,
    verb: 'offer',
    target: INGEBORG,
    source: 'asking',
    args: { basis: 'match', gives: { man: HANS, home: ostergarden }, wants: { woman: INGEBORG }, due: st.t + Sim.DAY },
  }),
  true,
);
const o = st.offers[0],
  lived = st.pawns.map((p) => p.household);
assert.ok(o, 'the offer is open');
const stop = Sim.skipStop(st, cursor);
assert.ok(
  stop && stop.why === 'offer' && stop.offer === o.id,
  `the skip stops at the offer, by its id: ${JSON.stringify(stop)}`,
);
// A yes from both, the wedding that then waits for the played one (Kim, 25 Dec 2026), and the next morning.
for (const by of [HANS, INGEBORG])
  Sim.command(st, { actor: by, verb: 'answer', target: o.id, args: { yes: true }, source: 'player' });
assert.ok(!st.offers.length, 'the offer closed');
holdWeddings.read(st, HANS);
assert.strictEqual(
  Sim.command(st, { actor: HANS, verb: 'choose', args: { key: 'wed', args: {} }, source: 'player' }),
  true,
  'and they take "Marry and move"',
);
holdWeddings(st, HANS);
Sim.advance(st, (Math.floor(st.t / Sim.DAY) + 1) * Sim.DAY + 0.1 - st.t); // to the next day's first step: its care for a farm left alone, before the heads plan in the night
for (const p of st.pawns)
  if (p.alive)
    assert.strictEqual(
      p.household,
      p.id === HANS || KIDS.includes(p.id) ? ostergarden : lived[p.id],
      `pawn ${p.id}: Hans and his five move to Ingeborg's, nobody else moves`,
    );
assert.strictEqual(st.households[ostergarden].holder, INGEBORG, 'Ingeborg keeps hers');
assert.strictEqual(st.households[sodergarden].holder, KIDS[0], "the minor takes Hans's farm");
const trustOf = (h) => st.liveTrusts.map((i) => st.trusts[i]).find((x) => x.household === h);
assert.strictEqual(trustOf(sodergarden)?.trustee, ostergarden, 'held in trust by the receiving home');
assert.strictEqual(trustOf(ostergarden), undefined, 'hers is in no trust');
assert.strictEqual(Sim.heirRanking(st, st.households[ostergarden])[0], SON, "her son is still the home's first heir");
const bad = checkState(st);
assert.ok(!bad.length, bad.slice(0, 3).join('; '));
console.log("match moves ok: the widower and his five move, the minor's farm in trust at the home, the widow's hers");
