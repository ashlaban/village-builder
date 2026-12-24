// The tools of a household set for a test: all five to one condition (and one grade), or, for a condition of undefined, a new household's own.
const Toolset = () => globalThis.VB['sim/toolset'];
function setTools(hh, at, grade) {
  hh.tools = at === undefined ? undefined : {};
  if (at !== undefined) for (const t of Toolset().KIT) hh.tools[t] = grade === undefined ? { at } : { at, grade };
}
// A year of `hours` of tooled work behind the household, spread over the tools as a farm's is (by the measure in docs/tuning.md).
const SPREAD = { ploughshare: 0.48, spade: 0.03, sickle: 0.27, scythe: 0.13, axe: 0.09 };
const workedYear = (hours) => Object.fromEntries(Object.entries(SPREAD).map(([t, s]) => [t, s * hours]));
const setHours = (hh, last, now = 0) => (hh.toolHours = [0, workedYear(now), workedYear(last)]);
const toolsAt = (hh) => Toolset().meanCondition(hh);
module.exports = { setTools, setHours, workedYear, toolsAt, SPREAD };
