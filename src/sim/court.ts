// @sys sim/court [material]: a farm's court, the second hex its yard grows onto when it builds a great house (Kim, 27 Dec 2026)
import type { Farmstead, Field, Household, Meadow, State } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { cliffSide } from '../world/cliffs.ts';
import { cal } from './rules.ts';
import { clearable } from './crops.ts';
import { cutTests } from './walking.ts';
import { cutsOff, hexSteps } from './hex.ts';
import { freeFor } from './territory.ts';
import { builtTiles, letGoWhy, notOwnWhy } from './fieldplans.ts';
import { leaveField } from './fields.ts';
import { meadowIdleWhy, leaveMeadow } from './meadows.ts';
import { ownerOf, setOwner } from './ownership.ts';
import { log, atFarm } from './records.ts';
import { wayAt } from './paths.ts';
import * as Land from './land.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    court?: number;
  }
}
// One open yard over two hexes: the farm's address, its gate and its working yard stay on the house's tile; the great house stands on the
// other (world/yards COURT). The land is free land beside the yard, else a meadow of the farm's, else a field it can spare; a farm with
// none of these buys a neighbour's (sim/courtsale).

// @state farmstead.court: absent, or the tile of the farm's court: taken as its great house is begun (sim/greathouse), or bought for one
//   before (sim/courtsale); the farm's from then on, whoever holds it, its great house finished or not. Written here only.
// @notstock farmstead.court: land, buildings and their records (fields, meadows, a site's timber)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/court', {
  courtTaken: { group: 'land' }, // a farm's yard grown onto the hex beside it
});

// The tile of farm f's court, or null
const courtOf = (f: Farmstead) => f.court ?? null;
// A tile beside a farm's yard that could be its court: over which side of the house, and what it is now; `farm` whose, `holding` its record
export type CourtSite = { tile: number; side: number } & (
  | { from: 'free'; farm: null; holding: null }
  | { from: 'meadow'; farm: Farmstead; holding: Meadow }
  | { from: 'field'; farm: Farmstead; holding: Field }
);
// Whose tiles are asked for: 'own' what the farm has itself and free land, that it could take now; 'planned' the same whatever stands on
// its meadow or field, the last field too, where its head names the place and the great house waits for the crop or the hay to be in
// (Kim, 27 Dec 2026: every tile beside the farmstead that is unowned or its own, with no other building); 'bought' its neighbours',
// that they could part with now; 'later' the same whatever stands there: theirs to sell once the crop or the hay is in.
type Asked = 'own' | 'planned' | 'bought' | 'later';
// Whether a house on the tile over side k of the house on tile h would stand in nobody's way: not before a gate, over no cliff, not on
// a green's rim, and closing no way off (sim/hex cutsOff)
function opensOnto(st: State, h: number, k: number, tests: ReturnType<typeof cutTests>) {
  const w = st.w,
    t = w.nb[h * 6 + k];
  if (t < 0 || w.water[t] || (w.river && w.river[t]) || k === w.gate[h] || cliffSide(w, h, k)) return false;
  for (let q = 0; q < 6; q++) {
    const n = w.nb[t * 6 + q];
    if (n >= 0 && tests.end(n) && w.gate[n] === (q + 3) % 6) return false;
  }
  return (
    !st.villages.some((v) => w.dev[v.center] === Land.GROUND.green && hexSteps(w, v.center, t) <= 1) &&
    !cutsOff(w, t, tests.shut, tests.end)
  );
}
// What farm g could part with on tile t now: a meadow with no hay lying, or a field with no crop that is not its last; null for neither
function parting(st: State, g: Farmstead, t: number) {
  const m = g.meadows.find((x) => x.tile === t);
  if (m) return meadowIdleWhy(st, g, m) ? null : ({ from: 'meadow', farm: g, holding: m } as const);
  const fd = g.fields.length > 1 && g.fields.find((x) => x.tile === t);
  return !fd || letGoWhy(st, g, fd) ? null : ({ from: 'field', farm: g, holding: fd } as const);
}
// The same of its own land with what stands there left out: a meadow or a field that is its own (sim/court Asked 'planned')
function itsOwn(st: State, f: Farmstead, t: number) {
  const m = f.meadows.find((x) => x.tile === t),
    o = m && ownerOf(st, t);
  if (m)
    return o && o.type === 'household' && o.id === f.household
      ? ({ from: 'meadow', farm: f, holding: m } as const)
      : null;
  const fd = f.fields.find((x) => x.tile === t);
  return !fd || notOwnWhy(st, f, fd) ? null : ({ from: 'field', farm: f, holding: fd } as const);
}
const RANK = { free: 0, meadow: 1, field: 2 };
// The tiles that could be the court of farm f, the best first, of those `asked` for.
// Free land before a meadow, a meadow before a field; of two alike the one less walked over, then open ground before wood.
function courtSites(st: State, f: Farmstead, asked: Asked = 'own'): CourtSite[] {
  const w = st.w,
    tests = cutTests(w),
    built = builtTiles(st),
    bought = asked === 'bought' || asked === 'later',
    out: CourtSite[] = [];
  if (f.court !== undefined) return out;
  for (let side = 0; side < 6; side++) {
    const tile = w.nb[f.house * 6 + side];
    if (tile < 0 || built.has(tile) || !opensOnto(st, f.house, side, tests)) continue;
    if (!bought && !st.used.has(tile)) {
      if (freeFor(st, tile, f.village) && clearable(w, tile))
        out.push({ tile, side, from: 'free', farm: null, holding: null });
      continue;
    }
    for (const g of bought ? st.farmsteads : [f]) {
      if ((g === f) === bought || g.household === null) continue;
      const p = asked === 'planned' || asked === 'later' ? itsOwn(st, g, tile) : parting(st, g, tile);
      if (p && !(asked === 'later' && p.from === 'field' && g.fields.length < 2)) out.push({ tile, side, ...p }); // not a farm's last field
    }
  }
  const walked = (s: CourtSite) => wayAt(w, s.tile) * 1000 + w.trees[s.tile];
  return out.sort((a, b) => RANK[a.from] - RANK[b.from] || walked(a) - walked(b) || a.tile - b.tile);
}
// Farm f's yard grows onto site s, for its household hh: a meadow or a field there leaves the farm it was of.
function layCourt(st: State, hh: Household, f: Farmstead, s: CourtSite) {
  if (s.from === 'meadow') leaveMeadow(st, s.farm, s.holding, 'a yard');
  else if (s.from === 'field') leaveField(st, s.farm, s.holding, cal(st.t), 'a yard');
  f.court = Land.court(st, f.house, s.side);
  setOwner(st, f.court, { type: 'household', id: hh.id });
  st.farmDirty.add(f.id);
  st.villageDirty.add(f.village); // its fences may have run between the two hexes
  const what = { free: 'the land', meadow: 'a meadow', field: 'a field' }[s.from];
  log(st, `${f.name} takes ${what} beside its yard for a great house.`, { kind: 'courtTaken', ...atFarm(f) });
}
export { courtOf, courtSites, layCourt };
