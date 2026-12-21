// Node tools install probes before later modules capture their dependencies, and tests replace a module's function for a while
// (VB-375, VB-377). loadModules({ wrap }) decorates named exports as each module finishes loading, before the modules after it run;
// loadModules({ patchable: true }) makes VB['sim/x'].f = g work after load. Both work on the modules as IIFEs on the VB object and,
// after the move to ES modules (VB-376), on real modules: there an ES module's exports cannot be set from outside, so a load hook
// (module.registerHooks, used only here, never by the game or the page) turns each exported binding of src/ into one the module can
// set, adds a setter, and calls back as each module finishes. A replaced function is seen by the other modules, never by the module's
// own calls, as with the IIFEs.
const fs = require('fs'),
  path = require('path');
const SRC = '../../src/load.js';
const SRC_DIR = path.join(__dirname, '../../src');
const ESM = fs.existsSync(path.join(SRC_DIR, 'package.json'));

// loadModules({ source }): source[key](js) rewrites module key's plain JavaScript before it loads (tools/where.js: a probe on the
// calendar's compiled entries, which no export reaches); the rewrite must find what it looks for, or throw.
function loadModules({ wrap = {}, patchable = false, source = {} } = {}) {
  const hooked = Object.keys(wrap).length > 0 || patchable || Object.keys(source).length > 0;
  if (require.cache[require.resolve(SRC)]) {
    if (hooked) throw new Error('Install module hooks before loading the simulation');
    return require(SRC);
  }
  if (!hooked) return require(SRC);
  globalThis.VB_HOOKED = true; // tests/lib/worlds.js generates anew under hooks
  if (!ESM && Object.keys(source).length) throw new Error('source rewrites need the ES modules');
  return ESM ? loadPatchable(wrap, source) : loadIIFE(wrap, patchable);
}

function loadIIFE(wrap) {
  const seen = new Set();
  globalThis.VB_AFTER_MODULE = (key) => {
    if (!wrap[key]) return;
    seen.add(key);
    const mod = globalThis.VB[key];
    for (const [name, decorate] of Object.entries(wrap[key])) {
      if (typeof mod?.[name] !== 'function') throw new Error(key + '.' + name + ' is not exported');
      mod[name] = decorate(mod[name]);
    }
  };
  try {
    const VB = require(SRC);
    for (const key of Object.keys(wrap)) if (!seen.has(key)) throw new Error(key + ' is not a module of src/');
    return VB;
  } finally {
    delete globalThis.VB_AFTER_MODULE;
  }
}

// The load hook's rewrite of one module. Each `export { local as name }` becomes `let VB_E_name = local; export { VB_E_name as name }`, so
// that a setter VB_SET(name, value) can replace what other modules import, while the module's own calls keep its local function: as with
// the IIFEs, where a wrap or a patch reached the modules that read it from VB and never the module's own calls. A last line reports the
// module to the loader with its setter and getter, so wraps apply before the modules after it run.
function patchableSource(text, key) {
  const acorn = require('acorn');
  const ast = acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'module' });
  const names = [],
    edits = [];
  for (const s of ast.body) {
    if (s.type !== 'ExportNamedDeclaration' || s.source) continue;
    if (s.declaration) throw new Error(`${key}: export of a declaration is not patchable; export a list`);
    const lets = [],
      list = [];
    for (const sp of s.specifiers) {
      const name = sp.exported.name ?? sp.exported.value;
      names.push(name);
      lets.push(`let VB_E_${name} = ${sp.local.name};`);
      list.push(`VB_E_${name} as ${name}`);
    }
    edits.push({ start: s.start, end: s.end, text: `${lets.join(' ')}\nexport { ${list.join(', ')} };` });
  }
  let out = text;
  for (const e of edits.sort((x, y) => y.start - x.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  const sets = names.map((n) => `case ${JSON.stringify(n)}: VB_E_${n} = value; return;`).join(' ');
  const gets = names.map((n) => `case ${JSON.stringify(n)}: return VB_E_${n};`).join(' ');
  return (
    out +
    `\nfunction VB_GET(name) { switch (name) { ${gets} } }` +
    `\nfunction VB_SET(name, value) { switch (name) { ${sets} } throw new Error(${JSON.stringify(key)} + '.' + name + ' is not exported'); }` +
    `\nif (globalThis.VB_AFTER_MODULE) globalThis.VB_AFTER_MODULE(${JSON.stringify(key)}, VB_SET, VB_GET);\n`
  );
}

function loadPatchable(wrap, source = {}) {
  const { registerHooks, stripTypeScriptTypes } = require('module'),
    { fileURLToPath } = require('url');
  const modules = new Set(
    require('../../tools/lib/modules.js')
      .files()
      .map((f) => f.slice(0, -3)),
  );
  const keyOf = (url) => {
    if (!url.startsWith('file:')) return null;
    const rel = path.relative(SRC_DIR, fileURLToPath(url)).split(path.sep).join('/');
    const key = rel.replace(/\.[jt]s$/, '');
    return modules.has(key) && key !== 'vb' ? key : null;
  };
  const hooks = registerHooks({
    load(url, context, next) {
      const r = next(url, context);
      const key = keyOf(url);
      if (!key || (r.format !== 'module' && r.format !== 'module-typescript')) return r;
      // A .ts module's types go first (as Node would strip them), so that acorn reads plain JavaScript (VB-380).
      let js = r.format === 'module' ? String(r.source) : stripTypeScriptTypes(String(r.source));
      if (source[key]) js = source[key](js);
      return { ...r, format: 'module', source: patchableSource(js, key), shortCircuit: true };
    },
  });
  const setters = new Map(),
    seen = new Set();
  globalThis.VB_AFTER_MODULE = (key, set, get) => {
    setters.set(key, set);
    if (!wrap[key]) return;
    seen.add(key);
    for (const [name, decorate] of Object.entries(wrap[key])) {
      if (typeof get(name) !== 'function') throw new Error(key + '.' + name + ' is not exported');
      set(name, decorate(get(name)));
    }
  };
  try {
    const VB = require(SRC);
    for (const key of Object.keys(wrap)) if (!seen.has(key)) throw new Error(key + ' is not a module of src/');
    for (const key of Object.keys(source)) if (!setters.has(key)) throw new Error(key + ' is not a module of src/');
    // VB['sim/x'].f = g sets the module's binding; reading goes to the module as before.
    for (const [key, set] of setters)
      if (Object.prototype.toString.call(VB[key]) === '[object Module]')
        VB[key] = new Proxy(VB[key], {
          set: (t, name, value) => (set(name, value), true),
        });
    return VB;
  } finally {
    delete globalThis.VB_AFTER_MODULE;
    hooks.deregister();
  }
}

module.exports = { loadModules };
