// @suite fast
// tools/thread-usage.js on constructed rows and commits: a row is read or refused, a refresh replaces a thread's row, and a thread's PRs
// and tasks come from the commits that name its session, squashed or merged.
const assert = require('assert');
const { parseRow, put, write, workOf, withWork, readThreads } = require('../tools/thread-usage.js');

const line = (id, last, cost) => `session_${id}|A thread|2026-12-01T10:00Z|${last}|claude-opus-5-5|100|20|3|4|${cost}`;
const a = parseRow(line('a', '2026-12-01T11:00Z', 1.5));
assert.ok(a.id === 'session_a' && a.cacheRead === 100 && a.output === 4 && a.cost === 1.5, 'a line is a row');
for (const bad of [
  line('a', '2026-12-01T11:00Z', ''),
  line('a', '2026-12-01T11:00Z', 'x'),
  line('a', '2026-11-30T11:00Z', 1),
  line('a', '2026-12-01T11:00Z', 1) + '|9',
])
  assert.throws(
    () => parseRow(bad),
    /not a thread row/,
    'a number missing or wrong, a thread that ends before it starts, a column too many',
  );

const b = { ...a, id: 'session_b', created: '2026-11-30T10:00Z', cost: 9 },
  later = { ...a, last: '2026-12-02T11:00Z', cost: 2 },
  rows = put([a, b], [later]);
assert.deepStrictEqual(
  rows.map((r) => [r.id, r.cost]),
  [
    ['session_b', 9],
    ['session_a', 2],
  ],
  'a refresh replaces the row, oldest thread first',
);
assert.deepStrictEqual(JSON.parse(write(rows)), rows, 'the file is JSON');

// main: root, then PR 1 squashed (a), then PR 2 merged with two commits (a's and b's), then a commit with no PR
const by = (id) => `Claude-Session: https://claude.ai/code/session_${id}`,
  c = (hash, parents, subject, body = '') => ({ hash, parents, subject, body });
const work = workOf([
  c('m4', ['m3'], 'VB-009: straight to main', by('b')),
  c('m3', ['m2', 'x2'], 'Merge pull request #2 from someone/branch'),
  c('x2', ['x1'], 'VB-010: more (VB-003)', by('b')),
  c('x1', ['m2'], 'Tidy', by('a')),
  c('m2', ['m1'], 'A thing (VB-002) (#1)', by('a')),
  c('m1', [], 'Root (#7)', 'no session'),
]);
assert.deepStrictEqual(
  work.get('session_a'),
  { prs: [1, 2], tasks: ['VB-002'] },
  'a squashed PR, and a share of a merged one',
);
assert.deepStrictEqual(
  work.get('session_b'),
  { prs: [2], tasks: ['VB-003', 'VB-009', 'VB-010'] },
  'the tasks in order of number, and a commit outside a PR',
);
const all = withWork([a, { ...b, id: 'session_none' }], work);
assert.ok(
  all[0].id === 'session_none' && all[0].prs.length === 0 && all[1].prs.length === 2,
  'costliest first; no commit, no PR',
);

// the file kept in the repository
const kept = readThreads();
assert.ok(kept.length > 0 && new Set(kept.map((r) => r.id)).size === kept.length, 'a row a thread');
kept.forEach((r) => parseRow(Object.values(r).join('|')));
console.log('thread usage ok');
