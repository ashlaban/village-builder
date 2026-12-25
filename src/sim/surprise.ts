// @sys sim/surprise [agency]: when a head thinks its household's year over again, and when it holds the plan it has
// A long-term plan updated step by step, which a poor head plans worse by itself (Kim's question, 25 Dec 2026; design.md section 7,
// Planning days). The head holds the year's balance it last reckoned: of each supply, what is held and what is to come, less what will
// be needed. Work done as planned leaves the balance as it was; only what the head did not expect moves it. The review's year decisions
// (its targets, the workshops, the grain bought: VB.reviewStage, on 'rethink') are made when it moved further than the head lets pass, and
// at the few times named in whyRethink. All else runs at every review as before, the asks for goods too: a broken pot is no matter of the
// year's food, fuel or hay.
import type { Household, HouseholdPlan, State, Supply } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { burnBySeason } from './house.ts';
import { householdHay } from './herds.ts';
import { dailyNeed } from './hunger.ts';
import { reckon } from './outlook.ts';
import { headSkill } from './seasonal.ts';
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
//   season), day, head (the holder's id), balance: [food, fuel, hay] (days of need left at the frame's end, below 0 short of it)}.
const seasonOf = (c: Cal) => c.year * 4 + c.season;
const tolerance = (skill: number) => SURPRISE.least + (SURPRISE.most - SURPRISE.least) * (1 - skill) ** 2;
// The balance of the outlook's supplies, each in days of its need (0 where nothing needs it).
function balanceOf(st: State, hh: Household, O: ReturnType<typeof reckon>) {
  const burn = burnBySeason(st, hh),
    days = (s: Supply, need: number) => (need > 0 ? s.parts.ends!.with / need : 0);
  return [
    days(O.food, dailyNeed(st, hh)),
    days(O.fuel, (burn[0] + burn[1] + burn[2] + burn[3]) / 4),
    days(O.hay, householdHay(st, hh)),
  ];
}
// Whether supply s runs short in the season under way, with all that is to come: no head overlooks an empty store.
const shortNow = (s: Supply) => s.season === 0 && (s.state === 'short' || s.state === 'bad');
// Why the head thinks the year over at this review of its plan, or null: its first thought ('first'), a season begun ('season'), a new
// head ('head'), a household planned by hand, whose head's ideas are the player's to see at every review ('hand'), a store short in
// the season under way ('short'), a window some days after its last thought ('window'), or a balance moved further than it lets pass
// ('surprise').
function whyRethink(st: State, plan: HouseholdPlan, c: Cal, why: VB.ReviewWhy) {
  const T = plan.thought,
    hh = st.households[plan.holder.id];
  if (!T || !plan.season) return 'first';
  if (T.at !== seasonOf(c)) return 'season';
  if (T.head !== hh.holder) return 'head';
  if (why === 'edit' || byHand(st, hh.id)) return 'hand';
  if (why === 'window' && c.day - T.day >= SURPRISE.window) return 'window';
  const O = reckon(st, hh, plan, c);
  if (shortNow(O.food) || shortNow(O.fuel)) return 'short';
  const far = tolerance(headSkill(st, hh.id));
  return balanceOf(st, hh, O).some((x, i) => Math.abs(x - T.balance[i]) > far) ? 'surprise' : null;
}
VB.reviewStage({
  at: 1,
  owner: 'sim/surprise',
  note: 'whether the head thinks the year over again, or holds the plan it has',
  run: (st: State, d) => {
    d.rethinks = whyRethink(st, d.plan, d.c, d.why) !== null;
    if (d.rethinks) {
      VB.count.planRethink++;
    }
  },
});
VB.reviewStage({
  at: 245,
  owner: 'sim/surprise',
  on: ['rethink'],
  note: "the year's balance held, as the head now expects it",
  run: (st: State, d) => {
    const plan: HouseholdPlan = d.plan,
      hh = st.households[plan.holder.id];
    plan.thought = {
      at: seasonOf(d.c),
      day: d.c.day,
      head: hh.holder,
      balance: balanceOf(st, hh, reckon(st, hh, plan, d.c)),
    };
  },
});
// On load (sim/saves): a plan saved before the thought has none, and its head thinks at its first review
function thoughtLoaded(st: State) {
  for (const plan of st.plans.households.values()) plan.thought ??= null;
}
VB.migration(132, thoughtLoaded);
export { SURPRISE, tolerance, balanceOf, whyRethink };
