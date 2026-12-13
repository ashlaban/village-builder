// @sys sim/events [kernel]: the channel by which a lower layer's act reaches a higher one (target-v2 3.2): `emit` calls subscribers at once, by module name
import type { State, Agent, Household, Farmstead, Village, Field, Obligation, ProjectPlan, Stay } from '../types.ts';
import type { Cal } from './rules.ts';
import { atLoad } from './registry.ts';

// Code, never saved state: kind -> subscribers in the order of their owners' names, a module's own in the order it subscribed (VB-2123:
// never in load order); owners alongside. Closed with the registries (the first seed or load).
const subscribers = new Map<string, ((st: State, data: any) => void)[]>();
const owners = new Map<string, [number, string][]>();
// The data of the kinds most subscribed to; any other kind's data is not typed yet.
export type EventData = {
  fieldHoed: { household: number };
  died: { pawn: number };
  wed: { a: number; b: number };
  stepDone: { type: string; id: number | null; plan: any }; // id: a farm's household, null never in practice
  rehoused: { a: Agent; old: any; hh: Household; carry: any };
  newHead: { household: number };
  yielded: { pawn: number; kind: string; farm: number | null; good: string | null; n: number };
  workdayCalled: { v: Village; actor: number; days: number; day: number };
  windowMissed: { farm: Farmstead; field: any; kind: string; why: string };
  stayedAway: { holder: number; came: any };
  placeBorn: { a: Agent; mother: number; hh: Household };
  memorialRaised: { heir: number; farm: number };
  houseMoved: { f: Farmstead; from: number; walk: any };
  centreMoved: { v: Village }; // a village's centre moved (sim/green): its way out is chosen again (sim/grazing)
  helped: { helpers: number[]; household: number; farm: Farmstead | null; hours: number };
  goodwillBooked: { creditor: any; debtor: any };
  farmReclaimed: { household: number; pawn: number };
  faithBroken: { by: number; creditor: number; worth: number };
  bullLent: { borrower: number; lender: number };
  borderLost: { loser: number; winner: number };
  alePoured: { host: number; household: number; barrels: number; present: any };
  tieChanged: { follower: number; lord: number | null | undefined };
  lyingSpoilt: { owner: any; good: string; n: number };
  hayStart: { household: number; n: number };
  packShort: { stay: Stay; need: number; give: (rations: number) => void }; // a pack short of the day's meal (sim/away; sim/journeys' carry)
  storeShort: { type: string; id: number; good: string };
  workDay: { pawns: number[] };
  timberHome: { household: number; tile: number; loads: number };
  keyPlanned: { household: number; key: string };
  targetsLowered: { plan: any; c: Cal };
  seasonJudged: { hh: Household; c: Cal };
  projectHanded: { plan: any; type: string; id: number };
  planDropped: { plan: any; text?: string; at?: any };
  plotReleased: { plan: ProjectPlan };
  plotPassed: { plot: any };
  plotCleared: { plot: any };
  cutBare: { tile: number };
  visited: { pawn: number; village: number };
  askRefused: { asker: number; by: number };
  conceivedCourting: { woman: number; man: number };
  courting: { man: number; woman: number };
  goodTalk: { a: number; b: number; oa: number; ob: number };
  keepShort: { pawn: number; household: number };
  heirLeaves: { household: number };
  householdEnds: { household: number };
  founded: { household: number };
  tiesRenormalised: { pawn: number };
  dayGiven: { pawn: number };
  holderYear: { pawn: number };
  leftDay: { pawn: number; why?: string }; // why: the stay's, when a stay opened (sim/away open)
  fellIll: { pawn: number };
  planAsks: { household: number | null };
  quarrelled: { a: number; b: number };
  matchRefused: { by: number; side: number };
  projectGivenUp: { plan: ProjectPlan | null; text?: string | null; at?: any };
  rightLost: { type: string; id: number; tile: number; told?: boolean; text?: string; at?: any };
  claimTaken: { loser: number; taker: number };
  gatheringSetOut: { pawn: number; household: number | null; until: number };
  giftGiven: { giver: number; receiver: number; worth: number };
  heirFarm: { village: number; heir: number; by: number };
  torpRoofed: { plan: ProjectPlan };
  headTookProject: { hh: Household };
  dayUndone: { hh: Household; urgency: number; hours: number; c: Cal };
  plotGranted: { village: number; pawn: number; site: { house: number } | null };
  spoke: { by: number; heard: number[] };
  born: { child: number; mother: number; father: number | null };
};
type DataOf<K extends string> = K extends keyof EventData ? EventData[K] : any;
// A higher module subscribes at load: fn(st, data) runs where the lower module emits, and cannot veto (its return is not read). A command it
// issues and sees refused changes nothing further (target-v2 4.1, Workflows, rule 4). The subscribers run in the order of `rank` (0 if not
// given), then of their owners' names, then as each owner subscribed: a rank is given only where a subscriber must run before or after
// the others (sim/projectplans advances a plan first, which the others then read).
function on<K extends string>(kind: K, owner: string, fn: (st: State, data: DataOf<K>) => void, rank = 0) {
  atLoad();
  if (typeof owner !== 'string' || typeof fn !== 'function') throw new Error(`sim/events: on('${kind}', owner, fn)`);
  let list = subscribers.get(kind),
    by = owners.get(kind);
  if (list === undefined || by === undefined) {
    list = [];
    by = [];
    subscribers.set(kind, list);
    owners.set(kind, by);
  }
  const after = (o: [number, string]) => o[0] > rank || (o[0] === rank && o[1] > owner);
  let i = by.length;
  while (i > 0 && after(by[i - 1])) i--;
  list.splice(i, 0, fn);
  by.splice(i, 0, [rank, owner]);
}
// Nothing allocated here beyond the caller's `data`.
function emit<K extends string>(st: State, kind: K, data: DataOf<K>) {
  const list = subscribers.get(kind);
  if (list === undefined) return;
  for (let i = 0; i < list.length; i++) list[i](st, data);
}
export { on, emit };
