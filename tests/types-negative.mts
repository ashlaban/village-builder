// Lines that must not compile (VB-382). Each is marked @ts-expect-error, so tests/types.js's tsc run fails if one ever compiles: a
// misspelt field of a household, a pawn or the state, and a field read as the wrong type. Never imported; checked only by tsc.
import type { Farmstead, Household, Pawn, State } from '../src/types.ts';
import { grainOf, put } from '../src/sim/stores.ts';
import { issue } from '../src/sim/commands.ts';
import { emit, on } from '../src/sim/events.ts';

export function misspelt(st: State, hh: Household, pawn: Pawn, farm: Farmstead): number {
  // @ts-expect-error a household has `grain`, not `grian`
  const a = hh.grian;
  // @ts-expect-error a pawn has `hunger`, not `hungr`
  const b = pawn.hungr;
  // @ts-expect-error the state's list is `pawns`
  const c = st.pawn;
  // @ts-expect-error a farmstead's name is a string
  const d: number = farm.name;
  return [a, b, c, d].length;
}

// VB-383: a farmstead is no holder of stores, and a pawn keeps no store of grain (its grain is its stake)
export function holders(st: State, farm: Farmstead, pawn: Pawn): number {
  // @ts-expect-error a farmstead holds nothing; its household does
  put(st, farm, 'wood', 1, 'gathered', undefined);
  // @ts-expect-error grainOf reads a household's or a village's store
  return grainOf(pawn, undefined);
}

// VB-383: a command's verb, source and argument names are checked
export function commands(st: State, pawn: Pawn): void {
  // @ts-expect-error there is no verb 'fel'
  issue(st, { actor: pawn.id, verb: 'fel', target: 0, source: 'pawn' });
  // @ts-expect-error a work command's call is `call`, not `cal`
  issue(st, { actor: pawn.id, verb: 'work', target: 'k', args: { cal: true }, source: 'planner' });
  // @ts-expect-error there is no source 'plan'
  issue(st, { actor: pawn.id, verb: 'work', target: 'k', source: 'plan' });
}

// A field's stage is one of the land year's (sim/fields, sim/landyear), and its keys are declared
export function fields(farm: Farmstead): number {
  const fd = farm.fields[0];
  // @ts-expect-error there is no stage 'plowd'
  fd.stage = 'plowd';
  // @ts-expect-error a field's sheaves are `held`
  return fd.sheaves;
}

// An event's kind and its data are declared by the module that emits it (sim/events EventData): a misspelt kind or wrong data fails
export function events(st: State): void {
  // @ts-expect-error there is no event 'dide'
  emit(st, 'dide', { pawn: 1 });
  // @ts-expect-error a death names its pawn by `pawn`
  emit(st, 'died', { who: 1 });
  // @ts-expect-error a subscriber reads only the fields declared
  on('died', 'tests', (_st, d) => d.cause);
}
