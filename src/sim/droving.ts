// @sys sim/droving [material]: animals that change household (VB-674): handed on when a household ends or goes into trust, given as a start in life,
import type { Goal } from './methods.ts';
import type { Household, State, Job, Herd, Agent, Farmstead } from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_norms from './norms.ts';
import { HERD, SHARES, TRAVEL, WORK, SPEED } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { route, routeCost, hasRoute } from './routes.ts';
import { log, atHousehold, atFarm } from './records.ts';
import { passArd } from './ard.ts';
import { herdsOf, herdOf, winterNeed, makeHerd, homeTile, hasTeam, byreRoom } from './herds.ts';
import { canSpare } from './fodder.ts';
import { leaveLand, offPasture } from './grazing.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import { passed } from './traffic.ts';
import { jobs } from './tasks.ts';
// paid in for a share; the owner changes where they stand, a member of the new household leads them home (the kind `drove`), and the hay
// that goes with them is left lying at the old farm for it to fetch (sim/lying); a herd with nobody to have it stays at its farm until the
// autumn frost, when the farm's household takes it in or it is lost. Writes st.herds' records that move and st.herdsAway.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/droving', {
  herdLed: { keep: 'generation' }, // animals that changed household led home, or taken in where they were left (VB-674)
});

// @state st.herdsAway: absent, or [herd ids]: the herds standing at a farm not their household's (herd.at), in the order they were left
//   there: owned by a household that has not yet led them home, or left with nobody (household null) when theirs ended. A small live
//   list (Rules for cost 1): a herd leaves it when it is led home, taken in or lost at the frost; absent once empty. Written only here.
// @state herd.at @open: the farmstead the herd stands at while it is on st.herdsAway (its `home` the grazing tile by that farm); absent otherwise.
//   A herd standing away is listed by no household's herds: its animals are not milked, fed or worked by anyone until they are home.
// @state herd.tile @open: absent, or the tile a herd on st.herdsAway stands at when that is not its farm's house: the landing its own farm's
//   house moved from (VB-1667; herd.at that farm, its own until it is inherited), its `home` the grazing tile by it. Written only here, with herd.at.
const away = (st: State) => st.herdsAway || [];
function standAway(st: State, herd: Herd, owner: Household | null, at: number, tile?: number) {
  herd.household = owner === null ? null : owner.id;
  herd.at = at;
  if (tile === undefined) delete herd.tile;
  else herd.tile = tile;
  herd.home = homeTile(st, st.farmsteads[at], tile);
  herd.herder = null; // left by the farm where it stands
  offPasture(herd);
  herd.cull = [];
  if (!st.herdsAway) st.herdsAway = [];
  if (!st.herdsAway.includes(herd.id)) st.herdsAway.push(herd.id);
}
function unlist(st: State, herd: Herd) {
  delete herd.at;
  delete herd.before;
  delete herd.tile;
  if (!st.herdsAway) return;
  st.herdsAway.splice(st.herdsAway.indexOf(herd.id), 1);
  if (!st.herdsAway.length) st.herdsAway = undefined;
}
// A herd of `to`'s of the species standing at farm `at`, made when there is none.
function awayHerd<S extends Herd['species']>(st: State, to: Household, species: S, at: number) {
  for (const id of away(st)) {
    const hd = st.herds[id];
    if (hd.household === to.id && hd.species === species && hd.at === at) return hd as Extract<Herd, { species: S }>;
  }
  const herd = makeHerd(st, to, species);
  to.herds.splice(to.herds.indexOf(herd.id), 1); // not by its farm: listed away, not by the household
  standAway(st, herd, to, at);
  return herd;
}
// The animals of `herd` join `hh`'s own herd of the species (made when it has none), and `herd` is emptied (kept with household null).
function merge(st: State, herd: Herd, hh: Household) {
  if (herd.species === 'cattle') {
    const dest = herdOf(st, hh, 'cattle') || makeHerd(st, hh, 'cattle');
    dest.head.push(...herd.head);
    herd.head = [];
  } else {
    const dest = herdOf(st, hh, 'sheep') || makeHerd(st, hh, 'sheep');
    dest.ewes += herd.ewes;
    dest.rams += herd.rams;
    dest.lambs += herd.lambs;
    herd.ewes = herd.rams = herd.lambs = 0;
  }
  herd.household = null;
  herd.cull = [];
  herd.herder = null;
}
const count = (hd: Herd) => (hd.species === 'cattle' ? hd.head.length : hd.ewes + hd.rams + hd.lambs);
const sameFarm = (a: Household, b: Household) => a.farmstead !== null && a.farmstead === b.farmstead;
// Hay that goes with animals from `from` to `to`: in the barn it was in, a load lying there for `to` to fetch (sim/lying, the kind
// fetchHay), or straight into `to`'s barn when both live on one farm.
function leaveHay(st: State, from: Household, to: Household, hay: number) {
  if (!(hay > 0)) return;
  if (sameFarm(from, to)) Stores.put(st, to, 'hay', hay, 'droving');
  else Lying.leave(st, 'hay', hay / TRAVEL.hay, st.farmsteads[from.farmstead].house, { type: 'household', id: to.id });
}

// A household's herds go with its people when it ends or goes into trust: to the household `to` (an id), whose they are at once, standing
// where they are until one of its members leads them home (at once when it lives on the same farm); its hay is left in the barn for `to`
// to fetch. With nobody (null) they stay at the farm with no owner (frost). Its herds standing elsewhere pass to `to` where they stand.
function passHerds(st: State, from: Household, to: number | null) {
  const dest = to === null ? null : st.households[to];
  const goes = !!dest && hasTeam(st, from) && !hasTeam(st, dest),
    harness = from.harness; // read before the herds move
  for (const herd of herdsOf(st, from)) {
    if (!count(herd)) {
      herd.household = null;
      herd.cull = [];
      herd.herder = null;
    } else if (dest && sameFarm(from, dest)) merge(st, herd, dest);
    else if (from.farmstead !== null) standAway(st, herd, dest, from.farmstead);
    else if (dest)
      merge(st, herd, dest); // a household with no farm has no byre to leave them in
    else herd.household = null;
  }
  for (const id of [...away(st)]) {
    const herd = st.herds[id];
    if (herd.household !== from.id) continue;
    if (herd.at === undefined) throw new Error(`herd ${id} stands away with no farm to pass it from`);
    standAway(st, herd, dest, herd.at, herd.tile);
  }
  // its hay goes with the herds, or with nobody to take them is left in the barn to no one (out of the stores as droved either way)
  const hay = Stores.takeHay(st, from, 'droving');
  if (dest && hay > 0) leaveHay(st, from, dest, hay);
  from.herds = [];
  leaveLand(from);
  if (goes) {
    dest.harness = harness; // the team's harness goes with the team (VB-2023), and the ard it draws
    passArd(st, from.id, dest.id);
  }
}

// Animals leave a household in shares (VB-140; design.md, Quanta and worth): a cow, an ox, a heifer, a steer or a ewe, by their customary worth
// (Norms.norm). The old household is left a cow (where it had one) and its winter's hay (what the herd that stays eats over the stall period); the hay it
// holds above that goes with the animal, up to the animal's own winter need, left lying in its barn for the new household to fetch.
const cowsOf = (st: State, hh: Household) =>
  herdsOf(st, hh).reduce((n, hd) => n + ('head' in hd ? hd.head.filter((h) => h.kind === 'cow').length : 0), 0);
// The animal of `kind` household `hh` could give `to` now, where it is ({src, idx}), and whether it is at `to`'s at once (home); null when
// it has none to spare.
function given(st: State, hh: Household, to: Household, kind: string, led?: boolean) {
  const src = kind === 'ewe' ? herdOf(st, hh, 'sheep') : herdOf(st, hh, 'cattle');
  if (!src) return null;
  const idx = src.species === 'sheep' ? (src.ewes > 0 ? 0 : -1) : src.head.findIndex((h) => h.kind === kind);
  if (idx < 0 || !canSpare(st, hh, kind)) return null;
  const home = led || sameFarm(hh, to) || hh.farmstead === null;
  // one left standing at the giver's farm only where its new household can lead it home in a working day (VB-1990): else it is not
  // given, and the share or start is paid otherwise (grain, or still owed)
  if (!home && to.farmstead !== null && !leadable(st, to, st.farmsteads[hh.farmstead].house)) return null;
  return { src, idx, home };
}
// Take one animal from `hh` to `to` ('cow', 'ox', 'heifer', 'steer' or 'ewe') when `hh` keeps its winter hay, and a cow where it gives a
// cow (a household with no cow may still give a ewe or a young beast: Kim, 8 Dec 2026); true when moved.
// It is `to`'s at once and stands at `hh`'s farm until led home; `led`: a member of `to` has led it home already (the kind `lead`).
function giveAnimal(st: State, hh: Household, to: Household, kind: string, led?: boolean) {
  const found = given(st, hh, to, kind, led);
  if (!found) return false;
  const { src, idx, home } = found;
  const need = HERD.hay[kind] * HERD.stallDays; // its winter's hay goes with it, out of the barn
  const destOf = <S extends Herd['species']>(species: S) =>
    home ? herdOf(st, to, species) || makeHerd(st, to, species) : awayHerd(st, to, species, hh.farmstead);
  // an animal marked for slaughter may be the one that went: the cull list names only animals still there (as sim/byre's tidy)
  if (src.species === 'sheep') {
    const dest = destOf('sheep');
    src.ewes--;
    dest.ewes++;
    const left = { ewe: src.ewes, ram: src.rams, lamb: src.lambs };
    for (const e of src.cull) {
      e.lot = Math.min(e.lot, left[e.sheep]);
      left[e.sheep] -= e.lot;
    }
    src.cull = src.cull.filter((e) => e.lot > 0);
  } else {
    const dest = destOf('cattle');
    dest.head.push(...src.head.splice(idx, 1));
    src.cull = src.cull.filter((e) => src.head.some((h) => h.id === e.head));
  }
  const hay = Math.min(Math.round(need), Math.floor(Stores.heldOf(hh, 'hay') - winterNeed(st, hh))); // winterNeed is now the herd that stays
  if (hay > 0) {
    leaveHay(st, hh, to, Stores.take(st, hh, 'hay', hay, 'droving'));
  }
  passed(st, hh, to, kind === 'ewe' ? 'sheep' : 'cattle/' + kind, 1);
  return true;
}
// One head of `from`'s cattle is `to`'s at once and stands at `from`'s farm until led home; no hay goes with her (sim/placed: `to` has it).
function leadAway(st: State, from: Household, to: Household, herd: Extract<Herd, { species: 'cattle' }>, id: number) {
  const i = herd.head.findIndex((h) => h.id === id);
  if (i < 0) return;
  const dest = sameFarm(from, to)
    ? herdOf(st, to, 'cattle') || makeHerd(st, to, 'cattle')
    : awayHerd(st, to, 'cattle', from.farmstead);
  dest.head.push(...herd.head.splice(i, 1));
  if (dest.at !== undefined) dest.before = true; // to be home before the stall: she has no hay where she stands
  herd.cull = herd.cull.filter((e) => e.head !== id);
}
// What the animals of household hh standing away, still to be led home, will want there: hay a stall day, and places in the byre
function awayNeeds(st: State, hh: Household) {
  const out = { hay: 0, room: 0 };
  for (const id of away(st)) {
    const hd = st.herds[id];
    if (hd.household !== hh.id) continue;
    out.room += byreRoom(hd);
    if (hd.species === 'cattle') for (const h of hd.head) out.hay += HERD.hay[h.kind];
    else out.hay += hd.ewes * HERD.hay.ewe + hd.rams * HERD.hay.ram + hd.lambs * HERD.hay.lamb;
  }
  return out;
}
// n ewes leave flock `src`, those marked for slaughter first
function takeEwes(src: Extract<Herd, { species: 'sheep' }>, n: number) {
  src.ewes -= n;
  let left = n;
  for (const e of src.cull) {
    const k = e.sheep === 'ewe' ? Math.min(e.lot, left) : 0;
    e.lot -= k;
    left -= k;
  }
  src.cull = src.cull.filter((e) => e.lot > 0);
}
// n ewes of `from`'s flock are `to`'s at once and stand at `from`'s farm until led home, as leadAway's beast
function leadEwes(st: State, from: Household, to: Household, n: number) {
  const src = herdOf(st, from, 'sheep');
  if (!src || src.ewes < n) return;
  takeEwes(src, n);
  const dest = sameFarm(from, to)
    ? herdOf(st, to, 'sheep') || makeHerd(st, to, 'sheep')
    : awayHerd(st, to, 'sheep', from.farmstead);
  dest.ewes += n;
  if (dest.at !== undefined) dest.before = true;
}
// Up to n ewes of household `from`'s flock are sold to household `to`, whose member has led them home: those marked for slaughter first. No
// hay goes with them (the buyer's barn has it: sim/flock). Returns how many went.
function sellEwes(st: State, from: Household, to: Household, n: number) {
  const src = herdOf(st, from, 'sheep');
  if (!src) return 0;
  const got = Math.min(n, src.ewes);
  if (!(got > 0)) return 0;
  takeEwes(src, got);
  const dest = herdOf(st, to, 'sheep') || makeHerd(st, to, 'sheep');
  dest.ewes += got;
  passed(st, from, to, 'sheep', got);
  return got;
}
// A new household's start from its old one: a cow and two ewes. Returns the number of animals given.
function startHerd(st: State, from: Household, to: Household) {
  let n = giveAnimal(st, from, to, 'cow') ? 1 : 0;
  for (let i = 0; i < SHARES.start.ewes; i++) if (giveAnimal(st, from, to, 'ewe')) n++;
  return n;
}
// The animals a share is paid in, the least valuable first, and one's customary worth (the one table: sim/norms, VB-299)
const PAID_IN = ['ewe', 'heifer', 'steer', 'cow', 'ox'];
const animalWorth = (kind: string) => M_sim_norms.norm('worth', kind === 'ewe' ? 'sheep' : 'cattle/' + kind);
// The kinds of animal household `from` could give `to` one of now for at most `due` rations, with one's worth: [{kind, worth}]
function animalsFor(st: State, from: Household, to: Household, due: number) {
  if (to.dissolved || to === from) return [];
  return PAID_IN.map((kind) => ({ kind, worth: animalWorth(kind) })).filter(
    (a) => a.worth <= due && given(st, from, to, a.kind),
  );
}
// Pay up to `due` rations of a share in animals to household `to`, the least valuable first, never past what is due. Returns the rations paid.
// `to` is the sibling's own household: with none (null), a dissolved one or `from` itself, nothing is paid. `kinds`: the animals it may be
// paid in, in that order (a cow led home in a deal or at a marriage is paid in its own kind, `led`; VB-390).
function payInAnimals(st: State, from: Household, to: Household | null, due: number, kinds = PAID_IN, led = false) {
  let paid = 0;
  if (!to || to.dissolved || to === from) return 0;
  for (const kind of kinds) {
    const worth = animalWorth(kind);
    while (due - paid >= worth && giveAnimal(st, from, to, kind, led)) paid += worth;
  }
  return paid;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? `a ${one}` : `${n} ${many}`);
const what = (hd: Herd) =>
  hd.species === 'cattle'
    ? plural(hd.head.length, 'head of cattle', 'head of cattle')
    : plural(count(hd), 'sheep', 'sheep');
// A household's house moved (sim/camp, VB-1667): each of its herds stands at the tile the house left, the landing, its own farm's still,
// until one of its members drives it to the new house (the kind `drove`). Not lost at the frost: its owner has a farm.
function leaveAt(st: State, hh: Household, tile: number) {
  for (const id of hh.herds) standAway(st, st.herds[id], hh, hh.farmstead, tile);
  hh.herds = [];
  leaveLand(hh);
}
// The herd is home: its animals join the household's herd (sim/kinds' `drove`, delivered at the barn); a herd driven from the landing
// (herd.tile) is the household's herd again, as it was, unless it has one of the species already. One inherited at another farm's landing
// is led home from that farm like any other.
function ledHome(st: State, j: Job, hh: Household) {
  const herd = st.herds[j.herd];
  if (!herd || herd.at === undefined || herd.household !== hh.id) return;
  const from = st.farmsteads[herd.at],
    text = what(herd);
  if (herd.tile !== undefined && herd.at === hh.farmstead) {
    unlist(st, herd);
    if (herdOf(st, hh, herd.species)) merge(st, herd, hh);
    else {
      hh.herds.push(herd.id);
      herd.home = homeTile(st, from);
    }
    log(st, `${from.name}: ${text} driven from the landing to the new house.`, {
      kind: 'herdLed',
      ...atHousehold(st, hh),
    });
    return;
  }
  unlist(st, herd);
  merge(st, herd, hh);
  log(st, `${st.farmsteads[hh.farmstead].name}: ${text} led home from ${from.name}.`, {
    kind: 'herdLed',
    ...atHousehold(st, hh),
  });
}
// A herd standing away that has no animal left (it starved there, sim/byre starveAway): nothing is left to lead home, and it leaves
// the list, its record kept with household null as a herd emptied by a merge (VB-1709).
function emptied(st: State, herd: Herd) {
  if (herd.at === undefined || count(herd)) return;
  unlist(st, herd);
  herd.household = null;
  herd.cull = [];
  herd.herder = null;
}
// Where a herd standing away is: its landing (herd.tile), else the house of the farm it stands at (herd.at). A herd on the list has one or
// the other; with neither, there is no tile to be at (the throw).
function standingTile(st: State, herd: Herd): number {
  if (herd.at === undefined) {
    if (herd.tile == null) throw new Error(`herd ${herd.id} stands away with neither a landing nor a farm`);
    return herd.tile;
  }
  return herd.tile ?? st.farmsteads[herd.at].house;
}
// Whether the herd's household can lead it home in a working day (VB-1709): there from its house, the haltering and back within the
// working hours. One farther is never led: its `drove` is taken up in the morning and the hand is called back to the day's work before it
// is there (populous small seed 7: a 20-hour walk, taken and dropped every day for years).
function reachable(st: State, herd: Herd, owner: Household) {
  // a herd at the landing of its own farm (leaveAt) is its own farm's, which no other household takes in: it waits for its own drove
  return herd.at === owner.farmstead || leadable(st, owner, standingTile(st, herd));
}
// Whether household `owner` can lead an animal home from tile `to` in a working day: there from its house, the haltering and back.
function leadable(st: State, owner: Household, to: number) {
  const from = st.farmsteads[owner.farmstead].house;
  if (from === to) return true;
  if (!hasRoute(st, from, to)) return false; // none by land: never led (a fallback's straight line is not a way)
  return 2 * (routeCost(st.w, route(st, from, to)) / SPEED) + KIND.hours <= WORK[1] - WORK[0];
}
// The autumn frost (sim/clock): a herd standing with nobody to fetch it (no owner, an owner with no farm, or one whose house is beyond
// a working day's walk and back, VB-1709) is taken in by the household of the farm it stands at, or else is lost to the winter, named in
// the record. A herd with no animal left leaves the list.
function frost(st: State) {
  for (const id of [...away(st)]) {
    const herd = st.herds[id],
      owner = herd.household === null ? null : st.households[herd.household];
    if (!count(herd)) {
      emptied(st, herd);
      continue;
    }
    if (owner && owner.farmstead !== null && reachable(st, herd, owner)) continue;
    if (herd.at === undefined) throw new Error(`herd ${herd.id} stands away with no farm to take it in`);
    const f = st.farmsteads[herd.at],
      keeper = f.household === null ? null : st.households[f.household];
    const text = what(herd),
      n = count(herd);
    unlist(st, herd);
    if (keeper && !keeper.dissolved) {
      merge(st, herd, keeper);
      const why =
        owner && owner.farmstead !== null ? 'too far from their own farm to be fetched' : 'with nobody to keep them';
      log(st, `${f.name} takes in ${text} left there ${why}.`, {
        kind: 'herdLed',
        ...atHousehold(st, keeper),
      });
    } else {
      if (herd.species === 'cattle') herd.head = [];
      else herd.ewes = herd.rams = herd.lambs = 0;
      herd.household = null;
      log(
        st,
        `${text[0].toUpperCase() + text.slice(1)} left at ${f.name} with nobody to keep them were lost to the winter.`,
        {
          kind: 'herdDeath',
          n,
          ...atFarm(f),
        },
      );
    }
  }
}
// The kind `drove` (sim/kinds): a member walks to the farm where the household's herd stands and leads it home (no animal is in a byre it
// was not led to). Posted at the household's farm for each of its herds standing away within a day's walk and back, in any season (its
// hay is fetched apart).
const KIND = {
  verb: 'Haltering the animals',
  go: 'Going to fetch the animals',
  name: 'Fetch the animals',
  at: ['farm'],
  needs: ['cattle', 'sheep'],
  gives: ['cattle', 'sheep'],
  label: 'Fetching animals',
  anim: null,
  hours: 0.5,
  hands: 1,
  type: 'husbandry',
  spot: onTile('byreDoor'), // by the byre door
  urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) =>
    st.herds[j.herd]?.before ? U.slaughterNow : U.other,
  available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
    for (const id of away(st)) {
      const hd = st.herds[id];
      // one it cannot lead home in a day is not posted: it waits for the frost (VB-1709)
      if (hd.household === hh.id && reachable(st, hd, hh))
        post(`drove:H${id}`, standingTile(st, hd), { farm: f, herd: id });
    }
  },
}; // the animals haltered at the site and led home, as a load in hand: set down at the door by the kind's delivery (VB-1750)
M_sim_methods.carry(KIND, 'drove', {
  look: 'cow',
  words: 'Leading the animals home',
  deliver: (st: State, j: Job, hh: Household) => ledHome(st, j, hh), // left at the door (VB-1748): a herd led is animals walking, not a load made
  name: 'led',
  op: 'halter',
  led: true,
  run: () => 1,
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});

jobs('sim/droving', { drove: KIND }, { drove: [540, ['farmAfterPlans', 210]] });
export {
  awayNeeds,
  leadAway,
  leadEwes,
  passHerds,
  startHerd,
  sellEwes,
  leadable,
  payInAnimals,
  animalsFor,
  animalWorth,
  leaveAt,
  frost,
  emptied,
  KIND,
};
