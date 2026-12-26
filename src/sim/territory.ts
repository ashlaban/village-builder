// @sys sim/territory [material]: the village's outland (utmark), claimed by need at the meetings and its own a year and a day later; borders settled by
import { fireUse } from './climate.ts';
import type { Claim, State, Village, World } from '../types.ts';
import { B, wooded } from '../world/biomes.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { customOf } from './customs.ts';
import { CLAIMS, YEAR, WOOD, SEASON_DAYS } from './rules.ts';
import { emit } from './events.ts';
import { bfs, hexSteps } from './hex.ts';
import { walkable } from './walking.ts';
import { log, practice } from './records.ts';
import * as CL from './claims.ts';
import * as Disputes from './disputes.ts';
import { toRef } from './party.ts';
import { lastingCairn } from '../world/landmarks.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    border: { loser: number; winner: number };
  }
}
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    wood: number[];
    hearths?: number;
  }
}
// custom and marked with cairns; land a household or village may take in; the village's wood, the area it cuts its firewood in (VB-326)
// @state village.wood: described with st.villages[] (sim/scenarios); written here
// @state village.hearths: the hearths the village's wood carries (hearthsCarried), absent until its wood is first reckoned; written here
// @notstock village.hearths: a reckoning of the wood (how many hearths it carries), not a good held

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/territory', {
  border: { group: 'land' },
  noWood: { keep: 'generation' },
});

// A border's outcome for one pair of villages, logged by afterBorders: tiles won (n), of them taken from the loser's land (took), the rule, the
// rules that would have let the loser win, and the gathering it was brought to (at; null at a meeting).
type Outcome = { n: number; took: number; rule: string; rules: string[]; at: number | null };
// A dispute a gathering hears (hearCase): the claim that wins, and the rule that settled it.
type Decision = { rule: string; win: Claim };
// A border case waiting for a gathering (st.borderCases): the tile, the parties' village ids, the holder's village id (-1 for none), and the
// meeting that left it.
type BorderCase = { t: number; villages: number[]; holder: number; since: number };
// A case a gathering hears (casesFor): its tile, its parties, and their claims, the oldest first.
type CaseClaims = { t: number; villages: number[]; claims: Claim[] };
const NO_OWNER = 'st.owner is not set: no tile has an owner until seedOwners (sim/ownership) has run';
// Land lies in three rings (claims review, docs/review-claims.md): the infield of houses, fields, meadows, greens and plots (owned and in use,
// st.used, or a green); the outland, village land not in use, held in common (its pasture, wood and land to take in); and wilderness, held by
// nobody. A village claims outland by need at its autumn meeting (landMeeting); a claim unopposed until the next meeting becomes its own.
// A tile a village may cut firewood on: forest, or open land the forest has grown into at half cover or more (VB-091, sim/spread's thick).
const woodland = (w: World, t: number) => wooded(w, t) || (w.treesMax[t] > 0 && w.trees[t] >= 0.5 * w.treesMax[t]);
// Land a village may hold as outland: not water, snow or a river's course.
const holdable = (w: World, t: number) => !w.water[t] && !w.river[t] && w.biome[t] !== B.TUNDRA;
const occupied = (st: State, v: Village) =>
  v.farmsteads.reduce((n, id) => n + (st.farmsteads[id].household !== null ? 1 : 0), 0);
const VILLAGE = (id: number) => toRef('village', id);
// Tile t is outland of village vid: its land, not in use and not its green.
const isOutland = (st: State, t: number, vid: number) => {
  if (!st.owner) throw new Error(NO_OWNER);
  return st.owner[t] === -vid - 1 && !st.used.has(t) && st.villages[vid].center !== t;
};
// Whether a household or plot of village vid may take tile t in: wilderness that nobody else claims, or vid's own outland that no household
// has staked; never another village's land or claims (Decided, 1 Nov). vid null: a new village's site, wilderness only.
function freeFor(st: State, t: number, vid: number | null) {
  if (!st.owner) throw new Error(NO_OWNER);
  const n = st.owner[t];
  if (n !== 0 && (vid === null || !isOutland(st, t, vid))) return false;
  const list = st.claims.get(t);
  if (list) for (const c of list) if (c.by.type !== 'village' || c.by.id !== vid) return false;
  return true;
}
// Per village: tiles of outland held, of them wooded, and outland claims pending. One pass over the map.
function tally(st: State) {
  if (!st.owner) throw new Error(NO_OWNER);
  const V = st.villages.length,
    held = new Int32Array(V),
    wood = new Int32Array(V),
    pending = new Int32Array(V),
    w = st.w;
  const greens = new Set(st.villages.map((v) => v.center));
  for (let t = 0; t < w.N; t++) {
    const n = st.owner[t];
    if (n >= 0 || st.used.has(t) || greens.has(t)) continue;
    held[-n - 1]++;
    if (wooded(w, t)) wood[-n - 1]++;
  }
  for (const list of st.claims.values())
    for (const c of list) if (c.by.type === 'village' && c.why === 'outland') pending[c.by.id]++;
  return { held, wood, pending };
}
const outlandOf = (st: State, v: Village) => {
  const out = [];
  for (let t = 0; t < st.w.N; t++) if (isOutland(st, t, v.id)) out.push(t);
  return out;
};
// ---- the meeting's claims ----
// The village whose outland tile t is, or -1: the holder a village's claim on a neighbour's outland presses (border pressure).
function holderOf(st: State, t: number) {
  if (!st.owner) throw new Error(NO_OWNER);
  const n = st.owner[t];
  return n < 0 && isOutland(st, t, -n - 1) ? -n - 1 : -1;
}
// Each village with an occupied farm claims free tiles within CLAIMS.outReach walking steps of its green, nearest first (first the tiles of
// its wood that lie outside its land, which count as need though its outland be enough), until its outland and pending claims reach
// CLAIMS.outPerFarm a farm. Villages take turns, one tile each, so none takes a contested strip first. A tile another village claims is
// claimed too only when it lies nearer this village's green.
// Border pressure (Kim, 2 Nov): a village still short once no free tile is left in reach may claim the outland of a neighbour that holds
// more outland a farm than it does (a village whose farms all stand empty, any), nearest first, at most CLAIMS.pressPerMeeting tiles a
// meeting, and not a tile a cairn gave the neighbour against it within CLAIMS.cairnYears (ever, where an erratic boulder beside it marks
// the border: world/landmarks lastingCairn). Disputes are settled at the next meeting
// (settleOutland, border). Returns the number of new claims.
// Whether a cairn set at game hour `set` on tile t still stands: within CLAIMS.cairnYears, or for good by an erratic boulder.
const standing = (st: State, set: number, t: number) => st.t - set < CLAIMS.cairnYears * YEAR || lastingCairn(st.w, t);
function claimOutland(st: State) {
  const owner = st.owner;
  if (!owner) throw new Error(NO_OWNER);
  const w = st.w,
    live = st.villages.filter((v) => occupied(st, v) > 0),
    { held, pending } = tally(st);
  const reach = new Map(live.map((v) => [v.id, bfs(w, v.center, CLAIMS.outReach, walkable(w)).dist]));
  const stepsFrom = (vid: number, t: number) => (reach.has(vid) ? (reach.get(vid)?.get(t) ?? Infinity) : Infinity);
  const perFarm = (vid: number) => {
    const n = occupied(st, st.villages[vid]);
    return n ? held[vid] / n : Infinity;
  };
  const queues = [];
  for (const v of live) {
    const need = CLAIMS.outPerFarm * occupied(st, v) - held[v.id] - pending[v.id];
    if (need <= 0 && !v.wood.some((t) => owner[t] === 0)) continue;
    const reachOf = reach.get(v.id);
    if (!reachOf) throw new Error(`village ${v.id} has no reach map`);
    const near = [...reachOf].filter(([t, d]) => d >= 1 && holdable(w, t)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const list = near.filter(([t]) => owner[t] === 0),
      press = near.filter(([t]) => {
        const u = holderOf(st, t);
        return u >= 0 && u !== v.id;
      });
    // the tiles of its wood outside its land come first, nearest first, and count as need (VB-326)
    const allot = new Set(v.wood),
      first = list.filter(([t]) => allot.has(t)),
      rest = list.filter(([t]) => !allot.has(t));
    const wanted = Math.max(need, first.length),
      order = first.concat(rest);
    queues.push({ v, list: order.concat(press), i: 0, need: wanted, free: order.length, pressed: 0 });
  }
  let made = 0,
    more = true;
  const mine = (t: number, vid: number) => CL.claimsOn(st, t).some((c) => c.by.type === 'village' && c.by.id === vid);
  while (more) {
    more = false;
    for (const q of queues) {
      if (q.need <= 0) continue;
      while (q.i < q.list.length) {
        const k = q.i++,
          [t, d] = q.list[k],
          others = CL.claimsOn(st, t);
        if (mine(t, q.v.id) || others.some((c) => c.by.type !== 'village')) continue;
        if (k < q.free) {
          // free land
          if (owner[t] !== 0 || others.some((c) => stepsFrom(c.by.id, t) <= d)) continue;
        } else {
          // a neighbour's outland, once no free tile is left
          const u = holderOf(st, t),
            cairn = st.cairns.get(t);
          if (q.pressed >= CLAIMS.pressPerMeeting) {
            q.i = q.list.length;
            break;
          }
          if (u < 0 || u === q.v.id || !(perFarm(u) > perFarm(q.v.id))) continue;
          if (cairn && (cairn.b === q.v.id || cairn.also?.includes(q.v.id)) && standing(st, cairn.t, t)) continue;
          q.pressed++;
        }
        CL.addClaim(st, t, VILLAGE(q.v.id), 'outland');
        q.need--;
        made++;
        more = true;
        break;
      }
    }
  }
  return made;
}
// ---- borders (VB-157): a tile two or more villages claim ----
// The rule that settles a dispute between villages: the Disputed claims practice they share; if they differ, their culture's custom; across
// cultures, the first claim.
function borderRule(st: State, vids: number[]): string {
  const rules = new Set(vids.map((v) => practice(st, v).dispute));
  if (rules.size === 1) return [...rules][0];
  const env = st.cenv,
    cults = new Set(vids.map((v: number) => env.settlements[v].culture));
  if (cults.size > 1) return 'first';
  return customOf(st, 'dispute', [...cults][0]);
}
// The winning claim of a disputed tile; the tile gets a cairn. `claims` may start with the holder's right to its outland (a realised claim
// older than any other). Unless `quiet` (a scenario's old borders), the result is noted in `out` (a Map of 'winner,loser' to {n tiles, took
// (tiles the winner took from the loser's land), rule, rules (that would have let the loser win)}) for the log, the grudges and grievances.
function border(
  st: State,
  t: number,
  claims: Claim[],
  quiet: boolean,
  out: Map<string, Outcome>,
  holder: number | null = null,
  decide: Decision | null = null,
  at: number | null = null,
) {
  const ids = claims.map((c: Claim) => c.by.id),
    rule = decide ? decide.rule : borderRule(st, ids),
    win = decide ? decide.win : Disputes.settle(st, claims, rule, {});
  const lost = claims.filter((c) => c !== win),
    [b, ...also] = lost.map((c) => c.by.id);
  if (lost.length) st.cairns.set(t, { a: win.by.id, b, t: st.t, ...(also.length ? { also } : null) });
  for (const c of lost) {
    if (quiet) continue;
    const k = `${win.by.id},${c.by.id}`,
      o = out.get(k) || { n: 0, took: 0, rule, rules: Disputes.rulesFor(st, claims, c, {}), at };
    o.n++;
    if (holder === c.by.id) o.took++;
    out.set(k, o);
  }
  return win;
}
// After a meeting's disputes: one log line for each pair of villages; each holder of the losing village remembers each holder of the winning
// one ("Took our land"); the losing village's households lean towards the rules that would have let it win (sim/claims, sim/society).
const RULE_WORD: Record<string, string> = {
  first: 'by the first claim',
  strongest: 'by the strongest claim',
  kin: 'by the first claim, none being kin',
  meeting: 'by the voices at the meeting',
};
function afterBorders(st: State, out: Map<string, Outcome>) {
  const homes = (vid: number) =>
    st.villages[vid].farmsteads
      .map((id) => st.farmsteads[id].household)
      .filter((h) => h !== null)
      .map((h) => st.households[h]);
  for (const [k, o] of out) {
    const [a, b] = k.split(',').map(Number),
      A = st.villages[a].name,
      Bn = st.villages[b].name,
      tiles = (n: number) => `${n} tile${n > 1 ? 's' : ''}`;
    const what = o.took
      ? `${A} takes ${tiles(o.took)} of ${Bn}'s outland${o.n > o.took ? ` and keeps ${o.n - o.took} more` : ''}`
      : `${A} keeps ${tiles(o.n)}`;
    const place =
      o.at === null || o.at === undefined
        ? `${A} and ${Bn} meet over their border, and set cairns`
        : `${A} and ${Bn} bring their border to the gathering at ${st.villages[o.at].name}, where the holders of the other villages set cairns`;
    log(st, `${place}: ${what}, ${RULE_WORD[o.rule]}.`, {
      kind: 'border',
      village: a,
      n: o.took,
    });
    for (const hb of homes(b)) {
      if (o.rules.length) hb.grievance = { rules: o.rules, until: st.t + CLAIMS.grievanceYears * YEAR };
      for (const ha of homes(a)) {
        if (st.pawns[hb.holder].alive && st.pawns[ha.holder].alive)
          emit(st, 'border', { loser: hb.holder, winner: ha.holder });
      }
    }
  }
}
// ---- borders at the gathering (VB-297) ----
// @state st.borderCases: absent until the first, else the tiles two or more villages of one gathering claim, which wait for it:
//   [{t (the tile), villages[] (the parties' ids, ascending: the claimants, and the holder of the outland pressed), holder (its holder's
//   village id, or -1), since (the meeting that left it)}]; the claims themselves stay in st.claims. Written by settleOutland, which
//   leaves a case, and hearCase, which settles it; a case whose villages no longer share a gathering is settled at the meeting as before.
// @notstock st.borderCases: cases waiting for a hearing (plain data, not an amount)
const caseOn = (st: State, t: number) =>
  st.borderCases ? st.borderCases.find((c: BorderCase) => c.t === t) : undefined;
function dropCase(st: State, t: number) {
  if (!st.borderCases) return;
  const i = st.borderCases.findIndex((c: BorderCase) => c.t === t);
  if (i >= 0) st.borderCases.splice(i, 1);
}
// The gathering village v goes to this winter (its host's id), read from the village's choice (sim/gathering writes it), else null.
const hostOf = (st: State, v: number) => {
  const g = st.villages[v].gathering;
  return g && g.host !== null && g.host !== undefined ? g.host : null;
};
// Whether the villages all go to one gathering that stands (a host, as sim/gathering's district reads it)
function sameGathering(st: State, vids: number[]) {
  const h = hostOf(st, vids[0]);
  return (
    h !== null &&
    vids.every((v) => hostOf(st, v) === h && st.villages[v].gathering?.year === st.villages[h].gathering?.year)
  );
}
// The claims of case c, the oldest first, or [] when the tile has gone to another use (the case is then dropped, its claims too): the
// holder's right (older than any claim) when it has a farm in use, then the claims of the villages.
function claimsOfCase(st: State, c: BorderCase) {
  if (!st.owner) throw new Error(NO_OWNER);
  const t = c.t,
    n = st.owner[t],
    u = n < 0 && isOutland(st, t, -n - 1) ? -n - 1 : -1;
  const list = (st.claims.get(t) || []).filter(
    (x) => x.by.type === 'village' && x.why === 'outland' && c.villages.includes(x.by.id),
  );
  if (u !== c.holder) {
    dropCase(st, t); // the holder has changed: the claims are settled at the next meeting as they stand
    return [];
  }
  if ((n !== 0 && u < 0) || (st.claims.get(t) || []).some((x) => x.by.type !== 'village' || x.why !== 'outland')) {
    for (const x of list) CL.dropClaim(st, t, x.by);
    dropCase(st, t);
    return [];
  }
  const right = {
    by: VILLAGE(u),
    state: 'realised',
    why: 'outland',
    since: -Infinity,
    renewed: st.t,
    seq: 0,
    until: null,
  };
  const all = u >= 0 && occupied(st, st.villages[u]) ? [right, ...list] : list;
  if (all.length < 2) {
    for (const x of list) CL.dropClaim(st, t, x.by);
    dropCase(st, t);
    if (all.length === 1 && all[0].by.id !== u) CL.realise(st, t, all[0].by); // free ground, or a holder with nobody left to defend it
    return [];
  }
  return [...all].sort((a, b) => a.seq - b.seq);
}
// The cases waiting that the gathering of host h (its district: villages) may hear: [{t, claims}]
function casesFor(st: State, villages: number[]): CaseClaims[] {
  const out: CaseClaims[] = [];
  const cases: BorderCase[] = st.borderCases || [];
  for (const c of [...cases]) {
    if (!c.villages.every((v) => villages.includes(v))) continue;
    const claims = claimsOfCase(st, c);
    if (claims.length) out.push({ t: c.t, villages: c.villages, claims });
  }
  return out;
}
// The gathering at host `at` has decided case k: {win (a claim of k.claims), rule}; the tile gets its cairn and its winner's claim is
// realised as at a meeting; the log, the grudges and the grievances follow (afterBorders). Returns nothing.
function hearCase(st: State, k: CaseClaims, decide: { rule: string | null; win: Claim }, at: number | null) {
  if (decide.rule === null) throw new Error(`no dispute rule settles the case at tile ${k.t}`);
  const out = new Map<string, Outcome>(),
    u = st.borderCases.find((c: BorderCase) => c.t === k.t).holder;
  const win = border(st, k.t, k.claims, false, out, u, { rule: decide.rule, win: decide.win }, at);
  for (const x of k.claims) if (x.since !== -Infinity) CL.dropClaim(st, k.t, x.by);
  if (win.by.id !== u) CL.realise(st, k.t, win.by);
  dropCase(st, k.t);
  afterBorders(st, out);
}
// Outland claims made at an earlier meeting (or all of them, `now`, when a scenario seeds the land of villages that have stood a while): a
// tile still free becomes its claimant's, or the winner's when villages dispute it (border; quietly at the start). A claim on a neighbour's
// outland is a dispute with the holder, whose right is the oldest claim (a village with no occupied farm has nobody to defend it). A tile
// taken into use meanwhile, or staked by a household, drops the claims.
function settleOutland(st: State, now = false) {
  if (!st.owner) throw new Error(NO_OWNER);
  const due: [number, Claim[], boolean][] = [],
    out = new Map();
  for (const [t, list] of st.claims) {
    const vs = list.filter(
      (c) => c.by.type === 'village' && c.why === 'outland' && (now || st.t - c.since >= YEAR / 2),
    );
    if (vs.length) due.push([t, vs, list.length > vs.length]);
  }
  for (const [t, vs, staked] of due) {
    const n = st.owner[t],
      u = n < 0 && isOutland(st, t, -n - 1) ? -n - 1 : -1;
    if ((n !== 0 && u < 0) || staked) {
      for (const c of vs) CL.dropClaim(st, t, c.by);
      dropCase(st, t);
      continue;
    }
    // villages of one gathering do not settle it at their meetings: the case waits, as data, for the gathering (VB-297)
    const parties = [...new Set(vs.map((c) => c.by.id).concat(u >= 0 && occupied(st, st.villages[u]) ? [u] : []))];
    if (!now && parties.length > 1 && sameGathering(st, parties)) {
      parties.sort((a, b) => a - b);
      const k = caseOn(st, t);
      if (k) Object.assign(k, { villages: parties });
      else (st.borderCases || (st.borderCases = [])).push({ t, villages: parties, holder: u, since: st.t });
      continue;
    }
    dropCase(st, t);
    let win;
    if (u >= 0) {
      // border pressure: the holder's right against the claims
      const right = {
        by: VILLAGE(u),
        state: 'realised',
        why: 'outland',
        since: -Infinity,
        renewed: st.t,
        seq: 0,
        until: null,
      };
      const all = occupied(st, st.villages[u]) ? [right, ...vs] : vs;
      win = all.length === 1 ? all[0] : border(st, t, all, now, out, u);
    } else win = vs.length === 1 ? vs[0] : border(st, t, vs, now, out);
    for (const c of vs) CL.dropClaim(st, t, c.by);
    if (win.by.id !== u) CL.realise(st, t, win.by);
  }
  afterBorders(st, out);
}
// ---- the village's wood (VB-326) ----
// A village cuts its firewood in an allotted area, v.wood: WOOD.perHousehold wooded tiles for each live household, at least WOOD.least and
// at most WOOD.cap; the nearest within WOOD.reach walking steps of its centre, first those of its own land, then forest no other village
// holds or claims (freeFor), never a tile in use (house, field, meadow, plot), a green, or another village's wood. Where reach holds too
// few, the rest lies beyond it, up to WOOD.far, own land first and nearest first; those trips cost the longer walk (VB-421). Reckoned at
// the autumn meeting (landMeeting), when a farm is founded in the village, and when a tile of it is cut bare or built on (woodTaken);
// never daily. One bounded search (the tiles within WOOD.reach) a call, and a second (within WOOD.far) when the first finds too few.
// When no forest lies within WOOD.far, the nearest free forest beyond it, up to WOOD.beyond, a long day's walk (Kim, 11 Dec: a village
// whose wood has run out fells farther off rather than freeze). Empty when none lies within WOOD.beyond.
const woodSize = (st: State, v: Village) =>
  Math.min(WOOD.cap, Math.max(WOOD.least, WOOD.perHousehold * occupied(st, v)));
function reckonWood(st: State, v: Village) {
  const owner = st.owner;
  if (!owner) throw new Error(NO_OWNER);
  const w = st.w,
    size = woodSize(st, v),
    others = new Set(),
    near = (a: number[], b: number[]) => a[1] - b[1] || a[0] - b[0];
  for (const u of st.villages) if (u !== v && u.wood) for (const t of u.wood) others.add(t);
  const nearest = nearestGreen(st, v);
  // the wooded tiles v may cut, more than `from` and at most `reach` steps away: its own land's first, then free forest nearer its green
  // than any other's (`any`: beyond the day's walk, any free forest), nearest first
  const search = (from: number, reach: number, any = false) => {
    const own: number[][] = [],
      free: number[][] = [];
    for (const [t, d] of bfs(w, v.center, reach, walkable(w)).dist) {
      if (d <= from || !woodland(w, t) || w.trees[t] <= 0 || st.used.has(t) || others.has(t) || !freeFor(st, t, v.id))
        continue;
      if (owner[t] === -v.id - 1) own.push([t, d]);
      else if (any || nearest(t)) free.push([t, d]);
    }
    return own.sort(near).concat(free.sort(near));
  };
  let list = search(-1, WOOD.reach);
  if (list.length < size) list = list.concat(search(WOOD.reach, WOOD.far));
  if (!list.length) list = search(WOOD.far, WOOD.beyond, true);
  const wood = list.slice(0, size).map(([t]) => t);
  v.hearths = hearthsCarried(st, v, others, nearest);
  if (st.landDirty) for (const t of new Set([...(v.wood || []), ...wood])) st.landDirty.add(t);
  v.wood = wood;
  return wood;
}
// Whether free tile t lies nearer village v's green than any other lived-in village's, as the crow flies (ties to the lower id): the
// forest of no village's land that v's wood may take within the day's walk, so that two villages never both grow on one forest.
function nearestGreen(st: State, v: Village) {
  const w = st.w,
    rivals = st.villages.filter((u) => u !== v && occupied(st, u) > 0);
  return (t: number) => {
    const d = hexSteps(w, v.center, t);
    return rivals.every((u) => {
      const e = hexSteps(w, u.center, t);
      return e > d || (e === d && u.id > v.id);
    });
  };
}
// The hearths village v's wood carries (Kim, 11 Dec 2026: a new hearth only while the wood carries one more): the trees the woodland
// reckonWood may give it within WOOD.far regrow in a year (a tile's treesMax over WOOD.regrow; whatever the cap), over the trees one
// hearth burns in a year (sim/climate fireUse at its green, a day through the seasons, a tree a ECON.woodPerTrip): its own land's, and free forest nearer its
// green than another's (`nearest`), none in another village's wood (`others`). Reckoned with its wood; one bounded search within WOOD.far.
function hearthsCarried(st: State, v: Village, others: Set<unknown>, nearest: (t: number) => boolean) {
  const w = st.w,
    owner = st.owner!,
    E = st.ECON,
    burn = (fireUse(w, v.center).reduce((a, b) => a + b, 0) * SEASON_DAYS) / E.woodPerTrip;
  let grow = 0;
  for (const [t] of bfs(w, v.center, WOOD.far, walkable(w)).dist)
    if (
      w.treesMax[t] > 0 &&
      woodland(w, t) &&
      !st.used.has(t) &&
      !others.has(t) &&
      freeFor(st, t, v.id) &&
      (owner[t] === -v.id - 1 || nearest(t))
    )
      grow += w.treesMax[t] / WOOD.regrow;
  return Math.floor((WOOD.carry * grow) / burn);
}
// Why village v has no wood for another hearth, or null (a heir's torp, a plot, settlers joining it, an empty farm taken up: Kim, 11
// Dec 2026): its households, with `coming` more on the way, are as many as its wood carries (v.hearths). A daughter village on new land
// reckons its own wood.
function hearthWhy(st: State, v: Village, coming = 0) {
  if (!WOOD.hearths || v.hearths === undefined || occupied(st, v) + coming < v.hearths) return null;
  return `${v.name}'s wood can warm no more households (${occupied(st, v) + coming} of ${v.hearths})`;
}
// Tile t was cut bare, or built on: each village whose wood held it reckons its wood again.
function woodTaken(st: State, t: number) {
  for (const v of st.villages) if (v.wood && v.wood.includes(t)) reckonWood(st, v);
}
// Why village v may not cut on tile t, or null (VB-1653: a tile the player chooses to fell on): the tiles reckonWood may give its wood,
// whatever its size: woodland with trees standing, not in use, no other village's wood, its own land or free forest (freeFor), within
// WOOD.far walking steps of its centre (WOOD.beyond when its wood is empty, as reckonWood reaches). A tile of its wood now is one. One
// bounded search a call: a player's act, never daily.
function woodWhy(st: State, v: Village, t: number) {
  const w = st.w;
  if (!Number.isInteger(t) || t < 0 || t >= w.biome.length) return `there is no tile ${t}`;
  if (!woodland(w, t) || !(w.trees[t] > 0)) return `no trees stand at ${t}`;
  if (v.wood && v.wood.includes(t)) return null;
  if (st.used.has(t)) return `the land at ${t} is in use`;
  for (const u of st.villages)
    if (u !== v && u.wood && u.wood.includes(t)) return `the trees at ${t} are ${u.name}'s wood`;
  if (!freeFor(st, t, v.id)) return `the trees at ${t} are not ${v.name}'s to fell`;
  if (!bfs(w, v.center, v.wood && v.wood.length ? WOOD.far : WOOD.beyond, walkable(w)).dist.has(t))
    return `the trees at ${t} are beyond a day's walk of ${v.name}`;
  return null;
}
// The village whose wood holds tile t, or null (for the tile panel).
const woodOf = (st: State, t: number) => st.villages.find((v) => v.wood && v.wood.includes(t)) || null;
// ---- the meeting, and the start ----
// At each autumn meeting, after the customs: last year's claims are settled, then new ones made, and each village reckons its wood; one
// with households and no forest in reach has none, and the log says so: its houses are cold (VB-327).
function landMeeting(st: State) {
  settleOutland(st);
  claimOutland(st);
  for (const v of st.villages) {
    if (!reckonWood(st, v).length && occupied(st, v)) {
      log(st, `${v.name} has no wood within a day's walk to cut: its houses are cold.`, {
        kind: 'noWood',
        village: v.id,
      });
    }
  }
}
// A scenario's villages: those that have stood a while (populous, heirs) hold their outland already; newcomers (the founders) claim theirs
// on arrival, and it is theirs at the first meeting.
function seedOutland(st: State, settled: boolean) {
  claimOutland(st);
  if (settled) settleOutland(st, true);
  for (const v of st.villages) reckonWood(st, v);
}
const X_PAGE = ['woodOf'] as const;
export {
  X_PAGE as PAGE,
  isOutland,
  freeFor,
  hearthWhy,
  outlandOf,
  tally,
  claimOutland,
  settleOutland,
  casesFor,
  hearCase,
  borderRule,
  reckonWood,
  woodTaken,
  woodWhy,
  woodOf,
  landMeeting,
  seedOutland,
  occupied,
};
