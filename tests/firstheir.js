// @suite fast
// The first heir alone (sim/heirranking firstHeir, read by sim/matching place and homeBy) is the first of the whole ranking
// (heirRanking), under every option of the customs the ranking reads, on a tiny village of six farms whose families are set out by hand
// across them (21 Dec 2026: they were grown by playing eight years, 14 s; these reach every line of the ranking that run's did): heirs
// first in another farm's line step back, or keep the farm with more fields.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Customs = VB['sim/customs'],
  { heirRanking, firstHeir } = VB['sim/heirranking'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const rows = Array.from({ length: 14 }, (_, i) =>
  i < 2 ? 'F'.repeat(22) : i === 13 ? '~'.repeat(22) : '.'.repeat(22),
);
// A and B are held by two brothers, their parents dead; their sister is the wife of F's holder, who has daughters only. A's eldest son
// holds C, A's daughter is the wife of D's holder, two more of A's grown children live at home; B's holder has no child; E's holder's
// son is dead and his widow and children live on at E.
function families(R, farms, K) {
  const P = (sex, age, o = {}) => K.person(R, { sex, age, ...o }),
    hh = [];
  const home = (k, members) => hh.push(K.makeHousehold(R, hh.length, farms[k], members, members[0]));
  const gf = P('m', 85, { diedYearsAgo: 10 }),
    gm = P('f', 82, { diedYearsAgo: 4 });
  K.marry(R, gf, gm, 62, 10);
  const a = P('m', 60, { father: gf, mother: gm }),
    aw = P('f', 57),
    b = P('m', 56, { father: gf, mother: gm }),
    bw = P('f', 55),
    sister = P('f', 52, { father: gf, mother: gm });
  K.marry(R, a, aw, 36);
  K.marry(R, b, bw, 30);
  const c = P('m', 34, { father: a, mother: aw }),
    cw = P('f', 31),
    dw = P('f', 31, { father: a, mother: aw }),
    d = P('m', 36),
    a3 = P('m', 27, { father: a, mother: aw }),
    a4 = P('f', 22, { father: a, mother: aw });
  K.marry(R, c, cw, 9);
  K.marry(R, d, dw, 10);
  const cs = [P('f', 8, { father: c, mother: cw }), P('m', 5, { father: c, mother: cw })],
    ds = [P('m', 9, { father: d, mother: dw }), P('f', 6, { father: d, mother: dw })];
  const e = P('m', 62),
    ew = P('f', 60);
  K.marry(R, e, ew, 40);
  const es = P('m', 38, { father: e, mother: ew, diedYearsAgo: 2 }),
    esw = P('f', 36);
  K.marry(R, es, esw, 14, 2);
  const esk = [P('m', 13, { father: es, mother: esw }), P('f', 11, { father: es, mother: esw })],
    ed = P('f', 30, { father: e, mother: ew });
  const f = P('m', 54),
    fs = [P('f', 24, { father: f, mother: sister }), P('f', 21, { father: f, mother: sister })];
  K.marry(R, f, sister, 26);
  home(0, [a, aw, a3, a4]);
  home(1, [b, bw]);
  home(2, [c, cw, ...cs]);
  home(3, [d, dw, ...ds]);
  home(4, [e, ew, esw, ...esk, ed]);
  home(5, [f, sister, ...fs]);
  return hh;
}
const st = tinyState(tinyWorld(rows), [{ at: [10, 7], farms: 6 }], { seed: 5, people: families });
Sim.advance(st, Sim.DAY);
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
