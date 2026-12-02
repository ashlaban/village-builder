// @sys sim/passage [material]: passage on foot (VB-816): a field in crop, and a meadow in grass where the custom says so, marked standing
import type { State, World } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { inForce } from './customs.ts';
import { costChanged } from './routes.ts';
import { isStanding } from './landyear.ts';
//   (crossed by all, Kim 29 Nov; a discomfort to the route search, sim/walking DISCOMFORT.standing)
// ===== Passage on foot (design.md, Built ways, passage and upkeep: Passage on foot, Decided 3 Nov; target-v2 4.2) =====
// Read where a tile lies, not by who walks, so that one ground serves every walker (sim/walking): a field from its sowing to its reaping
// is crossed by all, its holder included, at a discomfort (design.md, Passage on foot, Kim 29 Nov: fields and meadows are passable to all;
// yards and houses stay closed). The custom `passage` of the village whose land it is says whether a meadow in grass (from spring's first
// day to its mowing) is a discomfort too: `free`, the start of every culture, no; `ways`, yes.

// @tunable PASSAGE: hayLost, the hay a crossing of a meadow in grass tramples (in units of hay): 0 until measured, so no household loses
// hay to walkers yet and nothing leans a village to `ways` but the customs' drift and the meeting (VB-816's notes say what would)
const PASSAGE = { hayLost: 0 };
// A field in crop is one whose crop stands (sim/landyear: sown, growing or ripe; in stooks it is reaped, and open).
// @state w.shut: Uint8Array per tile, made at the first day's sweep: 0 open; 1 a field in crop or a meadow in grass under `ways`, a
//   discomfort to routes crossing it (sim/walking discomfort) but along a path or a lane. Written only here, once a day (passageDay),
//   and saved with the world. (2, kept open by the old cut-off test, is read as 0 since 29 Nov.)
// @notstock w.shut: ways (the wear of walking, fords and bridges, passage, the ground compiled, a house's gate)
const shutOf = (st: State) => st.w.shut || (st.w.shut = new Uint8Array(st.w.N));
// Whether a meadow of village v is closed in its grass today: the custom is `ways`, and it is not winter (a meadow never mown opens
// with the snow).
const meadowsShut = (st: State, v: number, c: Cal) => c.season !== 3 && inForce(st, 'passage', v) === 'ways';
// Tile t should be marked standing (want) or not: a change of mark is a change of the route search's cost (sim/routes costChanged).
function mark(st: State, s: Uint8Array, t: number, want: boolean) {
  const cur = s[t];
  const shut = st.w.shut;
  if (!shut) throw new Error('passage: w.shut is missing (shutOf makes it before any mark)');
  if (!want) {
    if (!cur) return;
    shut[t] = 0;
    if (cur === 1) costChanged(st, t);
    return;
  }
  if (cur === 1) return;
  shut[t] = 1;
  costChanged(st, t);
}
VB.counter(
  'passageRead',
  "Fields and meadows read by the day's sweep of passage on foot, once a day (sim/passage passageDay, VB-816)",
);
// Once a day, before the route cache is refreshed (sim/clock): each field and meadow of a farm, and each common field of a village,
// marked by how it stands. On the year's first day, any tile still marked that no field or meadow holds now (a field given up, a farm's
// land gone back) is opened.
function passageDay(st: State, c: Cal) {
  const s = shutOf(st);
  let n = 0;
  for (const f of st.farmsteads) {
    for (const fd of f.fields) mark(st, s, fd.tile, isStanding(fd));
    const ways = f.household !== null && f.meadows.length && meadowsShut(st, f.village, c);
    for (const m of f.meadows) mark(st, s, m.tile, !!ways && m.stage === 'grass');
    n += f.fields.length + f.meadows.length;
  }
  for (const v of st.villages)
    if (v.commonFields) {
      for (const fd of v.commonFields) mark(st, s, fd.tile, isStanding(fd));
      n += v.commonFields.length;
    }
  VB.count.passageRead += n;
  if (c.season === 0 && c.sday === 0) orphans(st, s);
}
function orphans(st: State, s: Uint8Array) {
  const held = new Set();
  for (const f of st.farmsteads) {
    for (const fd of f.fields) held.add(fd.tile);
    for (const m of f.meadows) held.add(m.tile);
  }
  for (const v of st.villages) if (v.commonFields) for (const fd of v.commonFields) held.add(fd.tile);
  const shut = st.w.shut;
  if (!shut) throw new Error('passage: w.shut is missing (shutOf makes it before any orphan sweep)');
  for (let t = 0; t < s.length; t++)
    if (s[t] && !held.has(t)) {
      const was = s[t];
      shut[t] = 0;
      if (was === 1) costChanged(st, t);
    }
}
// The count of tiles standing but kept open by the cut-off test, and of those closed (for the reports).
function counts(w: World) {
  let closed = 0,
    kept = 0;
  if (w.shut)
    for (let t = 0; t < w.N; t++) {
      if (w.shut[t] === 1) closed++;
      else if (w.shut[t] === 2) kept++;
    }
  return { closed, kept };
}
// A run seeded on a world (sim/scenarios): no field of a run before it stands closed (a world may be seeded more than once; VB-808 found
// a test's second run holding the first's marks).
function unshut(st: State) {
  if (st.w.shut) st.w.shut.fill(0);
}
export { PASSAGE, passageDay, counts, unshut };
