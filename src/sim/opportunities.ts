// @sys sim/opportunities [derived]: what a pawn may do here, for whom and on what basis, computed when asked and never stored; the actor view (VB-209);
import type { State, Household, Job, Pawn, OwnerRef, Farmstead, Offer } from '../types.ts';
import type { Cal } from './rules.ts';
import * as Customs from './customs.ts';
import { inForceAt } from './customs.ts';
import { cal, DAY, YEAR, GATHERING, ALE_EVENING, RITE } from './rules.ts';
import { MATCH } from './roles.ts';
import { VERBS } from './commands.ts';
import { walkable } from './walking.ts';
import { villageOf, settlementIdOf, practice, fullName, childrenOf, holdingOf, spokesmanOf } from './records.ts';
import { freeToWed } from './unwed.ts';
import { hoursBetween } from './villagehours.ts';
import { SOCIAL } from './ties.ts';
import { wishesOf } from './wishes.ts';
import { onFarm } from './projects.ts';
import { relationsOf, opinionWord } from './relations.ts';
import * as M_sim_stories from './stories.ts';
import { advice, warning, what as offerText } from './offers.ts';
import { claimable, barred as claimBar } from './farmclaims.ts';
import { ASK, dutyTypes } from './kinds.ts';
import { eligible } from './eligibility.ts';
import * as M_sim_pastimes from './pastimes.ts';
import { goOnAs } from './player.ts';
import * as M_sim_occasions from './occasions.ts';
import * as M_sim_gathering from './gathering.ts';
import { likely as leaveLikely, dutyLikely } from './voice.ts';
import { appraise, workCommand, jobsFor, standOf } from './fit.ts';
import { heirRanking, successorOf } from './heirranking.ts';
import { staysWhy } from './heirs.ts';
import { matchBar, matchRules, kinOk } from './matching.ts';
import { visitChoices, visitWhy, sendWhy } from './visits.ts';
import { serviceShut } from './service.ts';
import { ofAge, atLeast } from './ages.ts';
// whom the player may go on as after its pawn's death (VB-213)

const HELP_KINDS = MATCH.help.kinds;

// What pawn `id` may read of the state. It filters nothing for now: every pawn knows everything (design.md, What a pawn knows). It is
// the seam: forPawn reads the world only through its view, so what a pawn has not heard can later be left out here.
const actorView = (st: State, id?: number): View => st;
type View = State;
// An opportunity is a command the pawn could be given, with who it would be for and why it may not be taken now:
//   {verb, target, args, holder ({type: 'household' | 'village', id}, or null for its own acts), basis ('member', 'servant', 'volunteer',
//   'helper' or 'self'), fit (the planner's noise-free bid for work, else null), why (null when the command would be accepted now), kind (a job's
//   kind, for work), site (the tile its work is done on, for work, else absent), when ('now', or 'round': an act the moving round carries
//   out, by its rules, for a pawn that wishes it; 'spare': a visit, planned now and set out on a morning with time to spare)}.
type Opportunity = {
  verb: string;
  target: number | string | null;
  args: Record<string, unknown> | null;
  holder: OwnerRef | null;
  basis: string;
  fit: number | null;
  why: string | null;
  kind: string | null;
  when: string;
  site?: number;
  own?: string | null;
  partner?: { name: string; age: number };
  // what the page shows of the act, each its own (see where it is made)
  [detail: string]: unknown;
};
const item = (
  verb: string,
  target: number | string | null,
  args: Record<string, unknown> | null,
  why: string | null,
  more: Partial<Opportunity> = {},
): Opportunity => ({
  verb,
  target,
  args,
  holder: null,
  basis: 'self',
  fit: null,
  why,
  kind: null,
  when: 'now',
  ...more,
});
// What the verb's own check says of the command, for pawn id.
const check = (
  view: View,
  id: number,
  verb: string,
  target: number | string | null,
  args: Record<string, unknown> | null,
) => VERBS[verb].check(view, { actor: id, verb, target, args, source: 'player' });

// ---- work: where each kind is available for its household and its village, matched to the posted job, with the planner's fit ----
const UNPOSTED = 'not given out yet: work is given out in working hours';
// `stand`: the roles a lone holder stands in for, as its household's day weighs them
function work(view: View, p: Pawn, hh: Household, c: Cal, out: Opportunity[], stand: number) {
  const f = view.farmsteads[hh.farmstead],
    vid = villageOf(view, p),
    a = view.agents[p.id];
  const owners: OwnerRef[] = [
      { type: 'household', id: hh.id },
      { type: 'village', id: vid },
    ],
    seen = new Set<string>(),
    list: Opportunity[] = [];
  const add = (key: string, kind: string | null, owner: OwnerRef, j: Job | null, site: number) => {
    const basis = seen.has(key) ? null : eligible(view, j || { owner }, p);
    if (!basis) return;
    seen.add(key);
    // a posted job as the matcher weighs it (sim/fit appraise), then the verb's own check of the command it would be given; one not
    // yet posted is shown, with why it cannot be taken
    const r = j ? appraise(view, a, j, c, undefined, undefined, stand) : UNPOSTED,
      cmd = workCommand(p.id, key, 'player');
    const why =
      j && a.job === j ? 'doing it now' : typeof r === 'string' ? r : VERBS.work.check(view, { ...cmd, args: null });
    list.push(
      item(cmd.verb, cmd.target, null, why || null, {
        holder: owner,
        basis,
        fit: typeof r === 'number' ? r : null,
        kind,
        site: j ? j.site : site,
      }),
    );
  };
  // as refreshJobs asks the kinds (sim/jobs), for this farm and this village only; `put` posts nothing
  let kind: string | null = null,
    own = owners[0];
  const put = (key: string, site: number, extra?: unknown, k = kind, owner = own) =>
    add(key, k, owner, view.jobs.get(key) || null, site);
  const ask = (rules: typeof ASK.farm, holder: unknown, at: unknown, farm?: Farmstead) => {
    for (let i = 0; i < rules.length; i++) {
      kind = rules[i][0];
      rules[i][1](view, holder, at, c, put, farm);
    }
  };
  for (const fd of f.fields) {
    const rules = ASK.fieldAt[fd.stage];
    if (rules) ask(rules, hh, fd, f);
  }
  ask(ASK.farm, hh, f, f);
  ask(ASK.farmAfterPlans, hh, f, f);
  own = owners[1];
  ask(ASK.village, view.villages[vid], view.villages[vid]);
  // and the posted jobs of the two that are asked island-wide (a plot's steps, a claimed farm's restoration) or are still being worked
  for (const j of jobsFor(view, p)) add(j.key, j.kind, j.owner, j, j.site);
  // and what the other households of its village offer helpers (VB-106; the planner's helpRound takes it): the jobs of the kinds help takes
  for (const fid of view.villages[vid].farmsteads) {
    const hid = view.farmsteads[fid].household,
      js = hid === null || hid === hh.id ? null : view.jobsBy.get(`household:${hid}`);
    if (js) for (const j of js) if (HELP_KINDS.includes(j.kind)) add(j.key, j.kind, j.owner, j, j.site);
  }
  // those it may take first, best fit first; then the rest, in the order asked
  list.sort(
    (x, y) => (x.why === null ? 0 : 1) - (y.why === null ? 0 : 1) || (y.fit ?? -Infinity) - (x.fit ?? -Infinity),
  );
  for (const o of list) out.push(o);
}

// ---- its own acts: go home, idle, and walk to the tile asked about, if the walking rule opens it ----
function own(view: View, p: Pawn, near: number | null | undefined, out: Opportunity[]) {
  out.push(
    item('goHome', null, null, view.agents[p.id].inside ? 'at home already' : check(view, p.id, 'goHome', null, null)),
  );
  const until = view.t + 1;
  out.push(item('idle', null, { until }, check(view, p.id, 'idle', null, { until })));
  // a drink at the nearest source it may draw at (VB-1601): the verb's own reason where it is refused
  out.push(item('drink', null, null, check(view, p.id, 'drink', null, null)));
  // its own time (VB-1552): the pastimes open to it, each an item {verb: 'pastime', target: the kind, args, pastime: {name, note}}
  for (const o of M_sim_pastimes.options(view, p.id))
    out.push(item('pastime', o.kind, o.args, o.why, { pastime: { name: o.name, note: o.note } }));
  // leave asked of its head (VB-1555): the rest of the working day free, with the head's likely answer as its pawn sees it
  const hh = p.household === null ? null : view.households[p.household];
  if (hh && !hh.dissolved && hh.holder !== null && hh.holder !== p.id) {
    const args = { basis: 'leave', wants: { from: view.t, with: null } };
    out.push(
      item('ask', hh.holder, args, check(view, p.id, 'ask', hh.holder, args), {
        holder: { type: 'household', id: hh.id },
        leave: { head: fullName(view.pawns[hh.holder]), likely: leaveLikely(view, p.id) },
      }),
    );
  }
  // a duty asked of its head (VB-1556): each type of recurring work, with the head's likely answer as its pawn sees it
  if (hh && !hh.dissolved && hh.holder !== null && hh.holder !== p.id)
    for (const type of dutyTypes().keys()) {
      const args = { basis: 'duty', wants: { duty: type } };
      out.push(
        item('ask', hh.holder, args, check(view, p.id, 'ask', hh.holder, args), {
          holder: { type: 'household', id: hh.id },
          duty: { head: fullName(view.pawns[hh.holder]), type, likely: dutyLikely(view, p.id, type) },
        }),
      );
    }
  slander(view, p, out);
  occasions(view, p, out);
  if (near === null || near === undefined) return;
  const open = Number.isInteger(near) && near >= 0 && near < view.w.N && walkable(view.w)(near);
  out.push(item('walkTo', near, null, open ? check(view, p.id, 'walkTo', near, null) : 'no one can walk there'));
}

// ---- Speak ill of (VB-554): a tale made up about someone it knows, by the verb slander: an item {verb: 'slander', target: null, why,
// slander: {parties: [{id, name}] (the grown it knows best, by tie, at most SLANDER_PARTIES), kinds: [{kind, words}] (Stories' TALES)}};
// the party and the kind are the form's, each checked by the verb when queued ----
const SLANDER_PARTIES = 12;
function slander(view: View, p: Pawn, out: Opportunity[]) {
  if (!atLeast(view, p, 'youth')) return;
  const { STORY, TALES } = M_sim_stories,
    parties: { id: number; name: string }[] = [];
  for (const r of relationsOf(view, p.id)) {
    if (parties.length >= SLANDER_PARTIES) break;
    if (ofAge(view, view.pawns[r.id])) parties.push({ id: r.id, name: fullName(view.pawns[r.id]) });
  }
  const said: Record<string, { words: string }> = STORY.kinds, // the tales' words, by kind
    kinds = TALES.map((k) => ({ kind: k, words: said[k].words.replace('%', 'someone') }));
  out.push(
    item('slander', null, null, parties.length ? null : 'you know nobody to speak ill of', {
      slander: { parties, kinds },
    }),
  );
}

// ---- handing the farm on (VB-1140): a holder's offer of its holding to the first in its line, for its retirement (the basis `handover`).
// An item {verb: 'offer', target: the first in line (null if none), args, why (the verb's check, or why not), handover: {first, next}}, each
// of first and next {id, name, no}: the grown in the line asked, `no` why that pawn would not take it (its own estimate, principle "The future is
// someone's estimate"). ----
function handOn(view: View, p: Pawn, hh: Household, out: Opportunity[]) {
  const asked: { id: number; no: string | null }[] = [];
  heirRanking(view, hh, null, false, null, null, asked);
  const line = asked
      .filter((e) => ofAge(view, view.pawns[e.id]))
      .map((e) => ({ id: e.id, name: fullName(view.pawns[e.id]), no: e.no })),
    first = line[0] || null,
    next = first && first.no ? line.find((e) => !e.no) || null : null,
    args = { basis: 'handover', gives: { household: hh.id, reason: 'retirement' } };
  out.push(
    item(
      'offer',
      first ? first.id : null,
      args,
      first ? check(view, p.id, 'offer', first.id, args) : 'no heir of age',
      {
        holder: { type: 'household', id: hh.id },
        basis: 'member',
        handover: { first, next },
      },
    ),
  );
}

// ---- an ale evening (VB-522): a holder may open its house, for its household; and the ale evenings and rites called within their reach
// of its village, each an item {verb: 'attend', target: the occasion's id, occasion: {kind, place (the farm's or the village's name)}} ----
function occasions(view: View, p: Pawn, out: Opportunity[]) {
  if (p.household === null) return;
  const hh = view.households[p.household],
    v = villageOf(view, p);
  if (hh.holder === p.id)
    out.push(
      item('callAle', null, null, check(view, p.id, 'callAle', null, null), {
        holder: { type: 'household', id: hh.id },
        basis: 'member',
      }),
    );
  if (hh.holder === p.id) handOn(view, p, hh, out);
  for (const o of view.occasions) {
    if (o.kind !== 'ale' && o.kind !== 'rite') continue;
    const reach = o.kind === 'ale' ? ALE_EVENING.reach : RITE.reach;
    if (o.village !== v && !(view.villageHours && hoursBetween(view, v, o.village) <= reach)) continue;
    const place = o.farm === null ? view.villages[o.village].name : view.farmsteads[o.farm].name;
    out.push(
      item('attend', o.id, null, check(view, p.id, 'attend', o.id, null), { occasion: { kind: o.kind, place } }),
    );
  }
  gathering(view, p, hh, out);
}
// The gathering its village goes to this winter (VB-295), until its household has packed: an item {verb: 'goGathering' or 'stayHome' (as
// it goes or not), gathering: {place (the host's name), home (it sleeps at home: its village within GATHERING.homeHours, or the host)}}.
function gathering(view: View, p: Pawn, hh: Household, out: Opportunity[]) {
  const Gt = M_sim_gathering,
    v = villageOf(view, p),
    at = hh.farmstead === null ? null : Gt.ahead(view, v);
  if (!at || view.t >= at.start) return;
  const plan = hh.gathering && hh.gathering.year === at.year ? hh.gathering : null;
  if (plan && plan.packed) return;
  const verb = plan && plan.go.includes(p.id) ? 'stayHome' : 'goGathering',
    home = v === at.host || (!!view.villageHours && hoursBetween(view, v, at.host) <= GATHERING.homeHours);
  out.push(
    item(verb, null, null, check(view, p.id, verb, null, null), {
      gathering: { place: view.villages[at.host].name, home },
    }),
  );
}

// ---- a cause: each custom's options other than its village's practice, and dropping the cause it has ----
function causes(view: View, p: Pawn, out: Opportunity[]) {
  if (!view.cenv) return;
  const at = settlementIdOf(view, p),
    adv = p.advocate || null;
  if (at === null || !view.cenv.settlements[at]) return;
  for (let dim = 0; dim < Customs.DIMS.length; dim++)
    for (let option = 0; option < Customs.NOPT[dim]; option++) {
      if (inForceAt(view, dim, at) === option) continue;
      const args = { dim, option },
        mine = adv && adv.dim === dim && adv.opt === option;
      out.push(item('argue', null, args, mine ? 'argues for it already' : check(view, p.id, 'argue', null, args)));
    }
  if (adv) out.push(item('dropCause', null, { dim: adv.dim }, null));
}

// ---- the moving round's acts: the pawn's wish stands in at the round, which decides by its rules (VB-212) ----
function round(view: View, p: Pawn, out: Opportunity[]) {
  const vid = villageOf(view, p),
    v = view.villages[vid],
    atRound = { when: 'round' };
  // Heir to a farm? One the round last counted as wanting out (st.demand) was not, and is not asked again: ranking a village's heirs is
  // the costly part (0.6 ms at small-y40). Else the first heirs of its own village's farms are ranked, once, and only if the cheaper
  // bars all pass; an heir to a farm elsewhere is found at the round, which ranks every household.
  let ranked: Set<number> | null = null;
  const firsts = () => {
    ranked = new Set<number>();
    for (const k of v.farmsteads) {
      const f = view.farmsteads[k],
        hh = f.household === null ? null : view.households[f.household];
      if (hh && !hh.dissolved) {
        const first = heirRanking(view, hh)[0];
        if (first !== undefined) ranked.add(first);
      }
    }
    return ranked;
  };
  const heirs = { has: (id: number) => !view.demand.includes(id) && (ranked || firsts()).has(id) };
  // The pawn's wish (pawn.wish, sim/wishes; the player's for the played pawn, VB-680): each act's `why` is as the round would decide with
  // it, and for the played pawn `own` says what the pawn would do about moving out with no wish about it.
  const pl = view.player,
    played = !!pl && pl.pawn === p.id,
    wishes = wishesOf(view, p.id);
  const stays = staysWhy(view, p, heirs);
  out.push(
    item('leave', null, null, stays, played ? { ...atRound, own: staysWhy(view, p, heirs, null, null) } : atRound),
  );
  // an empty farm of its village: the round gives it to the first claimant among those who want out
  const bar = stays || claimBar(view, p.id) || (wishes.claim === false ? 'it wishes to claim no farm' : null);
  for (const k of v.farmsteads) {
    const f = view.farmsteads[k];
    if (f.household !== null) continue;
    const pj = onFarm(view, f.id),
      why = pj
        ? `${fullName(view.pawns[pj.holder.id])} is restoring it`
        : !claimable(view, f)
          ? 'a ruin, past mending'
          : bar || (wishes.claim !== null && wishes.claim !== f.id ? 'it wishes for another farm' : null);
    out.push(item('claim', f.id, null, why || check(view, p.id, 'claim', f.id, null), atRound));
  }
  // service with a holder of its village who lives alone
  const spare = stays || serviceShut(view, p); // Service open (sim/service, VB-694)
  let lone = 0;
  for (const k of v.farmsteads) {
    const f = view.farmsteads[k],
      hh = f.household === null ? null : view.households[f.household];
    if (!hh || hh.dissolved || hh.members.length !== 1 || hh.id === p.household || !ofAge(view, view.pawns[hh.holder]))
      continue;
    lone++;
    out.push(
      item('serve', hh.id, null, spare || check(view, p.id, 'move', hh.id, { reason: 'service' }), {
        ...atRound,
        holder: { type: 'household', id: hh.id },
      }),
    );
  }
  match(view, p, played ? wishes : null, out);
  if (!lone) out.push(item('serve', null, null, spare || 'no holder of the village lives alone', atRound));
}

// The wish for a match (VB-274), for the played pawn only, one single enough to marry: an item for each partner it might wish for, {verb:
// 'match', target: the partner's id (null for the first item, which says the pawn may wish), when: 'round', why: the round's rule that
// bars the match now or null, partner: {name, age}}: the unmarried of
// the other sex, of age, whom it knows best by tie, at most MATCH_PARTNERS, and the wished partner whoever it is.
const MATCH_PARTNERS = 8,
  yearsOld = (view: View, q: Pawn) => Math.floor((view.t - q.born) / YEAR);
function match(view: View, p: Pawn, wishes: ReturnType<typeof wishesOf> | null, out: Opportunity[]) {
  if (!wishes || !freeToWed(view, p)) return;
  // Those barred for good by who they are (the retired, kin within the custom's limit) are left out before the best are taken, so the
  // list fills to MATCH_PARTNERS from the next by tie (VB-1110); the custom is the man's village's, as in matchBar.
  const ids = [];
  for (const r of relationsOf(view, p.id)) {
    if (ids.length >= MATCH_PARTNERS) break;
    const q = view.pawns[r.id];
    if (q.sex === p.sex || !freeToWed(view, q)) continue;
    const m = p.sex === 'm' ? p : q;
    if (!kinOk(view, p.id, q.id, practice(view, settlementIdOf(view, m)))) continue;
    ids.push(q.id);
  }
  if (typeof wishes.match === 'number' && !ids.includes(wishes.match)) ids.unshift(wishes.match);
  let rules = null;
  out.push(item('match', null, null, null, { when: 'round' })); // the pawn may wish for a match at all: "not this year", "as it would"
  for (const q of ids) {
    const bar = matchBar(view, p.id, q, rules || (rules = matchRules(view)));
    out.push(
      item('match', q, null, bar.why || null, {
        when: 'round',
        partner: { name: fullName(view.pawns[q]), age: yearsOld(view, view.pawns[q]) },
      }),
    );
  }
}

// ---- a visit (VB-292; design.md, Between villages: The player's journey): for the pawn and for each unmarried son or daughter
// of the house it speaks for, the villages that one might visit (sim/visits visitChoices), nearest first, each an item {verb: 'visit',
// target: the village, when: 'spare', why: the verb's own check, visit: {who (the pawn who would go), name (null for the pawn itself),
// place (the village's name), days, rations}}: the days and the pack are the visitor's reckoning (principle "The future is someone's estimate") ----
function visits(view: View, p: Pawn, out: Opportunity[]) {
  if (p.household === null) return; // its caller asks for a housed pawn
  const hh = view.households[p.household],
    who = [p.id];
  if (hh.holder === p.id) for (const m of hh.members) if (m !== p.id && spokesmanOf(view, m) === p.id) who.push(m);
  for (const id of who)
    for (const c of visitChoices(view, id))
      out.push(
        item(
          'visit',
          c.village,
          null,
          id === p.id ? visitWhy(view, id, c.village) : sendWhy(view, p.id, id, c.village),
          {
            when: 'spare',
            visit: {
              who: id,
              name: id === p.id ? null : fullName(view.pawns[id]),
              place: view.villages[c.village].name,
              days: c.days,
              rations: c.rations,
            },
          },
        ),
      );
}

// ---- a call at a farm (VB-1271; the verb `call`, sim/occasions): for an unmarried pawn of age, the farms of other households in the
// villages within a day's walk, nearest village first, at most CALL_FARMS, each an item {verb: 'callAt', target: the farm, call: {place
// (the farm's name), village}}, why the verb's own check ----
const CALL_FARMS = 8;
function calls(view: View, p: Pawn, out: Opportunity[]) {
  if (!freeToWed(view, p) || p.servant || !view.villageHours) return;
  const { REACH } = M_sim_occasions,
    v = villageOf(view, p),
    near = view.villages
      .map((u) => [u.id, u.id === v ? 0 : hoursBetween(view, v, u.id)])
      .filter((x: number[]) => x[1] <= REACH)
      .sort((a: number[], b: number[]) => a[1] - b[1] || a[0] - b[0]);
  let n = 0;
  for (const [u] of near)
    for (const k of view.liveHouseholds || []) {
      const hh = view.households[k];
      if (n >= CALL_FARMS) return;
      if (hh.id === p.household || hh.farmstead === null || view.farmsteads[hh.farmstead].village !== u) continue;
      const why = check(view, p.id, 'callAt', hh.farmstead, null);
      n++;
      out.push(
        item('callAt', hh.farmstead, null, why, {
          call: { place: view.farmsteads[hh.farmstead].name, village: view.villages[u].name },
        }),
      );
    }
}

// ---- offers that wait for pawn id (VB-273, VB-690): one item for each, {verb: 'answer', target: the offer's id, when: 'offer', offer} ----
// offer: {id, basis, from, gives, wants, made and due (game hours) as sim/offers keeps them, text (what is offered, a sentence's
// object), part ('the one to marry', 'head of the household' for `for`, the pawn it speaks for, or 'the one asked'),
// answers (who has said what so far: [{name, key, yes}]), daysLeft, advice (what the pawn would answer
// by its own judgement: true, false; principle "The future is someone's estimate", that pawn's estimate)}, and for a match man, woman ({id, name, age,
// farm}), home (a
// household id), farm (its farm's name), terms ({dowry, gift} in rations of customary worth, or null). The player answers with Sim.answer.
// The pawn who gives the answer `key` of offer o (one the offer must hold).
function answerBy(o: Offer, key: string) {
  const a = o.answers.find((x) => x.key === key);
  if (!a) throw new Error(`sim/opportunities: offer ${o.id} has no answer ${key}`);
  return a.by;
}
function offers(st: State, view: View, id: number, out: Opportunity[]) {
  const who = (i: number) => ({
    id: i,
    name: fullName(view.pawns[i]),
    age: Math.floor((view.t - view.pawns[i].born) / YEAR),
    farm:
      view.pawns[i].household !== null
        ? view.farmsteads[view.households[view.pawns[i].household].farmstead].name
        : null,
  });
  for (const o of view.offers) {
    const mine = o.answers.find((a) => a.by === id && a.yes === null);
    if (!mine) continue;
    // a spokesman answers for the one its key names; the head of the home a match moves one into (VB-692) is asked, as for any basis
    const match = o.basis === 'match',
      side = match && mine.key.endsWith('Side') ? answerBy(o, mine.key.slice(0, -4)) : null,
      offer = {
        id: o.id,
        basis: o.basis,
        from: o.from,
        gives: o.gives,
        wants: o.wants,
        made: o.made,
        due: o.due,
        text: offerText(st, o),
        part:
          !match || mine.key === 'head'
            ? 'the one asked'
            : side === null
              ? 'the one to marry'
              : 'head of the household',
        for: side,
        answers: o.answers
          .filter((a) => a.yes !== null)
          .map((a) => ({ name: fullName(view.pawns[a.by]), key: a.key, yes: a.yes })),
        daysLeft: Math.max(0, Math.ceil((o.due - view.t) / DAY)),
        advice: advice(st, o, id),
        warning: warning(st, o, id),
      };
    if (match)
      Object.assign(offer, {
        man: who(o.gives.man),
        woman: who(o.wants.woman),
        home: o.gives.home,
        farm: view.farmsteads[view.households[o.gives.home].farmstead].name,
        terms: o.terms ? { ...o.terms } : null, // the dowry and the morning gift, in customary worth (VB-276)
      });
    out.push(item('answer', o.id, null, null, { when: 'offer', offer }));
  }
}

// The offers that wait for pawn id's answer, each as forPawn describes it; [] for none. Reads only.
function offersTo(st: State, id: number) {
  const out: Opportunity[] = [];
  if (st.offers.length) offers(st, actorView(st, id), id, out);
  return out.map((x) => x.offer);
}
// What pawn `id` may do here (and at tile `near`, if given): its work, its own acts, a cause, and the round's acts; nothing for marriage
// (Decided, 8 Nov). Read-only: it writes nothing and draws no random number. `view` is actorView's; every read of the world goes through it.
function forPawn(st: State, view: View, id: number, near: number | null = null) {
  const p = view.pawns[id],
    out: Opportunity[] = [];
  if (!p || p.died !== null || !view.agents[id]) return out;
  const hh = p.household === null ? null : view.households[p.household],
    housed = !!hh && !hh.dissolved;
  if (housed) work(view, p, hh, cal(view.t), out, standOf(view, p));
  own(view, p, near, out);
  causes(view, p, out);
  offers(st, view, id, out);
  if (housed) round(view, p, out);
  if (housed) visits(view, p, out);
  if (housed) calls(view, p, out);
  return out;
}

// Only the work pawn id may take, as forPawn lists it (VB-1644: the agenda's open work, over its household's and village's jobs); [] for
// a pawn with no household. Read-only, as forPawn.
function workFor(st: State, id: number) {
  const view = actorView(st, id),
    p = view.pawns[id],
    out: Opportunity[] = [];
  if (!p || p.died !== null || !view.agents[id] || p.household === null) return out;
  const hh = view.households[p.household];
  if (hh && !hh.dissolved) work(view, p, hh, cal(view.t), out, standOf(view, p));
  return out;
}

// ---- a choice the moving round will read (VB-1101), for the skip's stop at the round's eve ----
// What the played pawn, or a member of its household it answers for as head, may do at the round with its wish or custom letting it:
// {text, spot (a farm's house tile)} or null. The first of CHOICES open to any of them: whoever may claim or serve may also move out,
// so moving out is named only when nothing nearer is open. Offers it holds are the skip's own stop. Reads only; writes nothing.
const CHOICES = ['claim', 'serve', 'match', 'leave'];
function roundChoice(st: State, id: number) {
  const view = actorView(st),
    p = view.pawns[id],
    hh = p && p.household !== null ? view.households[p.household] : null;
  if (!hh || hh.dissolved) return null;
  const who = hh.holder === id ? hh.members.filter((m) => view.pawns[m].died === null) : [id];
  const open = who.slice(0, 8).map((m) => {
    const out: Opportunity[] = [];
    round(view, view.pawns[m], out);
    return { mine: m === id ? 'you' : fullName(view.pawns[m]), acts: out.filter((o) => o.when === 'round' && !o.why) };
  });
  for (const verb of CHOICES)
    for (const { mine, acts } of open)
      for (const o of acts) {
        if (o.verb !== verb) continue;
        const f = o.verb === 'claim' && typeof o.target === 'number' ? view.farmsteads[o.target] : null;
        if (f) return { text: `${f.name} stands empty: ${mine} may claim it`, spot: null, farm: f.id };
        if (o.verb === 'serve' && o.target !== null)
          return { text: `${mine} may take service in a lone holder's house`, spot: null };
        if (o.verb === 'match' && o.target !== null && o.partner)
          return { text: `${mine} may wish for a match with ${o.partner.name}`, spot: null };
        if (o.verb === 'leave') return { text: `${mine} may move out, as the custom allows`, spot: null };
      }
  return null;
}

// ---- the player's succession (VB-213, VB-1121): whom it goes on as after its pawn's death ----
const KIN = { reach: 6 };
const KIN_WORDS: Record<string, [string, string]> = {
  '0:1': ['son', 'daughter'],
  '0:2': ['grandson', 'granddaughter'],
  '0:3': ['great-grandson', 'great-granddaughter'],
  '1:0': ['father', 'mother'],
  '2:0': ['grandfather', 'grandmother'],
  '1:1': ['brother', 'sister'],
  '1:2': ['nephew', 'niece'],
  '2:1': ['uncle', 'aunt'],
  '2:2': ['cousin', 'cousin'],
};
const sexed = (st: State, id: number, pair: [string, string]) => pair[st.pawns[id].sex === 'f' ? 1 : 0];
// The blood kin of pawn id within civil degree `reach`, living or dead: Map of pawn id -> {deg, word}. Up to its ancestors and down from
// each of them, so the walk is bounded by the family, not by the island.
function bloodKin(st: State, id: number, reach: number) {
  const out = new Map<number, { deg: number; word: string }>(),
    ups = new Map([[id, 0]]);
  for (let g = 1, gen = [id]; g <= reach && gen.length; g++) {
    const next: number[] = [];
    for (const x of gen)
      for (const q of [st.pawns[x].father, st.pawns[x].mother])
        if (q !== null && !ups.has(q)) {
          ups.set(q, g);
          next.push(q);
        }
    gen = next;
  }
  const note = (q: number, up: number, down: number) => {
    if (q === id) return false;
    const was = out.get(q);
    if (was && was.deg <= up + down) return false;
    out.set(q, { deg: up + down, word: sexed(st, q, KIN_WORDS[`${up}:${down}`] || ['kin', 'kin']) });
    return true;
  };
  for (const [a, up] of ups) {
    if (up) note(a, up, 0);
    for (let down = 1, gen = [a]; up + down <= reach && gen.length; down++) {
      const next: number[] = [];
      for (const x of gen) for (const c of childrenOf(st, x)) if (!ups.has(c) && note(c, up, down)) next.push(c);
      gen = next;
    }
  }
  return out;
}
// The successor of pawn id (VB-1121), {id, why: its link to the pawn ('son', 'niece', ...)}, or null: the first of its line by its
// village's inheritance customs (successorOf, sim/heirranking), read for the played pawn after its death by the customs it died under.
function successor(st: State, id: number) {
  const left = st.player && st.player.pawn === id ? st.player.left : null,
    q = successorOf(st, id, left ? left.village : null);
  if (q === null) return null;
  const k = bloodKin(st, id, KIN.reach).get(q);
  return { id: q, why: k ? k.word : 'kin' };
}
// The player goes on as its successor, after its pawn's death: id must be the one successor names; with none alive the line has ended
// (goOnAs, sim/player). Written to the dead pawn's events. True, or why not.
function succeed(st: State, id: number) {
  const pl = st.player;
  if (!pl || !pl.left) return 'the played pawn has not died';
  const s = successor(st, pl.pawn);
  if (!s) return goOnAs(st, null, `The line ended with ${fullName(st.pawns[pl.pawn])}: no one of it was left`);
  if (s.id !== id) return `${fullName(st.pawns[pl.pawn])}'s successor is ${fullName(st.pawns[s.id])}`;
  return goOnAs(st, id, `The player went on as its ${s.why}, ${fullName(st.pawns[id])}`);
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['successor', 'succeed', 'offersTo'] as const;
export { actorView, forPawn, workFor, offersTo, successor, succeed, roundChoice, X_PAGE as PAGE };
