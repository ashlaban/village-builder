// @suite fast
// The page script's check (VB-2124): tsc over src/page/*.js as they are, plain JavaScript in script mode (tsconfig.page.json: checkJs,
// not strict), so the files share one scope as they do in the page's closure, with Sim typed from src/sim.ts and the outside globals
// in tests/types-page-globals.d.ts. A ratchet like tests/types.js (which it runs): each file's errors held in tests/tsc-page-baseline.json may
// only fall. tests/types-page-negative.js holds lines that must not compile (a misspelt Sim function, a misspelt page name). No type is
// written inside the GUI (ui2*) yet: it is still being reshaped (Kim, 30 Nov). --update and --reset as tests/types.js. Not being strict,
// the check also finds 3 errors in src/sim (methods, skip, wells) that strict typing does not: a union without strictNullChecks loses its
// narrowing; they stay in the baseline, as the page's do.
const path = require('path'),
  { spawnSync } = require('child_process');
const r = spawnSync(
  process.execPath,
  [
    path.join(__dirname, 'types.js'),
    '--project',
    'tsconfig.page.json',
    '--baseline',
    'tests/tsc-page-baseline.json',
    '--closure',
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit' },
);
process.exit(r.status === null ? 1 : r.status);
