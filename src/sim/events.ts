// @sys sim/events [kernel]: the channel by which a lower layer's act reaches a higher one (target-v2 3.2): `emit` calls subscribers at once, by module name
import type { State } from '../types.ts';
import { atLoad } from './registry.ts';

// Code, never saved state: kind -> subscribers in the order of their owners' names, a module's own in the order it subscribed (VB-2123:
// never in load order); owners alongside. Closed with the registries (the first seed or load).
const subscribers = new Map<string, ((st: State, data: any) => void)[]>();
const owners = new Map<string, [number, string][]>();
// The data of each kind, declared by the module that emits it (`declare module './events.ts' { interface EventData { kind: {...} } }`),
// a kind several modules emit by the one whose record it is: emit and on accept only a declared kind.
export interface EventData {}
// A higher module subscribes at load: fn(st, data) runs where the lower module emits, and cannot veto (its return is not read). A command it
// issues and sees refused changes nothing further (target-v2 4.1, Workflows, rule 4). The subscribers run in the order of `rank` (0 if not
// given), then of their owners' names, then as each owner subscribed: a rank is given only where a subscriber must run before or after
// the others (sim/projectplans advances a plan first, which the others then read).
function on<K extends keyof EventData>(kind: K, owner: string, fn: (st: State, data: EventData[K]) => void, rank = 0) {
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
function emit<K extends keyof EventData>(st: State, kind: K, data: EventData[K]) {
  const list = subscribers.get(kind);
  if (list === undefined) return;
  for (let i = 0; i < list.length; i++) list[i](st, data);
}
export { on, emit };
