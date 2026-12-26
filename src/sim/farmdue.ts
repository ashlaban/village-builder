// @sys sim/farmdue [social]: a fixed yearly due on a farm instead of a loan (trial, 26 Dec 2026): what a farm with land of its own cannot
import type { Farmstead, Household, Obligation, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SHARES } from './rules.ts';
import * as Own from './ownership.ts';
import * as Obligations from './obligations.ts';
import { atFarm, log } from './records.ts';
// repay becomes a yearly due that rests on the farm: whoever holds it owes DUE.rate of the sum each year at the rent day (sim/reckoning),
// as a rent is owed (paid, late and pressed as one), for ever, or until it is bought off for the sum itself. The due is its owner's
// property: it passes with the owner's household and ends only when bought off, or when farm and due come to one hand.
declare module '../types.ts' {
  interface State {
    farmDues?: FarmDue[];
  }
}
/** A yearly due on farm `farm` (farmstead id), owed to household `owner`: {capital: what buys it off, yearly: rations a year, since}. */
export interface FarmDue {
  farm: number;
  owner: number;
  capital: number;
  yearly: number;
  since: number;
}
// @state st.farmDues: the yearly dues resting on farms: [{farm, owner, capital, yearly, since}], one a farm and owner, in the order made;
//   absent until the first. Written only here.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/farmdue', {
  farmDueMade: { group: 'land' }, // a yearly due laid on a farm, or added to
  farmDueBought: { group: 'land' }, // a yearly due bought off
});
// @tunable DUE (Proposed): rate, the share of the sum owed each year (5 in 100, as Besold's dictionary has it; land paid 5 to 7); least, the
//   smallest sum that is made a due, in rations; perField, the most a farm's dues may sum to for each field its household owns; from:
//   'late' (a loan unpaid after two harvests becomes one), 'loan' (a loan is one from the start, where the farm has room), or 'off'.
const DUE: { rate: number; least: number; perField: number; from: 'off' | 'late' | 'loan' } = {
  rate: 0.05,
  least: 10,
  perField: SHARES.perField,
  from: 'off',
};
VB.counter('farmDuesMade', 'Yearly dues laid on farms, or added to (sim/farmdue)');
VB.counter('farmDuesGrain', 'The sums they were laid for, in rations (sim/farmdue)');
VB.counter('farmDuesTurned', 'Of those sums, what was a loan unpaid after two harvests, in rations (sim/farmdue)');
VB.counter('farmDuesLaid', 'A year of a due laid at the rent day, in rations (sim/farmdue)');
VB.counter('farmDuesBought', 'The sums of dues bought off, in rations (sim/farmdue)');
VB.counter('farmDuesWalk', 'Yearly dues looked over (sim/farmdue)');

const NONE: readonly FarmDue[] = [];
const dues = (st: State) => st.farmDues ?? NONE;
const isLive = (st: State, id: number) => !!st.households[id] && !st.households[id].dissolved;
// The household that bears farm f's dues: the owner of the farm where it is let, else the one that lives there; null when none does
function bearer(st: State, f: Farmstead): Household | null {
  const t = Own.titles(st).get(f.house),
    id = t && t.owner.type === 'household' ? t.owner.id : f.household;
  return id === null || !isLive(st, id) ? null : st.households[id];
}
// The sums household hh is owed by dues (`owned`), and those resting on the farms it bears (`borne`), in rations
function capitalOf(st: State, hh: Household) {
  let owned = 0,
    borne = 0;
  for (const d of dues(st)) {
    VB.count.farmDuesWalk++;
    if (d.owner === hh.id) owned += d.capital;
    if (bearer(st, st.farmsteads[d.farm]) === hh) borne += d.capital;
  }
  return { owned, borne };
}
// What more a farm can carry in dues: DUE.perField for each field household hh owns, less those on it; none for a farm let to it
function roomOf(st: State, hh: Household) {
  if (hh.dissolved || hh.farmstead === null || bearer(st, st.farmsteads[hh.farmstead]) !== hh) return 0;
  return Math.max(0, DUE.perField * Own.fieldsOwned(st, hh.id) - capitalOf(st, hh).borne);
}
// Up to `sum` rations owed by household hh to household `to` laid on hh's farm as a yearly due, beside one it has to it already. Returns
// the sum laid: 0 where the farm has no room for DUE.least.
function lay(st: State, hh: Household, to: Household, sum: number) {
  const n = Math.min(sum, roomOf(st, hh));
  if (n < DUE.least || to.dissolved || to.id === hh.id) return 0;
  const f = st.farmsteads[hh.farmstead],
    list = (st.farmDues ??= []);
  let d = list.find((x) => x.farm === f.id && x.owner === to.id);
  if (!d) list.push((d = { farm: f.id, owner: to.id, capital: 0, yearly: 0, since: st.t }));
  d.capital += n;
  d.yearly = Math.max(1, Math.round(DUE.rate * d.capital));
  VB.count.farmDuesMade++;
  VB.count.farmDuesGrain += n;
  log(
    st,
    `${f.name} owes ${st.farmsteads[to.farmstead].name} ${d.yearly} grain a year from now on, for ${Math.round(d.capital)} it was lent.`,
    { kind: 'farmDueMade', pawn: hh.holder, other: to.holder, n: d.yearly, ...atFarm(f) },
  );
  return n;
}
// A loan of n made by `from` to household `to`: true when it is laid as a due from the start, whole
function instead(st: State, from: { id: number }, to: Household, n: number) {
  if (DUE.from !== 'loan' || !('farmstead' in from) || n < DUE.least || roomOf(st, to) < n) return false;
  return lay(st, to, from as Household, n) > 0;
}
// Loan o, unpaid after two harvests, becomes a due as far as the farm has room; what it has none for stays owed
function turn(st: State, o: Obligation) {
  if (DUE.from === 'off' || o.creditor.type !== 'household' || o.debtor.type !== 'household') return;
  const each = o.each ?? 1,
    n = lay(st, st.households[o.debtor.id], st.households[o.creditor.id], Obligations.left(o) * each);
  if (!(n > 0)) return;
  VB.count.farmDuesTurned += n;
  Obligations.fulfil(st, o.id, Math.min(Obligations.left(o), n / each), 'a yearly due');
}
// The rent day (sim/reckoning): each due is owed for the year, as a rent; none by a farm nobody lives on
function layDues(st: State) {
  for (const d of dues(st)) {
    VB.count.farmDuesWalk++;
    const hh = bearer(st, st.farmsteads[d.farm]);
    if (!hh || hh.id === d.owner || !isLive(st, d.owner) || Own.standsEmpty(st, hh.id)) continue;
    Obligations.create(st, {
      kind: 'rent',
      debtor: { type: 'household', id: hh.id },
      creditor: { type: 'household', id: d.owner },
      owes: { rations: d.yearly },
      source: 'farmdue',
    });
    VB.count.farmDuesLaid += d.yearly;
  }
}
// After the year's payments: `pay` (sim/paying buyOffDue) is asked, for each due the smallest first, to buy it off for its sum from the
// household that bears it to its owner's, and says whether it did; a due come to the hand that bears it is over.
function buyOff(st: State, pay: (hh: Household, to: Household, n: number) => boolean) {
  if (!st.farmDues) return;
  const gone = new Set<FarmDue>();
  for (const d of [...st.farmDues].sort((a, b) => a.capital - b.capital || a.farm - b.farm || a.owner - b.owner)) {
    VB.count.farmDuesWalk++;
    const f = st.farmsteads[d.farm],
      hh = bearer(st, f),
      to = st.households[d.owner];
    if (!hh) continue;
    if (hh === to) gone.add(d);
    if (hh === to || !isLive(st, d.owner) || !pay(hh, to, d.capital)) continue;
    gone.add(d);
    VB.count.farmDuesBought += d.capital;
    const n = Math.round(d.capital);
    log(st, `${f.name} bought off its due to ${st.farmsteads[to.farmstead].name} for ${n} grain.`, {
      kind: 'farmDueBought',
      pawn: hh.holder,
      other: to.holder,
      n,
      ...atFarm(f),
    });
  }
  if (gone.size) st.farmDues = st.farmDues.filter((d) => !gone.has(d));
}
// Household hh dissolves (sim/heirs extinct): the dues it owns pass to household `to`, which takes on its estate, or end with none
function dissolving(st: State, hh: Household, to: number | null | undefined) {
  if (!st.farmDues) return;
  const out: FarmDue[] = [];
  for (const d of st.farmDues) {
    VB.count.farmDuesWalk++;
    if (d.owner !== hh.id) out.push(d);
    else if (to !== null && to !== undefined) {
      const with_ = st.farmDues.find((x) => x.farm === d.farm && x.owner === to);
      if (with_) {
        with_.capital += d.capital;
        with_.yearly += d.yearly;
      } else out.push({ ...d, owner: to });
    }
  }
  st.farmDues = out;
}
export { DUE, dues, capitalOf, roomOf, instead, turn, layDues, buyOff, dissolving };
