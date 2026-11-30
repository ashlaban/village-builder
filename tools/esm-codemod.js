// usage: node tools/esm-codemod.js --out DIR | --in-place [--report]
// VB-376: turns every module of src/manifest.json from `VB['key'] = (() => { ... return { ... }; })();` into a file with `import` and
// `export`, and writes src/load.js as the one entry that imports them in manifest order and builds globalThis.VB for the tests and the
// page. --out DIR writes a converted copy of src/ (the rest of src/ copied as it is); --in-place rewrites src/ (VB-378's window). It is
// re-run on any later main, never edited by hand after; it is deleted once the switch is merged (VB-378).
// Rules it keeps:
// - The order of evaluation is the manifest's: a module imports only modules listed before it (else it fails), so with the entry importing
//   in manifest order every import is already evaluated when a module runs (Kim, VB-1943: the order of KINDS, subscribers, rules is state).
// - `const { a, b: c } = VB['x']` at the top of the module becomes `import { a, b as c } from './x.js'`; `const X = VB['x']` becomes
//   `import * as X`; any other `VB['x']` (inside a function) becomes a namespace import `M_x` read at the call, as the lookup was.
// - `VB.counter`, `VB.count`, `VB.migration` stay as written, through `import * as VB from './vb.js'`.
// - The returned object's names become `export { ... }`; an entry that is not a name (`PAGE: [...]`) becomes `export const`.
// Bodies are not re-indented here: `npm run format` does it after.
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path'),
  acorn = require('acorn');

const ROOT = path.join(__dirname, '..'),
  SRC = path.join(ROOT, 'src');
const args = process.argv.slice(2);
const outDir = args.includes('--in-place')
  ? SRC
  : args.includes('--out')
    ? path.resolve(args[args.indexOf('--out') + 1])
    : null;
if (!outDir) throw new Error('usage: node tools/esm-codemod.js --out DIR | --in-place [--report]');

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
const keyOf = (file) => file.replace(/\.js$/, '');
const index = new Map(manifest.map((f, i) => [keyOf(f), i]));
const problems = [];
const report = { modules: 0, named: 0, namespace: 0, late: 0, exports: 0, constExports: 0 };

const isVBKey = (n) =>
  n &&
  n.type === 'MemberExpression' &&
  n.computed &&
  n.object.type === 'Identifier' &&
  n.object.name === 'VB' &&
  n.property.type === 'Literal';
function walk(node, visit, parent = null) {
  if (!node || typeof node.type !== 'string') return;
  visit(node, parent);
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, visit, node);
    else if (v && typeof v.type === 'string') walk(v, visit, node);
  }
}
const nsName = (key) => 'M_' + key.replace(/[^A-Za-z0-9]/g, '_');
function rel(fromFile, toKey) {
  let r = path.posix.relative(path.posix.dirname(fromFile), toKey + '.js');
  return r.startsWith('.') ? r : './' + r;
}
function applyEdits(text, edits) {
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  for (let i = 1; i < edits.length; i++)
    if (edits[i].end > edits[i - 1].start) throw new Error(`overlapping edits at ${edits[i].start}`);
  for (const e of edits) text = text.slice(0, e.start) + e.text + text.slice(e.end);
  return text;
}

// vb.js: the counters and migrations, as exports of their own (the page and tests still read them as VB.count etc. through src/load.js).
function convertVB(text) {
  const lines = text.split('\n').filter((l) => !/^var VB = /.test(l));
  const out = lines
    .map((l) => l.replace(/^VB\.(\w+) = /, 'export const $1 = ').replace(/^VB\.(\w+)\(\);$/, '$1();'))
    .map((l) => (l.startsWith('//') ? l : l.replace(/\bVB\.(\w+)/g, '$1')))
    .join('\n');
  acorn.parse(out, { ecmaVersion: 'latest', sourceType: 'module' });
  return out;
}

// The wrapper: `VB['key'] = (() => {...})();` or `const Name = (() => {...})();` (gen, culture, sim).
function findWrapper(ast) {
  for (const s of ast.body) {
    if (
      s.type === 'ExpressionStatement' &&
      s.expression.type === 'AssignmentExpression' &&
      isVBKey(s.expression.left)
    ) {
      const call = s.expression.right;
      if (call.type === 'CallExpression' && call.callee.type === 'ArrowFunctionExpression' && !call.arguments.length)
        return { stmt: s, fn: call.callee, name: null };
    }
    if (s.type === 'VariableDeclaration' && s.declarations.length === 1) {
      const d = s.declarations[0];
      if (
        d.init?.type === 'CallExpression' &&
        d.init.callee.type === 'ArrowFunctionExpression' &&
        !d.init.arguments.length
      )
        return { stmt: s, fn: d.init.callee, name: d.id.name };
    }
  }
  return null;
}

const exportsOf = new Map(); // key -> Set of exported names (for sim.js's PAGE list)

function convert(file) {
  const key = keyOf(file),
    me = index.get(key);
  const text = fs.readFileSync(path.join(SRC, file), 'utf8');
  if (file === 'vb.js') return convertVB(text);
  const ast = acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'script' });
  const wrap = findWrapper(ast);
  if (!wrap) throw new Error(`${file}: no module wrapper found`);
  const body = wrap.fn.body.body;
  const edits = [];
  const imports = new Map(); // module key -> { named: [[imported, local]], ns: Set(local) }
  const need = (k) => {
    if (!index.has(k)) throw new Error(`${file}: VB['${k}'] is not a manifest module`);
    if (k !== key && index.get(k) > me) problems.push(`${file}: reads ${k}, listed later in the manifest`);
    if (!imports.has(k)) imports.set(k, { named: [], ns: new Set() });
    return imports.get(k);
  };
  let usesVBProps = false;
  const handled = new Set(); // VB['x'] nodes already turned into imports
  const late = []; // edits inside functions, applied inside any larger edit that covers them (sub)
  const sub = (start, end) => {
    const inside = late.filter((e) => e.start >= start && e.end <= end);
    for (const e of inside) late.splice(late.indexOf(e), 1);
    return applyEdits(
      text.slice(start, end),
      inside.map((e) => ({ ...e, start: e.start - start, end: e.end - start })),
    );
  };
  // Which top-level declarators become imports (decided first, so that the lookups inside functions skip them).
  for (const s of body) {
    if (s.type !== 'VariableDeclaration' || s.kind !== 'const') continue;
    for (const d of s.declarations)
      if (
        isVBKey(d.init) &&
        (d.id.type === 'Identifier' ||
          (d.id.type === 'ObjectPattern' &&
            d.id.properties.every((p) => p.type === 'Property' && !p.computed && p.value.type === 'Identifier')))
      )
        handled.add(d.init);
  }

  // 2. Every other VB['x'] (inside functions, or not a plain declaration) reads a namespace import at the place it was.
  walk(ast, (n, parent) => {
    if (isVBKey(n) && !handled.has(n)) {
      if (parent && parent.type === 'AssignmentExpression' && parent.left === n) return; // the wrapper's own registration
      const k = n.property.value;
      need(k).ns.add(nsName(k));
      report.late++;
      late.push({ start: n.start, end: n.end, text: nsName(k) });
    }
    if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'VB')
      usesVBProps = true;
  });

  // 1. Top-level declarations of the module body that read VB['x'].
  for (const s of body) {
    if (s.type !== 'VariableDeclaration' || s.kind !== 'const') continue;
    const keep = [];
    let changed = false;
    for (const d of s.declarations) {
      if (!handled.has(d.init)) {
        keep.push(d);
        continue;
      }
      const k = d.init.property.value;
      if (d.id.type === 'Identifier') {
        need(k).ns.add(d.id.name);
        report.namespace++;
      } else if (
        d.id.type === 'ObjectPattern' &&
        d.id.properties.every((p) => p.type === 'Property' && !p.computed && p.value.type === 'Identifier')
      ) {
        for (const p of d.id.properties) need(k).named.push([p.key.name ?? p.key.value, p.value.name]);
        report.named++;
      }
      changed = true;
    }
    if (!changed) continue;
    const kept = keep.map((d) => sub(d.start, d.end)).join(', ');
    edits.push({ start: s.start, end: s.end, text: kept ? `const ${kept};` : '' });
  }

  // 3. The returned object becomes the exports.
  const ret = body.at(-1);
  if (!ret || ret.type !== 'ReturnStatement') throw new Error(`${file}: the wrapper does not end in a return`);
  let obj = ret.argument,
    objName = null;
  if (obj.type === 'Identifier') {
    objName = obj.name;
    const decl = body.find(
      (s) => s.type === 'VariableDeclaration' && s.declarations.some((d) => d.id.name === objName),
    );
    obj = decl?.declarations.find((d) => d.id.name === objName).init;
  }
  const names = new Set();
  let exportText;
  if (
    obj?.type === 'ObjectExpression' &&
    obj.properties.every((p) => p.type === 'Property' && !p.computed && p.kind === 'init')
  ) {
    const list = [],
      consts = [];
    for (const p of obj.properties) {
      const name = p.key.name ?? p.key.value;
      names.add(name);
      if (objName) list.push(name === p.value.name ? name : `${p.value.name} as ${name}`);
      else if (p.value.type === 'Identifier') list.push(p.value.name === name ? name : `${p.value.name} as ${name}`);
      else {
        consts.push(`const X_${name} = ${sub(p.value.start, p.value.end)};`);
        list.push(`X_${name} as ${name}`);
        report.constExports++;
      }
    }
    if (objName && obj.properties.some((p) => p.value.type !== 'Identifier'))
      throw new Error(`${file}: the returned ${objName} holds an entry that is not a name`);
    report.exports += names.size;
    exportText = [...consts, list.length ? `export { ${list.join(', ')} };` : ''].filter(Boolean).join('\n');
    if (wrap.name)
      exportText += `\nconst ${wrap.name} = { ${list
        .map((e) => {
          const [l, n = l] = e.split(' as ');
          return l === n ? n : `${n}: ${l}`;
        })
        .join(', ')} };`;
  } else if (wrap.name) {
    // sim.js: the object is joined at load from the modules' PAGE lists, so it is the module's default export.
    exportText = `const ${wrap.name} = ${sub(ret.argument.start, ret.argument.end)};\nexport default ${wrap.name};`;
  } else throw new Error(`${file}: the wrapper returns something other than an object of names`);
  exportsOf.set(key, names);
  edits.push({ start: ret.start, end: ret.end, text: exportText });

  // 4. The wrapper's head and tail go; the statements after it that registered the module go too (gen, culture, sim keep the global).
  edits.push({ start: wrap.stmt.start, end: wrap.fn.body.start + 1, text: '' });
  edits.push({ start: wrap.fn.body.end - 1, end: wrap.stmt.end, text: '' });
  for (const s of ast.body) {
    if (s === wrap.stmt) continue;
    const src = text.slice(s.start, s.end);
    if (/^VB\[/.test(src) || /typeof module/.test(src)) edits.push({ start: s.start, end: s.end, text: '' });
    else if (s.start > wrap.stmt.end && !/^if \(typeof globalThis/.test(src))
      problems.push(`${file}: a statement after the wrapper is kept as it is: ${src.slice(0, 60)}`);
  }

  // 5. sim.js reads the PAGE lists of every module before it, in manifest order: from its own imports now, not from the VB object.
  let pageList = '';
  if (key === 'sim') {
    const at = text.indexOf('Object.entries(VB)');
    if (at < 0) throw new Error('sim.js: Object.entries(VB) not found');
    const pages = manifest
      .slice(0, me)
      .map(keyOf)
      .filter((k) => exportsOf.get(k)?.has('PAGE'));
    for (const k of pages) need(k).ns.add(nsName(k));
    pageList = `\n// The modules that give the page names (PAGE), in manifest order: what Object.entries(VB) gave before the move to imports (VB-376).\nconst PAGE_MODULES = [\n${pages.map((k) => `  ['${k}', ${nsName(k)}],`).join('\n')}\n];`;
    edits.push({ start: at, end: at + 'Object.entries(VB)'.length, text: 'PAGE_MODULES' });
  }

  edits.push(...late);
  // 6. The imports, after the @sys line, in manifest order.
  const lines = [];
  if (usesVBProps) lines.push(`import * as VB from '${rel(file, 'vb')}';`);
  for (const k of [...imports.keys()].sort((a, b) => index.get(a) - index.get(b))) {
    const { named, ns } = imports.get(k),
      from = rel(file, k);
    for (const local of ns) lines.push(`import * as ${local} from '${from}';`);
    if (named.length)
      lines.push(`import { ${named.map(([i, l]) => (i === l ? i : `${i} as ${l}`)).join(', ')} } from '${from}';`);
  }
  const head = text.indexOf('\n') + 1;
  edits.push({
    start: head,
    end: head,
    text: lines.join('\n') + (lines.length ? '\n' : '') + (pageList ? pageList.slice(1) + '\n' : ''),
  });
  report.modules++;
  const out = applyEdits(text, edits);
  try {
    acorn.parse(out, { ecmaVersion: 'latest', sourceType: 'module' });
  } catch (e) {
    throw new Error(`${file}: the converted text does not parse as a module: ${e.message}`);
  }
  return out;
}

// src/load.js: the one entry. It imports every module in manifest order (so they evaluate in that order) and builds globalThis.VB, the
// namespace object the tests, the tools and the page script read: VB['sim/x'] is the module's namespace, VB.count and the like vb.js's.
function loader() {
  const lines = [
    '// @sys load: the one entry: imports every module of src/manifest.json in its order and builds globalThis.VB for the tests and the page',
    '// Written by tools/esm-codemod.js (VB-376); a module added later is imported here, at its place in the manifest (tests/dependencies.js).',
  ];
  manifest.forEach((f) => lines.push(`import * as ${nsName(keyOf(f))} from './${f}';`));
  lines.push('', `const VB = { ...${nsName('vb')} };`);
  for (const f of manifest.slice(1)) {
    const k = keyOf(f);
    lines.push(`VB['${k}'] = ${exportsOf.get(k)?.size === 0 && k === 'sim' ? nsName(k) + '.default' : nsName(k)};`);
  }
  lines.push('globalThis.VB = VB;', "export { VB as 'module.exports' };", '');
  return lines.join('\n');
}

fs.mkdirSync(outDir, { recursive: true });
if (outDir !== SRC) fs.cpSync(SRC, outDir, { recursive: true });
const results = new Map();
for (const f of manifest) results.set(f, convert(f));
if (problems.some((p) => /listed later/.test(p))) {
  console.error(problems.join('\n'));
  process.exit(1);
}
for (const [f, out] of results) fs.writeFileSync(path.join(outDir, f), out);
fs.writeFileSync(path.join(outDir, 'load.js'), loader());
fs.writeFileSync(path.join(outDir, 'package.json'), '{ "type": "module" }\n');
console.log(
  `converted ${report.modules + 1} modules into ${outDir}: ${report.named} named and ${report.namespace} namespace imports at the top, ` +
    `${report.late} lookups inside functions, ${report.exports} exports (${report.constExports} as const)`,
);
if (problems.length) console.log('kept as they are:\n  ' + problems.join('\n  '));
