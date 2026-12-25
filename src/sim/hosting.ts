// @sys sim/hosting [agency]: a guest's bed in another household's house (VB-1151; design.md, Sleeping away from home): whether a head will have
import type { Household, State } from '../types.ts';
import * as Kin from './records.ts';
import * as M_sim_wishes from './wishes.ts';
import { opinionOf } from './relations.ts';
import { freeToWed } from './unwed.ts';
// a pawn as a guest (hostWhy, the rule of the verb lodge's guest), the households a visitor asks for a bed at the village he visits
// (askBed); split from sim/journeys (VB-1474)

// @tunable HOSTING: a guest's bed (VB-1151): asks, the households a visitor asks for a bed, one after the other, before he sleeps at the green
const HOSTING = { asks: 3 };
// The households of village v a visitor asks for a bed, in the order he asks (VB-1151): the houses of his kin, then those of the
// women free to marry (sim/unwed), one of whom he came for; each by its pawn's id. Read from the village's asking queue, a few
// dozen at most; at most HOSTING.asks are asked, by the rule the lodge verb's guest has (hostWhy: the head's yes, by its opinion of him).
function askBed(st: State, id: number, v: number) {
  const p = st.pawns[id];
  if (p.household === null) throw new Error(`askBed: pawn ${id} has no household`);
  const own = st.households[p.household],
    houses = new Map<number, { hid: number; kin: number; at: number }>(); // each by the first of its pawns in the order he asks
  const before = (x: { kin: number; at: number }, y: { kin: number; at: number }) => y.kin - x.kin || x.at - y.at;
  for (const e of M_sim_wishes.askingIn(st, v)) {
    const q = st.pawns[e.pawn],
      hid = q.household;
    if (!q.alive || hid === null || hid === own.id) continue;
    const kin = Kin.kinship(st, id, q.id) > 0;
    if (kin || (q.sex !== p.sex && freeToWed(st, q))) {
      const h = { hid, kin: kin ? 1 : 0, at: e.pawn },
        was = houses.get(hid);
      if (!was || before(h, was) < 0) houses.set(hid, h);
    }
  }
  for (const w of [...houses.values()].sort(before).slice(0, HOSTING.asks)) {
    const host = st.households[w.hid];
    if (!hostWhy(st, id, host)) return host;
  }
  return null;
}
// Why household host will not have pawn id as a guest, or null: it stands, has a farm and a living head who does not dislike him.
function hostWhy(st: State, id: number, host: Household) {
  if (!host || host.dissolved || host.farmstead === null) return 'there is no household to stay with';
  if (host.holder === null || !st.pawns[host.holder].alive) return `household ${host.id} has no head to ask`;
  if (opinionOf(st, host.holder, id) < 0) return `the head of household ${host.id} will not have pawn ${id} as a guest`;
  return null;
}
export { HOSTING, askBed, hostWhy };
