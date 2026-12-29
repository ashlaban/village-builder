// @sys sim/rests [kernel]: a piece of a step's work that may rest part way, for a page to draw a frame (sim/clock advanceWithin)
// A long pass over households or pawns may be written as a generator that yields where it may rest: after one household's turn, never
// within it. What it does and in what order is the same however long it rests, since nothing else runs meanwhile. It is run whole by
// finish, or by the clock, which yields its rests on.
type Rests<T = void> = Generator<void, T, void>;
function finish<T>(steps: Rests<T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
export { finish };
export type { Rests };
