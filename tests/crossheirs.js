// @suite fast
// An heir's places left behind (sim/heirs transfer), on a constructed state of the logic only: the heir moves to the farm it takes, and
// each farm it or its spouse held where they lived is handed on, so that no household is left standing with its holder gone. The case
// found in the 40-year save (VB-2088; small-y40, year 36): a husband held a farm of his own (B) in trust with his wife's household (A,
// which she holds; sim/trust: B's house empty, its holder living with the trustee), and was heir to a third farm (C). heirsPlace finds
// his own farm B first, and B was handed on; his wife's farm A was not, though the two moved to C with their children: A was left with
// its holder gone and nobody in it. Two cases, each on a fresh tiny village of three farms:
// 1. he holds B, held in trust at A, and lives on A, which his wife holds: the trust ends, and A and B are each handed on, once;
// 2. he holds nothing and lives on A, which his wife holds: A is handed on, once (heirsPlace finds it; as before the fix).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  H = VB['sim/heirs'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { noteHolder, noteLine } = VB['sim/records'];
const { on, emit } = VB['sim/events'];
const T = VB['sim/trust'],
  { trustOf } = VB['sim/ownership'];

// handOns: the households handed on (each 'heirLeaves' names one), counted
const handed = new Map();
on('heirLeaves', 'test', (st, d) => handed.set(d.household, (handed.get(d.household) || 0) + 1));

// Village of three farms (seed 5): household 0 is pawns 0 (husband, 28) and 1 (wife, 26) with three minor children 2 to 4; household 1
// is pawns 5 and 6 with children 7 to 9; household 2 is pawns 10 and 11 with children 12 to 14. A is household 0, B 1, C 2.
function scene() {
  const map = Array.from({ length: 8 }, () => '.'.repeat(20));
  const st = tinyState(tinyWorld(map), [{ at: [8, 4], farms: 3, sizes: [5, 5, 5] }], { seed: 5 });
  assert.deepStrictEqual(
    st.households.map((h) => h.holder),
    [0, 5, 10],
    'setup: the tiny village draws its households as the test reads them',
  );
  assert.strictEqual(Sim.spouseOf(st, 0), 1, 'setup: pawns 0 and 1 are married');
  handed.clear();
  return st;
}
// pawn id made the holder of household hid by hand, booked as transfer books it: the line, the records' indexes, a new head's plans
const hold = (st, hid, id) => {
  const hh = st.households[hid],
    f = st.farmsteads[hh.farmstead];
  hh.holder = id;
  f.line = id;
  noteHolder(st, hh);
  emit(st, 'newHead', { household: hid });
  noteLine(st, f);
};
// every household that stands has a living holder who lives in it, a farm held in trust aside, and the state is sound
function sound(st, what) {
  Sim.refreshRoles(st);
  for (const hid of st.liveHouseholds) {
    const hh = st.households[hid];
    if (trustOf(st, hid)) continue;
    assert(
      hh.members.some((id) => st.pawns[id].alive),
      `${what}: household ${hid} stands with nobody living in it`,
    );
    assert(hh.members.includes(hh.holder), `${what}: household ${hid}'s holder ${hh.holder} does not live in it`);
  }
  const bad = checkState(st);
  assert.deepStrictEqual(bad, [], `${what}: invariants: ${bad.slice(0, 4).join('; ')}`);
}
const where = (st, ids) => ids.map((id) => st.pawns[id].household);
// their minor children 2 to 4 come with them to C, but for one who stays on as the heir of a farm left (a minor heir, with a guardian)
const kidsWith = (st, what) => {
  for (const id of [2, 3, 4]) {
    const hid = st.pawns[id].household;
    assert(
      hid === 2 || st.households[hid].holder === id,
      `${what}: child ${id} is on C, or holds the farm it stays on`,
    );
  }
};

// 1. the husband holds B in trust at A, his wife's, and lives there: he takes C; the trust ends, and A and B are each handed on, once
{
  const st = scene();
  hold(st, 0, 1); // the wife holds A
  for (const id of [5, 6, 7, 8, 9]) H.moveTo(st, id, 2); // B's household goes to C ...
  hold(st, 1, 0); // ... and her husband holds B, held in trust by A, where he lives
  T.holdInTrust(st, st.households[1], 'is held by kin for the test', null, 0);
  assert(trustOf(st, 1) && st.households[1].members.length === 0, 'setup: B is held in trust at A, its house empty');
  sound(st, 'case 1, before');
  H.transfer(st, st.households[2], 0, 'claim');
  assert.strictEqual(st.households[2].holder, 0, 'case 1: he holds C');
  assert.deepStrictEqual(where(st, [0, 1]), [2, 2], 'case 1: he and his wife live on C');
  kidsWith(st, 'case 1');
  assert(!trustOf(st, 1), 'case 1: the trust of B has ended');
  assert.strictEqual(handed.get(1), 1, 'case 1: his own farm B is handed on, once');
  assert.strictEqual(handed.get(0), 1, "case 1: his wife's farm A is handed on, once");
  for (const hid of [0, 1]) {
    const hh = st.households[hid];
    assert(
      hh.dissolved || ![0, 1].includes(hh.holder),
      `case 1: household ${hid} is not still held by the couple gone to C`,
    );
  }
  sound(st, 'case 1, after');
}

// 2. the husband holds nothing and lives on A, his wife's: A is handed on, once (heirsPlace finds his wife's farm)
{
  const st = scene();
  hold(st, 0, 1);
  sound(st, 'case 2, before');
  H.transfer(st, st.households[2], 0, 'claim');
  assert.strictEqual(st.households[2].holder, 0, 'case 2: he holds C');
  assert.deepStrictEqual(where(st, [0, 1]), [2, 2], 'case 2: he and his wife live on C');
  kidsWith(st, 'case 2');
  assert.deepStrictEqual([...handed], [[0, 1]], "case 2: only his wife's farm A is handed on, once");
  sound(st, 'case 2, after');
}
console.log(
  "crossheirs ok: an heir's own farm, held in trust, and its wife's are each handed on once as the two move to the farm it takes",
);
