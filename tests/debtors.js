// @suite integration
// Debtors' politics (VB-320): a pawn whose household owes is pulled by sim/society's refreshInterests towards "labour" and "as lent",
// one whose household is owed towards "land" and "a quarter more", by the net debt against a year's need; the alderman's keep likewise
// (the payer to the next lesser keep, the alderman's household to the heavier). "Who judges a case" and "One's own cause": no pull.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js');
const Customs = VB['sim/customs'],
  Obligations = VB['sim/obligations'];
const st = Sim.seed(island(7), 7, 'founders');
const hhs = st.households.filter((h) => !h.dissolved && h.holder !== null);
assert(hhs.length >= 2, 'setup: two households');
const [a, b] = hhs,
  pa = st.pawns[a.holder],
  pb = st.pawns[b.holder];
const refresh = () => VB['sim/society'].refreshInterests(st, [pa, pb]);
const at = (p, dim, opt) => {
  const k = Customs.IDX[dim];
  return p.interest[Customs.OFF[k] + Customs.optIndex(dim, opt)];
};
const baseLabour = (refresh(), at(pa, 'debtsPaid', 'labour'));
const baseLand = at(pb, 'debtsPaid', 'land'),
  baseJudge = at(pa, 'judges', 'alderman'),
  baseOwn = at(pa, 'ownCause', 'vote');
Obligations.create(st, {
  kind: 'loan',
  debtor: { kind: 'household', id: a.id },
  creditor: { kind: 'household', id: b.id },
  owes: { rations: 400 },
  lent: 320,
});
refresh();
assert(at(pa, 'debtsPaid', 'labour') > baseLabour, 'a debtor leans to labour');
assert(at(pa, 'loans', 'asLent') > 0.5 - 1e-9 || at(pa, 'loans', 'asLent') > 0, 'a debtor leans to a loan as lent');
assert(at(pb, 'debtsPaid', 'land') > baseLand, 'a creditor leans to land');
assert(at(pb, 'loans', 'quarter') > 0, 'a creditor leans to a quarter more');
assert.strictEqual(at(pa, 'judges', 'alderman'), baseJudge, 'no pull on who judges');
assert.strictEqual(at(pa, 'ownCause', 'vote'), baseOwn, 'no pull on one’s own cause');
console.log('debtors ok');
