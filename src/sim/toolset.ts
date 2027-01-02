// @sys sim/toolset [material]: a farm's separate tools (ploughshare, spade, sickle, scythe, axe): each worn by its own work and slowing only it
import type { State, Household, Job, Task } from '../types.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import * as Whet from './whetstone.ts';
import * as Workmanship from './workmanship.ts';
import { YEAR, HERD } from './rules.ts';
import { tillShare } from './crops.ts';
declare module '../types.ts' {
  interface Household {
    tools?: Partial<Record<Tool, ToolInUse>>;
    spareTools?: Partial<Record<Tool, number[]>>;
    toolHours?: ToolHours;
    mending?: ToolsAway;
  }
}
// Worn tools slow the work they are for and never bar it: with no iron one a household works with a wooden one. sim/ironwork mends and
// forges them.
// Design: design.md, Goods, production and animals (Tools: separate, Decided, Kim, 24 Dec 2026; which five and the numbers Proposed, VB-2243).

// @tunable TOOLSET (VB-2243; Proposed, for the tuning run): the five tools: kinds, the job kinds each serves (ploughing with the ard,
//   the hand that drives the team; breaking new ground and tilling by hand; reaping; mowing; felling for a plot, firewood and timber;
//   sowing and hauling are done by hand and basket, and wear nothing);
//   part, its share of the iron and the smith's work the five take together (sim/ironwork TOOLS, whose numbers are the five's), by the
//   weight of iron in each, their sum 1; wear, what an hour of its work wears it, times WEAR.hour (Proposed, 2 Jan 2027: a field takes the
//   spade 120 hours, the ard 24, and wears either as much).
const TOOLSET = Object.freeze({
  ploughshare: Object.freeze({ kinds: Object.freeze(['plow']), part: 0.3, wear: 5 / 3 }),
  spade: Object.freeze({ kinds: Object.freeze(['break', 'plow']), part: 0.2, wear: 1 / 3 }),
  sickle: Object.freeze({ kinds: Object.freeze(['reap']), part: 0.1, wear: 1 }),
  scythe: Object.freeze({ kinds: Object.freeze(['mow']), part: 0.2, wear: 1 }),
  axe: Object.freeze({ kinds: Object.freeze(['fell', 'wood', 'timber']), part: 0.2, wear: 1 }),
});
type Tool = keyof typeof TOOLSET;
const KIT = Object.freeze(Object.keys(TOOLSET)) as readonly Tool[];
// @tunable WEAR (VB-701, VB-2243; Proposed): hour, the condition an hour of its own work takes of a tool (a tenth in some 22 hours; at a
//   farm's 230 hours of tooled work a year, the iron the one set took: docs/tuning.md); share, the part of a hand's rate at that work its
//   tool gives, by its condition (at 0 the work goes at 1 - share: a wooden spade still digs); wooden, the condition a tool without
//   iron is kept at (VB-121; Kim, 11 Nov: wooden spades and ards, mended from the household's own wood; for the axe, which wood does not
//   make, an old blunt one, Proposed).
const WEAR = Object.freeze({ hour: 0.0045, share: 0.15, wooden: 0.5 });
type ToolInUse = { at: number; grade?: number; forged?: number };
/** The tools of a household taken to a smithy (VB-2247): the smithy's farm; which; the game hour they were laid there (null: on the road,
 *  there or back); the blooms left of what was brought with them; what is owed for the work so far, in rations; and whether one is on
 *  the way for them (the smith then works them no more) */
export interface ToolsAway {
  forge: number;
  tools: Tool[];
  lies: number | null;
  iron: number;
  due: number;
  called: boolean;
}
type ToolHours = [year: number, now: Partial<Record<Tool, number>>, last: Partial<Record<Tool, number>>];
// Each tool a good of the store, of its own kind, kept by grade (sim/stores GRADED): the spare ones, ordered
// of a smith and traded as pots are (sim/ironwork; VB-2244); the one in use is household.tools'
for (const tool of KIT)
  Goods.declareGood({
    id: 'tool/' + tool,
    kind: 'tool',
    whole: true,
    class: 'wares',
    unit: tool,
    quantum: 1,
    lump: 'tool',
    rations: 0,
    weight: 1,
    perish: null,
    keeping: true,
    material: 'metal',
  });
const goodOf = (tool: Tool) => 'tool/' + tool;
// The tool of a kind of work in a hand: a field is tilled with the spade, but by the hand that drives the team (toolOf), with the ploughshare
// of the ard.
const TOOL_OF: Record<string, Tool> = {};
for (const tool of KIT) for (const kind of TOOLSET[tool].kinds) if (tool !== 'ploughshare') TOOL_OF[kind] = tool;
Object.freeze(TOOL_OF);
const toolOf = (kind: string, driven = false): Tool | undefined =>
  driven && kind === 'plow' ? 'ploughshare' : TOOL_OF[kind];
// @state household.tools: {[tool]: {at (its condition, 0, worn out, to 1, sound), grade (of its ironwork, an index into
//   WORKMANSHIP.grades, drawn when a smith forged it; absent for sound), forged (the game day it was last forged; absent for never)}}, the
//   tool of each kind in use; a tool not in it is sound (a new household's first tools are its own, brought by its members); written
//   only here
// @notstock household.tools: the tools in use; the spare ones are the store's goods 'tool/<tool>' (household.spareTools)
const condition = (hh: Household, tool: Tool) => hh.tools?.[tool]?.at ?? 1;
const gradeOf = (hh: Household, tool: Tool) => hh.tools?.[tool]?.grade ?? Workmanship.SOUND;
const forgedOn = (hh: Household, tool: Tool) => hh.tools?.[tool]?.forged;
// @state household.mending: its tools away to be mended (ToolsAway), one lot at a time; absent while all are at home; written only here,
//   as sim/ironwork (the work) and sim/mending (the way) ask
// @notstock household.mending: a claim on the smith: the blooms brought are in the smith's store, the grain owed still the client's
// The lot household hh has away, as it stands now (a copy: only this module writes it), or undefined
const lotOf = (hh: Household): ToolsAway | undefined => hh.mending && { ...hh.mending };
// The same, if tool t is in it; undefined while that tool is at home
const awayWith = (hh: Household, tool: Tool) => (hh.mending?.tools.includes(tool) ? lotOf(hh) : undefined);
const takeAway = (hh: Household, forge: number, tools: Tool[]) =>
  void (hh.mending = { forge, tools, lies: null, iron: 0, due: 0, called: false });
const bringHome = (hh: Household) => void (hh.mending = undefined);
// Its lot laid down at the smithy at game hour t, with `iron` blooms
function layAtForge(hh: Household, t: number, iron: number) {
  if (hh.mending) Object.assign(hh.mending, { lies: t, iron });
}
// The smith's work on it: `iron` of what was brought used, and `due` more owed
function workLot(hh: Household, iron: number, due: number) {
  if (hh.mending) Object.assign(hh.mending, { iron: hh.mending.iron - iron, due: hh.mending.due + due });
}
// One sets out for it, and what is owed is settled; or (`on` false) he will not come there, and it lies on
function callForLot(hh: Household, on: boolean) {
  if (hh.mending) Object.assign(hh.mending, { called: on, due: 0, iron: 0 });
}
// It is taken up at the forge, and on the road again
function takeUpLot(hh: Household) {
  if (hh.mending) hh.mending.lies = null;
}
// The condition its work goes at now: a wooden one's at most while it is away (a borrowed or an old one)
const atWork = (hh: Household, tool: Tool) =>
  awayWith(hh, tool) ? Math.min(WEAR.wooden, condition(hh, tool)) : condition(hh, tool);
// The condition of the household's tools together, by the iron in each (for the reports and the tests; no rule reads it)
const meanCondition = (hh: Household) => KIT.reduce((n, t) => n + TOOLSET[t].part * condition(hh, t), 0);
// The tool's condition set (a mending, sim/ironwork)
function setCondition(hh: Household, tool: Tool, at: number) {
  hh.tools ||= {};
  if (!hh.tools[tool]) hh.tools[tool] = { at: 1 };
  hh.tools[tool].at = Math.max(0, Math.min(1, at));
}
// The best spare of a tool taken out of the store and into use, in place of the one there (gone; its scrap is the smith's to give back,
// sim/ironwork); whether there was one. `forged`: the game day it was forged, for one just made.
function takeUp(st: State, hh: Household, tool: Tool, forged?: number) {
  const good = goodOf(tool),
    grade = Stores.bestGrade(hh, good);
  if (grade < 0) return false;
  Stores.take(st, hh, good, 1, { kind: 'toolinuse', grade });
  hh.tools ||= {};
  const last = forged ?? forgedOn(hh, tool);
  hh.tools[tool] = last === undefined ? { at: 1, grade } : { at: 1, grade, forged: last };
  return true;
}
// What an hour wears a tool and its share of the rate (Kim: a shoddy one "will break more easily, and can have a worse edge"): the hours
// that wear a tenth are times WORKMANSHIP.life of its grade, the share times WORKMANSHIP.work; the whetstone's factor on the wear (VB-743).
const wearOf = (st: State, hh: Household, tool: Tool) =>
  (WEAR.hour * TOOLSET[tool].wear * Whet.wearFactor(st, hh)) / Workmanship.WORKMANSHIP.life[gradeOf(hh, tool)];
const shareOf = (hh: Household, tool: Tool) => WEAR.share * Workmanship.WORKMANSHIP.work[gradeOf(hh, tool)];
// The household a job's tool is of: its owner's, where a household owns it; null for a village's work (its common fields: the tools
// its households bring are not reckoned) and for any kind no tool serves.
const ownerOf = (st: State, j: Task) =>
  TOOL_OF[j.kind] && j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null;
// The share of job j's hours its tool is in hand: a field's sowing, done patch by patch with its ploughing, wears no tool.
const tilled = (j: Task) => (j.kind === 'plow' ? tillShare(j.field?.crop) : 1);
// The factor on a hand's rate at job j (sim/work manning, sim/estimate): 1 - share + share × its tool's condition (atWork); 1 where no tool
// serves. `driven`: the hand that drives the team. Allocates nothing.
function rate(st: State, j: Task, driven = false) {
  const hh = ownerOf(st, j),
    tool = toolOf(j.kind, driven);
  if (!hh || !tool) return 1;
  const s = shareOf(hh, tool);
  return 1 - s * tilled(j) * (1 - atWork(hh, tool));
}
// `hours` of work done at job j (as sim/work reckons it: the hours of progress; the driven ard does HERD.team.rate of them in one of its
// own) wear the tool it is done with, and no other. A spare takes its place at its head's review (sim/ironwork putToUse).
function wear(st: State, j: Job, hours: number, driven = false) {
  const hh = ownerOf(st, j),
    tool = toolOf(j.kind, driven);
  if (!hh || !tool || !(hours > 0)) return;
  hours *= tilled(j) / (driven ? HERD.team.rate : 1);
  const y = Math.floor(st.t / YEAR),
    T = hh.toolHours;
  if (!awayWith(hh, tool)) setCondition(hh, tool, condition(hh, tool) - hours * wearOf(st, hh, tool));
  if (!T) hh.toolHours = [y, { [tool]: hours }, {}];
  else if (T[0] === y) T[1][tool] = (T[1][tool] || 0) + hours;
  else hh.toolHours = [y, { [tool]: hours }, T[0] === y - 1 ? T[1] : {}];
}
// @state household.toolHours: [game year, {[tool]: the hours of its work done in it so far}, the same of the year before]: what the head
//   reckons its coming year of tool work by; written only here
// @notstock household.toolHours: hours of work done, a tally the head reckons by, no quantity of a good
// The hours of a tool's work the head expects of a year: last year's, or this year's so far where that is more (a new farm's first year);
// none of a tally older than that.
const toolYear = (st: State, hh: Household, tool: Tool) => {
  const T = hh.toolHours,
    ago = T ? Math.floor(st.t / YEAR) - T[0] : 2;
  return !T || ago > 1 ? 0 : Math.max(T[1][tool] || 0, ago === 1 ? 0 : T[2][tool] || 0);
};
// Whether the head expects any tool of it to be worked in a year
const kitWorked = (st: State, hh: Household) => hh.toolHours !== undefined && KIT.some((t) => toolYear(st, hh, t) > 0);
// The household's tools as the page's stores list shows them: each with its condition, its grade, how many spare ones it
// holds, whether it is worn below a wooden one, and whether it is away at a smithy.
const toolsView = (st: State, hhId: number) =>
  KIT.map((tool) => {
    const hh = st.households[hhId];
    return {
      tool,
      condition: condition(hh, tool),
      grade: Workmanship.WORKMANSHIP.grades[gradeOf(hh, tool)],
      spare: Stores.heldOf(hh, goodOf(tool)),
      worn: condition(hh, tool) < WEAR.wooden,
      away: awayWith(hh, tool) !== undefined,
    };
  });
const X_PAGE = ['toolsView'] as const;
export type { Tool };
export {
  X_PAGE as PAGE,
  toolsView,
  TOOLSET,
  KIT,
  WEAR,
  TOOL_OF,
  toolOf,
  goodOf,
  condition,
  gradeOf,
  forgedOn,
  meanCondition,
  setCondition,
  awayWith,
  takeAway,
  bringHome,
  lotOf,
  layAtForge,
  workLot,
  callForLot,
  takeUpLot,
  takeUp,
  wearOf,
  shareOf,
  rate,
  wear,
  toolYear,
  kitWorked,
};
