// @suite fast
// Borders at the gathering (VB-297): a tile claimed by villages of one gathering waits, as data, for it; the holders of the other villages
// decide it under the district's Disputed claims custom, a tie leaving it with the older claim; villages of no gathering settle as before.
const assert = require('assert');
const VB = require('../src/load.js');
const T = VB['sim/territory'],
  CL = VB['sim/claims'],
  Gt = VB['sim/gathering'],
  D = VB['sim/questions'];
const { YEAR, cal } = VB['sim/rules'];
const { moveClock } = require('./lib/clock.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const map = Array.from({ length: 8 }, () => '.'.repeat(40));
// three villages of one farm each; villages 0 and 1 claim a free tile, village 2 is the judge
function scene(dispute, gathered = true) {
  const st = tinyState(
    tinyWorld(map),
    [
      { at: [3, 4], farms: 1, sizes: [5] },
      { at: [20, 4], farms: 1, sizes: [5] },
      { at: [36, 4], farms: 1, sizes: [5] },
    ],
    { seed: 9, customs: { dispute } },
  );
  const year = cal(st.t).year;
  if (gathered)
    st.villages.forEach((v) => {
      v.gathering = {
        chosen: year,
        by: 'meeting',
        hosting: v.id === 0,
        prefs: [0],
        year,
        host: 0,
        ale: 0,
        cases: 0,
        matches: 0,
      };
    });
  let t = -1;
  for (let i = 0; i < st.w.N && t < 0; i++) if (st.owner[i] === 0 && !st.used.has(i)) t = i;
  CL.addClaim(st, t, { type: 'village', id: 0 }, 'outland');
  moveClock(st, 1);
  CL.addClaim(st, t, { type: 'village', id: 1 }, 'outland');
  moveClock(st, YEAR);
  return { st, t };
}
const holders = (st) => st.villages.map((v) => st.households[st.farmsteads[v.farmsteads[0]].household].holder);
const sound = (st) => checkState(st).filter((x) => !/^gathering:/.test(x)); // the tiny villages have no greens
const log = (st) => VB.sim.villageLog(st, Infinity);
{
  // two villages of one gathering: the meeting leaves the case waiting
  const { st, t } = scene('first');
  T.settleOutland(st);
  assert.strictEqual(st.owner[t], 0, 'the tile is not settled at the meeting');
  assert.deepStrictEqual(
    st.borderCases.map((c) => [c.t, c.villages]),
    [[t, [0, 1]]],
  );
  assert.strictEqual(st.cairns.get(t), undefined);
  assert.deepStrictEqual(sound(st), []);
  T.settleOutland(st);
  assert.strictEqual(st.borderCases.length, 1, 'a case is kept once');
  // the gathering: the third village's holder judges under the district's rule, the first claim
  VB.resetCounts();
  assert.strictEqual(Gt.hearBorders(st, 0, holders(st)), 1);
  assert.strictEqual(VB.count.borderBallots, 1);
  assert.strictEqual(st.owner[t], -1, 'the older claim (village 0) wins under the first claim');
  assert.deepStrictEqual([st.cairns.get(t).a, st.cairns.get(t).b], [0, 1], 'a cairn');
  assert.strictEqual(st.borderCases.length, 0);
  assert.ok(
    log(st).some((e) => /gathering at/.test(e.text) && /set cairns/.test(e.text)),
    'the log names the gathering',
  );
  assert.deepStrictEqual(sound(st), []);
}
{
  // no judge present: the older claim
  const { st, t } = scene('strongest');
  T.settleOutland(st);
  assert.strictEqual(Gt.hearBorders(st, 0, holders(st).slice(0, 2)), 1);
  assert.strictEqual(st.owner[t], -1, 'no judges: the older claim');
}
{
  // the played pawn's voice, under the meeting rule: it names the claim of the second village
  const { st, t } = scene('meeting');
  const judge = holders(st)[2];
  VB['sim/player'].inhabit(st, judge);
  assert.strictEqual(D.answer(st, judge, 'border:' + t, 1), true);
  T.settleOutland(st);
  Gt.hearBorders(st, 0, holders(st));
  assert.strictEqual(st.owner[t], -2, 'the played judge decides for village 1');
  assert.strictEqual(D.answered(st, judge, 'border:' + t), null, 'the answer is used');
  assert.deepStrictEqual(sound(st), []);
}
{
  // villages of no gathering settle at the meeting as before
  const { st, t } = scene('first', false);
  T.settleOutland(st);
  assert.ok(!st.borderCases || !st.borderCases.length, 'no case waits');
  assert.strictEqual(st.owner[t], -1, 'settled at the meeting');
  assert.ok(st.cairns.get(t));
}
{
  // three villages claim a tile: the cairn bars both losers from it
  const { st, t } = scene('first', false);
  CL.addClaim(st, t, { type: 'village', id: 2 }, 'outland');
  moveClock(st, YEAR);
  T.settleOutland(st);
  const c = st.cairns.get(t);
  assert.strictEqual(c.a, 0, 'the oldest claim wins');
  assert.deepStrictEqual([c.b, ...(c.also || [])].sort(), [1, 2], 'both losers on the cairn');
}
{
  // a claim on a neighbour's outland, whose last farm empties before the gathering: nobody defends it, and the claim stands, as at a meeting
  const { st } = scene('first'),
    t = st.owner.findIndex((o, i) => o === -2 && !st.used.has(i));
  assert(t >= 0, "setup: a tile of village 1's outland");
  CL.addClaim(st, t, { type: 'village', id: 0 }, 'outland');
  moveClock(st, YEAR);
  T.settleOutland(st);
  assert.ok(
    st.borderCases.some((c) => c.t === t && c.holder === 1),
    'the case waits',
  );
  const judge = holders(st)[2];
  VB['sim/heirs'].extinct(st, st.households[st.farmsteads[st.villages[1].farmsteads[0]].household]);
  assert.strictEqual(st.owner[t], -2, "setup: still the emptied village's outland");
  Gt.hearBorders(st, 0, [judge]);
  assert.strictEqual(st.owner[t], -1, 'the claim is granted');
  assert.ok(!st.borderCases.some((c) => c.t === t), 'and the case closed');
}
console.log(
  "borders-gathering ok: a case waits for the gathering; the other villages' holders decide it; no gathering, no wait",
);
