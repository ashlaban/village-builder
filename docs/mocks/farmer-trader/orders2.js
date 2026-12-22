// Farmer-trader (21 Dec 2026): where iron orders break between maker and asker. Throwaway measurement, not game code.
// node docs/mocks/farmer-trader/orders2.js SEED YEARS
// When a maker's dealer packs (fairPacks), the iron ordered of it vs the iron its household holds beyond its own need and what the
// dealer carries after packing; at each hour of the fair (fairMeets), for each iron ask whose maker's dealer is there: whether a member
// of the asker stands there.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const [seed = 7, years = 10] = process.argv.slice(2);
const Sim = VB['sim'], Ev = VB['sim/events'], Fair = VB['sim/fair'], T = VB['sim/targets'];
// the probe's listeners are registered before the seeding, which closes registration
const it = VB['gen'].generate(+seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const P = { packs: 0, ordered: 0, held: 0, beyond: 0, packed: 0, packsNone: 0 };
const pending = [];
Ev.on('fairPacks', 'probe', (s, d) => {
  const n = d.due.get('metal/iron');
  if (!n) return;
  const hh = s.households[d.household];
  const held = VB['sim/stores'].heldOf(hh, 'metal/iron'), need = T.need(s, hh, 'metal/iron');
  if (held >= 1) { P.costs = P.costs || []; P.costs.push(Math.round(-VB['sim/deal'].needValue(s, hh, 'metal/iron', -1) / 30 * 100) / 100); }
  const f = s.farmsteads[hh.farmstead], R = VB['sim/facilityrecords'] || VB['sim/records'];
  const B = P.why = P.why || { bloomery: 0, ore: 0, wood: 0, targetAbove: 0, n: 0 };
  B.n++;
  if (f && VB['sim/facilityrecords'].standing(s, f, 'furnace/bloomery')) B.bloomery++;
  if (VB['sim/stores'].heldOf(hh, 'ore/bog') >= 1) B.ore++;
  if (VB['sim/stores'].heldOf(hh, 'wood') >= 4) B.wood++;
  if (T.target(s, hh, 'metal/iron') > held + 0.5) B.targetAbove++;
  P.packs++; P.ordered += n; P.held += held; P.beyond += Math.max(0, held - need);
  if (held - need >= 1) P.whole = (P.whole || 0) + 1;
  P.list = P.list || []; if (P.list.length < 12) P.list.push([+held.toFixed(2), +need.toFixed(2), +n.toFixed(2)]);
  pending.push(d.household);
}, 10);
Ev.on('gatheringSetOut', 'probe', (s, d) => {
  if (!pending.includes(d.household)) return;
  pending.splice(pending.indexOf(d.household), 1);
  const g = s.pawns[d.pawn].load ? Fair.held(Fair.loadOf(s, d.pawn), 'metal/iron') : 0;
  P.packed += g;
  if (!(g > 0)) P.packsNone++;
}, 10);
const M = { meets: 0, askerThere: 0, dealerHasIron: 0 };
Ev.on('fairMeets', 'probe', (s, d) => {
  const by = new Map();
  for (const id of d.dealers) by.set(Fair.loadOf(s, id).household, id);
  const at = s.agents[d.dealers[0]].occasion;
  for (const a of (s.asks && s.asks.open['metal/iron']) || []) {
    const dealer = a.maker === null ? undefined : by.get(a.maker);
    if (dealer === undefined) continue;
    M.meets++;
    if (Fair.held(Fair.loadOf(s, dealer), 'metal/iron') >= 0.1) M.dealerHasIron++;
    if (s.households[a.household].members.some((id) => s.pawns[id].alive && s.agents[id] && s.agents[id].occasion === at)) M.askerThere++;
  }
}, 10);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
for (let d = 0; d < Math.round((+years * Sim.YEAR) / Sim.DAY); d++) Sim.advance(st, Sim.DAY);
for (const k of Object.keys(P)) if (typeof P[k] === 'number') P[k] = Math.round(P[k] * 10) / 10;
console.log(JSON.stringify({ seed: +seed, packs: P, meets: M, tally: st.asks.tally['metal/iron'],
  living: st.pawns.filter((p) => p.died === null).length, hungry: st.households.reduce((a, h) => a + (h.hungryDays || 0), 0),
  handed: VB.count.ordersHanded || 0, parties: VB.count.tradeParties || 0 }));
