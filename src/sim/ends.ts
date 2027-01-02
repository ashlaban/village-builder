// @sys sim/ends [agency]: the map of goods to needs (Kim, 5-6 Dec: the work-kinds review; design.md, One planning interface for heads and the
// player, Needs read from goods): the needs each good fills when it is used up (the ends), the goods that fill none but are worth what
// they protect, speed up or will bear (the means), and, read from it, the needs and means a kind of work serves downstream of the goods it
// gives. The one place the map is written: a new good or kind that the map does not place is named by unmapped() (tests/ends.js), and
// tools/ends.js prints the map to redraw it. Read only.
import { KINDS } from './kinds.ts';

// @tunable FILLS (Proposed, 6 Dec; Kim: water survival, ale comfort and goodwill): the needs an end good fills when it is used up. Grain
//   is eaten and sown; ale is drunk, and poured at a feast it books goodwill.
const FILLS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  grain: ['food', 'sowing'],
  flour: ['food'],
  fish: ['food'],
  'dried fish': ['food'],
  meat: ['food'],
  'salt meat': ['food'],
  butter: ['food'],
  'wild food': ['food'],
  firewood: ['warmth'],
  peat: ['warmth'],
  hay: ['fodder'],
  shoes: ['clothes'],
  cloth: ['clothes'],
  whetstone: ['tools'],
  grindstone: ['tools'],
  quern: ['tools'],
  iron: ['tools'],
  tools: ['tools'],
  ale: ['drink', 'goodwill'],
});
// The tiers (0 survival, 1 comfort, 2 status and trade; Kim, 3 and 5 Dec): mood and goodwill are the targets above survival; opinion is
// no stock but a gap, valued where an Ambition or a Decision needs it. Community (Kim, 6 Dec: the green is the centre of the village) is
// the village's own, served by what stands in it; its tier is Proposed (comfort, beside mood).
const TIER: Readonly<Record<string, number>> = Object.freeze({
  food: 0,
  warmth: 0,
  fodder: 0,
  sowing: 0,
  clothes: 0,
  tools: 0,
  drink: 1,
  mood: 1,
  goodwill: 2,
  community: 1,
});
// @tunable MEANS (Kim, 6 Dec): goods that fill no need when used up but are worth what they protect (a house: its warmth and stores, a
//   byre its beasts, a well its people's health), the hours they save or the yield they add on the work they
//   serve (boat, cart, trail, harness, pots: speeds), or what they will bear (new ground: food, discounted by the years). Valued in a
//   later step; here they are only placed.
const MEANS: Readonly<Record<string, 'protects' | 'speeds' | 'bears'>> = Object.freeze({
  house: 'protects',
  barn: 'protects',
  byre: 'protects',
  storehouse: 'protects',
  booth: 'protects',
  fence: 'protects',
  well: 'protects',
  boat: 'speeds',
  cart: 'speeds',
  trail: 'speeds',
  harness: 'speeds',
  ard: 'speeds',
  pots: 'speeds',
  cookpot: 'speeds',
  'crockery/clay': 'speeds',
  'crockery/wood': 'speeds',
  rooftile: 'protects', // laid on the house
  gate: 'speeds',
  facility: 'speeds',
  millstones: 'speeds',
  kettle: 'speeds',
  'cookpot/iron': 'speeds',
  ironware: 'speeds',
  field: 'bears',
  meadow: 'bears',
});
// @tunable STANDS (Kim, 6 Dec): what a kind builds that is no good (nothing stored, nothing used up) but serves a need by standing: the
//   green, the centre of the village, and a memorial serve community.
const STANDS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  green: ['community'],
  memorial: ['community'],
  hanging: ['goodwill'], // shown at home: the house's standing (sim/hangings, VB-2280; Proposed)
});
// @tunable USES: a good a kind uses up that its record's `needs` does not list (it is taken in the act, not asked for before): mending
//   a fence takes a fence pole from the household's store (sim/ironwork takePole).
const USES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  mend: ['poles'],
});
// @tunable OPEN: goods the map names but has not yet placed, each with the question to settle (a list for Kim, not a rule); none now
const OPEN: Readonly<Record<string, string>> = Object.freeze({});
// @tunable MORE: what a kind gives beyond its record's `gives`, where the record does not say it: a stage of a building gives the building
//   (walls of the house), a kind whose good is booked elsewhere its good (grinding at the mill: flour), and clearing stones the new ground
//   besides the stones (Kim, 6 Dec: clearing gives tools, new ground and less upkeep of the house, through its stones). A need named here
//   is served directly (herding: fodder).
const MORE: Readonly<Record<string, readonly string[]>> = Object.freeze({
  foundation: ['house'],
  walls: ['house'],
  hearth: ['house'],
  timberframe: ['house'],
  hallcellar: ['house'],
  hallframe: ['house'],
  rebuildwalls: ['house'],
  barnbase: ['barn'],
  barnwalls: ['barn'],
  byrewalls: ['byre'],
  storewalls: ['storehouse'],
  wellstone: ['well'],
  clearsite: ['booth'], // the ground cleared for a booth or a shelter (Kim 15 Dec)
  dressStones: ['millstones'],
  wallMill: ['facility'],
  millstuff: ['facility'],
  ironload: ['house'],
  mendfacility: ['facility'],
  enlargechurch: ['facility'],
  givewalls: ['facility'],
  churchstone: ['facility'],
  turngate: ['gate'],
  grub: ['field'],
  workclear: ['field'],
  clear: ['field'],
  millgrain: ['flour'],
  herd: ['fodder'],
});
export type KindEnds = { needs: string[]; main: string | null; means: string[]; by: string };
let USERS: Map<string, string[]> | null = null,
  MEMO: Map<string, KindEnds> | null = null;
// The kinds that use good g up (a kind's `needs`), once.
function usersOf(g: string) {
  if (!USERS) {
    USERS = new Map();
    for (const [k, K] of Object.entries(KINDS))
      for (const x of [...K.needs, ...(USES[k] ?? [])]) (USERS.get(x) ?? USERS.set(x, []).get(x)!).push(k);
  }
  return USERS.get(g) ?? [];
}
const givesOf = (k: string) => [...KINDS[k].gives, ...(MORE[k] ?? [])];
const order = (needs: Iterable<string>) => [...new Set(needs)].sort((a, b) => TIER[a] - TIER[b] || a.localeCompare(b));
// What good g itself is, onto the reading of the kind that gives it: a need named outright, the needs it fills when used up or serves by
// standing, the means it is.
function ownGood(g: string, direct: string[], means: string[], via: string[]) {
  if (g in TIER) {
    direct.push(g);
    via.push(`serves: ${g}`);
  }
  if (FILLS[g]) {
    direct.push(...FILLS[g]);
    via.push(`fills: ${g}`);
  }
  if (STANDS[g]) {
    direct.push(...STANDS[g]);
    via.push(`stands: ${g}`);
  }
  if (MEANS[g]) {
    means.push(g);
    via.push(`${MEANS[g]}: ${g}`);
  }
}
// The needs and means kind k serves, its main need (the need the head's order of the day reads) and the rule that gave them: the needs its
// goods fill and the means they are, and those of the kinds that use its goods, downstream (`seen` stops a loop); else, for work on a field
// that gives no good of its own (hoeing, sowing, carting manure), the crop's (reaping's). All are kept for the shares a household's use will
// weigh (Kim, 5 Dec) and the sum a means adds (Kim, 6 Dec); the main need is the lowest tier its own goods fill, else the one most of
// their users serve.
function endsOf(k: string, seen: Set<string> = new Set()): KindEnds {
  const memo = MEMO || (MEMO = new Map()),
    had = !seen.size && memo.get(k);
  if (had) return had;
  const none: KindEnds = { needs: [], main: null, means: [], by: 'none' };
  if (!KINDS[k] || seen.has(k)) return none;
  const top = !seen.size; // only a whole reading is kept: one cut short by a loop depends on where it began
  seen.add(k);
  const needs: string[] = [],
    direct: string[] = [],
    means: string[] = [],
    votes = new Map<string, number>(),
    via: string[] = [];
  for (const g of givesOf(k)) {
    ownGood(g, direct, means, via);
    for (const u of usersOf(g))
      if (u !== k) {
        const d = endsOf(u, seen);
        means.push(...d.means);
        if (!d.main) {
          if (d.means.length) via.push(`${g} to ${u}`);
          continue;
        }
        needs.push(...d.needs);
        votes.set(d.main, (votes.get(d.main) ?? 0) + 1);
        via.push(`${g} to ${u}`);
      }
  }
  const K = KINDS[k];
  if (!direct.length && !votes.size && !givesOf(k).length && K.at.includes('field') && k !== 'reap') {
    const d = endsOf('reap', seen);
    if (d.main) {
      needs.push(...d.needs);
      votes.set(d.main, 1);
      via.push('field work: the crop');
    }
  }
  // the main need: one its own goods fill; else the one most of the kinds that use its goods serve (timber: firewood twice, the loom once)
  const main = direct.length
    ? order(direct)[0]
    : ([...votes].sort((a, b) => b[1] - a[1] || TIER[a[0]] - TIER[b[0]] || a[0].localeCompare(b[0]))[0]?.[0] ?? null);
  const out = {
    needs: order([...direct, ...needs]),
    main,
    means: [...new Set(means)].sort(),
    by: via.length ? via.join('; ') : 'none',
  };
  seen.delete(k);
  if (top) memo.set(k, out);
  return out;
}
// Every kind's ends, by kind, for the report (tools/ends.js) and the check (tests/ends.js).
function allEnds() {
  const out: Record<string, KindEnds> = {};
  for (const k of Object.keys(KINDS)) out[k] = endsOf(k);
  return out;
}
// What the map does not place yet, for the check: each good a kind gives or uses that fills no need, is no means, is not open and that no
// kind uses; each kind that reaches no need, no means and no open good; each entry of the tables naming a good or kind no record names.
// [] when the map is whole. A new good or kind lands here until it is placed in FILLS, STANDS, MEANS, OPEN, MORE or USES.
function unmapped() {
  const out: string[] = [],
    named = new Set<string>(),
    placed = (g: string) => !!FILLS[g] || !!STANDS[g] || !!MEANS[g] || g in OPEN || g in TIER || usersOf(g).length > 0;
  for (const k of Object.keys(KINDS))
    for (const g of [...givesOf(k), ...KINDS[k].needs, ...(USES[k] ?? [])]) named.add(g);
  for (const g of named) if (!placed(g)) out.push(`good ${g}: fills no need, is no means and no kind uses it`);
  for (const k of Object.keys(KINDS)) {
    const e = endsOf(k);
    if (!e.main && !e.means.length && !givesOf(k).some((g) => g in OPEN))
      out.push(`kind ${k}: reaches no need and no means`);
  }
  for (const g of [...Object.keys(FILLS), ...Object.keys(STANDS), ...Object.keys(MEANS), ...Object.keys(OPEN)])
    if (!named.has(g)) out.push(`good ${g}: in the map, but no kind gives or uses it`);
  for (const k of [...Object.keys(MORE), ...Object.keys(USES)])
    if (!KINDS[k]) out.push(`kind ${k}: in MORE or USES, but there is no such kind`);
  return out;
}
// The map by good, for tools/ends.js --goods: who gives it, who uses it, and what it fills or is.
function goodsMap() {
  const out: Record<
    string,
    { by: string[]; to: string[]; fills: readonly string[]; means: string | null; open: string | null }
  > = {};
  for (const k of Object.keys(KINDS))
    for (const g of givesOf(k)) {
      if (g in TIER) continue;
      const e =
        out[g] ||
        (out[g] = {
          by: [],
          to: usersOf(g),
          fills: FILLS[g] ?? STANDS[g] ?? [],
          means: MEANS[g] ?? null,
          open: OPEN[g] ?? null,
        });
      e.by.push(k);
    }
  return out;
}
export { FILLS, TIER, STANDS, USES, MEANS, OPEN, MORE, endsOf, allEnds, unmapped, goodsMap };
