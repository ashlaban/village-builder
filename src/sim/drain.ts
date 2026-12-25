// @sys sim/drain [material]: draining a wet field (VB-721): the head's estimate of a ditch's gain against its hours, the making `drain` it begins
import type { Field, State, Household, Job, Farmstead, ProjectPlan } from '../types.ts';
import type { GoalKind, GoalStep } from './kinds.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SEASON_DAYS, SPEED } from './rules.ts';
import { wetLoss } from './crops.ts';
import { hexSteps } from './hex.ts';
import { log, atFarm } from './records.ts';
import * as Projects from './projects.ts';
import { declareMaking } from './makings.ts';
import { siteTerms } from './fieldplans.ts';
import { DITCH, ditchOf, ditchDug } from './soil.ts';
import { onField } from './fieldwork.ts';
import { kind, jobs, goals } from './tasks.ts';
// through the verb project, and the ditching, dug by the household's hands at the field
// Design: design.md, Goods and the farming year (Yield over time); docs/review-yields.md, 2.5. A field's wetness is its tile's moisture
// (sim/crops' wetLoss, slice 10's plan VB-190, 5.1); its ditch takes away a share of the loss and silts (sim/soil's DITCH, ditchOf). A
// head, played or not, may ditch a wet field of its own farm; one not played weighs it once a year after the harvest, by its own
// estimate of the gain against the hours (principle "The future is someone's estimate"), as it weighs a new field's site (sim/fieldplans' siteScore). A
// silted ditch is
// dug again for the share silted, so drainage is kept by work, as tilth is by dung.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/drain', {
  drained: {}, // a household's wet field ditched (VB-721)
});

// The head's reckoning of a field's site (sim/fieldplans' siteTerms), and the args a drain begins with ({field}: the field's id).
type SiteTerms = ReturnType<typeof siteTerms>;
type DrainArgs = { field?: number };
// @tunable DRAIN: the head's reckoning of a ditch (VB-721). `again`: a ditch is dug again only once it has silted below this share of
// its work (a ditch silting over DITCH.years 12.5, after some five years: "cleared every few years"); `day`: a day's work at the ditch, in hours, for the
// walks out and back the head counts; `from`: the day of the year from which a head weighs it, after the harvest is in (autumn's middle).
const DRAIN = { again: 0.6, day: 8, from: 2 * SEASON_DAYS + SEASON_DAYS / 2 };
// Hours of ditching field fd now: the share of a new ditch's work its ditch has silted.
const ditchHours = (st: State, fd: Field) => DITCH.hours * (1 - ditchOf(st, fd));
// The head's estimate for field fd of farm f (principle "The future is someone's estimate"): rations a year the ditch would win back, over half
// the DITCH.years it silts over (the mean of its silting line), as the head
// reckons it lasts, for each hour it costs (its digging, and the walks out and back a day's work), in the unit of siteScore (rations for
// an hour). The crop is the reference crop (barley) on the field's fertility and soil; the head knows its ground's wetness. Allocates
// nothing.
function drainScore(st: State, f: Farmstead, fd: Field, k: SiteTerms) {
  const loss = wetLoss(st.w, fd.tile),
    d = ditchOf(st, fd);
  if (loss <= 0) return 0;
  const gain = k.grain * fd.inherent * fd.nutrients * loss * DITCH.share * (1 - d) * (DITCH.years / 2),
    hours = ditchHours(st, fd);
  return gain / (hours + (hours / DRAIN.day) * ((2 * hexSteps(st.w, f.house, fd.tile)) / SPEED));
}
// The bar a ditch must clear: what an hour of the reference crop's own work gives on a dry field (rations for an hour), so a head
// ditches when the hours win back more than tilling them would.
const bar = (k: SiteTerms) => (k.grain * k.start) / k.work;
// Why field `id` of farm f may not be ditched now, or null: the farm's, on wet ground, its ditch silted below DRAIN.again.
function fieldWhy(st: State, f: Farmstead, id: number) {
  const fd = f.fields.find((x) => x.id === id);
  if (!fd) return `${f.name} has no field ${id}`;
  if (wetLoss(st.w, fd.tile) <= 0) return 'the field is not wet';
  return ditchOf(st, fd) >= DRAIN.again ? 'its ditches are still sound' : null;
}
VB.counter(
  'drainAsk',
  "Fields read by a head's yearly look at ditching a wet field, once a year a farm after the harvest (sim/drain bestField, VB-721)",
);
// The field of farm f the head would ditch: the best score above the bar, or null.
function bestField(st: State, f: Farmstead) {
  const k = siteTerms(),
    floor = bar(k);
  let best = null,
    bs = floor;
  for (const fd of f.fields) {
    VB.count.drainAsk++;
    if (wetLoss(st.w, fd.tile) <= 0 || ditchOf(st, fd) >= DRAIN.again) continue;
    const s = drainScore(st, f, fd, k);
    if (s > bs) {
      bs = s;
      best = fd;
    }
  }
  return best;
}
// The field named (args.field, its id), or with none named the head's pick: the best worth its hours (bestField), else the wettest whose
// ditch is silted below DRAIN.again (the player's order to ditch, against the head's own sum), else -1.
function fieldFor(st: State, f: Farmstead, args: DrainArgs | undefined) {
  if (args && args.field !== undefined && Number.isInteger(args.field)) return args.field;
  const best = bestField(st, f);
  if (best) return best.id;
  let id = -1,
    most = 0;
  for (const fd of f.fields) {
    const loss = wetLoss(st.w, fd.tile);
    if (loss > most && ditchOf(st, fd) < DRAIN.again) {
      most = loss;
      id = fd.id;
    }
  }
  return id;
}
// Ditching a field, a making the head begins through the verb project (sim/plans; args {field}: the field's id, or none for the head's
// pick, fieldFor): a large project, on its own farm's wet field, beside any other (VB-1668); the head's own look begins one only with
// no large project under way, its prudence.
declareMaking('drain', {
  name: 'ditch',
  why: (st: State, hh: Household, f: Farmstead, args: DrainArgs | undefined) => {
    const id = fieldFor(st, f, args);
    if (id < 0 && !(args && Number.isInteger(args.field))) return `${f.name} has no wet field to ditch`;
    // one ditching a field: a second on another goes beside it (VB-1668)
    if (Projects.projectsOf(st, 'household', hh.id).some((p: ProjectPlan) => p.what === 'drain' && p.field === id))
      return `the field ${id} is being ditched`;
    return fieldWhy(st, f, id);
  },
  begin: (st: State, hh: Household, f: Farmstead, args: DrainArgs | undefined) => {
    const id = fieldFor(st, f, args),
      fd = f.fields.find((x) => x.id === id);
    if (!fd) throw new Error(`${f.name} has no field ${id} to ditch`);
    return { field: fd.id, steps: [{ kind: 'ditch', place: fd.tile, hours: ditchHours(st, fd) }] };
  },
  look: {
    from: DRAIN.from,
    want: (st: State, hh: Household, f: Farmstead) => {
      if (Projects.ownOf(st, hh.id)) return null; // the head's prudence: its own look waits for no large project under way
      const fd = bestField(st, f);
      return fd ? { field: fd.id } : null;
    },
  },
});
// The ditches dug: the field's ditch is new; the plan is finished (sim/plans).
function dug(st: State, j: Job, hh: Household, plan: ProjectPlan) {
  const f = st.farmsteads[hh.farmstead],
    fd = f && f.fields.find((x) => x.id === plan.field);
  if (!fd) return;
  ditchDug(st, fd);
  st.farmDirty.add(f.id);
  log(st, `${f.name} has ditched a wet field.`, { kind: 'drained', ...atFarm(f) });
}
// ---- the job kind (sim/kinds registers it; its fields are described there) ----
const KINDS = {
  ditch: kind({
    words: {
      verb: 'Ditching a wet field',
      go: 'Going to ditch a field',
      name: 'Ditch a wet field',
      label: 'Ditch',
    },
    where: {
      at: ['field'],
      needs: [],
      gives: ['field'],
      anim: 'hoe',
      field: true,
      spot: onField,
    },
    work: {
      hours: DITCH.hours,
      hands: Infinity,
      type: 'tilling',
      project: true,
    },
    ends: {
      done: (st: State, j: Job, hh: Household) => Projects.stepEnds(st, j, hh, dug),
    },
  }),
};
// ---- the goal (Kim, 12 Dec: a Ditch act on a wet field's ring, only on wet ground): ditching a field as a task of the plan ----
// At a tile of the household's own farm under a field on wet ground: the drain making on that field, begun by the head's verb project
// when the plan comes to it (the goal's act), its ditching step then worked as any project's (sim/kinds goalSteps reads `plan`). Met
// when the field's ditch is sound (DRAIN.again); left when the field is gone or not wet.
type Where = { f: Farmstead; fd: Field; tile: number; hid: number; plan?: ProjectPlan };
const drainOf = (st: State, hid: number, fd: Field) =>
  Projects.projectsOf(st, 'household', hid).find((p: ProjectPlan) => p.what === 'drain' && p.field === fd.id);
const drainGoal: GoalKind = {
  noun: 'ditch',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Ditch a wet field',
    short: 'Ditch',
    icon: 'act:hoe',
    offer: 'Ditch this field',
    done: 'the field ditched against the wet',
  },
  mark: null,
  kinds: ['ditch'],
  which: ['ditched', 'gone'],
  at: (st: State, hid: number, tile: number): Where | null => {
    const hh = st.households[hid],
      f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null,
      fd = f && f.fields.find((x) => x.tile === tile);
    if (!f || !fd || wetLoss(st.w, tile) <= 0) return null;
    const plan = drainOf(st, hid, fd);
    return plan ? { f, fd, tile, hid, plan } : { f, fd, tile, hid };
  },
  none: (tile: number) => `no field of the farm on wet ground stands at ${tile}`,
  why: (st: State, where: Where) => (where.plan ? null : fieldWhy(st, where.f, where.fd.id)),
  // before the making is begun, its one step as the head reckons it; once begun, the making's own (goalSteps)
  steps: (st: State, _hid: number, where: Where): GoalStep[] =>
    where.plan || ditchOf(st, where.fd) >= DRAIN.again
      ? []
      : [{ kind: 'ditch', hours: ditchHours(st, where.fd), n: 1, from: -Infinity }],
  gone: (st: State, where: Where) => (ditchOf(st, where.fd) >= DRAIN.again ? 'ditched' : null),
  deadline: () => null,
  // the head begins the making on this field, when the plan comes to it and it is not begun
  act: (st: State, _id: number, where: Where) => {
    const hh = st.households[where.hid];
    return where.plan || ditchOf(st, where.fd) >= DRAIN.again || hh.holder === null
      ? null
      : {
          actor: hh.holder,
          verb: 'project',
          target: hh.id,
          args: { what: 'drain', field: where.fd.id },
          source: 'player',
        };
  },
};
goals('sim/drain', { drain: [drainGoal, 2110] });
jobs('sim/drain', KINDS, { ditch: 710 });
export { DRAIN, KINDS, drainScore, bar as drainBar, bestField, fieldWhy, ditchHours };
