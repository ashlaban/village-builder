// @suite integration
// The guardian of a minor heir: the widow in the heirs scenario's A4 farm, kept while the heir is a minor and cleared the day he is 18
// (VB-854: on the small heirs island, the ward's birth moved to bring his eighteenth birthday a few days on, where it took 14 years).
// Then the farm is the heir's, or stays the widow's, by the custom.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { YEAR, DAY } = VB['sim/rules'];
const { scenario } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js'),
  { IDX, optIndex } = VB['sim/customs'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('GUARDIAN FAIL:', m);
  }
};
for (const custom of ['keep', 'life']) {
  const st = scenario('heirs');
  st.naturalDeaths = false;
  for (const s of st.cenv.settlements) s.practice[IDX.widow] = optIndex('widow', custom);
  const hh = st.households[2],
    name = (id) => st.pawns[id].given;
  const hakan = hh.holder,
    signe = hh.members.find((m) => st.pawns[m].given === 'Signe');
  check(name(hakan) === 'Håkan', `holder is ${name(hakan)}`);
  Sim.killPawn(st, hakan, 'killed');
  check(
    hh.guardian === signe,
    `guardian is ${hh.guardian === null || hh.guardian === undefined ? hh.guardian : name(hh.guardian)}, wanted Signe`,
  );
  const olof = st.pawns[hh.ward];
  check(olof.given === 'Olof' && olof.age < 18, `ward is ${name(hh.ward)} (${olof.age}), wanted Olof, a minor`);
  Sim.advance(st, 10 * DAY);
  check(hh.guardian === signe, 'guardian should stay while the ward is a minor');
  olof.born = st.t - 18 * YEAR + 3 * DAY; // eighteen in three days
  Sim.advance(st, 2 * DAY);
  check(hh.guardian === signe && olof.age < 18, 'guardian should stay until the ward is 18');
  Sim.advance(st, 2 * DAY);
  check(olof.age >= 18 && hh.guardian === null, `guardian ${hh.guardian} not cleared when the ward is ${olof.age}`);
  // the farm at 18, by the widow's custom (Kim, 28 Dec 2026): until the heir is 18, the usual one, or for life
  const atHome = hh.members.includes(signe) && !st.pawns[signe].retired;
  if (custom === 'keep') {
    check(hh.holder === olof.id, `the farm is ${name(hh.holder)}'s, wanted Olof's on his birthday`);
    check(atHome, 'the parent stays in the house and works on');
    check(
      Sim.recordOf(st, { pawn: olof.id, life: true }).some((e) => e.kind === 'inherited'),
      'and it is told',
    );
  } else check(hh.holder === signe, `for life: the farm is ${name(hh.holder)}'s, wanted Signe's`);
  check(checkState(st).length === 0, `invariants: ${checkState(st)}`);
}
// Under `keep` the farm goes to the heir also when the guardian is another than the holder, and when the ward dies first; the parent does not
// move out, and its morning gift is no part of what the siblings share.
const make = (before = () => {}) => {
  const st = scenario('heirs'),
    hh = st.households[2],
    by = Object.fromEntries(hh.members.map((m) => [st.pawns[m].given, st.pawns[m]]));
  st.naturalDeaths = false;
  for (const s of st.cenv.settlements) s.practice[IDX.widow] = optIndex('widow', 'keep');
  before(st, by);
  Sim.killPawn(st, hh.holder, 'killed');
  return { st, hh, by };
};
const grow = (st, p) => {
  p.born = st.t - 18 * YEAR + DAY;
  Sim.advance(st, 3 * DAY);
};
{
  const { st, hh, by } = make();
  Sim.killPawn(st, by.Olof.id, 'killed');
  Sim.advance(st, 2 * DAY);
  check(hh.ward === by.Margit.id && hh.guardian === by.Signe.id, 'the ward dead, the next child in line is the ward');
  grow(st, by.Margit);
  check(hh.holder === by.Margit.id, 'and takes the farm at 18');
}
{
  const { st, hh, by } = make((s, b) => {
    b.Olof.mother = b.Margit.mother = null;
    b.Margit.born = s.t - 20 * YEAR;
    Sim.advance(s, DAY);
  });
  check(
    hh.holder === by.Signe.id && hh.guardian === by.Margit.id,
    'a step-parent holds, a grown sister is the guardian',
  );
  grow(st, by.Olof);
  check(hh.holder === by.Olof.id, 'the farm passes from a step-parent too');
}
{
  const { st, hh, by } = make();
  grow(st, by.Olof);
  Sim.advance(st, 65 * DAY); // the village has cleared a plot she worked on by then
  check(
    hh.members.includes(by.Signe.id) && hh.members.includes(by.Margit.id),
    'the parent stays, her young child with her',
  );
}
const lots = [0, 40].map((gift) => {
  const { st, hh, by } = make((s, b) => (b.Signe.morningGift = gift || undefined));
  const worth = VB['sim/terms'].estateWorth,
    kept = VB['sim/terms'].dowerOf(st, by.Signe.id, hh);
  check(kept === gift, `the morning gift owed: ${kept}, wanted ${gift}`);
  check(worth(st, hh, kept) <= worth(st, hh, 0) - gift + 1e-6, 'left out of the estate');
  grow(st, by.Olof);
  Sim.countDemand(st);
  check(!st.demand.includes(by.Signe.id), 'the parent of the head does not want out');
  return Sim.recordOf(st, { kinds: ['share'] })
    .filter((e) => e.pawn === by.Margit.id)
    .reduce((n, e) => n + (e.n || 0) + Number((/, (\d+) still owed/.exec(e.text) || [0, 0])[1]), 0);
});
check(lots[0] > 0 && lots[1] < lots[0], `the sister's share without and with the gift: ${lots}`);
if (failed) process.exitCode = 1;
else console.log('guardian ok');
