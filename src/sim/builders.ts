// @sys sim/builders [agency]: who a head hires for the open step of its own project (VB-2225; design.md section 7, Grain buys hours): the
import type { State, Household } from '../types.ts';
import * as VB from '../vb.ts';
import { BUILD, DAY, WORK } from './rules.ts';
import { landRate } from './crops.ts';
import { KINDS, isOpen } from './kinds.ts';
import { doneOf } from './work.ts';
import * as Skills from './skills.ts';
import * as Stores from './stores.ts';
import * as Spare from './spare.ts';
import * as Projects from './projects.ts';
import * as Hands from './hands.ts';
import { unplanned, notLivingWhy } from './records.ts';
import { register } from './commands.ts';
import { atLeast } from './ages.ts';
import { yearlyRations } from './fieldplans.ts';
import { hoursBetween } from './villagehours.ts';
import { hourWorth } from './levies.ts';
import { dealsWith } from './asks.ts';
// hand whose work an hour is worth most over its wage and its walk, in the villages its household deals with. Skill is speed only: what is
// built has no grade (Kim, 21 Dec 2026). The purse, the wage and the day's lending are sim/hands'.

VB.counter(
  'buildersWeighed',
  'Hands weighed by a head hiring for its project, at the morning allotment (sim/builders, VB-2225)',
);
VB.counter('handsHiredAfar', "Hands hired for a project from another village than the hirer's (sim/builders, VB-2225)");
// The speed pawn id works a step of craft `craft` at, as its skill makes it (1 for a step of no craft: every hand alike)
const speedAt = (st: State, id: number, craft: string | undefined) =>
  craft ? Skills.craftRate(Skills.level(st, id, craft)) : 1;
// The speed of household hh's own best grown hand at the craft
function ownSpeed(st: State, hh: Household, craft: string | undefined) {
  let best = 0;
  for (const id of hh.members) if (atLeast(st, st.pawns[id], 'youth')) best = Math.max(best, speedAt(st, id, craft));
  return best || speedAt(st, hh.holder!, craft);
}
type Hand = { id: number; hours: number; rate: number; gain: number };
// The households whose hands household hh could hire today, in the villages it deals with (sim/asks), each with the hours of the walk there
// and back and `left`, the hours of the working day the walk leaves
function* neighbours(st: State, hh: Household) {
  const home = st.farmsteads[hh.farmstead!].village,
    day = Math.max(0, WORK[1] - Math.max(WORK[0], st.t % DAY));
  for (const v of dealsWith(st, hh)) {
    const walk = 2 * hoursBetween(st, home, v, 'land'),
      left = day - walk;
    if (left < Hands.HANDS.least) continue;
    for (const fid of st.villages[v].farmsteads) {
      const hid = st.farmsteads[fid].household,
        o = hid === null ? null : st.households[hid];
      if (o && o !== hh && !o.dissolved) yield { o, walk, left };
    }
  }
}
// The hands household hh could hire today for a step of craft `craft`, best first: by what an hour of the day hired brings it, the work
// done (in hours of its own best hand, each worth an hour of land work) less the wage, over the hours worked and walked. The hand must gain
// too: its wage beats its other work over the same hours, the walk among them. Those who work for grain as such (the landless, the
// poor, the savers) reckon the customary wage as their other work; anyone else is asked only where it works faster than the hirer's own.
// One who works faster than the hirer's own may leave the work of its day at home for it (Kim, 22 Dec 2026): it then reckons its other work
// at what an hour is worth to its household (sim/levies hourWorth), the land's in a season short of hands.
// `work`: the hours there are to do, which no hand is hired beyond, but for the least a hand is hired for (else the last hours of a work
// only a hired hand can do would never be done); `least`: the level at the craft the step asks for.
function handsFor(st: State, hh: Household, craft: string | undefined, work = Infinity, least = 0) {
  const own = ownSpeed(st, hh, craft),
    demand = new Set(st.demand || []),
    out: Hand[] = [];
  for (const { o, walk, left } of neighbours(st, hh)) {
    const poor = o.farmstead !== null && Stores.grainOf(o) < yearlyRations(st, o);
    const spare = new Map(Hands.spareOf(st, o));
    for (const [id, whole] of Hands.spareOf(st, o, true)) {
      if (least && craft && Skills.level(st, id, craft) < least) continue;
      const done = speedAt(st, id, craft) / own,
        free = spare.get(id) ?? 0,
        leaves = done > 1 && whole > free; // its day's work at home left to the others there
      if (!leaves && !free) continue;
      VB.count.buildersWeighed++;
      const hours = hoursFor(Math.min((leaves ? whole : free) - walk, left), work),
        forGrain = poor || (demand.has(id) && o.holder !== id) || Hands.saver(st, id);
      if (hours < Hands.HANDS.least || (!forGrain && done <= 1)) continue;
      const other = forGrain && !leaves ? Hands.CUSTOM : hourWorth(st, o),
        rate = Hands.projectRate(st, hh, done, other);
      if (rate * hours < other * (hours + walk) || ((!forGrain || leaves) && rate <= other)) continue;
      out.push({ id, hours, rate, gain: ((landRate() * done - rate) * hours) / (hours + walk) });
    }
  }
  return out.sort((x, y) => y.gain - x.gain || y.hours - x.hours || x.id - y.id);
}
// What there is to do on household hh's own project today (Projects.hiresFor): the first job a hand could take up now, its open step's or a trip for
// its timber, and the hours left in all of them; null while the step waits for what no hand can bring (dry weather, thatch)
function workOn(st: State, hh: Household) {
  let kind: string | null = null,
    hours = 0;
  for (const j of st.jobsBy.get(`household:${hh.id}`) || []) {
    if (!Projects.servesOwn(st, j) || !isOpen(st, j)) continue;
    kind ??= j.kind;
    const all = j.hours ?? KINDS[j.kind].hours;
    hours += all - doneOf(st, j);
  }
  const own = Projects.hiresFor(st, hh.id);
  if (kind === 'timber' && own) hours += Projects.workStep(own.steps[own.open]).hours; // the step itself, once its timber is there
  return kind === null ? null : { kind, craft: KINDS[kind].craft, least: KINDS[kind].least, hours };
}
// What household hh would hire for today on its own project (Projects.hiresFor): the work there is to do (workOn), the hands it still takes, at
// most HIRE.most (a great house's: BUILD.greatHouse.hands), and the rations it has for their wages, those promised already taken off; or null
// when it hires nobody. A head planned by its controller hires while it has said to (the verb hireBuilders). Read by its own morning's hire and
// by one who looks for work (sim/notices).
function offer(st: State, hh: Household) {
  if (hh.holder === null || hh.farmstead === null || (unplanned(st, hh.holder) && !hh.hiring)) return null;
  const great = ['greathouse', 'decoration'].includes(Projects.hiresFor(st, hh.id)?.what ?? ''), // more hands, and more grain kept back (sim/greathouse)
    had = Hands.promised(st, hh, 'project'),
    most = (great ? BUILD.greatHouse.hands : Hands.HIRE.most) - had.taken,
    spare = Spare.spare(st, hh, great ? 'show' : 'hire') - had.wage;
  if (most <= 0 || spare < Hands.projectWage(Hands.HANDS.least, Hands.CUSTOM)) return null;
  const todo = workOn(st, hh);
  if (!todo) return null;
  const hours = todo.hours - had.left.reduce((n, [, h]) => n + h, 0);
  return hours > 0 ? { ...todo, hours, most, spare } : null;
}
// The hours a hand with `free` of them for it is hired for, `work` hours there to do (see handsFor)
const hoursFor = (free: number, work: number) => Math.floor(Math.min(free, Math.max(work, Hands.HANDS.least)));
// The head of household hh, at the morning's allotment, hires hands for the open step of its own project while it has grain to spare for
// their wages (Kim, 13 Dec 2026: grain buys hours).
function hire(st: State, hh: Household) {
  const O = offer(st, hh);
  if (!O) return;
  let { spare, hours: rest } = O; // what the hands hired so far leave to do: the next is sought for that
  for (let n = 0; n < O.most; n++) {
    const hand = handsFor(st, hh, O.craft, rest, O.least).find((h) => Hands.projectWage(h.hours, h.rate) <= spare);
    if (!hand) return;
    const { id, hours, rate } = hand;
    Hands.hireFor(st, hh, 'project', id, hours, rate);
    if (
      st.farmsteads[st.households[st.pawns[id].household!].farmstead!].village !== st.farmsteads[hh.farmstead!].village
    )
      VB.count.handsHiredAfar++;
    spare -= Hands.projectWage(hours, rate);
    rest -= hours;
    if (rest <= 0) return;
  }
}
// ---- the verb: a head says whether hands are hired for its buildings ----
declare module '../types.ts' {
  interface Household {
    hiring?: boolean;
  }
  interface VerbArgs {
    hireBuilders: { on: boolean };
  }
}
// @state household.hiring: true while its head has said that hands are hired each morning for what the household builds (the verb
//   hireBuilders; Proposed, Kim 27 Dec 2026 asked that a player can hire); absent otherwise. Read only for a head planned by its
//   controller: any other hires by its own rule (hire). Written only here.
// @notstock household.hiring: a choice
register('hireBuilders', {
  name: 'Hire hands to build',
  does: 'Say whether neighbours are hired each morning for the building under way.',
  check: (st: State, c) => {
    const why = notLivingWhy(st, c.actor);
    if (why) return why;
    const hh = st.households[c.target];
    if (!hh || hh.dissolved || hh.holder !== c.actor) return 'only the head of the household hires for it';
    return typeof c.args?.on === 'boolean' ? null : 'say whether to hire (on)';
  },
  run: (st: State, c) => {
    st.households[c.target].hiring = c.args.on || undefined;
  },
});
export { hire, handsFor, neighbours, speedAt, ownSpeed, offer, hoursFor };
