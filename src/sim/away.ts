// @sys sim/away [agency]: the nights a pawn spends away from its household's house (VB-783): the open stays (a journey's, a bed where its leg
import type { Household, State, Pawn, Agent, Job, Stay, Booth, VerbArgs } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { cal, DAY, WORK, SPEED, HEALTH, TRAVEL, BOOTH } from './rules.ts';
import { on, emit } from './events.ts';
import { issue, register } from './commands.ts';
import { hexSteps } from './hex.ts';
import { route, routeCost } from './routes.ts';
import * as Kin from './records.ts';
import { living } from './records.ts';
import { driveHome } from './grazing.ts';
import * as Stores from './stores.ts';
import * as M_sim_thirst from './thirst.ts';
import { ate, nightCost } from './hunger.ts';
import * as M_sim_building from './building.ts';
import * as Sites from './sites.ts';
import { stayOf, stayIn, travelling, tileAt, placeOf } from './pose.ts';
import { release, goHome, free, setDown } from './agents.ts';
import { hostWhy } from './hosting.ts';
import { rationOf } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    leftDay: { pawn: number; why?: string }; // why: the stay's, when a stay opened (sim/away open)
    lodged: Stay;
    packShort: { stay: Stay; need: number; give: (rations: number) => void }; // a pack short of the day's meal (sim/journeys' carry)
  }
}
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    away?: number;
    packing?: any;
  }
}
// ends, and a lodger's, a bed at a place or a guest's in another house), their packs and meals; a lodger's stay by the verbs lodge and
// comeHome, its day away, and its judgement to stake a booth at its bed (VB-1172). A journey's course is sim/journeys'; a guest's bed, sim/hosting's

// @tunable AWAY: sleeping away from home (VB-783; design.md, Sleeping away from home): pack, the rations a pawn away carries at most (12 days of the
// 30 rations a back carries, the rest of the load being tools and seed); walk, the walking hours there and back over which a place is
// worked from a bed there rather than from home (a third of the working day); yard, the steps from its house within which a pawn is at
// home and packs from its barn (VB-1175: the house and the tiles about it, where the barn and the woodpile stand)
const AWAY = { pack: 12, walk: 4, yard: 1 };
// Acts this module's pawns choose (going home, coming home from a stay, work at it) go through the verbs (AGENTS.md, Every act is a pawn's).

// ---- the stays (design.md, Moving to new land, Sleeping away from home) ----
// @state st.away[]: the open stays, in the order they began (by id), each {id, pawn, why, bed, roof, food, from, to}: why 'move', 'carry',
//   'fetch', 'haul' or 'visit' for a journey (VB-287, VB-291, VB-461, VB-849, VB-289), else the lodger's (the caller's word: 'work', 'visit'); bed the
//   tile it sleeps at, null on the road (a journey's bed is where its leg ends, sim/agents' bed); roof 'none', 'booth', 'house' (a
//   guest's) or 'barn' (a guest's in its host's barn, VB-295); food the rations of its pack, parts the grain it was taken as, by crop (VB-962: home as
//   grain, or lying where it fell);
//   from the farm it left (a lodger's household's), or null; to the tile it walks to (a journey:
//   the house of the pawn's household, a carrier's receiver's, a fetcher's stop; a lodger: its bed). A journey's carrier or fetcher
//   also holds its gift and back (VB-291, VB-461: fetchGift); a lodger its jobs (the keys of the tasks it is away for), walk (the hours
//   from its house to its bed, its estimate when it set out), host (a guest's: the household whose house or barn it sleeps in), back (true
//   once it has turned for home), noWater (absent, or the day on which it found no source to drink at from a bed under the open sky:
//   VB-1601), carry (absent, or {good: n}: what it made away and brings home at the stay's end, a salt trip's salt; sim/saltpan)
//   and, for a stay at an occasion (VB-295: the gathering), until (the game hour from which it turns for
//   home: it takes no work, and waits at its bed to be asked to the occasion's days). A journey's course by its kind is read from
//   JOURNEYS (below, VB-1409), keyed by why; a stay keeps only the word. Plain data, saved; a save with st.journeys loads them as stays.
//   When a journey's legs start and stop is its pawn's (st.legDue, VB-473): a walk that stops for the night, a wait on the road until
//   6:00. A visit (VB-289) also holds
//   village (the one visited), back (false until it has arrived there), stay (the days it has still to stay as a guest) and guest
//   (true while it is there).
// @state st.awaySeq: number; the next stay's id; ids are never reused (a save's journeySeq)
// @state agent.away @cache: the id of the pawn's open stay, absent when it is at home: st.away's index, a cache written only here
// A pawn's stay begins: it is in st.away, and its agent knows it.
function open(st: State, s: Stay) {
  st.away.push(s);
  st.agents[s.pawn].away = s.id;
  // a stay opened (a lodge, a journey or a visit: sim/journeys) ends any walk home to pack for another (VB-2088: the 40-year save, year 20)
  delete st.agents[s.pawn].packing;
  emit(st, 'leftDay', { pawn: s.pawn, why: s.why }); // its tasks at home to the others (sim/day; VB-1758)
}
// A new stay's id (st.awaySeq): ids are never reused.
const nextStay = (st: State) => st.awaySeq++;
// Stay `stay`'s bed is tile `bed` (null: on the road) under `roof`, a guest of household `host` (absent: no one's guest).
function bedAt(stay: Stay, bed: null | number, roof: string, host?: number) {
  if (host !== undefined) stay.host = host;
  stay.bed = bed;
  stay.roof = roof;
  if (host === undefined) delete stay.host;
}
// Stay `stay` has turned for home (`back` true), or not yet.
const turn = (stay: Stay, back: boolean) => {
  stay.back = back;
};
// A lodger's stay becomes a journey: what was the lodger's goes (its tasks, walk, host, turn and occasion).
function unlodge(stay: Stay) {
  delete stay.jobs;
  delete stay.walk;
  delete stay.host;
  delete stay.back;
  delete stay.until;
}
// Stay s ends: out of st.away and the index.
function close(st: State, s: Stay) {
  st.away.splice(st.away.indexOf(s), 1);
  delete st.agents[s.pawn].away;
}
// Stay j's pack topped up to `want` rations from the grain above the seed of the households `from`, in turn (eaten uncooked: a ration
// away costs 1 / ECON.uncooked of grain).
function provide(st: State, j: Stay, from: Household[], want: number) {
  const R = 1 / st.ECON.uncooked;
  for (const src of from) {
    const n = Math.min(want - j.food, Math.max(0, Stores.grainOf(src) - Stores.reserved(st, src, 'grain')) / R);
    if (n > 1e-9) {
      if (!j.parts) j.parts = {};
      Stores.takeSpare(st, src, n * R, { kind: 'away', pawn: j.pawn }, j.parts);
      j.food += n;
    }
  }
}
// What is left of stay j's pack as grain, by crop (VB-962): the crops it was taken as, in the same mix, for the rations left (each cost
// 1 / ECON.uncooked of grain). Null when none is left (or an old save's pack, which has no crops).
function packLeft(st: State, j: Stay) {
  const n = j.food / st.ECON.uncooked,
    parts: Record<string, number> = {};
  const have = j.parts || {};
  let sum = 0;
  for (const c in have) sum += have[c];
  if (!(n > 1e-9) || !(sum > 0)) return null;
  for (const c in j.parts) parts[c] = (j.parts[c] * n) / sum;
  return { n, parts };
}
// What is left of the pack goes into the store of the household it came from, as the grain it was (home: the household's barn; with the
// household gone, its village's), not into meals: no grain becomes meals without a cook.
function packHome(st: State, j: Stay, hh: Household) {
  const g = packLeft(st, j);
  if (!g) return;
  const at = hh.dissolved ? st.villages[st.farmsteads[hh.farmstead].village] : hh;
  Stores.put(st, at, 'grain', g.n, { kind: 'away', pawn: j.pawn }, g.parts);
}
VB.counter(
  'awayMeals',
  'Meals eaten from a pack by the pawns away from home, on a journey or lodging, a meal a day each (sim/away feedAway; VB-783)',
);
// The day's meal away (sim/clock, after the households' meals): each pawn away eats from its pack, a ration a day (half below 14). A
// lodger whose stay is over by its meal (stayOver) comes home.
// Its night has the cold and the wet of its roof (VB-785, sim/hunger nightCost): a booth's fire burns once for all who sleep in it.
function feedAway(st: State) {
  const { season, day: ended } = cal(st.t - 1),
    fires = new Map();
  for (const j of st.away) {
    VB.count.awayMeals++;
    const p = st.pawns[j.pawn],
      need = rationOf(st, p);
    // a carrier whose pack is short eats from the grain it carries (Kim, 12 Dec 2026; sim/journeys takes it from the gift)
    if (j.food < need - 1e-9) emit(st, 'packShort', { stay: j, need: need - j.food, give: (n) => (j.food += n) });
    const eat = Math.min(j.food, need);
    j.food = Math.max(0, j.food - eat);
    let fire = 0,
      booth = null;
    if (j.roof === 'booth' && (booth = M_sim_building.boothAt(st, j.bed))) {
      if (!fires.has(booth)) fires.set(booth, M_sim_building.burnBooth(st, booth, st.ECON.woodUse[season]));
      fire = fires.get(booth);
    }
    const [cold, dry] = nightCost(st, season, j.roof, j.host == null ? null : st.households[j.host], fire);
    // its drink is its roof's: a host's water (a host's part-dry day still gives its guest a drink); a booth's when its day's fetch
    // came in (VB-1601: walked for, sim/building; marsh water is poor); under the open sky none (water on a journey is Open). Read
    // back as the pawn's own thirst, so that one with no water where it stays goes to drink at the site's source (VB-1585)
    const given = booth ? booth.waterDay !== undefined && booth.waterDay >= ended : dry < 1;
    ate(st, p, eat, need, cold, ...M_sim_thirst.dayEnd(st, p, given, !!booth && booth.marshDay === ended));
    if (j.bed !== null && !j.back && stayOver(st, j, eat < need - 1e-9))
      issue(st, { actor: j.pawn, verb: 'comeHome', source: 'pawn' });
  }
}
// ---- a lodger: a stay at a bed, by the verbs lodge and comeHome (design: Sleeping away from home) ----
// The walking hours between two tiles, by the route a pawn would take (its estimate of the walk).
const walkHours = (st: State, from: number, to: number) =>
  from === to ? 0 : routeCost(st.w, route(st, from, to)) / SPEED;
const houseOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead].house;
// The pack for `days` planned away: a ration a day, at most AWAY.pack.
const packOf = (st: State, p: Pawn, days: number) => Math.min(days, AWAY.pack) * rationOf(st, p);
// Why pawn id cannot lodge at tile `at` (args {why, days, jobs, host, barn, until, walk}), or null: it is at home with a household that has a farm, the
// household can spare the whole pack from its food above its seed (one with nothing to spare sends nobody), and a guest's bed is in a
// house of another household whose head says yes (it does not dislike the guest).
function lodgeWhy(st: State, id: number, at: number, args: VerbArgs['lodge'] | undefined) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household],
    o: VerbArgs['lodge'] = args || {};
  if (st.agents[id].away !== undefined) return `pawn ${id} is away from home already`;
  if (!hh || hh.dissolved || hh.farmstead === null) return `pawn ${id} has no home to go out from`;
  if (typeof o.why !== 'string' || !o.why) return 'a stay names why the pawn is away';
  if (!(Number.isInteger(o.days) && o.days >= 1)) return 'a stay plans a whole number of days, one or more';
  if (o.jobs !== undefined && !Array.isArray(o.jobs)) return 'the tasks of a stay must be a list';
  if (o.until !== undefined && !(o.until > st.t)) return 'a stay for an occasion ends after now';
  if (o.walk !== undefined && !(o.walk >= 0)) return 'a walk is a number of hours';
  if (o.barn && (o.host === undefined || o.host === null)) return "a bed in a barn is in a host's barn";
  if (o.host !== undefined && o.host !== null) {
    const host = st.households[o.host];
    if (host && host.id === hh.id) return `there is no other household ${o.host} to stay with`;
    const why = hostWhy(st, id, host);
    if (why) return why;
  } else if (!(Number.isInteger(at) && at >= 0 && at < st.w.N)) return `there is no tile ${at}`;
  else {
    // a booth's bed (VB-784): for its household and whom its maker let in, BOOTH.sleeps at most
    const b = M_sim_building.boothAt(st, at);
    if (b) {
      if (!M_sim_building.boothOpenTo(st, b, id)) return `the booth at tile ${at} is not for pawn ${id}`;
      if (st.away.filter((s) => s.bed === at && s.roof === 'booth').length + packingFor(st, b, at) >= BOOTH.sleeps)
        return `the booth at tile ${at} sleeps ${BOOTH.sleeps}, and its beds are taken`;
    }
  }
  const R = 1 / st.ECON.uncooked,
    spare = Math.max(0, Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain')) / R;
  return spare + 1e-9 < packOf(st, p, o.days) ? `the household has no food to spare for the pack` : null;
}
// The pawns booth b is open to that walk home to pack for a bed at tile `at` (agent.packing, VB-1175): its beds are theirs already.
function packingFor(st: State, b: Booth, at: number) {
  let n = 0;
  if (b.by === null) throw new Error(`booth at tile ${b.tile} has no household`);
  for (const id of [...st.households[b.by].members, ...b.guests]) {
    const t = st.agents[id] && st.agents[id].packing;
    if (t && t.at === at && (t.args.host === undefined || t.args.host === null)) n++;
  }
  return n;
}
// The roof over a bed on tile b: a standing booth's (VB-784), else the open sky.
const roofAt = (st: State, b: number) => {
  return M_sim_building.boothAt(st, b) ? 'booth' : 'none';
};
// The booth at tile t is gone (sim/building's rot): the stays that slept under it are under the open sky.
const unroof = (st: State, t: number) => {
  for (const s of st.away) if (s.bed === t && s.roof === 'booth') s.roof = 'none';
};
// Booth b is raised (sim/building): the stays at its tile under the open sky that it is open to sleep under its roof, BOOTH.sleeps at most.
function roofOver(st: State, b: Booth) {
  let n = st.away.filter((s) => s.bed === b.tile && s.roof === 'booth').length;
  for (const s of st.away)
    if (n < BOOTH.sleeps && s.bed === b.tile && s.roof === 'none' && M_sim_building.boothOpenTo(st, b, s.pawn)) {
      s.roof = 'booth';
      n++;
    }
}
// A lodger's own judgement (VB-1172; design: a stay of more than a night or two wants a booth): one that will sleep under the open sky
// at its bed for more than BOOTH.worth nights, where no booth stands or is staked, stakes one there (the verb raiseBooth, as the played
// pawn may), and works its wood and its raising before the tasks it came for. The played pawn's own rule is the player's while it is
// commanded or its automatic behaviour is off (unplanned).
function stakeIfRough(st: State, a: Agent, days: number) {
  const s = stayOf(st, a.id);
  // a lodger's (a journey's bed is no bed under the open sky)
  if (!s || !s.jobs || s.roof !== 'none' || s.host !== undefined || s.bed === null || !(days > BOOTH.worth)) return;
  if (Kin.unplanned(st, a.id) || M_sim_building.stakedAt(st, s.bed)) return;
  const bid = st.boothSeq;
  if (issue(st, { actor: a.id, verb: 'raiseBooth', target: s.bed, source: 'pawn' }) === true)
    s.jobs.unshift(`timber:o${bid}`, `timber:o${bid}b`, `booth:o${bid}`);
}
// Pawn a lodges (the verb `lodge`, its only caller): it lets go of what it has in hand, takes its pack from its household's food above
// the seed, and its stay is open; the verb walks it to its bed (sim/agents' goHome reads the bed). With args.host its bed is that
// household's house, roof 'house'; else tile `at`, under the open sky until a booth is built there.
function lodge(st: State, a: Agent, at: number, args: VerbArgs['lodge']) {
  const p = st.pawns[a.id];
  if (p.household === null) throw new Error(`pawn ${a.id} has no household to lodge from`);
  const hh = st.households[p.household],
    host = args.host === undefined || args.host === null ? null : st.households[args.host],
    b = host ? houseOf(st, host) : at,
    s: Stay = {
      id: nextStay(st),
      pawn: a.id,
      why: args.why,
      bed: b,
      roof: host ? 'house' : roofAt(st, b),
      food: 0,
      from: hh.farmstead,
      to: b,
      jobs: [...(args.jobs || [])],
      walk: args.walk === undefined ? walkHours(st, houseOf(st, hh), b) : args.walk,
    };
  if (host) s.host = host.id;
  if (host && args.barn) s.roof = 'barn';
  if (args.until !== undefined) s.until = args.until;
  setDown(st, a);
  provide(st, s, [hh], packOf(st, p, args.days));
  open(st, s);
  emit(st, 'lodged', s); // its stay is open, its pack taken at the house (sim/gathering: its dealer loads, VB-302)
}
// @state agent.packing: absent, or {at, args}: the lodge it was asked to make while away from its house (VB-1175, from VB-302): it walks
//   home, and packs there (the verb lodge again, from its door). Its household's store is in its barn, so the pack and a dealer's load
//   are taken where the household's goods are, never from where the pawn happened to stand.
// Whether pawn a stands at its household's house, or in its yard (AWAY.yard).
const atHouse = (st: State, a: Agent) => {
  const hid = st.pawns[a.id].household;
  if (hid === null) throw new Error(`pawn ${a.id} has no household to be at the house of`);
  return hexSteps(st.w, tileAt(st, ...placeOf(st, a)), houseOf(st, st.households[hid])) <= AWAY.yard;
};
// Pawn a, asked to lodge while away from its house, will pack at home first (the verb lodge walks it there: no stay is open yet).
function homeToPack(st: State, a: Agent, at: number, args: VerbArgs['lodge']) {
  setDown(st, a);
  a.packing = { at, args };
}
// Pawn a is home with a lodge to pack for: it lodges now, from its door, if it still may (else it stays home).
function packed(st: State, a: Agent) {
  const t = a.packing;
  delete a.packing;
  if (!t || !st.pawns[a.id].alive) return;
  issue(st, { actor: a.id, verb: 'lodge', target: t.at, args: t.args, source: 'pawn' });
}
// Why pawn id cannot come home from a stay, or null: it lodges away and has not turned for home yet.
function comeHomeWhy(st: State, id: number) {
  const s = stayOf(st, id);
  return s && s.bed !== null && !s.back ? null : `pawn ${id} is not lodging away from home`;
}
// Pawn a turns for home (the verb `comeHome`, its only caller): its bed is its household's house again; the verb walks it there, now in
// the working hours, else when its day starts (dayAway). Its stay ends when it is home (atBed).
function comeHome(st: State, a: Agent) {
  stayIn(st, a.id).back = true;
}
// Whether lodger s's stay is over at its meal: its household changed (it wed, its head died: from is no longer its farm), it went hungry
// (`hungry`: its pack fell short) or is ill (health below HEALTH.riskBelow), or its pack is down to the walk home's ration (none for a walk
// home within the day: it eats at home that night).
function stayOver(st: State, s: Stay, hungry: boolean) {
  const p = st.pawns[s.pawn],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || hh.farmstead !== s.from) return true;
  if (hungry || p.health < HEALTH.riskBelow) return true;
  if (s.walk === undefined) return false; // no walk named: its pack is never down to the walk home's ration
  return s.food <= rationOf(st, p) * (Math.ceil(s.walk / TRAVEL.dayWalk) - 1) + 1e-9;
}
// A lodger's water comes before its tasks (VB-1601; design.md, Water by the site: water first, and walked for). Under a booth it takes
// the booth's fetch while that stands open (sim/building: one trip covers all the booth sleeps, and who draws drinks). Under the open
// sky there is no pot to fetch for, so it goes to the site's source for its own drink (the verb `drink`), once a day, before it has
// drunk that day; where the verb refuses (no source in reach) it is not asked again that day (stay.noWater). True if it set out.
function waterFirst(st: State, a: Agent, s: Stay) {
  if (s.host !== undefined || s.bed === null) return false;
  if (s.roof === 'booth') {
    const key = `boothwater:o${(M_sim_building.boothAt(st, s.bed) || { id: -1 }).id}`;
    return st.jobs.has(key) && issue(st, { actor: a.id, verb: 'work', target: key, source: 'planner' }) === true;
  }
  const day = Math.floor(st.t / DAY);
  if (st.pawns[a.id].drank >= day * DAY || s.noWater === day) return false;
  if (issue(st, { actor: a.id, verb: 'drink', source: 'pawn' }) === true) return true;
  s.noWater = day;
  return false;
}
// The evening (VB-1610): one who sleeps in a booth and has come to its bed after work, free, takes the booth's fetch that stands open, as a
// household's hand is called to its water then (sim/day eveningCall), and carries it to its end after dark (the kind is lived by). From
// the end of work to MATCH.day.evening, each hour (sim/clock); a pass over the open stays.
function eveningWater(st: State) {
  for (const s of st.away) {
    if (s.roof !== 'booth' || s.back || s.host !== undefined || s.bed === null) continue;
    const a = st.agents[s.pawn];
    if (!a || a.job || a.path || travelling(a) || !st.pawns[s.pawn].alive || tileAt(st, a.x, a.y) !== s.bed) continue;
    waterFirst(st, a, s);
  }
}
// The working day of the pawns away (sim/clock, before the household's day): of the free pawns `idle`, each lodger takes the first open
// task of those its stay names, and no other (no chore of its house, no help, no idling about); one with none left, or turned for home,
// walks home. The others, for the household's day; `idle` itself when none is away.
function dayAway(st: State, idle: Agent[]) {
  let rest: Agent[] | null = null;
  for (let i = 0; i < idle.length; i++) {
    const a = idle[i];
    if (a.away === undefined || travelling(a)) {
      if (rest) rest.push(a);
      continue;
    }
    const s = stayIn(st, a.id);
    if (!s.jobs && s.until === undefined) {
      // a journey's stay (a carrier's, a fetcher's: no tasks named) between its legs, as one opened this very step: its course is the
      // journey's (sim/journeys), not a lodger's day (the extended tier's bands, 27 Nov 2026: market tiny seed 7 threw here)
      if (rest) rest.push(a);
      continue;
    }
    if (!rest) rest = idle.slice(0, i);
    if (s.back) {
      issue(st, { actor: a.id, verb: 'goHome', source: 'pawn' });
      continue;
    }
    if (s.until !== undefined) {
      // at an occasion's bed (VB-295): it waits to be asked to its days, and turns for home once they are over
      if (st.t >= s.until) issue(st, { actor: a.id, verb: 'comeHome', source: 'pawn' });
      continue;
    }
    if (waterFirst(st, a, s)) continue;
    let got = false;
    for (const key of s.jobs ?? []) {
      const j = st.jobs.get(key);
      if (j && issue(st, { actor: a.id, verb: 'work', target: key, source: 'planner' }) === true) {
        got = true;
        break;
      }
    }
    // its work is done, or none is open; one whose booth is staked at its bed waits for its wood and its raising to be posted (VB-1172)
    if (!got && !M_sim_building.stakedAt(st, s.bed)) issue(st, { actor: a.id, verb: 'comeHome', source: 'pawn' });
  }
  return rest || idle;
}
// The site workers' lodging (VB-787; design.md, Settling in steps, 3): of the free pawns `idle` in the first hours of the working day, a
// member of a site's party who works there (sim/sites worksAt), its trail blazed, whose walk there and back is over AWAY.walk, lodges at
// the site's booth tile with a pack for the days its work wants (AWAY.pack at most), the site's jobs its stay's: there it stakes and
// raises its booth (stakeIfRough) and works; with none open it comes home (dayAway). Tried once a day a pawn (site.tried), so one whose
// household cannot spare the pack stays and works at home. One near enough works there from home, as any job. The pawns not set out.
function siteLodgers(st: State, idle: Agent[], c: Cal) {
  if (!st.sites.length || c.hour < WORK[0] || c.hour >= WORK[0] + 2) return idle;
  const day = Math.floor(st.t / DAY);
  let out: Agent[] | null = null;
  for (let i = 0; i < idle.length; i++) {
    const a = idle[i],
      s = a.away === undefined && !travelling(a) ? Sites.siteOf(st, a.id) : null,
      keep = () => out && out.push(a);
    if (!s || s.stage !== 'building' || s.booth === null || s.tried[a.id] === day || !Sites.worksAt(st, s, a.id)) {
      keep();
      continue;
    }
    s.tried[a.id] = day;
    const hid = st.pawns[a.id].household,
      hh = hid === null ? null : st.households[hid],
      walk = hh && hh.farmstead !== null ? walkHours(st, houseOf(st, hh), s.booth) : 0;
    if (2 * walk <= AWAY.walk) {
      keep();
      continue;
    }
    const workers = s.party.all.filter((id: number) => Sites.worksAt(st, s, id)).length,
      days = Math.max(1, Math.min(AWAY.pack, Math.ceil(Sites.hoursLeft(st, s) / (workers * (WORK[1] - WORK[0])))));
    const args = { why: 'site', days, jobs: Sites.jobKeys(s), walk };
    if (!Kin.leaves(st, a.id)) {
      keep(); // the last keeper at home with a child under 7 weighs the stay, which brings the child nothing, and walks (VB-1693)
      continue;
    }
    if (issue(st, { actor: a.id, verb: 'lodge', target: s.booth, args, source: 'pawn' }) === true)
      out ||= idle.slice(0, i);
    else keep();
  }
  return out || idle;
}
// A pawn away has come to its bed (sim/agents' arrived): one that turned for home is home, and its stay ends; what is left of its pack
// goes into its household's meals, and the herds it brought home are by the farm.
function atBed(st: State, a: Agent) {
  const s = stayOf(st, a.id);
  if (!s || !s.back || s.bed === null) return;
  const hid = st.pawns[a.id].household;
  if (hid === null) throw new Error(`pawn ${a.id} has no household to go home to`);
  const hh = st.households[hid];
  close(st, s);
  packHome(st, s, hh);
  // what it made away and carried home (a salt trip's salt, sim/saltpan)
  const carry = s.carry || {};
  for (const good in carry) Stores.put(st, hh, good, carry[good], good === 'salt' ? 'saltboil' : 'away');
  driveHome(st, hh, a.id);
}
// What sim/agents tells of the pawns away (sim/events): one away is at its bed; a booth over beds is gone or raised.
on('atBed', 'sim/away', atBed);
// A pawn away made a good there (sim/saltpan: a salt trip's boiling): it carries it, to bring home at its stay's end.
function carryAway(st: State, e: { stay: Stay; good: string; n: number }) {
  const stay = e.stay;
  if (!stay.carry) stay.carry = {};
  stay.carry[e.good] = (stay.carry[e.good] || 0) + e.n;
}
on('carryAway', 'sim/away', carryAway);
on('homeToPack', 'sim/away', packed); // VB-1175: home, with a lodge to pack for
on('boothGone', 'sim/away', unroof); // VB-784: a booth rotted away
on('boothRaised', 'sim/away', roofOver); // VB-1172: a booth raised where pawns lodge
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    comeHome: Record<string, any>;
    lodge: { barn?: any; days?: any; host?: any; jobs?: string[]; until?: any; walk?: any; why?: any };
  }
}
// lodge(tile, {why, days, jobs, host}) (VB-783; design.md, Sleeping away from home): walk to the tile and sleep there, working only
// the tasks `jobs` names, on a pack of a ration a day for `days` (at most AWAY.pack) from the household's food above its seed; with
// `host`, a guest in that household's house (in its barn with `barn`), with its head's yes (sim/away lodgeWhy); with `until`, at an
// occasion's bed until that hour (VB-295); `walk`, the hours there by the walker's estimate, else by its route
register('lodge', {
  name: 'Lodge away',
  does: 'Go out to work away from home for some days, on a pack of food, as a guest or in a booth.',
  check: (st: State, c) => free(st, c.actor) || lodgeWhy(st, c.actor, c.target, c.args),
  run: (st: State, c) => {
    const a = st.agents[c.actor];
    if (!atHouse(st, a)) {
      homeToPack(st, a, c.target, c.args); // it packs at its house (VB-1175, from VB-302)
      return goHome(st, a);
    }
    lodge(st, a, c.target, c.args);
    stakeIfRough(st, a, c.args.days);
    goHome(st, a); // to its bed
  },
});
// comeHome: a pawn lodging away turns for home, now in the working hours or when it is outdoors, else at 6:00; its stay ends at home
register('comeHome', {
  name: 'Come home',
  does: 'A person lodging away turns for home.',
  check: (st: State, c) => living(st, c.actor) || comeHomeWhy(st, c.actor),
  run: (st: State, c) => {
    const a = st.agents[c.actor],
      h = cal(st.t).hour;
    comeHome(st, a);
    if (a.inside && (h < WORK[0] || h >= WORK[1])) return; // it walks when its day starts (sim/away dayAway)
    release(st, a);
    goHome(st, a);
  },
});
export {
  AWAY,
  open,
  close,
  provide,
  packLeft,
  packHome,
  nextStay,
  bedAt,
  turn,
  unlodge,
  feedAway,
  dayAway,
  eveningWater,
  siteLodgers,
  lodgeWhy,
};
