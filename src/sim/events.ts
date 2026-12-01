// @sys sim/events [kernel]: the channel by which a lower layer's act reaches a higher one (target-v2 3.2): `emit` calls the subscribers at once, in load order
import type { State, Agent, Household } from '../types.ts';
import type { Cal } from './rules.ts';
import { atLoad } from './registry.ts';

// Code, never saved state: kind -> subscribers in the order they registered. Closed with the registries (the first seed or load).
const subscribers = new Map<string, ((st: State, data: any) => void)[]>();
// The data of the kinds most subscribed to; any other kind's data is not typed yet.
export type EventData = {
  planReviewed: { plan: any; c: Cal; why: string };
  died: { pawn: number };
  wed: { a: number; b: number };
  stepDone: { type: string; id: number | null; plan: any }; // id: a farm's household, null never in practice
  rehoused: { a: Agent; old: any; hh: Household; carry: any };
  newHead: { household: number };
};
type DataOf<K extends string> = K extends keyof EventData ? EventData[K] : any;
// A higher module subscribes at load: fn(st, data) runs where the lower module emits, and cannot veto (its return is not read). A command it
// issues and sees refused changes nothing further (target-v2 4.1, Workflows, rule 4).
function on<K extends string>(kind: K, fn: (st: State, data: DataOf<K>) => void) {
  atLoad();
  if (!subscribers.has(kind)) subscribers.set(kind, []);
  subscribers.get(kind).push(fn);
}
// Nothing allocated here beyond the caller's `data`.
function emit<K extends string>(st: State, kind: K, data: DataOf<K>) {
  const list = subscribers.get(kind);
  if (list === undefined) return;
  for (let i = 0; i < list.length; i++) list[i](st, data);
}
export { on, emit };
