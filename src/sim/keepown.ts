// @sys sim/keepown [agency]: the retired's own (VB-2097): what a keep sets aside as its pawn's, and an unplayed retired's gifts from it
// (plan VB-1122, section 3; design.md, The retired: Gifts from its own; Kim, 2 Dec: built)
import type { State, Household, KeepObligation } from '../types.ts';
import * as VB from '../vb.ts';
import { SEASON_DAYS, DAY, KEEP } from './rules.ts';
import { issue } from './commands.ts';
import { unplanned, childrenOf } from './records.ts';
import * as M_sim_stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { dailyNeed, floorOf } from './hunger.ts';
import { byLand } from './villagehours.ts';
import { coming } from './loans.ts';
// Each day, after the meals, every keep met at the table sets aside KEEP.spare of an adult's ration from its household's free grain as
// the retired's own (sim/obligations keeps it, held back from the household's spending), at most a year's keep and what the store
// holds (of two keeps in one house the first member's comes first); a hungry household's meal that ate into it has eaten it.
// An unplayed retired gives from it, at most once a game season, to the
// household of a child or grandchild below its floor (HELP.floorDays of its need above its seed), counting what is on its way to it
// (sim/loans coming): the verb `give` from its keep, the
// offer the receiver's holder answers, the grain set aside where it lies and fetched (sim/gifts).
VB.counter('keepSaved', "Grain set aside as a retired pawn's own, from its keep (sim/keepown, VB-2097)");
VB.counter(
  'keepGifts',
  "Gifts a retired pawn offered from its keep's own to a child's or grandchild's household (sim/keepown, VB-2097)",
);
const seasonOf = (t: number) => Math.floor(t / (SEASON_DAYS * DAY));
function keepDay(st: State) {
  if (!st.obligations || !st.liveHouseholds) return;
  const margin = KEEP.spare * st.ECON.ration.adult;
  for (const liveId of st.liveHouseholds) {
    const hh = st.households[liveId];
    if (hh.dissolved) continue;
    let kept = 0; // the store's grain that is the keeps' of the members before
    for (const id of hh.members) {
      const p = st.pawns[id];
      if (!p.alive || !p.retired) continue;
      const o = Obligations.keepOf(st, id);
      if (!o || o.debtor.id !== hh.id) continue;
      const held = M_sim_stores.grainOf(hh),
        free = Math.max(0, held - M_sim_stores.reserved(st, hh, 'grain')),
        add = Math.min(margin, free),
        saved = Math.min(o.saved + add, o.owes.rations ?? 0, Math.max(0, held - kept));
      if (saved > o.saved) {
        VB.count.keepSaved += saved - o.saved;
      }
      if (saved !== o.saved) Obligations.setKeep(st, o.id, { saved });
      if (!unplanned(st, id)) keepGift(st, id, o, hh);
      kept += o.saved;
    }
  }
}
// The household of a child or grandchild of retired pawn id, other than hh, furthest below its floor by days of its need, with what it
// lacks to reach it; null when none is below it or none is reachable by land
function shortKin(st: State, id: number, hh: Household) {
  const seen = new Set<number>([hh.id]),
    v = st.farmsteads[hh.farmstead].village;
  let best: { to: Household; lack: number; days: number } | null = null;
  const weigh = (k: number) => {
    const q = st.pawns[k];
    if (!q.alive || q.household === null || seen.has(q.household)) return;
    seen.add(q.household);
    const to = st.households[q.household],
      need = dailyNeed(st, to);
    if (to.dissolved || to.farmstead === null || !(need > 0)) return;
    const w = st.farmsteads[to.farmstead].village;
    if (w !== v && !byLand(st, v, w)) return;
    const has = M_sim_stores.grainOf(to) + coming(st, to), // a gift on its way counts (another retired's, a loan)
      lack = floorOf(st, to) - has,
      days = (has - M_sim_stores.reserved(st, to, 'grain')) / need;
    if (lack > 0 && (!best || days < best.days || (days === best.days && to.id < best.to.id)))
      best = { to, lack, days };
  };
  for (const c of childrenOf(st, id)) {
    weigh(c);
    for (const g of childrenOf(st, c)) weigh(g);
  }
  return best as { to: Household; lack: number; days: number } | null;
}
function keepGift(st: State, id: number, o: KeepObligation, hh: Household) {
  const season = seasonOf(st.t);
  if (o.giftIn === season) return;
  const own = Obligations.ownOf(st, o);
  if (own < KEEP.giftLeast) return;
  const k = shortKin(st, id, hh);
  if (!k) return;
  const n = Math.min(own, k.lack);
  if (n < KEEP.giftLeast) return;
  const r = issue(st, {
    actor: id,
    verb: 'give',
    target: k.to.id,
    args: { good: 'grain', n, fromKeep: true },
    source: 'pawn',
  });
  if (r !== true) return;
  VB.count.keepGifts++;
  Obligations.setKeep(st, o.id, { giftIn: season });
}
export { keepDay };
