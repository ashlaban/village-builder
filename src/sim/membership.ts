// @sys sim/membership [social]: founding a household on a farm, coordinating records, supplies, land and moving; the village's alderman (VB-314)
import type { State, Farmstead, Household, Village } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { ECON, TRAVEL, cal } from './rules.ts';
import { MATCH } from './roles.ts';
import { emit } from './events.ts';
import { issue, register } from './commands.ts';
import { farmTo } from './ownership.ts';
import { islandOf } from './sea.ts';
import * as M_sim_graph from './graph.ts';
import { notLivingWhy, makeHousehold, joinHousehold, setServant, home } from './records.ts';
import { onFarm } from './projects.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import { makePlan } from './plans.ts';
import * as M_sim_heirs from './heirs.ts';
import { refreshRoles } from './heirs.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    founded: { household: number };
    startLaid: { hh: Household; piles: [number, number][] }; // [from household, grain] each
  }
}
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    alderman?: number | null;
    aldermanSince?: number | null;
    aldermanYear?: number | null;
    aldermanFarm?: number;
  }
}
// @state village.aldermanSince, aldermanYear, aldermanFarm: see village.alderman
// @state village.alderman: the pawn (a holder of the village) who holds its office, or null/absent; aldermanSince (hours), aldermanYear (the year
//   chosen; a term by turns ends with it), aldermanFarm (the farmstead whose holder served last by turns)
// @notstock village.alderman, village.aldermanSince, village.aldermanYear, village.aldermanFarm: identity, links and membership

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/membership', {
  provisions: {},
});

// Found on an existing farm. Supplies are booked before membership changes so stakes remain in the old household's ledger.
// Its first wood (VB-328): `wood` loads from its plot (a cottage's), then from the piles of the homes its members leave, up to ECON.startWood
// in all and never leaving a pile under MATCH.urgency.woodLow; none with `carry` false, who cut on arrival. Nothing comes
// from a home it is not at (VB-675): the wood of the old homes is laid at each as the new household's, in whole trips (ECON.woodPerTrip),
// for its hands to fetch (sim/lying, leftTimber); its grain, `grain` taken from the homes `piles` names ([[household, n]]) and the
// members' stakes, is laid at those homes and borne or fetched (sim/gifts layStart, told by sim/events).
// What a household is founded with (foundHousehold): its grain by crop, the piles it was taken from [household, units], whether the
// members' stakes come too, the log's text, the followers of a party, whether its members were unhomed, its wood, and whether the old
// homes carry it wood, and whether they are settlers, who leave for new land (their old head may give a portion: sim/terms endow).
type FoundOpts = {
  grain?: Record<string, number>;
  piles?: [number, number][];
  stakes?: boolean;
  text?: string | null;
  followers?: number[];
  unhomed?: boolean;
  wood?: number;
  carry?: boolean;
  settlers?: boolean;
};
// The old homes carry wood to new household hh up to ECON.startWood, each what it spares above its low mark, in whole trips: it is
// taken from their stores and lies as timber at their houses for the new household to fetch.
function carryWood(st: State, hh: Household, homes: Set<number>) {
  let laid = Stores.heldOf(hh, 'wood');
  for (const h of homes) {
    const old = st.households[h];
    if (islandOf(st.w, st.farmsteads[old.farmstead].house) !== islandOf(st.w, st.farmsteads[hh.farmstead].house))
      continue; // no hands to fetch it over the sea
    const trips = Math.floor(
      Math.min(ECON.startWood - laid, Stores.heldOf(old, 'wood') - MATCH.urgency.woodLow) / ECON.woodPerTrip,
    );
    if (!(trips > 0)) continue;
    Stores.take(st, old, 'wood', trips * ECON.woodPerTrip, 'start');
    Lying.leave(st, 'leftTimber', trips * TRAVEL.load, st.farmsteads[old.farmstead].house, {
      type: 'household',
      id: hh.id,
    });
    laid += trips * ECON.woodPerTrip;
  }
}
function foundHousehold(
  st: State,
  f: Farmstead,
  members: number[],
  holder: number,
  {
    grain = {},
    piles = [],
    stakes = false,
    text = null,
    followers = [],
    unhomed = false,
    wood = 0,
    carry = true,
    settlers = !carry,
  }: FoundOpts = {},
) {
  const hh = makeHousehold(st, st.households.length, f, [], holder);
  Stores.start(st, hh, grain);
  if (wood > 0) Stores.put(st, hh, 'wood', wood, 'plot');
  const homes = new Set(
    members
      .map((id: number) => st.pawns[id].household)
      .filter((h): h is number => h !== null && !st.households[h].dissolved),
  );
  if (carry) carryWood(st, hh, homes);
  const from = piles.map(([h, n]): [number, number] => [h, n]);
  if (stakes)
    for (const id of members) {
      const parts: Record<string, number> = {},
        piles = Stores.takeStakes(st, st.pawns[id], parts); // each part where it lies (VB-1696)
      if (!piles.length) continue;
      const n = piles.reduce((a, [, x]) => a + x, 0);
      Stores.put(st, hh, 'grain', n, { kind: 'provisions', pawn: id }, parts);
      from.push(...piles);
    }
  st.households.push(hh);
  makePlan(st, 'household', hh.id);
  farmTo(st, f, { type: 'household', id: hh.id }); // with the use of its fields split off to an heir (VB-034)
  M_sim_heirs.passEstate(st, f, hh); // what the household before left in its stores passes with the farm (VB-1697)
  for (const id of members) {
    if (unhomed && st.pawns[id].household === null) joinHousehold(st, hh, id);
    else {
      const args = { reason: settlers ? 'settle' : 'found', ...(text !== null ? { text } : {}) };
      issue(st, { actor: id, verb: 'move', target: hh.id, args, source: 'found' });
    }
    st.rigDirty.add(id);
  }
  for (const id of followers) setServant(st, id, true);
  if (from.length) emit(st, 'startLaid', { hh, piles: from }); // after the moves: settlers bear it on their way (sim/gifts layStart)
  emit(st, 'founded', { household: hh.id }); // its holder holds a place now, and so does the holder's spouse left behind (sim/wishes)
  refreshRoles(st);
  st.biomeDirty.add(f.house);
  st.visualDirty = true;
  return hh;
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    foundHousehold: { grain?: any; members?: any; piles?: any };
  }
}
// A restored farm gains its household; construction keeps plot/farm-specific steps in their owners.
register('foundHousehold', {
  name: 'Found a household',
  does: 'A restored farm gains its household.',
  check: (st: State, c) => {
    const f = st.farmsteads[c.target],
      a = c.args || {};
    if (!f || f.household !== null) return 'there is no empty farm';
    const p = onFarm(st, f.id); // the claimant's restoration (sim/farmclaims' claimOn reads the same plan)
    if (c.source !== 'debug' && !(p && p.holder.type === 'pawn' && p.holder.id === c.actor))
      return `pawn ${c.actor} has no claim on farm ${f.id}`;
    if (!Array.isArray(a.members) || !a.members.includes(c.actor) || new Set(a.members).size !== a.members.length) {
      return 'the household must include its holder and unique members';
    }
    for (const id of a.members) {
      const dead = notLivingWhy(st, id);
      if (dead) return dead;
    }
    if (a.piles !== undefined && !(Array.isArray(a.piles) && a.piles.every(([h, n]) => home(st, h) && n > 0)))
      return 'the provisions must be taken from households';
    return Stores.partsOk(a.grain) ? null : 'invalid provisions';
  },
  run: (st: State, c) =>
    foundHousehold(st, st.farmsteads[c.target], c.args.members, c.actor, {
      grain: c.args.grain,
      piles: c.args.piles || [],
    }),
});
// The village's office (VB-314; design.md, The alderman): who holds it, when (hours; the year, for a term by turns) and from which farm
// (the last turn's). The meeting chooses him and the office is vacated by `id` null (sim/meetings).
function setAlderman(st: State, v: Village, id: number | null, farm: number | null = null) {
  v.alderman = id;
  M_sim_graph.single(st, 'alderman', v.id, id);
  v.aldermanSince = id === null ? null : st.t;
  v.aldermanYear = id === null ? null : cal(st.t).year;
  if (farm !== null) v.aldermanFarm = farm;
}
export { foundHousehold, setAlderman };
