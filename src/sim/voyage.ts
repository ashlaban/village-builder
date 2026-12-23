// @sys sim/voyage [agency]: the village's trading voyage, tier 2 of the two-tier trade (Kim, 20 Dec 2026, after Gotland's farmer-traders:
//   the alderman calls a voyage for the whole village; an invitation, not a duty; the village waits ten game weeks from the return). Built
//   over land first (Kim, 23 Dec 2026, Q1 to Q6): it trades what a household's party does (sim/tradeparty: iron); the alderman calls it when
//   VOYAGE.least households want the good from the same far seller; each head joins or not by its own reckoning; each that joins stakes
//   grain for its share of the price and gets the goods by its stake; one carrier a back load, from the joining households, the biggest
//   stake first, its food paid from the stakes; while it is called or under way no household of the village sends its own party for the
//   good. The carrier fetches the whole purchase home (sim/gifts setAside, a sale) with the price carried out as grain (sim/journeys
//   carryOut, a back load at most, the rest owed, sim/credit) and shares it out by stake as it comes in.
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { declareDecision, DECIDE, type Prereq, type Effect } from './decisions.ts';
import { issue } from './commands.ts';
import { on } from './events.ts';
import { DAY, TRAVEL, WORK } from './rules.ts';
import * as Stores from './stores.ts';
import { spare, unitPrice, takes } from './woodsale.ts';
import { setAside, fetcherOf } from './gifts.ts';
import { payInHand } from './credit.ts';
import { carryOut, tagSale } from './journeys.ts';
import { PARTY, sellers, reckon, holdParty } from './tradeparty.ts';

// The good a voyage goes for: iron (copper, which trading parties fetch too since VB-739, comes to voyages next)
const GOOD = 'metal/iron';
import { bloomWorth, alsoTakes } from './ironwork.ts';
import { landRate } from './crops.ts';
import { rationOf } from './ages.ts';
import * as Road from './roadpots.ts';
import { personEvent } from './records.ts';
import { eventKinds } from './eventkinds.ts';

// The state fields this module owns, declared beside their code (the shared records are src/types.ts's; TypeScript merges them).
declare module '../types.ts' {
  interface State {
    voyages?: Voyage[];
  }
  interface Village {
    voyageBack?: number;
  }
}
// A voyage called: its village, the far household it buys from, the good, the game hour it sets out (departs), the households that joined
// and the units each staked for (joined), and from its setting out the units still owed each (due), the hour it is reckoned home (back) and
// the units still held in the seller's store until its carriers take them up (held).
export type Voyage = {
  id: number;
  village: number;
  seller: number;
  good: string;
  departs: number;
  joined: { hh: number; n: number }[];
  due?: Record<string, number>;
  back?: number;
  held?: number;
};
// @state st.voyages: the village voyages called and not yet shared out (sim/voyage), absent before the first; written only here.
// @notstock st.voyages: claims on a purchase on its way, no good held (the goods are the seller's, then the carrier's store's)
// @state village.voyageBack: the game hour the village's last voyage is reckoned home, absent before its first; the wait (PARTY.wait)
//   counts from it. Written only here.
// @notstock village.voyageBack: a time, no quantity of a good

// @tunable VOYAGE (Kim, 23 Dec 2026: Q3 three households; the rest Proposed): least, the households wanting the good from one seller for a
// call; notice, the game hours from the call to its setting out (the heads answer meanwhile); late, the game hours past its reckoned
// return after which a voyage whose loads never came in is given up; choices, the most sellers the alderman is offered at once.
const VOYAGE = { least: 3, notice: 2 * DAY, late: 12 * DAY, choices: 3 };
eventKinds('sim/voyage', { voyageOut: { keep: 'generation' } }); // the alderman's own history: the voyage it called set out
VB.counter('voyagesCalled', 'Village trading voyages called by an alderman (sim/voyage)');
VB.counter('voyagesOut', 'Village trading voyages that set out (sim/voyage)');

const villageOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead as number].village;
const houseOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead as number].house;
const live = (hh: Household | undefined): hh is Household =>
  !!hh && !hh.dissolved && hh.farmstead !== null && hh.holder !== null;
// The village pawn id is alderman of, or null
function officeOf(st: State, id: number) {
  for (const v of st.villages) if (v.alderman === id && st.pawns[id]?.alive) return v.id;
  return null;
}
const householdsOf = (st: State, v: number) =>
  (st.liveHouseholds ?? []).map((id) => st.households[id]).filter((hh) => live(hh) && villageOf(st, hh) === v);
const voyageOf = (st: State, v: number) => (st.voyages ?? []).find((x) => x.village === v);
// Q6: a household whose village has a voyage called or under way for the good sends no party of its own for it
holdParty((st, hh, good) => {
  const v = hh.farmstead === null ? null : villageOf(st, hh);
  return v !== null && voyageOf(st, v)?.good === good;
});
// The blooms household o holds for the voyages called to it (Kim, 23 Dec 2026: one reservation from the call until it is bought): from the
// call the units the joined staked for, from the setting out what its carriers have not yet taken up at its door (x.held). They stay in
// its store, and no door, party, gathering or other voyage buys them meanwhile; a hold is no lack of its own (worth 0 by need), and the
// seller smelts again past it for its reserve.
const heldFor = (x: Voyage) => (x.due === undefined ? x.joined.reduce((k, j) => k + j.n, 0) : (x.held ?? 0));
const promised = (st: State, o: Household, but?: Voyage) =>
  (st.voyages ?? []).reduce((n, x) => (x.seller === o.id && x !== but ? n + heldFor(x) : n), 0);
alsoTakes({ blooms: (st, hh) => promised(st, hh), worth: () => 0 });
// Whether household hh wants the good from seller o: it lacks some and o spares a unit for it (the party's reckoning, sim/tradeparty)
const wants = (st: State, hh: Household, o: Household) => reckon(st, hh, o).n >= 1;
// The far sellers village v's households want the good from, each with the households that want it, most wanted first
function wanted(st: State, v: number) {
  const by = new Map<number, number[]>();
  for (const hh of householdsOf(st, v)) for (const o of sellers(st, hh)) by.set(o.id, [...(by.get(o.id) ?? []), hh.id]);
  return [...by.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
}
// What joining brings household hh, by its head's reckoning: what the units save its tools (sim/ironwork bloomWorth) less their price
// and its share of the carrier's walk at land work's rate, the walk shared by VOYAGE.least households at the least
function worth(st: State, hh: Household, o: Household, n: number) {
  return n * (bloomWorth(st, hh) - unitPrice(st, GOOD)) - (reckon(st, hh, o).walk * landRate()) / VOYAGE.least;
}

type CallArgs = { from: number };
type JoinArgs = { voyage: number };
const sellerOf = (st: State, id: number) => {
  const o = st.households[id];
  return live(o) ? o : null;
};

declareDecision('callvoyage', {
  label: 'Call a trading voyage',
  icon: 'metal',
  who: (st, pawn) => officeOf(st, pawn) !== null,
  options: (st, pawn) => {
    const v = officeOf(st, pawn);
    if (v === null || voyageOf(st, v)) return [];
    return wanted(st, v)
      .filter(([, hs]) => hs.length >= VOYAGE.least)
      .slice(0, VOYAGE.choices)
      .map(([from]) => ({ from }));
  },
  title: (st, pawn, args) => {
    const o = sellerOf(st, (args as CallArgs).from);
    return o ? `Call a voyage for iron to ${st.farmsteads[o.farmstead as number].name}` : 'Call a trading voyage';
  },
  prereqs: (st, pawn, args): Prereq[] => {
    const v = officeOf(st, pawn),
      o = sellerOf(st, (args as CallArgs).from);
    if (v === null || !o) return [{ k: 'seller', sort: 'place', have: 0, need: 1, unit: 'household', met: false }];
    const back = st.villages[v].voyageBack,
      since = back === undefined ? PARTY.wait : st.t - back,
      want = (wanted(st, v).find(([from]) => from === o.id)?.[1] ?? []).length;
    return [
      {
        k: 'wait',
        sort: 'position',
        have: Math.max(0, since) / DAY,
        need: PARTY.wait / DAY,
        unit: 'days',
        met: since >= PARTY.wait && !voyageOf(st, v),
      },
      { k: 'households', sort: 'social', have: want, need: VOYAGE.least, unit: 'household', met: want >= VOYAGE.least },
      {
        k: 'seller',
        sort: 'place',
        have: takes(st, o, GOOD) ? 1 : 0,
        need: 1,
        unit: 'household',
        met: takes(st, o, GOOD),
      },
    ];
  },
  // an alderman not played calls one whenever enough of the village want it: the office serves the village
  weigh: () => 0.9,
  take: (st, pawn, args) => {
    const v = officeOf(st, pawn) as number,
      o = sellerOf(st, (args as CallArgs).from) as Household,
      name = st.farmsteads[o.farmstead as number].name;
    if (!st.voyages) st.voyages = [];
    const day = Math.floor(st.t / DAY) * DAY,
      x: Voyage = {
        id: nextId(st, v),
        village: v,
        seller: o.id,
        good: GOOD,
        departs: day + WORK[0] + VOYAGE.notice,
        joined: [],
      };
    st.voyages.push(x);
    VB.count.voyagesCalled++;
    // the heads not played answer the call now (the player's household answers by the Decision before it sets out)
    for (const hh of householdsOf(st, v)) {
      const head = hh.holder as number;
      if (st.pawns[head].control || !joinable(st, hh, x)) continue;
      if (joinWeight(st, hh, x) >= DECIDE.take)
        issue(st, {
          actor: head,
          verb: 'choose',
          args: { key: 'joinvoyage', args: { voyage: x.id } },
          source: 'planner',
        });
    }
    return `Called a trading voyage for iron to ${name}: ${x.joined.length} households joined so far`;
  },
});
// A voyage's id: the hour of its call and its village, never reused (one call a village at a time), so a load that comes in after its
// voyage was given up is never shared into a later one
const nextId = (st: State, v: number) => Math.floor(st.t) * st.villages.length + v;
const voyageById = (st: State, id: number) => (st.voyages ?? []).find((x) => x.id === id);
// Whether household hh may join voyage x: of its village, not set out, not joined, and wanting the good from its seller
function joinable(st: State, hh: Household, x: Voyage) {
  const o = st.households[x.seller];
  return (
    x.due === undefined &&
    villageOf(st, hh) === x.village &&
    !x.joined.some((j) => j.hh === hh.id) &&
    live(o) &&
    wants(st, hh, o)
  );
}
function joinWeight(st: State, hh: Household, x: Voyage) {
  const o = st.households[x.seller],
    n = reckon(st, hh, o).n,
    w = worth(st, hh, o, n),
    cost = n * unitPrice(st, GOOD);
  return w > 0 && cost > 0 ? Math.min(1, 0.5 + (0.5 * w) / cost) : 0;
}
const headOf = (st: State, id: number): Household | null => {
  const h = st.pawns[id].household,
    hh = h === null ? null : st.households[h];
  return live(hh ?? undefined) && hh!.holder === id ? hh : null;
};

declareDecision('joinvoyage', {
  label: 'Join the trading voyage',
  icon: 'metal',
  who: (st, pawn) => headOf(st, pawn) !== null,
  options: (st, pawn) => {
    const hh = headOf(st, pawn);
    return hh ? (st.voyages ?? []).filter((x) => joinable(st, hh, x)).map((x) => ({ voyage: x.id })) : [];
  },
  title: (st, pawn, args) => {
    const x = voyageById(st, (args as JoinArgs).voyage),
      o = x && st.households[x.seller];
    return o && o.farmstead !== null
      ? `Join the voyage for iron to ${st.farmsteads[o.farmstead].name}`
      : 'Join the trading voyage';
  },
  prereqs: (st, pawn, args): Prereq[] => {
    const hh = headOf(st, pawn),
      x = voyageById(st, (args as JoinArgs).voyage);
    const ok = !!hh && !!x && joinable(st, hh, x);
    return [{ k: 'voyage', sort: 'social', have: ok ? 1 : 0, need: 1, unit: 'voyage', met: ok }];
  },
  weigh: (st, pawn, args) => {
    const hh = headOf(st, pawn),
      x = voyageById(st, (args as JoinArgs).voyage);
    return hh && x ? joinWeight(st, hh, x) : 0;
  },
  preview: (st, pawn, args): Effect[] | null => {
    const hh = headOf(st, pawn),
      x = voyageById(st, (args as JoinArgs).voyage);
    return hh && x ? [{ k: 'given', pawn, good: GOOD, n: reckon(st, hh, st.households[x.seller]).n }] : null;
  },
  lapses: (st, pawn, args) => voyageById(st, (args as JoinArgs).voyage)?.departs ?? null,
  take: (st, pawn, args) => {
    const hh = headOf(st, pawn) as Household,
      x = voyageById(st, (args as JoinArgs).voyage) as Voyage,
      n = reckon(st, hh, st.households[x.seller]).n;
    x.joined.push({ hh: hh.id, n });
    return `Joined the village's trading voyage for ${n} ${n === 1 ? 'bloom' : 'blooms'} of iron`;
  },
});

// ---- setting out (sim/clock, each morning) ----
// Voyage x sets out on its day: the purchase is what the joined staked for, at most what the seller spares, each household's share in
// whole units, the biggest stake first; the carriers, one a back load (TRAVEL.load units, as sim/journeys loads them), from the joined
// with a hand free, biggest stake first; the price carried out by the first (sim/journeys carryOut), the rest owed; the carriers' food
// for the way paid them from the others' stakes. With none joined, no seller or no carrier the call lapses.
function setOut(st: State, x: Voyage) {
  const o = st.households[x.seller],
    v = st.villages[x.village],
    joined = x.joined
      .map((j) => ({ hh: st.households[j.hh], n: j.n }))
      .filter((j) => live(j.hh) && villageOf(st, j.hh) === x.village)
      .sort((a, b) => b.n - a.n || a.hh.id - b.hh.id);
  // what the seller spares besides its promises to other voyages: this voyage's own promise is its to take
  let left = live(o) ? Math.floor(spare(st, o, GOOD) + promised(st, o) - promised(st, o, x) + 1e-9) : 0;
  const share = joined
    .map((j) => {
      const n = Math.min(j.n, left);
      left -= n;
      return { hh: j.hh, n };
    })
    .filter((j) => j.n >= 1);
  const total = share.reduce((s, j) => s + j.n, 0),
    loads = Math.ceil(total / TRAVEL.load),
    carriers = share.filter((j) => fetcherOf(st, j.hh) >= 0).slice(0, loads);
  if (!live(o) || total < 1 || carriers.length < loads) return lapse(st, x);
  const house = houseOf(st, o),
    price = unitPrice(st, GOOD),
    days = Math.ceil(reckon(st, carriers[0].hh, o).walk / TRAVEL.dayWalk) + TRAVEL.spare;
  let rest = total;
  carriers.forEach((c, i) => {
    const k = Math.min(TRAVEL.load, rest),
      by = fetcherOf(st, c.hh);
    rest -= k;
    if (setAside(st, o, c.hh, k, 'sale', GOOD, undefined, true) !== true) return; // still held in the seller's store
    tagSale(st, by, c.hh.id, house, { voyage: x.id });
    if (i > 0) return;
    // the price: as much of each household's grain to spare as the first carrier's back holds, the rest owed by each (sim/credit)
    const parts: Record<string, number> = {};
    let paid = 0;
    for (const j of share) paid += payInHand(st, o, j.hh, j.n * price, TRAVEL.load - paid, parts).paid;
    if (paid > 1e-9) carryOut(st, by, c.hh.id, house, { to: o.id, n: paid, parts });
    // the carriers' food: each carrier's grain for the way, shared by the others by their stakes
    const food = (days * rationOf(st, st.pawns[by])) / Road.packRate(st, null);
    for (const j of share) {
      if (carriers.some((q) => q.hh === j.hh)) continue;
      const got: Record<string, number> = {},
        n = Stores.takeSpare(st, j.hh, (food * carriers.length * j.n) / total, 'voyage', got);
      if (n > 1e-9) Stores.put(st, c.hh, 'grain', n, 'voyage', got);
    }
  });
  x.due = Object.fromEntries(share.map((j) => [String(j.hh.id), j.n]));
  x.held = total;
  x.back = st.t + days * DAY;
  v.voyageBack = x.back;
  VB.count.voyagesOut++;
  const head = v.alderman;
  if (head != null && st.pawns[head]?.alive)
    personEvent(
      st,
      head,
      'voyageOut',
      `The village's trading voyage set out for ${st.farmsteads[o.farmstead as number].name}`,
      false,
    );
}
function lapse(st: State, x: Voyage) {
  st.voyages = (st.voyages ?? []).filter((y) => y !== x);
}
function voyageDay(st: State) {
  for (const x of [...(st.voyages ?? [])]) {
    if (x.due === undefined && st.t >= x.departs) setOut(st, x);
    else if (x.due !== undefined && x.back !== undefined && st.t > x.back + VOYAGE.late) lapse(st, x); // its loads never came in
  }
}
// The voyage's units taken up at the seller's door (bought) or let go unfetched: no longer held there
on('holdLet', 'sim/voyage', (st: State, d) => {
  const x = d.stop.voyage === undefined ? undefined : voyageById(st, d.stop.voyage);
  if (x && x.held !== undefined) x.held = Math.max(0, x.held - d.n);
});
// A voyage's load in at its carrier's: the carrier's own share kept, the rest handed to the others owed, biggest first (they live in the
// one village: the carrier hands it over at their doors), and the voyage over once nothing is owed
on('voyageIn', 'sim/voyage', (st: State, d) => {
  const x = voyageById(st, d.voyage);
  if (!x || !x.due) return;
  let n = d.n;
  const own = Math.min(n, x.due[String(d.hh.id)] ?? 0);
  if (own > 0) x.due[String(d.hh.id)] -= own;
  n -= own;
  for (const [id, owed] of Object.entries(x.due).sort((a, b) => b[1] - a[1])) {
    const hh = st.households[+id];
    if (!(n > 1e-9) || !(owed > 1e-9) || !live(hh)) continue;
    const k = Math.min(n, owed);
    Stores.take(st, d.hh, d.good, k, { kind: 'voyage', to: st.farmsteads[hh.farmstead as number].name });
    Stores.put(st, hh, d.good, k, { kind: 'voyage', from: st.farmsteads[d.hh.farmstead as number].name });
    x.due[id] -= k;
    n -= k;
  }
  if (Object.values(x.due).every((k) => !(k > 1e-9))) lapse(st, x);
});

// Whether any village voyage is called or under way (sim/clock runs voyageDay only then)
const called = (st: State) => !!(st.voyages && st.voyages.length);

export { VOYAGE, voyageDay, called, wanted, officeOf };
