// @sys sim/rng [kernel]: seeded random streams as plain data (mulberry32), one per system, so systems do not reshuffle each other and saves can hold them
import type { State } from '../types.ts';
import * as VB from '../vb.ts';

// A stream is { s }: a 32-bit state. next() gives exactly the sequence of gen's mulberry32 closure started from the same state, and a stream
// copied with JSON continues identically. A test may set `fix` on a stream: next() then returns it without advancing (every chance comes up).
type Stream = { s: number; fix?: number };
function next(r: Stream): number {
  if (r.fix !== undefined) return r.fix;
  r.s = (r.s + 0x6d2b79f5) | 0;
  let t = Math.imul(r.s ^ (r.s >>> 15), 1 | r.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// a stream from a raw state, as mulberry32(a) starts from a
const fromState = (a: number): Stream => ({ s: a | 0 });
// a stream from a scenario's seed and a system's name (FNV-1a of the name, mixed with the seed)
function makeStream(seed: number, name: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return fromState(Math.imul(seed | 0, 0x9e3779b1) ^ h);
}
// The systems that draw, one stream each once seeding is over (Kim, 2 Nov: every system has its own source of randomness).
const SYSTEMS = [
  'work',
  'fields',
  'weather',
  'fences',
  'births',
  'deaths',
  'culture',
  'people',
  'society',
  'talk',
  'stories',
  'herds',
  'settle',
  'occasions',
  'traits',
  'forest',
  'deer',
  'plans',
  'gathering',
  'fair',
  'mishap',
  'making', // the grade of a made piece (sim/workmanship, VB-761)
  'breakage', // the life of a cooking pot put to use (sim/pottery, VB-2216)
  'hangings', // when a hanging is worn out (sim/hangings, VB-2280)
  'faith', // the season's drift of beliefs (sim/faith)
  'hardYears', // whether a year is hard (sim/weather WEATHER.hard): its own, so hard years on leave the other years' weather as drawn
  'disease', // the sicknesses that spread (sim/disease): drawn from only while they are on
];
// While a scenario is seeded, every system draws from its one seeding stream S, in the order it always has.
const seeding = (S: Stream) => Object.fromEntries([['seed', S], ...SYSTEMS.map((k) => [k, S])]);
// Once seeding is over: a stream of its own for each system, from the scenario's seed and the system's name, so a change to one system's
// draws does not reshuffle the others. The seeding stream is dropped.
function splitStreams(st: State, seed: number) {
  st.rng = Object.fromEntries(SYSTEMS.map((k) => [k, makeStream(seed, k)]));
}
// a draw function over a stream, for code that takes one (Culture, the generators)
const drawer = (r: Stream) => () => next(r);
// On load (sim/saves, VB-1945): a save from before a system's stream (VB-761's `making`) gets it from the seed and its name, as at seeding
function streamsLoaded(st: State, data: { seed: number }) {
  for (const k of SYSTEMS) if (!st.rng[k]) st.rng[k] = makeStream(data.seed, k);
}
VB.migration(110, streamsLoaded);
export { next, fromState, makeStream, drawer, SYSTEMS, seeding, splitStreams };
