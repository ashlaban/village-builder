// @suite integration
// Wool to cloth (VB-362, sim/textile): a fleece spun into TEXTILE.hanks hanks, each an ordinary task at the house, up to the head's
// target on yarn (TEXTILE.yarnStock hanks by default; Kim, 18 and 19 Dec 2026); TEXTILE.perLength
// hanks woven into a length of a drawn grade at the household's loom; the loom a small making; the practice "Spinning and weaving are"
// sets who spins (women's work, or everyone's indoor work). Populous at seed 8 on the small island of tests/lib/probe.js.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  T = VB['sim/textile'];
const { KINDS, ASK } = VB['sim/kinds'],
  Customs = VB['sim/customs'],
  Stores = VB['sim/stores'];
const { score } = VB['sim/fit'];
const prioOf = (st, p, j, stand = 0) => T.rank(st, p, j, stand);
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('TEXTILE FAIL:', m);
  }
};
const { TEXTILE, SPINNERS } = T,
  SEED = 8;

// --- the kinds: spinning, weaving and the loom ordinary work in the house
const S = KINDS.spin,
  W = KINDS.weave,
  L = KINDS.loom;
check(
  S && S.rate === undefined && S.hours === TEXTILE.spinHours && S.craft === 'spinning',
  'spin: ordinary work at the house',
);
check(
  W && !W.attention && W.hours === TEXTILE.weaveHours && W.craft === 'weaving' && W.needs.includes('loom'),
  'weave: at the loom',
);
check(L && L.project && L.hours === TEXTILE.loomHours, 'the loom: a project step');
check(
  ['spin', 'weave'].every((k) => ASK.farmAfterPlans.some((e) => e[0] === k)),
  'both are asked at the farm',
);
check(
  Customs.PRACTICES.spinning.base === 'women' && Customs.PRACTICES.spinning.malleability === 0.4,
  "the practice: women's work by default",
);
check(
  VB['sim/norms'].norm('worth', 'yarn') === 3 && VB['sim/norms'].norm('worth', 'cloth') === 40,
  'worth: a hank 3, a length 40',
);

const st = Sim.seed(island(SEED), SEED, 'populous');
const all = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.members.length);
const hh = all[0],
  f = st.farmsteads[hh.farmstead];
const posted = (K) => {
  const o = [];
  K.available(st, hh, f, { season: 3 }, (key, site, extra) => o.push({ key, site, ...extra }));
  return o;
};

// --- spinning: a quarter fleece to a hank, through the stores, while there is wool and fewer hanks than the target
hh.goods.wool = 0;
check(posted(S).length === 0 && T.spun(st, hh) === 0, 'no fleece: nothing spun');
hh.goods.wool = 2;
const p = posted(S);
check(
  p.length === 1 && p[0].site === f.house && p[0].key === `spin:h${hh.id}`,
  'a fleece: spinning posted at the house',
);
check(
  T.spun(st, hh) === 1 && hh.goods.wool === 2 - 1 / TEXTILE.hanks && T.yarnOf(hh) === 1,
  'a quarter of a fleece makes a hank',
);
check(
  hh.ledger.some((e) => e.kind === 'spin' && e.good === 'wool' && e.n === -1 / TEXTILE.hanks) &&
    hh.ledger.some((e) => e.kind === 'spin' && e.good === 'yarn' && e.n === 1),
  'both through the ledger',
);
hh.goods.yarn = TEXTILE.yarnStock;
check(posted(S).length === 0, 'at the target of hanks: no more spun');
check(
  Sim.head(st, hh.holder, 'target', { store: 'yarn', n: TEXTILE.yarnStock + 1 }) === true,
  'the head asks for one hank more',
);
check(posted(S).length === 1, 'below the target the head set: spinning posted again');
check(
  Sim.head(st, hh.holder, 'target', { store: 'yarn', n: null }) === true,
  "the target the household's rule's again",
);

// --- weaving: needs the loom and the hanks of a length; a length of a drawn grade
delete hh.loom;
check(posted(W).length === 0, 'no loom: nothing woven');
hh.loom = { built: st.t - TEXTILE.loomYears * VB['sim/rules'].YEAR - 1 };
check(posted(W).length === 0 && !T.hasLoom(st, hh), 'a loom past its years (VB-2137): worn out, nothing woven');
hh.loom = { built: st.t };
check(posted(W).length === 1 && T.hasLoom(st, hh), 'a loom and the hanks: weaving posted');
const maker = hh.members[0];
check(
  T.woven(st, hh, maker) === 1 && hh.goods.yarn === TEXTILE.yarnStock - TEXTILE.perLength && T.clothOf(hh) === 1,
  'the hanks of a length make one',
);
check(
  Array.isArray(hh.cloth) && hh.cloth.length === 5 && hh.cloth.reduce((a, b) => a + b) === 1,
  `cloth by grade: ${JSON.stringify(hh.cloth)}`,
);
Stores.put(st, hh, 'cloth', 2, { kind: 'weave', grade: 4 });
check(Stores.take(st, hh, 'cloth', 2, 'weave') === 2 && hh.cloth[4] === 1, 'a take spends the least worth first');
hh.goods.yarn = 1;
check(posted(W).length === 0 && T.woven(st, hh, maker) === 0, 'one hank: nothing woven');

// --- who spins: by the practice, the role and the sex
const job = { kind: 'spin' };
const role = (r, sex) => ({ role: r, sex, household: hh.id });
check(
  prioOf(st, role('wife', 'f'), job) === SPINNERS.women.wife &&
    prioOf(st, role('daughter', 'f'), job) === SPINNERS.women.daughter,
  'the mistress and the daughter spin',
);
check(
  prioOf(st, role('son', 'm'), job) === 0 && prioOf(st, role('child', 'f'), job) === 0,
  "women's work: no son, no child",
);
check(
  prioOf(st, role('farmer', 'm'), job, 1) === SPINNERS.women.wife,
  'a holder standing in for an absent mistress spins as she would',
);
const s = st.cenv.settlements[f.village],
  c = st.cenv.cultures[s.culture];
c.practices = { ...(c.practices || {}), spinning: 'everyone' };
check(
  T.practice(st, hh) === 'everyone' &&
    prioOf(st, role('son', 'm'), job) === SPINNERS.men &&
    prioOf(st, role('wife', 'f'), job) === SPINNERS.women.wife,
  "everyone's indoor work: men too",
);
c.practices.spinning = 'women';
{
  // sim/fit reads the kind's rank: a woman of the household bids for the spinning, a man does not
  const w = hh.members.map((id) => st.pawns[id]).find((q) => q.sex === 'f' && q.role !== 'child'),
    m = hh.members.map((id) => st.pawns[id]).find((q) => q.sex === 'm' && q.role !== 'child' && q.role !== 'farmer');
  const sj = { kind: 'spin', site: f.house, claims: [] },
    cal = VB['sim/rules'].cal(st.t);
  if (w) check(score(st, w, sj, cal) > 0, `the ${w.role} bids for the spinning`);
  if (m) check(score(st, m, sj, cal) === null, `the ${m.role} does not`);
}

// --- the loom, a making: why not, and its step
const M = VB['sim/makings'].makingOf('loom');
check(M && M.small && M.why(st, hh, f) === `the household has a loom`, 'a household with a loom builds none');
delete hh.loom;
const plan = M.begin(st, hh, f);
check(
  plan.steps.length === 1 && plan.steps[0].kind === 'loom' && plan.steps[0].timber === TEXTILE.loomTimber,
  'the loom: one step, its timber',
);

// --- the weaving goes to one whose work it is: a man and a child of more skill, who may not weave, do not keep it from the wife
{
  const s = Sim.seed(island(SEED), SEED, 'populous'),
    has = (h, r) => h.members.some((id) => s.pawns[id].alive && s.pawns[id].role === r),
    h = s.liveHouseholds.map((id) => s.households[id]).find((x) => ['wife', 'farmer', 'child'].every((r) => has(x, r)));
  for (const id of h.members)
    s.pawns[id].skills = {
      weaving: { level: s.pawns[id].sex === 'm' || s.pawns[id].role === 'child' ? 0.9 : 0.1, at: s.t },
    };
  h.loom = { built: s.t }; // lint-allow: owner a loom and the yarn of a length
  h.goods.yarn = TEXTILE.perLength;
  let lists = null;
  for (let i = 0; i < 48 && !(lists && lists.length); i++) {
    Sim.advance(s, 1);
    const day = s.plans.households.get(h.id).day;
    lists = day && Object.keys(day.lists).filter((id) => day.lists[id].includes(`weave:h${h.id}`));
  }
  check(lists && lists.length > 0, 'the weaving is given to a hand of the household');
  check(
    lists.every((id) => T.rank(s, s.pawns[id], null, 0) > 0),
    'and only to one who may weave',
  );
}

// --- run: a year from the start, under the invariants: fleeces shorn and spun
hh.goods.yarn = 0;
hh.cloth = [0, 0, 0, 0, 0];
{
  const bad = checkState(st);
  check(bad.length === 0, 'invariants: ' + bad.slice(0, 3).join('; '));
}
Sim.advance(st, Sim.YEAR);
const hs = st.liveHouseholds.map((id) => st.households[id]);
const spunN = hs.reduce((n, h) => n + (h.ledger || []).filter((e) => e.kind === 'spin' && e.good === 'yarn').length, 0);
check(spunN > 0, `a year: ${spunN} hanks spun`);
{
  const bad = checkState(st);
  check(bad.length === 0, 'a year: ' + bad.slice(0, 3).join('; '));
}
if (failed) {
  console.error(`textile: ${failed} failed`);
  process.exit(1);
}
const looms = hs.filter((h) => h.loom).length,
  cloth = hs.reduce((n, h) => n + T.clothOf(h), 0);
console.log(`textile ok: a year, ${spunN} hanks spun, ${looms} looms, ${cloth} lengths woven`);
