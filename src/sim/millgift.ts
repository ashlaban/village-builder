// @sys sim/millgift [agency]: a mill given to its village by a rich farm (Kim, 27 Dec 2026: "make rich farms able to build these for the
import type { State, Household, Farmstead, Village, Job, OwnerRef } from '../types.ts';
import { onTile } from '../world/grid.ts';
import { hexSteps } from './hex.ts';
import { householdsIn } from './records.ts';
import { declareMaking } from './makings.ts';
import { jobs } from './tasks.ts';
import * as Projects from './projects.ts';
import * as Records from './facilityrecords.ts';
import * as Works from './works.ts';
import * as Mill from './mill.ts';
import { MILLWALLS } from './stonewalls.ts';
//   village and gain standing"): a brook mill, a windmill where the village has no brook for one, and walls of stone for the mill it has. Gifts as
//   sim/works' are: the giver's household raises it, with hired hands if it will, and has the name of it while it stands. Once it stands it is the
//   village's own mill (sim/mill), kept up by the village.
// Design: design.md, Goods, production and animals (A gift that keeps a name; Two kinds of mill)

// @tunable GIFT (Proposed): the hours of raising each, the gathering of its stone and the hewing of its millstones in the first stage's; timber, in
//   loads. The brook mill's are the village's own (sim/mill MILL: 100 hours, 30 for the stones, 12 loads of stone at 3.5 hours); the windmill's with its
//   timber about 800 hours, the least history gives (docs/design 08, Two kinds of mill). carry: the hours a load of stone is reckoned at.
const GIFT = Object.freeze({
  mill: Object.freeze({ first: 75, raise: 100, timber: 20 }),
  windmill: Object.freeze({ first: 240, raise: 390, timber: 20 }),
  carry: 3.5,
});
const KIND = { mill: 'mill/given', windmill: 'windmill/given' },
  WALLS = 'millwalls';
const villageRef = (f: Farmstead): OwnerRef => ({ type: 'village', id: f.village });
// Whether a farm of village v is raising a mill for it now, `but` household hh's own
const others = (st: State, v: Village, hh: Household) =>
  Mill.beingGiven(st, v) && !Projects.projectsOf(st, 'household', hh.id).some((p) => p.what === 'work');
// Why its village needs no mill any more, or null
function lateWhy(st: State, f: Farmstead) {
  const v = st.villages[f.village];
  return Mill.ownMill(st, v) ? `${v.name} has a mill` : null;
}
// Why household hh's farm may not give the village a mill of `kind` (at tile t), or null: a village has one, by a brook where it has one
function millWhy(st: State, hh: Household, f: Farmstead, kind: 'mill' | 'windmill', t?: number) {
  const v = st.villages[f.village];
  const late = lateWhy(st, f);
  if (late) return late;
  if (others(st, v, hh)) return 'a mill is being given already';
  if (householdsIn(st, v).length < Mill.MILL.farms)
    return `a mill serves a village of ${Mill.MILL.farms} farms or more`;
  if (t !== undefined) {
    const why = Mill.MAY[kind](st, t, villageRef(f));
    if (why) return why;
  }
  if (kind === 'mill') return t === undefined && Mill.siteFor(st, v) === null ? 'no brook runs near the green' : null;
  return Mill.siteFor(st, v) === null ? null : 'a brook runs near the green: a water mill can stand there';
}
// The best open tile for a windmill: the highest near the green, the nearest of those as high; -1 for none
function windSite(st: State, f: Farmstead) {
  const { w } = st,
    v = st.villages[f.village];
  let best = -1;
  for (let t = 0; t < w.N; t++) {
    if (hexSteps(w, t, v.center) > Mill.MILL.reach || Mill.MAY.windmill(st, t, villageRef(f)) !== null) continue;
    const d = best < 0 ? 1 : w.he[t] - w.he[best];
    if (d > 0 || (d === 0 && hexSteps(w, t, v.center) < hexSteps(w, best, v.center))) best = t;
  }
  return best;
}
// The hours of giving a mill, its timber's trips among them, as sim/works reckons a church's (8 hours a load)
const hoursOf = (kind: 'mill' | 'windmill') => GIFT[kind].first + GIFT[kind].raise + 8 * GIFT[kind].timber;
function millOffer(st: State, hh: Household, f: Farmstead, kind: 'mill' | 'windmill') {
  if (millWhy(st, hh, f, kind) !== null) return null;
  const v = st.villages[f.village],
    tile = kind === 'mill' ? (Mill.siteFor(st, v)?.tile ?? -1) : windSite(st, f);
  if (tile < 0) return null;
  // what it saves its village in grinding over the years a holder reckons with, against its hours
  const worth = Math.min(1, (Mill.savedBy(st, v, kind) * Mill.MILL.years) / hoursOf(kind));
  return worth > 0 ? { what: 'work', lean: 'mill' as const, worth, tile, work: KIND[kind] } : null;
}
for (const kind of ['mill', 'windmill'] as const) {
  const name = Records.FACILITY[kind].name,
    { first, raise, timber } = GIFT[kind];
  Records.declareFacility(KIND[kind], {
    name,
    stages: [
      { hours: first, name: 'gathering the stone and hewing the millstones' },
      { hours: raise, timber, name: `raising the ${name}` },
    ],
    may: Mill.MAY[kind],
    stood: (st, fac) => {
      const v = st.villages[st.farmsteads[fac.from!].village];
      Mill.receive(st, v, fac, kind);
      Works.stands(st, fac);
    },
  });
  Works.declareGift(KIND[kind], {
    why: (st, hh, f, t) => millWhy(st, hh, f, kind, t),
    offer: (st, hh, f) => millOffer(st, hh, f, kind),
    done: (fac) => fac.kind === kind,
    late: lateWhy,
  });
}
// ---- the walls of stone ----
// Why household hh may not give the mill of its village walls of stone (the mill at tile t), or null
function wallsWhy(st: State, hh: Household, f: Farmstead, t?: number) {
  const v = st.villages[f.village],
    fac = Mill.ownMill(st, v);
  if (!fac || fac.built === null) return `${v.name} has no mill`;
  if (t !== undefined && fac.tile !== t) return 'the mill does not stand there';
  if (fac.walls === 'stone') return 'the mill has walls of stone';
  return householdsIn(st, v).some((x) => x !== hh && Projects.underWay(st, x.id, WALLS))
    ? 'a farm is laying them already'
    : null;
}
// The loads the village has carried there already are used
const wallSteps = (st: State, t: number) => {
  const fac = Records.at(st, t),
    held = fac ? Mill.wallStone(st, fac) : 0;
  return [{ kind: 'givewalls', place: t, hours: MILLWALLS.hours + GIFT.carry * Math.max(0, MILLWALLS.stone - held) }];
};
Works.declareGift(WALLS, {
  why: wallsWhy,
  offer: (st, hh, f) => (wallsWhy(st, hh, f) === null ? { what: WALLS, lean: 'mill', worth: 1 } : null),
  done: (fac) => fac.walls === 'stone',
  steps: wallSteps,
});
declareMaking(WALLS, {
  name: 'stone mill',
  why: (st: State, hh: Household, f: Farmstead) => wallsWhy(st, hh, f),
  begin: (st: State, hh: Household, f: Farmstead) => {
    const fac = Mill.ownMill(st, st.villages[f.village]);
    return fac && { steps: wallSteps(st, fac.tile), facility: fac.id };
  },
});
const JOBS = {
  givewalls: {
    at: ['site'],
    needs: [],
    gives: ['facility'],
    verb: 'Laying the stone walls of the mill',
    go: 'Going to lay the stone walls of the mill',
    name: 'Wall the mill in stone',
    label: 'Stone mill',
    anim: 'heave',
    hours: MILLWALLS.hours,
    hands: 3,
    type: 'upkeep',
    craft: 'building',
    project: true,
    spot: onTile('front'),
    done: (st: State, j: Job) =>
      Projects.stepEnds(
        st,
        j,
        j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null,
        (_s, _j, hh) => {
          const fac = hh.farmstead === null ? null : Mill.ownMill(st, st.villages[st.farmsteads[hh.farmstead].village]);
          if (fac && Mill.wallUp(st, fac)) Works.wallsGiven(st, hh, fac.id);
        },
      ),
  },
};
jobs('sim/millgift', JOBS, { givewalls: 992 });
export { GIFT, KIND, WALLS, millWhy, wallsWhy, windSite, hoursOf };
