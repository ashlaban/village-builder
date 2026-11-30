// @suite integration
// The record of events (VB-075): after 10 founders years at seed 7, every pawn ever born has a born event, every dead pawn a died event and
// every union a married event; recordOf filters by pawn, place, kind and time and returns time order. VB-199: a pawn's events are
// positions in the record and read as they did, and the routine kinds fold into yearly counts. VB-1946: every kind written has its
// record (sim/eventkinds), declared by the module that writes it, and each field of a record names a group, reason or rule that is.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { readSource } = require('../tools/lib/source.js');
const fs = require('fs'),
  path = require('path'),
  { tokenize } = require('../tools/lib/tokenize.js');

// every log(st, text, event) call in the simulation passes its event: two commas at the call's own depth
const missing = [];
for (const f of fs
  .readdirSync(path.join(__dirname, '../src/sim'))
  .map((x) => 'src/sim/' + x)
  .concat(['src/sim.ts'])) {
  const src = readSource(f),
    toks = tokenize(src).filter((t) => t.t !== 'com');
  for (let i = 0; i + 1 < toks.length; i++) {
    const t = toks[i],
      prev = toks[i - 1];
    if (t.t !== 'word' || t.v !== 'log' || toks[i + 1].v !== '(' || (prev && (prev.v === '.' || prev.v === 'function')))
      continue;
    let depth = 0,
      commas = 0,
      j = i + 1;
    for (; j < toks.length; j++) {
      const v = toks[j].v;
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') {
        depth--;
        if (!depth) break;
      } else if (v === ',' && depth === 1) commas++;
      if (toks[j].t === 'tpl' && toks[j].open) depth++;
      if (toks[j].t === 'tpl' && src[toks[j].s] === '}') depth--;
    }
    if (commas < 2) missing.push(`${f}:${src.slice(0, t.s).split('\n').length}`);
  }
}
assert.deepStrictEqual(missing, [], `log calls without an event: ${missing.join(', ')}`);
// every kind of event a call writes has its record (VB-1946; how long it is kept, VB-199): the literal kinds of personEvent, and of the
// events of log and record calls
const E = VB['sim/eventkinds'],
  H = {},
  written = new Set();
for (const k of Object.keys(E.EVENTS)) H[k] = E.keepOf(k);
for (const f of fs.readdirSync(path.join(__dirname, '../src/sim')).map((x) => 'src/sim/' + x)) {
  const src = readSource(f);
  for (const m of src.matchAll(/personEvent\(st, [^,]+, '(\w+)'/g)) written.add(m[1]);
  for (const m of src.matchAll(/\b(?:log|record)\(st, [^;]*?\{[^;]*?kind: '(\w+)'/g)) written.add(m[1]);
}
const unlisted = [...written].filter((k) => !(k in H));
assert.deepStrictEqual(unlisted, [], `kinds written with no record (sim/eventkinds): ${unlisted.join(', ')}`);
// each field of a record names what is: a history's group, a notice's reason, a skip's rule; and its owner is a module
{
  const N = VB['sim/notable'],
    S = VB['sim/skip'],
    bad = [],
    LEGACY = new Set(['fellOut']);
  for (const [k, r] of Object.entries(E.EVENTS)) {
    if (r.group !== undefined && !Object.hasOwn(N.CHRONICLE, r.group)) bad.push(`${k}: group ${r.group}`);
    if (r.notice !== undefined && !Object.hasOwn(N.NOTABLE, r.notice)) bad.push(`${k}: notice ${r.notice}`);
    if (r.skip !== undefined && !Object.hasOwn(S.STOPS, r.skip)) bad.push(`${k}: skip ${r.skip}`);
    if (r.personal !== undefined && r.personal !== true) bad.push(`${k}: personal ${r.personal}`);
    if (r.word !== undefined && !(typeof r.word === 'string' && r.word)) bad.push(`${k}: word ${r.word}`);
    const own = path.join(__dirname, '../src', r.owner + '.ts');
    if (!fs.existsSync(own)) bad.push(`${k}: owner ${r.owner}`);
    // its owner writes it: the kind's name, as a literal, outside its own declaration (LEGACY: kinds only older saves hold)
    else if (
      !LEGACY.has(k) &&
      readSource(own).split(`'${k}'`).length < 2 &&
      !new RegExp(`\\b${k}\\b`).test(readSource(own).replace(/^ {4}\w+: \{.*$/gm, ''))
    )
      bad.push(`${k}: not written by its owner ${r.owner}`);
  }
  assert.deepStrictEqual(bad, [], `event records that name nothing: ${bad.join(', ')}`);
}
// the skip and the chronicle share their readers through sim/eventline, neither reading the other (review of VB-1946, F2)
for (const [a, b] of [
  ['skip', 'notable'],
  ['notable', 'skip'],
])
  assert.ok(
    !readSource(`src/sim/${a}.ts`).includes(`'./${b}.ts'`),
    `sim/${a} reads sim/${b}: a reader both need belongs in sim/eventline`,
  );
// On the small islands of tests/lib/probe.js (VB-856; founders ten years and heirs three on the default island before): founders three years
// and twelve days, saved and loaded in the third year's fold on the way.
const { island, ROOMY } = require('./lib/probe.js'),
  world = () => island(7);
// The life view must return the indexed life events, regardless of how the simulation's stories evolve.
{
  const st = Sim.seed(island(7, ROOMY), 7, 'heirs', null, { spring: true });
  for (const p of st.pawns) {
    const events = Sim.recordOf(st, { pawn: p.id, life: true });
    assert.deepStrictEqual(
      events.map((e) => e.at),
      p.events,
    );
    for (const e of events) {
      assert.strictEqual(e.kind, st.record[e.at].kind);
      assert.strictEqual(e.t, st.record[e.at].t);
    }
  }
}
const st = Sim.seed(world(), 7, 'founders', null, { spring: true }),
  YEARS = 3;
// a save in the middle of a fold goes on as the run does
{
  const a = st;
  Sim.advance(a, 3 * Sim.YEAR); // the third year's fold has begun, its first slice folded
  assert.ok(
    a.recordFold.pass && a.recordFold.pass.shortNext > a.recordFold.shortAt,
    `a fold under way: ${JSON.stringify(a.recordFold)}`,
  );
  const b = Sim.load(world(), JSON.parse(JSON.stringify(Sim.save(a))));
  for (const s of [a, b]) Sim.advance(s, 6 * Sim.DAY);
  assert.strictEqual(a.recordFold.pass, null);
  assert.strictEqual(
    JSON.stringify([b.record, b.recordYears, b.recordFold]),
    JSON.stringify([a.record, a.recordYears, a.recordFold]),
    'loaded, the fold ends as it would have',
  );
}
Sim.advance(st, YEARS * Sim.YEAR + 12 * Sim.DAY - st.t); // the fold of the last year's turn has ended
const live = st.record.filter((e) => typeof e === 'object'),
  told = live.filter((e) => !e.self);
const of = (kind) => {
  const m = new Map();
  for (const e of told) if (e.kind === kind) m.set(e.pawn, (m.get(e.pawn) || 0) + 1);
  return m;
};
const born = of('born'),
  died = of('died');
for (const p of st.pawns) {
  assert.strictEqual(born.get(p.id), 1, `pawn ${p.id} has ${born.get(p.id) || 0} born events`);
  assert.strictEqual(
    died.get(p.id) || 0,
    p.died === null ? 0 : 1,
    `pawn ${p.id} (died ${p.died}) has ${died.get(p.id) || 0} died events`,
  );
}
const wed = new Set(told.filter((e) => e.kind === 'married').map((e) => `${e.pawn}-${e.other}`));
for (const u of st.unions)
  assert.ok(wed.has(`${u.a}-${u.b}`), `union ${u.id} (${u.a} and ${u.b}) has no married event`);
for (const e of live) {
  assert.ok(typeof e.kind === 'string' && Number.isFinite(e.t) && e.t <= st.t, `bad event ${JSON.stringify(e)}`);
  assert.ok(Object.hasOwn(H, e.kind), `the kind ${e.kind} has no record (sim/eventkinds)`);
  for (const k of Object.keys(e))
    assert.ok(e[k] !== undefined && e[k] !== null, `event ${JSON.stringify(e)}: ${k} is empty`);
}
// the fold: a routine event is kept its years, then its slot is the index of its count, and each count is as many slots
const Y = Math.floor(st.t / Sim.YEAR),
  slots = new Map();
assert.strictEqual(st.recordFold.pass, null, 'the fold has ended');
for (const e of live) {
  if (H[e.kind])
    assert.ok(
      e.t >= (Y - H[e.kind]) * Sim.YEAR,
      `a ${e.kind} event of year ${Math.floor(e.t / Sim.YEAR)} not folded in year ${Y}`,
    );
}
st.record.forEach((e) => {
  if (typeof e === 'number') slots.set(e, (slots.get(e) || 0) + 1);
});
assert.ok(
  st.recordYears.length && st.recordYears.every((c) => H[c.kind] === 2),
  'the years fold close friends and enemies only',
);
st.recordYears.forEach((c, k) =>
  assert.strictEqual(slots.get(k), c.tally, `count ${k} ${JSON.stringify(c)}: ${slots.get(k)} slots`),
);
const keys = new Set(st.recordYears.map((c) => `${c.kind}|${c.village}|${c.year}`));
assert.strictEqual(keys.size, st.recordYears.length, 'one count per kind, village and year');
const kept = st.pawns.find((p) => p.events.some((at) => typeof st.record[at] === 'number'));
const gone = Sim.recordOf(st, { pawn: kept.id, life: true }).find((e) => e.folded);
assert.ok(
  gone && gone.text === undefined && H[gone.kind] && gone.folded === st.recordYears[st.record[gone.at]].tally,
  'a folded event reads as its count',
);
// queries
const all = Sim.recordOf(st);
assert.strictEqual(all.length, told.length);
for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].t <= all[i].t, 'recordOf returns time order');
const kid = st.pawns.find((p) => p.born > 0 && p.mother !== null),
  mine = Sim.recordOf(st, { pawn: kid.mother });
assert.ok(
  mine.some((e) => e.kind === 'born' && e.pawn === kid.id),
  'a mother finds the birth of her child (as other)',
);
const v0 = Sim.recordOf(st, { village: 0, kinds: ['died'] });
assert.ok(v0.every((e) => e.village === 0 && e.kind === 'died'));
const y2 = Sim.recordOf(st, { from: Sim.YEAR, to: 2 * Sim.YEAR });
assert.ok(y2.length && y2.every((e) => e.t >= Sim.YEAR && e.t < 2 * Sim.YEAR));
const kinds = {};
for (const e of live) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
const folded = st.recordYears.reduce((a, c) => a + c.tally, 0);
console.log(
  `record ok: founders 7 after ${YEARS} years: ${st.pawns.length} pawns, ${st.unions.length} unions, ${st.record.length} events, ${folded} ` +
    `folded into ${st.recordYears.length} counts (${Object.entries(kinds)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${k} ${n}`)
      .join(', ')})`,
);
