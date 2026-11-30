// Duplicated functions in the simulation (VB-2125): every function of the manifest's modules (src/manifest.json; not the page), read
// through readSource (VB-373) and parsed by acorn, in three ranked lists of clusters:
//   exact  the same syntax tree once names and literals are blanked (a function nested in an exact clone is not listed again)
//   near   the share of 5-token runs (names and literals blanked) two functions have in common, over the larger one's runs, is at
//          least NEAR (0.7), so the two are of a size; a run found in more than 50 functions (boilerplate) is not counted; pairs are
//          joined into clusters; functions of under MIN_NEAR tokens are left out, and exact clones are compared once
//   job    functions in different modules that call the same set of functions and read the same set of fields (property names), with
//          at least MIN_JOB of the two together: the same job done twice, whatever the code looks like
// A cluster's weight is the tokens it repeats: the sum of its members' sizes less the largest. Lists are ranked by weight.
// node tools/clones.js [--top N] [--json] [--only exact|near|job]
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path');
const { readSource } = require('./lib/source.js');

const ROOT = path.join(__dirname, '..');
const NEAR = 0.7,
  K = 5,
  MIN_EXACT = 25,
  MIN_NEAR = 40,
  MIN_JOB = 4,
  MIN_JOB_TOKENS = 20;

// The functions of one module's source: { mod, name, line, end, start, stop, tokens (blanked), shape (exact key), calls, fields, parent }.
function functionsOf(mod, src) {
  const acorn = require('acorn');
  const tree = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const toks = [];
  for (const t of acorn.tokenizer(src, { ecmaVersion: 'latest', sourceType: 'module' })) {
    const ty = t.type.label;
    const v =
      ty === 'name' || ty === 'privateId'
        ? 'I'
        : ty === 'num' || ty === 'string' || ty === 'template' || ty === 'regexp' || ty === 'bigint'
          ? 'L'
          : t.type.keyword || ty;
    toks.push({ s: t.start, v });
  }
  const tokensIn = (a, b) => {
    let lo = 0,
      hi = toks.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (toks[m].s < a) lo = m + 1;
      else hi = m;
    }
    const out = [];
    for (let i = lo; i < toks.length && toks[i].s < b; i++) out.push(toks[i].v);
    return out;
  };
  const shapeOf = (node) =>
    JSON.stringify(node, (k, v) =>
      k === 'start' || k === 'end' || k === 'loc' || k === 'raw' || k === 'cooked'
        ? undefined
        : k === 'name' && typeof v === 'string'
          ? 'I'
          : k === 'value' && v !== null && typeof v !== 'object'
            ? 'L'
            : k === 'regex' || k === 'bigint'
              ? 'L'
              : v,
    );
  const fns = [];
  const nameOf = (node, ancestors) => {
    if (node.id) return node.id.name;
    const p = ancestors[ancestors.length - 2];
    if (p?.type === 'VariableDeclarator' && p.id.type === 'Identifier') return p.id.name;
    if ((p?.type === 'Property' || p?.type === 'MethodDefinition') && p.key)
      return p.key.name ?? String(p.key.value ?? '(computed)');
    if (p?.type === 'AssignmentExpression' && p.left.type === 'MemberExpression' && !p.left.computed)
      return p.left.property.name;
    return '(anonymous)';
  };
  const visit = (node, ancestors) => {
    const parent = [...ancestors]
      .reverse()
      .slice(1)
      .find((a) => /Function/.test(a.type));
    const calls = new Set(),
      fields = new Set();
    walk(node.body, (n) => {
      if (n.type === 'CallExpression') {
        const f = n.callee;
        if (f.type === 'Identifier') calls.add(f.name);
        else if (f.type === 'MemberExpression' && !f.computed) calls.add('.' + f.property.name);
      } else if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier')
        fields.add(n.property.name);
    });
    for (const c of calls) if (c.startsWith('.')) fields.delete(c.slice(1));
    fns.push({
      mod,
      name: nameOf(node, ancestors),
      line: node.loc.start.line,
      end: node.loc.end.line,
      start: node.start,
      stop: node.end,
      node,
      tokens: tokensIn(node.start, node.end),
      shape: null,
      calls,
      fields,
      parentAt: parent ? parent.start : null,
    });
  };
  walk(tree, (n, ancestors) => {
    if (/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type)) visit(n, ancestors);
  });
  for (const f of fns) {
    f.shape = f.tokens.length >= MIN_EXACT ? shapeOf({ params: f.node.params, body: f.node.body }) : null;
    delete f.node;
  }
  const at = new Map(fns.map((f) => [f.start, f]));
  for (const f of fns) f.parent = f.parentAt === null ? null : at.get(f.parentAt) || null;
  return fns;
}

// Every node under root, in source order, with its ancestors (root first, the node last).
function walk(root, fn, ancestors = []) {
  const path = [...ancestors, root];
  fn(root, path);
  for (const k of Object.keys(root)) {
    if (k === 'loc') continue;
    const v = root[k];
    if (Array.isArray(v)) {
      for (const c of v) if (c && typeof c.type === 'string') walk(c, fn, path);
    } else if (v && typeof v.type === 'string') walk(v, fn, path);
  }
}

const weightOf = (members) => {
  const sizes = members.map((f) => f.tokens.length).sort((a, b) => b - a);
  return sizes.slice(1).reduce((a, b) => a + b, 0);
};

function exactClusters(fns) {
  const by = new Map();
  for (const f of fns) if (f.shape) by.set(f.shape, [...(by.get(f.shape) || []), f]);
  const groups = [...by.values()].filter((g) => g.length > 1);
  // a function nested in a member of another exact cluster is that cluster's, not one of its own
  const inCluster = new Set(groups.flat());
  const nestedIn = (f) => {
    for (let p = f.parent; p; p = p.parent) if (inCluster.has(p)) return true;
    return false;
  };
  return groups
    .filter((g) => !g.every(nestedIn))
    .map((members) => ({ kind: 'exact', members, weight: weightOf(members), score: 1 }));
}

function shingles(tokens) {
  const s = new Set();
  for (let i = 0; i + K <= tokens.length; i++) s.add(tokens.slice(i, i + K).join(' '));
  return s;
}

function nearClusters(fns, exact) {
  // exact clones stand for themselves once: their first member is compared, the rest are left out
  const twin = new Set(exact.flatMap((c) => c.members.slice(1)));
  const pool = fns.filter((f) => f.tokens.length >= MIN_NEAR && !twin.has(f));
  const sh = pool.map((f) => shingles(f.tokens));
  const index = new Map();
  sh.forEach((s, i) => {
    for (const g of s) index.set(g, [...(index.get(g) || []), i]);
  });
  // a run shared by very many functions (boilerplate) says nothing: runs in more than 50 functions are not counted
  const informative = sh.map((s) => [...s].filter((g) => index.get(g).length <= 50).length);
  const parent = pool.map((_, i) => i),
    find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const pairs = new Map();
  sh.forEach((s, i) => {
    const common = new Map();
    for (const g of s) {
      const list = index.get(g);
      if (list.length > 50) continue;
      for (const j of list) if (j > i) common.set(j, (common.get(j) || 0) + 1);
    }
    for (const [j, n] of common) {
      if (Math.min(informative[i], informative[j]) < 10) continue;
      const score = n / Math.max(informative[i], informative[j]);
      if (score < NEAR) continue;
      // a function and one nested in it are not clones of each other
      if (isWithin(pool[i], pool[j]) || isWithin(pool[j], pool[i])) continue;
      pairs.set(i + ',' + j, score);
      parent[find(i)] = find(j);
    }
  });
  const groups = new Map();
  pool.forEach((f, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) || []), i]);
  });
  const out = [];
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    let sum = 0,
      n = 0;
    for (const [k, v] of pairs) {
      const [a, b] = k.split(',').map(Number);
      if (idx.includes(a) && idx.includes(b)) ((sum += v), n++);
    }
    const members = idx.map((i) => pool[i]);
    // a cluster wholly inside the members of an exact cluster or of another near cluster is left to that one (filtered below)
    out.push({ kind: 'near', members, weight: weightOf(members), score: n ? sum / n : 0 });
  }
  const all = new Set(out.flatMap((c) => c.members));
  return out.filter((c) => !c.members.every((f) => ancestors(f).some((p) => all.has(p))));
}

const ancestors = (f) => {
  const out = [];
  for (let p = f.parent; p; p = p.parent) out.push(p);
  return out;
};
const isWithin = (inner, outer) => inner.mod === outer.mod && inner.start >= outer.start && inner.stop <= outer.stop;

function jobClusters(fns) {
  const by = new Map();
  for (const f of fns) {
    if (f.tokens.length < MIN_JOB_TOKENS || f.calls.size + f.fields.size < MIN_JOB) continue;
    const key = [...f.calls].sort().join(',') + '|' + [...f.fields].sort().join(',');
    by.set(key, [...(by.get(key) || []), f]);
  }
  const out = [];
  for (const members of by.values()) {
    if (new Set(members.map((f) => f.mod)).size < 2) continue;
    out.push({ kind: 'job', members, weight: weightOf(members), score: 1 });
  }
  // a cluster whose members all sit in members of another job cluster is left to it
  const all = new Set(out.flatMap((c) => c.members));
  return out.filter((c) => !c.members.every((f) => ancestors(f).some((p) => all.has(p))));
}

function scan(files) {
  const fns = [];
  for (const [mod, src] of files) fns.push(...functionsOf(mod, src));
  const exact = exactClusters(fns);
  // a member nested in another member of its cluster is the same code counted twice: the outer one stands for both
  const outer = (list) =>
    list
      .map((c) => {
        const set = new Set(c.members);
        const members = c.members.filter((f) => !ancestors(f).some((p) => set.has(p)));
        return { ...c, members, weight: weightOf(members) };
      })
      .filter((c) => c.members.length > 1 && (c.kind !== 'job' || new Set(c.members.map((f) => f.mod)).size > 1));
  const rank = (list) => outer(list).sort((a, b) => b.weight - a.weight || b.members.length - a.members.length);
  return {
    functions: fns.length,
    exact: rank(exact),
    near: rank(nearClusters(fns, exact)),
    job: rank(jobClusters(fns)),
  };
}

function manifestFiles() {
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/manifest.json'), 'utf8'));
  return man.map((f) => [f.replace(/\.[jt]s$/, ''), readSource(path.join('src', f))]);
}

const where = (f) => `${f.mod}:${f.line}-${f.end} ${f.name} (${f.tokens.length} tokens)`;

if (require.main === module) {
  const args = process.argv.slice(2);
  const top = args.includes('--top') ? Number(args[args.indexOf('--top') + 1]) : 20;
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const r = scan(manifestFiles());
  if (args.includes('--json')) {
    const plain = (c) => ({
      ...c,
      members: c.members.map((f) => ({ mod: f.mod, name: f.name, line: f.line, end: f.end, tokens: f.tokens.length })),
    });
    console.log(
      JSON.stringify(
        { functions: r.functions, exact: r.exact.map(plain), near: r.near.map(plain), job: r.job.map(plain) },
        null,
        1,
      ),
    );
  } else {
    console.log(
      `${r.functions} functions; clusters: ${r.exact.length} exact, ${r.near.length} near, ${r.job.length} same job`,
    );
    for (const kind of ['exact', 'near', 'job']) {
      if (only && only !== kind) continue;
      const list = r[kind];
      console.log(
        `\n${kind} (top ${Math.min(top, list.length)} of ${list.length}; repeated tokens ${list.reduce((a, c) => a + c.weight, 0)})`,
      );
      for (const c of list.slice(0, top)) {
        console.log(
          `- weight ${c.weight}${kind === 'near' ? `, overlap ${c.score.toFixed(2)}` : ''}, ${c.members.length} functions`,
        );
        for (const f of c.members) console.log('    ' + where(f));
      }
    }
  }
}

module.exports = { scan, functionsOf, NEAR, K };
