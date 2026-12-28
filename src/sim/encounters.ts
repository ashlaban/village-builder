// @sys sim/encounters [social]: who meets whom (VB-521; design.md, Where pawns meet; target-v2, section 4.4): a table of encounter kinds, each saying
import type { State, Household, Agent, Occasion, OccasionKind } from '../types.ts';
import * as VB from '../vb.ts';
import { spotOn } from '../world/grid.ts';
import { ALE_EVENING, RITE, EVENING, GATHERING } from './rules.ts';
import { next as rnd } from './rng.ts';
import { SOCIAL } from './ties.ts';
//   who is present, whom a pawn may draw as a partner, how strangers mix and what is said to all; the talk round (sim/relations) asks it for
//   partners. Encounters read no plan and have only social effects.

const T = SOCIAL.talk;
// A grid of the pawns outdoors: cells (cell key to indexes into `out`) and the size of a cell in map units.
type Grid = { cells: Map<number, number[]>; size: number };
// The view outdoors makes of a talk hour (its comment says what each field is).
export type Near = {
  out: Agent[];
  cells: Map<number, number[]>;
  cellOf: (cx: number, cy: number) => number;
  size: number;
  herders: Grid & { list: number[] };
  calls: Map<number, Agent[]>;
  callAt: Map<number, number>;
  x: Float64Array;
  y: Float64Array;
};
// Scratch (derived, not state): seen[id] === look marks a pawn already drawn for the pawn whose partners are sought; lists, the cells read.
let seen = new Int32Array(1024),
  look = 0;
const lists: number[][] = [];
const fit = (n: number) => {
  if (seen.length < n) seen = new Int32Array(2 * n);
};
// Up to `sample` of the n pawns in the cell lists `lists` (indexes into `out`), drawn on the talk stream; all of them when there are at
// most sample + 1. Each drawn pawn not yet seen, not talking this hour (busy[id] === round) and passing ok(near, a, b, lim) goes into `found`.
function draw(
  st: State,
  a: Agent,
  near: Near,
  sample: number,
  n: number,
  busy: Int32Array,
  round: number,
  found: Agent[],
  ok: (near: Near, i: number, j: number, lim: number) => boolean,
  lim: number,
) {
  const out = near.out;
  const draws = n <= sample + 1 ? n : sample;
  for (let d = 0; d < draws; d++) {
    let k = draws === n ? d : Math.floor(rnd(st.rng.talk) * n),
      b: Agent | null = null;
    for (const l of lists) {
      if (k < l.length) {
        b = out[l[k]];
        break;
      }
      k -= l.length;
    }
    if (b === null) throw new Error('encounters: a drawn pawn is in no cell of the grid');
    if (seen[b.id] === look) continue;
    seen[b.id] = look;
    if (busy[b.id] !== round && ok(near, a.id, b.id, lim)) found.push(b);
  }
}
// Two pawns i and j by their places in `near` (placeOf's, VB-473: a walker where it has come to along its leg): face to face, within S
// in x and y; at calling distance, within R.
const within = (near: Near, i: number, j: number, S: number) =>
    Math.abs(near.x[i] - near.x[j]) < S && Math.abs(near.y[i] - near.y[j]) < S,
  calling = (near: Near, i: number, j: number, R: number) =>
    (near.x[i] - near.x[j]) ** 2 + (near.y[i] - near.y[j]) ** 2 < R * R;
// The cells of `grid` ({cells, size}) about a, into `lists`; their pawns counted.
function around(grid: Grid, near: Near, a: Agent) {
  const S = grid.size,
    cx = Math.floor(near.x[a.id] / S),
    cy = Math.floor(near.y[a.id] / S);
  let n = 0;
  lists.length = 0;
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const l = grid.cells.get(near.cellOf(cx + dx, cy + dy));
      if (l) {
        lists.push(l);
        n += l.length;
      }
    }
  return n;
}
// A herder at its herds: a pawn outdoors with a herding task in hand (VB-136; sim/grazing's kind 'herd').
const herding = (a: Agent) => !a.inside && !!a.job && a.job.kind === 'herd';
// A pawn at an occasion it has arrived at, and one standing at occasion o: it set out for it and has arrived (no path left to walk).
// A pawn inside its own household's house: indoors, and by that house's door (within a map radius of it; sim/agents' homeSpot, placeByDoor).
// One indoors at another house (moved at night, waiting there for its journey's first leg; VB-287) is not at home (VB-561).
function atHome(st: State, a: Agent) {
  if (!a.inside) return false;
  const hid = st.pawns[a.id].household,
    hh = hid === null ? undefined : st.households[hid];
  if (!hh) return false;
  const h = st.farmsteads[hh.farmstead].house;
  const [x, y] = spotOn('door', st.w, a, h);
  return Math.hypot(a.x - x, a.y - y) <= st.w.R + 12;
}
// The household a pawn sits with as a caller (design.md, Own time: a visit; VB-1559), or null: a rule sim/pastimes contributes at load,
// since it keeps the visit and loads after this module. Read once a talk hour for each pawn out of doors, in the pass `outdoors` makes.
let callerAt: (st: State, a: Agent) => number | null = () => null;
const callerRule = (fn: (st: State, a: Agent) => number | null) => {
  callerAt = fn;
};
const atOccasion = (a: Agent) => a.occasion !== null && a.path === null;
const standing = (st: State, a: Agent, o: Occasion) => a.occasion === o.id && a.path === null && st.pawns[a.id].alive;
const occasionOf = (st: State, id: number | null) => {
  for (const o of st.occasions) if (o.id === id) return o;
  return null;
};

// ---- the kinds (design.md, Where pawns meet): present(st, ...) says who is there; sample(st, a, near, busy, round, found) puts into
// `found` whom a may draw as a partner, and returns the kind's mix, a floor added to each partner's weight so that strangers are drawn;
// said, for a kind where something can be said to all present. House and outdoors are as built (VB-061, VB-127). ----
// The mix a kind of occasion may name in its own table (ENCOUNTERS.occasion.kinds): an ale evening, the rite, the gathering.
const OCCASION_MIX: Partial<Record<OccasionKind, { mix?: number }>> = {
  ale: ALE_EVENING,
  rite: RITE,
  evening: EVENING,
  gathering: GATHERING,
};
const ENCOUNTERS = {
  // the members inside a house, and its callers at the door (VB-1559): a pawn inside draws from its housemates inside and those who
  // sit at its door on a visit (one standing at an occasion is there, not at home); a caller draws from the members inside
  house: {
    present: (st: State, hh: Household, near: Near) =>
      hh.members
        .filter((m) => atHome(st, st.agents[m]))
        .concat(near ? (near.calls.get(hh.id) || []).map((c) => c.id) : []),
    sample(st: State, a: Agent, near: Near, busy: Int32Array, round: number, found: Agent[]) {
      const hid = st.pawns[a.id].household,
        hh = hid === null ? undefined : st.households[hid];
      if (hh) {
        inside(st, hh, a.id, busy, round, found);
        const l = near.calls.get(hh.id);
        if (l) for (const c of l) if (busy[c.id] !== round) found.push(c);
      }
      return ENCOUNTERS.house.mix;
    },
    mix: 0,
    said: null,
  },
  // those outdoors within `size` (30) map units in x and y, in cells of that size: up to T.sample drawn from the cells about the pawn
  outdoors: {
    size: 30,
    present: (st: State, near: Near) => near.out,
    sample(st: State, a: Agent, near: Near, busy: Int32Array, round: number, found: Agent[]) {
      const S = near.size;
      look++;
      seen[a.id] = look;
      draw(st, a, near, T.sample, around(near, near, a), busy, round, found, within, S);
      return ENCOUNTERS.outdoors.mix;
    },
    mix: 0,
    said: null,
  },
  // herders at their herds (Kim, 12 Nov, on VB-136's question 3: yes): a herder draws, besides those near it outdoors, up to `draws` of
  // the herders within `reach` map units, calling distance, kept in a second grid of that cell
  pasture: {
    reach: 120,
    draws: 8,
    present: (st: State, near: Near) => near.herders.list.map((n: number) => near.out[n]),
    sample(st: State, a: Agent, near: Near, busy: Int32Array, round: number, found: Agent[]) {
      const P = ENCOUNTERS.pasture;
      draw(st, a, near, P.draws, around(near.herders, near, a), busy, round, found, calling, P.reach);
      return P.mix;
    },
    mix: 0,
    said: null,
  },
  // those who came to an occasion (sim/occasions: st.occasions, agent.occasion), indoors or out: a pawn standing at one draws up to
  // `draws` of those standing there, weighed by familiarity and liking plus `mix`, so that people who did not know each other meet; a
  // kind of occasion may name its own mix in `kinds`
  occasion: {
    draws: 8,
    mix: 0.2,
    kinds: OCCASION_MIX, // their mix: 0.5 at an ale evening, 0.2 at the rite (VB-522)
    present: (st: State, id: number) => present(st, id),
    sample(st: State, a: Agent, near: Near, busy: Int32Array, round: number, found: Agent[]) {
      const O = ENCOUNTERS.occasion,
        o = occasionOf(st, a.occasion);
      if (!o) return O.mix;
      look++;
      seen[a.id] = look;
      const come = o.come,
        n = come.length,
        draws = n <= O.draws + 1 ? n : O.draws;
      for (let d = 0; d < draws; d++) {
        const b = st.agents[come[draws === n ? d : Math.floor(rnd(st.rng.talk) * n)]];
        if (seen[b.id] === look) continue;
        seen[b.id] = look;
        if (busy[b.id] !== round && standing(st, b, o)) found.push(b);
      }
      if (o.kind === 'gathering') capped(st, a.id, o, found); // VB-296
      const k = O.kinds[o.kind];
      return k && k.mix !== undefined ? k.mix : O.mix;
    },
    said: (st: State, id: number, by: number) => said(st, id, by),
  },
};

VB.counter(
  'gatherDrawn',
  'Partners drawn at a day of the gathering, read against the cap on new contacts (sim/encounters, VB-296)',
);
// New contacts at a day of the gathering (VB-296; design.md, The gathering: Customs drawn together): a pawn meets at most
// GATHERING.contacts it had no tie with, a day of the gathering (o.fresh[id], saved with the occasion, the day's count). `capped` takes out of
// `found` the strangers to pawn id once it or they have met their share (sim/occasions counts the contacts, at each 'talked').
// Reads and counts only the pawns present, at most O.draws a talk (rule 2).
function capped(st: State, id: number, o: Occasion, found: Agent[]) {
  const f = o.fresh,
    mine = f ? f[id] || 0 : 0,
    ties = st.pawns[id].ties;
  let k = 0;
  for (const b of found) {
    VB.count.gatherDrawn++;
    if (!ties.has(b.id) && (mine >= GATHERING.contacts || (f && (f[b.id] || 0) >= GATHERING.contacts))) continue;
    found[k++] = b;
  }
  found.length = k;
}
// The members of household hh at home, but pawn `but`, into `found`: not one standing at an occasion, nor one talking this hour.
function inside(st: State, hh: Household, but: number, busy: Int32Array, round: number, found: Agent[]) {
  for (const m of hh.members)
    if (m !== but && atHome(st, st.agents[m]) && !atOccasion(st.agents[m]) && busy[m] !== round)
      found.push(st.agents[m]);
}
// Those who came to occasion `id` and stand there now, in the order they set out; empty when it is over or unknown.
function present(st: State, id: number) {
  const o = occasionOf(st, id);
  return o ? o.come.filter((p) => standing(st, st.agents[p], o)) : [];
}
// The one door by which something is made known to all present at occasion `id` (VB-522's rite, VB-523's stories): those who hear what
// pawn `by` says there, everyone present but the speaker. It changes nothing itself; the caller makes it known to them.
function said(st: State, id: number, by: number) {
  return present(st, id).filter((p) => p !== by);
}

// Whom pawn a (an agent) could talk with this hour, into `found`, with the mix of the kind it meets in: at an occasion it stands at,
// those who came; inside, its housemates inside and its house's callers; outdoors, those near it, a herder also the herders within
// calling distance, and a caller also the members inside the house it calls at. Pawns talking already this hour (busy[id] === round)
// are left out.
function partners(st: State, a: Agent, near: Near, busy: Int32Array, round: number, found: Agent[]) {
  found.length = 0;
  fit(st.agents.length);
  if (atOccasion(a)) return ENCOUNTERS.occasion.sample(st, a, near, busy, round, found);
  if (a.inside) return atHome(st, a) ? ENCOUNTERS.house.sample(st, a, near, busy, round, found) : 0; // indoors elsewhere: nobody to draw (VB-561)
  const mix = ENCOUNTERS.outdoors.sample(st, a, near, busy, round, found);
  if (herding(a)) ENCOUNTERS.pasture.sample(st, a, near, busy, round, found); // seen carries over: no pawn drawn twice
  const h = near.callAt.get(a.id);
  if (h !== undefined) inside(st, st.households[h], a.id, busy, round, found); // those inside: none of them is out of doors
  return mix;
}

// The pawns outdoors in a talk hour, in cells of ENCOUNTERS.outdoors.size map units, and the herders among them in cells of the
// pasture's reach, filled in the same pass: {out (agents), cells (cell key to indexes into out), cellOf (cell x, y to key), size,
// herders: {cells, size, list (indexes into out)}, calls (household id to the callers sitting at its door, VB-1559), callAt (a caller's
// id to that household), x, y (each one's place, by pawn id, from `placeOf` (sim/agents, passed in by the
// clock: a walker is found along its leg; VB-473)}; derived, not state. x and y are scratch arrays reused by every call, read only
// until the next. (Moved from sim/society's outdoors, VB-521.)
const cellOf = (cx: number, cy: number) => cx * 65536 + cy;
let px = new Float64Array(0),
  py = new Float64Array(0);
function outdoors(st: State, placeOf: (st: State, a: Agent) => [number, number]): Near {
  const NEAR = ENCOUNTERS.outdoors.size,
    FAR = ENCOUNTERS.pasture.reach;
  const out: Agent[] = [],
    calls = new Map<number, Agent[]>(),
    callAt = new Map<number, number>();
  if (px.length < st.agents.length) {
    px = new Float64Array(2 * st.agents.length);
    py = new Float64Array(2 * st.agents.length);
  }
  const living = st.living;
  if (!living) throw new Error('outdoors: st.living is not built; the talk hour needs the living pawns listed');
  for (const id of living) {
    const a = st.agents[id];
    if (a.inside) continue;
    out.push(a);
    [px[id], py[id]] = placeOf(st, a);
    const h = callerAt(st, a);
    if (h !== null) {
      callAt.set(id, h);
      const l = calls.get(h);
      if (l) l.push(a);
      else calls.set(h, [a]);
    }
  }
  const cells = new Map<number, number[]>(),
    far = new Map<number, number[]>(),
    list: number[] = [];
  const put = (m: Map<number, number[]>, k: number, n: number) => {
    const l = m.get(k);
    if (l) l.push(n);
    else m.set(k, [n]);
  };
  out.forEach((a, n) => {
    put(cells, cellOf(Math.floor(px[a.id] / NEAR), Math.floor(py[a.id] / NEAR)), n);
    if (herding(a)) {
      list.push(n);
      put(far, cellOf(Math.floor(px[a.id] / FAR), Math.floor(py[a.id] / FAR)), n);
    }
  });
  return { out, cells, cellOf, size: NEAR, herders: { cells: far, size: FAR, list }, calls, callAt, x: px, y: py };
}
export { ENCOUNTERS, atHome, partners, outdoors, present, said, callerRule };
