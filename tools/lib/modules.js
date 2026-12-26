// The game's modules and their load order (VB-2123), read from the sources alone: nothing is kept by hand.
// files()      every module of src/ the game loads: src/**/*.ts outside src/page/, but for src/types.ts (the shared type declarations,
//              never loaded); sorted by path, as 'sim/stores.ts'
// imports(f)   the modules that module f imports at run time, in the order of its import lines (type-only imports are erased)
// loadOrder()  the order the modules run in: src/load.js imports them by path, and ES modules run each module's imports before it, in
//              the order of its import lines, so the order follows the import graph alone, with ties broken by path
const fs = require('fs'),
  path = require('path'),
  { parse } = require('acorn'),
  { readSource } = require('./source.js');
const SRC = path.join(__dirname, '../../src');
const SKIP = new Set(['load.js', 'types.ts']);

function files() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(SRC, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (rel !== 'page') walk(rel);
      } else if (/\.ts$/.test(e.name) && !SKIP.has(rel)) out.push(rel);
    }
  };
  walk('');
  return out.sort();
}
const key = (f) => f.replace(/\.[jt]s$/, '');

const cache = new Map();
function imports(f) {
  if (cache.has(f)) return cache.get(f);
  const src = readSource(path.join(SRC, f)),
    tree = parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
  const out = [];
  for (const s of tree.body)
    if (
      (s.type === 'ImportDeclaration' || s.type === 'ExportAllDeclaration' || s.type === 'ExportNamedDeclaration') &&
      s.source &&
      s.source.value.startsWith('.')
    )
      out.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), s.source.value)));
  cache.set(f, out);
  return out;
}

function loadOrder(list = files()) {
  const seen = new Set(),
    out = [];
  const visit = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const d of imports(f)) visit(d);
    out.push(f);
  };
  list.forEach(visit);
  return out;
}

// Import cycles, as lists of modules (Tarjan): an ES module in a cycle may run before what it imports has run.
function cycles(list = files()) {
  let n = 0;
  const index = {},
    low = {},
    stack = [],
    on = new Set(),
    found = [];
  const visit = (v) => {
    index[v] = low[v] = n++;
    stack.push(v);
    on.add(v);
    for (const w of imports(v))
      if (index[w] === undefined) {
        visit(w);
        low[v] = Math.min(low[v], low[w]);
      } else if (on.has(w)) low[v] = Math.min(low[v], index[w]);
    if (low[v] === index[v]) {
      const c = [];
      let w;
      do {
        w = stack.pop();
        on.delete(w);
        c.push(w);
      } while (w !== v);
      if (c.length > 1 || imports(v).includes(v)) found.push(c.reverse());
    }
  };
  for (const v of list) if (index[v] === undefined) visit(v);
  return found;
}

module.exports = { files, imports, loadOrder, cycles, key, SRC };

// The text of src/load.js, the one entry (VB-376, VB-2123): a namespace import of every module, by path, and the VB table built of them
// (the tests, the tools and the page reach a module as VB['sim/stores']). The modules run in loadOrder(); the table's order is the path's.
const ident = (k) => 'M_' + k.replace(/[^A-Za-z0-9]/g, '_');
// list: the modules to import, in the order of the lines; from: the prefix of their paths (an absolute file URL for an entry kept outside
// src/, as tests/loadorder.js's, which imports them in another order to show the order does not matter).
function loadFile(list = files(), from = './') {
  const keys = list.map(key);
  return (
    [
      '// @sys load: the one entry: imports every module of src/ and builds globalThis.VB for the tests and the page',
      '// Written by `node tools/modules.js --load` (VB-2123) from the files of src/; tests/dependencies.js checks it is current. Do not edit:',
      '// the modules run in the order of their imports (tools/lib/modules.js loadOrder), whatever the order of the lines here.',
      ...keys.map((k, i) => `import * as ${ident(k)} from '${from}${list[i]}';`),
      // first of all: it makes VB.count anew (src/vb.ts sortCounters), which VB takes as it is here
      `${ident('sim/registry')}.loaded(); // the registries join what every module declared (VB-2123)`,
      'const VB = { ...M_vb };',
      ...keys.filter((k) => k !== 'vb').map((k) => `VB['${k}'] = ${ident(k)}${k === 'sim' ? '.default' : ''};`),
      ...LOAD_TAIL,
    ].join('\n') + '\n'
  );
}
const LOAD_TAIL =
  `// Under Node (the tests and tools), setting a module's export through VB fails loudly: an ES module's exports cannot be set from outside,
// and a plain assignment in a test would otherwise do nothing. A test that replaces a function loads through tests/lib/load.js
// loadModules({ patchable: true }) (VB-377). In the page, VB['key'] is a plain copy of the module's exports, as the IIFEs' objects were,
// so the page's tests may replace what the page calls through it (tests/lib/dompage.js, the bake).
const isModule = (ns) => Object.prototype.toString.call(ns) === '[object Module]';
if (globalThis.process?.versions?.node) {
  for (const [key, ns] of Object.entries(VB))
    if (isModule(ns))
      VB[key] = new Proxy(ns, {
        set: (_, name) => {
          throw new Error(
            \`VB['\${key}'].\${String(name)} cannot be set: load through loadModules({ patchable: true }) (tests/lib/load.js)\`,
          );
        },
      });
} else for (const key of Object.keys(VB)) if (!(key in M_vb) && key !== 'sim') VB[key] = { ...VB[key] }; // the bundle's namespaces are getters
globalThis.VB = VB;
export { VB as 'module.exports' };`.split('\n');
module.exports.loadFile = loadFile;
