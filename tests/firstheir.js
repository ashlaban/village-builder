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
// The mother's side inherits after everyone on the father's (Kim, 25 Dec 2026): the holder of 0 has no child; its half-brother and
// half-sister by the mother, her brother and his son live landless at 1; its father's brother holds 2, with a son there first in line
// for 2.
{
  const { successorOf } = VB['sim/heirranking'],
    who = {};
  function sides(R, farms, K) {
    const P = (sex, age, o = {}) => K.person(R, { sex, age, ...o }),
      gf = P('m', 90, { diedYearsAgo: 20 }),
      mf = P('m', 88, { diedYearsAgo: 20 }),
      father = P('m', 65, { father: gf, diedYearsAgo: 5 }),
      mother = P('f', 62, { father: mf, diedYearsAgo: 5 }),
      first = P('m', 66, { diedYearsAgo: 36 }), // her husband before
      by = { father: first, mother };
    Object.assign(who, {
      mother,
      holder: P('m', 30, { father, mother }),
      halfSister: P('f', 40, by),
      halfBrother: P('m', 38, by),
      mothersBrother: P('m', 58, { father: mf }),
      fathersBrother: P('m', 60, { father: gf }),
      other: P('m', 45),
    });
    who.mothersNephew = P('m', 25, { father: who.mothersBrother });
    who.cousin = P('m', 28, { father: who.fathersBrother });
    const home = (k, members) => K.makeHousehold(R, k, farms[k], members, members[0]);
    return [
      home(0, [who.holder]),
      home(1, [who.other, who.halfSister, who.halfBrother, who.mothersBrother, who.mothersNephew]),
      home(2, [who.fathersBrother, who.cousin]),
    ];
  }
  const s = tinyState(tinyWorld(rows), [{ at: [10, 7], farms: 3, sizes: [4, 4, 4] }], { seed: 5, people: sides });
  const set = (dim, key) => (s.cenv.settlements[0].practice[Customs.IDX[dim]] = Customs.optIndex(dim, key));
  set('ownHeir', 'behind');
  set('heirSex', 'sonsFirst');
  set('birthOrder', 'eldest');
  const hh = s.households[0],
    line = (...names) => {
      const ids = names.map((k) => who[k]);
      assert.deepStrictEqual(heirRanking(s, hh), ids, names.join(', '));
      assert.strictEqual(firstHeir(s, hh), ids[0], `the first alone: ${names[0]}`);
    },
    maternal = ['halfBrother', 'halfSister', 'mothersBrother', 'mothersNephew'];
  line('cousin', ...maternal); // first in line for 2 too, yet of the father's side; the father's brother has as many fields
  assert.strictEqual(successorOf(s, who.holder), who.fathersBrother, 'the line goes on by the father');
  set('heirSex', 'sons');
  line('cousin', 'halfBrother', 'mothersBrother', 'mothersNephew');
  set('heirSex', 'sonsFirst');
  for (const k of ['cousin', 'fathersBrother']) VB['sim/lifecycle'].killPawn(s, who[k]);
  line(...maternal);
  assert.strictEqual(successorOf(s, who.holder), who.halfBrother, "nobody left there: on by the mother's");
  VB['sim/heirranking'].nameHeir(s, who.mother, who.halfSister);
  line('halfSister', 'halfBrother', 'mothersBrother', 'mothersNephew'); // whom the mother named comes first among hers
}
console.log(`firstheir ok: ${n} rankings, ${ranked} with an heir, ${st.living.length} living`);
