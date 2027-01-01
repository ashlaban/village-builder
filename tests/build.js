// @suite fast
// The page builds (VB-450): index.html is derived and not kept, so nothing compares a kept copy with the sources; this checks that the
// build itself works on the sources as they are: every module of src/ and of src/page.json is found, the placeholders are all
// filled, and the same sources give the same page and build id.
const { builtPage } = require('./lib/page'),
  { nameOf, timeOf } = require('../tools/lib/buildname');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('BUILD FAIL:', m);
  }
};
const page = builtPage(),
  id = (page.match(/const BUILD = '([0-9a-f]{10})'/) || [])[1];
check(page.startsWith('<!'), 'the page starts with its doctype');
for (const left of ['__BUILD_ID__', '__LAND_ID__', '__BUILD_LINE__', '<!--__MODULES__-->', '<!--__PAGE__-->'])
  check(!page.includes(left), `the placeholder ${left} is filled`);
for (const key of ['sim', 'gen'])
  check(new RegExp(`VB\\d*\\["${key}"\\] =`).test(page), `the page holds the module ${key}`);
check(page.includes('app.ticker.add('), 'the page holds the page script');
check(!!id, 'the page names its build, a hash of its sources');
check(builtPage() === page, 'the same sources build the same page, in any directory');
// the line on the menu and the loading screen (tools/lib/buildname): both the same; the week's island and its count, in Stockholm's time
const lines = [...page.matchAll(/<p class="build-line[^"]*">([^<]*)</g)].map((m) => m[1]);
check(lines.length === 2 && lines[0] === lines[1], `the menu and the loading screen tell the build: ${lines}`);
const at = (...t) => t.map((x) => Date.parse(x));
for (const [name, times] of [
  ['Arholma 2', at('2027-01-03T22:59Z', '2026-12-27T23:00Z', '2026-12-27T22:59Z')], // Monday begins at 23:00 UTC
  ['Blidö 1', at('2027-01-03T23:00Z', '2027-01-03T22:59Z')],
  ['Arholma 1', at('2027-06-07T12:00Z')], // 23 weeks on, the first island again
])
  check(nameOf(times) === name, `${nameOf(times)} is ${name}`);
check(timeOf(at('2027-01-01T01:53Z')[0]) === '1 Jan 2027, 02:53', "the time is Stockholm's");
if (failed) process.exit(1);
console.log(`build ok: ${page.length.toLocaleString('en-US')} bytes`);
