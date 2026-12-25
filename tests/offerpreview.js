// @suite fast
// VB-1100: what a yes to an offer would bring (sim/preview offerPreview), on a small constructed state, the case of the playtest of 16
// November: a widowed holder with five children, the eldest a minor, marries onto a widow's farm. The preview names the five children
// who move (four with their father, the minor heir to kin the next day), the minor's farm held in trust by the receiving home, its heir
// and its food; after a yes and the next day, the state is what it said, and the preview wrote nothing to st.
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
const o = st.offers[0];
assert.ok(o, 'the offer is open');
const stop = Sim.skipStop(st, cursor);
assert.ok(
  stop && stop.why === 'offer' && stop.offer === o.id,
  `the skip stops at the offer, by its id: ${JSON.stringify(stop)}`,
);
const before = JSON.stringify({ ...st, w: null }),
  count = VB.count.previewWalk;
const pv = Sim.offerPreview(st, o.id, INGEBORG);
assert.strictEqual(JSON.stringify({ ...st, w: null }), before, 'the preview writes nothing to st');
assert.ok(VB.count.previewWalk > count, 'the preview counts its walk');
assert.strictEqual(Sim.offerPreview(st, 999, INGEBORG), null, 'no preview of an offer not open');
// a call to a party to settle marks its site's ground, which the copy shares with st: it has no preview, and the ground stays wild
{
  const s = tinyState(w, [{ at: [7, 9], farms: 3, sizes: [7, 4, 3] }]),
    grown = s.pawns.filter((p) => p.alive && p.age >= 18 && !Sim.isHolder(s, p.id)).map((p) => p.id),
    ground = JSON.stringify(Array.from(s.w.dev)),
    r = Sim.command(s, {
      actor: grown[0],
      verb: 'offer',
      target: grown[1],
      source: 'round',
      args: {
        basis: 'party',
        gives: { from: 0, all: grown.slice(0, 2), followers: [grown[1]], house: 23, field: 24 },
        due: s.t + Sim.DAY,
      },
    });
  assert.strictEqual(r, true, String(r));
  const seen = Sim.offerPreview(s, s.offers[0].id);
  assert.strictEqual(JSON.stringify(Array.from(s.w.dev)), ground, 'the preview marks no ground');
  assert.strictEqual(seen, null, 'a party has no preview');
}
assert.strictEqual(pv.by, INGEBORG, 'whose estimate it is');
assert.strictEqual(pv.home, ostergarden, "the couple lives at Ingeborg's");
assert.strictEqual(pv.lapses, null);
const moved = (id) => pv.moves.find((m) => m.pawn === id);
assert.deepStrictEqual(moved(HANS), { pawn: HANS, from: sodergarden, to: ostergarden, as: 'spouse' }, 'Hans moves in');
for (const id of KIDS)
  assert.deepStrictEqual(
    moved(id),
    { pawn: id, from: sodergarden, to: ostergarden, as: 'child' },
    `child ${id} moves to Ingeborg's`,
  );
assert.strictEqual(pv.moves.length, 6, 'nobody else moves');
const farm = (h) => pv.farms.find((f) => f.household === h);
assert.deepStrictEqual(
  farm(sodergarden),
  { household: sodergarden, before: HANS, holder: KIDS[0], trustee: ostergarden, guardian: null, empty: false },
  "the minor takes Hans's farm, held in trust by the receiving home",
);
assert.strictEqual(farm(ostergarden).holder, INGEBORG, 'Ingeborg keeps hers');
assert.ok(
  pv.food.before > pv.food.after && pv.food.after > 0,
  `food falls with six more mouths: ${pv.food.before} to ${pv.food.after} days`,
);
// A yes from both, the wedding that then waits for the played one (Kim, 25 Dec 2026), and the next morning: the state is what the preview said.
for (const by of [HANS, INGEBORG])
  Sim.command(st, { actor: by, verb: 'answer', target: o.id, args: { yes: true }, source: 'player' });
assert.ok(!st.offers.length, 'the offer closed');
assert.strictEqual(
  Sim.command(st, { actor: HANS, verb: 'choose', args: { key: 'wed', args: {} }, source: 'player' }),
  true,
  'and they take "Marry and move"',
);
// the seed sown meanwhile on the home's farm and the one it holds in trust, which the preview does not foresee (sowing takes its
// worth, sim/value: a field under way is sown the same day)
const farmsOf = () => [ostergarden, sodergarden].map((h) => st.farmsteads[st.households[h].farmstead]),
  unsown = farmsOf().flatMap((F) => F.fields.filter((fd) => fd.stage !== 'sown'));
Sim.advance(st, (Math.floor(st.t / Sim.DAY) + 1) * Sim.DAY + 0.1 - st.t); // to the next day's first step: its care for a farm left alone, before the heads plan in the night
for (const m of pv.moves)
  assert.strictEqual(st.pawns[m.pawn].household, m.to, `pawn ${m.pawn} lives where the preview said`);
for (const f of pv.farms) {
  const hh = st.households[f.household],
    t = st.liveTrusts.map((i) => st.trusts[i]).find((x) => x.household === f.household);
  assert.strictEqual(hh.holder, f.holder, `farm ${f.household}: its holder`);
  assert.strictEqual(t ? t.trustee : null, f.trustee, `farm ${f.household}: held in trust as said`);
}
assert.strictEqual(Sim.heirRanking(st, st.households[ostergarden])[0] ?? null, pv.heir.after, "the home's first heir");
// the preview's own measure (sim/preview foodDays: rations of grain above the seed reserve, meals and larder over the members' rations),
// the preview's less the day's food eaten since (both are whole days, rounded down: 2 at most) and the days of the seed sown meanwhile
const home = st.households[ostergarden],
  E = VB['sim/rules'].ECON,
  need = home.members.reduce((n, m) => n + (st.pawns[m].age >= 14 ? E.ration.adult : E.ration.child), 0),
  seedDays =
    unsown.filter((fd) => fd.stage === 'sown').reduce((n, fd) => n + VB['sim/crops'].CROPS[fd.crop].seed, 0) / need,
  food = Sim.foodDays(st, home);
assert.ok(
  food <= pv.food.after + 1 && food >= pv.food.after - seedDays - 2,
  `the home's food the next morning, ${food} days, is the preview's ${pv.food.after}, less what is eaten and ${seedDays.toFixed(1)} days of seed sown`,
);
const bad = checkState(st);
assert.ok(!bad.length, bad.slice(0, 3).join('; '));
console.log(
  `offer preview ok: ${pv.moves.length} move, the minor's farm in trust at the home, food ${pv.food.before} to ${pv.food.after} days`,
);
