// Module edges for the writes map and dependency gate. Policy is separate from extraction so layers can replace load order. `node tools/dependencies.js` lists the upward calls by layer (VB-230; each module's `@sys` line, VB-1941).
require('./help.js')(__filename);
// A module's file: src/<key>.js; an import names it by a path relative to the importing module (VB-379).
function keyOfImport(from, mod) {
  const path = require('path');
  return path.posix.join(path.posix.dirname(mod), from).replace(/\.[jt]s$/, '');
}
function dependencies(tree, src, mod) {
  const out = [];
  // ES modules (VB-379): an import is an edge read at load when one of its names is used outside a function or it is a named import
  // (as `const { a } = VB['x']` was); a namespace import's name used inside a function is a lookup there, as `VB['x'].f` was.
  // `import * as VB from './vb.js'` (the counters) is not an edge.
  const ns = new Map(); // local name of a namespace import -> module key
  let esm = false;
  for (const s of tree.body)
    if (s.type === 'ImportDeclaration') {
      esm = true;
      const key = keyOfImport(s.source.value, mod);
      if (key === 'vb') continue;
      for (const sp of s.specifiers)
        if (sp.type === 'ImportNamespaceSpecifier') ns.set(sp.local.name, key);
        else
          out.push({
            key,
            line: src.slice(0, s.start).split('\n').length,
            atLoad: true,
            allowed: false,
            dynamic: false,
          });
    }
  const prop = (n) => (n.computed ? n.property.value : n.property.name);
  const line = (n) => src.slice(0, n.start).split('\n').length;
  function walk(n, parent, depth = 0, fn = null) {
    if (!n || typeof n.type !== 'string') return;
    if (/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type)) {
      depth++;
      fn = n.id?.name || (parent?.type === 'VariableDeclarator' ? parent.id.name : null);
    }
    if (n.type === 'Identifier' && ns.has(n.name) && parent?.type !== 'ImportNamespaceSpecifier') {
      const key = ns.get(n.name);
      const command =
        key === 'sim/commands' &&
        parent?.type === 'MemberExpression' &&
        parent.object === n &&
        prop(parent) === 'issue';
      out.push({ key, line: line(n), atLoad: depth === 0, allowed: command, dynamic: false });
    }
    if (
      !esm &&
      n.type === 'MemberExpression' &&
      n.object.type === 'Identifier' &&
      n.object.name === 'VB' &&
      !(parent?.type === 'AssignmentExpression' && parent.left === n)
    ) {
      const key = prop(n),
        dynamic = typeof key !== 'string';
      const command =
        key === 'sim/commands' &&
        parent?.type === 'MemberExpression' &&
        parent.object === n &&
        prop(parent) === 'issue';
      out.push({ key: dynamic ? '*' : key, line: line(n), atLoad: depth <= 1, allowed: command, dynamic });
    }
    for (const child of Object.values(n)) {
      if (Array.isArray(child)) child.forEach((c) => walk(c, n, depth, fn));
      else if (child && typeof child.type === 'string') walk(child, n, depth, fn);
    }
  }
  walk(tree, null);
  return out;
}

function violations(deps) {
  const errors = [];
  for (const d of deps) {
    for (const l of d.importSites || [])
      if (l.dynamic) {
        errors.push(`src/${d.mod}.js:${l.line} forbidden lookup of dynamic module`);
      }
    for (const key of d.imports)
      if (deps.findIndex((m) => m.mod === key) > deps.indexOf(d)) {
        const line = d.importSites?.find((s) => s.key === key)?.line || 1;
        errors.push(`src/${d.mod}.js:${line} import of later module ${key}`);
      }
    for (const l of d.lookups)
      if (l.dynamic || (l.later && !l.allowed)) {
        errors.push(`src/${d.mod}.js:${l.line} forbidden lookup of ${l.dynamic ? 'dynamic module' : l.key}`);
      }
  }
  return errors;
}

// VB-230: the layer rule (target-v2 3.1). Calls go downward; a module of a lower layer naming a higher one is an upward call, unless it is
// `issue` (the command door). Composition roots are apart. `emit` needs no exclusion: it is a call down into `sim/events` (VB-229); hook contributions join the exclusions as they land.
const fs = require('fs'),
  path = require('path');
// A module's layer is the tag of its first line, `// @sys key [layer]: ...` (VB-1941); src/layers.json holds only the layer names, in order,
// and the composition roots, which have none.
const SYS = /^\/\/ @sys (\S+)(?: \[([a-z]+)\])?: /;
function sysLines() {
  const { readSource } = require('./lib/source.js');
  return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'manifest.json'), 'utf8')).map((f) => {
    const m = SYS.exec(readSource('src/' + f).split('\n', 1)[0]) || [];
    return { file: 'src/' + f, key: f.slice(0, -path.extname(f).length), sys: m[1] || null, layer: m[2] || null };
  });
}
function loadLayers(lines = sysLines()) {
  const l = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'layers.json'), 'utf8'));
  const of = {};
  for (const s of lines) if (s.layer && l.layers.includes(s.layer)) of[s.key] = l.layers.indexOf(s.layer);
  return { names: l.layers, roots: l.roots, of };
}
function missingLayers(mods, L = loadLayers()) {
  return mods
    .filter((m) => L.of[m] === undefined && !L.roots.includes(m))
    .map((m) => `${m} has no layer: its first line is "// @sys ${m} [${L.names.join('|')}]: ..." (VB-1941)`);
}
// Upward edges as {from, to, line, kind}; deps is the list of {mod, importSites, lookups}.
function upward(deps, L = loadLayers()) {
  const out = [];
  for (const d of deps) {
    const a = L.of[d.mod];
    if (a === undefined) continue;
    const edges = [
      ...(d.importSites || []).map((s) => ({ ...s, kind: 'import' })),
      ...d.lookups.map((s) => ({ ...s, kind: 'lookup' })),
    ];
    for (const e of edges) {
      const b = L.of[e.key];
      if (e.allowed || b === undefined || b <= a) continue;
      out.push({
        from: d.mod,
        to: e.key,
        line: e.line,
        kind: e.kind,
        text: `src/${d.mod}.js:${e.line} ${L.names[a]} -> ${L.names[b]}: ${e.key}`,
      });
    }
  }
  return out;
}
// VB-1686: no decision reads an unrealised draw. The fields tagged `// @drawn FIELD (what): NAME, ...` beside their `@state`, each NAME an
// export of the tagging module that reads the draw raw, or `.prop`, a property of the state itself. drawnTags(files) parses the tags from
// [{mod, src}]; drawnReads(tree, src, mod, tags) lists where module mod names one: [{owner, name, line, text}] (the policy, who may, is the
// caller's: tests/dependencies.js). A line ending `// drawn-allow: <reason>` is exempt: a read of what has fallen by now, in a module that
// is not a natural process.
function drawnTags(files) {
  const tags = [];
  for (const { mod, src } of files)
    for (const m of src.matchAll(/^\s*\/\/ @drawn (\S+)[^:\n]*:\s*([^\n]+)$/gm))
      tags.push({
        owner: mod,
        field: m[1],
        names: m[2]
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      });
  return tags;
}
function drawnReads(tree, src, mod, tags) {
  const out = [],
    line = (n) => src.slice(0, n.start).split('\n').length;
  const key = (n) => (n.computed ? (n.property.type === 'Literal' ? n.property.value : null) : n.property.name);
  const ownerOf = (n, alias) => {
    if (!n) return null;
    if (n.type === 'MemberExpression' && n.object.type === 'Identifier' && n.object.name === 'VB') return key(n);
    return n.type === 'Identifier' && alias.has(n.name) ? alias.get(n.name) : null;
  };
  const lines = src.split('\n'),
    allowed = (n) => /\/\/ drawn-allow: \S/.test(lines[line(n) - 1] || '');
  const alias = new Map(),
    taken = new WeakSet(),
    found = (owner, name, n) => {
      if (allowed(n)) return;
      for (const t of tags)
        if (
          t.owner !== mod &&
          (name.startsWith('.') ? t.names.includes(name) : t.owner === owner && t.names.includes(name))
        )
          out.push({
            owner: t.owner,
            name,
            line: line(n),
            text: `src/${mod}.js:${line(n)} reads ${t.field}'s draw (${name}, ${t.owner})`,
          });
    };
  // ES modules (VB-379): `import { frostDay } from './weather.js'` names it; `import * as W` makes W an alias of the module
  for (const s of tree.body || [])
    if (s.type === 'ImportDeclaration') {
      const owner = keyOfImport(s.source.value, mod);
      for (const sp of s.specifiers)
        if (sp.type === 'ImportNamespaceSpecifier') alias.set(sp.local.name, owner);
        else if (sp.type === 'ImportSpecifier') found(owner, sp.imported.name ?? sp.imported.value, sp);
    }
  function walk(n) {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'ImportDeclaration') return;
    if (n.type === 'VariableDeclarator' && n.init) {
      const o = ownerOf(n.init, alias);
      if (o && n.id.type === 'Identifier') alias.set(n.id.name, o);
      if (o && n.id.type === 'ObjectPattern') {
        taken.add(n.id);
        for (const p of n.id.properties) if (p.type === 'Property' && !p.computed) found(o, p.key.name, p);
      }
    }
    if (n.type === 'ObjectPattern' && !taken.has(n))
      for (const p of n.properties)
        if (p.type === 'Property' && !p.computed && p.key.type === 'Identifier') found(null, '.' + p.key.name, p);
    if (n.type === 'MemberExpression') {
      const k = key(n),
        o = ownerOf(n.object, alias);
      if (typeof k === 'string') found(o, o ? k : '.' + k, n);
    }
    for (const child of Object.values(n)) {
      if (Array.isArray(child)) child.forEach(walk);
      else if (child && typeof child.type === 'string') walk(child);
    }
  }
  walk(tree);
  return out;
}
module.exports = {
  dependencies,
  keyOfImport,
  violations,
  SYS,
  sysLines,
  loadLayers,
  missingLayers,
  upward,
  drawnTags,
  drawnReads,
};
if (require.main === module) {
  const { build } = require('./writes.js'),
    r = build(),
    up = upward(r.deps);
  const n = r.deps.reduce((t, d) => t + d.lookups.length + (d.importSites || []).length, 0);
  console.log(up.map((u) => u.text).join('\n') + `\n${up.length} upward of ${n} edges`);
}
