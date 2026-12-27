// @sys sim/textile [material]: wool to cloth (VB-362): a fleece spun into four hanks of yarn at the house, eight hanks woven into a
import type { JobKind } from './kinds.ts';
import type { Household, State, Job, Pawn, Farmstead } from '../types.ts';
import type { NeedCtx } from './foodneed.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import { SEASON_DAYS, YEAR } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import { log, atFarm } from './records.ts';
import * as Workmanship from './workmanship.ts';
import * as Norms from './norms.ts';
import * as Finery from './finery.ts';
import { isHand } from './ages.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import * as Stores from './stores.ts';
import * as Targets from './targets.ts';
import * as Dress from './dress.ts';
import * as Rules from './registry.ts';
import { kind, jobs } from './tasks.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    loom?: any;
  }
}
// length of cloth at the household's loom, the loom a small making; the practice "Spinning and weaving are" and the ranks it gives
// Design: design.md, Goods, production and animals (The mill and the loom, the kiln and the quarry: Wool to cloth, Who spins; Decided
// 11 Nov, the numbers Proposed); backlog/VB-185.md. The fleeces are shorn at the fold (sim/byre); the cloth waits for dress (VB-363).

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/textile', {
  loomBuilt: {}, // a household's loom built (VB-362)
});

// @tunable TEXTILE: wool to cloth (VB-362; Proposed by slice 6's plan, in the game's work hours, 576 an adult a year; dress for six,
// about two lengths a year, then takes some 180 hours, a third of one adult's year, nearly all of it spinning: acoup, "Clothing, How
// Did They Make It?", III). Yarn is counted in hanks, as spinners wound it off the spindle onto a reel (Kim, 19 Dec 2026): `hanks` from
// a fleece; spinHours: a hank, at the spindle in the house as a task of its own (Kim, 19 Dec: 6 hours, as the herding; no longer done
// beside other work, so a fleece takes 24 against the historical 40); yarnStock: the hanks a household spins up to by default, its head's
// target on yarn (sim/targets: the head says how many hanks it wants); weaveHours: a length from `perLength` hanks
// at the loom; loomHours, loomTimber: the loom's making; loomYears: its life from its making (Kim, 1 Dec: 30, no source; VB-2137), after
// which it is built anew; loomStartAge: the start's looms' ages spread below it, by the household's id; urgency: spinning's and weaving's
// weight in a bid (MATCH.urgency's scale: a side craft's, as the leather's and the tools' mending).
const TEXTILE = {
  hanks: 4,
  spinHours: 6,
  yarnStock: 16,
  weaveHours: 12,
  perLength: 8,
  loomHours: 12,
  loomTimber: 2,
  loomYears: 30,
  loomStartAge: 20,
  urgency: 0.5,
};
// @tunable SPINNERS: who spins and weaves, by the practice "Spinning and weaving are" (VB-362; Decided, 11 Nov): a rank by role for a
// woman, and for a man (`men`) only where it is everyone's indoor work. A woman holding the farm ranks as the mistress; a child none.
const SPINNERS: { women: Record<string, number>; men: number } = {
  women: { wife: 7, maid: 7, daughter: 6, retired: 5, farmer: 7 },
  men: 4,
};
// @state household.loom: absent until the household has built its loom, then {built (game hour)}; it works TEXTILE.loomYears from
//   `built`, read in closed form (VB-2137: everything wears), and is left in place until a new one replaces it. Written only here
const hasLoom = (st: State, hh: Household) => !!hh.loom && st.t < hh.loom.built + TEXTILE.loomYears * YEAR;
const woolOf = (hh: Household) => Stores.heldOf(hh, 'wool');
const yarnOf = (hh: Household) => Stores.heldOf(hh, 'yarn');
const clothOf = (hh: Household) => Stores.heldOf(hh, 'cloth');
// ---- what else takes the yarn (sim/hangings, VB-2277), registered at load: the hanks household hh's embroidery has still to take, 0 for none
type Takes = (st: State, hh: Household) => number;
const TAKES: Takes[] = [];
function alsoTakes(fn: Takes) {
  Rules.atLoad();
  TAKES.push(fn);
}
function taken(st: State, hh: Household) {
  let n = 0;
  for (const fn of TAKES) n += fn(st, hh);
  return n;
}
// How many of hh's living people will want a new dress within `ahead` game hours
function dressDue(st: State, hh: Household, ahead: number) {
  let n = 0;
  for (const id of hh.members) if (st.pawns[id].alive && Dress.due(st, st.pawns[id], ahead)) n++;
  return n;
}
// The hanks the loom may take for cloth: all, while its people want for dress; else those not kept for other work
const loomYarn = (st: State, hh: Household) =>
  yarnOf(hh) - (yarnOf(hh) < TEXTILE.perLength || dressDue(st, hh, 0) > clothOf(hh) ? 0 : taken(st, hh));
// The practice of household hh's village: 'women' (the default) or 'everyone'.
function practice(st: State, hh: Household) {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    c = f && Customs.cultureAt(st, f.village);
  return Customs.practiceOf(c, 'spinning');
}
// Pawn p's rank of spinning and weaving (sim/fit prioOf reads a kind's `rank`): by its role, its sex and the practice; a holder standing
// in for an absent mistress (`stand`, sim/roles STAND) takes her rank (VB-1545).
function rank(st: State, p: Pawn, j: Job, stand: number) {
  if (p.role === 'child') return 0;
  const own = p.sex === 'f' ? SPINNERS.women[p.role] || 0 : 0,
    hh = p.household === null ? null : st.households[p.household],
    men = p.sex === 'm' && hh && practice(st, hh) === 'everyone' ? SPINNERS.men : 0;
  return Math.max(own, men, stand & 1 ? SPINNERS.women.wife : 0);
}
// A hank spun: a quarter of a fleece taken (TEXTILE.hanks a fleece), one hank put; nothing without the wool of a hank.
function spun(st: State, hh: Household) {
  if (woolOf(hh) < 1 / TEXTILE.hanks) return 0;
  Stores.take(st, hh, 'wool', 1 / TEXTILE.hanks, 'spin');
  Stores.put(st, hh, 'yarn', 1, 'spin');
  return 1;
}
// The hanks of a length woven into it, of the grade the weaver's skill draws (sim/workmanship); nothing without them.
function woven(st: State, hh: Household, maker: number | null) {
  if (yarnOf(hh) < TEXTILE.perLength) return 0;
  Stores.take(st, hh, 'yarn', TEXTILE.perLength, 'weave');
  Stores.put(st, hh, 'cloth', 1, { kind: 'weave', grade: maker == null ? 1 : Workmanship.draw(st, maker, 'weaving') });
  return 1;
}
// The loom, a making the head begins through the verb project (sim/makings): possible with none and none under way, and a village wood
// to fell its timber in. The head weighs it once a year from the winter's start, and wants it when the household holds the yarn of a
// length spun and waiting (so settlers build theirs once the spinning is under way, not in their first busy winter). A small
// construction, beside any other project (VB-1414).
declareMaking('loom', {
  small: true,
  why: (st: State, hh: Household, f: Farmstead) => {
    if (hasLoom(st, hh)) return `the household has a loom`;
    if (Projects.underWay(st, hh.id, 'loom')) return `the household has a loom under way`;
    return st.villages[f.village].wood.length
      ? null
      : `${st.villages[f.village].name} has no wood to fell its timber in`;
  },
  begin: (st: State, hh: Household, f: Farmstead) => ({
    steps: [{ kind: 'loom', place: f.house, hours: TEXTILE.loomHours, wood: 0, timber: TEXTILE.loomTimber }],
  }),
  look: {
    from: 3 * SEASON_DAYS,
    want: (st: State, hh: Household, f: Farmstead) =>
      !hasLoom(st, hh) && st.villages[f.village].wood.length && yarnOf(hh) >= TEXTILE.perLength ? {} : null,
  },
});
// The looms a scenario's households start with: every farm that has stood for years has one (not the founders', who land with what
// they carry), as its hand cart (sim/carts seedCarts), of an age below TEXTILE.loomStartAge years spread by the household's id (as the
// start's querns, sim/quern), so that they do not all wear out in one year.
function seedLooms(st: State) {
  if (!st.liveHouseholds) throw new Error('sim/textile: st.liveHouseholds is missing');
  for (const id of st.liveHouseholds)
    if (st.households[id].farmstead !== null)
      st.households[id].loom = { built: st.t - ((id * 7) % TEXTILE.loomStartAge) * YEAR };
}
// The fleeces a scenario's households start with (VB-363): a household with sheep holds the year's, one for each, as the fold shears them.
function seedFleeces(st: State) {
  const now = st.t;
  st.t = 0; // booked at the start, as the households' provisions are
  for (const hd of st.herds) {
    if (hd.species !== 'sheep' || hd.household === null || !st.households[hd.household]) continue;
    const hh = st.households[hd.household];
    if (hh.farmstead !== null) Stores.put(st, hh, 'wool', hd.ewes + hd.rams, 'start');
  }
  st.t = now;
}
function loomBuilt(st: State, j: Job, hh: Household) {
  const f = st.farmsteads[hh.farmstead];
  hh.loom = { built: st.t };
  log(st, `${f.name} has built a loom.`, { kind: 'loomBuilt', ...atFarm(f) });
}
// The job kinds (sim/kinds registers them; their fields are described there).
const KINDS: Record<string, JobKind> = {
  spin: kind({
    words: {
      verb: 'Spinning',
      go: 'Going home to spin',
      name: 'Spin the wool',
      label: 'Spinning',
    },
    where: {
      at: ['house'],
      needs: ['fleece'],
      gives: ['yarn'],
      anim: null,
      spot: onTile('spinning'),
    },
    work: {
      hours: TEXTILE.spinHours,
      hands: 1,
      type: 'household',
      craft: 'spinning',
    },
    find: {
      // while the household holds the wool of a hank and fewer hanks than its head's target
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (woolOf(hh) >= 1 / TEXTILE.hanks && yarnOf(hh) < Targets.target(st, hh, 'yarn'))
          post(`spin:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      rank,
      urgency: () => TEXTILE.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => {
        spun(st, hh);
      },
    },
  }),
  weave: kind({
    words: {
      verb: 'Weaving',
      go: 'Going home to weave',
      name: 'Weave cloth',
      label: 'Weaving',
    },
    where: {
      at: ['house'],
      needs: ['yarn', 'loom'],
      gives: ['cloth'],
      anim: null,
      spot: onTile('loom'),
    },
    work: {
      hours: TEXTILE.weaveHours,
      hands: 1,
      type: 'household',
      craft: 'weaving',
    },
    find: {
      // while the household has its loom and the hanks of a length
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (hasLoom(st, hh) && loomYarn(st, hh) >= TEXTILE.perLength) post(`weave:h${hh.id}`, f.house, { farm: f });
      },
    },
    value: {
      rank,
      urgency: () => TEXTILE.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, maker) => {
        woven(st, hh, maker);
      },
    },
  }),
  loom: kind({
    words: {
      verb: 'Building a loom',
      go: 'Going to build the loom',
      name: 'Build a loom',
      label: 'Loom',
    },
    where: {
      at: ['house'],
      needs: ['timber'],
      gives: ['loom'],
      anim: 'mallet',
      spot: onTile('loom'),
    },
    work: {
      hours: TEXTILE.loomHours,
      hands: 1,
      type: 'upkeep',
      craft: 'building',
      project: true,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => Projects.stepEnds(st, j, hh, loomBuilt),
    },
  }),
};
// worked indoors (VB-1820: the work step says it, sim/methods labour; no field of the kind)
M_sim_methods.labour(KINDS.weave, { inside: true });
M_sim_methods.labour(KINDS.loom, { inside: true });
M_sim_methods.labour(KINDS.spin, { inside: true });
// The hanks a household spins (sim/targets): TEXTILE.yarnStock by default; beyond that, what the fleeces in its store give, as far as
// the hands spin them in their spare hours.
Targets.made({
  good: 'yarn',
  unit: 'hank',
  whole: true,
  need: () => TEXTILE.yarnStock,
  most: (st: State, hh: Household, f: Farmstead, spare: number) =>
    Math.min(Math.floor(woolOf(hh) * TEXTILE.hanks + 1e-9), Math.floor(spare / TEXTILE.spinHours)),
  held: (st: State, hh: Household) => yarnOf(hh),
  spare: {
    kind: 'spin', // as far as its wool goes
    hours: (st: State, hh: Household, lack: number) =>
      Math.min(lack, Math.floor(woolOf(hh) * TEXTILE.hanks + 1e-9)) * TEXTILE.spinHours,
  },
});
// The lengths ordered of household hh, as its head reckons it can place them (sim/asks @state plan.placed)
// @reads plan.placed: as sim/asks placedOf gives it, whose module is loaded after this one
const ordered = (st: State, hh: Household): number => st.plans.households.get(hh.id)?.placed?.goods.cloth || 0;
// The fleeces household hh's dress takes (VB-1976): two of a length for each of its people whose dress will want one within a year
// (sim/dress: under DRESS.mend), less the yarn and the cloth it holds; none with no hands to spin it. What it holds beyond it is wool to
// spare, and what it lacks it asks for, buys at a door or swaps for at the fair; a flock's own fleeces are its first source.
function woolNeed(st: State, hh: Household) {
  const lengths = dressDue(st, hh, YEAR) + ordered(st, hh), // and the lengths ordered of it (VB-2221)
    other = taken(st, hh); // and what its embroidery has still to take (VB-2277)
  if (!(lengths || other) || !Targets.hands(st, hh)) return 0;
  const hanks = Math.max(0, lengths - clothOf(hh)) * TEXTILE.perLength + other - yarnOf(hh);
  return Math.max(0, hanks) / TEXTILE.hanks;
}
// ---- cloth woven to order (VB-2221) ----
// A well-off house orders good clothes for its couple (sim/dress wantFine) from the best weaver it deals with, even where it weaves its own
// everyday cloth; every other household goes on weaving for itself (Kim, 21 Dec 2026: no weaver's role yet). A length that turns out no
// better than sound is worn by whoever needs it, and the head orders again.
const WEAVES = TEXTILE.weaveHours + TEXTILE.perLength * TEXTILE.spinHours; // hours a length, its yarn with it
// Household hh's lengths a head counts as held: the good ones, where it wants such; else (and for a weaver with orders)
// those its people's worn dress does not take
function clothHeld(st: State, hh: Household) {
  const n = clothOf(hh);
  if (!n) return 0;
  if (!ordered(st, hh) && Dress.wantFine(st, hh).length) return Stores.heldFrom(hh, 'cloth', Finery.FINERY.grade);
  return Math.max(0, n - hh.members.filter((id) => st.pawns[id].alive && Dress.due(st, st.pawns[id], 0)).length);
}
// The lengths household hh could weave for others from the wool, yarn and cloth it holds beyond its own people's dress within a year: a
// weaver takes orders for these alone (23 Dec 2026: where it asked for the wool besides, wool lay waiting at a few weavers' and more people
// went in rags)
const lengthsSpare = (st: State, hh: Household) =>
  Math.floor((woolOf(hh) * TEXTILE.hanks + yarnOf(hh) - taken(st, hh)) / TEXTILE.perLength + clothOf(hh) + 1e-9) -
  dressDue(st, hh, YEAR);
// The worth of a length by hh's best weaver's skill, against a sound one (those who weave there: `practice`)
function weaverOf(st: State, hh: Household) {
  const all = practice(st, hh) === 'everyone';
  let top = 0;
  for (const id of hh.members)
    if (isHand(st, st.pawns[id]) && (all || st.pawns[id].sex === 'f'))
      top = Math.max(top, Workmanship.expectedWorth(st, id, 'weaving'));
  return top;
}
// Whether household hh has `hanks` hanks spun, and beside them the yarn and wool of the clothes its people want for now and have no cloth for:
// what embroidery may take
const canSpareYarn = (st: State, hh: Household, hanks: number) =>
  yarnOf(hh) >= hanks &&
  yarnOf(hh) + woolOf(hh) * TEXTILE.hanks - TEXTILE.perLength * Math.max(0, dressDue(st, hh, 0) - clothOf(hh)) >= hanks;
// Whether household hh can weave, and holds `hanks` hanks, spun or as wool, beyond its people's dress within a year and the cloth and
// fleeces ordered of it: for a work beside its cloth (sim/hangings)
const hasYarnFor = (st: State, hh: Household, hanks: number) =>
  hasLoom(st, hh) &&
  weaverOf(st, hh) > 0 &&
  woolOf(hh) * TEXTILE.hanks +
    yarnOf(hh) -
    (st.plans.households.get(hh.id)?.placed?.goods.wool || 0) * TEXTILE.hanks -
    TEXTILE.perLength * Math.max(0, dressDue(st, hh, YEAR) + ordered(st, hh) - clothOf(hh)) >=
    hanks;
Targets.made({
  good: 'cloth',
  unit: 'length',
  whole: true,
  need: (st: State, hh: Household) => Dress.wantFine(st, hh).length,
  most: (st: State, hh: Household, f: Farmstead | null, spare: number) =>
    f && hasLoom(st, hh) && weaverOf(st, hh) > 0
      ? Math.max(0, Math.min(Math.floor(spare / WEAVES), lengthsSpare(st, hh)))
      : 0,
  held: clothHeld,
  skilled: weaverOf,
  gradeWorth: (g: number) => Norms.norm('workmanship', g),
  lacks: (st: State, hh: Household) => Targets.short([{ good: 'yarn', need: TEXTILE.perLength, have: yarnOf(hh) }]),
  seeks: true,
  wish: () => true, // it is dressed without
  spare: {
    kind: 'weave', // at its loom, as far as its yarn and its wool go; the spinning is the yarn's
    hours: (st: State, hh: Household, lack: number) =>
      hasLoom(st, hh)
        ? Math.min(lack, Math.floor((woolOf(hh) * TEXTILE.hanks + yarnOf(hh)) / TEXTILE.perLength + 1e-9)) *
          TEXTILE.weaveHours
        : 0,
  },
});
Rules.contribute({
  rule: 'need',
  source: 'sim/textile',
  key: 'cloth',
  label: 'Good clothes, for standing',
  tunables: ['FINERY.pride', 'FINERY.cap'],
  value: (st: State, c: NeedCtx) => {
    if (!c.good || c.good.id !== 'cloth' || !c.hh) return 0;
    const hh = c.hh,
      W = Dress.wantFine(st, hh),
      lack = (n: number) => Math.max(0, W.length - n),
      has = clothHeld(st, hh);
    return W.length ? Finery.worthTo(st, hh, W[0], 'clothes') * (lack(has) - lack(Math.max(0, has + c.n))) : 0;
  },
});
// Wool is no work of its own to make more of (the flock grows it), so what may be held beyond the need is what is held: a household with
// fleeces to spare serves the asks (sim/asks), one with none asks.
Targets.made({
  good: 'wool',
  unit: 'fleece',
  whole: false,
  need: woolNeed,
  most: (st: State, hh: Household) => Math.max(0, woolOf(hh) - woolNeed(st, hh)),
  held: (st: State, hh: Household) => woolOf(hh),
});
Rules.contribute({
  rule: 'need',
  source: 'sim/textile',
  key: 'wool',
  label: "Wool, for the household's dress",
  tunables: ['TEXTILE.hanks', 'TEXTILE.perLength', 'DRESS.mend', 'DRESS.years'],
  value: Targets.lackWorth('wool', woolOf),
});
jobs('sim/textile', KINDS, { spin: [850, ['farmAfterPlans', 420]], weave: [860, ['farmAfterPlans', 430]], loom: 870 });
export {
  TEXTILE,
  SPINNERS,
  KINDS,
  woolNeed,
  practice,
  rank,
  hasLoom,
  weaverOf,
  hasYarnFor,
  canSpareYarn,
  alsoTakes,
  yarnOf,
  clothOf,
  spun,
  woven,
  seedLooms,
  seedFleeces,
};
