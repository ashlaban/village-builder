// @sys sim/villagename [agency]: a village's standing and its renown (Kim, 27 Dec 2026): what a village is known for, by what its people have built, how
//   they keep their homes, whom it has among them, the gatherings it hosts and the food it sends out; and what takes from it
import type { State, Village } from '../types.ts';
import * as VB from '../vb.ts';
import { SEASON_DAYS, YEAR, YEAR_DAYS } from './rules.ts';
import { on } from './events.ts';
import { ofAge } from './ages.ts';
import { settlementIdOf } from './records.ts';
import * as Records from './facilityrecords.ts';
import * as Works from './works.ts';
import { hungryDaysOf } from './hunger.ts';
import { RISE, craftOf, renownOf, standingParts } from './society.ts';
import { villageRegard } from './regard.ts';

// @tunable NAME (VB-2375): what a village's standing is made of (Kim, 27 Dec 2026; the numbers Proposed), on a person's scale, where
// a point the page shows is 0.01. A church counts as WORKS.term by its size, the largest alone; `mill`, one standing; `bridges`, the most all
// its bridges give (each WORKS.term.bridge, wide or not); each by how it is kept, a church or a mill `stone` times as much in stone. The homes: the
// mean over its farms of what the house and its treasures give the holder, so that many farms alone give nothing. `known`, the share of the
// renown of its best-known adult; `craft`, of its best craftsman's standing. A gathering hosted: `guest` a village that came, `ale` a barrel
// poured, at most `host`, for `hostYears` from its end (till the next winter's end). Food given to farms of other villages: a sum in rations that
// halves in `aidHalf` years, `aid` x (1 -
// exp(-sum / aidScale)). Against it: `hungry` and `empty`, each times the share of its farms that hunger (`hungryDays` of a season, as sim/overview warns of)
// or stand empty (a ruin is no farm any more), and its holders' mean shame (rags, faith broken).
// Left out, measured or by choice: how many live there (the large build more as it is), the food in store (each farm's own), the gifts
// between neighbours (nearly the same everywhere).
const NAME = {
  mill: 0.1,
  bridges: 0.12,
  stone: 1.5,
  known: 0.25,
  craft: 0.15,
  guest: 0.02,
  ale: 0.007,
  host: 0.2,
  hostYears: 1.05,
  aid: 0.2,
  aidScale: 1000,
  aidHalf: 4,
  hungry: 0.1,
  hungryDays: 2,
  empty: 0.15,
};
// @state village.standing: its standing as last reckoned, as a season begins; absent before its first. village.renown: the long term of it, as a person's
//   (sim/society RISE: the same gain and fading), 0 or more; absent with it. village.aid: absent, or [the rations its farms gave to other
//   villages', the hour of the last], read with its half-life.
//   village.hosted: absent, or the last gathering it hosted: guests, the other villages whose people were there as it ended, ale, the barrels poured,
//   and t, the hour it ended. Written here only; the first two read through sim/regard villageRegard.
// @notstock village.standing: a name among the villages, no store of anything
declare module '../types.ts' {
  interface Village {
    standing?: number;
    renown?: number;
    aid?: [number, number];
    hosted?: { guests: number; ale: number; t: number };
  }
}
const FROM = [
  'church',
  'mill',
  'bridges',
  'homes',
  'known',
  'craft',
  'host',
  'aid',
  'hungry',
  'empty',
  'shame',
] as const;
type From = (typeof FROM)[number];
type Parts = Record<From, number>;
const NONE = Object.freeze(Object.fromEntries(FROM.map((k) => [k, 0]))) as Readonly<Parts>;
const BRIDGES = Object.keys(Works.WORKS.term).filter((k) => Works.isBridge(k));
// The most a source can give, where it has a bound
const MOST: Partial<Parts> = {
  church: Math.max(...Works.CHURCHES.map((k) => Works.WORKS.term[k])) * NAME.stone,
  mill: NAME.mill * NAME.stone,
  bridges: NAME.bridges,
  host: NAME.host,
  aid: NAME.aid,
};
VB.counter('villageNameWalk', 'Members read for the standing of their village, once a season each (sim/villagename)');
const aidNow = (st: State, v: Village) =>
  v.aid ? v.aid[0] * Math.pow(0.5, (st.t - v.aid[1]) / (NAME.aidHalf * YEAR)) : 0;
// What the standing village v has now is made of. It only reads.
function partsOf(st: State, v: Village): Parts {
  let farms = 0,
    empty = 0,
    hungry = 0,
    homes = 0,
    shame = 0,
    known = 0,
    craft = 0;
  // @reads farmstead.state: a ruin told from an empty farm, in the one walk of the village's farms
  for (const id of v.farmsteads) {
    const h = st.farmsteads[id].household,
      hh = h === null ? null : st.households[h];
    if (!hh || hh.dissolved) {
      if (st.farmsteads[id].state !== 'ruin') empty++; // a ruin is no farm any more
      continue;
    }
    farms++;
    if (hungryDaysOf(st, hh) >= NAME.hungryDays) hungry++;
    for (const m of hh.members) {
      VB.count.villageNameWalk++;
      const p = st.pawns[m];
      if (!p.alive || !ofAge(st, p)) continue;
      known = Math.max(known, renownOf(st, p));
      craft = Math.max(craft, craftOf(st, p));
      if (hh.holder !== m) continue;
      for (const [, n, from] of standingParts(st, p))
        if (from === 'house' || from === 'treasures') homes += n;
        else if (from === 'shame') shame += n;
    }
  }
  if (!farms) return { ...NONE }; // nobody lives there to be known for anything
  // the latest it hosted, till the next winter's have been held
  const hosted = v.hosted && st.t - v.hosted.t < NAME.hostYears * YEAR ? v.hosted : null;
  return {
    church: churchOf(st, v),
    mill: millOf(st, v),
    bridges: bridgesOf(st, v),
    homes: homes / farms,
    known: NAME.known * known,
    craft: NAME.craft * craft,
    host: hosted ? Math.min(NAME.host, NAME.guest * hosted.guests + NAME.ale * hosted.ale) : 0,
    aid: NAME.aid * (1 - Math.exp(-aidNow(st, v) / NAME.aidScale)),
    hungry: -NAME.hungry * (hungry / farms),
    empty: -NAME.empty * (empty / (farms + empty)),
    shame: shame / farms,
  };
}
// Its mill, its church (the largest) and its bridges, each by how it is kept
function millOf(st: State, v: Village) {
  let best = 0;
  for (const kind of ['mill', 'windmill'])
    for (const fac of Records.ofKind(st, kind))
      if (fac.built !== null && fac.owner?.type === 'village' && fac.owner.id === v.id)
        best = Math.max(best, NAME.mill * wallsOf(fac) * Records.soundness(st, fac));
  return best;
}
const givenTo = (st: State, v: Village, kind: string) =>
  Records.ofKind(st, kind).filter(
    (fac) => fac.built !== null && fac.replaced === undefined && !!fac.owner && Works.parishOf(st, fac) === v.id,
  );
function churchOf(st: State, v: Village) {
  let best = 0;
  for (const kind of Works.CHURCHES)
    for (const fac of givenTo(st, v, kind))
      best = Math.max(best, Works.WORKS.term[kind] * wallsOf(fac) * Records.soundness(st, fac));
  return best;
}
function bridgesOf(st: State, v: Village) {
  let sum = 0;
  for (const kind of BRIDGES)
    for (const fac of givenTo(st, v, kind)) sum += Works.WORKS.term.bridge * Records.soundness(st, fac);
  return Math.min(NAME.bridges, sum);
}
const wallsOf = (fac: { walls?: string }) => (fac.walls === 'stone' ? NAME.stone : 1);
const totalOf = (parts: Parts) => FROM.reduce((s, k) => s + parts[k], 0);
// A season's turn, as it begins (sim/clock, after the people's own): each village's standing reckoned, and a little of it turned into renown.
function reckonVillages(st: State) {
  const kept = Math.pow(0.5, SEASON_DAYS / (RISE.half * YEAR_DAYS));
  for (const v of st.villages) {
    v.standing = totalOf(partsOf(st, v));
    v.renown = Math.max(0, (v.renown ?? 0) * kept + RISE.gain * v.standing);
  }
}
// Food given across the way to a farm of another village (sim/exchange): its giver's village is known for it.
on('gift', 'sim/villagename', (st: State, e) => {
  if (!e.food) return;
  const from = settlementIdOf(st, st.pawns[e.giver]),
    to = settlementIdOf(st, st.pawns[e.receiver]);
  if (from === null || to === null || from === to) return;
  const v = st.villages[from];
  v.aid = [aidNow(st, v) + e.worth, st.t];
});
// A gathering has ended (sim/gathering): its host is known for it, by the villages that came.
on('gatheringEnds', 'sim/villagename', (st: State, e) => {
  const from = new Set(e.present.map((id) => settlementIdOf(st, st.pawns[id])));
  from.delete(e.host);
  from.delete(null);
  st.villages[e.host].hosted = { guests: from.size, ale: e.ale, t: st.t };
});
// ---- the page ----
// Village v's standing as the player reads it: now, by what it comes from, each with the most it can give (null: no bound); its renown, and what a season
// adds; and its place among the villages people live in, all by standing as last reckoned and renown: [place, of how many]. It only reads.
function villageNameOf(st: State, vid: number) {
  const v = st.villages[vid],
    parts = partsOf(st, v),
    total = totalOf(parts),
    mine = villageRegard(v),
    lived = st.villages.filter((u) => u.id === vid || u.farmsteads.some((f) => st.farmsteads[f].household !== null));
  return {
    total,
    from: FROM.map((k) => ({ k, v: parts[k], most: MOST[k] ?? null })),
    place: [1 + lived.filter((u) => u.id !== vid && villageRegard(u) > mine + 1e-9).length, lived.length] as [
      number,
      number,
    ],
    renown: { now: v.renown ?? 0, gain: RISE.gain * total },
  };
}
const PAGE = ['villageNameOf'] as const;
export { PAGE, NAME, partsOf, reckonVillages, villageNameOf };
