// @sys sim/drinking [agency]: the verb `drink` (VB-1585; design.md, Water by the site, The thirsty pawn): a pawn walks to the nearest source it
import type { State, Job, Pawn } from '../types.ts';
import * as VB from '../vb.ts';
import * as Hand from './hand.ts';
import { FRESH, FRESHES } from '../world/water.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { WORK, cal } from './rules.ts';
import * as M_sim_roles from './roles.ts';
import { on } from './events.ts';
import { register, issue } from './commands.ts';
import * as Due from './due.ts';
import * as Water from './water.ts';
import { log, age, commanded, villageOf, fullName } from './records.ts';
import * as Thirst from './thirst.ts';
import * as Building from './building.ts';
import { KINDS, isOpen } from './kinds.ts';
import { unbound, tileHere, travelling, stayOf } from './pose.ts';
import { holds } from './assignments.ts';
import { free, start, release, freeHands, dropJob, noWay } from './agents.ts';
import { workCommand } from './fit.ts';
import { post } from './jobs.ts';
import { atLeast } from './ages.ts';
// may draw at and drinks, and where its household's water is not in takes the household's fetch from there; and the pawns that ended a
// day without a drink, held due (st.thirstDue) until THIRST.leave hours without one, when each leaves whatever it does to drink

// A thirsty pawn held due (sim/drinking, @state st.thirstDue): due at `at`; `home` one that drank outside the working day and goes in.
export interface ThirstDue {
  pawn: number;
  at: number;
  home?: boolean;
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/drinking', {
  thirst: { keep: 'short' }, // a pawn that left what it did to drink, THIRST.leave hours without one (VB-1585)
});

const EVENING = M_sim_roles.MATCH.day.evening;

const { boothFetch } = Building;

const { THIRST } = Thirst;
const NONE = { tile: -1, cls: FRESH.NONE, walk: 0 };
// The farm pawn p lives on, when it is at home there: its household's own farm; else null (away, or of no farm).
function homeFarm(st: State, p: Pawn) {
  const hh = p.household === null ? null : st.households[p.household],
    f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  return f && hh && f.household === hh.id && st.agents[p.id].away === undefined ? f : null;
}
// The booth pawn p sleeps in, away from home (its stay's roof, sim/journeys), or null.
function boothOf(st: State, p: Pawn) {
  const s = st.agents[p.id].away === undefined ? null : stayOf(st, p.id);
  return s && s.roof === 'booth' && s.bed !== null ? Building.boothAt(st, s.bed) : null;
}
// Where pawn p goes to drink: {tile, cls, walk}, tile -1 when no source is in reach. At home, its farm's source (sim/water: found
// already, so nothing is searched); one that sleeps in a booth, the booth's source, found once (sim/building, VB-1601); away at a bed
// under the open sky or of no farm, the nearest source it may draw at by one search outward from where it stands (the site's source;
// a well only its own village's).
function sourceFor(st: State, p: Pawn) {
  const f = homeFarm(st, p);
  if (f) return f.water || Water.source(st.w, f.house, st.villages[f.village]); // before its first morning: searched, not kept
  const b = boothOf(st, p);
  if (b) return Building.boothSource(st, b);
  const at = tileHere(st, st.agents[p.id]),
    hh = p.household === null ? null : st.households[p.household],
    v = hh && hh.farmstead !== null ? st.villages[villageOf(st, p)] : null;
  return at >= 0 && !st.w.water[at] ? Water.source(st.w, at, v) : NONE;
}
// drink: the pawn leaves what it has in hand, walks to its source and drinks (the job kind `drink`, sim/thirst, posted for it alone
// on the tile it draws at); any pawn's, and the played pawn's. Refused for one on the road (water on a journey is Open), a child
// under 7 or one ill in bed (given their drink at home), and where no source is in reach
// or no way leads to it. Pending while the pawn holds the drink.
const keyOf = (id: number) => `drink:p${id}`;
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    drink: Record<string, any>;
  }
}
register('drink', {
  name: 'Drink',
  does: 'Go to the nearest fresh water and drink.',
  check: (st: State, c) => {
    const why = free(st, c.actor);
    if (why) return why;
    const p = st.pawns[c.actor];
    if (!Thirst.goes(st, p))
      return !atLeast(st, p, 'child')
        ? `pawn ${c.actor} is too young to go for its drink`
        : `pawn ${c.actor} is ill in bed`;
    const tile = sourceFor(st, p).tile;
    if (tile < 0) return `no source of fresh water within ${Water.WATER.search} hours' walk of pawn ${c.actor}`;
    // its farm's source is found from the house, and it may stand where no way leads there (the ice gone)
    return noWay(st, st.agents[c.actor], tile) ? 'no way there' : null;
  },
  run: (st: State, c) => {
    const a = st.agents[c.actor],
      s = sourceFor(st, st.pawns[c.actor]),
      key = keyOf(c.actor);
    release(st, a);
    const old = st.jobs.get(key); // a drink it was called from: taken down, and posted where its source is now
    if (old) {
      if (old.claims.length) freeHands(st, old, -1);
      dropJob(st, old);
    }
    const j = post(st, key, 'drink', { type: 'pawn', id: c.actor }, s.tile, {
      pawn: c.actor,
      cls: s.cls,
      ...(s.cls === FRESH.MARSH ? { poor: true } : {}),
    });
    start(st, a, j);
    a.basis = 'self';
    return { slot: 'full', key, n: a.assigned.full };
  },
  active: (st: State, c, ref) => holds(st.agents[c.actor], ref),
});
// ---- the thirsty pawn: due at THIRST.leave ----
// @state st.thirstDue: absent until a pawn first ends a day without a drink, then [{pawn, at}, ...] in the order of `at`: the pawns
//   that ended a day thirsty and go for their own drink, each due at the hour it has been THIRST.leave hours without one (at once
//   when that is past), and {pawn, at, home: true}: one that drank outside the working day and goes in at the next step. An entry is
//   taken when due, and none is made again before the pawn's next dry day's end (sim/drinking)
const atOf = (e: ThirstDue) => e.at;
const hold = (st: State, e: ThirstDue) => Due.append(st.thirstDue || (st.thirstDue = []), e, e.at, atOf, st);
on('thirsty', 'sim/drinking', (st: State, id: number) => {
  if (st.thirstDue && st.thirstDue.some((e) => e.pawn === id && !e.home)) return;
  hold(st, { pawn: id, at: Math.max(st.t, st.pawns[id].drank + THIRST.leave) });
});
// The pawn has drunk at a source (sim/thirst, the kind's `done`, within the job's completion): where its household's water is not
// in and its fetch stands open at this source (or is not posted at this hour of the day, when it is posted here as the kind's own
// rule posts it), the pawn takes the fetch from there: the walk it made is the fetch's first half; and so the fetch of the booth it
// sleeps in, to the booth. Else, outside the working day,
// it goes in at the next step.
on('drank', 'sim/drinking', (st: State, j: Job) => {
  if (j.pawn === undefined) throw new Error(`drank: a drink job with no pawn, at tile ${j.site}`);
  const p = st.pawns[j.pawn],
    f = homeFarm(st, p),
    c = cal(st.t);
  if (f) {
    if (f.household === null) throw new Error(`drank: farm ${f.id} with no household`);
    const hh = st.households[f.household],
      s = Water.sourceOf(st, f);
    if (hh.waterDay !== c.day && s.tile === j.site && c.hour < EVENING) {
      // of a large household's trips one still open here, else the day's first
      const open = [...(st.jobsBy.get(`household:${hh.id}`) ?? [])].find(
          (x) => x.kind === 'water' && x.site === s.tile && isOpen(st, x),
        ),
        key = open ? open.key : `water:h${hh.id}:${c.day}`,
        fetch =
          open ||
          st.jobs.get(key) ||
          post(st, key, 'water', { type: 'household', id: hh.id }, s.tile, {
            farm: f,
            ...(s.cls === FRESH.MARSH ? { poor: true } : {}),
          });
      if (isOpen(st, fetch) && issue(st, workCommand(p.id, key, 'pawn')) === true) return;
    }
  }
  // one that sleeps in a booth whose water is not in takes the booth's fetch from its source in the same way (VB-1601)
  const b = f ? null : boothOf(st, p),
    bj = b && boothFetch(st, b, c);
  if (bj && bj[1] === j.site) {
    const [key, site, extra, kind, owner] = bj,
      fetch = st.jobs.get(key) || post(st, key, kind, owner, site, extra);
    if (isOpen(st, fetch) && issue(st, workCommand(p.id, key, 'pawn')) === true) return;
  }
  if (c.hour >= WORK[1] || c.hour < WORK[0]) hold(st, { pawn: p.id, at: st.t, home: true });
});
VB.counter(
  'thirstDue',
  'Entries of the thirsty pawns taken when due: a pawn that ended a day without a drink, at 36 hours without one, and one that ' +
    'drank at night and goes in (sim/drinking; VB-1585)',
);
// The step's entries due (sim/clock, only while any is held). A thirsty pawn still THIRST.leave hours without a drink leaves
// whatever it does, a task rank never interrupts as well, and goes to drink (the verb, which names why not: then it waits for its
// next day's end). One carrying a load home, at an occasion or under the player's command is asked again in an hour.
function step(st: State) {
  if (!st.thirstDue) return; // sim/clock asks only when some pawn is held due
  for (const e of Due.take(st.thirstDue, st.t, atOf, st)) {
    VB.count.thirstDue++;
    const p = st.pawns[e.pawn],
      a = st.agents[e.pawn];
    if (p.died !== null) continue;
    if (e.home) {
      if (!a.job && !a.path && !a.inside && unbound(a) && a.away === undefined && a.occasion === null)
        issue(st, { actor: p.id, verb: 'goHome', source: 'pawn' });
      continue;
    }
    if (Thirst.thirst(st, p) < THIRST.leave || !Thirst.goes(st, p) || travelling(a)) continue;
    if (Hand.held(a) > 0 || a.occasion !== null || commanded(st, p.id)) {
      hold(st, { pawn: p.id, at: st.t + 1 });
      continue;
    }
    // on its way to drink already, or to draw its household's water, where it drinks (sim/chores)
    if (a.job && (a.job.kind === 'drink' || a.job.kind === 'water' || a.job.kind === 'boothwater')) continue;
    const left = a.job ? a.job.kind : null,
      src = sourceFor(st, p); // the source it goes to: read before, as one at its source drinks at once and holds no task after
    if (issue(st, { actor: p.id, verb: 'drink', source: 'pawn' }) !== true) continue;
    const hh = p.household === null ? null : st.households[p.household],
      f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
    log(
      st,
      `${fullName(p)}${f ? ` of ${f.name}` : ''}, ${Math.floor(Thirst.thirst(st, p))} hours without a drink, ${
        left ? `left ${KINDS[left].name.toLowerCase()}` : 'went'
      } to drink at ${FRESHES[src.cls].name}.`,
      {
        kind: 'thirst',
        pawn: p.id,
        tile: src.tile,
        ...(left ? { reason: left } : {}),
        ...(f && hh ? { household: hh.id, farm: f.id, village: f.village } : {}),
      },
    );
  }
}
export { sourceFor, step };
