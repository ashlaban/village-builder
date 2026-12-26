// @sys sim/goods [material]: the catalog of trade goods with their materials and kinds (VB-733), grain subtype identifiers and culture's worth and propriety
import type { State } from '../types.ts';
import * as Norms from './norms.ts';
import { HERD, ECON, FISH, BREW, YEAR_DAYS, TRAVEL } from './rules.ts';
import { CROPS } from './crops.ts';
import * as Rules from './registry.ts';
import * as Workmanship from './workmanship.ts';
//   rules

// A good's keeping row (below): its shelf life by date, its yearly share lost (of the state), or why it is not lost in store.
type Keeping = { keepsDays?: number | null; yearly?: (st: State) => number; never?: string };
// A good's perish as declared: {keepsDays} by date, {yearly} by a share of the stock, or null (it does not perish in store).
type Perish = { keepsDays?: number; yearly?: boolean };
// A good as declared to declareGood: its fields, and (for a good of kinds) its material, kinds and the properties its use reads. Where
// a household keeps it: `store`, the field of the household's stores that counts it (sim/stores; absent: grain, stone, whetstones and
// cloth, which stores keeps by crop, rock, kind or grade); `whole`, counted in whole pieces (an estate hands on whole ones, sim/heirs);
// `estate: false`, not handed on when its household ends (the reason beside it). A good with no `class` is held but never traded: it
// has no customary worth and is not among goods() (hay, meals, peat ...).
// A food (VB-259; design.md, Goods and the farming year: Food, Meals; Kim, 10 Nov): a ration is only the unit, one adult's food for a
// day. worth (rations a unit), keeps (shelf life in game days; null: it does not spoil by date, as grain, which spoils in store by its
// keeping row's share instead), source (its source in the pot, VB-119: grain and flour are one, fresh and dried fish one), held (where a
// household keeps it: 'grain', its grain; 'flour', household.goods.flour; 'larder', the larder, its lots or counts, sim/larder and sim/byre;
// 'fresh', batches by the day they came in, sim/pot putFresh) and raw (it may be eaten uncooked, at no penalty: the larder's foods always,
// fresh food on a day without meals). Grain, fresh food and dried fish are cooked into meals (sim/pot); grain eaten uncooked costs
// 1 / ECON.uncooked a ration. Every food is a declared good, its row on the good (Kim, 14 Dec 2026); FOODS is the rows by name.
export type Food = {
  worth: number;
  keeps: number | null;
  source: string;
  held: 'grain' | 'flour' | 'larder' | 'fresh';
  raw: boolean;
};
type GoodSpec = {
  id: string;
  kind: string;
  subtype?: string;
  class?: string;
  store?: string;
  whole?: boolean;
  estate?: boolean;
  unit: string;
  quantum: number;
  lump: string;
  rations: number;
  keeping: boolean;
  source?: string;
  food?: Food;
  perish?: Perish | null;
  weight: number;
  material?: string;
  kinds?: string[];
  reads?: readonly string[];
  graded?: { work?: readonly string[] };
  rows?: Record<string, Record<string, number>>;
};
// A declared good, as the registry keeps it (GOODS): its spec, frozen, with its kinds, cheapest kind first, and its readers' defaults.
export type Good = {
  id: string;
  kind: string;
  subtype: string | null;
  source: string | null;
  food: Food | null;
  material: string | null;
  class: string; // '' for a good held but never traded (traded false)
  traded: boolean;
  store: string | null;
  whole: boolean;
  estate: boolean;
  unit: string;
  quantum: number;
  lump: string;
  rations: number;
  keeping: boolean;
  weight: number;
  kinds: readonly string[];
  cheapest: readonly string[];
  reads: readonly string[];
  graded: { work: readonly string[] } | null;
  perish: Perish | null | undefined;
};
// A row of a good's kind (ROWS): its good, kind and worth, the properties its use reads (numbers) and, for a graded good, its grades; a
// grade's row is the kind's row with the grade, its worth, life and work.
export interface KindRow {
  id: string;
  good: string;
  kind: string;
  worth: number;
  grades?: readonly GradeRow[];
  [prop: string]: number | string | readonly GradeRow[] | undefined;
}
export interface GradeRow extends KindRow {
  grade: number;
  life: number;
  work: number;
}
// A material's table of kinds: each kind's properties, by name (STONE).
type KindTable = Record<string, Record<string, number>>;

const GRAIN = 'grain',
  CROP_LIST = Object.freeze(Object.keys(CROPS).filter((c) => (CROPS[c].seed ?? 0) > 0)),
  CROP_GOOD: Record<string, string> = {},
  GOOD_CROP: Record<string, string> = {};
for (const c of CROP_LIST) {
  CROP_GOOD[c] = GRAIN + '/' + c;
  GOOD_CROP[GRAIN + '/' + c] = c;
}
const isGrain = (good: string) => good === GRAIN || GOOD_CROP[good] !== undefined;
function grainGood(crop: string) {
  const g = CROP_GOOD[crop];
  if (!g) throw new Error(`goods: unknown crop ${crop}`);
  return g;
}
// ---- keeping (VB-683): how each stored good is lost, one row a good, read alike by every store that holds it (a household's, the
// village's, a pawn's stake; the larder's lots, the fresh batches, the barn's hay, the ale). {keepsDays}: a lot or a batch spoils whole
// that many game days after it was put in (its food's keeps); {yearly(st)}: one share a year of all that is held, whatever the
// holder needs (Kim, 14 Dec 2026: "one rule for all"; the rates from history, sim/rules), so that a large store levels off where the
// loss meets what comes in; {never}: it is not lost in store, the reason told. ----
const KEEPING: Record<string, Keeping> = {}; // a row a key, declared at load
Rules.afterLoad('sim/goods', 0, () => Rules.byName(KEEPING)); // in the order of the names, never the load order (VB-2123)
// a food kept by date has its row from its good's food (declareGood): its days read when asked, so a test that sets them is read
const FOODS: Record<string, Food> = {}; // every food by name (declareGood), its good's row
function datedRow(id: string) {
  KEEPING[id] = Object.freeze({
    get keepsDays() {
      return FOODS[id].keeps;
    },
  });
}
KEEPING.grain = Object.freeze({ yearly: (st: State) => st.ECON.storeLoss }); // pulses are grain of their crop (sim/stores)
KEEPING.hay = Object.freeze({ yearly: () => HERD.hayLoss });
KEEPING.butter = Object.freeze({ yearly: () => HERD.butterLoss }); // the larder's counted foods (sim/byre spoilStores)
KEEPING['salt meat'] = Object.freeze({ yearly: () => HERD.meatLoss });
KEEPING['smoked meat'] = Object.freeze({ yearly: () => HERD.smokeLoss });
KEEPING['dried fish'] = Object.freeze({ yearly: () => FISH.driedLoss });
KEEPING['salt herring'] = Object.freeze({ yearly: () => FISH.herringLoss });
KEEPING.ale = Object.freeze({ yearly: () => BREW.aleLoss }); // whole barrels sour by a tally (sim/stores spoilAle)
KEEPING.meals = Object.freeze({ never: 'cooked for the coming day and eaten within it' });
KEEPING.flour = Object.freeze({ never: 'a few days of the pot ground at a time (sim/quern)' });
KEEPING.salt = Object.freeze({
  never: 'boiled dry and kept in a sack under the roof, it keeps (sim/saltpan, VB-700)',
});
KEEPING.rack = Object.freeze({ never: 'the catch waits by the rack for a day or two, then is hung (sim/drying)' });
KEEPING.stake = Object.freeze({
  never:
    "a stake is grain promised a party and kept with its household's until the move (sim/settle), lost there as that is",
});
function keepingOf(id: string): Keeping {
  const k = KEEPING[id];
  if (!k) throw new Error('goods: no keeping for ' + id);
  return k;
}
// A good's yearly share as a day's (1 - (1 - share)^(1/YEAR_DAYS)), reckoned once for a walk over many days (sim/outlook).
const daily = (share: number) => 1 - Math.pow(1 - share, 1 / YEAR_DAYS);
function dailyShare(st: State, id: string) {
  const yearly = keepingOf(id).yearly;
  if (!yearly) throw new Error('goods: no yearly share for ' + id);
  return daily(yearly(st));
}
// The day's loss of `held` units of a good kept by a yearly share.
const dayLoss = (st: State, id: string, held: number) => (held > 0 ? held * dailyShare(st, id) : 0);
// The days a good kept by date keeps (its food's keeps): a lot put in at hour t spoils at t + keepsDays * DAY.
function keepsDays(id: string): number {
  const days = keepingOf(id).keepsDays;
  if (typeof days !== 'number') throw new Error('goods: no shelf life for ' + id);
  return days;
}
// A good's perish, as the registry declares it: its keeping row (a good of no row does not perish in store).
const perishOf = (id: string): Perish | null => {
  const k = KEEPING[id];
  if (!k || k.never) return null;
  return k.keepsDays ? { keepsDays: k.keepsDays } : { yearly: true };
};
// ---- goods (VB-299; target-v2 4.3; design.md, The fair): a registry of the goods that change hands, declared at load like a rule and
// closed when the rules registry seals; code, never saved state. A good: id ('grain', 'cattle/cow'), kind and subtype, class (Norms.CLASSES:
// which exchanges custom calls proper), unit (what is counted: a ration, a barrel, a head), quantum (units that change hands at once) and
// lump (its name: a sack, a lot), rations (food a unit gives; 0 for what is not eaten), source (its source in the pot, as FOODS; null),
// perish ({keepsDays}: a lot spoils by date; {yearly: true}: a share of the stock is lost a year; null: it does not perish in store; an
// animal lives and dies as an animal): its keeping row (perishOf; VB-683), keeping (accepted beyond need, to be passed on; design.md,
// The fair, Keeping goods), weight (VB-684: what a unit weighs, in rations of TRAVEL.load, about 6 kg; 0 for an animal, which walks). ----
// ---- materials and kinds (VB-733; design.md, The metals and the stones: goods by purpose, kinds by property; design.md, "A good, its material and its
// kind"): a good is
// what it is for and is made of a material, its `material`, one of MATERIALS (`class` keeps its meaning, custom's class of exchange). A
// good with kinds lists them (at most KINDS_MAX), each a key of its material's table of properties below, and names the properties its
// use reads (`reads`); the kind is the good's subtype, 'quern/granite', carried from the material into the good, with no record for each
// item. Each good and kind is compiled at load into one frozen row ({id, good, kind, worth, ...the properties read}), read by kindRow
// without allocating. Worth is custom's row for each good and kind (sim/norms), never computed from the properties (D14). ----
const MATERIALS = Object.freeze(['stone', 'metal', 'clay', 'wood', 'ore', 'amber']),
  KINDS_MAX = 8;
// @tunable STONE: the stones' physical properties that a good's use reads, one row a rock of world/geology's ROCKS (design.md, The
// metals and the stones, The kinds; Proposed, 16 Nov, the plan of VB-702). grit: the rate a quern or a millstone of the rock grinds,
// against sandstone's even grit (granite's coarse, uneven crystals grind at 0.8, QUERN.granite of VB-009); 0 where the rock cannot be
// dressed into a grinding stone (limestone and marble are too soft, slate splits into sheets, soapstone is cut with a knife).
const STONE = Object.freeze({
  granite: Object.freeze({ grit: 0.8 }),
  limestone: Object.freeze({ grit: 0 }),
  sandstone: Object.freeze({ grit: 1 }),
  slate: Object.freeze({ grit: 0 }),
  marble: Object.freeze({ grit: 0 }),
  soapstone: Object.freeze({ grit: 0 }),
});
// @tunable ORE: the ores' richness, metal a load (design.md, The metals and the stones; VB-736, Proposed): bog ore 4 loads a bloom of iron
// (sim/ironwork oreLoads), rock iron ore 3; copper, tin and lead-silver ore 4 loads a bar at the furnace (VB-738). Kinds by world/geology's
// deposits; gold is dug as metal (VB-741).
const ORE = Object.freeze({
  bog: Object.freeze({ richness: 1 / 4 }),
  iron: Object.freeze({ richness: 1 / 3 }),
  copper: Object.freeze({ richness: 1 / 4 }),
  tin: Object.freeze({ richness: 1 / 4 }),
  leadSilver: Object.freeze({ richness: 1 / 4 }),
});
// @tunable METAL: the metals by kind (Kim, 21 Dec 2026: iron folded under the kinds umbrella), no property read yet, so no unit: iron,
// the bloom of the bloomery (sim/ironwork); copper, tin and lead bars from the furnace and bronze its alloy (VB-738), declared ahead of use.
const METAL = Object.freeze({
  iron: Object.freeze({}),
  copper: Object.freeze({}),
  tin: Object.freeze({}),
  lead: Object.freeze({}),
  bronze: Object.freeze({}),
});
// a material's table of kinds; clay and amber join with their goods
const PROPERTIES: Record<string, KindTable> = Object.freeze({ stone: STONE, ore: ORE, metal: METAL });
const ROWS: Record<string, Record<string, KindRow>> = {}; // good -> {kind -> its frozen row}; filled at load, never saved
Rules.afterLoad('sim/goods', 0, () => Rules.byName(ROWS)); // in the order of the names, never the load order (VB-2123)
const NO_KINDS = Object.freeze([]);
const refused = (id: string, fault: string) => new Error(`goods: invalid or duplicate good ${id}: ${fault}`);
function compileKinds(spec: GoodSpec): Record<string, KindRow> {
  const { id: good, kinds = NO_KINDS, material = '' } = spec,
    table = PROPERTIES[material],
    reads = spec.reads || NO_KINDS,
    rows: Record<string, KindRow> = {};
  if (!table) throw refused(good, `material ${material} has no table of kinds`);
  if (kinds.length > KINDS_MAX) throw refused(good, `more than ${KINDS_MAX} kinds`);
  if (new Set(kinds).size !== kinds.length) throw refused(good, 'a kind named twice');
  for (const kind of kinds) {
    const props = table[kind],
      id = good + '/' + kind,
      worth = Norms.customWorth(id);
    if (!props) throw refused(good, `${kind} is no kind of ${material}`);
    if (!worth) throw refused(good, `no worth row for ${id} (sim/norms)`);
    for (const p of reads)
      if (typeof props[p] !== 'number') throw refused(good, `it reads ${p}, which ${kind} has not`);
    const row: KindRow = { id, good, kind, worth, ...(spec.rows && spec.rows[kind]) }; // VB-743: numbers of the good's own, a row a kind
    for (const p of reads) row[p] = props[p];
    if (spec.graded) row.grades = gradeRows(spec, row);
    rows[kind] = Object.freeze(row);
  }
  return Object.freeze(rows);
}
// ---- workmanship (VB-761; the plan of VB-702, 13.1 and 13.4): a made good declares `graded: {work: [properties]}`, the properties of
// its kinds that a grade's `work` multiplies (the effect its use reads: a quern's grit); every grade's `life` multiplies how long a piece
// lasts, read by the good's own module from its row. Each kind's row carries `grades`, one frozen row a grade, compiled here at load:
// {id, good, kind, grade, worth (custom's worth of the kind times custom's multiplier for the grade), life, work, ...the properties read,
// those named scaled by work}, so a reader allocates nothing. The grade is not part of a good's id. ----

function gradeRows(spec: GoodSpec, row: KindRow): readonly GradeRow[] {
  const W = Workmanship.WORKMANSHIP;
  if (!spec.graded) throw new Error('goods: no grades for graded good ' + spec.id);
  const scaled = spec.graded.work || NO_KINDS;
  return Object.freeze(
    W.grades.map((_, g) => {
      const r: GradeRow = {
        ...row,
        grade: g,
        worth: row.worth * Norms.norm('workmanship', g),
        life: W.life[g],
        work: W.work[g],
      };
      for (const p of scaled) {
        const v = row[p];
        if (typeof v !== 'number') throw new Error('goods: graded good scales a property it does not read ' + spec.id);
        r[p] = v * W.work[g];
      }
      return Object.freeze(r);
    }),
  );
}
const GOODS = new Map<string, Good>();
Rules.afterLoad('sim/goods', 0, () => Rules.byName(GOODS)); // in the order of the names, never the load order (VB-2123)
// The first thing wrong with a good's declaration, or null; its kinds are checked as they are compiled (compileKinds).
function goodFault(spec: GoodSpec): string | null {
  if (!spec || typeof spec.id !== 'string') return 'no id';
  if (GOODS.has(spec.id)) return 'declared already';
  for (const k of ['kind', 'unit', 'lump'] as const) if (typeof spec[k] !== 'string') return `no ${k}`;
  if (spec.class !== undefined && !Norms.CLASSES.includes(spec.class)) return `unknown class ${spec.class}`;
  if (spec.class !== undefined && !((Norms.customWorth(spec.id) ?? 0) > 0))
    return 'traded, with no worth row (sim/norms)';
  if (spec.estate !== undefined && spec.store === undefined) return 'an estate rule, with no store';
  if (!(spec.quantum > 0)) return 'its quantum is not above 0';
  if (!(spec.rations >= 0)) return 'its rations are not 0 or more';
  if (typeof spec.keeping !== 'boolean') return 'keeping is not true or false';
  if (!(spec.weight >= 0)) return 'its weight is not 0 or more';
  if (spec.material !== undefined && !MATERIALS.includes(spec.material)) return `unknown material ${spec.material}`;
  if (spec.kinds && !Array.isArray(spec.kinds)) return 'its kinds are not a list';
  if (spec.kinds && spec.material === undefined) return 'kinds of no material';
  if (spec.graded !== undefined && !spec.kinds) return 'graded, with no kinds'; // VB-761: one of no kinds would carry its own rows
  if (spec.perish != null && !((spec.perish.keepsDays ?? 0) > 0) && spec.perish.yearly !== true)
    return 'it perishes neither by days nor by a yearly share';
  return null;
}
function declareGood(spec: GoodSpec) {
  Rules.atLoad();
  if (spec && spec.food && typeof spec.id === 'string' && !GOODS.has(spec.id)) {
    if (FOODS[spec.id] || !(spec.food.worth > 0)) throw new Error('goods: invalid or duplicate food ' + spec.id);
    FOODS[spec.id] = spec.food; // not frozen: a test may set a food's numbers for a while
    if (spec.food.keeps !== null && !KEEPING[spec.id]) datedRow(spec.id);
    spec = { ...spec, source: spec.food.source };
  }
  if (spec && spec.perish === undefined) spec = { ...spec, perish: perishOf(spec.id) };
  const fault = goodFault(spec);
  if (fault) throw refused(spec && spec.id, fault);
  const rows = spec.kinds ? compileKinds(spec) : null;
  if (rows) ROWS[spec.id] = rows;
  GOODS.set(
    spec.id,
    Object.freeze({
      subtype: null,
      source: null,
      food: null,
      material: null,
      ...spec,
      class: spec.class ?? '',
      traded: spec.class !== undefined,
      store: spec.store ?? null,
      whole: spec.whole === true,
      estate: spec.store !== undefined && spec.estate !== false,
      kinds: spec.kinds ? Object.freeze([...spec.kinds]) : NO_KINDS,
      // the kinds by customary worth, least first, ties in the order declared: what a take of the good, any kind, spends first
      cheapest: rows
        ? Object.freeze(
            (spec.kinds ?? [])
              .map((k, i: number): [number, number, string] => [rows[k].worth, i, k])
              .sort((a, b) => a[0] - b[0] || a[1] - b[1])
              .map((e) => e[2]),
          )
        : NO_KINDS,
      reads: Object.freeze([...(spec.reads || [])]),
      graded: spec.graded ? Object.freeze({ work: Object.freeze([...(spec.graded.work || [])]) }) : null,
      perish: spec.perish ? Object.freeze({ ...spec.perish }) : null,
    }),
  );
}
// The row of a good's kind ('quern', 'granite'), or undefined for a kind the good has not. Allocates nothing.
const kindRow = (good: string, kind: string): KindRow | undefined => {
  const rows = ROWS[good];
  return rows ? rows[kind] : undefined;
};
// A good's kinds, in the order declared (an empty list for a good of no kinds).
const kindsOf = (good: string) => goodOf(good).kinds;
// A good's id split at its kind: 'stone/granite' -> 'stone' and 'granite'; a good of no kinds, or the good itself, has kind null.
const baseOf = (id: string) => {
  const i = id.indexOf('/');
  return i > 0 && ROWS[id.slice(0, i)] ? id.slice(0, i) : id;
};
const kindIn = (id: string) => {
  const i = id.indexOf('/');
  return i > 0 && ROWS[id.slice(0, i)] ? id.slice(i + 1) : null;
};
// A good's word in the record's text: a metal by its kind ('iron', not 'metal/iron'), any other good by its id.
const wordOf = (id: string) => (baseOf(id) === 'metal' ? kindIn(id) || id : id);
// A good by name; a good's kind ('stone/granite', 'ore/bog') is its good.
function goodOf(id: string): Good {
  const g = GOODS.get(id) ?? (kindIn(id) !== null ? GOODS.get(id.slice(0, id.indexOf('/'))) : undefined);
  if (!g) throw new Error('goods: unknown good ' + id);
  return g;
}
// The goods the fair trades, and the goods a household's stores count in a field of their own (sim/stores, sim/heirs), by name.
const goods = () => [...GOODS.values()].filter((g) => g.traded);
const stored = () => [...GOODS.values()].filter((g) => g.store !== null);
// The goods the fair trades (design.md, Quanta and worth). Cheese is not a good yet (slice 6; wool, yarn and cloth are, VB-362);
// labour days are promises (slice 5).
// A food's row (Food above): worth, keeps, source, held, raw.
const row = (worth: number, keeps: number | null, source: string, held: Food['held'], raw: boolean): Food => ({
  worth,
  keeps,
  source,
  held,
  raw,
});
const food = (id: string, lump: string, food: Food, keeping: boolean): GoodSpec => ({
  id,
  kind: id,
  class: 'food',
  unit: 'ration',
  quantum: 10,
  lump,
  rations: 1,
  weight: 1,
  food,
  keeping,
});
// grain cooked unground gives 1 / ECON.unground a ration; flour, ground on the hand quern (sim/quern, VB-009), cooks 1 to 1
declareGood(food('grain', 'sack', row(1 / ECON.unground, null, 'grain', 'grain', false), false));
// one count in the stores, not lots (Kim, 14 Dec 2026), a share lost a year (HERD.butterLoss)
declareGood({ ...food('butter', 'lot', row(1, null, 'milk', 'larder', true), true), store: 'goods' });
declareGood({ ...food('salt meat', 'lot', row(1, null, 'meat', 'larder', true), true), store: 'goods' }); // HERD.meatLoss
// the meat without salt (VB-700), kept at home: of no class, as no custom prices it (it is not traded); HERD.smokeLoss
declareGood({
  ...food('smoked meat', 'lot', row(1, null, 'meat', 'larder', true), false),
  class: undefined,
  store: 'goods',
});
// hung on the rack (VB-300), through winter and spring; also cooked in the winter's pot
declareGood({ ...food('dried fish', 'lot', row(1, null, 'fish', 'larder', true), true), store: 'goods' }); // a count (FISH.driedLoss)
// the sea's catch salted (Kim, 6 Dec; sim/drying); as dried fish in the pot
declareGood({ ...food('salt herring', 'lot', row(1, null, 'fish', 'larder', true), true), store: 'goods' }); // a count (FISH.herringLoss)
// Foods held but never traded: of no class and no store field of their own (the larder's lots, the fresh batches, the grain of a crop).
const kept = (id: string, food: Food) =>
  declareGood({
    id,
    kind: id,
    unit: 'ration',
    quantum: 1,
    lump: 'ration',
    rations: 1,
    weight: 1,
    keeping: false,
    food,
  });
// peas, held as grain of their crop (grain/peas, sim/stores) and so spoiling and eaten uncooked as grain; in the pot a source of their
// own (VB-349)
kept('pulses', row(1, null, 'pulses', 'grain', false));
kept('meat', row(1, HERD.freshDays, 'meat', 'larder', true)); // fresh, from the slaughter
kept('milk', row(1, 1, 'milk', 'larder', true)); // fresh milk keeps a day
kept('fish', row(1, 3, 'fish', 'fresh', false)); // the catch (VB-117), cooked
kept('gathered', row(1, 3, 'gathered', 'fresh', true)); // berries, mushrooms and nuts (VB-118)
declareGood({
  id: 'ale',
  kind: 'ale',
  class: 'food',
  unit: 'barrel',
  quantum: 1,
  lump: 'barrel',
  rations: 0,
  weight: 15,
  perish: perishOf('ale'),
  keeping: false,
  store: 'goods',
  whole: true,
}); // poured for guests, not eaten as rations (VB-305); whole barrels, one count (Kim, 14 Dec 2026)
declareGood({
  id: 'hide',
  kind: 'hide',
  store: 'goods',
  whole: true,
  class: 'wares',
  unit: 'hide',
  quantum: 1,
  lump: 'hide',
  rations: 0,
  weight: 5,
  perish: null,
  keeping: true,
}); // a roe deer's hide (VB-424)
// Wool (VB-362, sim/textile), counted in fleeces and spun a quarter fleece (a hank) at a time; dealt by the two fleeces of a length of
// cloth (VB-1976; Kim, 21 Dec 2026). Bought to be spun, not kept to pass on.
declareGood({
  id: 'wool',
  kind: 'wool',
  store: 'goods',
  class: 'wares',
  unit: 'fleece',
  quantum: 2,
  lump: 'fleeces',
  rations: 0,
  weight: 1.5,
  perish: null,
  keeping: false,
});
// Wool to cloth (VB-362, sim/textile): a hank of yarn, and a length of woollen cloth, of the grade its weaver's skill drew (counted by
// grade in the household's store, sim/stores; custom's worth here is a sound length's). Cloth is carried to the fair to order (VB-2221).
for (const id of ['yarn', 'cloth'])
  declareGood({
    id,
    kind: id,
    ...(id === 'yarn' ? { store: 'goods' } : {}), // cloth is kept by grade (sim/textile)
    whole: true,
    class: 'wares',
    unit: id === 'yarn' ? 'hank' : 'length',
    quantum: 1,
    lump: id === 'yarn' ? 'hank' : 'length',
    rations: 0,
    weight: id === 'yarn' ? 0.375 : 3, // a hank is a quarter fleece
    perish: null,
    keeping: id === 'yarn', // a length is made for the dress of whoever ordered it, not to pass on
  });
declareGood({
  id: 'tar',
  kind: 'tar',
  store: 'goods',
  whole: true,
  class: 'wares',
  unit: 'barrel',
  quantum: 1,
  lump: 'barrel',
  rations: 0,
  weight: 15,
  perish: null,
  keeping: true,
});
declareGood({
  id: 'charcoal', // for the smithy and the furnaces, a back load at a time (sim/charcoal, VB-2246)
  kind: 'charcoal',
  store: 'goods',
  whole: false,
  class: 'wares',
  unit: 'sack',
  quantum: 3,
  lump: 'load',
  rations: 0,
  weight: 10,
  perish: null,
  keeping: true,
});
for (const k of ['cow', 'ox', 'heifer', 'steer'])
  declareGood({
    id: 'cattle/' + k,
    kind: 'cattle',
    subtype: k,
    class: 'wares',
    unit: 'head',
    quantum: 1,
    lump: 'head',
    rations: 0,
    weight: 0, // led, not carried
    perish: null,
    keeping: false,
  });
declareGood({
  id: 'sheep',
  kind: 'sheep',
  class: 'wares',
  unit: 'head',
  quantum: 1,
  lump: 'head',
  rations: 0,
  weight: 0,
  perish: null,
  keeping: true,
});
// A load of stone (VB-332's heap, in loads of 25 stones) by its rock (VB-733): quarried of its tile's bedrock, picked or cleared as granite
// (sim/building, sim/meadows, sim/newground); the foundation and the well take any kind, the quern a kind it can be hewn of (sim/quern).
// Kept in the household's heap, not dealt at the fair.
declareGood({
  id: 'stone',
  kind: 'stone',
  class: 'wares',
  unit: 'load',
  quantum: 1,
  lump: 'load',
  rations: 0,
  weight: TRAVEL.load, // a back load
  perish: null,
  keeping: false,
  material: 'stone',
  kinds: Object.keys(STONE),
});
// A load of ore by its kind (VB-736): bog ore dug in the marsh (VB-359), rock ore from a found vein; kept in the household's ore heap
// (sim/stores), not dealt at the fair (ore is heavy: it is smelted near the mine and the metal travels). Its richness is metal a load.
declareGood({
  id: 'ore',
  kind: 'ore',
  unit: 'load',
  quantum: 1,
  lump: 'load',
  rations: 0,
  weight: TRAVEL.load, // a back load
  perish: null,
  keeping: false,
  material: 'ore',
  kinds: Object.keys(ORE),
  reads: ['richness'],
});
// Metal by its kind (Kim, 21 Dec 2026: iron under the kinds umbrella): `metal/iron`, a bloom smelted at the bloomery (VB-701), and the
// furnace's copper, tin, lead and bronze (VB-738), a bar each, kept in the household's metal heap (sim/stores). Not eaten. A kind that
// changes hands is a good of its own, as a whetstone's kind is (sim/whetstone): iron, below; the others when the furnace makes them.
declareGood({
  id: 'metal',
  kind: 'metal',
  unit: 'bar',
  quantum: 1,
  lump: 'bar',
  rations: 0,
  weight: 5,
  perish: null,
  keeping: true,
  material: 'metal',
  kinds: Object.keys(METAL),
});
// Iron, a bloom (design.md, Quanta and worth: at the culture's worth, VB-364's 30 rations): a good of the fair, its own id 'metal/iron',
// whose ledger booking is the good's; it keeps, and every household's tools wear, so it is a keeping good.
declareGood({
  id: 'metal/iron',
  kind: 'metal',
  class: 'wares',
  unit: 'bloom',
  quantum: 1,
  lump: 'bloom',
  rations: 0,
  weight: 5,
  perish: null,
  keeping: true,
  material: 'metal',
});
// Timber and firewood (Kim, 11 Dec 2026: "make timber a thing that can be traded", "make firewood tradeable as well, this matters for
// the town later"): counted in the pile's units (sim/wood: a tree gives ECON.woodPerTrip, 3, a back load of TRAVEL.load), changing hands a
// back load at a time; 'wood' is the woodpile's firewood (sim/stores). Sold at home or where it was felled, not carried to the fair.
for (const [id, kind] of [
  ['timber', 'timber'],
  ['wood', 'firewood'],
])
  declareGood({
    id,
    kind,
    store: 'goods', // the woodpile (VB-328); timber felled and carried home, not yet cut (VB-1653)
    class: 'wares',
    unit: 'load',
    quantum: 3,
    lump: 'back load',
    rations: 0,
    perish: null,
    keeping: false,
    weight: TRAVEL.load / 3, // a back load of 3 units (ECON.woodPerTrip), a tree
    material: 'wood',
  });
// The two norms on goods (sim/norms) as rules, so the registry lists and explains them (Norms.norm is the table; norms learn in slice 8):
// worth, rations a quantum, with the context {good, grade?} (VB-761: a made piece's grade of workmanship multiplies by custom's multiplier
// for it, sim/norms; none given is sound); proper, the index in Norms.PROPER of what custom calls giving a good of class `from`
// for one of class `to`, with the context {from, to, days} (days: the giving side's food, in days of its need).
// Goods a household holds that never change hands: each counted in its own field of the household's stores.
const held = (id: string, unit: string, weight: number, rest: Partial<GoodSpec> = {}) =>
  declareGood({
    id,
    kind: id,
    unit,
    quantum: 1,
    lump: unit,
    rations: 0,
    weight,
    keeping: false,
    perish: null,
    store: 'goods',
    ...rest,
  });
// the barn's (VB-1706): mown and carried home (sim/meadows), fed and spoilt (sim/byre); handed on as other goods (Kim, 13 Dec)
held('hay', 'load', 1 / TRAVEL.hay);
held('meals', 'ration', 1); // cooked
// ground on the quern (VB-009, sim/quern); a few days' stock: its keeping is not modelled
held('flour', 'ration', 1, { food: row(1, null, 'grain', 'flour', false) });
held('peat', 'load', TRAVEL.load / 3); // the peat stack (VB-367)
held('shoes', 'pair', 0.25, { store: 'goods', estate: false }); // moved with their wearers (VB-1620, sim/leather), each walker carrying its share
held('clay', 'load', TRAVEL.load, { store: 'goods', whole: true }); // dug loads, taken by the smelting
held('poles', 'pole', 5, { store: 'goods', whole: true }); // fence poles cut in winter, used by the fence's mending (VB-121)
held('rackFish', 'ration', 1, { store: 'goods' }); // the catch waiting by the drying rack (VB-300)
export type WorthCtx = { good: Good | null; grade?: number | null };
type ProperCtx = { from: string; to: string; days: number };
Rules.declare({
  id: 'worth',
  owner: 'culture',
  combine: 'sum',
  base: (st: State, c: WorthCtx) => {
    if (!c.good) throw new Error('goods: worth read with no good');
    return Norms.norm('worth', c.good.id) * (c.grade == null ? 1 : Norms.norm('workmanship', c.grade));
  },
  clamp: [0, 1e9],
});
Rules.declare({
  id: 'proper',
  owner: 'culture',
  combine: 'sum',
  base: (st: State, c: ProperCtx) => Norms.PROPER.indexOf(Norms.norm('proper', c.from, c.to, c.days)),
  clamp: [0, Norms.PROPER.length - 1],
});
// The foods in a fixed order, the larder's and the pot's sums read them in (floating sums depend on it): the old table's (VB-259).
const FOOD_ORDER = [
  'grain',
  'pulses',
  'flour',
  'meat',
  'salt meat',
  'smoked meat',
  'milk',
  'butter',
  'dried fish',
  'salt herring',
];
for (const id of [...FOOD_ORDER, ...Object.keys(FOODS).filter((k) => !FOOD_ORDER.includes(k))]) {
  const f = FOODS[id];
  delete FOODS[id];
  FOODS[id] = f;
}
// The food a good is (its row), or null for a good that is not eaten.
const foodOf = (id: string): Food | null => FOODS[id] ?? null;
// What a unit of a good weighs, in rations of TRAVEL.load; the most whole units a carrier of `cap` bears (a back's TRAVEL.load), endless
// for what weighs nothing.
const weightOf = (id: string) => goodOf(id).weight;
const bears = (id: string, cap: number = TRAVEL.load) => Math.floor(cap / weightOf(id) + 1e-9);
export {
  GOODS,
  FOODS,
  foodOf,
  keepingOf,
  dayLoss,
  dailyShare,
  keepsDays,
  declareGood,
  goodOf,
  weightOf,
  bears,
  goods,
  stored,
  kindRow,
  kindsOf,
  baseOf,
  kindIn,
  wordOf,
  GRAIN,
  CROP_LIST,
  CROP_GOOD,
  GOOD_CROP,
  isGrain,
  grainGood,
};
