// @sys sim/ends [agency]: the needs each good fills when it is used up, and the needs a kind of work serves, read downstream from the goods it
// gives (Kim, 5-6 Dec: the work-kinds review; design.md, One planning interface for heads and the player, Needs read from goods). Ends
// only: a means (a house, a cart, a tool's edge, new ground) is valued by what it protects, speeds up or will bear, not here. Read only.
import { KINDS } from './kinds.ts';
import { KIND_NEED } from './needs.ts';

// @tunable FILLS (Proposed, 6 Dec; Kim: water survival, ale comfort and goodwill): the needs an end good fills when it is used up, each
//   with its tier (0 survival, 1 comfort, 2 status and trade). Grain is eaten and sown; ale is drunk, and poured at a feast it books goodwill.
const FILLS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  meals: ['food'],
  grain: ['food', 'sowing'],
  flour: ['food'],
  fish: ['food'],
  'dried fish': ['food'],
  meat: ['food'],
  'salt meat': ['food'],
  milk: ['food'],
  butter: ['food'],
  'wild food': ['food'],
  water: ['water'],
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
const TIER: Readonly<Record<string, number>> = Object.freeze({
  food: 0,
  water: 0,
  warmth: 0,
  fodder: 0,
  sowing: 0,
  clothes: 0,
  tools: 0,
  drink: 1,
  goodwill: 2,
});
// @tunable WRITTEN: a kind's need written on it, where its goods do not say it (grinding at the mill gives the household no good of its own:
//   its flour is booked by the mill)
const WRITTEN: Readonly<Record<string, string>> = Object.freeze({ millgrain: 'food' });
export type KindEnds = { needs: string[]; main: string | null; by: string };
let USERS: Map<string, string[]> | null = null,
  MEMO: Map<string, KindEnds> | null = null;
// The kinds that use good g up (a kind's `needs`), once.
function usersOf(g: string) {
  if (!USERS) {
    USERS = new Map();
    for (const [k, K] of Object.entries(KINDS))
      for (const x of K.needs) (USERS.get(x) ?? USERS.set(x, []).get(x)!).push(k);
  }
  return USERS.get(g) ?? [];
}
const order = (needs: Iterable<string>) => [...new Set(needs)].sort((a, b) => TIER[a] - TIER[b] || a.localeCompare(b));
// The needs kind k serves and its main one (the need the head's order of the day reads), with the rule that gave them: written on it; else
// the needs its goods fill, and those the kinds that use its goods serve, downstream (`seen` stops a loop); else, for work on a field that
// gives no good of its own (hoeing, sowing, carting manure), the crop's (reaping's). All of them are kept for the shares a household's use
// will weigh (Kim, 5 Dec); the main one is the lowest tier its own goods fill, else the one most of their users serve.
function endsOf(k: string, seen: Set<string> = new Set()): KindEnds {
  const memo = MEMO || (MEMO = new Map()),
    had = !seen.size && memo.get(k);
  if (had) return had;
  const K = KINDS[k],
    none: KindEnds = { needs: [], main: null, by: 'none' };
  if (!K || seen.has(k)) return none;
  const top = !seen.size; // only a whole reading is kept: one cut short by a loop depends on where it began
  seen.add(k);
  let out: KindEnds;
  if (WRITTEN[k]) out = { needs: [WRITTEN[k]], main: WRITTEN[k], by: 'written' };
  else {
    const needs: string[] = [],
      direct: string[] = [],
      votes = new Map<string, number>(),
      via: string[] = [];
    for (const g of K.gives) {
      if (FILLS[g]) {
        direct.push(...FILLS[g]);
        via.push(`fills: ${g}`);
      }
      for (const u of usersOf(g))
        if (u !== k) {
          const d = endsOf(u, seen);
          if (!d.main) continue;
          needs.push(...d.needs);
          votes.set(d.main, (votes.get(d.main) ?? 0) + 1);
          via.push(`${g} to ${u}`);
        }
    }
    if (!direct.length && !votes.size && !K.gives.length && K.at.includes('field') && k !== 'reap') {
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
    out = { needs: order([...direct, ...needs]), main, by: via.length ? via.join('; ') : 'none' };
  }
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
// The kinds whose main need read from their goods differs from the hand list the day reads today (sim/needs KIND_NEED): [] when they agree.
function disagree() {
  return Object.entries(KIND_NEED)
    .filter(([k, n]) => endsOf(k).main !== n)
    .map(([k, n]) => `${k}: listed ${n}, read ${endsOf(k).main}`);
}
export { FILLS, TIER, WRITTEN, endsOf, allEnds, disagree };
