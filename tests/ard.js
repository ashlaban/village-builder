// @suite integration
// The ard (sim/ard; Kim, 2 Jan 2027: spade and ard): oxen plough only with one; the hand that drives them works with the ploughshare and wears
// it, every other hand with the spade; a head with a team and no ard builds one in winter, and it goes with the team.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Ard = VB['sim/ard'],
  T = VB['sim/toolset'],
  H = VB['sim/herds'],
  W = VB['sim/work'],
  P = VB['sim/projects'],
  { YEAR, SEASON_DAYS, HERD } = VB['sim/rules'],
  { CROPS, tillShare } = VB['sim/crops'];
const st = Sim.seed(require('./lib/probe.js').island(2), 2, 'populous');
const homes = st.households.filter((h) => !h.dissolved && h.farmstead !== null),
  hh = homes.find((h) => H.hasTeam(st, h) && h.members.length >= 2),
  bare = homes.find((h) => !H.hasTeam(st, h));
// the start: an ard where there is a team, and none elsewhere
for (const h of homes) assert.strictEqual(Ard.hasArd(st, h), H.hasTeam(st, h), 'an ard at the start goes with a team');

// the speeds Kim chose: a field's tilling 120 hours by spade, 24 with the oxen and the ard
assert.strictEqual(CROPS.barley.hours.plow, 120);
assert.strictEqual(CROPS.barley.hours.plow / HERD.team.rate, 24);

// which tool a hand works with, and wears
const fd = st.farmsteads[hh.farmstead].fields[0],
  on = (h, kind) => ({ kind, owner: { type: 'household', id: h.id }, field: { ...fd, crop: 'barley' } }),
  at = (t) => T.condition(hh, t),
  whole = () => T.KIT.forEach((t) => T.setCondition(hh, t, 1));
const field = CROPS.barley.hours.plow + CROPS.barley.hours.sow;
whole();
T.wear(st, on(hh, 'plow'), field);
const dug = 1 - at('spade');
assert.ok(dug > 0 && at('ploughshare') === 1, 'tilled by hand: the spade wears, not the ploughshare');
whole();
T.wear(st, on(hh, 'plow'), field, true);
assert.ok(
  at('spade') === 1 && Math.abs(1 - at('ploughshare') - dug) < 1e-9,
  'with the oxen: the ploughshare alone, a field alike',
);
T.setCondition(hh, 'ploughshare', 0.4);
T.setCondition(hh, 'spade', 1);
assert.ok(
  T.rate(st, on(hh, 'plow')) === 1 && T.rate(st, on(hh, 'plow'), true) < 1,
  'a worn ploughshare slows the ard only',
);
T.setCondition(hh, 'spade', 0.4);
assert.ok(
  T.rate(st, on(hh, 'break'), true) < 1 && T.rate(st, on(hh, 'plow')) < 1,
  'a worn spade slows digging and breaking',
);
whole();
assert.ok(!W.teamKind(on(hh, 'break')) && W.teamKind(on(hh, 'plow')), 'the oxen break no new ground');
assert.ok(Math.abs(W.teamRate(on(hh, 'plow')) - 1 / (tillShare() / 5 + 1 - tillShare())) < 1e-9);

// without an ard the oxen do not plough; the head has one built in the winter, before the spring
const kept = hh.ard;
hh.ard = undefined; // a test's write
assert.ok(H.hasTeam(st, hh) && !Ard.ploughs(st, hh), 'oxen without an ard do not plough');
const M = VB['sim/makings'].makingOf('ard'),
  f = st.farmsteads[hh.farmstead];
assert.strictEqual(M.look.from, 3 * SEASON_DAYS);
assert.deepStrictEqual(M.look.want(st, hh, f), {}, 'the head of a team wants an ard');
assert.strictEqual(M.look.want(st, bare, st.farmsteads[bare.farmstead]), null, 'without oxen it wants none');
assert.strictEqual(
  Sim.command(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'ard' }, source: 'player' }),
  true,
);
assert.ok(P.underWay(st, hh.id, 'ard') && Ard.ardView(st, hh.id).underWay);
// built by the household, or a builder it hires, in some days
for (let h = 0; h < 24 * 30 && !hh.ard; h++) Sim.advance(st, 1);
assert.ok(hh.ard && Ard.ploughs(st, hh) && !P.underWay(st, hh.id, 'ard'), 'the ard is built');
assert.match(M.why(st, hh, f), /has an ard/);
// in its last year a new one may be built, and at its end it is gone
hh.ard.built = st.t - 11.5 * YEAR;
assert.ok(Ard.hasArd(st, hh) && M.why(st, hh, f) === null);
hh.ard.built = st.t - 12 * YEAR;
assert.ok(!Ard.hasArd(st, hh));

// the ard goes with the team: to a household with none, and never in place of a newer one
hh.ard = kept;
Ard.passArd(st, hh.id, bare.id);
assert.ok(bare.ard === kept && hh.ard === undefined);
hh.ard = { built: kept.built - YEAR };
Ard.passArd(st, hh.id, bare.id);
assert.ok(bare.ard === kept && hh.ard === undefined);
console.log('ard ok');
