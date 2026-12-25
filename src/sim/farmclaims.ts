// @sys sim/farmclaims [social]: claims on empty farms (VB-033): the old family's birthright, who may claim a farm in the order of the village's
import type {
  State,
  Farmstead,
  Household,
  Offer,
  Job,
  Pawn,
  ProjectPlan,
  Answer,
  Claim,
  OwnerRef,
  Title,
} from '../types.ts';
import type { Cal } from './rules.ts';
import type { Post } from './kinds.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { YEAR, CLAIMS, MARRIAGE, BUILD } from './rules.ts';
import { CROPS } from './crops.ts';
import { emit } from './events.ts';
import { issue, register } from './commands.ts';
import {
  living,
  spouseOf,
  kinDegree,
  practice,
  settlementIdOf,
  log,
  fullName,
  personEvent,
  atFarm,
  atHousehold,
} from './records.ts';
import { withinDay } from './villagehours.ts';
import { bufferOf } from './traits.ts';
import { wishOf, moveWhy as whose } from './wishes.ts';
import { onFarm, projectsOf } from './projects.ts';
import { landed, barredWhy, goesWith, contribute } from './holding.ts';
import { opinionOf } from './relations.ts';
import * as CL from './claims.ts';
import * as Disputes from './disputes.ts';
import * as Stores from './stores.ts';
import { reserved } from './stores.ts';
import * as Offers from './offers.ts';
import { keptDone } from './progress.ts';
import { activePlots, MAX_PLOTS, newHearthWhy } from './expansion.ts';
import { hasPlot } from './allotment.ts';
import { keepHouse } from './house.ts';
import { kind, jobs, sharedRule } from './tasks.ts';
import { atLeast, rationOf } from './ages.ts';
import { toRef } from './party.ts';
import type { PartyKind } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    farmMended: { farm: any };
    plotGranted: { village: number; pawn: number; site: { house: number } | null };
    rightLost: { type: PartyKind; id: number; tile: number; told?: boolean; text?: string; at?: any };
  }
}
// "Claims on empty farms" custom, the claim at the moving round, the restoration, and the claimants moving in

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/farmclaims', {
  claim: { group: 'land', notice: 'farm', skip: 'farm', word: 'farms claimed' },
  claimEnded: {},
});

// ---- a vacant tenancy (sim/tenancy, VB-317): a farm foreclosed whose household is gone, let by its owner as an empty farm is claimed ----
// The owner household of farm f when it is a vacant tenancy with a living holder to let it, or null.
// (st.tenancyEnds 'vacant', written by sim/tenancy at the moving round).
function lettorOf(st: State, f: Farmstead): Household | null {
  let t: Title | null | undefined = null;
  if (f.household === null && st.tenancyEnds && st.tenancyEnds.get(f.house) === 'vacant') {
    if (!st.titles) throw new Error(`lettorOf: farm ${f.id} has a vacant tenancy but st.titles is missing`);
    t = st.titles.get(f.house);
  }
  const hh = t && t.owner.type === 'household' ? st.households[t.owner.id] : null;
  return hh && !hh.dissolved && hh.holder !== null && st.pawns[hh.holder].alive ? hh : null;
}
// Its owner lets it only to one it does not think ill of (an opinion below 0, as at a tenant's handover).
const lets = (st: State, O: Household, id: number) => opinionOf(st, O.holder, id) >= 0;
// A claim on an empty farm being restored is its claimant's project plan (VB-123; sim/plans makes it on the event projectBegun): {...,
//   holder: {type: 'pawn', id: the claimant}, what: 'restore', farm (its id), since (game hours), steps: [{kind: 'restore', place (the
//   house), hours (to restore, by the condition when claimed), done (hours worked), stake: 'farm'}]}; the claimant's unrealised claim
//   (`why` 'farm') stands on the house. `claimOn` reads it as farmstead.claim was read: {by, since, hours, done}, or null.
const claimOn = (st: State, f: Farmstead) => {
  const p = onFarm(st, f.id);
  return p && { by: p.holder.id, since: p.since, hours: p.steps[0].hours, done: p.steps[0].done, plan: p };
};
// ---- the birthright (bördsrätt; Kim, 1 Nov): when a farm empties, its last holder's family keeps a realised claim on its house ----
const PAWN = (id: number) => toRef('pawn', id);
// Farm f has emptied (at `since`, game hours) after `holder` held it: a realised birthright claim by that pawn on its house, until
// CLAIMS.birthrightYears after; none once that has passed (a scenario's farm empty longer).
function birthright(st: State, f: Farmstead, holder: number | null | undefined, since = st.t) {
  const until = since + CLAIMS.birthrightYears * YEAR;
  if (holder === null || holder === undefined || until <= st.t) return null;
  return CL.addClaim(st, f.house, PAWN(holder), 'birthright', { state: 'realised', until });
}
// The birthright standing on farm f, or null.
const birthrightOn = (st: State, f: Farmstead) => CL.claimsOn(st, f.house).find((c) => c.why === 'birthright') || null;
// ---- restoration (Kim, 30 Oct): hours along straight lines through 0 at condition 1, a sixth of a cottage's hours at 0.4 (20 h), half at
// 0.15 (60 h) and the whole at 0 (120 h): the cottage's row of BUILD.house, VB-2164 ----
const WHOLE = Object.values(BUILD.house.cottage).reduce((a, h) => a + h, 0);
const CURVE = [
  [1, 0],
  [0.4, WHOLE / 6],
  [0.15, WHOLE / 2],
  [0, WHOLE],
];
function restoreHours(c: number) {
  c = Math.max(0, Math.min(1, c));
  for (let k = 1; k < CURVE.length; k++) {
    const [c0, h0] = CURVE[k - 1],
      [c1, h1] = CURVE[k];
    if (c >= c1) return h0 + ((h1 - h0) * (c0 - c)) / (c0 - c1);
  }
  return CURVE[CURVE.length - 1][1];
}
// A farm that may be claimed: empty, and derelict rather than a ruin (below 15%; left out until the full rebuild, Kim 1 Nov), with no claim
// under way.
const claimable = (st: State, f: Farmstead) => f.household === null && f.state === 'derelict' && !onFarm(st, f.id);
// ---- who may claim, and in what order ----
// A pawn of `ids` (st.demand: landless adults who want out) who may claim a farm at all: every bar of sim/holding's table (grown, a home,
// no farm, no claim under way, no plot coming, no ward to keep). barred says which of these stands in the way, or null.
const barred = (st: State, id: number) => barredWhy(st, id, 'claim');
const free = (st: State, id: number) => barred(st, id) === null;
// Pawn id's restoration under way (its project plan 'restore'), or null.
const restoring = (st: State, id: number) =>
  projectsOf(st, 'pawn', id).find((p: ProjectPlan) => p.what === 'restore') || null;
// The farm whose claim pawn id, or their spouse, has under way, or null.
function claimOf(st: State, id: number) {
  const sp = spouseOf(st, id);
  const p = restoring(st, id) || (sp !== null ? restoring(st, sp) : null);
  return p ? st.farmsteads[p.farm] : null;
}
contribute('claim', (st: State, id: number) => claimOf(st, id) !== null); // a bar of sim/holding's table
// The claimants of farm f among `ids`, best first, under its village's `claims` practice (a key of the custom):
//   kin       while the old family's birthright stands, its kin first (any village within CLAIMS.farmHours), closest degree first; then the
//             farm's own villagers; once it lapses, the villagers only
//   villagers the farm's villagers, then those of villages within reach
//   anyone    any landless adult of a village within reach
//   assembly  the meeting assigns it to one of its own: most voice-weighted support through ties first (sim/claims, support)
// Then married couples before singles, then the oldest. One of a married couple stands for both (the first of them).
// Which farm a pawn would take is its own wish (pawn.wish, sim/wishes; the player's for the played pawn, VB-212, VB-680); the order is a rule.
// A vacant tenancy (sim/tenancy, VB-317) is let by its owner as an empty farm is claimed, to those of its own village only, and not to
// one its owner's holder thinks ill of.
function claimants(st: State, f: Farmstead, ids = st.demand, rule = practice(st, f.village).claims) {
  if (newHearthWhy(st, st.villages[f.village])) return []; // no wood for another hearth (Kim, 11 Dec 2026)
  const vid = f.village,
    right = rule === 'kin' ? birthrightOn(st, f) : null,
    lettor = lettorOf(st, f);
  const home = (id: number) => settlementIdOf(st, st.pawns[id]);
  const near = (id: number) => withinDay(st, home(id), vid, CLAIMS.farmHours); // there and back in a day (VB-290)
  const degree = new Map();
  if (right)
    for (const id of ids) {
      const d = kinDegree(st, id, right.by.id);
      if (Number.isFinite(d)) degree.set(id, d);
    }
  const keep = (id: number) => {
    if (!free(st, id)) return false;
    if (lettor && (home(id) !== vid || !lets(st, lettor, id))) return false;
    const wish = wishOf(st, id, 'claim');
    if (wish !== null && wish !== f.id) return false; // its wish: no farm, or only the one it names
    if (rule === 'kin') return home(id) === vid || (degree.has(id) && near(id));
    if (rule === 'assembly') return home(id) === vid;
    return near(id);
  };
  let list = ids.filter(keep);
  const cls = (id: number) =>
    rule === 'kin' ? (degree.has(id) ? 0 : 1) : rule === 'villagers' ? (home(id) === vid ? 0 : 1) : 0;
  const key = new Map();
  if (rule === 'kin') for (const id of list) key.set(id, degree.has(id) ? degree.get(id) : 0);
  if (rule === 'assembly') {
    const sup = Disputes.support(
      st,
      list.map((id) => ({ by: PAWN(id) })),
      vid,
    );
    list.forEach((id, k) => key.set(id, -sup[k]));
  }
  const couple = (id: number) => {
    const sp = spouseOf(st, id);
    return sp !== null && st.pawns[sp].alive ? 0 : 1;
  };
  list.sort(
    (a, b) =>
      cls(a) - cls(b) ||
      (key.get(a) || 0) - (key.get(b) || 0) ||
      couple(a) - couple(b) ||
      st.pawns[a].born - st.pawns[b].born ||
      a - b,
  );
  const seen = new Set();
  list = list.filter((id) => {
    const sp = spouseOf(st, id);
    if (seen.has(id)) return false;
    seen.add(id);
    if (sp !== null) seen.add(sp);
    return true;
  });
  return list;
}
// ---- the claim, at the moving round ----
const HH = (id: number): OwnerRef => ({ type: 'household', id });
// The claimant of farm f may still take it: alive, in a household, with no farm of their own meanwhile.
const valid = (st: State, f: Farmstead) => {
  const p = st.pawns[claimOn(st, f).by];
  return p.alive && p.household !== null && !landed(st, p.id) && f.household === null;
};
// Pawn id claims farm f: the claim, the claimant's unrealised claim on the house, renewed by the restoration (`worked`); no longer waiting
// for land (st.demand; sim/heirs' wantsOut leaves claimants out). `let_`: the owner that offered it the farm's tenancy (sim/farmoffered).
function startClaim(st: State, f: Farmstead, id: number, let_: Household | null = null) {
  const p = st.pawns[id],
    sp = spouseOf(st, id),
    right = birthrightOn(st, f),
    v = st.villages[f.village];
  const hours = restoreHours(f.condition ?? 1);
  emit(st, 'projectBegun', {
    type: 'pawn',
    id,
    project: {
      what: 'restore',
      farm: f.id,
      since: st.t,
      steps: [{ kind: 'restore', place: f.house, hours, done: 0, stake: 'farm' }],
    },
  });
  CL.addClaim(st, f.house, PAWN(id), 'farm', { state: 'unrealised', until: null }); // the last holder's own birthright is taken up by it
  st.demand = st.demand.filter((q) => q !== id && q !== sp);
  const kin = right && Number.isFinite(kinDegree(st, id, right.by.id)) && practice(st, f.village).claims === 'kin';
  if (let_) {
    const owner = st.farmsteads[let_.farmstead].name;
    personEvent(st, id, 'claim', `Took the tenancy of ${f.name} in ${v.name}, offered by ${owner}`, false); // recorded below
    log(
      st,
      `${fullName(p)} takes the tenancy of ${f.name} in ${v.name}, offered by ${owner}, and sets about mending it (${Math.round(hours)} hours).`,
      { kind: 'claim', pawn: id, other: let_.holder, ...atFarm(f) },
    );
    return;
  }
  personEvent(st, id, 'claim', `Claimed the empty farm ${f.name} in ${v.name}${kin ? ' by birthright' : ''}`, false); // recorded below
  log(
    st,
    `${fullName(p)} claims the empty farm ${f.name} in ${v.name}${kin ? ", by the old family's birthright," : ''} and sets about ` +
      `mending it (${Math.round(hours)} hours).`,
    { kind: 'claim', pawn: id, ...atFarm(f) },
  );
}
// The claim ends unfulfilled (the claimant died or took land, or the claim lapsed): the farm stands empty, claimable again.
function endClaim(st: State, f: Farmstead, text: string) {
  const by = claimOn(st, f).by;
  CL.dropClaim(st, f.house, PAWN(by));
  emit(st, 'rightLost', { type: 'pawn', id: by, tile: f.house, told: true }); // its plan is dropped (sim/plans); told below
  if (text) log(st, text, { kind: 'claimEnded', ...atFarm(f) });
}
const ended = (st: State, f: Farmstead) => {
  const p = st.pawns[claimOn(st, f).by];
  endClaim(
    st,
    f,
    p.alive
      ? `${fullName(p)} gives up the claim on ${f.name}, having land now.`
      : `The claim on ${f.name} died with ${fullName(p)}.`,
  );
};
// At the moving round, after st.demand is counted and before plots are started (sim/allotment): each farm that may be claimed, in id order,
// goes to its first claimant (claimants) who has not claimed another this round. Claims whose claimant died or took land end first.
// The first claimant asks the one who speaks for the farm's village for it (the basis `land`, due at once: VB-692); one who holds an
// open offer about its future takes part only in that offer's step.
function claimFarms(st: State) {
  for (const f of st.farmsteads) if (onFarm(st, f.id) && !valid(st, f)) ended(st, f);
  for (const f of st.farmsteads) {
    if (!claimable(st, f)) continue;
    const pick = claimants(st, f).find((id) => Offers.askOf(st, id) === null);
    if (pick !== undefined) askLand(st, pick, f.village, { farm: f.id });
  }
}
// ---- the basis `land` of sim/offers (VB-692; plan VB-682, sections 2 and 4.4): {from (a landless adult), to (who speaks for the
// village: its eldest living holder until it has an alderman, VB-314), wants {farm} (an empty farm's id) or {plot (a village id), house
// (the site, or absent for the village to find one; a plot places no field, VB-1951)}}. The one asked answers by the village's custom,
// today's rule: a farm to the first of its claimants (claimants), a plot to one with none coming; where the asker speaks for the
// village itself, nobody else is asked. A yes is the claim (the claim verb) or the plot begun for the asker (sim/expansion, on the
// event plotGranted). A no is told, and nobody remembers it (a custom's no; the grievance is the claims review's). ----
function speakerOf(st: State, vid: number) {
  const al = st.villages[vid].alderman; // the village's agent (VB-314), while the office is filled
  if (al !== undefined && al !== null && st.pawns[al].alive) return al;
  let best = null;
  for (const id of st.villages[vid].farmsteads) {
    const f = st.farmsteads[id],
      hh = f.household === null ? null : st.households[f.household],
      p = hh && !hh.dissolved && hh.holder !== null ? st.pawns[hh.holder] : null;
    if (p && p.alive && (best === null || p.born < st.pawns[best].born)) best = p.id;
  }
  return best;
}
// The land an offer wants (its `wants`): a farm by its id, or a plot in a village by its id, with the site's house once one is chosen.
type Wants = { farm: number; plot?: undefined; house?: undefined } | { plot: number; house?: number; farm?: undefined };
const landVillage = (st: State, w: Wants) => (w.farm !== undefined ? st.farmsteads[w.farm].village : w.plot);
// Who is asked for land `w`: a vacant tenancy's owner's holder (sim/tenancy, VB-317), else the one who speaks for its village.
function askedFor(st: State, w: Wants) {
  const O = w.farm !== undefined ? lettorOf(st, st.farmsteads[w.farm]) : null;
  return O ? O.holder : speakerOf(st, landVillage(st, w));
}
const moveWhy = (st: State, id: number) => whose(st, id, null, 'found');
function landWhy(st: State, o: Offer) {
  const w = o.wants || {},
    p = typeof o.from === 'number' && Number.isInteger(o.from) ? st.pawns[o.from] : null;
  if (!p || !p.alive || p.household === null) return `pawn ${o.from} is not a living pawn with a home`;
  if (landed(st, p.id)) return `pawn ${p.id} has land`;
  if (w.farm !== undefined) {
    if (!st.farmsteads[w.farm] || !claimable(st, st.farmsteads[w.farm])) return `farm ${w.farm} cannot be claimed`;
  } else if (!st.villages[w.plot]) return 'land is an empty farm or a plot in a village';
  else if (w.house !== undefined && !Number.isInteger(w.house)) return "a plot's site is a house tile";
  else if (hasPlot(st, p.id)) return `pawn ${p.id} has a plot coming`;
  const sp = askedFor(st, w);
  if (o.to !== (sp === null ? p.id : sp)) return 'land is asked of the one who speaks for its village, or lets it';
  const whose = moveWhy(st, p.id);
  return typeof whose === 'string' ? whose : {};
}
const landAnswers = (st: State, o: Offer) =>
  [{ key: 'to', by: Offers.pawnSide(o.to, 'land') }, ...moveWhy(st, Offers.pawnSide(o.from, 'land'))]
    .filter((a) => a.by !== o.from)
    .map((a) => ({ key: a.key, by: a.by, yes: null }));
// The first claimant of farm f with pawn `from` among them, or null: `from` itself, who may claim it too, where its spouse comes first, as
// one of a couple stands for both
function firstWith(st: State, f: Farmstead, from: number) {
  const first = claimants(st, f, st.demand.includes(from) ? st.demand : [...st.demand, from])[0] ?? null;
  return first !== null && first === spouseOf(st, from) && claimants(st, f, [from]).length ? from : first;
}
function landYes(st: State, o: Offer, a: Answer) {
  const w = o.wants;
  if (a.key !== 'to') return true;
  const from = Offers.pawnSide(o.from, 'land');
  if (w.farm === undefined) return !hasPlot(st, from);
  return firstWith(st, st.farmsteads[w.farm], from) === from;
}
// A plot is given as startPlots gave it: two at a time in a village (the line is `MAX_PLOTS`), to one with none coming (VB-697).
const landWhat = (st: State, o: Offer) =>
  o.wants.farm !== undefined
    ? `the empty farm ${st.farmsteads[o.wants.farm].name} for ${fullName(st.pawns[Offers.pawnSide(o.from, 'land')])}`
    : `a plot in ${st.villages[o.wants.plot].name} for ${fullName(st.pawns[Offers.pawnSide(o.from, 'land')])}`;
const plotFull = (st: State, vid: number) =>
  activePlots(st, st.villages[vid]).filter((p: ProjectPlan) => p.holder.type === 'village').length >= MAX_PLOTS;
const landYesPlot = (st: State, o: Offer) =>
  !hasPlot(st, Offers.pawnSide(o.from, 'land')) && !plotFull(st, o.wants.plot);
// Why the ask was refused, for the log and the asker's record (no memory is booked against the alderman): the rule that stood in the way,
// else the word of the one who said no.
function landNo(st: State, o: Offer, no: Answer) {
  const w = o.wants,
    from = Offers.pawnSide(o.from, 'land'),
    said = `${fullName(st.pawns[no.by])} said no`;
  if (w.farm === undefined)
    return !plotFull(st, w.plot)
      ? said
      : `${st.villages[w.plot].name} clears ${MAX_PLOTS} plots at a time and both are under way`;
  const f = st.farmsteads[w.farm],
    rule = practice(st, f.village).claims,
    wood = newHearthWhy(st, st.villages[f.village]),
    lettor = lettorOf(st, f),
    first = firstWith(st, f, from);
  if (!claimable(st, f)) return `${f.name} cannot be claimed now`;
  if (wood) return wood;
  if (first === from || (lettor && !lets(st, lettor, from))) return said;
  if (first === null) return `the claims custom of ${st.villages[f.village].name} (${rule}) allows it no claim`;
  return `by the claims custom of ${st.villages[f.village].name} (${rule}), ${fullName(st.pawns[first])} stands before ${fullName(st.pawns[from])}`;
}
// A plot asked while another came to the asker (a cleared plot allotted it while the ask was open) lapses: nobody refused it.
function landRefused(st: State, o: Offer, no: Answer) {
  const from = Offers.pawnSide(o.from, 'land'),
    p = st.pawns[from],
    coming = o.wants.farm === undefined && hasPlot(st, from),
    txt = coming
      ? `${fullName(p)}'s ask for ${landWhat(st, o)} lapsed: a plot is coming.`
      : `${fullName(p)} is refused ${landWhat(st, o)}: ${landNo(st, o, no)}.`;
  log(st, txt, { kind: coming ? 'offerLapsed' : 'offerRefused', pawn: from, other: no.by });
}
function settleLand(st: State, o: Offer) {
  const w = o.wants,
    from = Offers.pawnSide(o.from, 'land');
  if (w.farm !== undefined) return issue(st, { actor: from, verb: 'claim', target: w.farm, source: 'round' });
  const site = w.house === undefined ? null : { house: w.house };
  emit(st, 'plotGranted', { village: w.plot, pawn: from, site });
  return hasPlot(st, from) ? true : `no site for a plot is left in ${st.villages[w.plot].name}`;
}
Offers.basis('land', {
  books: 'nothing',
  memory: false,
  wait: () => MARRIAGE.offerDays,
  check: landWhy,
  answers: landAnswers,
  weigh: (st: State, o: Offer, a: Answer) =>
    a.key === 'to' && o.wants.farm === undefined ? landYesPlot(st, o) : landYes(st, o, a),
  refused: landRefused,
  settle: settleLand,
  subject: (st: State, o: Offer) => o.from,
  where: (st: State, o: Offer) => landVillage(st, o.wants),
  what: landWhat,
});
// Pawn id asks for land in village vid (wants: {farm} or {plot, house, field}) at the moving round, due at once (the round's choosers),
// or at `due`, the round's time, from its asking day (sim/asking, VB-823)
function askLand(st: State, id: number, vid: number, wants: Wants, due: number | null = null, round = true) {
  const sp = wants.farm !== undefined ? askedFor(st, wants) : speakerOf(st, vid);
  return issue(st, {
    actor: id,
    verb: 'offer',
    target: sp === null ? id : sp,
    args: { basis: 'land', wants, ...(due !== null ? { due, ...(round ? { round: true } : {}) } : {}) },
    source: due !== null ? 'asking' : 'round',
  });
}
// The farm pawn id may claim now, or null (sim/expansion clears a plot only for those with none).
// Of those it may claim, the one with the most fields, then the best kept, then the lowest id (VB-697).
function claimableFarm(st: State, id: number) {
  let best = null;
  for (const f of st.farmsteads) {
    if (!claimable(st, f) || claimants(st, f, [id]).length === 0) continue;
    if (
      best === null ||
      f.fields.length > best.fields.length ||
      (f.fields.length === best.fields.length && (f.condition ?? 1) > (best.condition ?? 1))
    )
      best = f;
  }
  return best;
}
// ---- the restoration: one job, owned by the claimant's household; progress kept on the claim ----
// A restoration job to post: [key, kind, owner, site, extra].
type RestoreJobRow = [
  string,
  string,
  OwnerRef,
  number,
  { farm: Farmstead; claim: { by: number; since: number }; done: number; hours: number },
];
// The restoration jobs to post: [key, kind, owner, site, extra]. A claim no longer valid ends here. The key names the household, so a
// claimant who moves house goes on with the hours done (kept on the plan's step at each posting).
function claimJobs(st: State) {
  const out: RestoreJobRow[] = [];
  for (const f of st.farmsteads) {
    const c = claimOn(st, f);
    if (!c) continue;
    if (!valid(st, f)) {
      ended(st, f);
      continue;
    }
    const hid = st.pawns[c.by].household,
      key = `restore:f${f.id}.h${hid}`;
    if (hid === null) throw new Error(`claim on farm ${f.id}: its claimant has no household`);
    c.done = c.plan.steps[0].done = keptDone(st, key, c.hours, c.done);
    if (mended(c)) continue; // mended: it waits for its claimant's Decision to move in (sim/moving)
    out.push([
      key,
      'restore',
      HH(hid),
      f.house,
      { farm: f, claim: { by: c.by, since: c.since }, done: c.done, hours: c.hours },
    ]);
  }
  return out;
}
// Role priority (0..10) for a restoration job: the claimant and spouse CLAIMS.claimantPrio, the other grown members of the household
// CLAIMS.helperPrio (Kim, 1 Nov; as for a plot).
function claimPrio(st: State, p: Pawn, j: Job) {
  if (!j.claim) throw new Error(`job ${j.key} is priced as a claim but has none`);
  const by = j.claim.by;
  return p.id === by || p.id === spouseOf(st, by) ? CLAIMS.claimantPrio : p.role === 'child' ? 0 : CLAIMS.helperPrio;
}
// The job is still that claim's (it did not end meanwhile).
const ofClaim = (st: State, j: Job) => {
  const c = claimOn(st, j.farm);
  if (!c) return false;
  if (!j.claim) throw new Error(`restoration job ${j.key} has no claim`);
  return c.by === j.claim.by && c.since === j.claim.since;
};
const workClaim = (st: State, j: Job) => {
  if (ofClaim(st, j) && j.claim) CL.renewClaim(st, j.farm.house, PAWN(j.claim.by));
};
// The house mended, the claimant moves in by the Decision "Move to the farm" (sim/moving; Kim, 8 Dec 2026), not at once.
const restored = (st: State, j: Job) => {
  if (!ofClaim(st, j)) return;
  const c = claimOn(st, j.farm);
  c.plan.steps[0].done = c.hours;
  emit(st, 'farmMended', { farm: j.farm.id });
};
// Whether the claim on farm f still holds; one that no longer does (its claimant died or took land) ends here.
function holds(st: State, f: Farmstead) {
  if (valid(st, f)) return true;
  ended(st, f);
  return false;
}
// Whether claim c's restoration is done: its hours worked.
const mended = (c: { hours: number; done: number }) => c.done >= c.hours - 1e-9;
// Once a day, after sim/claims' lapseClaims: a claim on a farm unworked for CLAIMS.years has lapsed; the farm is claimable again.
function lapsedFarmClaims(st: State, dropped: [number, Claim][]) {
  for (const [tile, c] of dropped) {
    if (c.why !== 'farm') continue;
    const f = st.farmsteads.find((x) => x.house === tile && claimOn(st, x)?.by === c.by.id);
    if (f)
      emit(st, 'rightLost', {
        type: 'pawn',
        id: c.by.id,
        tile,
        text: `The claim on ${f.name} has lapsed: nobody mended it for ${CLAIMS.years} years.`,
        at: { kind: 'claimEnded', ...atFarm(f) },
      }); // its plan is dropped and the lapse told (sim/plans)
  }
}
// ---- moving in (the roof mended): a new household, as a new plot's (Kim, 1 Nov) ----

const rationsOf = (st: State, ids: number[]) => ids.reduce((s, id: number) => s + rationOf(st, st.pawns[id]), 0);
// The claimants' grain: their stakes, made up to seed for the farm's fields and CLAIMS.farmFood days of their food from their old households'
// grain above the seed and food (the holder's buffer) of those who stay, as far as it goes. {n, grain (by crop, VB-347), piles ([household,
// n]: where each part was taken, where it lies for the new household to fetch, VB-675)}.
function provisions(st: State, fields: number, members: number[], dry = false) {
  const grain: Record<string, number> = {},
    piles: [number, number][] = [];
  const need = Math.ceil(CLAIMS.farmFood * rationsOf(st, members)) + fields * CROPS.barley.seed;
  let have = members.reduce((s, id: number) => s + (st.pawns[id].stake || 0), 0);
  for (const h of new Set(members.map((id: number) => st.pawns[id].household))) {
    if (have >= need) break;
    if (h === null) throw new Error('provisions: a member of the household has no household to take grain from');
    const hh = st.households[h],
      stay = hh.members.filter((m) => !members.includes(m));
    const keep = reserved(st, hh, 'grain') + bufferOf(st, hh.holder) * rationsOf(st, stay);
    const give = Math.min(need - have, Math.max(0, Math.floor(Stores.grainOf(hh) - keep)));
    if (give > 0 && dry) have += give;
    else if (give > 0) {
      Stores.take(st, hh, 'grain', give, 'provisions', grain, 'seedFirst');
      piles.push([h, give]);
      have += give;
    }
  }
  if (!dry) for (const id of members) piles.push(...Stores.takeStakes(st, st.pawns[id], grain)); // each part where it lies (VB-1696)
  return { n: have, grain, piles, rations: rationsOf(st, members) };
}
// The claimant, their spouse and their minor children living with either move in: a new household holds the farm, its house, fields and
// meadows, with the grain of `provisions` and the firewood of a founders household; no cooked food is given (VB-1175, from VB-675: it
// came from nothing), so it eats from the grain it brought until its first meal is cooked. The claim on the house and the
// old family's birthright are spent.
function moveIn(st: State, f: Farmstead) {
  if (!valid(st, f)) {
    ended(st, f);
    return;
  }
  const c = claimOn(st, f),
    holder = st.pawns[c.by],
    v = st.villages[f.village];
  const members = goesWith(st, holder.id);
  if (f.emptySince === null || f.emptySince === undefined) throw new Error(`moveIn: ${f.name} has no emptySince`);
  const years = Math.round((st.t - f.emptySince) / YEAR),
    { n, grain, piles } = provisions(st, f.fields.length, members);
  issue(st, {
    actor: holder.id,
    verb: 'foundHousehold',
    target: f.id,
    args: { members, grain, piles },
    source: 'restoration',
  });
  if (f.household === null) throw new Error(`moveIn: ${f.name} has no household after its foundHousehold`);
  const hh = st.households[f.household];
  emit(st, 'stepDone', { type: 'pawn', id: holder.id, plan: c.plan }); // mended: the plan is finished (sim/plans)
  keepHouse(st, f, 1); // mended whole; its structure as it stood
  f.emptySince = null;
  CL.clearClaims(st, f.house);
  st.demand = st.demand.filter((id) => !members.includes(id));
  personEvent(st, holder.id, 'moved', `Moved into ${f.name}, mended after ${years} years empty`, false); // recorded below
  log(
    st,
    `${fullName(holder)} moves into ${f.name} in ${v.name}, empty for ${years} years, with ${Math.round(n)} rations of grain.`,
    {
      kind: 'moved',
      pawn: holder.id,
      ...atHousehold(st, hh),
    },
  );
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    claim: Record<string, any>;
  }
}
// claim(target): the actor claims the empty farm `target` and sets about restoring it. The right is the village's yes to an offer of
// land (the land basis, its check landWhy by the claims custom), which the round settles (settleLand): no pawn claims by its own
// command (VB-681)
register('claim', {
  name: 'Claim a farm',
  does: 'Claim an empty farm and set about restoring it.',
  sources: ['round', 'debug'],
  check: (st: State, c) =>
    living(st, c.actor) ||
    (!st.farmsteads[c.target]
      ? `there is no farm ${c.target}`
      : !claimable(st, st.farmsteads[c.target])
        ? `farm ${c.target} cannot be claimed`
        : null),
  run: (st: State, c) => startClaim(st, st.farmsteads[c.target], c.actor),
});
// Asked once for the island: empty farms being restored, each by its claimant's household while the claim holds (sim/farmclaims).
function claimWork(st: State, holder: unknown, at: number, c: Cal, post: Post) {
  for (const [key, kind, owner, site, extra] of claimJobs(st)) post(key, site, extra, kind, owner);
}
// The job kinds (sim/kinds joins them into KINDS; a kind's fields are described there).
const KINDS = {
  restore: kind({
    words: {
      // an empty farm's house mended by its claimant (sim/farmclaims); its hours by the condition when claimed
      verb: 'Mending an empty farm',
      go: 'Going to mend an empty farm',
      name: 'Mend an empty farm',
      label: 'Mending a farm',
    },
    where: {
      at: ['farm'],
      needs: [],
      gives: ['house'],
      anim: 'mallet',
    },
    work: {
      hours: 20,
      hands: Infinity,
      type: 'wood',
      project: true,
    },
    find: {
      available: claimWork,
    },
    ends: {
      worked: workClaim,
      done: restored,
    },
  }),
};
jobs('sim/farmclaims', KINDS, { restore: 140 });
sharedRule('sim/farmclaims', 'island', 20, claimWork);
export {
  claimOn,
  birthright,
  birthrightOn,
  restoreHours,
  claimable,
  lettorOf,
  lets,
  startClaim,
  claimOf,
  claimants,
  claimFarms,
  claimableFarm,
  claimPrio,
  restored,
  mended,
  provisions,
  holds,
  lapsedFarmClaims,
  askLand,
  moveIn,
  barred,
};
