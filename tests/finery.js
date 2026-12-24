// @suite integration
// Finer goods and their standing (VB-2221, sim/finery; design.md, Finer local goods): good clothes and tools, clay crockery and a kettle
// give the couple a little standing under one cap; a well-off head orders good clothes of the best weaver, even where it weaves its own.
// Populous at seed 8 on the small island.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js');
const { setTools } = require('./lib/tools.js');
const F = VB['sim/finery'],
  Dress = VB['sim/dress'],
  Stores = VB['sim/stores'],
  Asks = VB['sim/asks'],
  T = VB['sim/targets'],
  Skills = VB['sim/skills'],
  R = VB['sim/records'];
const { FINERY } = F;
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('FINERY FAIL:', m);
  }
};
const near = (x, y) => Math.abs(x - y) < 1e-9;
const st = Sim.seed(island(8), 8, 'populous');
const live = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.holder !== null);
const hh = live.find((h) => R.spouseOf(st, h.holder) !== null && h.members.length > 2 && T.hands(st, h) > 0);
const holder = st.pawns[hh.holder],
  spouse = st.pawns[R.spouseOf(st, hh.holder)];
const wear = (p, grade, worth = 1) => (p.dress = { worth, at: st.t, grade });
const parts = (p) => VB['sim/society'].standingParts(st, p);
const part = (p, name) => (parts(p).find((x) => x[0] === name) || [name, 0])[1];
const FINE = ['Good clothes', 'Good tools', 'Clay on the table', 'A copper kettle'];
const fine = (p) => FINE.reduce((s, k) => s + part(p, k), 0);

// --- each its own term, by the grade, and all of them under the cap
for (const p of [holder, spouse]) wear(p, 1);
setTools(hh, 1, 1);
check(fine(holder) === 0, 'sound clothes and tools give no standing');
wear(holder, FINERY.grade);
check(near(part(holder, 'Good clothes'), FINERY.standing), 'good clothes give standing');
check(part(spouse, 'Good clothes') === 0, 'to the one who wears them');
wear(holder, FINERY.grade, 0.01);
check(part(holder, 'Good clothes') === 0, 'worn to rags they give none');
hh.tools.axe.grade = FINERY.grade;
check(
  near(part(holder, 'Good tools'), FINERY.standing * VB['sim/toolset'].TOOLSET.axe.part),
  'one good tool: its part of the standing (VB-2243)',
);
setTools(hh, 1, FINERY.grade);
check(
  near(part(holder, 'Good tools'), FINERY.standing) && near(part(spouse, 'Good tools'), FINERY.standing),
  'all five good: the standing of one finer good, not of five',
);
wear(holder, 4);
Stores.put(st, hh, 'crockery/clay', 1, 'plot');
VB['sim/crockery'].inUse(st, hh);
check(near(fine(holder), 3 * FINERY.standing), 'three finer goods');
Stores.put(st, hh, 'kettle', 1, 'plot');
VB['sim/copper'].brewing(st, hh, 0);
check(near(fine(holder), FINERY.cap), `a fourth adds nothing beyond the cap (${fine(holder)})`);

// --- who wants good clothes: a head with grain for years, better off than its neighbours, with room under the cap
const grain = (h, n) => (h.grain = { ...h.grain, barley: n });
for (const h of live) grain(h, 300);
grain(hh, 20000);
wear(holder, 1, 0.5);
wear(spouse, 1, 0.5);
check(Dress.wantFine(st, hh).length === 0, 'under a full cap none are wanted');
setTools(hh, 1, 1);
check(Dress.wantFine(st, hh).length === 2, 'the well-off head wants them for the couple');
grain(hh, 10);
check(Dress.wantFine(st, hh).length === 0, 'a poor one does not');
grain(hh, 20000);
wear(spouse, 1, 0.9);
check(Dress.wantFine(st, hh).length === 1, 'nor for one whose dress lasts the year');
wear(spouse, 1, 0.5);

// --- it orders them of a better weaver, though it could weave its own; its everyday cloth stays its own work
const weaver = live.find(
  (h) =>
    h !== hh &&
    Asks.dealsWith(st, hh).includes(st.farmsteads[h.farmstead].village) &&
    T.MADE.get('cloth').skilled(st, h) > 0,
);
for (const id of weaver.members)
  if (st.pawns[id].sex === 'f') for (let i = 0; i < 40; i++) Skills.practise(st, id, 'weaving', 100);
const wool = (h, n) => {
  if (Stores.heldOf(h, 'wool') > 0) Stores.take(st, h, 'wool', Stores.heldOf(h, 'wool'), 'plot');
  if (n) Stores.put(st, h, 'wool', n, 'plot');
};
for (const h of live) if (h !== hh) wool(h, 0);
wool(hh, 40);
Asks.review(st, hh);
check(
  !Asks.openOf(st, 'cloth').some((a) => a.household === hh.id && a.maker !== null),
  'no weaver without wool to spare takes the order',
);
wool(weaver, 40);
st.asks.open.cloth = []; // (it looks again next season)
check(Asks.canMake(st, hh, 'cloth'), 'it could weave its own');
Asks.review(st, hh);
const ask = Asks.openOf(st, 'cloth').find((a) => a.household === hh.id);
check(
  !!ask && ask.maker === weaver.id && ask.n === 2,
  `ordered of the best weaver (${ask && ask.maker}, ${weaver.id})`,
);
const poor = live.find((h) => h !== hh && h !== weaver);
Asks.review(st, poor);
check(!Asks.openOf(st, 'cloth').some((a) => a.household === poor.id), 'a poor household orders none');

// --- what comes: the good length is worn, and the dress put off handed down to the worst dressed
const third = hh.members.map((id) => st.pawns[id]).find((p) => p !== holder && p !== spouse && p.alive);
for (const id of hh.members) wear(st.pawns[id], 1, 0.9);
wear(holder, 1, 0.5);
wear(third, 0, 0.05);
if (hh.cloth) hh.cloth = [0, 0, 0, 0, 0];
Stores.put(st, hh, 'cloth', 1, { kind: 'plot', grade: 3 });
Dress.dressUp(st, hh);
check(holder.dress.grade === 3 && Dress.worth(st, holder) === 1, 'the holder wears the fine length');
check(near(Dress.worth(st, third), 0.5), 'and the old dress goes to the one in rags');
check(Stores.heldOf(hh, 'cloth') === 0, 'one length used');
// a length no better than sound is left for whoever needs it
Stores.put(st, hh, 'cloth', 1, { kind: 'plot', grade: 1 });
wear(spouse, 1, 0.5);
Dress.dressUp(st, hh);
check(Stores.heldOf(hh, 'cloth') === 1 && spouse.dress.grade === 1, 'a sound length is no finery');
checkState(st);
if (failed) process.exit(1);
console.log('finery: the four finer goods and their cap, who wants good clothes, the order and the hand-down');
