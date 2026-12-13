// @suite fast
// The line rules of tests/lint.js on single lines: the page writes to st, and clock or random use in the modules.
const assert = require('assert'),
  { clockUse, pageWrites, counterUses, splitTask } = require('./lint-rules.js');
for (const l of [
  'st.t = 5;',
  'st.pawns[3].household = 1',
  'st.jobs.set(k, j)',
  'st.events.push(e)',
  'st.x.y += 2',
  'n = ++st.jobSeq',
  'st.jobSeq++',
  'st.rigDirty.add(3)',
  'st.rigDirty.delete(3)',
  'st.treeDirty.clear(); st.owner[i] = 2',
  'st.t |= 1',
  'st.naturalDeaths.x = 1',
  'st.pawns.sort((a, b) => a - b)',
]) {
  assert(pageWrites(l).length > 0, `forbidden write not found: ${l}`);
}
for (const l of [
  'st.visualDirty = true;',
  'st.naturalDeaths = !st.naturalDeaths;',
  'st.driftMul = +v',
  'st.rigDirty.clear(); st.treeDirty.clear(); st.biomeDirty.clear()',
  'if (st.t == 5 && st.pawns[1].hunger >= 2) {}',
  'const a = st.pawns.slice().sort()',
  'x.st.y = 1 // st.t = 1',
  'st.pawns.map((p) => p.id)',
  'foo(st.t, st.pawns[2])',
]) {
  assert.deepStrictEqual(pageWrites(l), [], `allowed line flagged: ${l}`);
}
assert(
  clockUse('const r = Math.random();') &&
    clockUse('t = Date.now()') &&
    clockUse('new Date(0)') &&
    clockUse('performance.now()'),
);
assert.strictEqual(clockUse('x = Math.random() // lint-allow: clock the page needs it'), null);
assert.strictEqual(clockUse('const mulberry32 = (a) => a;'), null);

const names = new Set(['walkStep']);
for (const line of [
  'const n = VB.count.walkStep;',
  'if (VB.count.walkStep) act();',
  'VB.count.nope++;',
  'const { count } = VB;',
  'const { count: C } = VB; if (C.walkStep > 9) act();',
  'const { count: C } = globalThis.VB;',
  'if (a) VB.count.walkStep++;',
  'VB.count.walkStep = 0;',
  'const used = VB.count.walkStep++;',
  'if (VB.count.walkStep++) act();',
  'VB.count.walkStep += VB.count.walkStep;',
  "const counts = VB['count'];",
]) {
  assert(counterUses(line, names).length, `counter read not caught: ${line}`);
}
for (const line of [
  'VB.count.walkStep++;',
  'VB.count.walkStep += agents.length;',
  'if (a) { VB.count.walkStep++; }',
  "const { bfs } = VB['sim/hex'];",
]) {
  assert.deepStrictEqual(counterUses(line, names), []);
}

// The boundaries lint (Kim, 13 Dec 2026): functions of a module used by one other module alone, by pair; a registry alone, two readers,
// none, or a namespace passed whole do not count (VB-454 for the registries).
const { exportReaders, soleUsers } = require('./lint-rules.js');
const REG = { 'sim/kinds': 'job kinds', 'sim/clock': 'the calendar' };
const fn = () => 0,
  ns = { 'sim/fields': { hoed: fn, shared: fn, idle: fn, sown: fn, LIMIT: 3 } };
const srcs = {
  'sim/fields': "VB['sim/fields'] = (() => { return { hoed, shared, idle, sown, LIMIT }; })();",
  'sim/kinds': "const { hoed } = VB['sim/fields'];",
  'sim/plans': "const { shared, sown, LIMIT } = VB['sim/fields'];",
  sim: "const { shared } = VB['sim/fields'];",
};
assert.deepStrictEqual(
  soleUsers(ns, exportReaders(srcs, new Set()), REG),
  { 'sim/fields -> sim/plans': ['sown'] },
  'one other reader: counted; a registry alone, two readers (the facade among them), none, or a constant: not',
);
assert.deepStrictEqual(
  soleUsers(ns, exportReaders({ ...srcs, p: "const A = VB['sim/fields']; run(A);" }, new Set()), REG),
  {},
  'a namespace passed whole is read in full',
);
{
  // the split collector: an unticked line naming the key splits it; a ticked line, or a line of another collector, does not
  const { COLLECT } = require('../tools/lib/collect.js'),
    text =
      '- [x] From VB-7: sim/ticked: 720 lines\n- [ ] From VB-8: sim/byre: 760 lines, over 700\n- [ ] sim/goods.js: 16 exports';
  const held = [
    { id: 'VB-9', title: COLLECT.split.name, status: 'ready', text },
    { id: 'VB-10', title: COLLECT.teleport.name, status: 'ready', text: '- [ ] sim/herds: hay' },
  ];
  assert.strictEqual(splitTask('sim/byre', held), 'VB-9');
  assert.strictEqual(splitTask('sim/goods', held), 'VB-9', 'the key may carry .js');
  assert.strictEqual(splitTask('sim/ticked', held), null, 'a ticked line splits nothing');
  assert.strictEqual(splitTask('sim/by', held), null, 'a key matches whole');
  assert.strictEqual(splitTask('sim/herds', held), null, 'only the split collector counts');
  assert.strictEqual(
    splitTask('sim/byre', [{ ...held[0], status: 'done (2026-11-25)' }]),
    null,
    'a done collector splits nothing',
  );
  assert.strictEqual(
    splitTask('sim/relations', [{ id: 'VB-1', title: 'Refactor: split sim/relations by concern', status: 'ready' }]),
    null,
    'a task of its own no longer counts',
  );
}
// functionLengths (VB-381): block bodies counted and named by their enclosing names; a one-line arrow is not counted
const { functionLengths } = require('./lint-rules.js');
assert.deepStrictEqual(
  functionLengths(
    [
      'function outer(a) {',
      '  const inner = (b) => {',
      '    return b;',
      '  };',
      '  const one = (c) => c;',
      '  [a].forEach(() => {});',
      '  return inner(a);',
      '}',
      'const table = { run() {',
      '  return 1;',
      '} };',
    ].join('\n'),
  ),
  [
    { name: 'outer', line: 1, lines: 8 },
    { name: 'outer.inner', line: 2, lines: 3 },
    { name: 'outer#2', line: 6, lines: 1 },
    { name: 'table.run', line: 9, lines: 3 },
  ],
);
console.log('lintrules ok');
