// @sys sim/farmoffered [agency]: the tenancy of an empty farm offered by its owner to a landless adult (Kim, 25 Dec 2026), who may refuse
import type { Farmstead, Household, Offer, State } from '../types.ts';
import * as VB from '../vb.ts';
import * as Offers from './offers.ts';
import * as FC from './farmclaims.ts';
import { TENANCY, emptyFarmsOf } from './tenancy.ts';
import { firstHeirs, staysWhy } from './heirs.ts';
import { ownFirstOf } from './heirranking.ts';
import { issue } from './commands.ts';
import { newHearthWhy } from './expansion.ts';
import { opinionOf } from './relations.ts';
import { fullName, holdingOf, settlementIdOf, spouseOf, unplanned } from './records.ts';
import { toRef } from './party.ts';
import { withinDay } from './villagehours.ts';
import { wishOf } from './wishes.ts';
import { avradOf } from './soil.ts';
import { houseCondition } from './house.ts';
import { CLAIMS } from './rules.ts';
// A farm its tenants left is its owner's to let (sim/tenancy endTenancies, 'vacant'). Its owner's holder offers its tenancy to a landless
// adult who lives within a day's walk. A yes is a claim on the farm as any empty farm's (sim/farmclaims startClaim): the new tenant mends
// the house, moves in with spouse and children, and owes the avrad of its fields. One with no field left owes nothing until its tenants
// have cleared one: it is the owner's, and adds its avrad once it has borne a crop (sim/heirland clearedFields).
// Design: design.md, Land and rights, Proposing a tenancy (Offering an empty farm).
VB.counter('farmsOffered', 'Empty farms offered to a landless adult by heads not played (sim/farmoffered)');
VB.counter('farmOffersTaken', 'Empty farms taken by the landless adult they were offered to (sim/farmoffered)');
VB.counter('farmOffersWeighed', 'Pawns weighed as the tenant of an empty farm (sim/farmoffered)');

// Why farm f can be offered to nobody, or null: not empty, being mended by another, or a ruin. Wood too short in its village for one more
// hearth does not forbid it, since the house stands already: the list warns of it (Proposed), and heads not played do not offer it then.
const farmWhy = (st: State, f: Farmstead): string | null =>
  FC.claimable(st, f) ? null : `${f.name} cannot be let now`;
const woodShort = (st: State, f: Farmstead) => newHearthWhy(st, st.villages[f.village]);
// Why the farm cannot be offered to pawn id, or null
function offerWhy(st: State, f: Farmstead, id: number): string | null {
  const p = st.pawns[id];
  const bar = FC.barred(st, id);
  if (bar !== null) return `${fullName(p)} ${bar}`;
  if (!withinDay(st, settlementIdOf(st, p), f.village, CLAIMS.farmHours)) return `${fullName(p)} lives too far away`;
  return null;
}
// The first heirs of every farm, ranked when first asked for, once for all the pawns weighed (as sim/heirs countDemand)
type Ranks = () => { own: ReturnType<typeof ownFirstOf>; heirs: Set<number> };
function ranksOf(st: State): Ranks {
  let r: ReturnType<Ranks> | null = null;
  return () => {
    if (!r) {
      const own = ownFirstOf(st);
      r = { own, heirs: firstHeirs(st, own) };
    }
    return r;
  };
}
function wants(st: State, f: Farmstead, id: number, ranks: Ranks) {
  const { own, heirs } = ranks(),
    wish = wishOf(st, id, 'claim'); // no farm (false), only the one it names, or any (null)
  return staysWhy(st, st.pawns[id], heirs, own) === null && (wish === null || wish === f.id);
}
// Whether pawn id, not played, would take farm f of O's: it, or its spouse, wants to leave home for it and it bears O's holder no enmity
function takes(st: State, O: Household, f: Farmstead, id: number, ranks = ranksOf(st)) {
  const sp = spouseOf(st, id);
  if (O.holder === null || opinionOf(st, id, O.holder) < TENANCY.enmity) return false;
  return wants(st, f, id, ranks) || (sp !== null && wants(st, f, sp, ranks));
}
/** One who may be offered an empty farm: the pawn asked, its living spouse, its opinion of the owner's holder, whether it would refuse. */
interface Candidate {
  id: number;
  spouse: number | null;
  opinion: number;
  refuses: boolean;
}
// The landless adults who may be offered farm f of household O, a couple as one: those who would take it first, then couples, then the
// farm's own villagers, then the best disposed. A walk over the living, when asked.
function tenantsFor(st: State, O: Household, f: Farmstead): Candidate[] {
  const out: Candidate[] = [],
    seen = new Set<number>(),
    ranks = ranksOf(st);
  if (O.holder === null || farmWhy(st, f) !== null) return out;
  for (const id of st.living ?? []) {
    VB.count.farmOffersWeighed++;
    if (seen.has(id) || offerWhy(st, f, id) !== null) continue;
    const sp = spouseOf(st, id),
      spouse = sp !== null && st.pawns[sp].alive ? sp : null;
    if (spouse !== null) seen.add(spouse);
    out.push({ id, spouse, opinion: opinionOf(st, id, O.holder), refuses: !takes(st, O, f, id, ranks) });
  }
  const near = (x: Candidate) => Number(settlementIdOf(st, st.pawns[x.id]) === f.village);
  return out.sort(
    (a, b) =>
      Number(a.refuses) - Number(b.refuses) ||
      Number(b.spouse !== null) - Number(a.spouse !== null) ||
      near(b) - near(a) ||
      b.opinion - a.opinion ||
      a.id - b.id,
  );
}
const farmOf = (st: State, o: Offer): Farmstead | null => (o.gives && st.farmsteads[o.gives.farm]) || null;
// the basis `farmTenancy` (offer(target: the pawn asked, {basis: 'farmTenancy', gives: {farm: its id}}))
Offers.basis('farmTenancy', {
  books: 'a tenancy',
  memory: false,
  proposal: true,
  wait: () => Offers.PROPOSAL.days,
  check: (st: State, o: Offer) => {
    const O = typeof o.from === 'number' ? holdingOf(st, o.from) : null,
      f = farmOf(st, o);
    if (!O || O.holder !== o.from) return 'a farm is let by the holder of a household';
    if (!f || FC.lettorOf(st, f) !== O) return 'only an empty farm the household owns can be let';
    if (typeof o.to !== 'number' || !st.pawns[o.to]) return 'a farm is let to a pawn';
    const why = farmWhy(st, f) ?? offerWhy(st, f, o.to);
    return why ?? { parties: { from: toRef('household', O.id), to: toRef('pawn', o.to) } };
  },
  answers: (st: State, o) => [{ key: 'to', by: o.to as number, yes: null }],
  weigh: (st: State, o: Offer) => {
    const O = holdingOf(st, o.from as number),
      f = farmOf(st, o);
    return !!O && !!f && takes(st, O, f, o.to as number);
  },
  what: (st: State, o: Offer) => {
    const f = farmOf(st, o);
    return f ? `the tenancy of ${f.name} in ${st.villages[f.village].name}` : 'the tenancy of a farm';
  },
  settle: (st: State, o: Offer) => {
    const O = holdingOf(st, o.from as number),
      f = farmOf(st, o),
      id = o.to as number;
    if (!O || !f || FC.lettorOf(st, f) !== O) return 'the farm is no longer its to let';
    const why = farmWhy(st, f) ?? offerWhy(st, f, id);
    if (why) return why;
    VB.count.farmOffersTaken++;
    FC.startClaim(st, f, id, O);
    return true;
  },
});
// At a household's planning day its holder, not played, offers each empty farm it owns to the first who would take it.
VB.reviewStage({
  at: 148,
  owner: 'sim/farmoffered',
  on: ['day'],
  note: 'an empty farm offered to a landless adult',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const O = st.households[d.plan.holder.id],
      by = O.holder;
    if (O.dissolved || by === null || !st.pawns[by].alive || unplanned(st, by)) return;
    for (const { farm, by: mending } of emptyFarmsOf(st, O)) {
      if (mending !== null || woodShort(st, farm) !== null) continue;
      if (Offers.stands(st, 'farmTenancy', (g) => g.farm === farm.id)) continue; // a played pawn has still to answer
      const pick = tenantsFor(st, O, farm).find(
        (x) =>
          !x.refuses &&
          !unplanned(st, x.id) &&
          !Offers.turnedDown(st, { basis: 'farmTenancy', from: by, to: x.id, gives: null, wants: null }),
      );
      if (!pick) continue;
      VB.count.farmsOffered++;
      const args = { basis: 'farmTenancy', gives: { farm: farm.id } };
      issue(st, { actor: by, verb: 'offer', target: pick.id, args, source: 'planner' });
    }
  },
});
/** An empty farm a household owns, for the Obligations tab: its fields, the rent it would be let at, its house's condition, who is mending
 *  it to move in, why nobody can be offered it, and who may be offered it. */
interface EmptyFarm {
  farm: number;
  fields: number;
  rent: number;
  condition: number;
  by: number | null;
  /** why it can be offered to nobody now, or null */
  why: string | null;
  /** its village has no wood for one more hearth: the words, or null */
  wood: string | null;
  tenants: Candidate[];
}
const emptyFarms = (st: State, hh: Household, open: number | null = null): EmptyFarm[] =>
  hh.dissolved
    ? []
    : emptyFarmsOf(st, hh).map(({ farm: f, by }) => ({
        farm: f.id,
        fields: f.fields.length,
        rent: f.fields.length ? avradOf(st, f.fields) : 0,
        condition: houseCondition(st, f),
        by,
        why: by === null ? farmWhy(st, f) : null,
        wood: by === null ? woodShort(st, f) : null,
        tenants: by === null && open === f.id ? tenantsFor(st, hh, f) : [],
      }));
const PAGE = ['emptyFarms'] as const;
export { PAGE, emptyFarms, tenantsFor, offerWhy };
