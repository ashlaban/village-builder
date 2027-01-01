// @sys sim/saves: saving and loading a run (VB-074): the state as JSON-compatible data, with shared objects, Maps, Sets and typed arrays kept
import type { State, World } from '../types.ts';
import * as VB from '../vb.ts';
import { seal } from './registry.ts';
import * as M_sim_water from './water.ts';
import { landmarks, relist, layNormal } from '../world/landmarks.ts';
import { rebuildLiving } from './records.ts';
import * as M_sim_climate from './climate.ts';
import { LISTS, formed } from './forms.ts';
import type { Kind } from './forms.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';

// ---- encoding a graph of plain data ----
// encode(v) gives JSON-compatible data; decode(encode(v)) is a deep copy of v with the same sharing: an object reached twice comes back as
// one object. An object reached more than once carries "$id" where it first appears (in the order of a depth-first walk) and is "$ref"
// after. Maps are {"$map": [[k, v], ...]}, Sets {"$set": [...]}, typed arrays {"$ta": type, "b64": bytes}, arrays shared or not plain
// arrays; NaN, Infinity, -Infinity, -0 and undefined are {"$num": ...} and {"$undef": 1}; a key starting with "$" gets one more "$".
// Any other kind of object (a function, a class instance) is an error: the state is plain data (VB-073).
// A typed array's constructor, as encode writes and decode makes one.
type TypedCtor = {
  new (buffer: ArrayBufferLike, offset: number, length: number): ArrayBufferView;
  BYTES_PER_ELEMENT: number;
};
const TYPED: Record<string, TypedCtor> = {
  Float32Array,
  Float64Array,
  Int8Array,
  Int16Array,
  Int32Array,
  Uint8Array,
  Uint16Array,
  Uint32Array,
  Uint8ClampedArray,
};
const isPlain = (v: object) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
// Node's Buffer, where it runs (tools and tests); the browser has none and goes by btoa and atob.
declare const Buffer:
  | {
      from(
        a: ArrayBufferLike | string,
        b?: number | string,
        c?: number,
      ): Uint8Array & { toString(enc: string): string };
    }
  | undefined;
function bytesToB64(bytes: Uint8Array) {
  if (typeof Buffer !== 'undefined')
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  // the browser's own, where it has it: in a fraction of the time
  const own = (bytes as Uint8Array & { toBase64?: () => string }).toBase64;
  if (own) return own.call(bytes);
  let s = '';
  // apply, not a spread, which goes through an iterator a byte and takes several times as long; it takes a typed array as it is
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  return btoa(s);
}
function b64ToBytes(b64: string) {
  if (typeof Buffer !== 'undefined') {
    const b = Buffer.from(b64, 'base64');
    return new Uint8Array(b.buffer, b.byteOffset, b.length).slice();
  }
  const s = atob(b64),
    out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
// VB-226: what JSON already writes as it is (a plain object or array, not shared, of finite numbers, strings, booleans, null and such
// objects, with no key starting with "$") is returned as it is, not copied: the save shares those parts with the state, so it is
// written out (JSON.stringify) before the state changes. A Map is {"$kv": [k, v, k, v, ...]} (format 2; "$map" is still read).
const UNDEF = Object.freeze({ $undef: 1 });
// pack: a Map of an object to {as, data}; the object is written as {"$as": as, "v": data} and decode(..., revive) makes it again with
// revive[as](data). The object and what it holds are not walked: they must be reached from nowhere else.
// A value JSON writes as it is: a string, a boolean or a finite number other than -0 (null is checked apart).
const asIs = (x: unknown) =>
  typeof x === 'string' ||
  typeof x === 'boolean' ||
  (typeof x === 'number' && x === x && x !== Infinity && x !== -Infinity && (x !== 0 || 1 / x > 0));
// How encode's error spells a step of the path to a value: by its kind (an array index, a key, a Map's key or value, a Set's place).
const SPELL = [
  (x: unknown) => `[${x}]`,
  (x: unknown) => `.${x}`,
  (x: unknown) => `<key ${x}>`,
  (x: unknown) => `.get(${x})`,
  (x: unknown) => `{${x}}`,
];
// What pack holds for an object: its name to revive it by (REVIVE) and its data.
type Packed = { as: string; data: unknown };
const REACH_REST = 2000; // objects between two rests
// Pass 1 of encode: which objects are reached more than once. count holds 1, 2... for an object reached once, twice...; a packed object starts
// at -1 and goes down (-2 reached once, -3 or less shared), so neither pass looks it up in pack.
function* reached(root: unknown, pack: Map<unknown, Packed> | null): Rests<Map<unknown, number>> {
  const count = new Map<unknown, number>(),
    stack: unknown[] = [root];
  let n = 0;
  if (pack) for (const o of pack.keys()) count.set(o, -1);
  while (stack.length) {
    if (++n % REACH_REST === 0) yield;
    const v = stack.pop(),
      c = count.get(v);
    if (c !== undefined) {
      count.set(v, c < 0 ? c - 1 : c + 1);
      continue;
    }
    count.set(v, 1);
    if (ArrayBuffer.isView(v)) continue;
    if (v instanceof Map) {
      for (const [k, x] of v) {
        if (k !== null && typeof k === 'object') stack.push(k);
        if (x !== null && typeof x === 'object') stack.push(x);
      }
    } else if (v instanceof Set) {
      for (const x of v) if (x !== null && typeof x === 'object') stack.push(x);
    } else if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        const x = v[i];
        if (x !== null && typeof x === 'object') stack.push(x);
      }
    } else if (v !== null && typeof v === 'object')
      for (const x of Object.values(v)) if (x !== null && typeof x === 'object') stack.push(x);
  }
  return count;
}
// forms: the records with a form in memory (sim/forms), whose empty fields are left out.
// It gives enc, which writes a value out, the path enc keeps, and bare, whether nothing is said of an object but what it holds:
// reached once, not packed and no record with a form. count: what `reached` found.
function encoder(
  count: Map<unknown, number>,
  stop: Set<unknown> | null,
  pack: Map<unknown, Packed> | null,
  forms: Set<unknown> | null,
) {
  // pass 2: write it out; the path to the value being written is kept as (kind, key) pairs and spelled out only for an error
  const ids = new Map<unknown, number>(),
    path: unknown[] = [];
  const where = () => {
    let s = 'st';
    for (let i = 0; i < path.length; i += 2) s += SPELL[Number(path[i])](path[i + 1]);
    return s;
  };
  const tagged = (id: number, o: object) => (id < 0 ? o : { $id: id, ...o });
  const enc = (v: unknown): unknown => {
    if (v === null || asIs(v)) return v;
    if (typeof v === 'number')
      return Number.isNaN(v)
        ? { $num: 'NaN' }
        : !Number.isFinite(v)
          ? { $num: v > 0 ? 'Infinity' : '-Infinity' }
          : { $num: '-0' };
    if (v === undefined) return UNDEF;
    if (typeof v !== 'object') throw new Error(`save: a ${typeof v} at ${where()}`);
    if (stop && stop.has(v)) throw new Error(`save: ${where()} reaches an object that is not saved with the state`);
    const c = count.get(v) ?? 0,
      shared = c > 1 || c < -2;
    if (shared && ids.has(v)) return { $ref: ids.get(v) };
    const id = shared ? ids.size : -1;
    if (shared) ids.set(v, id);
    if (c < 0) {
      const p = pack?.get(v);
      if (p === undefined) throw new Error(`save: ${where()} is packed with nothing`);
      return tagged(id, { $as: p.as, v: enc(p.data) });
    }
    if (ArrayBuffer.isView(v)) {
      const type = v.constructor.name;
      if (TYPED[type] !== v.constructor) throw new Error(`save: a ${type} at ${where()}`);
      return tagged(id, { $ta: type, b64: bytesToB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) });
    }
    if (v instanceof Map) {
      const a: unknown[] = [];
      let i = 0;
      for (const [k, x] of v) {
        path.push(2, i++);
        a.push(enc(k));
        path[path.length - 2] = 3;
        path[path.length - 1] = k;
        a.push(enc(x));
        path.length -= 2;
      }
      return tagged(id, { $kv: a });
    }
    if (v instanceof Set) {
      const a: unknown[] = [];
      let i = 0;
      for (const x of v) {
        path.push(4, i++);
        a.push(enc(x));
        path.length -= 2;
      }
      return tagged(id, { $set: a });
    }
    if (Array.isArray(v)) {
      let a: unknown[] | null = null;
      for (let i = 0; i < v.length; i++) {
        const x = v[i];
        let e = x;
        if (!(x === null || asIs(x))) {
          if (i in v) {
            path.push(0, i);
            e = enc(x);
            path.length -= 2;
          } else e = UNDEF;
        }
        if (a !== null) a.push(e);
        else if (e !== x || e === UNDEF) {
          a = v.slice(0, i);
          a.push(e);
        }
      }
      return shared ? { $id: id, $arr: a || v } : a || v;
    }
    if (!isPlain(v)) throw new Error(`save: a ${v.constructor ? v.constructor.name : 'object'} at ${where()}`);
    const entries = forms?.has(v) ? Object.entries(v).filter((e) => e[1] !== undefined) : Object.entries(v);
    let o: Record<string, unknown> | null = shared ? { $id: id } : null;
    for (let j = 0; j < entries.length; j++) {
      const [k, x] = entries[j];
      let e = x;
      if (!(x === null || asIs(x))) {
        path.push(1, k);
        e = enc(x);
        path.length -= 2;
      }
      if (o === null) {
        if (e === x && k.charCodeAt(0) !== 36) continue;
        o = {};
        for (let q = 0; q < j; q++) o[entries[q][0]] = entries[q][1];
      }
      o[k.charCodeAt(0) === 36 ? '$' + k : k] = e;
    }
    return o === null ? v : o;
  };
  return { enc, path, bare: (v: object) => count.get(v) === 1 && !forms?.has(v) };
}
type Encoder = ReturnType<typeof encoder>;
const encode = (
  root: unknown,
  stop: Set<unknown> | null = null,
  pack: Map<unknown, Packed> | null = null,
  forms: Set<unknown> | null = null,
) => encoder(finish(reached(root, pack)), stop, pack, forms).enc(root);
// What enc gives of v, with rests (sim/rests): after each thing held by v, a list, a Map or a plain object, and by the plain objects in it
// down to `deep`. Any other value, and each thing in a list or a Map, is written in one go.
function* encSteps(v: unknown, deep: number, by: Encoder): Rests<unknown> {
  const { enc, path, bare } = by;
  if (!deep || v === null || typeof v !== 'object' || !bare(v)) return enc(v);
  const at = (kind: number, key: unknown, x: unknown) => {
    path.push(kind, key);
    const e = enc(x);
    path.length -= 2;
    return e;
  };
  if (v instanceof Map) {
    const a: unknown[] = [];
    for (const [k, x] of v) {
      a.push(at(2, a.length / 2, k), at(3, k, x));
      yield;
    }
    return { $kv: a };
  }
  if (Array.isArray(v)) {
    const a: unknown[] = [];
    for (let i = 0; i < v.length; i++) {
      a.push(i in v ? at(0, i, v[i]) : UNDEF);
      yield;
    }
    return a;
  }
  if (!isPlain(v)) return enc(v);
  const o: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    path.push(1, k);
    o[k.charCodeAt(0) === 36 ? '$' + k : k] = yield* encSteps(x, deep - 1, by);
    path.length -= 2;
    yield;
  }
  return o;
}
// A save's data as JSON reads it: plain values, arrays and objects (the tags above among them).
type Data = { seed: number; [key: string]: any };
// Like JSON.parse, what it returns is whatever was saved: any, for the caller to know.
// A typed array from its bytes.
function typedOf(d: Data) {
  const T = TYPED[d.$ta],
    bytes = b64ToBytes(d.b64);
  if (!T) throw new Error(`load: unknown typed array ${d.$ta}`);
  return new T(bytes.buffer, 0, bytes.byteLength / T.BYTES_PER_ELEMENT);
}
// The record to fill from data d: in its kind's form where it has one (forms, as decode's).
function blank(d: Data, forms: Map<unknown, Kind> | null): Record<string, unknown> {
  const kind = forms?.get(d) ?? forms?.get(d.$id);
  return kind ? formed(kind, {}) : {};
}
// forms: the kinds of the records with a form in memory (sim/forms), by their data, or their $id where it is reached first elsewhere.
function decode(
  data: Data | null,
  revive: Record<string, (data: unknown) => unknown> = {},
  forms: Map<unknown, Kind> | null = null,
): any {
  const byId: unknown[] = [];
  const dec = (d: Data | null): unknown => {
    if (d === null || typeof d !== 'object') return d;
    if (Array.isArray(d)) return d.map(dec);
    if ('$ref' in d) return byId[d.$ref];
    if ('$undef' in d) return undefined;
    if ('$num' in d) return d.$num === '-0' ? -0 : Number(d.$num);
    const keep = <T>(v: T): T => {
      if ('$id' in d) byId[d.$id] = v;
      return v;
    };
    if ('$ta' in d) return keep(typedOf(d));
    if ('$as' in d) {
      if (!Object.hasOwn(revive, d.$as)) throw new Error(`load: no way to make a packed ${d.$as}`);
      return keep(revive[d.$as](dec(d.v)));
    }
    if ('$kv' in d) {
      const m = keep(new Map<unknown, unknown>()),
        a = d.$kv;
      for (let i = 0; i < a.length; i += 2) {
        const key = dec(a[i]);
        m.set(key, dec(a[i + 1]));
      }
      return m;
    }
    if ('$map' in d) {
      const m = keep(new Map<unknown, unknown>());
      for (const [k, x] of d.$map) {
        const key = dec(k);
        m.set(key, dec(x));
      }
      return m;
    }
    if ('$set' in d) {
      const s = keep(new Set<unknown>());
      for (const x of d.$set) s.add(dec(x));
      return s;
    }
    if ('$arr' in d) {
      const a = keep<unknown[]>([]);
      for (const x of d.$arr) a.push(dec(x));
      return a;
    }
    const keys = Object.keys(d);
    if (!keys.some((k) => k[0] === '$')) {
      const o = blank(d, forms);
      for (const k of keys) o[k] = dec(d[k]);
      return o;
    }
    const own = keys.filter((k) => k !== '$id'),
      name = (k: string) => (k[0] === '$' ? k.slice(1) : k);
    const o = keep<Record<string, unknown>>(blank(d, forms));
    for (const k of own) o[name(k)] = dec(d[k]);
    return o;
  };
  return dec(data);
}
// ---- a run ----
// The tiles the simulation changes (grep writes to w. in src/sim): kept whole, one value a tile (the page recolours a world
// loaded onto, page/loader); dev, wear, worn, fish, fishDay, forage and forageYear are added to the world by seeding.
const WORLD: (keyof World)[] = [
  'trees',
  'treesMax',
  'stones',
  'biome',
  'dev',
  'wear',
  'worn',
  'foot',
  'footways',
  'fish',
  'fishDay',
  'forage',
  'forageYear',
];
// VB-1925: the deposits as laid (the editor's, the generator's springs); a save without them has the generator's
WORLD.push('deposit', 'vein', 'veinKind');
WORLD.push('depositLeft', 'depositFull', 'dugDay'); // VB-359: what has been dug (sim/dig); a save without them was never dug
WORLD.push('graze'); // VB-136: grazing pressure (sim/herds); a save without it was never grazed
WORLD.push('grass', 'grassAt'); // the grass standing and its day (sim/grazing); a save without them has the year's growth untouched
WORLD.push('fresh'); // VB-1582: the wells (sim/water); a save without it has the natural sources its world was generated with
WORLD.push('shut'); // VB-816: passage (sim/passage); a save without it has its fields closed at the next day's sweep
WORLD.push('gate', 'yard', 'court'); // VB-1951: the houses' gates and the yards laid by them (sim/entrances)
WORLD.push('tended'); // VB-091: the last work on a tile (sim/spread); a save without it has its front made anew
WORLD.push('broken'); // the tiles ever broken for a field (sim/fieldrec); a save without it has its fields' only
WORLD.push('soil', 'veg'); // the land's layers under its biome (world/terrain); a save without them has the generated ones
WORLD.push('landmark'); // the natural landmarks (world/landmarks); a save without them has the generated ones
WORLD.push('crossing'); // the bridges built (sim/works); a save without it has the generated fords
// The WORLD fields a world has as generated (gen), before any run: a save lacking one (an older save) keeps the generated one at load.
const GENERATED: (keyof World)[] = [
  'trees',
  'treesMax',
  'stones',
  'biome',
  'deposit',
  'vein',
  'veinKind',
  'depositLeft',
  'fresh',
  'soil',
  'veg',
  'landmark',
  'crossing',
];
// The world fields the simulation writes that a save does not keep, each made again at load or after it (VB-1691; tests/world-fields.js:
// a field written in src/sim is in WORLD or here, with how it is made again)
const WORLD_DERIVED: Partial<Record<keyof World, string>> = {
  freshWalk: 'sim/water layWalk, at load from the land as generated',
  ground: 'sim/walking, compiled again from the ground on first use',
  lakeSize: 'sim/fish, from the generated world, the same on every load',
  saltSprings: 'sim/saltpan, from the generated world, the same on every load',
  lat: "load, from the save's own lat",
};
// Format 2 (VB-226): Maps as "$kv", and each pawn's relationship records (pawn.rel) packed in one flat array, [other, band, the number
// of memories, then kind, v, t for each, ...]: they were two thirds of the objects a save walked.
// Format 3 (VB-259): the household's cooked store is hh.meals, no longer hh.rations; older saves are refused, as another build's.
// Since VB-240 a record has no band (pawn.bands holds them): its slot is written 0 and not read.
// Format 4 (VB-342): the same data, on another island: the generator's climate and rivers changed what a seed makes, and a save lies on
// its seed's island as generated (heights, rivers and moisture are not saved), so older saves are refused.
// Format 5 (VB-247): st.cenv holds no people (it was st.pawns); older saves are refused.
// Format 6 (VB-1751): a pawn's task has no phase (agent.phase is gone: its state is its leg and its hands), a journey's state is
// agent.journey and the walk home agent.homeward; a save holding a pawn mid-phase is another build's, and refused.
// Format 7 (VB-1752): every body's plan is a record of steps (plan.body, year, season, ahead; st.plans.pawns, stepSeq), a project's steps
// carry their ids and links and a task names its step; a save without them is another build's, and refused (no migration is written).
// Format 8 (VB-1745): a pawn's switch and queue are its controller's (pawn.control, st.controlled, st.queued), not st.player's; a save
// holding them in st.player is another build's, and refused (no migration is written).
// Format 9 (VB-1746): a pawn's plan is its controller's (pawn.control.plan), not st.player's, and st.player is the frame only (no
// `since`, no `plan`); a save holding st.player.plan is another build's, and refused (no migration is written).
// Format 10 (VB-1754): a pawn's own plan is steps of its plan record (st.plans.pawns: plan.ahead by author 'pawn', plan.lastTask),
// not its controller's (no pawn.control.plan); a save of format 9 is another build's, and refused (no migration is written).
// Format 11 (VB-1777): a task at a tile is a goal its kind's methods carry, {kind, site, ...} (sim/kinds GOALS), not {<chain>: tile}, and
// a command its plan fed is marked by its goal kind and site; a save of format 10 is another build's, and refused (no migration is written).
// Format 12 (VB-1763): a member's leave is its head's dated grant on the household's plan (plan.grants), not st.leaves; a save of
// format 11 is another build's, and refused (no migration is written).
// Format 13 (VB-1767): an outer levy (an obligation of kind `days`) has its terms, window, asked, named and worked, not `called`,
// and st.daysCalls is gone (the days named are on the records); a save of format 12 is another build's, and refused (no migration is
// written).
// Format 14: a household's and a village's standing plan holds every field from its making, empty (null) until first written; a save
// of format 13 is another build's, and refused (no migration is written).
// Format 15 (VB-2121): the sowing is a windowed kind, and st.plans.due names kinds by their index in WINDOWED; a save of format 14 would
// read each entry as another kind, and is refused (no migration is written).
// Format 16 (VB-2243): household.tools and toolHours are kept by tool; a save of format 15 is another build's, and refused.
// Format 17: a lent hand (st.handsToday.by) and a member's window on a task (agent.due) are records by name, and a gate's plan holds its
// side as gateSide; a save of format 16 is another build's, and refused.
// Format 18 (VB-2286): a lent hand names its work (st.handsToday.by: `work`, 'field', 'project' or 'daily'), not `project`; a save of before
// is another build's, and refused.
// Format 19: a field is ploughed and sown as one task (field.patches), with no stage between and no windowed sowing in st.plans.due; a
// save of format 18 is another build's, and refused.
// Format 20: no threshing: a household holds no sheaves (unthreshed), and pawn.skill and practice have no place for it; a save of format 19
// is another build's, and refused.
// Format 21: feeding the animals is no task: no household.fodderDay, and no fodder in st.plans.due, which names kinds by their index; a
// save of format 20 is another build's, and refused.
// A save of another build is loaded where the format is the same (Kim, 30 Dec 2026): give a new number whenever a save of before would not
// play on. Another land from the same seed needs none: the page refuses a save whose land differs (page/saves landSum).
const FORMAT = 21,
  READS = [21];
function packRel(rel: Map<number, { mem: Record<string, { v: number; t: number }> }>) {
  const a: (number | string)[] = [];
  for (const [j, r] of rel) {
    a.push(j, 0, 0);
    const at = a.length - 1;
    for (const kind in r.mem) {
      const m = r.mem[kind];
      a.push(kind, m.v, m.t);
      a[at] = Number(a[at]) + 1;
    }
  }
  return a;
}
function unpackRel(data: unknown) {
  if (!Array.isArray(data)) throw new Error('load: a packed relationship is not a list');
  const a: (number | string)[] = data;
  const rel = new Map();
  for (let i = 0; i < a.length;) {
    const j = a[i],
      n = Number(a[i + 2]),
      mem: Record<string, { v: number; t: number }> = {};
    i += 3;
    for (let q = 0; q < n; q++, i += 3) mem[a[i]] = { v: Number(a[i + 1]), t: Number(a[i + 2]) };
    rel.set(j, { mem });
  }
  return rel;
}
const REVIVE = { rel: unpackRel };
// ---- derived state (VB-239) ----
// The fields of st a save leaves out, each with what rebuilds it on load (null: left null, built where it is next used). One derivable
// field stays saved: st.pathCache, since a route searched again after a load may differ from the one cached, so a loaded run would
// leave the saved one.
const DERIVED: Record<string, ((st: State) => void) | null> = {
  living: rebuildLiving, // and liveHouseholds with it (sim/records)
  liveHouseholds: null,
  idx: null, // sim/records index, built at its first use
  graph: null, // sim/graph's index of live edges, built at its first use
  stepAt: null, // sim/agents loaded, at the end of a load
  jobsBy: rebuildJobsBy,
  lyingBy: null, // sim/lying, the piles by owner, built at its first use (VB-1775)
  routeKept: null, // sim/routes, built at its first use: a route kept aside is searched again after a load, and found the same (VB-1563)
  routeCosts: null,
  facilityIdx: null, // sim/facilities, by tile and by owner, built at its first use (VB-361)
  followers: null, // sim/followers, the followers by lord, built at its first use (VB-708)
};
// st.jobsBy from st.jobs: each owner's open jobs, in the order they were posted (sim/jobs post adds a job to both together)
function rebuildJobsBy(st: State) {
  st.jobsBy = new Map();
  for (const j of st.jobs.values()) {
    const k = `${j.owner.type}:${j.owner.id}`;
    let set = st.jobsBy.get(k);
    if (!set) st.jobsBy.set(k, (set = new Set()));
    set.add(j);
  }
}
// The records of a state, or of a save's (its lists there {$id, $arr} where shared), that have a form in memory (sim/forms), by kind.
const lists = (st: Record<string, any>): [Kind, unknown[]][] =>
  Object.entries(LISTS).map(([k, kind]) => [kind, st[k].$arr || st[k]]);
// A save: the format, what makes the world (scenario, seed, size), the tiles above and the whole state, with st.w as null in its place.
// It shares parts with the state (encode): write it out before the state changes. saveSteps rests on the way, for a page to draw frames
// (page/saves autosaveDue): a state that is played on meanwhile makes a save of two moments, to be thrown away.
function* saveSteps(st: State) {
  const w = st.w,
    state: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(st)) if (v !== undefined && !(k in DERIVED)) state[k] = k === 'w' ? null : v;
  const world: Record<string, unknown> = {};
  for (const k of WORLD) {
    if (w[k]) world[k] = yield* encSteps(w[k], 1, encoder(yield* reached(w[k], null), null, null, null));
    yield;
  }
  const pack = new Map<unknown, Packed>();
  for (const p of st.pawns) {
    if (p.rel instanceof Map) pack.set(p.rel, { as: 'rel', data: packRel(p.rel) });
    yield;
  }
  const forms = new Set(lists(st).flatMap((x) => x[1]));
  return {
    format: FORMAT,
    scenario: st.scenario,
    seed: w.seed,
    lat: w.lat, // VB-807: the climate, which the seed does not make
    cols: w.COLS,
    rows: w.ROWS,
    landmarks: landmarks(w).length > 0, // false: the world is raised again without them, its land the same (gen/landmarks lay)
    ...(w.made ? { made: w.made } : {}), // how the editor made its land, where it did: the page makes it so again
    world,
    state: yield* encSteps(state, 3, encoder(yield* reached(state, pack), new Set([w]), pack, forms)),
  };
}
const save = (st: State) => finish(saveSteps(st));
// ---- migrations (VB-1945) ----
// What a load fills in a field an older save lacks, or makes again from the land as loaded, is declared by the field's owner beside its
// code, VB.migration(at, fn) (src/vb.ts; `grep -rn "VB.migration(" src`); a load runs them all, fn(st, data), once the derived fields
// are rebuilt, in the order of `at`, never in load order. sim/saves writes no field of another owner but the saved ones it puts back.
const migrations = () => VB.MIGRATIONS.slice().sort((x, y) => x.at - y.at);
// A state from a save, on w: a world freshly generated from the save's seed and size.
function load(w: World, data: Data | null): State {
  if (!data || !READS.includes(data.format))
    throw new Error(`load: format ${data && data.format}, this build reads ${READS.join(' and ')}`);
  if (w.seed !== data.seed || w.COLS !== data.cols || w.ROWS !== data.rows) {
    throw new Error(
      `load: the save is of seed ${data.seed}, ${data.cols} by ${data.rows}; the world is seed ${w.seed}, ${w.COLS} by ${w.ROWS}`,
    );
  }
  seal();
  M_sim_water.layWalk(w); // VB-1581: before the saved fields are put back, so from the land as generated, as at seeding
  w.lat = typeof data.lat === 'number' ? data.lat : M_sim_climate.CLIMATE.worlds.middle; // a save before VB-807: the middle world
  const marks = w.landmark && w.landmark.slice(); // the landmarks as generated, or as an earlier save left them
  for (const k of WORLD) {
    // a field the save lacks and the generator does not make was made by a run later than the save: a world used since is cleared of it
    // (VB-1656: a save loads the same on a used world as on a fresh one); the generator's own stay as generated, for an older save
    if (!(k in data.world)) {
      if (!GENERATED.includes(k)) delete w[k]; // lint-allow: owner the saved world put back
      continue;
    }
    const a = decode(data.world[k]);
    if (
      w[k] &&
      ArrayBuffer.isView(a) &&
      w[k].constructor === a.constructor &&
      'length' in a &&
      w[k].length === a.length
    )
      w[k].set(a); // lint-allow: owner the saved world put back
    else Object.assign(w, { [k]: a }); // lint-allow: owner the saved world put back
  }
  relist(w);
  // @reads w.landmark: every tile's, against those before the load
  const moved = marks ? [...marks.keys()].filter((i) => marks[i] !== w.landmark[i]) : [];
  if (moved.length) layNormal(w, moved); // a spring the editor painted warms its ground, which no save keeps
  const forms = new Map<unknown, Kind>([[data.state, 'state']]);
  for (const [kind, xs] of lists(data.state)) for (const x of xs) forms.set((x as { $ref?: number }).$ref ?? x, kind);
  const st: State = decode(data.state, REVIVE, forms);
  st.w = w;
  for (const k in DERIVED) Object.assign(st, { [k]: null });
  for (const fn of Object.values(DERIVED)) if (fn) fn(st);
  for (const m of migrations()) m.fn(st, data);
  return st;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['save', 'saveSteps', 'load'] as const;
export {
  encode,
  decode,
  save,
  saveSteps,
  load,
  FORMAT,
  READS,
  DERIVED,
  WORLD,
  WORLD_DERIVED,
  GENERATED,
  X_PAGE as PAGE,
};
