// @suite fast
// The state's types (VB-382): every key a seeded state holds is declared in src/types.ts (or, for a record one module alone uses, in that module), for the state, its world and the records in
// its lists, on the small islands of tests/lib/probe.js after a few game days. A new field needs its line in src/types.ts (this replaces
// the lint's rule that every top-level key of `w` and `st` had an `@state` tag). The check reads the interfaces' field lines as text,
// as src/types.ts is written (one field to a line; TypeScript 7's compiler has no JavaScript API to ask).
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const Sim = require('../src/load.js').sim;
const { scenario } = require('./lib/probe.js');
// src/types.ts, and the modules: an interface one module alone uses is declared in that module, beside its code (Kim, 10 Dec 2026)
const SRC = path.join(__dirname, '..', 'src');
const text = fs
  .readdirSync(SRC, { recursive: true })
  .filter((f) => f.endsWith('.ts'))
  .sort()
  .map((f) => fs.readFileSync(path.join(SRC, f), 'utf8'))
  .join('\n');
const declared = {};
// an interface's fields: its own block, and each module's part of it (`declare module '../types.ts' { interface Household {...} }`:
// a module declares the fields it owns beside its code, Kim, 12 Dec 2026), so the blocks of one name are read together
for (const m of text.matchAll(/^( *)(?:export )?interface (\w+)(?: extends [\w, ]+)? \{\n([\s\S]*?)^\1\}/gm)) {
  const set = declared[m[2]] || (declared[m[2]] = new Set());
  for (const f of m[3].matchAll(new RegExp(`^${m[1]}  ("[^"]+"|[\\w$]+)\\??:`, 'gm'))) set.add(f[1].replace(/"/g, ''));
}
const LISTS = {
  pawns: 'Pawn',
  households: 'Household',
  farmsteads: 'Farmstead',
  villages: 'Village',
  agents: 'Agent',
  herds: (o) => [o.species === 'sheep' ? 'SheepHerd' : 'CattleHerd', 'HerdBase'], // a herd's species' fields and the common ones
  unions: 'Union',
  facilities: 'Facility',
  offers: 'Offer',
};
const missing = new Map();
// o's keys declared in interface `name`, or in any of a list of names (an interface and the one it extends)
const look = (name, o) => {
  const names = [].concat(name);
  for (const n of names) assert(declared[n], `src has no exported interface ${n}`);
  for (const k of Object.keys(o))
    if (!names.some((n) => declared[n].has(k)))
      missing.set(`${names[0]}.${k}`, (missing.get(`${names[0]}.${k}`) || 0) + 1);
};
let records = 0;
for (const sc of ['founders', 'heirs']) {
  const st = scenario(sc, 7);
  for (let day = 0; day < 3; day++) {
    look('State', st);
    look('World', st.w);
    for (const [k, name] of Object.entries(LISTS))
      for (const o of st[k] || [])
        if (o) {
          look(typeof name === 'function' ? name(o) : name, o);
          records++;
        }
    for (const f of st.farmsteads)
      if (f) {
        for (const fd of f.fields) look('Field', fd);
        for (const m of f.meadows) look('Meadow', m);
      }
    for (const v of st.villages) for (const fd of v.commonFields || []) look('Field', fd);
    for (const j of st.jobs.values()) look('Job', j);
    Sim.advance(st, 24);
  }
}
assert.deepStrictEqual([...missing.keys()].sort(), [], 'keys of a seeded state not declared in src/types.ts');
// the verbs (VB-383): VerbArgs has one row for each verb registered with sim/commands, and no other
// its rows stand in src/types.ts or, a verb's beside its handler, in the module that registers it (`declare module '../types.ts'`)
const typed = [...text.matchAll(/^( *)(?:export )?interface VerbArgs \{\n([\s\S]*?)^\1\}/gm)]
  .flatMap((b) => [...b[2].matchAll(new RegExp(`^${b[1]}  (\\w+):`, 'gm'))].map((m) => m[1]))
  .sort();
const registered = Object.keys(require('../src/load.js')['sim/commands'].VERBS).sort();
assert.deepStrictEqual(typed, registered, 'the VerbArgs rows are the registered verbs, each once');
console.log(
  `state-types: ok (${Object.keys(declared).length} interfaces; every key of ${records} records declared; ${typed.length} verbs)`,
);
