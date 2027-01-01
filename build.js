// Inline src/ into a single self-contained index.html, a derived file that is not kept in the repository (VB-450): the Pages workflow
// builds it for the site, `--stdout` prints the page and writes nothing (tests/lib/page.js: the page's tests and tools build their own
// copy, VB-449), `--check` fails if index.html is not what the sources build. Run it to play locally.
// VB-374: esbuild bundles the modules of src/ for their effects (the VB namespace is how they meet) into one IIFE from src/load.js, the
// one entry (VB-2123: written from the files of src/, the modules run in the order of their imports). The page script is spliced into body.html as before.
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto'),
  { execFileSync } = require('child_process');
const esbuild = require('esbuild');
const { buildLine } = require('./tools/lib/buildname');

const root = __dirname,
  src = path.join(root, 'src');
const read = (name) => fs.readFileSync(path.join(src, name), 'utf8');
const list = (name) => JSON.parse(read(name));

async function build() {
  // src/load.js is the one entry (VB-376): it imports every module and builds VB.
  const entry = "import './load.js';";
  const out = await esbuild.build({
    stdin: { contents: entry, resolveDir: src, sourcefile: 'main.js', loader: 'js' },
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
    logLevel: 'warning',
  });
  const modules = `<script>\n${out.outputFiles[0].text}</script>\n`;
  // The page script (VB-053): src/page/*.js, in the order of src/page.json, spliced into the one closure in body.html. Each file's first
  // line is its `// @sys` header, for the lint and the module map, and is left out of the page.
  const script = list('page.json')
    .map((name) => read(name).split('\n').slice(1).join('\n'))
    .join('');
  const body = read('body.html');
  if (body.split('<!--__PAGE__-->\n').length !== 2) throw new Error('body.html must hold one <!--__PAGE__--> line');
  // split/join, not replace: the code holds `$&` and the like
  // The stylesheets by area (VB-1948): src/styles/*.css and the new interface's src/ui2.css (page/ui2), in the order of src/styles.json,
  // which is the cascade's, make the page's one stylesheet, which head.html leaves open for body.html to end.
  const styles = list('styles.json').map(read).join('');
  let page =
    read('head.html') +
    styles +
    body.split('<!--__MODULES__-->\n').join(modules).split('<!--__PAGE__-->\n').join(script);
  // The build id (VB-214): a short hash of the page's sources, so the same sources make the same page; a page save names it.
  const id = crypto.createHash('sha256').update(page).digest('hex').slice(0, 10);
  // The line on the menu and the loading screen; the Pages workflow's builds are main's, and only those have a name.
  const line = buildLine(root, process.env.GITHUB_REF === 'refs/heads/main');
  return page
    .split('__BUILD_ID__')
    .join(id)
    .split('__LAND_ID__')
    .join(await landCode())
    .split('__COMMIT__')
    .join(commit())
    .split('__BUILD_LINE__')
    .join(line);
}
// The generator's own code, comments aside, as a short hash: a land kept on the device by another build is read by this one only if both
// would raise the same (src/page/landstore.js).
async function landCode() {
  const out = await esbuild.build({
    entryPoints: [path.join(src, 'gen.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    minifyWhitespace: true,
    legalComments: 'none',
    logLevel: 'warning',
  });
  return crypto.createHash('sha256').update(out.outputFiles[0].text).digest('hex').slice(0, 10);
}
// The commit built, for the performance report (page/perf); no part of the build id, so a commit that leaves src/ alone refuses no save.
function commit() {
  try {
    return execFileSync('git', ['rev-parse', '--short=10', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  } catch (e) {
    return 'unknown';
  }
}

(async () => {
  const t0 = process.hrtime.bigint(),
    page = await build();
  if (process.argv.includes('--stdout')) {
    process.stdout.write(page);
    return;
  }
  const target = path.join(root, 'index.html');
  // What the site serves, for the notice of a new version (src/page/update.js): the build, and the save formats it goes on from.
  const version = {
    build: /const BUILD = '([0-9a-f]{10})'/.exec(page)[1],
    reads: JSON.parse(/\bREADS = (\[[\d, ]+\])/.exec(read('sim/saves.ts'))[1]),
  };
  if (process.argv.includes('--check')) {
    const have = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    if (have !== page) {
      console.error('index.html is stale: run node build.js');
      process.exit(1);
    }
    console.log('index.html is current');
    return;
  }
  fs.writeFileSync(target, page);
  fs.writeFileSync(path.join(root, 'version.json'), JSON.stringify(version) + '\n');
  console.log(
    `index.html: ${Buffer.byteLength(page).toLocaleString('en-US')} bytes, ${(Number(process.hrtime.bigint() - t0) / 1e6) | 0} ms`,
  );
})().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
