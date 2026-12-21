// @suite fast
// The head's order of its household's needs (pawn controller step 4; sim/needs): every need once; the unmet first, survival before
// comfort and status, the shortest first; then the met, then those no outlook reads; a reserve-minded head (generosity) reads lower on
// its doubt; read only.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const Needs = VB['sim/needs'],
  { NEEDS, TIERS } = VB['sim/targets'];
const { tinyWorld } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
const rank = (r) => (r.met === false ? 0 : r.met === true ? 1 : 2);
let unmet = 0;
for (let d = 0; d < 60; d++) {
  Sim.advance(st, Sim.DAY);
  const before = sha(canon(kept(st))); // the day's state, before every household's order is read: any write by any of them shows below
  for (const hh of st.households) {
    if (hh.dissolved) continue;
    const o = Sim.needOrder(st, hh.id);
    if (!o) continue;
    assert.deepStrictEqual(o.map((r) => r.need).sort(), Object.keys(NEEDS).sort(), 'every need once');
    for (let i = 1; i < o.length; i++) {
      const a = o[i - 1],
        b = o[i];
      assert.ok(rank(a) <= rank(b), 'unmet, then met, then unread');
      if (rank(a) === 0 && rank(b) === 0) {
        const ta = TIERS.indexOf(a.tier),
          tb = TIERS.indexOf(b.tier);
        assert.ok(ta < tb || (ta === tb && a.held <= b.held), 'by tier, the shortest first');
      }
    }
    for (const r of o) {
      if (r.held === null) continue;
      assert.ok(r.lo - 1e-9 <= r.held && r.held <= r.mid + 1e-9, 'read between the worst and the likeliest');
      if (r.met === false) unmet++;
    }
  }
  assert.strictEqual(sha(canon(kept(st))), before, 'read only');
}
// caution follows generosity, within [0, 1]
const head = st.households[0].holder;
const c0 = Needs.cautionOf(st, head),
  none = Needs.cautionOf(st, null);
assert.strictEqual(none, Needs.CAUTION.base, 'no head: the middle');
assert.ok(c0 >= 0 && c0 <= 1, 'within [0, 1]');
console.log(
  `needorder ok: every need once, unmet first by tier and shortness (${unmet} unmet rows seen), read only, caution in [0, 1]`,
);
// the day's weight (sim/day byNeeds): off by default, the day as it was; on, a task serving a need the head reckons short weighs more,
// one serving none weighs 1
{
  const N = Needs.NEED_WEIGHT;
  assert.strictEqual(N.short, 0, "off until Kim's call");
  const hh = st.households.find((h) => !h.dissolved && (Sim.needOrder(st, h.id) || []).some((r) => r.met === false));
  if (hh) {
    assert.strictEqual(Needs.weightOf(st, hh), null, 'off: no weight');
    N.short = 1;
    try {
      const w = Needs.weightOf(st, hh),
        short = Sim.needOrder(st, hh.id).filter((r) => r.met === false)[0];
      const kind = Object.keys(VB['sim/kinds'].KINDS).find((k) => VB['sim/ends'].endsOf(k).main === short.need);
      assert.ok(w({ kind }) > 1, `a task for the short need ${short.need} weighs more`);
      assert.strictEqual(w({ kind: 'roof' }), 1, 'a task serving no need weighs 1');
    } finally {
      N.short = 0;
    }
  }
}
console.log('needorder ok: the day weighs a short need when switched on, off by default');
