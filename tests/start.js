// @suite integration
// @suite extended --people
// The start's island (VB-340): the showcase island of the menu (DEMO, page/loader) re-seeded with each built scenario. Heirs asks for less
// land on a small map (seedHeirs, sim/scenarios), so it fits that island; DEMO.start lists the seeds of DEMO.seeds where every scenario fits.
// `--people` also checks the start's people at each map size (START_PEOPLE, page/start) against Sim.seed at the seeds of DEMO.seeds (extended).
const fs = require('fs'),
  path = require('path');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim;
const src = (f) => fs.readFileSync(path.join(__dirname, '../src/page', f), 'utf8');
const literal = (text, name) => {
  const m = text.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\});\\n`));
  if (!m) throw new Error(`${name} not found`);
  return Function(`return ${m[1]}`)();
};
const DEMO = literal(src('loader.js'), 'DEMO'),
  PEOPLE = literal(src('start.js'), 'START_PEOPLE');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('START FAIL:', m);
  }
};
// each seed's island generated once and handed out as a fresh copy for each scenario (tests/lib/probe.js; VB-862: three times a seed before)
const world = (seed, cols, rows) => require('./lib/probe.js').island(seed, { cols, rows, cover: null }); // the page's island, at the game's cover
// a map as the page makes it, its islands as they fall or planned (the start offers these first; Kim, 25 Dec 2026): made once, and copied
// as it is handed out
const maps = new Map();
const map = (seed, cols, rows, isles) => {
  const key = `${seed} ${cols} ${isles}`;
  if (!maps.has(key)) {
    const it = G.generate(seed, { cols, rows, ...(isles ? { isles: {} } : {}) });
    let r;
    while (!(r = it.next()).done);
    maps.set(key, r.value);
  }
  return structuredClone(maps.get(key));
};
const SCENARIOS = ['founders', 'solo', 'heirs', 'populous'];
const living = (st) => st.pawns.filter((p) => p.alive).length;
const fits = [],
  heirsAt = [];
for (const seed of DEMO.seeds) {
  const ok = SCENARIOS.every((sc) => {
    try {
      const st = Sim.seed(world(seed, DEMO.cols, DEMO.rows), seed, sc);
      if (sc === 'heirs') heirsAt.push(seed);
      return living(st) > 0;
    } catch (e) {
      return false;
    }
  });
  if (ok) fits.push(seed);
}
check(
  heirsAt.length >= 4, // eight before the forested island (VB-780), where the heirs' villages fit at four
  `heirs seeds on the ${DEMO.cols} by ${DEMO.rows} showcase at only ${heirsAt.join(', ')} of ${DEMO.seeds.join(', ')}`,
);
check(
  fits.join() === DEMO.start.join(),
  `every scenario fits the showcase at ${fits.join(', ')}; DEMO.start is ${DEMO.start.join(', ')}`,
);
check(
  DEMO.start.every((s) => DEMO.seeds.includes(s)),
  'DEMO.start has a seed DEMO.seeds lacks',
);
console.log(
  `showcase ${DEMO.cols} by ${DEMO.rows}: heirs at ${heirsAt.length} of ${DEMO.seeds.length} seeds; every scenario at ${fits.join(', ')}`,
);
if (process.argv.includes('--people')) {
  const SIZES = { t: [120, 85], s: [180, 130], m: [280, 200], l: [380, 270] };
  for (const [size, [cols, rows]] of Object.entries(SIZES))
    for (const sc of SCENARIOS) {
      const n = DEMO.seeds.flatMap((seed) => [
        living(Sim.seed(map(seed, cols, rows, false), seed, sc)),
        living(Sim.seed(map(seed, cols, rows, true), seed, sc)),
      ]);
      const got = [Math.min(...n), Math.max(...n)],
        want = PEOPLE[sc][size];
      check(
        got.join() === want.join(),
        `${sc} on ${size}: ${got.join(' to ')} living at the seeds of DEMO.seeds; START_PEOPLE says ${want.join(' to ')}`,
      );
      if (sc === 'populous') console.log(`populous on ${size}: ${got.join(' to ')}`);
    }
}
if (failed) process.exit(1);
console.log('start ok');
