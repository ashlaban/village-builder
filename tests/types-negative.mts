// Lines that must not compile (VB-382). Each is marked @ts-expect-error, so tests/types.js's tsc run fails if one ever compiles: a
// misspelt field of a household, a pawn or the state, and a field read as the wrong type. Never imported; checked only by tsc.
import type { Farmstead, Household, Pawn, State } from '../src/types.ts';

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
