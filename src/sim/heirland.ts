// @sys sim/heirland [social]: land split between heirs (VB-034; design.md, Handover and shares: Splitting land; Land and rights: Splitting between
import type { Farmstead, Field, Household, ProjectPlan, State, Title } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SHARES, cal } from './rules.ts';
import { on, emit } from './events.ts';
import { hexSteps } from './hex.ts';
import * as Own from './ownership.ts';
import { personEvent, settlementIdOf, atHousehold } from './records.ts';
import { landed } from './holding.ts';
import * as Stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { passField } from './fields.ts';
import { avradOf } from './soil.ts';
import { splitSite, startPlot, newHearthWhy } from './expansion.ts';
import { hasPlot } from './allotment.ts';
import { ofAge } from './ages.ts';
import { fromKey } from './party.ts';
// heirs): at a handover under "land split between heirs" the farm's fields are divided between the heir and the siblings who want land;
// a sibling's fields are split off and owned by it (sim/ownership's titles, basis `inherited`), worked by the old household for their
// avrad (the obligation `rent`, sim/soil AVRAD: Kim, 13 Dec 2026, one rent rule for every let holding) until the house the village
// builds by them stands, when its household takes them as its farm's

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/heirland', {
  rent: {}, // the avrad of an heir's split fields paid to it (VB-034)
});

const BASIS = 'inherited';
// A sibling of the heir wants land of farm f: alive, grown (a child founds no household), without a farm or a plot of its own or its
// spouse's, and living in the farm's village.
function wantsLand(st: State, q: number, f: Farmstead) {
  const p = st.pawns[q];
  return p.alive && ofAge(st, p) && !landed(st, q) && !hasPlot(st, q) && settlementIdOf(st, p) === f.village;
}
type Part = [number, number];
// The fields each of `parts` ([[pawn id, weight]], the heir first) gets of n, in proportion to the weights by the largest remainders
// (ties to the earlier); the heir keeps at least 1. A part of 0 gets no land.
function apportion(n: number, parts: Part[]) {
  const W = parts.reduce((s, [, w]) => s + w, 0),
    raw = parts.map(([, w]) => (n * w) / W),
    got = raw.map(Math.floor);
  let left = n - got.reduce((s: number, k: number) => s + k, 0);
  const order = raw
    .map((r: number, i: number) => i)
    .sort((a: number, b: number) => raw[b] - got[b] - (raw[a] - got[a]) || a - b);
  for (const i of order) if (left-- > 0) got[i]++;
  if (got[0] < 1) {
    let most = 1;
    for (let i = 2; i < got.length; i++) if (got[i] >= got[most]) most = i;
    got[most]--;
    got[0]++;
  }
  return got;
}
// At a handover of household hh's farm to `heir` under "split" (sim/heirs transfer): the siblings `sibs` who want land get their parts
// of the farm's fields not already split off, weighted by wt (daughterShare, sim/terms shareWeight), each part kept together (the field
// furthest from the house, then those nearest it) and given a house site by them (sim/expansion splitSite); one for whom there is no
// site, or whose part is no field, or for whom the village's wood carries no more hearths (newHearthWhy; Kim, 11 Dec 2026), takes its
// share in goods. Returns a Map of sibling to the fields it was given.
function divide(st: State, hh: Household, heir: number, sibs: number[], wt: (q: number) => number) {
  const f = st.farmsteads[hh.farmstead],
    v = st.villages[f.village],
    given = new Map<number, number>(),
    want = sibs.filter((q: number) => wantsLand(st, q, f));
  let pool = f.fields.filter((fd: Field) => !(st.titles && st.titles.has(fd.tile)));
  if (!want.length || pool.length < 2 || !v) return given;
  const parts: Part[] = [[heir, wt(heir)], ...want.map((q): Part => [q, wt(q)])],
    got = apportion(pool.length, parts);
  for (let i = 1; i < parts.length; i++) {
    const q = parts[i][0],
      k = got[i];
    if (k < 1 || newHearthWhy(st, v)) continue;
    const far = [...pool].sort(
      (a, b) => hexSteps(st.w, f.house, b.tile) - hexSteps(st.w, f.house, a.tile) || a.id - b.id,
    )[0];
    const near = pool
      .filter((fd: Field) => fd !== far)
      .sort((a, b) => hexSteps(st.w, far.tile, a.tile) - hexSteps(st.w, far.tile, b.tile) || a.id - b.id);
    const mine = [far, ...near.slice(0, k - 1)];
    const site = splitSite(
      st,
      v,
      mine.map((fd: Field) => fd.tile),
    );
    if (!site) continue;
    pool = pool.filter((fd: Field) => !mine.includes(fd));
    const why = `inherited of ${f.name}`;
    for (const fd of mine) {
      Own.split(st, f, fd, why);
      Own.transfer(st, fd.tile, 'own', { type: 'pawn', id: q }, BASIS, why);
      Own.grant(st, fd.tile, 'use', { type: 'household', id: hh.id }, avradOf(st, [fd]), why);
    }
    startPlot(st, v, q, null, site);
    given.set(q, mine.length);
    st.farmDirty.add(f.id);
  }
  return given;
}
// The rent day (the year's reckoning, sim/reckoning, before any rent is paid): each let holding owes its owner its avrad (the title's
// rent, a fixed amount set when it was let: sim/soil AVRAD), one obligation a year whatever the harvest (Kim, 7 Dec 2026: the tenant
// carries the bad year unless the owner forgives it). A holding worked by its own owner's household owes nothing, nor does one whose
// tenants no longer live on their farm: the tenancy ends (sim/tenancy; Kim, 25 Dec 2026). A walk over the titles.
VB.counter('rentsLaid', 'Avrads laid at the reckoning, one a let holding a year (sim/heirland)');
// A field the tenants of a farm let anew cleared on it is its owner's, and adds its avrad to the rent once it has borne a crop (Kim, 25 Dec
// 2026: "They clear new fields, which are yours").
function clearedFields(st: State, t: Title, counted: number[]) {
  for (const fd of st.farmsteads[t.farm].fields)
    if ((fd.reaped !== null || fd.bore !== undefined) && !counted.includes(fd.tile) && !st.titles!.has(fd.tile))
      Own.countField(st, st.farmsteads[t.farm].house, fd.tile, avradOf(st, [fd]));
}
function layRents(st: State) {
  if (!st.titles || !st.titles.size) return;
  for (const t of st.titles.values()) {
    if (t.counted) clearedFields(st, t, t.counted);
    if (!(t.rent > 0) || t.user.type !== 'household') continue;
    const hh = st.households[t.user.id];
    if (!hh || hh.dissolved || (t.owner.type === 'household' && t.owner.id === hh.id)) continue;
    if (Own.standsEmpty(st, hh.id)) continue;
    if (t.owner.type === 'household' && st.households[t.owner.id].dissolved) continue;
    if (t.owner.type === 'pawn' && !st.pawns[t.owner.id].alive) continue;
    Obligations.create(st, {
      kind: 'rent',
      debtor: { type: 'household', id: hh.id },
      creditor: { type: t.owner.type, id: t.owner.id },
      owes: { rations: t.rent },
    });
    VB.count.rentsLaid++;
  }
}
// An heir who dies before its house stands: its fields go back to the farm they were split from (the title ends), and the rent still
// owed it lapses. (Who inherits an heir's land in turn is not said by design.md: noted, VB-034.)
on('died', 'sim/heirland', (st: State, { pawn }) => {
  if (st.titles && st.titles.size)
    for (const [key, t] of [...st.titles])
      if (t.owner.type === 'pawn' && t.owner.id === pawn) {
        Own.end(st, key, 'its owner died');
        st.farmDirty.add(t.farm);
      }
});
// The fields of split plot `plot` that its holder (plot.to) still owns, as [farm, field] pairs (VB-034).
function heldOf(st: State, plot: ProjectPlan) {
  const out: [Farmstead, Field][] = [];
  for (const tile of plot.split || []) {
    const t = st.titles && st.titles.get(tile);
    if (!t || t.owner.type !== 'pawn' || t.owner.id !== plot.to) continue;
    const from = st.farmsteads[t.farm],
      fd = from.fields.find((x) => x.tile === tile);
    if (fd) out.push([from, fd]);
  }
  return out;
}
// The house by an heir's fields stands (sim/cottage finishCottage): the fields its holder owns leave the farm they were split from for
// farm f, before its household is founded (which then takes their use, sim/membership): their titles end, the old household's work on
// them stops (a load in hand put down, as at a household's end), and they are f's fields, numbered from 0. Returns how many.
function settle(st: State, plot: ProjectPlan, f: Farmstead) {
  const moved = heldOf(st, plot);
  for (const [from, fd] of moved) {
    emit(st, 'fieldPassing', { field: fd }); // its work stops (sim/agents)
    Own.end(st, fd.tile, 'its owner moved in');
    passField(st, from.id, fd, f.id, cal(st.t));
  }
  return moved.length;
}
export { BASIS, layRents, wantsLand, apportion, divide, heldOf, settle };
