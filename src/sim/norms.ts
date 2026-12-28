// @sys sim/norms [kernel]: the norms on goods: customary worth, the classes of goods and what custom calls an exchange between them
// A kernel module: pure tables and one pure reading of them; it imports nothing (VB-417: out of culture, which drifts and votes).

// ===== Norms (VB-299; design.md, The fair and Goods of place, Quanta and worth; target-v2 4.4): usual quantities, one table for every
// culture until norms learn from deals (slice 8). Rations are the one unit of account. =====
// Customary worth of one quantum of each good the fair trades (Agreed, 10 Nov): a sack of grain, a lot of salt meat, butter or dried
// fish (10 rations each), a barrel of tar or ale, a head of cattle by kind, a sheep. Heirs' shares paid in animals read the same table.
const WORTH: Readonly<Record<string, number>> = Object.freeze({
  grain: 10,
  butter: 15,
  'salt meat': 15,
  'dried fish': 15,
  'salt herring': 15, // as dried fish (Proposed: the salt in it not yet priced)
  tar: 8,
  // timber and firewood (Kim, 11 Dec 2026: tradable, firewood for the town later; worth from labour, Proposed): a back load (a tree's, 3 of
  // the pile's units), at tar's ~0.5 rations a game hour of work: felling and carrying 1 hour a unit, cutting 0.5 more for firewood
  timber: 1.5,
  wood: 2.25,
  charcoal: 4.5, // a back load, a burning's 9 hours at the same rate (VB-2246; Proposed)
  ale: 14,
  'cattle/cow': 40,
  'cattle/ox': 50,
  'cattle/heifer': 20,
  'cattle/steer': 20,
  sheep: 6,
  hide: 6, // a roe deer's hide, leather for shoes and harness (VB-424)
  // a load of ore by its kind (VB-736; Proposed): the digging's hours at the land rate, rock ore with its fire-setting wood; not traded
  'ore/bog': 3,
  'ore/iron': 4.5,
  'ore/copper': 4.5,
  'ore/tin': 4.5,
  'ore/leadSilver': 4.5,
  'metal/iron': 30, // a bloom smelted from bog ore (VB-701; VB-364's Proposed worth): it mends a farm's tools whole
  // the furnace's metals (VB-738; Kim, 21 Dec 2026: worth by labour plus scarcity, a bar about 10 kg; Proposed): copper and tin by a
  // bar's labour (docs/mocks/metals/results.md), lead cheap, bronze as six parts copper and one of tin
  'metal/copper': 40,
  'metal/tin': 55,
  'metal/lead': 10,
  'metal/bronze': 42,
  kettle: 150, // a copper kettle (VB-739; Kim 22 Dec 2026, precious): its three bars and two days of the smith's beating
  'cookpot/iron': 40, // an iron cooking pot (VB-2229; Proposed): its bloom and a day of the smith's work
  ironware: 9, // a lot of ironware (VB-2416; Proposed): a quarter of a bloom and two hours of the smith's work
  salt: 20, // a sack of 10 measures, boiled at a spring (VB-700; Proposed): it salts 100 rations of meat, which then keep a year
  // the smith's tools (VB-2244; Proposed): each its part of half a bloom and of 12 hours of the smith's work (sim/toolset TOOLSET)
  'tool/ploughshare': 7,
  'tool/spade': 5,
  'tool/sickle': 2.5,
  'tool/scythe': 5,
  'tool/axe': 5,
  pot: 3, // a peasant pot fired in a pit (VB-366; Proposed, slice 6's plan)
  cookpot: 3, // a clay cooking pot, fired as the crock (VB-2216; Proposed, until its worth follows what it saves)
  'crockery/clay': 12, // a set of bowls, plates and jars, a whole firing (VB-2226; Proposed)
  rooftile: 10, // a load of roof tiles (VB-368; Proposed, slice 6's plan): about 10 hours, clay and wood with it
  quern: 25,
  // two fleeces, the wool of a length of cloth (VB-1976; Proposed): half a sheep's worth a fleece, a sixth of the cloth's worth, the rest
  // of which is its spinning and weaving
  wool: 6,
  yarn: 3, // a hank, a quarter of a fleece spun (VB-362; Proposed, slice 6's plan: 12 a fleece's yarn)
  // a length of woollen cloth woven from eight hanks, two fleeces' yarn (VB-362; Proposed), a sound one: custom's multiplier by grade beside
  cloth: 40, // a hand quern's stone, hewn of sandstone or granite (VB-009; Proposed, slice 6's plan): a good of place
  hanging: 270, // an embroidered hanging (VB-2280; Proposed): four fleeces' wool and some 456 hours at what an hour at the cloth pays, by grade
  // VB-733 (Proposed; design.md, "A good, its material and its kind", D14: custom's row for each good and kind, never computed from the properties): a
  // quern by its rock,
  // granite's slower grit worth less; a load of stone by its rock, the common building stones least, those with a use of their own more
  // (sandstone hews the quern; soapstone and marble wait for the pot, lime and the memorial), so that a take of any kind spends the
  // common stone first. 'stone' is a load of the commonest kind.
  'quern/sandstone': 25,
  'quern/granite': 20,
  // VB-745 (Proposed): a memorial stone by its rock, in rations of the carving; its standing is sim/memorial's term, not this worth
  memorial: 10,
  'memorial/granite': 10,
  'memorial/sandstone': 12,
  'memorial/limestone': 12,
  'memorial/soapstone': 15,
  'memorial/marble': 30,
  // VB-743 (Proposed, the plan of VB-702): a whetstone by its kind, slate's keener edge worth more; the grindstone, a wheel that lasts 20 years
  whetstone: 1,
  'whetstone/slate': 2,
  'whetstone/sandstone': 1,
  grindstone: 8,
  'grindstone/sandstone': 8,
  // a pair of millstones by its rock (Kim, 14 Dec 2026: a tool, and so a good; worth Proposed): about the two loads and 30 hours of
  // hewing, against the quern's 25, granite's slower grit worth less; held by the village at its mill, not traded (no class)
  'millstones/sandstone': 60,
  'millstones/granite': 50,
  stone: 2,
  'stone/granite': 2,
  'stone/limestone': 2,
  'stone/slate': 2,
  'stone/sandstone': 3,
  'stone/soapstone': 3,
  'stone/marble': 4,
});
// The three classes of goods (Decided, 10 Nov): food; wares (animals, cloth and labour; today animals, and tar beside them); land.
const CLASSES: readonly string[] = Object.freeze(['food', 'wares', 'land']);
// What custom calls an exchange of a good of one class for one of another (Agreed, 10 Nov), from the side that gives `from` and takes `to`:
// 'none' (not offered at all: land, until slice 5's "Debts are paid with"), 'hard' (a hard bargain: allowed, and remembered against the
// side that drove it), 'ordinary' (within a class), 'admired' (food for an animal, freely). PROPER is their order, worst first.
const PROPER: readonly string[] = Object.freeze(['none', 'hard', 'ordinary', 'admired']);
const NORMS = Object.freeze({ hardBelowDays: 60 }); // an animal given for food by a household holding fewer days of need is a hard bargain
// Custom's worth of a made piece by its grade of workmanship (VB-761; Proposed, the plan of VB-702, 13.1), times the worth of its good and
// kind, in the order of sim/workmanship's grades (shoddy, sound, good, fine, masterwork): one table for every culture until norms learn.
const WORKMANSHIP = Object.freeze([0.6, 1, 1.25, 2, 4]);
// Rations a quantum of a good, or undefined where custom sets it no worth (milk, hay, a calf)
const customWorth = (good: string): number | undefined => WORTH[good];
// norm('worth', good): rations a quantum of a good that has a customary worth; one that has none is an error (customWorth asks).
// norm('workmanship', grade): custom's multiplier for a grade. norm('proper', fromClass, toClass, days): a word of
// PROPER; days is the food the giving side's household holds, in days of its need. Pure: no state, no allocation.
type Proper = 'none' | 'hard' | 'ordinary' | 'admired';
function norm(key: 'worth', a: string): number;
function norm(key: 'workmanship', a: number): number;
function norm(key: 'proper', a: string, b: string, days: number): Proper;
function norm(key: string, a: string | number, b?: string, days?: number): number | Proper | undefined {
  if (key === 'worth') {
    const w = customWorth(String(a));
    if (w === undefined) throw new Error('No customary worth: ' + a);
    return w;
  }
  if (key === 'workmanship') return typeof a === 'number' ? WORKMANSHIP[a] : undefined;
  if (key !== 'proper') throw new Error('Unknown norm: ' + key);
  if (typeof a !== 'string' || typeof b !== 'string' || !CLASSES.includes(a) || !CLASSES.includes(b))
    throw new Error(`Unknown class of goods: ${a}, ${b}`);
  if (a === 'land' || b === 'land') return 'none';
  if (a === b) return 'ordinary';
  return a === 'wares' && b === 'food' && days !== undefined && days < NORMS.hardBelowDays ? 'hard' : 'admired';
}

export { WORTH, CLASSES, PROPER, NORMS, customWorth, norm };
