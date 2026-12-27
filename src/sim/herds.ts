// @sys sim/herds [material]: households' cattle and sheep: the herds and their hay, breeding and ageing each spring, each scenario's herds (handing on:
import type { Beast, Herd, CattleHerd, Household, State, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { B } from '../world/biomes.ts';
import { heldOf, larderFood } from './stores.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, YEAR, YEAR_DAYS, SEASON_DAYS, TICKS, HERD, stalled } from './rules.ts';
import { emit } from './events.ts';
import { next as rnd } from './rng.ts';
import { bfs, hexSteps } from './hex.ts';
import { walkable } from './walking.ts';
import { log, atFarm } from './records.ts';
import * as M_sim_grazing from './grazing.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    bullLent: { borrower: number; lender: number };
    hayStart: { household: number; n: number };
  }
}
//   sim/droving)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/herds', {
  herdBirths: { keep: 'generation' },
  herdDeath: { keep: 'generation' },
});

// @state st.herds[]: {id, species 'cattle'|'sheep', household, home (tile where it grazes by the farm), head[] (cattle), ewes, rams, lambs
//   (sheep), lambed (ewes lambed this spring; VB-144),
//   cull[] ({id, head (cattle id) or sheep 'ewe'|'ram'|'lamb' and lot (how many, VB-1682), lean}: marked for slaughter), cullSeq, lean (stall days without
//   fodder since the count), unfed (stall days running without full hay) (sim/byre), herder (the pawn the herds are out with, from
//   taking them to pasture until it is home again, or null: by the farm; VB-136), herded (the game day a herder last took them out, -1
//   never; VB-136), milked (the game day its cows or ewes were last milked, absent before: sim/byre),
//   at (sim/droving: the farm it stands at, away from its household's),
//   fleece (sheep: the fleeces grown by the shearing day, absent once shorn at the fold; one left at the end of summer is shed and
//   counts for nothing, sim/grazing's unshorn; sim/byre, VB-679)}; id = index, never reused; a herd emptied by a
//   dissolved household is kept with household null (sim/herds), as is one left with nobody at its farm (herd.at; sim/droving)
//   head[]: {id, name, sex 'f'|'m', born (game hours), kind 'calf'|'heifer'|'cow'|'bull'|'steer'|'ox', calved (game year a cow last
//   calved, 1 first; absent before her first calf; VB-135)}
// @state st.headSeq: number; counter for the ids of cattle heads
// A household's herds are listed in hh.herds (herd ids); hh.goods.hay its hay in units (sim/stores), hh.larder its stored food (sim/larder).
const COWS = [
  'Stjärna',
  'Rosa',
  'Docka',
  'Gullros',
  'Blomma',
  'Lilja',
  'Svana',
  'Stolta',
  'Majros',
  'Dagros',
  'Fagerlin',
  'Silverhorn',
  'Gullhorn',
  'Krona',
  'Rödkulla',
  'Svärta',
  'Brokros',
  'Ljusa',
  'Smörblomma',
  'Hjärtros',
];
const BULLS = [
  'Brante',
  'Bläsen',
  'Stolt',
  'Ståtlig',
  'Raske',
  'Bjälle',
  'Prydler',
  'Pålle',
  'Dunder',
  'Grålle',
  'Svarten',
  'Bråke',
  'Rödingen',
  'Kalle',
];
// An animal's age in years, from whole 6-minute steps (VB-235): born is a whole hour (an older save's may have drifted, hence the round),
// so an age of whole years is exact and compares with no tolerance.
const years = (st: State, h: Beast) => (st.tick - Math.round(h.born * TICKS)) / (YEAR * TICKS);
// A herd's daily hay in the byre, and a household's need for a whole stall period.
function dailyHay(herd: Herd) {
  if (herd.species === 'sheep') return (herd.ewes + herd.rams) * HERD.hay.ewe + herd.lambs * HERD.hay.lamb;
  let n = 0;
  for (const h of herd.head) n += HERD.hay[h.kind];
  return n;
}
const herdsOf = (st: State, hh: Household) => hh.herds.map((id) => st.herds[id]);
const householdHay = (st: State, hh: Household) => herdsOf(st, hh).reduce((s, hd) => s + dailyHay(hd), 0);
const winterNeed = (st: State, hh: Household) => householdHay(st, hh) * HERD.stallDays;
// The hay household hh holds: its barn's and the mown hay still lying on its farm's meadows and the wild meadows it mowed, which is
// carried home (Kim 14 Dec: hay mown counts as held; the stores panel shows it as coming). Every 'how much hay?' rule reads this.
// @asks farmstead.wild: the mown wild meadows' hay, sim/meadows' record, which loads after this
function hayHeld(st: State, hh: Household) {
  let n = heldOf(hh, 'hay');
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f) return n;
  for (const m of f.meadows) if (m.stage === 'mown') n += m.held || 0;
  for (const m of f.wild ?? []) if (m.stage === 'mown') n += m.held || 0;
  return n;
}
// Winters of hay household hh holds against its herds' need (hayHeld / winterNeed); Infinity with no beasts to feed.
function hayWinters(st: State, hh: Household) {
  const need = winterNeed(st, hh);
  return need > 0 ? hayHeld(st, hh) / need : Infinity;
}
// The ewes of household hh's flock at its farm (0 with none)
const ewesOf = (st: State, hh: Household) => herdOf(st, hh, 'sheep')?.ewes || 0;
// Beasts a household keeps back for one of its own (a wife's morning gift: sim/terms), by kind. Code, never saved.
const KEPT: Array<(st: State, hh: Household, kind: string) => number> = [];
function keepBack(count: (typeof KEPT)[number]) {
  KEPT.push(count);
}
const kept = (st: State, hh: Household, kind: string) => KEPT.reduce((n, count) => n + count(st, hh, kind), 0);
// Whether household hh may part with a beast of `kind` (given, sold, led away): a cow is never its last, and the hay held still feeds
// the beasts that stay through the winter (one rule for sim/droving's gift and sim/exchange's offer); a household with no cow may still
// part with a ewe or a young beast (Kim, 8 Dec 2026).
function canSpare(st: State, hh: Household, kind: string) {
  const own = kept(st, hh, kind);
  if (kind === 'cow' || own > 0) {
    let n = 0;
    for (const hd of herdsOf(st, hh))
      if (hd.species === 'sheep') n += kind === 'ewe' ? hd.ewes : 0;
      else for (const h of hd.head) if (h.kind === kind) n++;
    if (n < Math.max(kind === 'cow' ? 2 : 1, own + 1)) return false;
  }
  return hayHeld(st, hh) >= winterNeed(st, hh) - HERD.hay[kind] * HERD.stallDays;
}
// Room the cattle take in the byre: a calf half a place.
const byreRoom = (herd: Herd) =>
  herd.species === 'cattle' ? herd.head.reduce((s, h) => s + (h.kind === 'calf' ? 0.5 : 1), 0) : 0;
// A herd of a species: a CattleHerd for 'cattle', a SheepHerd for 'sheep'.
type HerdOf<S extends Herd['species']> = Extract<Herd, { species: S }>;
// Whether a herd is of the species asked for, narrowing it to that kind.
const ofSpecies = <S extends Herd['species'], H extends { species: Herd['species'] }>(
  herd: H,
  species: S,
): herd is H & HerdOf<S> => herd.species === species;
const herdOf = <S extends Herd['species']>(st: State, hh: Household, species: S) => {
  for (const id of hh.herds) {
    const herd = st.herds[id];
    if (ofSpecies(herd, species)) return herd;
  }
  return null;
};
// The farm a herd stands by: the one it stands at (herd.at, sim/droving), else its household's.
const farmOfHerd = (st: State, herd: Herd): number => {
  if (herd.at != null) return herd.at;
  if (herd.household === null) throw new Error(`herd ${herd.id} stands at no farm: no herd.at and no household`);
  return st.households[herd.household].farmstead;
};
// where a herd stands: by its household's farm, or at the farm it waits at to be led home (herd.at, sim/droving), or at the tile it was
// left at when its farm's house moved (herd.tile, VB-1667: the landing)
const houseOf = (st: State, herd: Herd): number => herd.tile ?? st.farmsteads[farmOfHerd(st, herd)].house;
// Where a farm's animals graze by day: the most open free tile within 2 steps of the house (or of `at`, where a herd stands away from
// it), not built on, not water, not a green.
function homeTile(st: State, f: Farmstead, at = f.house) {
  const w = st.w,
    greens = new Set(st.villages.map((v) => v.center));
  let best = at,
    bs = -Infinity;
  for (const [t, d] of bfs(w, at, 2, walkable(w)).dist) {
    if (d < 1 || st.used.has(t) || w.water[t] || w.river[t] || greens.has(t)) continue;
    const s = (w.biome[t] === B.MEADOW || w.biome[t] === B.HEATH ? 1 : 0) - 0.3 * d;
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  return best;
}
function makeHerd<S extends Herd['species']>(st: State, hh: Household, species: S) {
  const base = {
    id: st.herds.length,
    species,
    household: hh.id,
    home: homeTile(st, st.farmsteads[hh.farmstead]),
    cull: [],
    cullSeq: 0,
    lean: 0,
    unfed: 0,
    herder: null,
    herded: -1,
  };
  const herd =
    species === 'cattle'
      ? Object.assign(base, { head: [] })
      : Object.assign(base, { ewes: 0, rams: 0, lambs: 0, lambed: 0 });
  if (!ofSpecies(herd, species)) throw new Error(`a ${species} herd was made as the other kind`);
  st.herds.push(herd);
  hh.herds.push(herd.id);
  return herd;
}
const herdFor = <S extends Herd['species']>(st: State, hh: Household, species: S) =>
  herdOf(st, hh, species) || makeHerd(st, hh, species);
// A new head of cattle, named for its sex with a name no other head of the village's herds has, while names last.
function addHead(st: State, herd: CattleHerd, sex: 'f' | 'm', born: number, kind: string) {
  if (herd.household === null) throw new Error(`herd ${herd.id} has no household to name its head for`);
  const v = st.farmsteads[st.households[herd.household].farmstead].village,
    taken = new Set();
  const villageOf = (household: number) => st.farmsteads[st.households[household].farmstead].village;
  for (const hd of st.herds)
    if ('head' in hd && hd.household !== null && villageOf(hd.household) === v)
      for (const h of hd.head) taken.add(h.name);
  const list = sex === 'f' ? COWS : BULLS,
    free = list.filter((n) => !taken.has(n));
  const pool = free.length ? free : list,
    name = pool[(rnd(st.rng.herds) * pool.length) | 0];
  const h = { id: st.headSeq++, name, sex, born, kind };
  herd.head.push(h);
  return h;
}
// Born on spring day 3, `age` years before year 1's.
const bornAgo = (age: number) => HERD.springDay * DAY - age * YEAR;
// Bulls of at least minAge (years) within reach of a farm's house, nearest first: [{herd, head}].
function bullsNear(st: State, house: number, minAge = HERD.bullAge) {
  const out = [];
  for (const herd of st.herds) {
    if (herd.species !== 'cattle' || herd.household === null) continue;
    const d = hexSteps(st.w, house, houseOf(st, herd));
    if (d > HERD.reach) continue;
    for (const h of herd.head)
      if (h.kind === 'bull' && years(st, h) >= minAge) out.push({ herd, hh: herd.household, head: h, d });
  }
  return out.sort((a, b) => a.d - b.d || a.herd.id - b.herd.id || a.head.id - b.head.id);
}
const ramNear = (st: State, house: number) =>
  st.herds.some(
    (hd) =>
      hd.species === 'sheep' &&
      hd.household !== null &&
      hd.rams > 0 &&
      hexSteps(st.w, house, houseOf(st, hd)) <= HERD.reach,
  );
const binom = (st: State, n: number, p: number) => {
  let k = 0;
  for (let i = 0; i < n; i++) if (rnd(st.rng.herds) < p) k++;
  return k;
};

// ---- spring: the animals age, the old and some others die, then cows calve and ewes lamb ----
function ageCattle(st: State, herd: CattleHerd) {
  const house = houseOf(st, herd);
  for (const h of herd.head) {
    const a = years(st, h);
    if (h.kind === 'calf' && a >= 1) {
      // a bull calf is kept as a bull when no bull within reach is young enough to serve for years; otherwise it is gelded
      if (h.sex === 'f') h.kind = 'heifer';
      else h.kind = bullsNear(st, house, 0).some((b) => years(st, b.head) < HERD.keepBullUnder) ? 'steer' : 'bull';
    } else if (h.kind === 'heifer' && a >= HERD.grown) h.kind = 'cow';
    else if (h.kind === 'steer' && a >= HERD.grown) h.kind = 'ox';
  }
}
function spring(st: State) {
  const born = new Map(); // household id -> {calves, lambs, died[]}
  const wintered = st.t >= YEAR; // in the game's first spring no animal has wintered here yet: none is lost over the winter
  const note = (hd: Herd) => {
    if (!born.has(hd.household)) born.set(hd.household, { calves: 0, lambs: 0, died: [] });
    return born.get(hd.household);
  };
  for (const herd of st.herds) {
    if (herd.household === null) continue;
    if (herd.species === 'cattle') {
      ageCattle(st, herd);
      herd.head = herd.head.filter((h) => {
        const gone =
          years(st, h) >= HERD.maxAge || (wintered && h.kind !== 'calf' && rnd(st.rng.herds) < HERD.death.cattle);
        if (gone) note(herd).died.push(h.name);
        return !gone;
      });
    } else {
      // last year's lambs grow up: the ram lambs went at the autumn count (sim/byre), so they are ewes, but for one kept as the ram
      // when there is none within reach
      if (herd.lambs) {
        const ram = herd.rams || ramNear(st, houseOf(st, herd)) ? 0 : 1;
        herd.rams += ram;
        herd.ewes += herd.lambs - ram;
        herd.lambs = 0;
      }
      const ewes = wintered ? binom(st, herd.ewes, HERD.death.sheep) : 0,
        rams = wintered ? binom(st, herd.rams, HERD.death.sheep) : 0;
      herd.ewes -= ewes;
      herd.rams -= rams;
      if (ewes) note(herd).died.push(ewes === 1 ? 'a ewe' : `${ewes} ewes`);
      if (rams) note(herd).died.push(rams === 1 ? 'a ram' : `${rams} rams`);
    }
  }
  for (const herd of st.herds) {
    if (herd.household === null) continue;
    const hh = st.households[herd.household],
      house = houseOf(st, herd);
    if (herd.species === 'cattle') {
      const bulls = bullsNear(st, house),
        own = bulls.find((b) => b.herd === herd),
        bull = own || bulls[0];
      if (!bull) continue;
      let calves = 0;
      for (const cow of herd.head.filter((h) => h.kind === 'cow')) {
        if (rnd(st.rng.herds) >= HERD.calve) continue;
        cow.calved = Math.floor(st.t / YEAR) + 1; // in milk this summer, whether or not the calf lives (VB-135)
        const sex = rnd(st.rng.herds) < 0.5 ? 'f' : 'm';
        if (rnd(st.rng.herds) < HERD.calfDeath) continue;
        addHead(st, herd, sex, st.t, 'calf');
        calves++;
      }
      if (!calves) continue;
      note(herd).calves += calves;
      // the cows were taken to another farm's bull: a favour remembered
      const other = st.households[bull.hh];
      if (bull.herd !== herd && st.cenv && hh.holder !== null && other.holder !== null && other.holder !== hh.holder) {
        emit(st, 'bullLent', { borrower: hh.holder, lender: other.holder });
      }
    } else {
      herd.lambed = 0;
      if (!herd.ewes || !(herd.rams > 0 || ramNear(st, house))) continue;
      let lambs = 0;
      for (let e = 0; e < herd.ewes; e++) {
        if (rnd(st.rng.herds) >= HERD.lamb) continue;
        herd.lambed++; // in milk this summer, whether or not the lamb lives
        const n = rnd(st.rng.herds) < HERD.twins ? 2 : 1;
        for (let k = 0; k < n; k++) if (rnd(st.rng.herds) >= HERD.lambDeath) lambs++;
      }
      herd.lambs += lambs;
      note(herd).lambs += lambs;
    }
  }
  for (const [hid, b] of born) {
    const f = st.farmsteads[st.households[hid].farmstead],
      parts = [];
    if (b.calves) parts.push(`${b.calves} ${b.calves === 1 ? 'calf' : 'calves'}`);
    if (b.lambs) parts.push(`${b.lambs} ${b.lambs === 1 ? 'lamb' : 'lambs'}`);
    if (parts.length)
      log(st, `${f.name}: ${parts.join(' and ')} born this spring.`, {
        kind: 'herdBirths',
        n: (b.calves || 0) + (b.lambs || 0),
        ...atFarm(f),
      });
    const d = b.died,
      lost = d.length > 1 ? `${d.slice(0, -1).join(', ')} and ${d[d.length - 1]}` : d[0];
    if (d.length) log(st, `${f.name} lost ${lost} over the winter.`, { kind: 'herdDeath', n: d.length, ...atFarm(f) });
  }
}
// Once a game day, at its start (sim/clock): a new grazing spot for a herd whose old one was built on. The spring round is the calendar's
// (sim/clock, CALENDAR: spring, on HERD.springDay).
function herdsDay(st: State, c: Cal) {
  for (const herd of st.herds) {
    if ((herd.household !== null || herd.at !== undefined) && st.used.has(herd.home))
      herd.home = homeTile(st, st.farmsteads[farmOfHerd(st, herd)], herd.tile);
  }
}

// ---- the herds each scenario starts with ----
// Founders (Kim, 30 Oct): three farms of each village keep 2 cows each, the first also a bull and the village's one pair of oxen;
// the first two keep 4 ewes, the first also a ram; a lone farm keeps none.
// `alone`: a lone farm keeps a herd too (the solo start, whose one farm is its village).
function foundersHerds(st: State, alone = false) {
  const hhs = st.households.filter((h) => !h.dissolved),
    lone = (h: Household) => !alone && st.villages[st.farmsteads[h.farmstead].village].farmsteads.length < 2;
  // in each village (VB-2093: the founders have two), its first three farms keep cattle, the first a bull and two oxen
  const keep = hhs.filter((h) => !lone(h)),
    nth = new Map();
  keep.forEach((hh) => {
    const v = st.farmsteads[hh.farmstead].village,
      k = nth.get(v) || 0;
    nth.set(v, k + 1);
    if (k >= 3) return;
    const cattle = makeHerd(st, hh, 'cattle');
    for (let c = 0; c < 2; c++) addHead(st, cattle, 'f', bornAgo(4 + ((rnd(st.rng.herds) * 5) | 0)), 'cow');
    if (k === 0) {
      addHead(st, cattle, 'm', bornAgo(4), 'bull');
      // the lone settler brings no oxen (Kim, 12 Dec)
      if (!alone) {
        addHead(st, cattle, 'm', bornAgo(5), 'ox');
        addHead(st, cattle, 'm', bornAgo(6), 'ox');
      }
    }
    if (k < 2) {
      const sheep = makeHerd(st, hh, 'sheep');
      sheep.ewes = 4;
      sheep.rams = k === 0 ? 1 : 0;
    }
  });
  // the lone settler lands with a winter's hay more (Kim, 12 Dec): its first summer goes to the shelter, the fields and the water, and
  // a lone hand mows little; its herd is the village's first without the oxen (Kim, 12 Dec)
  startHay(st, HERD.stall[1] + HERD.stallDays * (alone ? 2 : 1));
}
// Populous: 3 in 4 farms keep cattle (2 to 4 cows by household size, a heifer at half of them), 17 in 20 keep 4 to 8 ewes (Kim, 26 Dec 2026:
// with half, most people went in rags from year 3, before the flocks had grown); in each village the farm with most cows keeps the bull and
// the one with most ewes the ram; a farm of 3 or more cows keeps a pair of oxen if the byre has room.
function populousHerds(st: State) {
  for (const v of st.villages) {
    const hhs = v.farmsteads
      .map((id) => st.farmsteads[id])
      .filter((f): f is Farmstead & { household: number } => f.household !== null)
      .map((f) => st.households[f.household]);
    for (const hh of hhs) {
      const n = hh.members.length;
      if (rnd(st.rng.herds) < 0.75) {
        const cattle = makeHerd(st, hh, 'cattle'),
          cows = n <= 5 ? 2 : n <= 7 ? 3 : 4;
        for (let c = 0; c < cows; c++) addHead(st, cattle, 'f', bornAgo(3 + ((rnd(st.rng.herds) * 8) | 0)), 'cow');
        if (rnd(st.rng.herds) < 0.5) addHead(st, cattle, 'f', bornAgo(1 + ((rnd(st.rng.herds) * 2) | 0)), 'heifer');
      }
      if (rnd(st.rng.herds) < 0.85) {
        const sheep = makeHerd(st, hh, 'sheep');
        sheep.ewes = 4 + ((rnd(st.rng.herds) * 5) | 0);
      }
    }
    const most = <S extends Herd['species']>(species: S, size: (hd: HerdOf<S>) => number) =>
      hhs
        .map((hh) => herdOf(st, hh, species))
        .filter((hd): hd is HerdOf<S> => !!hd)
        .sort((a, b) => size(b) - size(a) || a.id - b.id)[0];
    const cows = (hd: CattleHerd) => hd.head.filter((h) => h.kind === 'cow').length;
    const bullHerd = most('cattle', cows);
    if (bullHerd) addHead(st, bullHerd, 'm', bornAgo(3 + ((rnd(st.rng.herds) * 5) | 0)), 'bull'); // at most 4 cows and a heifer: the byre has room
    const ramHerd = most('sheep', (hd) => hd.ewes);
    if (ramHerd) ramHerd.rams = 1;
    for (const hh of hhs) {
      const cattle = herdOf(st, hh, 'cattle');
      if (cattle && cows(cattle) >= 3 && byreRoom(cattle) + 2 <= HERD.byre) {
        addHead(st, cattle, 'm', bornAgo(4 + ((rnd(st.rng.herds) * 4) | 0)), 'ox');
        addHead(st, cattle, 'm', bornAgo(4 + ((rnd(st.rng.herds) * 4) | 0)), 'ox');
      }
    }
  }
  startHay(st, HERD.stall[1]);
}
// Heirs: the established farms by their size; village B's first farm and A1 keep the bulls, rams and oxen.
function heirsHerds(st: State, plan: [number, number, number, boolean, number][]) {
  for (const [hid, cows, heifers, bull, ewes] of plan) {
    const hh = st.households[hid];
    if (cows) {
      const cattle = makeHerd(st, hh, 'cattle');
      for (let c = 0; c < cows; c++) addHead(st, cattle, 'f', bornAgo(4 + c * 2), 'cow');
      for (let c = 0; c < heifers; c++) addHead(st, cattle, 'f', bornAgo(2), 'heifer');
      if (bull) {
        addHead(st, cattle, 'm', bornAgo(5), 'bull');
        addHead(st, cattle, 'm', bornAgo(6), 'ox');
        addHead(st, cattle, 'm', bornAgo(7), 'ox');
      }
    }
    if (ewes) {
      const sheep = makeHerd(st, hh, 'sheep');
      sheep.ewes = ewes;
      sheep.rams = bull ? 1 : 0;
    }
  }
  startHay(st, HERD.stall[1]);
}
// Hay in the barn for `days` stall days, with a margin.
// `days` of the stall from the spring; a run that starts after spring has the stall days left to the spring besides (VB-2120: winter II,
// 8 game days before the spring; Kim 16 Dec 2026: a start in summer or autumn, the whole winter's, HERD.stall[0] to the year's end), so that
// its herds stand as at a spring start
function startHay(st: State, days: number) {
  const doy = Math.floor(st.t / DAY) % YEAR_DAYS,
    left = doy >= SEASON_DAYS ? YEAR_DAYS - Math.max(doy, HERD.stall[0]) : 0;
  for (const hh of st.households)
    if (!hh.dissolved)
      emit(st, 'hayStart', {
        household: hh.id,
        n: Math.round(householdHay(st, hh) * (days + left) * HERD.startMargin),
      }); // into the barn by sim/stores (VB-1706)
}

// Whether the household has a team (team(st, hh) !== null), without making the list: read every step a ploughman works (VB-205).
function hasTeam(st: State, hh: Household) {
  let n = 0;
  for (const id of hh.herds) {
    const hd = st.herds[id];
    if (hd.species !== 'cattle') continue;
    for (const h of hd.head) if (h.kind === 'ox' && ++n >= HERD.team.oxen) return true;
  }
  return n >= HERD.team.oxen;
}
// The household's team (VB-138): its two oldest oxen, or null without two.
function team(st: State, hh: Household) {
  const oxen = herdsOf(st, hh).flatMap((hd) => (hd.species === 'cattle' ? hd.head.filter((h) => h.kind === 'ox') : []));
  return oxen.length >= HERD.team.oxen
    ? oxen.sort((a, b) => a.born - b.born || a.id - b.id).slice(0, HERD.team.oxen)
    : null;
}
// Cows in milk now (VB-135): those that calved this spring, while the herds are out of the byre.
const inMilk = (st: State, herd: Herd, c: Cal) =>
  herd.species !== 'cattle' || stalled(c)
    ? []
    : herd.head.filter((h) => h.kind === 'cow' && h.calved === Math.floor(st.t / YEAR) + 1);
const milkCows = (st: State, hh: Household, c: Cal) =>
  herdsOf(st, hh).reduce((s, hd) => s + inMilk(st, hd, c).length, 0);
// ---- words, for the panels and the reports ----
const plural = (n: number, one: string, many: string) => (n === 1 ? `a ${one}` : `${n} ${many}`);
function describeHerds(st: State, hh: Household) {
  const out = [];
  for (const herd of herdsOf(st, hh)) {
    if (herd.species === 'cattle') {
      const by = (k: string) => herd.head.filter((h) => h.kind === k),
        parts = [];
      const cows = by('cow'),
        bulls = by('bull'),
        oxen = by('ox');
      if (cows.length)
        parts.push(`${cows.length === 1 ? 'a cow' : `${cows.length} cows`} (${cows.map((h) => h.name).join(', ')})`);
      for (const b of bulls) parts.push(`the bull ${b.name}`);
      if (oxen.length)
        parts.push(`${oxen.length === 1 ? 'an ox' : `${oxen.length} oxen`} (${oxen.map((h) => h.name).join(', ')})`);
      for (const [k, one, many] of [
        ['heifer', 'heifer', 'heifers'],
        ['steer', 'steer', 'steers'],
        ['calf', 'calf', 'calves'],
      ]) {
        if (by(k).length) parts.push(plural(by(k).length, one, many));
      }
      if (parts.length) out.push(`Cattle: ${parts.join(', ')}`);
    } else {
      const parts = [];
      if (herd.ewes) parts.push(plural(herd.ewes, 'ewe', 'ewes'));
      if (herd.rams) parts.push(plural(herd.rams, 'ram', 'rams'));
      if (herd.lambs) parts.push(plural(herd.lambs, 'lamb', 'lambs'));
      if (parts.length) out.push(`Sheep: ${parts.join(', ')}`);
    }
  }
  return out.join(' · ');
}
// A plain record of a household's herds, for tools/sim.js --report herds.
function herdReport(st: State, hh: Household) {
  return {
    household: hh.id,
    farm: st.farmsteads[hh.farmstead].name,
    hay: Math.round(heldOf(hh, 'hay')),
    winterNeed: Math.round(winterNeed(st, hh)),
    herds: herdsOf(st, hh).map((hd) =>
      hd.species === 'cattle'
        ? {
            species: 'cattle',
            head: hd.head.map((h) => ({ name: h.name, kind: h.kind, sex: h.sex, age: Math.floor(years(st, h)) })),
          }
        : { species: 'sheep', ewes: hd.ewes, rams: hd.rams, lambs: hd.lambs },
    ),
    // the pressure of the tile grazed lately and the day's factor on the milk (VB-709, sim/grazing); the year's milk lost to the bite
    pressure: hh.pasture ? Math.round(M_sim_grazing.grazeOf(st, hh.pasture.tile)) : null,
    grass: hh.pasture ? Math.round(M_sim_grazing.grassOf(st, hh.pasture.tile)) : null, // cow-days standing on it (Kim, 2 Dec)
    milkFactor: +M_sim_grazing.milkFactor(st, hh).toFixed(2),
    milkLostYear: +hh.totals
      .filter((x) => x.kind === 'milkbite' && x.year === Math.floor(st.t / YEAR) + 1)
      .reduce((s, x) => s + x.n, 0)
      .toFixed(1),
    text: describeHerds(st, hh),
    cull: herdsOf(st, hh).reduce((s, hd) => s + hd.cull.reduce((m: number, e) => m + ('sheep' in e ? e.lot : 1), 0), 0),
    larder: Object.fromEntries(
      ['meat', 'salt meat', 'smoked meat', 'milk', 'butter', 'dried fish', 'salt herring'].map((k) => [
        k,
        Math.round(larderFood(hh, k)),
      ]),
    ),
    // rations of fresh milk and of butter made since the start of this game year (VB-135), from the stores' yearly totals (VB-204)
    ...Object.fromEntries(
      ['milk', 'butter'].map((k) => [
        k + 'Year',
        +hh.totals
          .filter((x) => x.kind === k && x.year === Math.floor(st.t / YEAR) + 1)
          .reduce((s, x) => s + x.n, 0)
          .toFixed(1),
      ]),
    ),
  };
}
const X_PAGE = [
  'herdsOf',
  'dailyHay',
  'winterNeed',
  'stalled',
  'years',
  'describeHerds',
  'herdReport',
  'team',
  'inMilk',
] as const;
export {
  X_PAGE as PAGE,
  COWS,
  BULLS,
  years,
  dailyHay,
  herdsOf,
  householdHay,
  winterNeed,
  hayHeld,
  hayWinters,
  canSpare,
  keepBack,
  kept,
  ewesOf,
  stalled,
  byreRoom,
  herdOf,
  homeTile,
  makeHerd,
  addHead,
  bullsNear,
  ramNear,
  spring,
  herdsDay,
  foundersHerds,
  populousHerds,
  heirsHerds,
  startHay,
  team,
  hasTeam,
  inMilk,
  milkCows,
  describeHerds,
  herdReport,
};
