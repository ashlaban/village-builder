// @sys sim/mending [agency]: the worn tools carried to the smithy (VB-2247): a head whose tools go to another's forge (sim/ironwork forgeOf)
//   sends one of the household there with all that are worn, and the iron it has for them; they lie at the forge while the smith mends
//   them, their work at home going at a wooden tool's pace; and when they are done one of the household fetches them, with the grain
//   that pays (in full: the rest on credit or with goodwill). Both ways are journeys in the household's plan (sim/journeyplan).
import type { Household, State, SmithTrip, Stay } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, SEASON_DAYS, TRAVEL } from './rules.ts';
import { on } from './events.ts';
import { issue, register } from './commands.ts';
import { farmerOf, fullName, notLivingWhy, unplanned } from './records.ts';
import { byHand } from './steps.ts';
import { journey, journeyOf, planJourney } from './journeyplan.ts';
import { smithTrip } from './journeys.ts';
import { fetcherOf } from './gifts.ts';
import { payInHand } from './credit.ts';
import * as Lying from './lying.ts';
import { hourWorth } from './levies.ts';
import { landRate } from './crops.ts';
import { hasRoute } from './routes.ts';
import * as Records from './facilityrecords.ts';
import * as Norms from './norms.ts';
import * as Stores from './stores.ts';
import { ploughs } from './ard.ts';
import { KIT, toolOf, condition, shareOf, toolYear, type Tool } from './toolset.ts';
import { bringHome, callForLot, layAtForge, lotOf, takeAway, takeUpLot } from './toolset.ts';
import { TOOLS, forgeOf, freeIron, litForge, mendIronOf, mendable, needsMending } from './ironwork.ts';
import { hoursApart } from './farmways.ts';

// The fields this module owns, declared beside their code (the shared records are in src/types.ts; TypeScript merges them).
declare module '../types.ts' {
  interface VerbArgs {
    toSmith: object;
  }
}
VB.counter('toolsCarried', 'Worn tools set out with to a smithy (sim/mending, VB-2247)');
VB.counter('smithTrips', 'Ways to a smithy with worn tools, or for the mended ones (sim/mending, VB-2247)');
VB.counter('smithWalk', 'Walking hours, there and back, of those ways (sim/mending, VB-2247)');
const TOLERANCE = 1e-9;
// @tunable MENDING (VB-2247; Proposed, no source, for the tuning run): wait, the game days tools lie at a smithy before they are fetched as
//   they are (a season: the smith lacks the iron, the charcoal or the hours).
const MENDING = { wait: SEASON_DAYS };

// The forge household hh takes its tools to: another household's on another farm, or null
function smithyOf(st: State, hh: Household) {
  const g = forgeOf(st, hh);
  return g && g.household !== null && g.household !== hh.id && g.id !== hh.farmstead ? g : null;
}
// The tools of household hh a smith would mend now (sim/ironwork), all of them at home: none while his forge is cold
const worn = (st: State, hh: Household): Tool[] =>
  lotOf(hh) ? [] : KIT.filter((t) => needsMending(st, hh, t) && mendable(st, hh, t) && litForge(st, hh, t) !== null);
// Of those, the ones whose work does not stand waiting in the fields now: a plough goes to the smith when the ploughing is over. (The axe's
// work never ends, and a day or two of it with an old one costs little.)
function unused(st: State, hh: Household, tools: Tool[]) {
  const busy = new Set<Tool>(),
    ox = ploughs(st, hh);
  for (const j of st.jobsBy.get(`household:${hh.id}`) ?? []) {
    for (const t of [toolOf(j.kind), toolOf(j.kind, ox)]) if (t && t !== 'axe') busy.add(t);
  }
  return tools.filter((t) => !busy.has(t));
}
// The walking hours from household hh's house to the forge of farm g and home again
const wayOf = (st: State, hh: Household, g: number) =>
  2 * hoursApart(st, st.farmsteads[hh.farmstead], st.farmsteads[g]);
// Whether taking `tools` to the smithy now is worth the way to head hh: the hours of work a year their wear costs, at the food an hour of
// land work brings, against the hours of the way there with them and the way for them, at what an hour is worth to the household now
// (sim/levies: little in the slack season, so that a farmer goes to the smith in winter). The price of the work is paid sooner or later
// for what wears, and weighs on neither side.
function worthTheWay(st: State, hh: Household, g: number, tools: Tool[]) {
  const lost = tools.reduce((n, t) => n + toolYear(st, hh, t) * shareOf(hh, t) * (1 - condition(hh, t)), 0);
  return lost * landRate() > 2 * wayOf(st, hh, g) * hourWorth(st, hh);
}
// Whether tool t needs the smith no more: worn by less than half a mending
const sound = (hh: Household, t: Tool) => condition(hh, t) >= 1 - TOOLS.mend / 2 - TOLERANCE;
// Whether the tools of household hh that lie at a smithy are to be fetched: the smith has no more to do at them; or he has not come to it in
// MENDING.wait days; or there is no smith there any more
function ready(st: State, hh: Household) {
  const m = lotOf(hh);
  if (!m || m.lies === null || m.called) return false;
  const g = st.farmsteads[m.forge];
  return (
    g.household === null ||
    !Records.standing(st, g, 'smithy') ||
    st.t - m.lies >= MENDING.wait * DAY ||
    m.tools.every((t) => sound(hh, t))
  );
}
// Why household hh can send nobody to a smithy now, or null
function smithWhy(st: State, hh: Household) {
  const m = lotOf(hh);
  if (m) return m.lies === null || m.called ? 'the tools are on their way' : null;
  const g = smithyOf(st, hh);
  if (!g) return 'no smith within reach';
  if (!worn(st, hh).length) return 'no tool needs the smith';
  return hasRoute(st, st.farmsteads[hh.farmstead].house, g.house) ? null : 'no way by land leads there now';
}
// At its review the head of household hh plans the way to the smithy, there with the worn tools or to fetch them, for the next morning. One
// played, or on its own commands, decides itself (the verb toSmith).
function review(st: State, hh: Household) {
  if (hh.farmstead === null || hh.holder === null || unplanned(st, hh.holder) || journeyOf(st, hh.id, 'smith')) return;
  if (lotOf(hh)) {
    if (!ready(st, hh)) return;
  } else {
    const g = smithyOf(st, hh),
      all = g ? worn(st, hh) : [];
    if (!g || !all.length || !worthTheWay(st, hh, g.id, all)) return;
    const tools = unused(st, hh, all);
    if (tools.length < all.length && (!tools.length || !worthTheWay(st, hh, g.id, tools))) return;
  }
  const who = fetcherOf(st, hh);
  if (who >= 0 && st.agents[who].away === undefined && smithWhy(st, hh) === null)
    issue(st, { actor: hh.holder, verb: 'toSmith', target: who, source: 'pawn' });
}
VB.reviewStage({
  at: 166,
  owner: 'sim/mending',
  note: 'worn tools sent to the smithy, or fetched',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh && !hh.dissolved) review(st, hh);
  },
});
journey('sim/mending', 'smith', 2076, {
  noun: 'way to the smithy',
  name: 'Take the tools to the smith',
  icon: 'act:walk',
  any: true,
  off: 'Did not go to the smithy',
  goer: fetcherOf,
  hours: (st, hh) => {
    const g = lotOf(hh)?.forge ?? smithyOf(st, hh)?.id;
    return g === undefined ? 0 : wayOf(st, hh, g);
  },
  setOut: (st, hh, who) => {
    const why = smithWhy(st, hh);
    if (why === null) setOut(st, hh, who);
    return why;
  },
});
// Pawn `who` of household hh sets out: to fetch the tools that lie at a smithy, with the grain that pays for the work, the rest owing (sim/credit);
// or there with the worn ones, and the iron the household has for them
function setOut(st: State, hh: Household, who: number) {
  const fetch = lotOf(hh) !== undefined,
    all = worn(st, hh),
    spared = unused(st, hh, all),
    // (a head who sends them while all have work to do means those)
    tools = spared.length ? spared : all;
  if (!fetch) takeAway(hh, smithyOf(st, hh)!.id, tools);
  const m = lotOf(hh)!,
    g = st.farmsteads[m.forge],
    to = g.household === null || st.households[g.household].dissolved ? null : g.household,
    trip: SmithTrip = { household: hh.id, forge: g.id, fetch, iron: 0, to, grain: 0, parts: {} };
  if (fetch) {
    // the blooms brought and not used stay the smith's, for that much less
    const due = Math.max(0, m.due - m.iron * Norms.norm('worth', 'metal/iron'));
    if (to !== null && due > TOLERANCE) {
      const got = payInHand(st, st.households[to], hh, due, TRAVEL.load, trip.parts);
      trip.grain = got.grain;
      if (got.ware.length) trip.ware = got.ware;
    }
    callForLot(hh, true);
  } else {
    const need = tools.reduce((n, t) => n + mendIronOf(hh, t, true), 0),
      iron = Math.min(need, freeIron(st, hh));
    if (iron > TOLERANCE) trip.iron = Stores.take(st, hh, 'metal/iron', iron, { kind: 'mendtools', to: g.name });
    VB.count.toolsCarried += tools.length;
  }
  const hours = wayOf(st, hh, g.id);
  VB.count.smithTrips++;
  VB.count.smithWalk += hours;
  smithTrip(st, st.agents[who], trip, g.house, hours);
}
// The lot that stay j is on the way with, or for; null, it is no more (its household gone), or it lies at the smithy and its bearer has done
const lotFor = (st: State, j: Stay) => {
  if (j.smith!.laid) return null;
  const m = lotOf(st.households[j.smith!.household]);
  return m && m.forge === j.smith!.forge ? m : null;
};
// At the smithy: the worn tools and their iron are laid down, where a smith is there to take them; or the grain is paid and the mended ones
// taken up
on('smithReached', 'sim/mending', (st: State, { stay: j }) => {
  const s = j.smith!,
    g = st.farmsteads[s.forge],
    m = lotFor(st, j),
    smith = g.household === null || st.households[g.household].dissolved ? null : st.households[g.household];
  if (s.fetch) {
    const payee = s.to === null || st.households[s.to].dissolved ? st.villages[g.village] : st.households[s.to];
    for (const x of s.ware ?? [])
      if ('farmstead' in payee) Stores.put(st, payee, x.good, x.n, { kind: 'sale', from: st.farmsteads[j.from!].name });
      else Lying.leaveGoods(st, x, x.n, g.house, { type: 'village', id: payee.id });
    delete s.ware;
    if (s.grain > TOLERANCE) {
      Stores.put(st, payee, 'grain', s.grain, { kind: 'sale', from: st.farmsteads[j.from!].name }, s.parts);
      s.grain = 0;
      s.parts = {};
    }
    if (m) takeUpLot(st.households[s.household]);
    return;
  }
  if (!m || !smith || !Records.standing(st, g, 'smithy')) return; // back home with them
  if (s.iron > TOLERANCE)
    Stores.put(st, smith, 'metal/iron', s.iron, { kind: 'mendtools', from: st.farmsteads[j.from!].name });
  layAtForge(st.households[s.household], st.t, s.iron);
  s.iron = 0;
  s.laid = true;
});
// Home again: the tools it brings, mended or not, are in use, and iron that found no smith is back in the store
on('smithDone', 'sim/mending', (st: State, { stay: j }) => {
  const m = lotFor(st, j);
  ironBack(st, j);
  if (m && m.lies === null) bringHome(st.households[j.smith!.household]);
});
// The iron still in the bearer's hands into his household's store (his own by now, where the one that sent him is no more)
function ironBack(st: State, j: Stay) {
  const s = j.smith!,
    sent = st.households[s.household],
    own = st.pawns[j.pawn].household,
    hh = !sent.dissolved ? sent : own === null ? null : st.households[own];
  if (hh && s.iron > TOLERANCE)
    Stores.put(st, hh, 'metal/iron', s.iron, { kind: 'mendtools', back: st.farmsteads[j.from!].name });
  s.iron = 0;
}
// Dead on the way: the tools he bore and their iron are his household's (not left lying: Proposed); those he went for lie there for another
on('smithFell', 'sim/mending', (st: State, { stay: j }) => {
  const m = lotFor(st, j);
  ironBack(st, j);
  if (!m) return;
  if (m.lies === null) bringHome(st.households[j.smith!.household]);
  else callForLot(st.households[j.smith!.household], false);
});
// toSmith(target: who goes): a head sends one of the household to the smithy its tools go to, the next morning: with the worn ones, or,
// while some lie there, to fetch them as they are
const goer = (c: { actor: number; target?: unknown }) => (typeof c.target === 'number' ? c.target : c.actor);
register('toSmith', {
  name: 'Take the tools to the smith',
  does: 'A head sends one of the household to the smithy with the worn tools, or to fetch them.',
  check: (st: State, c) => {
    const no = notLivingWhy(st, c.actor);
    if (no) return no;
    const hh = farmerOf(st, c.actor);
    if (!hh) return `${fullName(st.pawns[c.actor])} heads no household with a farm`;
    const who = goer(c);
    if (!hh.members.includes(who) || !st.pawns[who].alive) return 'only one of the household can go';
    return smithWhy(st, hh);
  },
  run: (st: State, c) => {
    const hh = farmerOf(st, c.actor)!,
      site = st.farmsteads[lotOf(hh)?.forge ?? smithyOf(st, hh)!.id].house;
    planJourney(st, hh.id, goer(c), { kind: 'smith', site }, byHand(st, hh.id));
    return true;
  },
});
// For the page: what the head of household hid can do about its worn tools now (null: no smith within reach): the way planned, if one is;
// whether the way would be to fetch those that lie at the smithy, and how many of them are mended; the tools it is for; its hours; who would go; and
// why nobody can go, or null
function smithView(st: State, hid: number) {
  const hh = st.households[hid],
    m = lotOf(hh),
    g = m ? st.farmsteads[m.forge] : hh.farmstead === null ? null : smithyOf(st, hh);
  if (!g) return null;
  const tools = m ? m.tools : worn(st, hh),
    who = fetcherOf(st, hh);
  return {
    farm: g.id,
    planned: journeyOf(st, hid, 'smith') !== null,
    fetch: m !== undefined,
    tools,
    done: m ? tools.filter((t) => sound(hh, t)).length : 0,
    hours: wayOf(st, hh, g.id),
    who: who < 0 ? hh.holder : who,
    why: smithWhy(st, hh),
  };
}
const X_PAGE = ['smithView'] as const;
export { X_PAGE as PAGE, smithView, MENDING, review, ready, smithWhy, smithyOf, worn, worthTheWay };
