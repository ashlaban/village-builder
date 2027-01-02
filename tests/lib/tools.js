// The tools of a household set for a test: all five to one condition (and one grade), or, for a condition of undefined, a new household's own.
const Toolset = () => globalThis.VB['sim/toolset'];
function setTools(hh, at, grade) {
  hh.tools = at === undefined ? undefined : {};
  if (at !== undefined) for (const t of Toolset().KIT) hh.tools[t] = grade === undefined ? { at } : { at, grade };
}
// A year of `hours` of tooled work behind the household, spread over the tools as a farm's is (by the measure in docs/tuning.md); `year`, the game year
// it is now.
const SPREAD = { ploughshare: 0.03, spade: 0.64, sickle: 0.18, scythe: 0.09, axe: 0.06 };
const workedYear = (hours) => Object.fromEntries(Object.entries(SPREAD).map(([t, s]) => [t, s * hours]));
const setHours = (hh, last, now = 0, year = 0) => (hh.toolHours = [year, workedYear(now), workedYear(last)]);
const toolsAt = (hh) => Toolset().meanCondition(hh);
// Household hh's `tools` laid at the forge of farm `forge` for the smith's work, with `iron` blooms of its own (as sim/mending leaves them)
function layTools(st, hh, forge, tools, iron = 0) {
  Toolset().takeAway(hh, forge.id, tools);
  const at = globalThis.VB['sim/stores'];
  if (iron) {
    at.take(st, hh, 'metal/iron', iron, 'mendtools');
    at.put(st, st.households[forge.household], 'metal/iron', iron, 'mendtools');
  }
  Object.assign(hh.mending, { lies: st.t, iron });
}
// Every home with its set of ironware in use (sim/homeset), so that nobody has one ordered of a smith or takes iron for it
function fitHomes(st) {
  for (const hh of st.households) {
    if (!hh || hh.dissolved || hh.ironset) continue;
    globalThis.VB['sim/stores'].put(st, hh, 'ironware', 1, 'plot');
    globalThis.VB['sim/homeset'].putToUse(st, hh);
  }
}
module.exports = { fitHomes, layTools, setTools, setHours, workedYear, toolsAt, SPREAD };
