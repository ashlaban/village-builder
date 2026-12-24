// @suite fast
// Each kind of large record has one form in memory (sim/forms): every field there from the record's making, whatever made it, an empty one
// undefined and never deleted. Checked on a populous island seeded, after days of play with births and new households made, and loaded.
// On failure: a field made elsewhere belongs in the kind's type (src/types.ts, or the module's `declare module`) and in sim/forms; a
// field missing was deleted: write `= undefined` instead.
const assert = require('assert');
const VB = require('../src/load.js'),
  { FIELDS, LISTS } = VB['sim/forms'],
  { YEAR, DAY } = VB['sim/rules'],
  { newAgent } = VB['sim/records'],
  { save, load } = VB['sim/saves'],
  Sim = VB.sim;
const probe = require('./lib/probe.js');
const st = probe.state();
function inForm(s, when) {
  const wrong = [],
    look = (kind, x, name) => {
      const has = new Set(Object.keys(x)),
        more = [...has].filter((k) => !(k in FIELDS[kind]) && k !== 'stepAt'), // the step's marks: the probe's copy shows them
        less = Object.keys(FIELDS[kind]).filter((k) => !has.has(k));
      if (more.length || less.length) wrong.push(`${name}: not in the form [${more}], missing [${less}]`);
    };
  look('state', s, 'st');
  for (const [list, kind] of Object.entries(LISTS))
    for (const [i, x] of s[list].entries()) look(kind, x, `${list}[${i}]`);
  assert.deepStrictEqual(wrong.slice(0, 5), [], `${when}: ${wrong.length} records out of their form`);
}
inForm(st, 'seeded');
const born = st.pawns.length;
Sim.advance(st, YEAR + 5 * DAY);
assert.ok(st.pawns.length > born, 'someone was born');
inForm(st, 'after a year');
const data = JSON.parse(JSON.stringify(save(st)));
assert.ok(!JSON.stringify(data.state.agents[0]).includes('$undef'), 'an empty field is left out of a save');
inForm(load(probe.world(data), data), 'loaded');
assert.deepStrictEqual(Object.keys(newAgent(1, () => 0.5)), Object.keys(FIELDS.agent), 'the fields in the same order');
// No module takes a field of these records away: by the names the code gives them (a, p, hh, f, v, st), or read from the state's lists.
const fs = require('fs'),
  path = require('path'),
  { files } = require('../tools/lib/modules.js'),
  fields = new Set(Object.values(FIELDS).flatMap((F) => Object.keys(F))),
  taken = [];
for (const file of files())
  for (const m of fs
    .readFileSync(path.join(__dirname, '../src', file), 'utf8')
    .matchAll(/\bdelete (?:(?:a|p|hh|f|v|st)|st\.(?:pawns|agents|households|farmsteads|villages)\[[^;]*\])\.(\w+);/g))
    if (fields.has(m[1])) taken.push(`${file}: ${m[0]}`);
assert.deepStrictEqual(taken, [], 'write `= undefined`');
console.log(`forms ok: ${st.pawns.length} pawns and the other records keep their form seeded, played and loaded`);
