// Preloaded into every script of the fast and integration tiers, and their children, by tests/run.js (NODE_OPTIONS --require; VB-1477).
// A script of a short run spends about half its CPU on V8's background compilers optimizing functions it then calls too few times to
// repay (VB-862's profile of `hay`). TurboFan's threshold raised from 3000 calls to 20000 cuts verify's CPU by a fifth and lengthens no
// script by more than half a second; Sparkplug and the interpreter still serve the rest. The night's tiers keep V8's defaults: the bench
// and the bands measure the game as it runs. The flag is a V8 option NODE_OPTIONS refuses, so it is set here, before any module loads.
require('v8').setFlagsFromString('--invocation-count-for-turbofan=20000');

// Every script loads the whole game anew, and Node strips the types of each .ts module of src/ as it loads (0.4 s of the 0.7 s of CPU a
// load costs, about an eighth of verify's CPU over its ~450 scripts). The stripped text is kept on disk, keyed by the module's text and
// Node's version, so each module is stripped once a machine, not once a script; the code that runs is the same text Node would have
// made (types blanked in place, so lines and columns hold). V8's compile cache, also keyed by each file's text, keeps the compiled
// bytecode beside it. Both live in node_modules/.cache (VB_TEST_CACHE moves them), which CI fills from main for the
// pull requests' runs (.github/workflows/checks.yml).
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto'),
  Module = require('module');
const cache = process.env.VB_TEST_CACHE || path.join(__dirname, '..', '..', 'node_modules', '.cache');
const stripped = path.join(cache, 'vb-ts');
fs.mkdirSync(stripped, { recursive: true });
Module.enableCompileCache?.(path.join(cache, 'vb-v8'));
const emitWarning = process.emitWarning;
process.emitWarning = function (warning, ...rest) {
  if (String(warning?.message ?? warning).startsWith('stripTypeScriptTypes')) return; // experimental, and the cache's own business
  return emitWarning.call(this, warning, ...rest);
};
Module.registerHooks({
  load(url, context, next) {
    const r = next(url, context);
    if (r.format !== 'module-typescript') return r;
    const text = String(r.source);
    const file = path.join(
      stripped,
      crypto.createHash('sha1').update(process.version).update(text).digest('hex') + '.js',
    );
    let js;
    try {
      js = fs.readFileSync(file, 'utf8');
    } catch {
      js = Module.stripTypeScriptTypes(text);
      const tmp = `${file}.${process.pid}`;
      fs.writeFileSync(tmp, js);
      fs.renameSync(tmp, file);
    }
    return { ...r, format: 'module', source: js, shortCircuit: true };
  },
});
