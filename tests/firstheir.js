// @suite fast
// The first heir alone (sim/heirranking firstHeir, read by sim/matching place and homeBy) is the first of the whole ranking
// (heirRanking), under every option of the customs the ranking reads, on a tiny village whose families have grown for eight years and
// married between farms (so that heirs first in another farm's line step back, or keep the farm with more fields).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Customs = VB['sim/customs'],
  { heirRanking, firstHeir } = VB['sim/heirranking'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const rows = Array.from({ length: 14 }, (_, i) =>
  i < 2 ? 'F'.repeat(22) : i === 13 ? '~'.repeat(22) : '.'.repeat(22),
);
const st = tinyState(tinyWorld(rows), [{ at: [10, 7], farms: 6, sizes: [9, 6, 9, 4, 9, 6] }], { seed: 5 });
Sim.advance(st, Sim.YEAR * 8);
const custom = (dim, key) => {
  for (const s of st.cenv.settlements) s.practice[Customs.IDX[dim]] = Customs.optIndex(dim, key);
};
const opts = (dim) => Customs.DIMS[Customs.IDX[dim]].opts.map((o) => o[0]);
let n = 0,
  ranked = 0;
for (const own of opts('ownHeir'))
  for (const sex of opts('heirSex'))
    for (const order of opts('birthOrder')) {
      custom('ownHeir', own);
      custom('heirSex', sex);
      custom('birthOrder', order);
      for (const h of st.households) {
        if (h.dissolved || h.farmstead === null || h.holder === null) continue;
        const whole = heirRanking(st, h);
        n++;
        if (whole.length) ranked++;
        assert.strictEqual(firstHeir(st, h), whole[0], `household ${h.id} under ${own}, ${sex}, ${order}`);
      }
    }
assert.ok(ranked > n / 4, `rankings with an heir: ${ranked} of ${n}`);
console.log(`firstheir ok: ${n} rankings, ${ranked} with an heir, ${st.living.length} living`);
