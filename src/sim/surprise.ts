// @sys sim/surprise [agency]: when a head thinks its household's year over again, and when it holds the plan it has
// A long-term plan updated step by step, which a poor head plans worse by itself (Kim's question, 25 Dec 2026; design.md section 7,
// Planning days). The head holds the year's balance it last reckoned: of each supply, what is held and what is to come, less what will
// be needed. Work done as planned leaves the balance as it was; only what the head did not expect moves it. Its targets are set again when
// it moved further than the head lets pass, and at the few times named in atOnce. Beside it, the rarer looks (Kim, 26 Dec 2026): dealings
// with neighbours once a game week, a workshop once a season (looks); all else runs at every review as before.
import type { Household, HouseholdPlan, Outlook, State, Supply, VillagePlan } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { FOODS } from './goods.ts';
import { burnBySeason } from './house.ts';
import { dailyNeed } from './hunger.ts';
import { outlookNow } from './outlook.ts';
import { PEAT, SEASON_DAYS, WEEK_DAYS } from './rules.ts';
import { headSkill } from './seasonal.ts';
import { movedSince, type Kept } from './stores.ts';
import { byHand } from './steps.ts';

// @tunable SURPRISE (Proposed, 25 Dec 2026): how far the year's balance of a supply moves, in days of its need, before the head notices:
// `least` for a head of full skill, `most` for one of none, by the square of what it lacks (about 7 days at the middle skill, 12 at 0.33,
// where a head only reacts); `window`, the days after its last thought at which a window closing on the household has it think again.
const SURPRISE = Object.freeze({ least: 1, most: 25, window: 4 });
VB.counter(
  'planRethink',
  "Reviews at which a household's head thought its year over again (sim/surprise), of those counted by planReview",
);
// @state plan.thought (a household's): null, or its head's last thought of the year: {at (the season it was made in, cal's year × 4 +
//   season), day, t (the hour), head (the holder's id), balance: [food, fuel] (days of need left at the frame's end, below 0 short of
//   it), promised: [food, fuel] (what was agreed and not yet home, in rations and loads)}.
// ---- what the head knows moved the balance, as it agreed to it (Kim, 26 Dec 2026: what it has agreed counts as promised) ----
// The reasons of the household's ledger (sim/stores KINDS) that are its head's own dealings: grain and wood lent, given, sold, dealt at a
// fair or by a party, paid as a wage or rent; and the timber of its own felling and building brought home ('timber', 'moving').
const DEALT = new Set<Kept>(['loan', 'gift', 'sale', 'fair', 'party', 'wage', 'rent', 'timber', 'moving']);
// What the outlook counts of supply s as promised: agreed, or lying where the household left it, and not yet home.
const promisedOf = (s: Supply) => s.parts.intakes.reduce((n, x) => (x.what === 'promised' ? n + x.n : n), 0);
// How far the head's own dealings since hour `t` moved its food and fuel, in rations and loads.
function dealt(hh: Household, t: number) {
  const own = [0, 0];
  movedSince(hh, t, DEALT, (good, n) => {
    if (good === 'wood' || good === 'timber') own[1] += n;
    else if (good === 'peat') own[1] += n * PEAT.worth;
    else if (good === 'grain' || good === 'flour' || FOODS[good]) own[0] += n;
  });
  return own;
}
const seasonOf = (c: Cal) => c.year * 4 + c.season;
const tolerance = (skill: number) => SURPRISE.least + (SURPRISE.most - SURPRISE.least) * (1 - skill) ** 2;
// The balance of the outlook's food and fuel, each in days of its need (0 where nothing needs it). Hay moves none of the year decisions.
function balanceOf(st: State, hh: Household, O: Outlook) {
  const need = needOf(st, hh),
    days = (s: Supply, n: number) => (n > 0 ? s.parts.ends!.with / n : 0);
  return [days(O.food, need[0]), days(O.fuel, need[1])];
}
// A day's need of food and of fuel, the year's mean.
function needOf(st: State, hh: Household) {
  const burn = burnBySeason(st, hh);
  return [dailyNeed(st, hh), (burn[0] + burn[1] + burn[2] + burn[3]) / 4];
}
// The balance the head expects now: that of its last thought, moved by what it has agreed to or been paid since (dealt, promisedOf).
function expected(st: State, hh: Household, O: Outlook, T: NonNullable<HouseholdPlan['thought']>) {
  const need = needOf(st, hh),
    own = dealt(hh, T.t),
    owed = [promisedOf(O.food), promisedOf(O.fuel)];
  return T.balance.map((x, i) => (need[i] > 0 ? x + (own[i] + owed[i] - T.promised[i]) / need[i] : x));
}
// Whether supply s runs short in the season under way, with all that is to come: no head overlooks an empty store.
const shortNow = (s: Supply) => s.season === 0 && (s.state === 'short' || s.state === 'bad');
// Why the head thinks the year over at this review of its plan before it reckons anything, or null: its first thought ('first'), a season
// begun ('season'), a new head ('head'), a household planned by hand, whose head's ideas are the player's to see at every review
// ('hand'), a window some days after its last thought ('window').
function atOnce(st: State, plan: HouseholdPlan, c: Cal, why: VB.ReviewWhy) {
  const T = plan.thought,
    hh = st.households[plan.holder.id];
  if (!T || !plan.season) return 'first';
  if (T.at !== seasonOf(c)) return 'season';
  if (T.head !== hh.holder) return 'head';
  if (why === 'edit' || byHand(st, hh.id)) return 'hand';
  return why === 'window' && c.day - T.day >= SURPRISE.window ? 'window' : null;
}
// Why outlook O has the head think the year over, or null: a store short in the season under way ('short', at any review), or, on its
// planning day, a balance moved further than it lets pass ('surprise'): the slack head notices later.
function surprised(st: State, plan: HouseholdPlan, O: Outlook, why: VB.ReviewWhy) {
  if (shortNow(O.food) || shortNow(O.fuel)) return 'short';
  if (why !== 'day') return null;
  const hh = st.households[plan.holder.id],
    held = expected(st, hh, O, plan.thought!),
    far = tolerance(headSkill(st, hh.id));
  return balanceOf(st, hh, O).some((x, i) => Math.abs(x - held[i]) > far) ? 'surprise' : null;
}
// @state plan.looked: null, or the body's own week and season of its last looks: {week, season}, counted from its id, so that the looks of
//   a village's households fall on different days.
// The rarer looks due at this review, noted as made: a week's (what neighbours sell, order and buy) and a season's (a workshop, a trail);
// all of them for a household planned by hand, whose player is to see its head's ideas at every review.
function looks(st: State, plan: HouseholdPlan | VillagePlan, c: Cal) {
  const { type, id } = plan.holder,
    all = type === 'household' && byHand(st, id),
    was = plan.looked,
    week = Math.floor((c.day + id) / WEEK_DAYS),
    season = Math.floor((c.day + id) / SEASON_DAYS);
  plan.looked = { week, season };
  return { week: all || !was || was.week !== week, season: all || !was || was.season !== season };
}
VB.reviewStage({
  at: 1,
  owner: 'sim/surprise',
  body: ['household', 'village'],
  note: 'which rarer looks are due, and whether the head thinks the year over again or holds the plan it has',
  run: (st: State, d) => {
    // with its alderman away a village's looks wait for a review at which it is home
    if (d.plan.holder.type === 'village' && (d.actor === null || d.actor === undefined)) return;
    d.due = looks(st, d.plan, d.c);
    if (d.plan.holder.type !== 'household') return;
    // reckoned once a review: the plan held, this is its outlook too
    d.due.rethink =
      atOnce(st, d.plan, d.c, d.why) !== null || surprised(st, d.plan, outlookNow(st, d.plan, d.c), d.why) !== null;
    if (d.due.rethink) {
      VB.count.planRethink++;
    }
  },
});
VB.reviewStage({
  at: 240,
  owner: 'sim/surprise',
  on: ['rethink'],
  note: "the year's balance held, as the head now expects it after its decisions, and its outlook with it",
  run: (st: State, d) => {
    const plan: HouseholdPlan = d.plan,
      hh = st.households[plan.holder.id],
      O = outlookNow(st, plan, d.c);
    plan.thought = {
      at: seasonOf(d.c),
      day: d.c.day,
      t: st.t,
      head: hh.holder,
      balance: balanceOf(st, hh, O),
      promised: [promisedOf(O.food), promisedOf(O.fuel)],
    };
  },
});
// On load (sim/saves): a plan saved before the thought, or before it noted what was promised, has none, and its head thinks at its first review
function thoughtLoaded(st: State) {
  for (const plan of st.plans.households.values()) plan.thought = plan.thought?.promised ? plan.thought : null;
  for (const plans of [st.plans.households, st.plans.villages]) for (const plan of plans.values()) plan.looked ??= null;
}
VB.migration(132, thoughtLoaded);
export { SURPRISE, tolerance, balanceOf, looks, atOnce, surprised, expected };
