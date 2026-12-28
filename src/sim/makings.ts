// @sys sim/makings [material]: the makings (VB-678), the registry of what a head may begin through the verb `project` (sim/plans) beyond a field and
import type { State, Household, Farmstead, PlanStep } from '../types.ts';
import type { Cal } from './rules.ts';
import type { Prereq } from './decisions.ts';
import { atLoad, afterLoad, byName } from './registry.ts';
// a meadow: each declared at load by the module that carries it out (a boat by sim/drying, a cart by sim/carts, a tar pit by sim/tar, a
// barn and a farm for the heir by sim/projectmenu), as sim/kinds and sim/commands are; it holds no domain's rule and no state

// A making is {why(st, hh, f, args): why household hh, holding farm f, may not begin it now, or null (the verb's one check for every
// head, played or not); needs(st, hh, f, args): what it needs, each met or not, as data, which `why` puts in words (the workshops:
// sim/workshops; the rest give words alone so far); begin(st, hh, f, args): the project plan's record {steps, ...} for sim/plans to make,
// or null when begin itself has it begun (heirFarm, whose event begins the plot: sim/torp). sim/upgrade beginSteps asks begin for its
// steps alone, so one asked
// there returns a record and begins nothing; made(st, hh, f, plan): what its module does as the plan is made, optional (a farm's
// outbuilding founded, sim/facilities); small (a small construction, VB-1414); look (absent for a large project, which sim/projectmenu'
// menu offers): {from (the day of the year from which the head weighs it, once a year at its first review on or after it), want(st, hh,
// f, c): the args the head's rule begins it with, or null: what makes it possible and attractive to the head}; name: what it makes, in a
// word or two, where its key does not read so (a tar pit; a facility's is its kind's: sim/facilityrecords)}.
export type Making = {
  why(st: State, hh: Household, f: Farmstead, args?: any): string | null;
  needs?(st: State, hh: Household, f: Farmstead, args?: any): Prereq[];
  begin(st: State, hh: Household, f: Farmstead, args?: any): { steps: PlanStep[]; [k: string]: any } | null;
  made?(st: State, hh: Household, f: Farmstead, plan: any): void;
  small?: boolean;
  name?: string;
  look?: { from: number; want(st: State, hh: Household, f: Farmstead, c: Cal): any };
  what?: string;
};
const MAKINGS: Record<string, Making> = {}; // a row a key, declared at load
afterLoad('sim/makings', 0, () => byName(MAKINGS)); // in the order of the names, never the load order (VB-2123)
function declareMaking(what: string, M: Making) {
  atLoad();
  if (MAKINGS[what] || what === 'field' || what === 'meadow' || what === 'none')
    throw new Error('Duplicate making: ' + what);
  if (typeof M.why !== 'function' || typeof M.begin !== 'function')
    throw new Error(`Making ${what} needs why and begin`);
  if (M.look && !(Number.isInteger(M.look.from) && typeof M.look.want === 'function'))
    throw new Error(`Making ${what}: a look names from and want`);
  MAKINGS[what] = Object.freeze({ ...M, what });
}
// The making `what`, or null.
const makingOf = (what: string) => (typeof what === 'string' && Object.hasOwn(MAKINGS, what) ? MAKINGS[what] : null);
// The makings a head weighs on its own once a year (those with a look), in the order declared; the list is made at its first read,
// after load.
type Looker = Making & { what: string; look: NonNullable<Making['look']> };
let LOOKS: Looker[] | null = null;
const looks = (): Looker[] => LOOKS || (LOOKS = Object.values(MAKINGS).filter((M): M is Looker => !!M.look));
export { MAKINGS, declareMaking, makingOf, looks };
