// @sys sim/grassclaims [agency]: a farm's claim on another's pasture, and the autumn meeting that settles it (Kim, 30 Dec 2026)
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SHOWN_DOY, YEAR_DAYS, cal } from './rules.ts';
import { doyOf } from './windows.ts';
import { SOCIAL } from './ties.ts';
import { hexSteps } from './hex.ts';
import { emit } from './events.ts';
import { landOf, layOver, reshapeGrazing, drawGrazing } from './grazing.ts';
import { answerOpinion } from './offers.ts';
import { opinionOf } from './relations.ts';
import { regard } from './regard.ts';
import { log, atHousehold, played } from './records.ts';
import type { Rests } from './rests.ts';
// A farm that takes a hex of another farm's pasture into its own claims it. Both herds graze it until the autumn meeting (Kim: "The autumn
// meeting decides"), where the heads of the farms take sides (Kim: "Each head backs the farm they like better. An even count leaves the land
// with the farm that had it"), each head's word weighing by its standing (Kim: "Standing also plays a role here"), as a voice in any dispute
// does (sim/regard). The loser leaves the land, remembers it, and may not claim it again for some years.
// Design: docs/design/08, Contested pastures (VB-2466).

declare module '../types.ts' {
  interface Household {
    /** the hexes it claims of other farms' pastures */
    grassClaims?: GrassClaim[];
    /** what a meeting gave another: not to be claimed again before the game day `until` */
    grassLost?: { until: number; tiles: number[] }[];
  }
}
// @state household.grassClaims: absent while it claims nothing. Each a claim on hexes of household `on`'s pastures since the game day `since`; it stands
//   only while both graze the hex (standing), and all end at the autumn meeting. Written here only.
// @state household.grassLost: absent, or what a meeting gave another of its land or claims, dropped once run out. Written here only.
// @notstock household.grassClaims: a claim on land, which hexes of whom and since when, no goods
// @notstock household.grassLost: a memory of a meeting's word, which hexes and until when, no goods
export interface GrassClaim {
  on: number;
  since: number;
  tiles: number[];
}
// The kinds of event it writes on the record (sim/eventkinds, VB-1946), named for the farm that had the land; the settling for the played one.
M_sim_eventkinds.eventKinds('sim/grassclaims', {
  pastureClaimed: { keep: 'generation', group: 'land', alert: { level: 'warning', icon: 'cow' } },
  pastureSettled: { keep: 'generation', group: 'land', alert: { level: 'info', icon: 'cow' } },
});
declare module './events.ts' {
  interface EventData {
    pastureLost: { loser: number; winner: number; tiles: number[] }; // the households
  }
}
// @tunable GRASSCLAIM (Proposed, starting values; no source): lean, how much better a head must think of one farm than of the other to take
// its side; years, before land a meeting gave another may be claimed again (told Kim, 30 Dec); and for a head that is not played: day, of the
// year, when it weighs a claim; nearer, the steps its pasture must come nearer on the average for it.
const GRASSCLAIM = { lean: 0.03, years: 3, day: 12, nearer: 1 };
VB.counter('grassClaims', "Claims made on hexes of another farm's pasture (sim/grassclaims)");
VB.counter(
  'grassHolders',
  "Farms walked to find who has each hex of pasture: once where a head draws or claims, and once a year for the farms' own claims (sim/grassclaims)",
);
VB.counter('grassClaimsWon', 'Claims on pasture the autumn meeting gave the claimant (sim/grassclaims)');
VB.counter('grassClaimsLost', 'Claims on pasture the autumn meeting left with the farm that had it (sim/grassclaims)');

const farmName = (st: State, hh: Household) => st.farmsteads[hh.farmstead].name;
const villageOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead].village;
const grazes = (hh: Household) => !hh.dissolved && hh.herds.length > 0;
// The hexes of claim c, of household hh, that both farms graze still
function standing(st: State, hh: Household, c: GrassClaim) {
  const on = st.households[c.on];
  if (!grazes(hh) || !grazes(on)) return [];
  const mine = new Set(landOf(hh)),
    its = new Set(landOf(on));
  return c.tiles.filter((t) => mine.has(t) && its.has(t));
}
const oldest = (a: { by: Household; claim: GrassClaim }, b: { by: Household; claim: GrassClaim }) =>
  a.claim.since - b.claim.since || a.by.id - b.by.id;
// The households that claim hexes of others, with their claims that stand, the oldest first. Where the farm a hex was claimed of has left it,
// it is that farm's which grazes it and claims it of nobody, else the oldest claimant's; the claims of the others go on against that farm, as
// they do against one a meeting gave it to (settlePastures).
function claimsNow(st: State) {
  const out: { by: Household; claim: GrassClaim }[] = [],
    left = new Map<number, { by: Household; since: number }[]>(); // the hexes grazed yet, but no more by the farm they are claimed of
  for (const id of st.liveHouseholds ?? []) {
    const by = st.households[id];
    if (!by.grassClaims || !grazes(by)) continue;
    const mine = new Set(landOf(by)),
      got = new Map<number, GrassClaim>();
    for (const c of by.grassClaims) {
      const tiles = standing(st, by, c),
        on = new Set(tiles);
      if (tiles.length) got.set(c.on, { ...c, tiles });
      for (const t of c.tiles)
        if (mine.has(t) && !on.has(t)) left.set(t, [...(left.get(t) ?? []), { by, since: c.since }]);
    }
    for (const claim of got.values()) out.push({ by, claim });
  }
  if (!left.size) return out.sort(oldest);
  const has = new Map<number, Household>(); // the farms that graze those hexes and claim them of nobody
  for (const id of st.liveHouseholds ?? []) {
    const o = st.households[id];
    if (!grazes(o)) continue;
    for (const t of landOf(o))
      if (left.has(t) && !has.has(t) && !o.grassClaims?.some((c) => c.tiles.includes(t))) has.set(t, o);
  }
  for (const [t, claimants] of left) {
    const eldest = claimants.reduce((a, b) =>
        b.since < a.since || (b.since === a.since && b.by.id < a.by.id) ? b : a,
      ),
      holder = has.get(t) ?? eldest.by;
    for (const { by: hh, since } of claimants) {
      if (hh === holder || out.some((c) => c.by === hh && c.claim.tiles.includes(t))) continue;
      const had = out.find((c) => c.by === hh && c.claim.on === holder.id);
      if (had) had.claim = { ...had.claim, since: Math.min(had.claim.since, since), tiles: [...had.claim.tiles, t] };
      else out.push({ by: hh, claim: { on: holder.id, since, tiles: [t] } });
    }
  }
  return out.sort(oldest);
}
// The household that has each hex farms (other than hh, if given) graze: of those that graze it, one that claims it of nobody
function holders(st: State, hh: Household | null = null) {
  const claimed = new Set<string>(),
    had = new Map<number, Household>();
  for (const { by, claim } of claimsNow(st)) for (const t of claim.tiles) claimed.add(`${by.id}:${t}`);
  for (const id of st.liveHouseholds ?? []) {
    const o = st.households[id];
    if (o === hh || !grazes(o)) continue;
    VB.count.grassHolders++;
    for (const t of landOf(o)) if (!had.has(t) && !claimed.has(`${id}:${t}`)) had.set(t, o);
  }
  return had;
}
// The game day before which household hh may not claim tile t again, or 0
const barredUntil = (hh: Household, t: number) =>
  Math.max(0, ...(hh.grassLost ?? []).filter((l) => l.tiles.includes(t)).map((l) => l.until));
// Of `tiles`, those household hh may not take into its pastures in the year `years` on of its plan, which begins as the shown year turns (sim/herdplan):
// another farm's, given it by a meeting not long ago
function barredTiles(st: State, hh: Household, tiles: number[], years = 0) {
  const c = cal(st.t),
    turn = (SHOWN_DOY - doyOf(c) + YEAR_DAYS) % YEAR_DAYS || YEAR_DAYS,
    day = c.day + (years ? turn + (years - 1) * YEAR_DAYS : 0),
    barred = tiles.filter((t) => barredUntil(hh, t) > day);
  if (!barred.length) return barred;
  const had = holders(st, hh);
  return barred.filter((t) => had.has(t));
}
// Household hh's claims as its pastures now lie over others': those that stand kept, the new ones made and told
function claimPastures(st: State, hh: Household) {
  if (!grazes(hh)) return;
  const day = cal(st.t).day,
    now = claimsNow(st),
    held = now.filter((c) => c.by === hh).map((c) => c.claim),
    // its claims that stand, and those let go
    was = [
      ...held,
      ...(hh.grassClaims ?? []).filter((c) => !held.some((h) => h.on === c.on)).map((c) => ({ ...c, tiles: [] })),
    ],
    mine = new Set(was.flatMap((c) => c.tiles)),
    // what others claim of it, it has itself
    its = new Set(now.flatMap(({ claim }) => (claim.on === hh.id ? claim.tiles : []))),
    had = holders(st, hh),
    fresh = new Map<number, number[]>();
  for (const t of landOf(hh)) {
    const o = had.get(t);
    if (o && !mine.has(t) && !its.has(t)) fresh.set(o.id, [...(fresh.get(o.id) ?? []), t]);
  }
  const claims = was.map((c) => ({ ...c, tiles: [...c.tiles, ...(fresh.get(c.on) ?? [])] })),
    made = [...fresh].filter(([on]) => !was.some((c) => c.on === on)).map(([on, tiles]) => ({ on, since: day, tiles })),
    // one let go today is kept, empty, so that drawn again it is not told again
    left = [...claims.filter((c) => c.tiles.length || c.since === day), ...made];
  hh.grassClaims = left.length ? left : undefined;
  for (const c of made) {
    VB.count.grassClaims++;
    const o = st.households[c.on];
    log(st, `${farmName(st, hh)} claims pasture that ${farmName(st, o)} grazes. The autumn meeting will settle it.`, {
      kind: 'pastureClaimed',
      pawn: hh.holder,
      other: o.holder,
      tile: c.tiles[0],
      ...atHousehold(st, o),
    });
  }
}
// The head's own drawing of its pastures (null: laid out by the rule), and the claims it makes (sim/herdplan)
function drawPastures(st: State, hh: Household, tiles: number[] | null) {
  drawGrazing(st, hh, tiles);
  claimPastures(st, hh);
}
// ---- the sides ----
// The heads of the farms of both villages, each {id, w (what its word weighs: its standing and renown)}, by the side it takes in household by's claim
// on what household on has: `by`, `on` or `none`; and whether the claimant would win.
export interface GrassSides {
  by: { id: number; w: number }[];
  on: { id: number; w: number }[];
  none: { id: number; w: number }[];
  won: boolean;
}
const weight = (side: { w: number }[]) => side.reduce((s, h) => s + h.w, 0);
function pastureSides(st: State, by: Household, on: Household): GrassSides {
  const out: GrassSides = { by: [], on: [], none: [], won: false },
    here = new Set([villageOf(st, by), villageOf(st, on)]);
  for (const id of st.liveHouseholds ?? []) {
    const hh = st.households[id],
      head = hh.holder;
    if (hh.dissolved || head === null || !st.pawns[head].alive || !here.has(villageOf(st, hh))) continue;
    let side: 'by' | 'on' | 'none' = hh === by ? 'by' : hh === on ? 'on' : 'none';
    if (side === 'none' && by.holder !== null && on.holder !== null) {
      const d = answerOpinion(st, head, by.holder) - answerOpinion(st, head, on.holder);
      if (Math.abs(d) > GRASSCLAIM.lean) side = d > 0 ? 'by' : 'on';
    }
    out[side].push({ id: head, w: Math.max(0, regard(st.pawns[head], 'dispute')) });
  }
  for (const k of ['by', 'on', 'none'] as const) out[k].sort((a, b) => b.w - a.w || a.id - b.id);
  out.won = weight(out.by) > weight(out.on) + 1e-9;
  return out;
}
// ---- the autumn meeting ----
// Every claim settled, the oldest first (sim/meetings, after the villages' own land). One against a farm that loses the hex here goes on against
// the winner.
function settlePastures(st: State) {
  const day = cal(st.t).day,
    open = claimsNow(st);
  for (let k = 0; k < open.length; k++) {
    const { by, claim } = open[k],
      tiles = standing(st, by, claim),
      on = st.households[claim.on];
    if (!tiles.length) continue;
    const { won } = pastureSides(st, by, on),
      [winner, loser] = won ? [by, on] : [on, by];
    if (won) {
      VB.count.grassClaimsWon++;
    } else {
      VB.count.grassClaimsLost++;
    }
    reshapeGrazing(loser, (land) => land.filter((t) => !tiles.includes(t)));
    st.households[loser.id].grassLost = [
      ...(loser.grassLost ?? []),
      { until: day + GRASSCLAIM.years * YEAR_DAYS, tiles },
    ];
    if (won)
      for (const o of open.slice(k + 1)) {
        const also = o.claim.on === on.id && o.by !== by ? o.claim.tiles.filter((t) => tiles.includes(t)) : [];
        if (also.length) open.push({ by: o.by, claim: { ...o.claim, on: by.id, tiles: also } });
      }
    log(
      st,
      won
        ? `The heads side with ${farmName(st, by)}: the pasture it claimed from ${farmName(st, on)} is its own.`
        : `The heads side with ${farmName(st, on)}: it keeps the pasture ${farmName(st, by)} claimed.`,
      {
        kind: 'pastureSettled',
        pawn: winner.holder,
        other: loser.holder,
        tile: tiles[0],
        ...atHousehold(st, played(st, by.holder) ? by : on),
      },
    );
    emit(st, 'pastureLost', { loser: loser.id, winner: winner.id, tiles });
  }
  for (const id of st.liveHouseholds ?? []) {
    const hh = st.households[id];
    if (hh.grassClaims) hh.grassClaims = undefined;
    if (!hh.grassLost) continue;
    const lost = hh.grassLost.filter((l) => l.until > day);
    hh.grassLost = lost.length ? lost : undefined;
  }
}
// ---- the other farms ----
// Once a year, the herds out: each head that is not played, and has no claim, weighs one on the neighbour that grazes most of the land it would
// have were it first. It claims where its pasture comes notably nearer, the neighbour is no friend, and as the heads stand now they would side with it.
// It may rest after each (sim/rests).
function* farmsClaim(st: State): Rests {
  let had = holders(st);
  for (const id of [...(st.liveHouseholds ?? [])]) {
    const hh = st.households[id];
    if (!landOf(hh).length || !grazes(hh) || hh.holder === null || played(st, hh.holder)) continue;
    if (hh.grassClaims) continue;
    const house = st.farmsteads[hh.farmstead].house,
      far = (tiles: number[]) => tiles.reduce((s, t) => s + hexSteps(st.w, house, t), 0) / Math.max(1, tiles.length),
      now = far(landOf(hh));
    if (now < 1 + GRASSCLAIM.nearer) continue;
    yield;
    const wish = layOver(st, hh, new Set(had.keys())),
      of = new Map<Household, number[]>();
    for (const t of wish) {
      const o = had.get(t);
      if (o && !landOf(hh).includes(t)) of.set(o, [...(of.get(o) ?? []), t]);
    }
    const best = [...of].sort((a, b) => b[1].length - a[1].length || a[0].id - b[0].id)[0];
    if (!best || best[0].holder === null) continue;
    const on = best[0],
      tiles = best[1].filter((t) => !(barredUntil(hh, t) > cal(st.t).day));
    if (!tiles.length || opinionOf(st, hh.holder, on.holder!) >= SOCIAL.friend) continue;
    const land = layOver(st, hh, new Set(tiles));
    if (now - far(land) < GRASSCLAIM.nearer) continue;
    if (!pastureSides(st, hh, on).won) continue;
    reshapeGrazing(hh, () => land);
    claimPastures(st, hh);
    had = holders(st);
  }
}
// ---- for the page ----
// The claims on hexes household hid grazes, its own and others' on it: {by, on, tiles, sides}
const grassClaims = (st: State, hid: number) =>
  claimsNow(st)
    .filter(({ by, claim }) => by.id === hid || claim.on === hid)
    .map(({ by, claim }) => ({
      by: by.id,
      on: claim.on,
      tiles: claim.tiles,
      sides: pastureSides(st, by, st.households[claim.on]),
    }));
const X_PAGE = ['grassClaims', 'barredTiles'] as const;
export {
  X_PAGE as PAGE,
  GRASSCLAIM,
  claimsNow,
  claimPastures,
  drawPastures,
  barredTiles,
  pastureSides,
  settlePastures,
  farmsClaim,
  grassClaims,
};
