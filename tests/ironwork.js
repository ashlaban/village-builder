// @suite integration
// Iron tools (VB-701, sim/ironwork): a household's tools have a condition from 0 to 1 that ploughing, reaping and felling wear by
// WEAR.hour an hour, each tool by its own work (VB-2243), and that slows that work to 1 - WEAR.share + WEAR.share × condition of a
// hand's rate (never barred); bog ore and firewood smelted at the household's bloomery into a bloom (VB-364: the bloomery founded by the
// head's rule, where it may stand); a mending takes a tool's part of TOOLS.mendIron and restores TOOLS.mend. Iron's target is its
// mending need; it is a keeping good of the fair. Populous at seed 1 on the small island (8 until frost hollows and south slopes
// went into the normal, 21 Dec 2026: there the household's own hands raised nothing in the half year) of tests/lib/probe.js.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  I = VB['sim/ironwork'],
  T = VB['sim/toolset'];
const { setTools, setHours, toolsAt } = require('./lib/tools.js');
const { KINDS, ASK } = VB['sim/kinds'],
  Targets = VB['sim/targets'],
  Goods = VB['sim/goods'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('IRONWORK FAIL:', m);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-9;
const { TOOLS, IRON } = I,
  { WEAR, TOOLSET, KIT } = T,
  SEED = 1;

// --- the kinds and the good
const S = KINDS.smelt,
  M = KINDS.mendtools;
check(
  S && S.hours === IRON.hours && S.hands === IRON.hands && S.craft === 'smelting',
  'smelt: its hours, hands and craft',
);
check(
  M && M.hands === 1 && M.craft === 'smithing' && M.methods[0].steps.some((s) => s.inside),
  'mendtools: one hand, in the house, smithing',
);
check(M.type === 'crafts', 'mending is craft work');
check(
  ['smelt', 'mendtools', 'poles'].every((k) => ASK.farmAfterPlans.some((e) => e[0] === k)),
  'all three are asked at the farm',
);
{
  const P = VB['sim/roles'].ROLES,
    want = { farmer: 6, farmhand: 7, son: 7, retired: 5, wife: 2, maid: 1, daughter: 1, child: 0 };
  for (const [r, n] of Object.entries(want))
    check((P[r].work.crafts || 0) === n, `${r} ranks crafts ${P[r].work.crafts}`);
  check(P.farmhand.prio.mendtools === 7 && P.child.prio.mendtools === 0, 'the ranks reach the mending');
}
const Pk = KINDS.poles;
check(
  Pk &&
    Pk.type === 'wood' &&
    Pk.hours === I.POLES.hours &&
    Pk.hands === 1 &&
    Pk.methods[0].steps.some((s) => s.prim === 'haul'),
  'poles: wood work, carried home',
);
const G = Goods.goodOf('metal/iron');
check(
  G && G.class === 'wares' && G.unit === 'bloom' && G.quantum === 1 && G.perish === null && G.keeping,
  'iron: a keeping good, a bloom',
);
check(VB['sim/fair'].FAIR.goods.includes('metal/iron'), 'iron is a good of the fair');

const st = Sim.seed(island(SEED), SEED, 'populous');
const hh = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.farmstead !== null);
const f = st.farmsteads[hh.farmstead];
const job = (kind, owner = { type: 'household', id: hh.id }) => ({ kind, owner });

// --- the condition and the rate: sound at the start, a tooled kind slowed by wear, never barred, other kinds untouched
check(
  hh.tools === undefined && KIT.every((t) => T.condition(hh, t) === 1) && T.rate(st, job('plow')) === 1,
  'a new household has sound tools',
);
T.wear(st, job('plow'), 100);
const share = () => T.condition(hh, 'ploughshare');
check(near(share(), 1 - 100 * WEAR.hour), `100 hours of ploughing wear the ploughshare ${1 - share()}`);
check(
  KIT.every((t) => t === 'ploughshare' || T.condition(hh, t) === 1) && T.rate(st, job('reap')) === 1,
  'and no other tool: reaping goes at the full rate',
);
T.wear(st, job('cook'), 100);
check(near(share(), 1 - 100 * WEAR.hour), 'cooking does not wear the tools');
check(
  near(
    KIT.reduce((n, t) => n + TOOLSET[t].part, 0),
    1,
  ),
  'the five take the whole of the iron and the work between them',
);
// each job kind reads and wears its own tool only (VB-2243)
for (const t of KIT)
  for (const k of TOOLSET[t].kinds) {
    setTools(hh, 1);
    T.wear(st, job(k), 1e6);
    check(
      KIT.every((x) => T.condition(hh, x) === (x === t ? 0 : 1)),
      `${k} wears the ${t} alone, to nothing and not below: ${JSON.stringify(hh.tools)}`,
    );
    check(
      near(T.rate(st, job(k)), 1 - WEAR.share),
      `${k} with a worn ${t} goes at ${T.rate(st, job(k))}, never barred`,
    );
    for (const o of KIT)
      if (o !== t) check(T.rate(st, job(TOOLSET[o].kinds[0])) === 1, `a worn ${t} does not slow the ${o}'s work`);
  }
check(
  T.rate(st, job('cook')) === 1 && T.rate(st, job('plow', { type: 'village', id: 0 })) === 1,
  "other work and a village's work are not slowed",
);
setTools(hh, 0.5);
check(near(T.rate(st, job('fell')), 1 - WEAR.share / 2), 'half worn: half the share lost');

// --- the target: the mending need, in blooms
// (the head's review compiles it into the plan, sim/seasonal goodTargets; dropped here, the target reads the need now)
const compiled = () => {
  const S = st.plans.households.get(hh.id).season,
    i = S.findIndex((s) => s.what.target && s.what.target.good === 'metal/iron');
  if (i >= 0) S.splice(i, 1);
};
compiled();
check(
  near(Targets.target(st, hh, 'metal/iron'), I.mendingNeed(st, hh)) &&
    near(I.mendingNeed(st, hh), ((I.SMITHY.patch - WEAR.wooden) * TOOLS.mendIron * I.SMITHY.waste) / TOOLS.mend),
  `the target is the hearth's mending need above the wooden ceiling, no forge in reach (${I.mendingNeed(st, hh)})`,
);
const posted = (K, season) => {
  const o = [];
  K.available(st, hh, f, { season }, (key, site, extra) => o.push({ key, site, ...extra }));
  return o;
};

// --- the bloomery (VB-364): a farm's outbuilding at its house, of one stage of stone and clay, that wears
const Records = VB['sim/facilityrecords'],
  Fac = VB['sim/facilities'],
  B = I.BLOOM,
  M2 = VB['sim/makings'].makingOf('furnace/bloomery');
const BF = Records.FACILITY['furnace/bloomery'];
check(
  BF &&
    BF.farm &&
    BF.can.includes('smelt') &&
    BF.stages.length === 1 &&
    BF.stages[0].hours === B.hours &&
    BF.stages[0].loads.stone === B.stone &&
    BF.stages[0].loads.clay === B.clay,
  "the bloomery: a farm's, one stage of its hours, stone and clay",
);
check(M2 && M2.small, 'begun as a small making');
hh.goods.clay = 0;
VB['sim/stores'].put(st, hh, 'stone/granite', B.stone, 'start');
check(/clay/.test(M2.why(st, hh, f) || ''), 'beginning it wants the clay free in the stores');
// --- smelting: at the farm's standing bloomery, needs the ore and the wood, any day of the year, while iron is wanted
hh.ore.bog = I.oreLoads('bog');
hh.goods.wood = 50;
check(posted(S, 2).length === 0, 'no bloomery: no smelting');
const MI = VB['sim/targets'].MADE.get('metal/iron');
check(MI.most(st, hh, f, 100) === 0, 'no bloomery: no iron made beyond the need, so none made to order');
const bloomery = Records.seedOn(st, f, 'furnace/bloomery');
check(
  MI.most(st, hh, f, 100) > 0,
  'a bloomery standing: iron made beyond the need, to order (the facility read by its kind)',
);
Records.seedOn(st, f, 'smithy'); // the farm's own forge: its mending goes to whole (the hearth's patching is checked below)
check(
  bloomery.owner === null && bloomery.farm === f.id && bloomery.tile === f.house,
  "it stands at the house, the farm's own (it passes with the farm)",
);
check(/has a bloomery/.test(M2.why(st, hh, f) || ''), 'one a farm');
{
  const t = st.t;
  bloomery.condAt = t - Sim.YEAR;
  const c = Fac.conditionOf(st, bloomery);
  bloomery.condAt = t;
  check(c < 1 && near(c, 1 - B.wear), `it wears: ${c} a year after it is built`);
}
hh.ore.bog = I.oreLoads('bog') - 1;
check(posted(S, 2).length === 0, 'too little ore: no smelting');
hh.ore.bog = I.oreLoads('bog');
check(
  [0, 1, 2, 3].every((s) => posted(S, s).length === 1),
  'smelting in every season',
);
const p = posted(S, 2);
check(
  p.length === 1 && p[0].site === f.house && p[0].key === `smelt:h${hh.id}`,
  "smelting at the farm's bloomery in autumn",
);
const wood0 = hh.goods.wood;
check(
  I.smelted(st, hh) === 1 && hh.metal.iron === 1 && (hh.ore.bog || 0) === 0 && near(hh.goods.wood, wood0 - IRON.wood),
  `a bloom from ${I.oreLoads('bog')} ore and ${IRON.wood} wood`,
);
check(
  hh.ledger.some((e) => e.kind === 'smelt' && e.good === 'metal' && e.n === 1) &&
    hh.ledger.some((e) => e.kind === 'smelt' && e.good === 'ore' && e.n === -I.oreLoads('bog')),
  'through the ledger',
);
check(I.smelted(st, hh) === 0 && hh.metal.iron === 1, 'no ore left: nothing smelted');
hh.ore.bog = I.oreLoads('bog');
check(posted(S, 2).length === 1, 'holding its need, a household that smelts smelts on for its reserve');
hh.metal.iron = 1 + IRON.reserve;
check(posted(S, 2).length === 0, 'holding its need and its reserve, the household smelts no more');
hh.metal.iron = 1;

// --- mending: on any day (VB-2241), one tool at a time (VB-2243): TOOLS.mend sounder, up to whole, the tool's part of TOOLS.mendIron for
// what is above the wooden ceiling
hh.toolHours = undefined;
setTools(hh, 0.5);
check(
  [0, 1, 2, 3].every((s) => posted(M, s).length === 1 && posted(M, s)[0].tool === KIT[0]),
  'worn tools are mended in every season, one at a time',
);
const AXE = TOOLSET.axe.part,
  axe = () => T.condition(hh, 'axe'),
  mendAxe = () => I.mended(st, hh, 'axe');
{
  const [job] = posted(M, 0);
  check(
    job.key === `mendtools:h${hh.id}:${job.tool}` && near(job.hours, I.mendHoursOf(job.tool)),
    'a job a tool, its own hours',
  );
  // the most needed first: the tool whose work is worth most to the household for the smith's hours
  setHours(hh, 200);
  check(
    posted(M, 0)[0].tool === 'sickle',
    `a farm's year: ${posted(M, 0)[0].tool} first, much used and little to mend`,
  );
  hh.toolHours = [0, {}, { axe: 200, sickle: 5, ploughshare: 5 }];
  check(posted(M, 0)[0].tool === 'axe', 'a woodcutter mends its axe first');
  hh.tools.axe.at = 1;
  check(posted(M, 0)[0].tool !== 'axe', 'and when it is sound, the next');
  // by what the work gives, too: a sickle nearly sound waits for a ploughshare worn out (VB-2243)
  setHours(hh, 230);
  setTools(hh, 1);
  T.setCondition(hh, 'sickle', 0.89);
  T.setCondition(hh, 'ploughshare', 0.5);
  check(posted(M, 0)[0].tool === 'ploughshare', `the ploughshare first: ${posted(M, 0)[0].tool}`);
  setTools(hh, 0.5);
  // a mending begun is finished before another is taken up
  const key = `mendtools:h${hh.id}:spade`;
  st.jobs.set(key, { done: 0.5 });
  check(posted(M, 0)[0].tool === 'spade', 'the one begun goes on');
  st.jobs.delete(key);
  hh.toolHours = undefined;
}
setTools(hh, 0.5);
hh.metal.iron = 1;
check(
  mendAxe() === 1 && near(axe(), 0.5 + TOOLS.mend) && near(hh.metal.iron, 1 - TOOLS.mendIron * AXE),
  `a mending: ${axe()}, iron ${hh.metal.iron}`,
);
check(T.condition(hh, 'scythe') === 0.5, 'the other tools as they were');
setTools(hh, 1 - TOOLS.mend / 2 + 0.01);
check(
  [0, 1, 2, 3].every((s) => posted(M, s).length === 0),
  'worn by less than half a mending: not mended yet, in any season',
);
mendAxe();
check(axe() === 1, 'mended to whole at the forge, not beyond');
setTools(hh, 1);
check(posted(M, 3).length === 0, 'sound tools are not mended');
setTools(hh, 0.5);
hh.metal.iron = 0;
check(posted(M, 3).length === 0 && mendAxe() === 0 && axe() === 0.5, 'no iron: no mending above the wooden ceiling');
setTools(hh, 0.2);
check(
  posted(M, 3).length === 1 && mendAxe() === 1 && near(axe(), 0.2 + TOOLS.mend) && hh.metal.iron === 0,
  'no iron: mended in wood up to the ceiling',
);
setTools(hh, 0.45);
mendAxe();
check(near(axe(), WEAR.wooden) && I.ceiling(st, hh, 'axe') === WEAR.wooden, `and no further: ${axe()}`);
{
  // above the ceiling as far as the iron goes: iron for a tenth of the way
  const iron = (0.1 * TOOLS.mendIron * AXE) / TOOLS.mend;
  hh.metal.iron = iron;
  setTools(hh, 0.45);
  mendAxe();
  check(near(axe(), 0.6) && near(hh.metal.iron, 0), `across the ceiling, as far as the iron goes: ${axe()}`);
}
hh.metal.iron = 0;
// --- fence poles: cut in winter below the keep, brought home; a mending of the fence uses one, a village's from its households
{
  const P = I.POLES,
    wood = st.villages[f.village].wood;
  hh.goods.poles = undefined;
  const pp = (season) => {
    const o = [];
    Pk.available(st, hh, f, { season }, (key, site) => o.push(key));
    return o;
  };
  check(!wood.length || (pp(0).length === 0 && pp(3).length === 1), 'poles posted in winter');
  hh.goods.poles = P.keep;
  check(pp(3).length === 0, 'enough poles: none cut');
  // the pole is carried: taken into the hand as the mender sets out from inside its house, used by the mending, else put back at home
  const s = { cond: 0.5 },
    a = st.agents.find((x) => st.pawns[x.id].household === hh.id),
    inside = a.inside;
  a.inside = true;
  delete a.pole;
  I.takePole(st, a);
  check(a.pole === 1 && hh.goods.poles === P.keep - 1, 'the mender sets out from its house with a pole');
  s.cond = I.mendTo(st, a, s.cond);
  check(s.cond === 1 && !a.pole && hh.goods.poles === P.keep - 1, 'a stretch mended whole with the pole carried');
  s.cond = 0.5;
  s.cond = I.mendTo(st, a, s.cond);
  check(s.cond === P.patch, 'without a pole in hand it is patched');
  a.inside = false;
  I.takePole(st, a);
  check(!a.pole && hh.goods.poles === P.keep - 1, 'no pole taken out of the store from away from the house');
  a.inside = true;
  I.takePole(st, a);
  I.homePole(st, a);
  check(!a.pole && hh.goods.poles === P.keep - 1, 'a pole not used goes back into the store at home');
  a.inside = inside;
  hh.goods.poles = undefined;
}

// --- the need term: a bloom short is worth the good's worth, beyond the target nothing
{
  compiled();
  const Rules = VB['sim/registry'],
    need = (n) => Rules.value(st, 'need', { hh, good: G, n, kept: 0 });
  hh.metal.iron = 0;
  setTools(hh, 0);
  const tally = hh.toolHours;
  hh.toolHours = undefined; // no year of tooled work to reckon by: custom's worth
  check(near(need(1), 15), `half a bloom short is worth ${need(1)}`);
  setHours(hh, 300);
  check(near(need(1), 0.5 * I.bloomWorth(st, hh)), `by the head's estimate after a year's work: ${need(1)}`);
  hh.toolHours = tally;
  setTools(hh, 1);
  check(need(1) === 0, 'sound tools: a bloom is worth nothing by need');
}

// --- the head's rule (VB-364): on its planning day a household with the ore of a bloom, wanting iron, and the stone and clay free begins
// its farm's bloomery, which its hands raise; none with sound tools or short of ore (a fresh state: the one above stands)
{
  const st2 = Sim.seed(island(SEED), SEED, 'populous');
  const hhs = st2.liveHouseholds
    .map((id) => st2.households[id])
    .filter((h) => h.farmstead !== null && st2.farmsteads[h.farmstead].household === h.id && h.holder !== null);
  const Stores = VB['sim/stores'],
    [h2, h3, h4] = hhs;
  const give = (h, ore, tools) => {
    setTools(h, tools);
    h.ore.bog = ore;
    h.goods.clay = B.clay;
    h.goods.wood = 80;
    if (Stores.heldOf(h, 'stone') < B.stone) Stores.put(st2, h, 'stone/granite', B.stone, 'start');
  };
  give(h2, I.oreLoads('bog'), 0.3);
  give(h3, I.oreLoads('bog'), 1);
  give(h4, I.oreLoads('bog') - 1, 0.3);
  const fac = (h) =>
    Records.onFarm(st2, st2.farmsteads[h.farmstead])
      .map((id) => st2.facilities[id])
      .find((x) => x.kind === 'furnace/bloomery');
  const begun = (h) => VB['sim/projects'].projectsOf(st2, 'household', h.id).some((x) => x.what === 'furnace/bloomery');
  for (let d = 0; d < 20 && !fac(h2); d++) {
    h2.ore.bog = Math.max(h2.ore.bog || 0, I.oreLoads('bog'));
    setTools(h3, 1);
    h3.metal.iron = Math.max(h3.metal.iron || 0, 1); // a bloom held, should its head want a smithy's anvil (VB-2220)
    h4.ore.bog = Math.min(h4.ore.bog || 0, I.oreLoads('bog') - 1);
    Sim.advance(st2, Sim.DAY);
  }
  // begun, or begun and built within the day (a small making, by hands near at hand)
  check(
    fac(h2) && (begun(h2) || fac(h2).built !== null),
    'with the ore, iron wanted, stone and clay: the bloomery is begun at the farm',
  );
  check(
    !fac(h3) && !begun(h3),
    `sound tools: none begun (${toolsAt(h3)} ${VB['sim/targets'].target(st2, h3, 'metal/iron')} ${h3.metal.iron})`,
  );
  check(!fac(h4) && !begun(h4), 'short of ore: none begun');
  for (let d = 0; d < 48 && !(fac(h2) && fac(h2).built !== null); d++) {
    h2.ore.bog = Math.max(h2.ore.bog || 0, I.oreLoads('bog'));
    Sim.advance(st2, Sim.DAY);
  }
  check(fac(h2) && fac(h2).built !== null, `raised by the household's hands: ${fac(h2) && fac(h2).built}`);
  const bad = checkState(st2);
  check(bad.length === 0, 'a bloomery raised: ' + bad.slice(0, 3).join('; '));
}

// --- worked: the progress of a ploughing wears the tools, and the rate reads them
{
  // the iron step was dropped from the plan above on purpose (compiled), so the plan's targets lack it: not this check's concern
  const bad = checkState(st).filter((m) => /iron|tools|ledger/.test(m) && !/targets on its goods/.test(m));
  check(bad.length === 0, 'invariants: ' + bad.slice(0, 3).join('; '));
}
hh.tools = undefined;
Sim.advance(st, 0.5 * Sim.YEAR);
const worn = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.tools !== undefined);
check(
  worn.some((h) => toolsAt(h) < 1) && worn.every((h) => toolsAt(h) <= 1),
  `half a year: tools worn, some of them mended whole again`,
);
{
  const bad = checkState(st);
  check(bad.length === 0, 'half a year: ' + bad.slice(0, 3).join('; '));
}
// an estate (sim/heirs takeEstate, VB-1697) takes the poles out with the rest of the stores (VB-121)
{
  const h = st.households.find((x) => !x.dissolved && x.farmstead !== null);
  h.goods.poles = 5;
  const est = VB['sim/heirs'].takeEstate(st, h);
  check(
    est.goods && est.goods.poles === 5 && !(h.goods.poles > 0),
    `an estate takes the poles: ${JSON.stringify(est.goods)}`,
  );
}
// the head's estimate (Kim, 21 Dec 2026): a bloom is worth the hours it saves the household's year of tooled work, at the land's rate
{
  const h = worn[0],
    land = VB['sim/crops'].landRate(),
    was = [h.toolHours, h.tools, h.whetstone, h.whetstones];
  // plain tools: no grade, and no whetstone to slow their wear
  h.tools = h.whetstone = h.whetstones = undefined;
  h.toolHours = undefined;
  check(
    I.bloomWorth(st, h) === VB['sim/norms'].norm('worth', 'metal/iron') && I.ironPays(st, h),
    "no tooled work to reckon by: a bloom at custom's worth, and iron pays",
  );
  // each tool's hours saved: from the wooden ceiling to the mean of whole and what its year wears off, no lower than a mending below; over
  // the blooms the wear of the five takes, each by its part (VB-2241, VB-2243)
  for (const hours of [300, 2000]) {
    setHours(h, hours);
    const H = h.toolHours[2],
      worn = (t) => H[t] * WEAR.hour,
      saved = KIT.reduce((n, t) => n + H[t] * WEAR.share * (1 - Math.min(worn(t), TOOLS.mend) / 2 - WEAR.wooden), 0),
      blooms = KIT.reduce((n, t) => n + (worn(t) * TOOLSET[t].part * TOOLS.mendIron) / TOOLS.mend, 0),
      want = (saved * land) / blooms;
    check(
      Math.abs(I.bloomWorth(st, h) - want) < 1e-6,
      `${hours} hours: a bloom worth ${I.bloomWorth(st, h)}, wanted ${want}`,
    );
  }
  setTools(h, 0.6);
  check(
    I.ironPays(st, h) === I.bloomWorth(st, h) >= VB['sim/norms'].norm('worth', 'metal/iron') ||
      (h.ore.bog || 0) > 0 ||
      (h.digAt && h.digAt['ore/bog'] >= 0),
    "iron pays where a bloom is worth custom's ask",
  );
  check(
    near(Targets.need(st, h, 'metal/iron'), I.ironPays(st, h) ? I.mendingNeed(st, h) : 0),
    "the need of iron is the mending's where iron pays, none where it does not",
  );
  [h.toolHours, h.tools, h.whetstone, h.whetstones] = was;
}
// the smithy (Kim, 21 Dec 2026): without a forge in reach a household patches at its hearth, to SMITHY.patch and wasting iron; at
// another farm's forge within reach the smith mends its tools to whole, and it pays the fee in grain
{
  const { SMITHY } = I,
    G = (x) => VB['sim/stores'].grainOf(x),
    hs = st.liveHouseholds.map((id) => st.households[id]).filter((x) => x.farmstead !== null),
    far = (x, y) => VB['sim/hex'].hexSteps(st.w, st.farmsteads[x.farmstead].house, st.farmsteads[y.farmstead].house);
  for (const fac of st.facilities)
    if (fac && fac.kind === 'smithy') Records.raze(st, st.farmsteads[fac.farm], 'smithy');
  const a = hs[0],
    fa = st.farmsteads[a.farmstead];
  a.metal.iron = 1;
  setTools(a, 0.6);
  a.toolHours = undefined;
  const first = KIT[0],
    P1 = TOOLSET[first].part;
  check(
    I.forgeOf(st, a) === null && I.ceiling(st, a, first) === SMITHY.patch,
    'no forge in reach: the hearth patches to SMITHY.patch',
  );
  I.mended(st, a, first);
  check(
    near(T.condition(a, first), SMITHY.patch) &&
      near(a.metal.iron, 1 - ((SMITHY.patch - 0.6) * TOOLS.mendIron * P1 * SMITHY.waste) / TOOLS.mend),
    `a patch at the hearth: ${T.condition(a, first)}, iron ${a.metal.iron}`,
  );
  check(I.mended(st, a, first) === 0 && near(T.condition(a, first), SMITHY.patch), 'and no further than the patch');
  const b = hs.find((x) => x !== a && far(a, x) <= SMITHY.reach),
    c = hs.find((x) => x !== a && far(a, x) > SMITHY.reach);
  Records.seedOn(st, fa, 'smithy');
  check(I.ceiling(st, a, first) === 1, 'its own forge: whole');
  check(b !== undefined, 'a neighbour within reach to check');
  if (b) {
    const fb = st.farmsteads[b.farmstead],
      keys = (who, f) => {
        const out = [];
        KINDS.mendtools.available(st, who, f, { season: 3, day: 0, hour: 8 }, (k, site, x) =>
          out.push([k, site, x && x.client]),
        );
        return out;
      };
    b.metal.iron = 1;
    setTools(b, 0.7);
    b.toolHours = undefined;
    check(I.forgeOf(st, b) === fa, "a neighbour within reach brings its tools to the farm's forge");
    // the smith does the work: the neighbour posts no mending of its own, the smith's household posts it at its forge
    check(keys(b, fb).length === 0, `the neighbour mends nothing itself: ${JSON.stringify(keys(b, fb))}`);
    check(
      keys(a, fa).some(
        ([k, site, cl]) => k === `mendtools:h${a.id}:for${b.id}:${first}` && site === fa.house && cl === b.id,
      ),
      `the smith posts the neighbour's mending at its forge: ${JSON.stringify(keys(a, fa))}`,
    );
    // grain to pay with, above the floor it keeps to eat (sim/credit)
    VB['sim/stores'].put(st, b, 'grain', VB['sim/hunger'].floorOf(st, b) + 50, 'harvest', {
      barley: VB['sim/hunger'].floorOf(st, b) + 50,
    });
    const gb = G(b),
      ga = G(a),
      earned = VB['sim/yields'].of(a).tally.deals;
    KINDS.mendtools.done(st, { client: b.id, tool: first }, a);
    check(
      near(T.condition(b, first), 0.7 + TOOLS.mend) && near(b.metal.iron, 1 - TOOLS.mendIron * P1),
      `mended by the smith: ${T.condition(b, first)}, iron ${b.metal.iron}`,
    );
    const price = I.mendPrice(first),
      hours = I.mendHoursOf(first),
      landHour = VB['sim/crops'].landRate();
    check(
      price >= (hours * SMITHY.fee) / SMITHY.visit - 1e-9 &&
        price <= hours * Math.max(landHour, SMITHY.fee / SMITHY.visit) + 1e-9,
      `the price between the fee and the hours' worth at land work (VB-2220): ${price}`,
    );
    check(near(gb - G(b), price) && near(G(a) - ga, price), `the price paid in grain: ${gb - G(b)}`);
    check(near(VB['sim/yields'].of(a).tally.deals - earned, price), 'the price is income of its craft (VB-2218)');
    // a forging anew at another's forge is paid too, at the same rate an hour (VB-2220)
    const fp = I.forgePrice(first),
      gb2 = G(b),
      ga2 = G(a);
    check(near(fp / I.forgeHoursOf(first), price / hours), `forging at the mending's rate an hour: ${fp}`);
    b.metal.iron = TOOLS.forgeIron;
    setTools(b, 0.3);
    KINDS.forge.done(st, { client: b.id, tool: first }, a, null, a.members[0]);
    check(
      T.condition(b, first) === 1 && T.condition(b, KIT[1]) === 0.3,
      `one tool forged anew by the smith: ${JSON.stringify(b.tools)}`,
    );
    check(near(gb2 - G(b), fp) && near(G(a) - ga2, fp), `the forging's price paid in grain: ${gb2 - G(b)} of ${fp}`);
    // a head who wants a smithy gathers its stone, once it holds the anvil's iron beyond its tools' mending (VB-2230)
    {
      const was = [b.metal.iron, b.stone, b.smithyWant];
      b.stone = {};
      b.metal.iron = SMITHY.iron + I.mendingNeed(st, b);
      check(!I.smithyStone(st, b), 'no smithy wanted: no stone gathered for one');
      b.smithyWant = 'no forge within reach';
      check(I.smithyStone(st, b), 'one wanted, the iron held: its stone gathered');
      b.metal.iron -= 0.5;
      check(!I.smithyStone(st, b), 'the iron short: the tools and the anvil come first');
      b.metal.iron += 0.5;
      b.stone = { granite: SMITHY.stone };
      check(!I.smithyStone(st, b), 'the stone home: no more gathered');
      [b.metal.iron, b.stone, b.smithyWant] = was;
      if (was[2] === undefined) delete b.smithyWant;
    }
    // a smithy takes no clay (Kim, 22 Dec 2026; VB-2231): the stone and the anvil's iron are enough to begin one
    {
      const was = [b.metal.iron, b.stone, b.goods.clay];
      b.metal.iron = SMITHY.iron + I.mendingNeed(st, b);
      b.stone = { granite: SMITHY.stone };
      b.goods.clay = 0;
      check(I.smithyWhy(st, b, fb) === null, `with no clay it may be begun: ${I.smithyWhy(st, b, fb)}`);
      [b.metal.iron, b.stone, b.goods.clay] = was;
    }
    // a second smithy (VB-2220): wanted where the forge in reach is full
    st.t += Sim.DAY;
    const full = SMITHY.full;
    check(
      !/full/.test(I.smithyWantedNow(st, b) || ''),
      `a forge with room: no second smithy wanted (${I.smithyWantedNow(st, b)})`,
    );
    SMITHY.full = -1;
    for (const id of b.members) st.pawns[id].skills = { smithing: { level: 1, at: st.t } }; // the best smith of the forge's clients
    st.t += Sim.DAY;
    check(
      /full/.test(I.smithyWantedNow(st, b) || ''),
      `the forge full: a second smithy wanted (${I.smithyWantedNow(st, b)})`,
    );
    for (const o of hs)
      if (o !== b && o.farmstead !== null && I.forgeOf(st, o) === fa)
        for (const id of o.members) st.pawns[id].skills = { smithing: { level: 0.5, at: st.t } };
    for (const id of b.members) st.pawns[id].skills = { smithing: { level: 0.1, at: st.t } };
    const rivals = SMITHY.rivals;
    SMITHY.rivals = 1;
    check(!I.smithyWantedNow(st, b), 'a better smith among its fellow clients (one may want it): not this head');
    SMITHY.rivals = rivals;
    SMITHY.full = full;
    for (const o of hs) for (const id of o.members) delete st.pawns[id].skills;
    // chosen by value (VB-2220): a second forge within reach whose smith is a master wins over a novice's, the walk alike or not
    const d = hs.find((x) => x !== a && x !== b && far(b, x) <= SMITHY.reach && x.members.length);
    check(d !== undefined, 'a second farm within reach to check');
    if (d) {
      const fd = st.farmsteads[d.farmstead],
        set = (hh, level) => {
          for (const id of hh.members) st.pawns[id].skills = { smithing: { level, at: st.t } };
        };
      Records.seedOn(st, fd, 'smithy');
      set(a, 0);
      set(d, 1);
      const cost = (f) => I.forgeCost(st, fb, f, I.walkHours(st, fb, f));
      st.t += Sim.DAY; // the forge is chosen once a game day
      check(cost(fd) < cost(fa), `the master's mending costs less by its worth: ${cost(fd)} vs ${cost(fa)}`);
      check(I.forgeOf(st, b) === fd, "the neighbour takes its tools to the master's forge, not the nearest");
      set(a, 1);
      set(d, 0);
      st.t += Sim.DAY;
      check(I.forgeOf(st, b) === fa, 'and back to the first when the master is there');
    }
  }
  if (c) check(I.forgeOf(st, c) === null, 'a farm beyond reach has no forge');
}
if (failed) {
  console.error(`ironwork: ${failed} failed`);
  process.exit(1);
}
const mean = worn.reduce((s, h) => s + toolsAt(h), 0) / Math.max(1, worn.length);
console.log(`ironwork ok: half a year, ${worn.length} households' tools worn, mean condition ${mean.toFixed(3)}`);
