// @suite integration
// Iron tools (VB-701, sim/ironwork): a household's tools have a condition from 0 to 1 that ploughing, reaping and felling wear by
// TOOLS.wear an hour, and that slows that work to 1 - TOOLS.share + TOOLS.share × condition of a hand's rate (never barred); bog ore and
// firewood smelted at the household's bloomery into a bloom (VB-364: the bloomery founded by the head's rule, where it may stand); a winter's mending takes a tenth of a bloom and restores a tenth. Iron's target is its
// mending need; it is a keeping good of the fair. Populous at seed 8 on the small island of tests/lib/probe.js.
const VB = require('../src/load.js'), Sim = VB.sim, { island } = require('./lib/probe.js'), I = VB['sim/ironwork'];
const { KINDS, ASK } = VB['sim/kinds'], Targets = VB['sim/targets'], Goods = VB['sim/goods'];
const { checkState } = require('./lib/invariants.js');
let failed = 0; const check = (ok, m) => { if (!ok) { failed++; console.error('IRONWORK FAIL:', m); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const { TOOLS, IRON } = I, SEED = 8;

// --- the kinds and the good
const S = KINDS.smelt, M = KINDS.mendtools;
check(S && S.hours === IRON.hours && S.hands === IRON.hands && S.craft === 'smelting', 'smelt: its hours, hands and craft');
check(M && M.hours === TOOLS.mendHours && M.hands === 1 && M.craft === 'smithing' && M.methods[0].steps.some((s) => s.inside), 'mendtools: one hand, in the house, smithing');
check(M.type === 'crafts', 'mending is craft work');
check(['smelt', 'mendtools', 'poles'].every((k) => ASK.farmAfterPlans.some((e) => e[0] === k)), 'all three are asked at the farm');
{ const P = VB['sim/roles'].ROLES, want = { farmer: 6, farmhand: 7, son: 7, retired: 5, wife: 2, maid: 1, daughter: 1, child: 0 };
  for (const [r, n] of Object.entries(want)) check((P[r].work.crafts || 0) === n, `${r} ranks crafts ${P[r].work.crafts}`);
  check(P.farmhand.prio.mendtools === 7 && P.child.prio.mendtools === 0, 'the ranks reach the mending'); }
const Pk = KINDS.poles;
check(Pk && Pk.type === 'wood' && Pk.hours === I.POLES.hours && Pk.hands === 1 && Pk.methods[0].steps.some((s) => s.prim === 'haul'), 'poles: wood work, carried home');
const G = Goods.goodOf('iron');
check(G && G.class === 'wares' && G.unit === 'bloom' && G.quantum === 1 && G.perish === null && G.keeping, 'iron: a keeping good, a bloom');
check(VB['sim/fair'].FAIR.goods.includes('iron'), 'iron is a good of the fair');

const st = Sim.seed(island(SEED), SEED, 'populous');
const hh = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.farmstead !== null);
const f = st.farmsteads[hh.farmstead];
const job = (kind, owner = { type: 'household', id: hh.id }) => ({ kind, owner });

// --- the condition and the rate: sound at the start, a tooled kind slowed by wear, never barred, other kinds untouched
check(hh.tools === undefined && I.condition(hh) === 1 && I.rate(st, job('plow')) === 1, 'a new household has sound tools');
I.wear(st, job('plow'), 100);
check(near(hh.tools, 1 - 100 * TOOLS.wear), `100 hours of ploughing wear ${1 - hh.tools}`);
I.wear(st, job('cook'), 100);
check(near(hh.tools, 1 - 100 * TOOLS.wear), 'cooking does not wear the tools');
I.wear(st, job('reap'), 1e6);
check(hh.tools === 0, 'worn to nothing, not below');
for (const k of TOOLS.kinds) check(near(I.rate(st, job(k)), 1 - TOOLS.share), `${k} with worn tools goes at ${I.rate(st, job(k))}`);
check(I.rate(st, job('cook')) === 1 && I.rate(st, job('plow', { type: 'village', id: 0 })) === 1, 'other work and a village\'s work are not slowed');
hh.tools = 0.5;
check(near(I.rate(st, job('fell')), 1 - TOOLS.share / 2), 'half worn: half the share lost');

// --- the target: the mending need, in blooms
// (the head's review compiles it into the plan, sim/seasonal goodTargets; dropped here, the target reads the need now)
const compiled = () => {
  const S = st.plans.households.get(hh.id).season, i = S.findIndex((s) => s.what.target && s.what.target.good === 'iron');
  if (i >= 0) S.splice(i, 1);
};
compiled();
check(near(Targets.target(st, hh, 'iron'), I.mendingNeed(hh)) && near(I.mendingNeed(hh), (1 - TOOLS.wooden) * TOOLS.mendIron / TOOLS.mend), `the target is the mending need above the wooden ceiling (${I.mendingNeed(hh)})`);
const posted = (K, season) => { const o = []; K.available(st, hh, f, { season }, (key, site, extra) => o.push({ key, site, ...extra })); return o; };

// --- the bloomery (VB-364): a facility of one stage, of stone and clay, on the household's land or outland within BLOOM.reach of its house
const Records = VB['sim/facilityrecords'], Fac = VB['sim/facilities'], B = I.BLOOM, ref = { type: 'household', id: hh.id };
const BF = Records.FACILITY.bloomery, hex = VB['sim/hex'];
check(BF && BF.small && BF.can.includes('smelt') && BF.stages.length === 1 && BF.stages[0].hours === B.hours &&
  BF.stages[0].loads.stone === B.stone && BF.stages[0].loads.clay === B.clay, 'the bloomery: one stage of its hours, stone and clay');
check(BF.may(st, f.house, ref) !== null && BF.may(st, f.house, { type: 'village', id: f.village }) !== null, 'not on the house, nor a village\'s');
let site = -1, far = -1;
for (let t = 0; t < st.w.N; t++) {
  const d = hex.hexSteps(st.w, t, f.house), may = !st.w.water[t] && !st.used.has(t) && (st.owner[t] === hh.id + 1 || st.owner[t] === -f.village - 1);
  if (site < 0 && d >= 1 && d <= B.reach && !BF.may(st, t, ref)) site = t;
  if (far < 0 && d === B.reach + 1 && may) far = t;
  if (d <= B.reach && st.owner[t] === 0 && !st.w.water[t]) check(BF.may(st, t, ref) !== null, 'not on wilderness');
}
check(site >= 0, 'a tile of its own land or outland in reach may hold it');
check(far < 0 || /within/.test(BF.may(st, far, ref)), 'not beyond its reach');
{ const other = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.id !== hh.id && h.farmstead !== null);
  const t = st.farmsteads[other.farmstead].fields.map((x) => x.tiles || []).flat()[0];
  check(t === undefined || BF.may(st, t, ref) !== null, 'not on another household\'s field'); }
hh.clay = 0; VB['sim/stores'].put(st, hh, 'stone/granite', B.stone, 'start');
check(/clay/.test(Fac.foundWhy(st, 'bloomery', site, ref) || ''), 'founding wants the clay free in the stores');
// --- smelting: at a standing bloomery, needs the ore and the wood, in autumn and winter, while iron is wanted
hh.bogOre = IRON.ore; hh.wood = 50;
check(posted(S, 2).length === 0, 'no bloomery: no smelting');
const bloomery = Records.make(st, 'bloomery', site, ref, st.t);
hh.bogOre = IRON.ore - 1;
check(posted(S, 2).length === 0, 'too little ore: no smelting');
hh.bogOre = IRON.ore;
check(posted(S, 0).length === 0, 'no smelting in spring');
const p = posted(S, 2);
check(p.length === 1 && p[0].site === bloomery.tile && p[0].key === `smelt:h${hh.id}`, 'smelting at the bloomery in autumn');
const wood0 = hh.wood;
check(I.smelted(st, hh) === 1 && hh.iron === 1 && hh.bogOre === 0 && near(hh.wood, wood0 - IRON.wood), `a bloom from ${IRON.ore} ore and ${IRON.wood} wood`);
check(hh.ledger.some((e) => e.kind === 'smelt' && e.good === 'iron' && e.n === 1) && hh.ledger.some((e) => e.kind === 'smelt' && e.good === 'bogOre' && e.n === -IRON.ore), 'through the ledger');
check(I.smelted(st, hh) === 0 && hh.iron === 1, 'no ore left: nothing smelted');
hh.bogOre = IRON.ore;
check(posted(S, 2).length === 0, 'holding its need, the household smelts no more');

// --- mending: in winter, a tenth of a bloom for a tenth of condition above the wooden ceiling, up to whole; in autumn below autumnBelow
check(posted(M, 0).length === 0 && posted(M, 2).length === 1 && posted(M, 3).length === 1, 'mending in winter, and in autumn while poor');
const t0 = hh.tools;
check(I.mended(st, hh) === 1 && near(hh.tools, t0 + TOOLS.mend) && near(hh.iron, 1 - TOOLS.mendIron), `a mending: ${t0} to ${hh.tools}`);
hh.tools = 0.7;
check(posted(M, 2).length === 0 && posted(M, 3).length === 1, 'fair tools: mended in winter, not autumn');
hh.tools = 0.97; I.mended(st, hh);
check(hh.tools === 1, 'mended to whole, not beyond');
check(posted(M, 3).length === 0, 'sound tools are not mended');
hh.tools = 0.5; hh.iron = 0;
check(posted(M, 3).length === 0 && I.mended(st, hh) === 0 && hh.tools === 0.5, 'no iron: no mending above the wooden ceiling');
hh.tools = 0.2;
check(posted(M, 3).length === 1 && I.mended(st, hh) === 1 && near(hh.tools, 0.3) && hh.iron === 0, 'no iron: mended in wood up to the ceiling');
hh.tools = 0.45; I.mended(st, hh);
check(near(hh.tools, TOOLS.wooden) && I.ceiling(hh) === TOOLS.wooden, `and no further: ${hh.tools}`);
hh.iron = 0.02; hh.tools = 0.45; I.mended(st, hh);
check(near(hh.tools, 0.55 - 0.05 * (1 - 0.02 / 0.05)) && near(hh.iron, 0), `across the ceiling, as far as the iron goes: ${hh.tools}`);
hh.iron = 0;
// --- fence poles: cut in winter below the keep, brought home; a mending of the fence uses one, a village's from its households
{ const P = I.POLES, wood = st.villages[f.village].wood;
  hh.poles = undefined;
  const pp = (season) => { const o = []; Pk.available(st, hh, f, { season }, (key, site) => o.push(key)); return o; };
  check(!wood.length || (pp(0).length === 0 && pp(3).length === 1), 'poles posted in winter');
  hh.poles = P.keep;
  check(pp(3).length === 0, 'enough poles: none cut');
  // the pole is carried: taken into the hand as the mender sets out from inside its house, used by the mending, else put back at home
  const s = { cond: 0.5 }, a = st.agents.find((x) => st.pawns[x.id].household === hh.id), inside = a.inside;
  a.inside = true; delete a.pole; I.takePole(st, a);
  check(a.pole === 1 && hh.poles === P.keep - 1, 'the mender sets out from its house with a pole');
  s.cond = I.mendTo(st, a, s.cond);
  check(s.cond === 1 && !a.pole && hh.poles === P.keep - 1, 'a stretch mended whole with the pole carried');
  s.cond = 0.5; s.cond = I.mendTo(st, a, s.cond);
  check(s.cond === P.patch, 'without a pole in hand it is patched');
  a.inside = false; I.takePole(st, a);
  check(!a.pole && hh.poles === P.keep - 1, 'no pole taken out of the store from away from the house');
  a.inside = true; I.takePole(st, a); I.homePole(st, a);
  check(!a.pole && hh.poles === P.keep - 1, 'a pole not used goes back into the store at home');
  a.inside = inside;
  hh.poles = undefined; }

// --- the need term: a bloom short is worth the good's worth, beyond the target nothing
{ compiled(); const Rules = VB['sim/registry'], need = (n) => Rules.value(st, 'need', { hh, good: G, n, kept: 0 });
  hh.iron = 0; hh.tools = 0; check(near(need(1), 15), `half a bloom short is worth ${need(1)}`);
  hh.tools = 1; check(need(1) === 0, 'sound tools: a bloom is worth nothing by need'); }

// --- the head's rule (VB-364): on its planning day a household with the ore of a bloom, wanting iron, and the stone and clay free founds a
// bloomery in reach of its house (a fresh state: the one above stands)
{ const st2 = Sim.seed(island(SEED), SEED, 'populous');
  const h2 = st2.liveHouseholds.map((id) => st2.households[id]).find((h) => h.farmstead !== null && st2.farmsteads[h.farmstead].household === h.id && h.holder !== null);
  const f2 = st2.farmsteads[h2.farmstead], ref2 = { type: 'household', id: h2.id };
  const Stores = VB['sim/stores'];
  h2.tools = 0.3; h2.bogOre = IRON.ore; h2.clay = B.clay; h2.wood = 80;
  if (Stores.heldOf(h2, 'stone') < B.stone) Stores.put(st2, h2, 'stone/granite', B.stone, 'start');
  const mine = () => Records.ofOwner(st2, ref2).map((id) => st2.facilities[id]).filter((x) => x.kind === 'bloomery');
  for (let d = 0; d < 20 && !mine().length; d++) { h2.bogOre = Math.max(h2.bogOre, IRON.ore); Sim.advance(st2, Sim.DAY); }
  const b = mine()[0];
  check(b && hex.hexSteps(st2.w, b.tile, f2.house) <= B.reach, `the household founds a bloomery in reach: ${b && b.tile}`);
  check(b && VB['sim/projects'].projectsOf(st2, 'household', h2.id).some((x) => x.facility === b.id), 'its plan builds it');
  const bad = checkState(st2); check(bad.length === 0, 'a bloomery founded: ' + bad.slice(0, 3).join('; ')); }

// --- worked: the progress of a ploughing wears the tools, and the rate reads them
{ const bad = checkState(st).filter((m) => /iron|tools|ledger/.test(m)); check(bad.length === 0, 'invariants: ' + bad.slice(0, 3).join('; ')); }
delete hh.tools;
Sim.advance(st, 0.5 * Sim.YEAR);
const worn = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.tools !== undefined);
check(worn.length > 0 && worn.every((h) => h.tools < 1), `half a year: ${worn.length} households' tools worn`);
{ const bad = checkState(st); check(bad.length === 0, 'half a year: ' + bad.slice(0, 3).join('; ')); }
// an estate (sim/heirs takeEstate, VB-1697) takes the poles out with the rest of the stores (VB-121)
{ const h = st.households.find((x) => !x.dissolved && x.farmstead !== null); h.poles = 5;
  const est = VB['sim/heirs'].takeEstate(st, h);
  check(est.goods && est.goods.poles === 5 && !(h.poles > 0), `an estate takes the poles: ${JSON.stringify(est.goods)}`); }
if (failed) { console.error(`ironwork: ${failed} failed`); process.exit(1); }
const mean = worn.reduce((s, h) => s + h.tools, 0) / Math.max(1, worn.length);
console.log(`ironwork ok: half a year, ${worn.length} households' tools worn, mean condition ${mean.toFixed(3)}`);
