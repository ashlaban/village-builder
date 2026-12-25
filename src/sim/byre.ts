// @sys sim/byre [material]: daily barn hay and spoilage, fodder, the autumn count and the head's verb cull (VB-679), slaughter, milk where the herd
import type { JobKind, Post, GoalKind, GoalStep } from './kinds.ts';
import type { NeedCtx } from './foodneed.ts';
import type {
  Household,
  State,
  Job,
  Agent,
  Farmstead,
  Herd,
  CattleHerd,
  SheepHerd,
  Beast,
  Sheep,
  CattleCull,
  SheepCull,
} from '../types.ts';
import type { Cal } from './rules.ts';
import { MATCH } from './roles.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { inForce } from './customs.ts';
import * as Norms from './norms.ts';
import { HERD, WORK, DAY, YEAR_DAYS, SEASON_DAYS, BUILD, cal, stallAhead } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { SOIL } from './crops.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import { register, issue } from './commands.ts';
import { next as rnd } from './rng.ts';
import { hexSteps } from './hex.ts';
import { log, atFarm, atHousehold, living } from './records.ts';
import { unherded, milkFactor, unshorn } from './grazing.ts';
import { herdsOf, dailyHay, winterNeed, hayHeld, stalled, years, bullsNear, inMilk } from './herds.ts';
import * as M_sim_droving from './droving.ts';
import { dayLoss } from './goods.ts';
import { addFood, larderOf, takeAll, spoilFood } from './larder.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as M_sim_facilityrecords from './facilityrecords.ts';
import { trample } from './fields.ts';
import { doyOf, hayOver, onHayEnd, windowEnd } from './windows.ts';
import { isStanding } from './landyear.ts';
import { fenceCondition } from './belongings.ts';
import { kind, jobs, goals, sharedRule } from './tasks.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    cattleInCrop: { holder: number; keeper: number };
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    haySpoilt: number;
    fodderDay: number;
    milkDay: number;
  }
}
// is, shearing at the fold, and hunger in the byre
// @state household.haySpoilt: written here

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/byre', {
  slaughter: { keep: 'generation' },
  spoiled: { keep: 'generation' },
  cattleInCrop: { keep: 'generation' },
});

// A herd's cull[]: animals to slaughter, {id (within the herd), head (cattle head id) or sheep ('ewe'|'ram'|'lamb') and lot (how many
// of them, VB-1682), lean}; herd.cullSeq numbers them. herd.lean counts stall days without fodder since the last count; herd.unfed stall
// days running without full hay (VB-134).

// Stall days still to come after the day c, while in the byre.
const stallLeft = (c: Cal) => (stalled(c) ? stallAhead(c) : 0);
// ---- need (VB-299; design.md, The fair: Need): an animal is worth 1.5 times its customary worth to a household with none of its kind (the
// same kind of cattle; any sheep), its worth otherwise, and nothing if the household's hay will not carry it through the winter: the stall
// days still to come, or a whole stall period outside it. Giving one up costs what taking it back would bring. Allocates nothing. ----
const ANIMAL = { none: 1.5 };
// A lot of sheep marked for slaughter stands as at most this many slaughter jobs at once, each of one animal (VB-1682).
const SLAUGHTER = { atOnce: 6 };
// An entry of `animals`: a head of cattle, or the sheep of a kind (n of them); its hay a stall day and room in the byre, of one, and
// its value to the household.
type AnimalRef =
  { herd: CattleHerd; head: Beast; sheep?: undefined } | { herd: SheepHerd; sheep: Sheep; head?: undefined };
type Animal = AnimalRef & { n: number; hay: number; room: number; value: number };
function headsOf(st: State, hh: Household, good: { kind: string; subtype?: string | null }) {
  let n = 0;
  for (const id of hh.herds) {
    const hd = st.herds[id];
    if (hd.species !== good.kind) continue;
    if (hd.species === 'sheep') n += hd.ewes + hd.rams + hd.lambs;
    else for (const h of hd.head) if (h.kind === good.subtype) n++;
  }
  return n;
}
Rules.contribute({
  rule: 'need',
  source: 'sim/byre',
  key: 'animal',
  label: 'An animal, and hay for the winter',
  tunables: ['HERD.hay', 'HERD.stall'],
  value: (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of an animal read without a good');
    const kind = c.good.kind;
    if ((kind !== 'cattle' && kind !== 'sheep') || c.n === 0) return 0;
    if (!c.hh) throw new Error('need of an animal read without a household');
    const left = stallAhead({ doy: Math.floor(st.t / DAY) % YEAR_DAYS });
    if (kind !== 'sheep' && c.good.subtype === null) throw new Error('need of an animal with no subtype ' + c.good.id);
    const hay = kind === 'sheep' ? HERD.hay.ewe : HERD.hay[c.good.subtype ?? ''],
      worth = Norms.norm('worth', c.good.id);
    let daily = 0;
    for (const id of c.hh.herds) daily += dailyHay(st.herds[id]);
    const heads = headsOf(st, c.hh, c.good),
      k = Math.abs(c.n),
      sign = c.n > 0 ? 1 : -1;
    let v = 0;
    for (let i = 0; i < k; i++) {
      const after = c.n > 0 ? daily + (i + 1) * hay : daily - i * hay; // the herd's day of hay with this head
      if (hayHeld(st, c.hh) < after * left) break; // hay short: this head, and every further one, is worth nothing to keep
      v += (c.n > 0 ? heads + i === 0 : heads - 1 - i === 0) ? ANIMAL.none * worth : worth;
    }
    return sign * v;
  },
});
const houseOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead].house;
const marked = (herd: CattleHerd, head: Beast) => (herd.cull || []).some((e) => e.head === head.id);
// The breeding male a farm relies on: the youngest bull of a year or more within reach not already marked for slaughter (an older one
// goes once a young one can follow it), and whether another farm's ram, or a second ram of the herd, is within reach.
function keptBull(st: State, house: number) {
  const live = bullsNear(st, house, 1).filter((b) => !marked(b.herd, b.head));
  return live.sort((a, b) => b.head.born - a.head.born || a.head.id - b.head.id)[0] || null;
}
// The rams of a flock not already marked for slaughter: another farm relies on those alone, as on a bull.
const ramsLeft = (hd: SheepHerd) => hd.cull.reduce((n, e) => n - (e.sheep === 'ram' ? e.lot : 0), hd.rams);
const otherRam = (st: State, herd: Herd, house: number) =>
  st.herds.some(
    (hd) =>
      hd !== herd &&
      hd.species === 'sheep' &&
      hd.household !== null &&
      ramsLeft(hd) > 0 &&
      hexSteps(st.w, house, houseOf(st, st.households[hd.household])) <= HERD.reach,
  );
// The household's animals not yet marked for slaughter, least valuable first: {herd, head or sheep, n, hay (a stall day, of one), room
// (in the byre, of one), value}: a head of cattle one entry (n 1), the sheep of a kind one entry of n (VB-1682: as many entries as kinds,
// not as animals, so that a cull is linear in the entries, not the flock). Order (Agreed, 31 Oct): rams and bulls not needed, ewe lambs,
// ewes, heifer calves, bull calves, heifers, steers, cows (oldest first), the bull the farms rely on, the only ram in reach, oxen last.
function animals(st: State, hh: Household, all = false) {
  // all: those marked for slaughter too
  const out: Animal[] = [],
    house = houseOf(st, hh),
    H = HERD.hay,
    bull = keptBull(st, house);
  for (const herd of herdsOf(st, hh)) {
    if (herd.species === 'cattle') {
      for (const h of herd.head) {
        if (!all && marked(herd, h)) continue;
        let v = (
          {
            calf: h.sex === 'f' ? 3 : 3.5,
            heifer: 4,
            steer: 4.5,
            cow: 5 + Math.max(0, 12 - years(st, h)) / 20,
            ox: 7,
          } as Record<string, number>
        )[h.kind];
        if (h.kind === 'bull') v = bull && bull.head === h ? 6 : 0.5;
        out.push({ herd, head: h, n: 1, hay: H[h.kind], room: h.kind === 'calf' ? 0.5 : 1, value: v });
      }
    } else {
      const n = { ewe: herd.ewes, ram: herd.rams, lamb: herd.lambs };
      if (!all) for (const e of herd.cull || []) n[e.sheep] -= e.lot;
      const only = !otherRam(st, herd, house) && n.ram > 0 ? 1 : 0;
      const lot = (sheep: Sheep, k: number, value: number) => {
        if (k > 0) out.push({ herd, sheep, n: k, hay: H[sheep], room: 0, value });
      };
      lot('lamb', n.lamb, 1);
      lot('ewe', n.ewe, 2);
      lot('ram', only, 6);
      lot('ram', n.ram - only, 0.5);
    }
  }
  return out.sort((x, y) => x.value - y.value);
}
// Marks a head of cattle, or n sheep of a kind, for slaughter: one entry.
function cullOne(a: AnimalRef, lean: boolean, n = 1) {
  if (a.herd.species === 'cattle' && a.head) a.herd.cull.push({ id: a.herd.cullSeq++, head: a.head.id, lean });
  else if (a.herd.species === 'sheep' && a.sheep)
    a.herd.cull.push({ id: a.herd.cullSeq++, sheep: a.sheep, lot: n, lean });
}
// How many of a lot of animals (an entry of `animals`) bring `need` down to `have`, each taking `unit` off it: at least 1, at most the lot.
const enough = (a: Animal, need: number, have: number, unit: number) =>
  Math.max(1, Math.min(a.n, Math.ceil((need - have) / unit)));
// Words for the log: "Rosa, an old ewe and 3 ram lambs", from a Map of words to how many.
const PLURAL: Record<string, string> = {
  'a lamb': 'lambs',
  'a ram lamb': 'ram lambs',
  'an old ewe': 'old ewes',
  'a ewe': 'ewes',
  'a ram': 'rams',
};
function listWords(n: Map<string, number>) {
  const parts = [...n].map(([x, k]) => (k === 1 ? x : `${k} ${PLURAL[x] || x}`));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
}
// The option of the custom `stocking` in force in the household's village, a key of HERD.margins (its head counts; the custom is his norm).
const marginOf = (st: State, hh: Household) => inForce(st, 'stocking', st.farmsteads[hh.farmstead].village);
// The cattle and rams of `list` (household hh's animals) that the count sends to slaughter whatever the hay: the old, the bulls and rams
// not needed for breeding, the male young beyond the oxen's replacements and a future bull.
function unneeded(st: State, hh: Household, list: Animal[]) {
  const out = new Set<Animal>();
  let replacements = Math.max(0, 2 - list.filter((a) => a.head && a.head.kind === 'ox').length);
  let futureBull = bullsNear(st, houseOf(st, hh), 0).some((b) => years(st, b.head) < HERD.keepBullUnder);
  for (const a of list) {
    const h = a.head;
    if (h) {
      if (HERD.old[h.kind] && years(st, h) >= HERD.old[h.kind] && !(h.kind === 'bull' && a.value >= 6))
        out.add(a); // the farms' only bull stays
      else if (h.kind === 'bull' && a.value < 1) out.add(a);
      else if (h.kind === 'steer' || (h.kind === 'calf' && h.sex === 'm')) {
        if (h.kind === 'calf' && !futureBull) futureBull = true;
        else if (replacements > 0) replacements--;
        else out.add(a);
      }
    } else if (a.sheep === 'ram' && a.value < 1) out.add(a);
  }
  return out;
}
// The ram lambs of a flock, half its lambs, that go at the count
function ramLambs(st: State, herd: SheepHerd, house: number) {
  const males = Math.round(herd.lambs / 2);
  return males && !herd.rams && !otherRam(st, herd, house) ? males - 1 : males; // a ram lamb is kept to serve the ewes
}
// The hay the winter takes of household hh's animals beside its ewes: those the count will keep (no `unneeded`, no ram lambs) and none
// already marked for slaughter (sim/flock, VB-2236)
function hayBesideEwes(st: State, hh: Household) {
  const list = animals(st, hh),
    sent = unneeded(st, hh, list),
    house = houseOf(st, hh);
  let hay = 0;
  for (const a of list) {
    if (a.sheep === 'ewe' || sent.has(a)) continue;
    const n = a.sheep === 'lamb' && a.herd.species === 'sheep' ? a.herd.lambs - ramLambs(st, a.herd, house) : a.n;
    hay += a.hay * Math.min(a.n, n);
  }
  return hay * HERD.stallDays;
}
// The autumn count (autumn day 8): old animals go; bulls and rams not needed for breeding go; male young beyond the oxen's replacements
// and a future bull go; half the lambs, the ram lambs, go; then, while the hay (with what still lies mown on the meadows) cannot carry the
// winter's need × margin, or the byre is over full, the least valuable animal goes.
function autumnCount(st: State, hh: Household) {
  const f = st.farmsteads[hh.farmstead],
    house = houseOf(st, hh),
    names = new Map<string, number>();
  let gone = 0;
  for (const herd of herdsOf(st, hh)) {
    herd.cull = [];
    herd.lean = 0;
  }
  const go = (a: AnimalRef & { n?: number }, word?: string, k = a.n ?? 0) => {
    cullOne(a, false, k);
    const w = a.head ? a.head.name : word || `a ${a.sheep}`;
    names.set(w, (names.get(w) || 0) + k);
    gone += k;
  };
  let list = animals(st, hh);
  const sent = unneeded(st, hh, list);
  for (const a of list) {
    if (sent.has(a)) go(a);
    else if (a.sheep === 'ewe') {
      let old = 0;
      for (let k = 0; k < a.n; k++) if (rnd(st.rng.herds) < HERD.oldEwe) old++;
      if (old) go(a, 'an old ewe', old);
    }
  }
  for (const herd of herdsOf(st, hh)) {
    if (herd.species !== 'sheep') continue;
    const males = ramLambs(st, herd, house);
    if (males > 0) go({ herd, sheep: 'lamb' }, 'a ram lamb', males);
  }
  const hay = hayHeld(st, hh);
  list = animals(st, hh);
  const margin = HERD.margins[marginOf(st, hh)];
  let need = list.reduce((s, a) => s + a.hay * a.n, 0) * HERD.stallDays * margin,
    room = list.reduce((s, a) => s + a.room * a.n, 0);
  while (list.length && (need > hay + 1e-6 || room > HERD.byre)) {
    const short = need > hay + 1e-6,
      i = short ? 0 : list.findIndex((a) => a.room > 0),
      a = list[i],
      unit = a.hay * HERD.stallDays * margin,
      k = short ? enough(a, need, hay + 1e-6, unit) : 1; // a lot of sheep has no room in the byre: room culls cattle, one at a time
    if (k === a.n) list.splice(i, 1);
    else a.n -= k;
    need -= unit * k;
    room -= a.room * k;
    go(a, undefined, k);
  }
  if (gone)
    log(st, `The autumn count at ${f.name}: ${listWords(names)} ${gone === 1 ? 'goes' : 'go'} to slaughter.`, {
      kind: 'slaughter',
      n: gone,
      ...atFarm(f),
    });
}
// When the hay left will not last the stall days to come, the household slaughters at once what it must; that meat is lean.
function emergency(st: State, hh: Household, c: Cal) {
  const left = stallLeft(c);
  if (!left) return;
  const list = animals(st, hh);
  let need = list.reduce((s, a) => s + a.hay * a.n, 0) * left,
    n = 0;
  for (let i = 0; i < list.length && need > Stores.heldOf(hh, 'hay'); i++) {
    const a = list[i],
      k = enough(a, need, Stores.heldOf(hh, 'hay'), a.hay * left); // a lot of sheep by its count (VB-1682), not one entry an animal
    need -= a.hay * left * k;
    cullOne(a, true, k);
    n += k;
  }
  if (n) {
    emit(st, 'planAsks', { household: hh.id }); // as the cull's (below)
    log(
      st,
      `Hay runs short at ${st.farmsteads[hh.farmstead].name}: ${n === 1 ? 'an animal' : `${n} animals`} must be slaughtered now.`,
      {
        kind: 'slaughter',
        n,
        ...atHousehold(st, hh),
      },
    );
  }
}
// ---- the slaughter's deadline (Kim, 25 Dec 2026): an animal marked goes before the hay is out ----
// The last day of the year (past its end, in the spring to come) household hh's barn feeds its herds in full at today's feeding, the marked
// among them: a day's hay leaves the barn as the day begins (byreDay), and none before they are housed. Null with none to feed, where the
// hay lasts the stall, or before the haymaking is over, when the winter's hay is not yet made.
function hayLasts(st: State, hh: Household, c: Pick<Cal, 'season' | 'sday'>) {
  const doy = doyOf(c),
    housed = stalled({ doy });
  if (!housed && !hayOver(c)) return null;
  const need = herdsOf(st, hh).reduce((s, hd) => s + dailyHay(hd), 0);
  if (!(need > 0)) return null;
  const days = Math.floor(Stores.heldOf(hh, 'hay') / need + 1e-9);
  return days >= stallAhead({ doy }) ? null : (housed ? doy : HERD.stall[0] - 1) + days;
}
onHayEnd((st, j, c) => (j.owner.type === 'household' ? hayLasts(st, st.households[j.owner.id], c) : null));
// The rise of a slaughter's urgency as the hay's end nears: as the reaping's before the frost (sim/fieldwork frostNear).
function hayNear(st: State, j: Job, c: Cal, U: Record<string, number>) {
  const last = windowEnd(st, j, c);
  return last === null ? 0 : Math.max(0, SEASON_DAYS - 1 - (last - doyOf(c))) / U.reapFrostPerDay;
}
// The cull lists hold only animals that are still there.
function tidy(herd: Herd) {
  if (herd.species === 'cattle') {
    const ids = new Set(herd.head.map((h) => h.id));
    herd.cull = herd.cull.filter((e) => ids.has(e.head));
    return;
  }
  const n = { ewe: herd.ewes, ram: herd.rams, lamb: herd.lambs };
  for (const e of herd.cull) {
    e.lot = Math.min(e.lot, n[e.sheep]);
    n[e.sheep] -= e.lot;
  }
  herd.cull = herd.cull.filter((e) => e.lot > 0);
}
// An animal of the herd dies or is slaughtered: it leaves the herd. Returns its kind, or null when it is no longer there.
function remove(herd: Herd, e: { head?: number; sheep?: Sheep }) {
  if (e.head !== undefined) {
    if (herd.species !== 'cattle') return null; // never: a head is of the cattle
    const i = herd.head.findIndex((h) => h.id === e.head);
    if (i < 0) return null;
    return herd.head.splice(i, 1)[0].kind;
  }
  if (herd.species !== 'sheep' || e.sheep === undefined) return null; // never: the sheep of a flock
  const k = `${e.sheep}s` as const;
  if (!(herd[k] > 0)) return null;
  herd[k]--;
  return e.sheep;
}
// The slaughter is done: the animal (one of a lot of sheep) leaves the herd, its meat goes into the larder fresh; a beast of the cattle
// gives its hide too, for leather (VB-911, sim/leather: the kind declared it, and nothing took it).
function slaughterDone(st: State, herd: Herd, entry: CattleCull | SheepCull, hh: Household) {
  const cull: (CattleCull | SheepCull)[] = herd.cull,
    i = cull.indexOf(entry);
  if (i < 0) return;
  const e = cull[i];
  if (!('sheep' in e) || --e.lot <= 0) cull.splice(i, 1);
  const kind = remove(herd, e),
    n = kind ? HERD.meat[kind] * (e.lean ? HERD.lean : 1) : 0;
  if (kind) {
    addFood(st, hh, 'meat', n);
    Stores.record(st, hh, 'meat', n, 'meat');
    if (herd.species === 'cattle') Stores.put(st, hh, 'hide', 1, 'slaughter');
  }
}
// Milked (VB-135): each cow in milk gives HERD.milk rations, less for the lean days of the winter, and half after a grazing day by the
// farm with no herder (VB-136: milked in the morning, the cows give what yesterday's grazing made); part is churned to butter that keeps,
// the rest is drunk fresh within the day; no more is churned than brings the butter held to its head's chosen level (VB-698; by default
// all). Butter keeps only salted (Kim, 6 Dec): it is churned as far as the household's salt goes, HERD.saltPerButter a ration; without
// salt the milk is drunk fresh (Kim, 14 Dec 2026: unsalted butter is not stored).
function milkDone(st: State, hh: Household, c: Cal, j: Job | null = null) {
  let cows = 0,
    lost = 0,
    elsewhere = false;
  const f = milkFactor(st, hh); // a crowded pasture lowers the milk (VB-709, sim/grazing)
  for (const herd of herdsOf(st, hh)) {
    // a herd is milked where it is (VB-679), once a day: one that went out to pasture, or came home, since the job was posted waits for
    // the next
    if (!toMilk(st, herd, c)) continue;
    if (j && !milkedAt(herd, j)) {
      elsewhere = true;
      continue;
    }
    herd.milked = c.day;
    const un = unherded(st, herd, c),
      n =
        (inMilk(st, herd, c).length + inMilkEwes(st, herd, c) * (HERD.eweMilk / HERD.milk)) *
        (1 - Math.min(HERD.leanMax, HERD.leanPer * herd.lean)) *
        (un ? HERD.herding.milk : 1);
    cows += n * (un ? 1 : f);
    if (!un) lost += n * (1 - f);
  }
  if (!elsewhere) hh.milkDay = c.day;
  if (lost > 0) Stores.record(st, hh, 'milk', lost * HERD.milk, 'milkbite');
  const r = cows * HERD.milk,
    level = Targets.target(st, hh, 'butter'),
    butter = Math.max(
      0,
      Math.min(r * HERD.butter, level - Stores.heldOf(hh, 'butter'), Stores.heldOf(hh, 'salt') / HERD.saltPerButter),
    );
  if (r <= 0) return;
  addFood(st, hh, 'milk', r - butter);
  Stores.record(st, hh, 'milk', r - butter, 'milk');
  if (!(butter > 0)) return;
  Stores.take(st, hh, 'salt', butter * HERD.saltPerButter, 'salting');
  Stores.put(st, hh, 'butter', butter, 'butter');
}
// Butter and salt meat as made goods (VB-698). Butter's need (Kim, 14 Dec 2026): HERD.butterNeed a member put by for the winter, while
// the cows are in the byre falling in a line to nothing at the spring's turn-out (butterNeedOf), so that the winter eats it (sim/hunger);
// the churning is not capped by it (its level: all the milk gives, as far as the salt goes), but by the head's chosen level. Salt meat is what the
// meat gives, its need HERD.meatNeed a member put by for the winter as butter's (meatNeedOf), its level all the meat (Infinity); a head's
// target caps the salting, the fresh meat left to be eaten or spoil. Their top
// bound: what is held, and what the cows give over a summer as far as the salt goes, or the fresh meat and the herds' carcasses.
// The stall's days, from autumn's housing to spring's turn-out (HERD.stall).
const STALL_DAYS = (HERD.stall[1] - HERD.stall[0] + YEAR_DAYS) % YEAR_DAYS;
// A winter store household hh wants put by: `each` a living member, whole until the herds are housed (`full`: always whole, the tier of
// its keeping), then falling with the days of the stall left (Kim, 14 Dec 2026: the need lasts until the spring).
function winterNeedOf(st: State, hh: Household, each: number, full = false) {
  const n = each * hh.members.filter((id) => st.pawns[id].died === null).length;
  if (full) return n;
  const c = cal(st.t);
  return stalled(c) ? (n * (stallLeft(c) + 1)) / STALL_DAYS : n;
}
const butterNeedOf = (st: State, hh: Household, full = false) => winterNeedOf(st, hh, HERD.butterNeed, full);
const meatNeedOf = (st: State, hh: Household, full = false) => winterNeedOf(st, hh, HERD.meatNeed, full);
// The byre's stores (Kim, 14 Dec 2026): each loses a day's part of its yearly share of all that is held (sim/goods keeping), whatever
// the household needs.
const KEPT = ['butter', 'salt meat', 'smoked meat', 'dried fish', 'salt herring'];
function spoilStores(st: State, hh: Household) {
  for (const good of KEPT) {
    const held = Stores.heldOf(hh, good);
    if (!(held > 0)) continue;
    const lost = dayLoss(st, good, held);
    if (lost > 0) Stores.take(st, hh, good, lost, 'spoilage');
  }
}
const cattleOf = (hd: Herd) => (hd.species === 'cattle' ? hd.head : []);
Targets.made({
  good: 'butter',
  unit: 'ration',
  whole: false,
  need: (st: State, hh: Household) => butterNeedOf(st, hh),
  most: (st: State, hh: Household) => {
    let cows = 0;
    for (const id of hh.herds) for (const h of cattleOf(st.herds[id])) if (h.kind === 'cow') cows++;
    // over a summer's milking, as far as the salt held goes
    const a = cows * HERD.milk * HERD.butter;
    return Math.ceil(
      Stores.heldOf(hh, 'butter') +
        Math.min(a * (YEAR_DAYS - STALL_DAYS), Stores.heldOf(hh, 'salt') / HERD.saltPerButter),
    );
  },
  held: (st: State, hh: Household) => Stores.heldOf(hh, 'butter'),
  level: () => Infinity, // all the milk gives, as far as the salt goes
});
Targets.made({
  good: 'salt meat',
  unit: 'ration',
  whole: false,
  need: (st: State, hh: Household) => meatNeedOf(st, hh),
  most: (st: State, hh: Household) => {
    let n = Stores.heldOf(hh, 'salt meat') + larderOf(hh, 'meat');
    for (const id of hh.herds) {
      const hd = st.herds[id];
      for (const h of cattleOf(hd)) n += HERD.meat[h.kind] || 0;
      if (hd.species !== 'cattle') n += HERD.meat.ewe * hd.ewes + HERD.meat.ram * hd.rams + HERD.meat.lamb * hd.lambs;
    }
    return Math.ceil(n);
  },
  held: (st: State, hh: Household) => Stores.heldOf(hh, 'salt meat'),
  level: () => Infinity, // all the meat, as far as the salt goes
});
// Salted: the fresh meat keeps as salt meat does (sim/goods), as far as the household's salt goes, HERD.saltPerRation a ration (VB-700);
// the rest is smoked and keeps worse (HERD.smokeLoss), so a household without salt is worse off, not barred. The changes booked in the ledger.
function saltDone(st: State, hh: Household) {
  const n = takeAll(hh, 'meat');
  if (!(n > 0)) return;
  const salted = Math.min(n, Stores.heldOf(hh, 'salt') / HERD.saltPerRation),
    smoked = n - salted;
  if (salted > 0) Stores.take(st, hh, 'salt', salted * HERD.saltPerRation, 'salting');
  Stores.record(st, hh, 'meat', -n, 'salting');
  if (salted > 0) Stores.put(st, hh, 'salt meat', salted, 'salting');
  if (smoked > 0) Stores.put(st, hh, 'smoked meat', smoked, 'salting');
}
// The hay household hh's barn would lose today with no barn standing: by hay's keeping (sim/goods), a share a year of all held; mown hay
// still on a meadow is untouched (VB-159). One reckoning for the doing (spoilHay) and the head's weighing of a barn (sim/projectmenu).
const hayLoss = (st: State, hh: Household) => dayLoss(st, 'hay', Stores.heldOf(hh, 'hay'));
// Barn hay spoils by winters of the animals now; BUILD.barn.loss as much on a farm with a barn (VB-255; the hay only, VB-1898).
function spoilHay(st: State, hh: Household) {
  let lost = hayLoss(st, hh);
  if (!(lost > 0)) return;
  if (hh.farmstead !== null && M_sim_facilityrecords.standing(st, st.farmsteads[hh.farmstead], 'barn'))
    lost *= BUILD.barn.loss; // a barn halves it (VB-255)
  hh.haySpoilt = (hh.haySpoilt || 0) + Stores.take(st, hh, 'hay', lost, 'spoilage');
}
// At the start of each game day: food past its day spoils; in the byre the herds eat their hay (a herd unfed starveDays running loses its
// least valuable animal each day), a day without fodder is a lean day; an emergency slaughter when hay runs short. The autumn count is the
// calendar's (sim/clock, CALENDAR: autumnCounts, on HERD.countDay, after this).
// ---- a herd with no herder (VB-136; docs/review-animals.md, G7) ----
// Yesterday the cattle stayed by the farm (sim/clock, CALENDAR: strays): where a stretch of the village's fence is broken (below
// HERD.stray.below) beside a standing crop of the village, they get in with HERD.stray.chance: the crop nearest their grazing spot loses
// HERD.stray.loss of its yield (sim/fields), and its holder remembers "Cattle in our crop" about the holder of the household that keeps
// the stretch: the farm of the village whose house is nearest it, as the village fence was shared out among the farms (the Westgöta law
// made its keeper liable).
function stray(st: State, hh: Household, herd: CattleHerd) {
  const w = st.w,
    v = st.villages[st.farmsteads[hh.farmstead].village];
  let best = null;
  for (const s of v.fence) {
    if (fenceCondition(st, s) >= HERD.stray.below) continue;
    for (const fid of v.farmsteads) {
      const g = st.farmsteads[fid];
      if (g.household === null) continue;
      for (const fd of g.fields) {
        if (!isStanding(fd) || !s.edges.some((e: { tile: number }) => hexSteps(w, e.tile, fd.tile) <= 1)) continue;
        const d = hexSteps(w, herd.home, fd.tile);
        if (!best || d < best.d) best = { s, g, fd, d };
      }
    }
  }
  if (!best || rnd(st.rng.herds) >= HERD.stray.chance) return;
  const { s, g, fd } = best,
    f = st.farmsteads[hh.farmstead];
  trample(fd);
  log(st, `${f.name}'s cattle got into the crop at ${g.name} through a broken fence.`, {
    kind: 'cattleInCrop',
    ...atFarm(g),
  });
  let keeper = null,
    kd = Infinity;
  for (const fid of v.farmsteads) {
    const k = st.farmsteads[fid];
    if (k.household === null) continue;
    const d = hexSteps(w, s.tile, k.house);
    if (d < kd) {
      kd = d;
      keeper = k;
    }
  }
  const holder = g.household === null ? null : st.households[g.household].holder, // never null: a farm with a household
    kept = keeper && keeper.household !== null ? st.households[keeper.household].holder : null;
  if (st.cenv && holder !== null && kept !== null && kept !== undefined && holder !== kept)
    emit(st, 'cattleInCrop', { holder, keeper: kept });
}
function byreDay(st: State, c: Cal) {
  for (const liveId of st.liveHouseholds || []) {
    const hh = st.households[liveId];
    if (hh.dissolved) continue;
    const spoilt = spoilFood(st, hh);
    for (const l of spoilt) Stores.record(st, hh, l.kind, -l.n, 'spoilage'); // the larder's losses in the ledger (VB-683)
    if (spoilt.length) {
      const meat = spoilt.filter((l) => l.kind === 'meat').reduce((s, l) => s + l.n, 0);
      if (meat >= 1)
        log(
          st,
          `${Math.round(meat)} rations of meat spoiled at ${st.farmsteads[hh.farmstead].name}: nobody salted it.`,
          {
            kind: 'spoiled',
            n: Math.round(meat),
            ...atHousehold(st, hh),
          },
        );
    }
    if (hh.manure > 0) hh.manure *= Math.pow(1 - SOIL.rot, 1 / YEAR_DAYS); // the heap rots and washes away (balance review)
    spoilHay(st, hh);
    spoilStores(st, hh);
    if (!hh.herds.length) continue;
    const herds = herdsOf(st, hh);
    for (const herd of herds) tidy(herd);
    if (!stalled(c)) continue;
    const yesterday = { doy: (c.doy + 47) % 48 };
    if (stalled(yesterday) && c.doy !== HERD.stall[0] && hh.fodderDay !== c.day - 1)
      for (const herd of herds)
        herd.lean += M_sim_facilityrecords.standing(st, st.farmsteads[hh.farmstead], 'byre') ? 1 : HERD.openLean; // in the open: faster (VB-1665)
    const need = herds.reduce((s, hd) => s + dailyHay(hd), 0);
    if (Stores.heldOf(hh, 'hay') >= need) {
      Stores.take(st, hh, 'hay', need, 'fodder');
      for (const herd of herds) herd.unfed = 0;
    } else {
      if (Stores.heldOf(hh, 'hay') > 0) Stores.take(st, hh, 'hay', Stores.heldOf(hh, 'hay'), 'fodder');
      for (const herd of herds) {
        herd.unfed++;
        if (herd.unfed < HERD.starveDays) continue;
        const a = animals(st, hh, true).find((x) => x.herd === herd) || null; // the weakest: young first, marked or not
        if (!a) continue;
        remove(herd, a.head ? { head: a.head.id } : { sheep: a.sheep });
        tidy(herd);
        log(
          st,
          `Hunger in the byre at ${st.farmsteads[hh.farmstead].name}: ${a.head ? a.head.name : `a ${a.sheep}`} died.`,
          {
            kind: 'herdDeath',
            n: 1,
            ...atHousehold(st, hh),
          },
        );
      }
    }
    emergency(st, hh, c);
  }
  if (stalled(c)) for (const id of [...(st.herdsAway || [])]) starveAway(st, st.herds[id]);
}
// A herd standing away from its byre (st.herdsAway, sim/droving) has no hay where it stands and nobody to feed it (VB-1682): each stall
// day it goes unfed, and from starveDays running its least valuable lot dies each day (the sheep of one kind, young first, or a head of
// cattle), as there is no hay there to carry any of it. This bounds a herd left away by the hay, as the autumn count bounds one at home.
const WEAK = ['calf', 'heifer', 'steer', 'cow', 'bull', 'ox'];
function starveAway(st: State, herd: Herd) {
  herd.unfed = (herd.unfed || 0) + 1;
  if (herd.unfed < HERD.starveDays) return;
  let what = null,
    n = 0;
  if (herd.species === 'sheep') {
    const k = herd.lambs > 0 ? 'lambs' : herd.ewes > 0 ? 'ewes' : herd.rams > 0 ? 'rams' : null;
    if (!k) return;
    n = herd[k];
    herd[k] = 0;
    what = n === 1 ? `a ${k.slice(0, -1)}` : `${n} ${k}`;
  } else {
    let h = null;
    for (const x of herd.head) if (!h || WEAK.indexOf(x.kind) < WEAK.indexOf(h.kind)) h = x;
    if (!h) return;
    remove(herd, { head: h.id });
    what = h.name;
    n = 1;
  }
  tidy(herd);
  if (herd.at === undefined) return; // never: a herd away stands at a farm
  const f = st.farmsteads[herd.at];
  log(st, `Hunger at ${f.name}: ${what} left standing there with no hay died.`, {
    kind: 'herdDeath',
    n,
    ...atFarm(f),
  });
  M_sim_droving.emptied(st, herd); // its last animal gone, it no longer stands there (VB-1709)
}
// Ewes in milk now (VB-144): those that lambed this spring, from turn-out to the end of summer.
const inMilkEwes = (st: State, herd: Herd, c: Cal) =>
  herd.species !== 'sheep' || stalled(c) || c.doy >= HERD.eweEnd ? 0 : Math.min(herd.lambed || 0, herd.ewes);
// Whether the herd has animals in milk not yet milked on the day of c.
const toMilk = (st: State, herd: Herd, c: Cal) =>
  herd.milked !== c.day && (inMilk(st, herd, c).length > 0 || inMilkEwes(st, herd, c) > 0);
const milkEwes = (st: State, hh: Household, c: Cal) => herdsOf(st, hh).reduce((s, hd) => s + inMilkEwes(st, hd, c), 0);
// Summer day 1 (VB-144): each sheep of a year or more has grown a fleece, to be shorn at the fold (the job `shear`, VB-679): the flock is
// kept in until it is (sim/grazing's driveOut), and a fleece still on the sheep at the end of summer is shed and lost (sim/herds, unshorn).
// The wool is spun at home (sim/textile, VB-362).
function shearing(st: State) {
  for (const hd of st.herds) {
    if (hd.species !== 'sheep') continue;
    if (hd.household === null || !(hd.ewes + hd.rams > 0)) delete hd.fleece;
    else hd.fleece = hd.ewes + hd.rams;
  }
}
// The flock is shorn (the job `shear`): a fleece for each sheep of a year or more still in it (one sold or dead meanwhile gives none).
// Only the flocks at the fold are shorn (VB-1175, from VB-674): one out with a herder or standing at another farm keeps its fleece.
function shearDone(st: State, hh: Household, c: Cal) {
  for (const herd of herdsOf(st, hh)) {
    if (herd.species !== 'sheep' || !byFold(herd)) continue; // cattle have no fleece
    const n = Math.min(unshorn(herd, c), herd.ewes + herd.rams);
    if (herd.fleece !== undefined) delete herd.fleece;
    if (n > 0) Stores.put(st, hh, 'wool', n, 'shear'); // spun at home (sim/textile, VB-362)
  }
}
// Whether the herd waits at its household's fold: not out with a herder, nor standing at another farm (sim/droving).
const byFold = (herd: Herd) => herd.herder == null && herd.at === undefined;
// The fleeces of the household's flocks waiting at its fold on day c.
const atFold = (st: State, hh: Household, c: Cal) => {
  let n = 0;
  for (const herd of herdsOf(st, hh)) if (byFold(herd)) n += unshorn(herd, c);
  return n;
};
// Fed and mucked out: the day's dung goes on the heap (VB-137).
function fodderDone(st: State, hh: Household, c: Cal) {
  hh.fodderDay = c.day;
  for (const herd of herdsOf(st, hh)) {
    hh.manure +=
      herd.species === 'cattle' ? SOIL.cattle * herd.head.length : SOIL.sheep * (herd.ewes + herd.rams + herd.lambs);
  }
}
// Fodder: hours a day by the size of the herds.
const fodderOf = (herds: Herd[]) =>
  HERD.fodder[0] +
  herds.reduce(
    (s, hd) =>
      s + (hd.species === 'cattle' ? HERD.fodder[1] * hd.head.length : HERD.fodder[2] * (hd.ewes + hd.rams + hd.lambs)),
    0,
  );
const fodderHours = (st: State, hh: Household) => fodderOf(herdsOf(st, hh));
// The hours of household hh's foddering on the day of c as its head reckons the days ahead: its herds standing away counted too (a
// move's landing, sim/camp: they are driven home and foddered there); 0 out of the stall season or with no animals.
function fodderAhead(st: State, hh: Household, c: Cal) {
  if (!stalled(c)) return 0;
  const herds = [
    ...herdsOf(st, hh),
    ...(st.herdsAway || []).map((id) => st.herds[id]).filter((hd) => hd.household === hh.id),
  ];
  return herds.some((hd) => (hd.species === 'cattle' ? hd.head.length : hd.ewes + hd.rams + hd.lambs) > 0)
    ? fodderOf(herds)
    : 0;
}
const hasAnimals = (st: State, hh: Household) =>
  herdsOf(st, hh).some((hd) => (hd.species === 'cattle' ? hd.head.length : hd.ewes + hd.rams + hd.lambs) > 0);
// The hours of a milking of the animals in milk of `herds` on the day of c (0 with none in milk, or the herds in the byre): the job's.
function milkHours(st: State, herds: Herd[], c: Cal) {
  if (stalled(c)) return 0;
  const cows = herds.reduce((s, hd) => s + inMilk(st, hd, c).length, 0),
    ewes = herds.reduce((s, hd) => s + inMilkEwes(st, hd, c), 0);
  return cows || ewes ? HERD.milkHours[0] + HERD.milkHours[1] * cows + HERD.eweHours * ewes : 0;
}
// The hours of household hh's daily byre work of `kind` (fodder, milk) on the day of c, as its job would be posted then; 0 where none
// would be (VB-1906: read by the head's estimate of the season's daily routines, sim/estimate setLeft).
const dayHours = (st: State, hh: Household, kind: string, c: Cal) =>
  kind === 'fodder'
    ? stalled(c) && hasAnimals(st, hh)
      ? fodderHours(st, hh)
      : 0
    : kind === 'milk' && (hh.herds.length || hh.larder.length)
      ? milkHours(st, herdsOf(st, hh), c)
      : 0;
// The byre's jobs for a household now: [key, kind, extra]; refreshJobs posts them.
function byreJobs(st: State, hh: Household, c: Cal) {
  const out: [string, string, Record<string, unknown>, (number | null)?][] = [];
  if (stalled(c) && hh.fodderDay !== c.day && hasAnimals(st, hh))
    out.push([`fodder:h${hh.id}:${c.day}`, 'fodder', { hours: fodderHours(st, hh) }]);
  for (const id of hh.herds) {
    const herd = st.herds[id];
    // a lot of sheep stands as up to SLAUGHTER.atOnce jobs, each the slaughter of one (VB-1682)
    for (const e of herd.cull)
      for (const key of slaughterKeys(hh, herd, e))
        out.push([key, 'slaughter', { herd, entry: e, hours: HERD.slaughter[herd.species] }]);
  }
  const meat = hh.larder.length ? larderOf(hh, 'meat') : 0;
  if (meat > 0 && Stores.heldOf(hh, 'salt meat') < Targets.target(st, hh, 'salt meat'))
    out.push([`salt:h${hh.id}`, 'salt', { hours: Math.max(1, meat / HERD.saltPerHour) }]);
  // milking from 6:00 while the herds are out (VB-135); the cows in milk are counted only then (no cow is in milk in the byre, VB-227)
  const due = hh.milkDay !== c.day && c.hour >= WORK[0] ? herdsOf(st, hh).filter((hd) => toMilk(st, hd, c)) : [],
    milk = milkHours(st, due, c);
  if (milk > 0) out.push([`milk:h${hh.id}:${c.day}`, 'milk', { hours: milk }, milkSite(hh, due)]);
  // shearing at the fold (VB-679), while the flock waits there with its fleeces
  const fleeces = atFold(st, hh, c);
  if (fleeces > 0) out.push([`shear:h${hh.id}`, 'shear', { hours: HERD.shearHours * fleeces }]);
  return out;
}
// Where the household's herds still to be milked (`due`) are milked (VB-679): at the byre while they are by the farm, at the day's
// pasture while a herder has them out (the milker walks to them; a flock waiting at the fold to be shorn is milked next); null for the
// house.
function milkSite(hh: Household, due: Herd[]) {
  if (!hh.pasture) return null;
  for (const herd of due) if (herd.herder != null) return hh.pasture.tile;
  return null;
}
// Whether the herd is where the milking job j is (VB-679): out with its herder for a job at the pasture, by the farm for one at the byre.
const milkedAt = (herd: Herd, j: Job) => (j && j.site !== j.farm.house ? herd.herder != null : herd.herder == null);
// The autumn count of every household with herds (sim/clock, CALENDAR, on HERD.countDay): its head's act, the verb `cull` (VB-679) with
// no list, so that the count's rule chooses (autumnCount), as every head's default; a played head may then choose otherwise by the verb.
function autumnCounts(st: State) {
  for (const liveId of st.liveHouseholds || []) {
    const hh = st.households[liveId];
    if (hh.dissolved || !hh.herds.length) continue;
    if (hh.holder === null) continue; // a household acts through its head (VB-2130)
    issue(st, { actor: hh.holder, verb: 'cull', target: hh.id, source: 'pawn' });
  }
}
// ---- the cull, a head's choice (VB-679) ----
// Why `actor` cannot choose household id's cull now (args.animals the list, or none for the count's rule), or null: it is the head (a
// household with none, its own act), the household lives with herds, and each animal named is one of its herds' (cattle by head, sheep by
// kind, no more of a kind than the flock holds beside those the short hay already sends). Any time of the year (Kim, 12 Dec 2026: cull
// any time, the hay alert warning before the winter); the count's rule (no list) is the autumn count's.
function cullWhy(st: State, actor: number, id: number, args: { animals?: any } | null | undefined) {
  const hh = Number.isInteger(id) ? st.households[id] : null;
  if (!hh || hh.dissolved || hh.farmstead === null) return `there is no household ${id}`;
  if (!Number.isInteger(actor)) return `only the head of the household chooses the cull`;
  const why = living(st, actor);
  if (why) return why;
  if (hh.holder !== actor) return `pawn ${actor} is not the head of the household: only its head chooses the cull`;
  if (!hh.herds.length) return `the household has no animals`;
  const list = args && args.animals;
  if (list === undefined) return null;
  if (!Array.isArray(list)) return 'the animals to cull are a list';
  const sheep = new Map(),
    heads = new Set();
  for (const e of list) {
    const herd = e && hh.herds.includes(e.herd) ? st.herds[e.herd] : null;
    if (!herd) return `herd ${e && e.herd} is not household ${id}'s`;
    if (herd.species === 'cattle') {
      if (!herd.head.some((h) => h.id === e.head) || heads.has(e.head))
        return `there is no head ${e.head} to cull in herd ${herd.id}`;
      if (herd.cull.some((x) => x.lean && x.head === e.head))
        return `head ${e.head} already goes to slaughter: the hay is short`;
      heads.add(e.head);
    } else {
      if (!['ewe', 'ram', 'lamb'].includes(e.sheep)) return 'a sheep culled is a ewe, a ram or a lamb';
      const k = `${herd.id}.${e.sheep}`;
      sheep.set(k, (sheep.get(k) || 0) + 1);
      const lean = herd.cull.reduce((t, x) => t + (x.lean && 'sheep' in x && x.sheep === e.sheep ? x.lot : 0), 0);
      if ((sheep.get(k) ?? 0) + lean > herd[`${e.sheep as Sheep}s` as const])
        return `herd ${herd.id} has no more ${e.sheep}s to cull`;
    }
  }
  return null;
}
// The head's own list (the verb `cull` with args.animals): it replaces the count's, the slaughter forced by short hay (lean) kept.
function chooseCull(st: State, hh: Household, list: { herd: number; head?: number; sheep?: Sheep }[]) {
  const f = st.farmsteads[hh.farmstead],
    names = new Map(),
    word = (w: string) => names.set(w, (names.get(w) || 0) + 1);
  for (const herd of herdsOf(st, hh))
    if (herd.species === 'cattle') herd.cull = herd.cull.filter((e) => e.lean);
    else herd.cull = herd.cull.filter((e) => e.lean);
  for (const e of list) {
    const herd = st.herds[e.herd];
    if (herd.species === 'cattle') {
      const head = herd.head.find((h) => h.id === e.head);
      if (!head) continue; // never: the check found it
      cullOne({ herd, head }, false);
      word(head.name);
    } else if (e.sheep) {
      cullOne({ herd, sheep: e.sheep }, false);
      word(`a ${e.sheep}`);
    }
  }
  const c = cal(st.t),
    what = c.season === 2 && c.doy >= HERD.countDay ? 'The autumn count' : 'The cull';
  log(
    st,
    list.length
      ? `${what} at ${f.name}: ${listWords(names)} ${list.length === 1 ? 'goes' : 'go'} to slaughter.`
      : `${what} at ${f.name}: every animal is kept.`,
    { kind: 'slaughter', n: list.length, ...atFarm(f) },
  );
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    cull: { animals?: any };
  }
}
// cull(household, {animals}) (VB-679): the head chooses which animals go to slaughter, at any time of the year; with no list, the count's rule
// chooses (autumnCount: old animals, males not needed, what the hay cannot carry), which every head makes on the count day.
register('cull', {
  name: 'Choose the cull',
  does: 'The head chooses which animals go to slaughter.',
  check: (st: State, c) => cullWhy(st, c.actor, c.target, c.args),
  run: (st: State, c) => {
    const hh = st.households[c.target],
      list = c.args && c.args.animals;
    if (list === undefined) autumnCount(st, hh);
    else chooseCull(st, hh, list);
    // the plan's review today posts the slaughters: they may be due with the hay before its next planning day
    if (marks(st, hh)) emit(st, 'planAsks', { household: hh.id });
  },
});
// ---- the cull as a task of the plan (Kim, 12 Dec 2026: the Cull act on the house; a household planned by hand does only what it plans) ----
// cull: the slaughter of every animal marked for it (the head's choice, the count's rule, the short hay's), at the house (the task's tile).
// Its steps are the slaughter jobs by their keys (byreJobs), so that a hand-planned household's suggested slaughters are planned; it is
// met when nothing is marked any more.
const slaughterKeys = (hh: Household, herd: Herd, e: CattleCull | SheepCull) =>
  Array.from(
    { length: 'sheep' in e ? Math.min(e.lot, SLAUGHTER.atOnce) : 1 },
    (_, k) => `slaughter:h${hh.id}:${herd.id}.${e.id}${k ? `/${k}` : ''}`,
  );
type CullWhere = { hh: Household; tile: number };
const marks = (st: State, hh: Household) => {
  let n = 0;
  for (const herd of herdsOf(st, hh)) for (const e of herd.cull) n += 'sheep' in e ? e.lot : 1;
  return n;
};
const cullGoal: GoalKind = {
  noun: 'cull',
  mark: null,
  kinds: ['slaughter'],
  which: ['culled', 'gone'],
  keyed: true,
  at: (st: State, hid: number, tile: number): CullWhere | null => {
    const hh = st.households[hid],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    return !f || hh.dissolved || f.house !== tile ? null : { hh, tile };
  },
  none: (tile: number) => `animals are culled at the household's house, not at ${tile}`,
  why: (st: State, { hh }: CullWhere) => (marks(st, hh) ? null : 'no animal is marked for slaughter'),
  steps: (st: State, _hid: number, { hh }: CullWhere): GoalStep[] => {
    const n = marks(st, hh);
    if (!n) return [];
    const keys = herdsOf(st, hh).flatMap((herd) => herd.cull.flatMap((e) => slaughterKeys(hh, herd, e)));
    return [{ kind: 'slaughter', n, from: -Infinity, keys }];
  },
  gone: (st: State, { hh }: CullWhere) => (marks(st, hh) ? null : 'culled'),
  deadline: (st: State, _hid: number | null, { hh }: CullWhere) => {
    const c = cal(st.t),
      last = hayLasts(st, hh, c);
    return last === null ? null : { t: (c.day + last - doyOf(c)) * DAY + WORK[1], what: 'the end of the hay' };
  },
};
goals('sim/byre', { cull: [cullGoal, 2150] });
// Each household's cattle left by the farm yesterday may stray into a crop (sim/clock, CALENDAR: strays; VB-136).
function strays(st: State, c: Cal) {
  for (const liveId of st.liveHouseholds || []) {
    const hh = st.households[liveId];
    if (hh.dissolved) continue;
    for (const id of hh.herds) {
      const herd = st.herds[id];
      if (herd.species === 'cattle' && herd.head.length && unherded(st, herd, c)) stray(st, hh, herd);
    }
  }
}
// By the byre door, left of the cottage (the page draws the byre there); at the pasture, among the herd (a milking there, VB-679).
const byreSpot = (st: State, a: Agent, j: Job) =>
  j.site === j.farm.house
    ? [st.w.hx[j.farm.house] - 20 + a.ox * 0.3, st.w.hy[j.farm.house] + 5 + a.oy * 0.2]
    : [st.w.hx[j.site] + a.ox * 0.5, st.w.hy[j.site] + a.oy * 0.4];
// The byre's work at the cottage, for a household with herds or meat in its larder: fodder, slaughter, salting, milking (sim/byre).
function byreWork(st: State, hh: Household, f: Farmstead, c: Cal, post: Post) {
  if (hh.herds.length || hh.larder.length)
    for (const [key, kind, extra, site] of byreJobs(st, hh, c)) post(key, site ?? f.house, { farm: f, ...extra }, kind);
}
// Whether a byre stands on the farm of job j's household.
const byreStands = (st: State, j: Job) => {
  const hh = j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null,
    f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  return !!(f && M_sim_facilityrecords.standing(st, f, 'byre'));
};
// The job kinds (sim/kinds joins them into KINDS; a kind's fields are described there).
const KINDS: Record<string, JobKind> = {
  fodder: kind({
    words: {
      verb: 'Feeding and mucking out in the byre',
      go: 'Going to the byre',
      // VB-1670: on a farm with no byre standing (farmstead.byre, sim/byrehouse) the animals are foddered where they stand
      of: (st: State, j: Job) =>
        byreStands(st, j) ? {} : { verb: 'Foddering the animals', go: 'Going to the animals' },
      name: 'Fodder the animals',
      label: 'Byre',
    },
    where: {
      at: ['byre'],
      needs: ['hay'],
      gives: ['manure'],
      anim: 'gather',
      spot: byreSpot,
    },
    work: {
      hours: 1,
      hands: 1,
      type: 'husbandry',
    },
    find: {
      window: { from: WORK[0] - 1 },
      available: byreWork,
    },
    value: {
      urgency: (st: State, j: Job, c, U) => U.fodder,
    },
    rhythm: { every: 1 }, // its hours reserved before anything authored (VB-1755)
    ends: {
      done: (st: State, j: Job, hh: Household, c) => fodderDone(st, hh, c),
    },
  }),
  milk: kind({
    words: {
      verb: 'Milking the cows',
      go: 'Going to milk the cows',
      name: 'Milk the cows',
      label: 'Milking',
    },
    where: {
      at: ['byre'],
      needs: ['cattle'],
      gives: ['milk', 'butter'],
      anim: 'milk',
      spot: byreSpot,
    },
    work: {
      hours: 0.5,
      hands: 1,
      type: 'husbandry',
    },
    find: {
      window: { from: WORK[0] },
      available: byreWork,
    },
    value: {
      urgency: (st: State, j: Job, c, U) => (c.hour < U.milkLateHour ? U.milk : U.milkLate),
    },
    rhythm: {
      every: 1, // its hours reserved before anything authored (VB-1755)
      // a recurring task from the start of work to MATCH.urgency.milkLateHour, while the household has animals in milk
      recur: { from: WORK[0], to: MATCH.urgency.milkLateHour },
      while: (st: State, hh: Household, c: Cal) => dayHours(st, hh, 'milk', c) > 0,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c) => milkDone(st, hh, c, j),
    },
  }),
  shear: kind({
    words: {
      verb: 'Shearing the sheep',
      go: 'Going to the fold to shear',
      name: 'Shear the sheep',
      label: 'Shearing',
    },
    where: {
      at: ['byre'],
      needs: ['sheep'],
      gives: ['fleece'],
      anim: 'gather',
      spot: byreSpot,
    },
    work: {
      hours: 1,
      hands: 2,
      type: 'husbandry',
    },
    find: {
      window: { from: WORK[0] },
      available: byreWork,
    },
    value: {
      urgency: (st: State, j: Job, c, U) => U.shear,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c) => shearDone(st, hh, c),
    },
  }),
  slaughter: kind({
    words: {
      verb: 'Slaughtering',
      go: 'Going to slaughter',
      name: 'Slaughter an animal',
      label: 'Slaughter',
    },
    where: {
      at: ['byre'],
      needs: ['cattle'],
      gives: ['meat', 'hide'],
      anim: 'mallet',
      spot: byreSpot,
    },
    work: {
      hours: 3,
      hands: 2,
      type: 'husbandry',
    },
    find: {
      available: byreWork,
    },
    value: {
      urgency: (st: State, j: Job, c, U) => (j.entry.lean ? U.slaughterNow : U.slaughter) + hayNear(st, j, c, U),
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => slaughterDone(st, j.herd, j.entry, hh),
    },
  }),
  salt: kind({
    words: {
      verb: 'Salting meat',
      go: 'Going home to salt the meat',
      name: 'Salt the meat',
      label: 'Salting',
    },
    where: {
      at: ['house'],
      needs: ['meat', 'salt'],
      gives: ['salt meat'],
      anim: null,
    },
    work: {
      hours: 1,
      hands: 1,
      type: 'household',
    },
    find: {
      available: byreWork,
    },
    value: {
      urgency: (st: State, j: Job, c, U) => U.salt,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => saltDone(st, hh),
    },
  }),
};
// worked indoors (VB-1820: the work step says it, sim/methods labour; no field of the kind)
M_sim_methods.labour(KINDS.salt, { inside: true });
// On load (sim/saves, VB-1945): a save from before VB-1682 marks a sheep for the cull alone
function cullLoaded(st: State) {
  for (const herd of st.herds) if (herd.cull) for (const e of herd.cull) if ('sheep' in e && e.sheep) e.lot ??= 1;
}
VB.migration(100, cullLoaded);
jobs('sim/byre', KINDS, { fodder: 170, milk: 190, slaughter: 200, shear: 210, salt: 220 });
sharedRule('sim/byre', 'farm', 30, byreWork);
export {
  butterNeedOf,
  marginOf,
  hayBesideEwes,
  KINDS,
  byreWork,
  spoilHay,
  spoilStores,
  meatNeedOf,
  hayLoss,
  autumnCounts,
  strays,
  stray,
  animals,
  autumnCount,
  emergency,
  tidy,
  slaughterDone,
  saltDone,
  milkDone,
  fodderDone,
  byreDay,
  milkEwes,
  shearing,
  shearDone,
  byreJobs,
  dayHours,
  fodderAhead,
};
