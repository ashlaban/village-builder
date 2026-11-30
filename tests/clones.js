// @suite fast
// VB-2125: tools/clones.js finds hand-written clones on a small fixture: an exact clone (names and literals differ), a near clone (a
// line added), the same job written differently in two modules; and none of these between unrelated functions.
const assert = require('assert');
const { scan } = require('../tools/clones.js');

const a = `
import { B } from './biomes.ts';
export function wooded(w, t) { return w.biome[t] === B.FOREST || w.biome[t] === B.PINE || w.biome[t] === B.OAK; }
export function total(st, hh) {
  let n = 0;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.alive && !p.retired && p.age >= 15 && p.age < 60) n += p.strength * 2 + p.skill;
  }
  for (const id of hh.lodgers) if (st.pawns[id].alive) n += 1;
  return Math.round(n * 100) / 100;
}
export function lonely(x) { return x * 2 + 1; }
`;
const b = `
export function forested(world, tile) { return world.biome[tile] === B.SPRUCE || world.biome[tile] === B.FIR || world.biome[tile] === B.ASH; }
export function strength(st, house) {
  let sum = 0;
  for (const id of house.members) {
    const q = st.pawns[id];
    if (q.alive && !q.retired && q.age >= 16 && q.age < 65) sum += q.strength * 3 + q.skill;
  }
  for (const id of house.lodgers) if (st.pawns[id].alive) sum += 2;
  if (sum > 999) sum = 999;
  return Math.round(sum * 10) / 10;
}
export function spotOf(st, a, j) {
  const x = st.w.hx[j.site], y = st.w.hy[j.site];
  return [x + a.ox * 0.4, y + a.oy * 0.3];
}
`;
const c = `
export const spot = (st, a, j) => [st.w.hy[j.site] + a.oy, st.w.hx[j.site] - a.ox];
export function other(list) { const out = []; for (const v of list) if (v > 0) out.push(v * v); return out.sort(); }
`;
const r = scan([
  ['sim/a', a],
  ['sim/b', b],
  ['sim/c', c],
]);
const names = (cl) => cl.members.map((f) => `${f.mod}.${f.name}`).sort();
const has = (list, want) => list.some((cl) => JSON.stringify(names(cl)) === JSON.stringify(want.sort()));

assert.ok(
  has(r.exact, ['sim/a.wooded', 'sim/b.forested']),
  'exact: same tree, other names and literals: ' + JSON.stringify(r.exact.map(names)),
);
assert.ok(has(r.near, ['sim/a.total', 'sim/b.strength']), 'near: a line added: ' + JSON.stringify(r.near.map(names)));
assert.ok(
  has(r.job, ['sim/b.spotOf', 'sim/c.spot']),
  'job: same calls and fields, other code: ' + JSON.stringify(r.job.map(names)),
);
const all = [...r.exact, ...r.near, ...r.job].flatMap(names);
assert.ok(!all.includes('sim/a.lonely') && !all.includes('sim/c.other'), 'unrelated functions are in no cluster');
assert.ok(r.exact.every((cl) => cl.weight > 0) && r.near.every((cl) => cl.score >= 0.7), 'weights and overlaps');
console.log(`clones ok: ${r.exact.length} exact, ${r.near.length} near, ${r.job.length} same job on the fixture`);
