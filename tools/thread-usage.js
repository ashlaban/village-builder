// Token use per project thread: keeps docs/agents/threads.json, a row a thread, and prints it with each thread's PRs and tasks.
// Usage: node tools/thread-usage.js [--file FILE] [--json]      the threads, costliest first
//        node tools/thread-usage.js --put [--file FILE] < rows  adds or replaces rows, a line each:
//                                    id|title|created|last|model|cacheRead|cacheWrite|input|output|cost
// The numbers live only in Claude Code: a session reads them with the tool get_session (claude-code-remote), one call a thread, from
// external_metadata.usage. No script or workflow reaches them. They are the whole session's, its sub-agents and restarts included.
// To bring the file up to date, in a Claude session: list_sessions gives each session's id, title, created_at and updated_at; a thread's
// row is out of date when it is missing or updated_at is later than its `last`; get_session those, then --put. A first turn has no totals
// until it ends. Leave out the "Project coordinator" sessions: their use belongs to no thread.
// id is the session's, session_...; created and last are its created_at and updated_at; cost is cost_usd, the tokens at list price.
// A thread's PRs and tasks come from git: the commits whose Claude-Session line names it, the PR each came into main by, and the VB
// numbers in their subjects. A thread with no commit has none.
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path'),
  { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..'),
  FILE = path.join(ROOT, 'docs', 'agents', 'threads.json');
const NUMBERS = ['cacheRead', 'cacheWrite', 'input', 'output', 'cost'],
  FIELDS = ['id', 'title', 'created', 'last', 'model', ...NUMBERS];

const readThreads = (file = FILE) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);

// A row from its line; throws on a line that is not one, so a slip in copying is not kept.
function parseRow(line) {
  const v = line.split('|').map((x) => x.trim()),
    r = Object.fromEntries(FIELDS.map((f, i) => [f, NUMBERS.includes(f) ? Number(v[i]) : v[i]]));
  const ok =
    v.length === FIELDS.length &&
    /^session_\w+$/.test(r.id) &&
    r.title &&
    r.model &&
    Date.parse(r.created) <= Date.parse(r.last) &&
    NUMBERS.every((f, i) => v[i + 5] !== '' && r[f] >= 0);
  if (!ok) throw new Error('not a thread row: ' + line);
  return r;
}
// The rows with the new ones in, oldest thread first, a line a row so that two refreshes merge.
function put(rows, added) {
  const by = new Map([...rows, ...added].map((r) => [r.id, r]));
  return [...by.values()].sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id));
}
const write = (rows) => '[\n' + rows.map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n';

// Per session, the PRs its commits came into main by and the tasks they name. commits: [{ hash, parents, subject, body }], every commit
// of main, its tip first. A squashed PR is one commit, "... (#N)"; a merged one brings all it adds to the first-parent line.
function workOf(commits) {
  const by = new Map(commits.map((c) => [c.hash, c])),
    line = [],
    seen = new Set(),
    out = new Map();
  for (let c = commits[0]; c; c = by.get(c.parents[0])) line.push(c);
  const note = (c, pr) => {
    for (const [id] of c.body.matchAll(/session_\w+/g)) {
      const w = out.get(id) || { prs: new Set(), tasks: new Set() };
      if (pr) w.prs.add(pr);
      for (const [t] of c.subject.matchAll(/VB-\d+/g)) w.tasks.add(t);
      out.set(id, w);
    }
  };
  for (const c of line.reverse()) {
    const m = c.subject.match(/\(#(\d+)\)$/) || c.subject.match(/^Merge pull request #(\d+)/),
      stack = [c.hash];
    while (stack.length) {
      const x = by.get(stack.pop());
      if (!x || seen.has(x.hash)) continue;
      seen.add(x.hash);
      note(x, m && +m[1]);
      stack.push(...x.parents);
    }
  }
  const sorted = (s, n) => [...s].sort((a, b) => n(a) - n(b));
  return new Map(
    [...out].map(([id, w]) => [id, { prs: sorted(w.prs, Number), tasks: sorted(w.tasks, (t) => +t.slice(3)) }]),
  );
}
function gitWork(root = ROOT) {
  let text;
  try {
    text = execFileSync('git', ['log', '--topo-order', '--format=%H%x00%P%x00%s%x00%b%x01'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (e) {
    return new Map();
  }
  return workOf(
    text
      .split('\x01')
      .map((c) => c.trimStart().split('\0'))
      .filter((c) => c.length === 4)
      .map(([hash, parents, subject, body]) => ({
        hash,
        parents: parents.split(' ').filter(Boolean),
        subject,
        body,
      })),
  );
}
// The rows with their PRs and tasks, costliest first.
const withWork = (rows, work) =>
  rows.map((r) => ({ ...r, ...(work.get(r.id) || { prs: [], tasks: [] }) })).sort((a, b) => b.cost - a.cost);

if (require.main === module) {
  const args = process.argv.slice(2),
    at = args.indexOf('--file'),
    file = at < 0 ? FILE : path.resolve(args[at + 1]);
  if (args.includes('--put')) {
    const added = fs.readFileSync(0, 'utf8').split('\n').filter(Boolean).map(parseRow),
      rows = put(readThreads(file), added);
    fs.writeFileSync(file, write(rows));
    console.log(`threads: ${added.length} rows read, ${rows.length} threads in ${path.relative(ROOT, file)}`);
  } else {
    const rows = withWork(readThreads(file), gitWork()),
      m = (n) => (n / 1e6).toFixed(2) + 'M';
    if (args.includes('--json')) process.stdout.write(JSON.stringify(rows) + '\n');
    else {
      for (const r of rows)
        console.log(
          `$${r.cost.toFixed(2).padStart(7)}  out ${m(r.output).padStart(6)}  read ${m(r.cacheRead).padStart(8)}  ${r.created.slice(0, 10)}  ${r.title}  (${r.prs.length} PRs, ${r.tasks.length} tasks)`,
        );
      console.log(`$${rows.reduce((a, r) => a + r.cost, 0).toFixed(0)} at list price, ${rows.length} threads`);
    }
  }
}
module.exports = { readThreads, parseRow, put, write, workOf, gitWork, withWork };
