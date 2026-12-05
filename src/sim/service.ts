// @sys sim/service [social]: households short of people: a guardian for orphaned minor heirs, a servant for a holder who lives alone, kin or a
import type { Household, State, Pawn, Obligation, Offer, VerbArgs, Source } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { MARRIAGE, AGES, SHARES, YEAR, DAY, cal, YEAR_DAYS, SEASON_DAYS, ASK, HUNGER } from './rules.ts';
import { issue } from './commands.ts';
import { trustOf } from './ownership.ts';
import {
  takePeopleCheck,
  personEvent,
  log,
  fullName,
  spouseOf,
  childrenOf,
  isHolder,
  kinship,
  kinDegree,
  atHousehold,
} from './records.ts';
import { hoursBetween, withinDay, byLand } from './villagehours.ts';
import { SOCIAL } from './ties.ts';
import { wishOf } from './wishes.ts';
import { balance, opinionOf, remember } from './relations.ts';
import * as Stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { floorOf } from './hunger.ts';
import * as Offers from './offers.ts';
import { hasPlot } from './allotment.ts';
import { refreshRoles, setGuardian, extinct } from './heirs.ts';
// servant for a household of at most one grown member whose ask for food fell short (VB-308), and with nobody to come, kin who hold its farm
// in trust (VB-309); service where labour is short (VB-090)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/service', {
  guardian: { group: 'land' },
  wage: {}, // a servant's wage paid, or what was still owed of it lapsed (VB-637)
});

const adult = (p: Pawn) => p.alive && p.age >= 18;
// @tunable SERVICE: service: who takes in a servant, and where labour is short
// Service (sim/service; stability review, a slice of VB-090): a holder who lives alone takes in an unmarried adult of ages[0]..ages[1] who
// wants land, if that adult's household keeps keepHands working hands (14 to 59) without them; from the holder's village, or one within
// `hours` walking hours of it, a day's walk, since the servant moves (VB-290; design.md, The round's other acts; it was 15 hex steps).
// Where labour is short (VB-090; Agreed, Kim, 30 Oct): hands per field below `short`, to spare above `spare`.
// The wage (VB-637; design.md, Marriage, nursing and growth: The portion): `wage` rations of grain for a year served, what a year's work
// earns above board (12: a quarter of a year's food); a servant owed more than `unpaid` years' wages by its master leaves at the round.
const SERVICE = { ages: [18, 50], keepHands: 2, hours: 12, short: 1, spare: 1.5, wage: 12, unpaid: 2 };
// a before b, comparing arrays of numbers element by element
const before = (a: number[], b: number[]) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
};
const farmOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead];
// a farm by name, with its village's name when it lies in another village than `here` (farm names repeat between villages)
const farmIn = (st: State, hh: Household, here: number | null = null) => {
  const f = farmOf(st, hh);
  return f.village === here ? f.name : `${f.name} in ${st.villages[f.village].name}`;
};
const isGuardian = (st: State, id: number) => {
  if (!st.liveHouseholds) throw new Error('st.liveHouseholds is not set');
  return st.liveHouseholds.some((hid) => st.households[hid].guardian === id);
};
// Working hands of a household: members of 14 to 59 who have not retired (as VB-090 counts them).
const hands = (st: State, hh: Household) =>
  hh.members.filter((id) => {
    const p = st.pawns[id];
    return p.alive && p.age >= AGES.hands[0] && p.age < AGES.hands[1] && !p.retired;
  }).length;
// An adult who wants land (st.demand, refreshed at each moving round) and can move: alive, landless still, with no plot coming, not a guardian.
const free = (st: State, p: Pawn) =>
  adult(p) &&
  !p.retired &&
  p.household !== null &&
  !isHolder(st, p.id) &&
  !hasPlot(st, p.id) &&
  !isGuardian(st, p.id) &&
  (spouseOf(st, p.id) === null || !isHolder(st, spouseOf(st, p.id)));

// ---- guardians (stability review) ----
// A minor heir holds in name with a guardian until 18 (sim/heirs), but when no adult is left in the house, a child kept the farm alone and
// mostly starved. Daily, a household with no adult takes in the ward's nearest landless adult relative (by kinship, then the oldest; among those
// within walking reach of the farm's village first, VB-290), with
// their spouse and the minor children who live with them, and that relative becomes the guardian. With no such relative, the children go to
// their nearest kin (or into service in the village) and the farm stands empty, as one that dies out.
function familyOf(st: State, id: number) {
  const p = st.pawns[id],
    out = [id],
    sp = spouseOf(st, id);
  if (sp !== null && st.pawns[sp].alive && st.pawns[sp].household === p.household) out.push(sp);
  for (const q of out.slice())
    for (const c of childrenOf(st, q)) {
      const k = st.pawns[c];
      if (k.alive && k.age < 18 && k.household === p.household && !out.includes(c) && !isHolder(st, c)) out.push(c);
    }
  return out;
}
// The family of id moves to household target (the move command, VB-822): id first, then the spouse with the minor children who follow.
function moveFamily(st: State, id: number, target: number, reason: string) {
  const fam = familyOf(st, id),
    sp = fam.length > 1 && fam[1] === spouseOf(st, id) ? fam[1] : null,
    kids = fam.slice(sp === null ? 1 : 2),
    go = (actor: number, args: VerbArgs['move']) => issue(st, { actor, verb: 'move', target, args, source: 'help' });
  if (sp === null) return go(id, { reason, with: kids });
  go(id, { reason });
  go(sp, { reason, with: kids });
}
function careForOrphans(st: State) {
  // The households whose membership changed since the last round (VB-323); extinction may dissolve one while this round is in progress.
  for (const liveId of takePeopleCheck(st)) {
    const hh = st.households[liveId];
    if (hh.dissolved || !hh.members.length || hh.members.some((id) => adult(st.pawns[id]))) continue;
    const ward = st.pawns[hh.holder],
      f = farmOf(st, hh),
      memo = new Map();
    // each in turn offers to come as guardian (the basis care, due at once: VB-695), by kinship, then the oldest, among those within
    // walking reach of the farm's village only (VB-290; VB-436: nobody is sent over the sea)
    const kin = [];
    for (const id of st.demand) {
      const q = st.pawns[id];
      if (q.household === null || !free(st, q) || q.household === hh.id) continue;
      if (!byLand(st, farmOf(st, st.households[q.household]).village, f.village)) continue;
      const k = kinship(st, ward.id, id, memo);
      if (k > 0) kin.push([k, q.born, id]);
    }
    kin.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
    let r = 'no';
    for (const [, , id] of kin) if ((r = askCare(st, ward.id, id, 'guardian', hh.id)) !== 'no') break;
    // else the heads of kin who would take the children are asked to hold the farm in trust until the heir is 18 (Kim, 13 Nov;
    // VB-309), else it stands empty
    if (r === 'no') r = askTrust(st, hh, 'is a child with no grown kin to come', ward.id);
    if (r === 'no') extinct(st, hh, `its heir ${fullName(ward)} is a child, with no grown kin to keep it`);
    refreshRoles(st);
    st.visualDirty = true;
  }
}

// ---- a servant for the lone (stability review; a slice of VB-090) ----
// At the moving round, after marriages and moves to new land: a holder of 18 or more who lives alone takes in an unmarried adult who wants
// land (st.demand) as farmhand or maid, if that adult's household keeps at least SERVICE.keepHands working hands without them: from the
// holder's village first, then from the nearest village within SERVICE.hours walking hours; among them, the one whose household
// keeps the most hands, then the oldest. The servant still wants land, as VB-090 has it, and may marry the holder.
// A landless adult goes into service with the holder of household hh (VB-171): the move command's terms, its reason and its words.
function serving(st: State, id: number, hhId: number) {
  const p = st.pawns[id],
    hh = st.households[hhId];
  if (!p || !hh || p.household === null || hh.holder === null) return { reason: 'service' };
  const holder = st.pawns[hh.holder],
    from = farmIn(st, st.households[p.household], farmOf(st, hh).village),
    alone = hh.members.length === 1;
  return {
    reason: 'service',
    other: holder.id,
    event: `Went into service with ${fullName(holder)} at ${farmIn(st, hh)}`,
    line: `${fullName(p)} of ${from} goes into service with ${fullName(holder)} at ${farmIn(st, hh)}, ${
      alone ? 'who lived alone' : 'which was short of hands'
    }`,
  };
}
// The game day of the moving round (autumn's ASK.day) after today: a servant's term.
function termDay(st: State) {
  const c = cal(st.t),
    round = (y: number) => y * YEAR_DAYS + 2 * SEASON_DAYS + ASK.day;
  return round(c.year) > c.day ? round(c.year) : round(c.year + 1);
}
// A servant's contract, made or renewed, gives it a free game day at its term (design.md, Children, lodgers, elders and servants): a
// dated grant of the moving round's whole day on its household's plan (sim/levies grant, by the contract: no goodwill booked).
function freeDay(st: State, id: number) {
  const p = st.pawns[id];
  if (!p || !p.alive || !p.servant || p.household === null) return;
  const day = termDay(st);
  const head = st.households[p.household].holder;
  if (head === null || head === id) return;
  // the head grants it by the contract (args.term: no goodwill booked), through the verb any controller has
  issue(st, {
    actor: head,
    verb: 'grant',
    target: id,
    args: { day, days: 1, from: day * DAY, term: true },
    source: 'round',
  });
}
function serve(st: State, id: number, hhId: number, source: Source) {
  const r = issue(st, { actor: id, verb: 'move', target: hhId, args: serving(st, id, hhId), source });
  if (r === true) freeDay(st, id);
  return r;
}
// Head `from` offers pawn id a place in household hhId (the basis `place` of sim/places, VB-694), due at once, as help (o.help): true
// when it moved in (takeIn, VB-695)
function offerPlace(st: State, from: number, id: number, hhId: number) {
  const args = { basis: 'place', gives: { household: hhId }, due: st.t, help: true };
  issue(st, { actor: from, verb: 'offer', target: id, args, source: 'help' });
  return st.pawns[id].household === hhId;
}
// ---- the basis `care` of sim/offers (VB-695; plan VB-682, section 4.3): kin care asked and answered, due at once, so that a chain of
// asks is one call. {from (the asker: the holder of the household in need, a child heir too, its kin asking in its name; or a member of
// a dissolved household asking for itself), to (the one asked), gives {household (the household in need; for kind 'home', the asked
// head's), kind, why (goToKin's words, kind 'trust')}}. Kinds: 'guardian' (to, a landless grown relative, comes with its family as the
// ward's guardian), 'join' (to, a relative fit to serve, comes with its family to live and work there: VB-308), 'trust' (to, a kin head,
// takes the people in and holds the farm in trust: goToKin with args.trustee, sim/trust) and 'home' (to, a kin head, takes in `from`
// with the minors it keeps). The one asked answers; a child's yes is not asked (the minors follow). A relative says yes while still fit
// as it was chosen and at enmity (SOCIAL.enemy) with none of the household's grown members; a kin head no only when his household's
// mean hunger is HUNGER.marryBelow or more, or when he is at enmity with the asker and their kin degree is over 2. A no is
// SOCIAL.memories.refusedKin, a yes tookUsIn, held of the one asked by each grown member of the household in need and by its child
// holder (a ward) of SOCIAL.account (12) or more. ----
const CARE_KINDS = ['guardian', 'join', 'trust', 'home'];
const careHome = (st: State, o: Offer) => {
  const h = o.gives && st.households[o.gives.household];
  return h && !h.dissolved ? h : null;
};
// Relative q fit to come for `kind`, as its chooser finds it (careForOrphans: free; takeIn: unfit null, its home keeping two grown
// members, or holding no fields)
const fitToCome = (st: State, q: Pawn, kind: string) => {
  if (kind === 'guardian') return free(st, q);
  if (unfit(st, q) !== null) return false;
  if (q.household === null) return false; // unfit has said no home already
  const from = st.households[q.household];
  return !from.dissolved && (grown(st, from) - 1 >= 2 || !farmOf(st, from).fields.length);
};
const meanHunger = (st: State, hh: Household) => {
  const ps = hh.members.map((id) => st.pawns[id]).filter((p) => p.alive);
  return ps.length ? ps.reduce((s, p) => s + p.hunger, 0) / ps.length : 0;
};
const enemies = (st: State, a: number, b: number) => opinionOf(st, a, b) <= SOCIAL.enemy;
// Why kin head `head` would refuse pawn `asker`, or null: 'hungry' or 'enemy'
function kinRefusal(st: State, head: number, asker: number) {
  const hh = st.pawns[head].household;
  if (hh !== null && meanHunger(st, st.households[hh]) >= HUNGER.marryBelow) return 'hungry';
  if (enemies(st, head, asker) && kinDegree(st, head, asker) > 2) return 'enemy';
  return null;
}
// Why relative q would refuse to come to household hh for `kind`, or null: 'not free' or 'enemy'
function relativeRefusal(st: State, q: Pawn, hh: Household | null, kind: string) {
  if (!fitToCome(st, q, kind)) return 'not free';
  if (!hh) throw new Error(`there is no household for ${fullName(q)} to come to`);
  return hh.members.some((id) => adult(st.pawns[id]) && enemies(st, q.id, id)) ? 'enemy' : null;
}
// Those who hold the memory of the answer to care offer o
function careHolders(st: State, o: Offer) {
  if (o.gives.kind === 'home') {
    const from = Offers.pawnSide(o.from, 'care');
    return st.pawns[from].age >= SOCIAL.account ? [from] : [];
  }
  const hh = careHome(st, o);
  if (!hh) return [];
  return hh.members.filter((id: number) => {
    const p = st.pawns[id];
    return p.alive && (p.age >= 18 || (id === hh.holder && p.age >= SOCIAL.account));
  });
}
const careMemory = (st: State, o: Offer, key: string, holders = careHolders(st, o)) => {
  const to = Offers.pawnSide(o.to, 'care');
  if (!st.pawns[to].alive) return;
  for (const id of holders) if (id !== to) remember(st, id, to, key);
};
VB.counter('careRefused', 'Kin care offers answered no (sim/service, the basis care; VB-695)');
function careWhy(st: State, o: Offer) {
  const g = o.gives || {},
    hh = careHome(st, o),
    q = typeof o.to === 'number' && Number.isInteger(o.to) ? st.pawns[o.to] : null;
  if (!CARE_KINDS.includes(g.kind)) return `there is no kind of care ${JSON.stringify(g.kind)}`;
  if (!hh) return `there is no household ${g.household}`;
  if (!q || !q.alive || q.household === null) return `pawn ${o.to} is not a living pawn with a home`;
  if (g.kind === 'home' || g.kind === 'trust') {
    const at = g.kind === 'home' ? hh : st.households[q.household];
    if (at.holder !== o.to) return `pawn ${o.to} is not the head of a household`;
    if (g.kind === 'home' && st.pawns[Offers.pawnSide(o.from, 'care')].household === hh.id)
      return `pawn ${o.from} lives there already`;
    return {};
  }
  if (q.household === hh.id) return `pawn ${o.to} lives there already`;
  if (g.kind === 'guardian' && !(hh.holder !== null && st.pawns[hh.holder].age < 18)) return 'its holder is grown';
  return {};
}
function careWhat(st: State, o: Offer) {
  const hh = careHome(st, o),
    at = hh ? farmOf(st, hh).name : 'a farm gone',
    by = fullName(st.pawns[Offers.pawnSide(o.from, 'care')]);
  return o.gives.kind === 'guardian'
    ? `the care of ${by} at ${at} as guardian`
    : o.gives.kind === 'join'
      ? `the ask of ${by} at ${at} for kin to come`
      : o.gives.kind === 'trust'
        ? `the ask of ${by} of ${at} to be taken in, the farm held in trust`
        : `the ask of ${by} for a home at ${at}`;
}
// The minors pawn id keeps in its own household: its children and its spouse's under 18 who live with it, holding nothing
const keptMinors = (st: State, id: number) => familyOf(st, id).filter((m) => m !== id && st.pawns[m].age < 18);
// A yes: the moves, by verbs (move, reasons guardian and care; goToKin). True, or why it did not hold.
function careSettle(st: State, o: Offer, hh: Household) {
  const k = o.gives.kind,
    asker = Offers.pawnSide(o.from, 'care'),
    q = st.pawns[Offers.pawnSide(o.to, 'care')];
  if (k === 'trust') {
    const ward = hh.holder !== null && st.pawns[hh.holder].age < 18 ? hh.holder : null,
      args = { why: o.gives.why || 'needs kin to take it in', ward, trustee: q.household };
    return issue(st, { actor: asker, verb: 'goToKin', target: hh.id, args, source: 'help' });
  }
  if (k === 'home') {
    const p = st.pawns[asker],
      kids = p.age >= 18 ? keptMinors(st, p.id) : [],
      args = { reason: 'care', ...(kids.length ? { with: kids } : {}) };
    return issue(st, { actor: p.id, verb: 'move', target: hh.id, args, source: 'succession' });
  }
  if (!fitToCome(st, q, k)) return `${fullName(q)} can no longer come`;
  if (q.household === null) throw new Error(`${fullName(q)} has no household to come from`);
  const holder = st.pawns[hh.holder],
    f = farmOf(st, hh),
    from = farmIn(st, st.households[q.household], f.village);
  moveFamily(st, q.id, hh.id, k === 'guardian' ? 'guardian' : 'care');
  if (q.household !== hh.id) return `${fullName(q)} did not move`;
  if (k === 'guardian') {
    setGuardian(st, hh, holder.id);
    personEvent(st, q.id, 'guardian', `Became guardian of ${fullName(holder)} at ${f.name}`, false); // recorded below
    log(
      st,
      `${fullName(q)} moves to ${f.name} as guardian of ${fullName(holder)}, who was left there with no grown kin.`,
      {
        kind: 'guardian',
        pawn: q.id,
        other: holder.id,
        ...atHousehold(st, hh),
      },
    );
    return true;
  }
  const text = `to help ${fullName(holder)}, who was short of food and hands`;
  personEvent(st, q.id, 'moved', `Moved to ${farmIn(st, hh)} ${text}`, false); // recorded below
  log(st, `${fullName(q)} of ${from} moves to ${farmIn(st, hh)} ${text}.`, {
    kind: 'moved',
    pawn: q.id,
    other: holder.id,
    ...atHousehold(st, hh),
  });
  return true;
}
Offers.basis('care', {
  books: 'nothing',
  wait: () => MARRIAGE.offerDays,
  check: careWhy,
  answers: (st: State, o: Offer) => [
    { key: ['home', 'trust'].includes(o.gives.kind) ? 'head' : 'self', by: Offers.pawnSide(o.to, 'care'), yes: null },
  ],
  weigh: (st: State, o: Offer) =>
    ['home', 'trust'].includes(o.gives.kind)
      ? kinRefusal(st, Offers.pawnSide(o.to, 'care'), Offers.pawnSide(o.from, 'care')) === null
      : relativeRefusal(st, st.pawns[Offers.pawnSide(o.to, 'care')], careHome(st, o), o.gives.kind) === null,
  refused: (st: State, o, no) => {
    VB.count.careRefused++;
    careMemory(st, o, 'refusedKin');
    const hh = careHome(st, o);
    log(st, `${fullName(st.pawns[no.by])} refused ${careWhat(st, o)}.`, {
      kind: 'offerRefused',
      pawn: no.by,
      other: o.from,
      ...(hh ? atHousehold(st, hh) : {}),
    });
  },
  settle: (st: State, o) => {
    const hh = careHome(st, o);
    if (!hh) return 'the household is gone';
    const holders = careHolders(st, o), // before the people move
      r = careSettle(st, o, hh);
    if (r === true) careMemory(st, o, 'tookUsIn', holders);
    return r;
  },
  subject: (st: State, o: Offer) => (o.gives.kind === 'home' ? o.from : o.gives.kind === 'trust' ? null : o.to),
  what: careWhat,
});
// Pawn `from` makes the care offer of `kind` to pawn `to`, due at once: 'yes', 'no' (or it could not be made) or 'open' (a played pawn
// has yet to answer), read from the state it left
function askCare(st: State, from: number, to: number, kind: string, household: number, why: string | null = null) {
  const r = issue(st, {
    actor: from,
    verb: 'offer',
    target: to,
    args: { basis: 'care', gives: { household, kind, ...(why ? { why } : {}) } },
    source: 'help',
  });
  if (r !== true) return 'no';
  if (st.offers.some((o) => o.basis === 'care' && o.from === from && o.to === to)) return 'open';
  if (kind === 'trust') return trustOf(st, household) ? 'yes' : 'no';
  return st.pawns[kind === 'home' ? from : to].household === household ? 'yes' : 'no';
}
// Household hh's holder goes to kin who hold its farm in trust (goToKin, sim/trust: it asks each kin head in turn, the basis care, kind
// trust): 'yes', 'no' or 'open' (a played head has still to answer)
function askTrust(st: State, hh: Household, why: string, ward: number | null = null) {
  const args = { why, ...(ward !== null ? { ward } : {}) };
  if (issue(st, { actor: hh.holder, verb: 'goToKin', target: hh.id, args, source: 'help' }) !== true) return 'no';
  if (trustOf(st, hh.id)) return 'yes';
  return st.offers.some((o) => o.basis === 'care' && o.from === hh.holder && o.gives.household === hh.id)
    ? 'open'
    : 'no';
}
// Why q may not go into service at all, or null: it must be free to move, unmarried and of serving age.
function unfit(st: State, q: Pawn) {
  if (!free(st, q))
    return !adult(q)
      ? 'under 18'
      : q.retired
        ? 'retired'
        : q.household === null
          ? 'has no home'
          : hasPlot(st, q.id)
            ? 'has a plot coming'
            : isGuardian(st, q.id)
              ? 'keeps a ward'
              : 'holds a farm, or is married to its holder';
  if (spouseOf(st, q.id) !== null) return 'married';
  return q.age > SERVICE.ages[1] || q.age < SERVICE.ages[0]
    ? `service is for those of ${SERVICE.ages[0]} to ${SERVICE.ages[1]}`
    : null;
}
// The working hands q's household keeps without it; -1 when it has no household to leave (dissolved, or q alone in it).
function handsLeft(st: State, q: Pawn) {
  if (q.household === null) throw new Error(`pawn ${q.id} has no household to leave`);
  const from = st.households[q.household];
  return from.dissolved || from.members.length < 2
    ? -1
    : hands(st, from) - (q.age >= AGES.hands[0] && q.age < AGES.hands[1] ? 1 : 0);
}
// Those who would serve now, in demand order: fit (unfit null), and not declining by the player's wish (VB-212).
// One who holds an open offer about its future takes part only in that offer's step (VB-692).
const willServe = (st: State) =>
  st.demand.filter(
    (id) =>
      unfit(st, st.pawns[id]) === null &&
      wishOf(st, id, 'serve') !== false &&
      (st.pawns[id].ask === undefined || st.pawns[id].ask === null),
  );
// The placement every service rule shares (village first, then the nearest village within a day's walk; VB-090, VB-308, VB-290): the
// walking hours between the greens of households a's and b's villages (sim/routes), 0 in one village, or null beyond SERVICE.hours or
// by no route by land. Ranking by it puts the own village first. One table entry.
const reachHours = (st: State, a: Household, b: Household) => {
  const u = farmOf(st, a).village,
    v = farmOf(st, b).village;
  return withinDay(st, u, v, SERVICE.hours) ? hoursBetween(st, u, v) : null;
};
// The whole rations head owes pawn id in goodwill (sim/relations balance), 0 if none: a worker's credit for hours it gave (VB-704)
const owedTo = (st: State, head: number, id: number) => Math.max(0, Math.floor(-balance(st, head, id)));
// The servant for household hh among `available`, or null: one whose household keeps SERVICE.keepHands working hands without it, from
// hh's village first, then the nearest village within SERVICE.hours walking hours; then the one its head owes most in goodwill, whose
// asking for a place is answered by its credit (VB-704); then the household that keeps the most hands, then the oldest.
function servantFor(st: State, hh: Household, available: number[]) {
  let best: Pawn | null = null,
    bs: number[] | null = null;
  for (const id of available) {
    const q = st.pawns[id];
    if (q.household === hh.id) continue;
    if (q.household === null) throw new Error(`pawn ${id} has no household to leave`);
    const left = handsLeft(st, q);
    if (left < SERVICE.keepHands) continue;
    const d = reachHours(st, st.households[q.household], hh);
    if (d === null) continue;
    const s = [d, -owedTo(st, hh.holder, id), -left, q.born];
    if (!bs || before(s, bs)) {
      best = q;
      bs = s;
    }
  }
  return best;
}
// Hands per field: working hands (members of 14 to 59, not retired) over the farm's fields, at least 1 (VB-090).
// A household under SERVICE.short of them is short of hands (sim/places shortOf, VB-694).
const fieldsOf = (st: State, hh: Household) => Math.max(1, farmOf(st, hh).fields.length);
const handsPerField = (st: State, hh: Household) => hands(st, hh) / fieldsOf(st, hh);
// ---- the servant's wage (VB-637; design.md, Marriage, nursing and growth: The portion; Exchange, Obligations) ----
// A household below its floor (its seed and HELP.floorDays of food: what it keeps back from any gift) could not pay a wage.
const belowFloor = (st: State, hh: Household) => Stores.grainOf(hh) < floorOf(st, hh);
const party = (kind: string, id: number) => ({ kind, id });
VB.counter(
  'wagesWeighed',
  'Members of the households weighed for a servant who has served a year, owed its wage at the moving round (sim/service, ' +
    'oweWages; VB-637)',
);
// At the moving round's first step, before its offers are answered: each servant who has served a year (in service with its master
// since the round a year back, pawn.servedSince) is owed SERVICE.wage rations by the household it serves, as an obligation of the kind
// `wage`: the creditor the servant, as a sibling's share names a person, the enforcer the master's village. One obligation a servant a
// year. Then the wages owed are paid (payWages), so that a servant who marries at this round brings its year's wage to the home.
function oweWages(st: State) {
  if (!st.liveHouseholds) throw new Error('st.liveHouseholds is not set');
  for (const hid of st.liveHouseholds) {
    const hh = st.households[hid];
    if (hh.dissolved || hh.farmstead === null) continue;
    VB.count.wagesWeighed += hh.members.length;
    for (const id of hh.members) {
      const p = st.pawns[id];
      if (!p.alive || !p.servant || p.servedSince === null || st.t - p.servedSince < YEAR - (ASK.passes + 1) * DAY)
        continue;
      Obligations.create(st, {
        kind: 'wage',
        debtor: party('household', hh.id),
        creditor: party('pawn', id),
        owes: { rations: SERVICE.wage },
        enforcer: party('village', farmOf(st, hh).village),
      });
      freeDay(st, id); // its contract renewed for the year to come
    }
  }
  payWages(st);
}
// Wages owed are paid from the master's grain above its reserve (the seed and the winter's food, as shares are paid: SHARES), into the
// servant's stake. Paid where it lies: the grain changes owner in the master's store, where the servant lives, so only to one who lives
// there still; what one who has left is owed stays owed. What a dead servant was owed, or a master's household gone, lapses.
function payWages(st: State) {
  for (const [id, list] of Obligations.openShares(st, 'wage')) {
    const p = st.pawns[id];
    if (!p.alive) {
      for (const o of list) Obligations.lapse(st, o.id, 'the one owed has died');
      continue;
    }
    const byHousehold = new Map();
    for (const o of list) {
      if (!byHousehold.has(o.debtor.id)) byHousehold.set(o.debtor.id, []);
      byHousehold.get(o.debtor.id).push(o);
    }
    for (const [debtor, os] of byHousehold) {
      const hh = st.households[debtor];
      if (hh.dissolved) {
        for (const o of os) Obligations.lapse(st, o.id, 'the household that owed it is gone');
        continue;
      }
      if (p.household !== hh.id) continue;
      const owed = os.reduce((n: number, o: Obligation) => n + Obligations.left(o), 0),
        reserve = SHARES.reserveBase + hh.members.length * SHARES.reservePerMember,
        pay = Math.min(owed, Math.max(0, Math.floor(Stores.grainOf(hh) - reserve)));
      if (pay <= 0) continue;
      Obligations.fulfil(
        st,
        os.map((o: Obligation) => o.id),
        pay,
        { kind: 'wage', pawn: id },
        { from: hh, to: p, good: 'grain' },
      );
      const rest = owed - pay;
      personEvent(st, id, 'wage', `Was paid ${pay} rations of wages${rest ? `, ${rest} still owed` : ''}`, {
        n: pay,
        ...atHousehold(st, hh),
      });
    }
  }
}
// The rations of wages pawn id is owed by household hh (or by any household), still to deliver.
const wagesOwed = (st: State, id: number, hh: number | null = null) =>
  Obligations.due(st, party('pawn', id), 'creditor', 'wage')
    .filter((o: Obligation) => hh === null || o.debtor.id === hh)
    .reduce((n: number, o: Obligation) => n + Obligations.left(o), 0);
// The servants whose master owes them more than SERVICE.unpaid years' wages, by id: they leave at the round (they ask for a place
// at it, askPlace; first they go home, unpaidLeave).
function unpaid(st: State) {
  const out = [];
  for (const [id] of Obligations.openShares(st, 'wage')) {
    const p = st.pawns[id];
    if (p.alive && p.servant && p.household !== null && wagesOwed(st, id, p.household) > SERVICE.unpaid * SERVICE.wage)
      out.push(id);
  }
  return out;
}
// The servants of `ids` (unpaid) go home: to the household of a living parent, if it will have them (the move's yes), the reason
// 'home'. Returns those with no home to go to, who ask for a place with another master (askPlace, at the round).
function unpaidLeave(st: State, ids: number[]) {
  const left = [];
  for (const id of ids) {
    const p = st.pawns[id];
    if (p.household === null) throw new Error(`pawn ${id} has no household to go home from`);
    const master = st.households[p.household],
      owed = wagesOwed(st, id, master.id);
    const homes = [p.father, p.mother]
      .filter((q): q is number => q !== null && st.pawns[q].alive && st.pawns[q].household !== null)
      .map((q) => st.pawns[q].household)
      .filter(
        (h, k, all): h is number =>
          h !== null && h !== master.id && !st.households[h].dissolved && all.indexOf(h) === k,
      );
    const text = (h: number) =>
      `Went home to ${farmIn(st, st.households[h])}: ${farmIn(st, master)} owed ${owed} rations of wages`;
    const went = homes.some(
      (h) =>
        issue(st, {
          actor: id,
          verb: 'move',
          target: h,
          args: { reason: 'home', text: text(h) },
          source: 'round',
        }) === true,
    );
    if (!went) left.push(id);
  }
  return left;
}

// ---- taken in before it starves (VB-308; design.md, Households short of people) ----
// A household of at most one grown member, with fields, whose seasonal ask for food fell short (sim/help's shareFood names it, the same
// day) is taken in at once. Kin first: the holder's nearest relative in st.demand (kinship over 0, then the oldest, as a guardian is chosen),
// fit to serve (unfit null: free, unmarried, 18 to 50), whose household is not left short of people without them (it keeps two grown
// members, or holds no fields), from the village or within SERVICE.hours walking hours, moves in as a member with the minor children who live
// with them. Else a servant, as servantFor chooses for this
// household, through the `serve` command. People come to the farm: its owner, holder and fields are unchanged. With nobody to come, its
// people go to kin who hold the farm in trust (trusteeFor, sim/trust; VB-309), else nothing happens. Only a household named searches:
// st.demand once with a kinship memo, then the servants' list, then its kin households.
const grown = (st: State, hh: Household) => hh.members.filter((id) => adult(st.pawns[id])).length;
VB.counter(
  'takeInWeighed',
  'Pawns of st.demand weighed for a household short of people whose ask for food fell short, as kin and then as servants ' +
    '(sim/service, takeIn; VB-308)',
);
function takeIn(st: State, ids: number[]) {
  let available: number[] | null = null;
  for (const id of ids) {
    const hh = st.households[id];
    // a farm held in trust since it was named (careForOrphans the same day: VB-1224) has its people with kin, who work it
    if (hh.dissolved || hh.holder === null || !farmOf(st, hh).fields.length || grown(st, hh) > 1 || trustOf(st, hh.id))
      continue;
    const holder = st.pawns[hh.holder],
      memo = new Map(),
      kin = [];
    VB.count.takeInWeighed += st.demand.length;
    for (const qid of st.demand) {
      const q = st.pawns[qid];
      if (q.household === null || q.household === hh.id || unfit(st, q) !== null) continue;
      const k = kinship(st, holder.id, qid, memo);
      if (k <= 0) continue;
      const from = st.households[q.household];
      if (from.dissolved || (grown(st, from) - 1 < 2 && farmOf(st, from).fields.length)) continue;
      if (reachHours(st, from, hh) === null) continue;
      kin.push([k, q.born, qid]);
    }
    // the holder asks each in turn (the basis care, due at once: VB-695), nearest kin first, then the oldest
    kin.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
    let r = 'no';
    for (const [, , qid] of kin) if ((r = askCare(st, holder.id, qid, 'join', hh.id)) !== 'no') break;
    if (r === 'no') {
      if (!available) available = willServe(st);
      VB.count.takeInWeighed += available.length;
      const s = servantFor(st, hh, available);
      if (s && offerPlace(st, hh.holder, s.id, hh.id)) available = available.filter((x) => x !== s.id);
      else if (askTrust(st, hh, 'was short of food and hands, with nobody to come') === 'no') continue;
    }
    refreshRoles(st);
    st.visualDirty = true;
  }
}
export {
  SERVICE,
  careForOrphans,
  serve,
  reachHours,
  takeIn,
  hands,
  handsPerField,
  unfit,
  handsLeft,
  oweWages,
  payWages,
  wagesOwed,
  unpaid,
  unpaidLeave,
};
