// @suite fast
// VB-1691: every world field the simulation writes is saved or derived. The writes map (tools/writes.js) lists the fields of the world
// (types.ts World) that a module of src/sim writes; each is in sim/saves WORLD (kept by a save) or WORLD_DERIVED (made again at load or
// after it, with how). A field planted in a module's source, written and in neither, fails the same check.
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { build, scan } = require('../tools/writes.js');
const VB = require('../src/load.js'),
  { WORLD, WORLD_DERIVED } = VB['sim/saves'];
const types = fs.readFileSync(path.join(__dirname, '..', 'src', 'types.ts'), 'utf8'),
  at = types.indexOf('export interface World {'),
  keys = new Set(
    [...types.slice(at, types.indexOf('\n}', at)).matchAll(/^ {2}(?:readonly )?([A-Za-z_]\w*)\??:/gm)].map((m) => m[1]),
  );
assert.ok(at >= 0 && keys.size > 20, 'the World interface is read from src/types.ts');
const kept = new Set([...WORLD, ...Object.keys(WORLD_DERIVED)]);
// the world fields written by src/sim, by the modules that write them
const written = (fields) =>
  fields
    .filter((x) => x.entity === 'w' && keys.has(x.field.slice(2)))
    .map((x) => ({
      field: x.field.slice(2),
      by: [...new Set(x.writes.map((w) => w.mod))].filter((m) => m.startsWith('sim/')),
    }))
    .filter((x) => x.by.length);
const missed = (list) => list.filter((x) => !kept.has(x.field));
const all = written(build().fields);
assert.deepStrictEqual(
  missed(all).map((x) => `w.${x.field} (written by ${x.by.join(', ')})`),
  [],
  'a world field written in src/sim is in sim/saves WORLD or WORLD_DERIVED',
);
for (const k of Object.keys(WORLD_DERIVED)) assert.ok(keys.has(k), `WORLD_DERIVED names w.${k}, a field of World`);
// a field planted: a module that writes w.hx (a World field neither saved nor declared derived) is found
const planted = scan(
  'src/sim/planted.ts',
  'sim/planted',
  {},
  'function f(st) { const w = st.w; w.hx[0] = 1; }',
).writes.filter((w) => w.path);
assert.ok(
  planted.some((w) => w.path === 'w.hx' || (w.path || '').startsWith('w.hx')) && !kept.has('hx'),
  `a planted write of w.hx is seen and is in neither list: ${JSON.stringify(planted.map((w) => w.path))}`,
);
// VB-1656: sim/saves GENERATED is what a world has of WORLD as generated (a load keeps those for an older save and clears the rest)
{
  const w = require('./lib/probe.js').island(7),
    { GENERATED } = VB['sim/saves'];
  assert.deepStrictEqual(
    [...GENERATED].sort(),
    WORLD.filter((k) => w[k]).sort(),
    'GENERATED names the WORLD fields a generated world has',
  );
}
console.log(
  `world-fields ok: ${all.length} world fields written in src/sim, each saved (${WORLD.length}) or derived (${Object.keys(WORLD_DERIVED).length})`,
);
