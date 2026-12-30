// @suite integration
// @suite extended --people
// The start's island (VB-340): the showcase island of the menu (DEMO, page/loader) re-seeded with each built scenario. Heirs asks for less
// land on a small map (seedHeirs, sim/scenarios), so it fits that island; DEMO.start lists the seeds of DEMO.seeds where every scenario fits.
// `--people` also checks the start screen's numbers (START_FACTS, page/startfacts) against Sim.seed (tools/startfacts; extended).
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
const DEMO = literal(src('loader.js'), 'DEMO');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('START FAIL:', m);
  }
};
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
  heirsAt = [],
  bare = []; // seeds that hold no village, where the menu would show an empty sea
for (const seed of DEMO.seeds) {
  const ok = SCENARIOS.map((sc) => {
    try {
      const st = Sim.seed(map(seed, DEMO.cols, DEMO.rows, false), seed, sc);
      if (sc === 'heirs') heirsAt.push(seed);
      return living(st) > 0;
    } catch (e) {
      if (sc === 'populous') bare.push(seed);
      return false;
    }
  });
  if (ok.every(Boolean)) fits.push(seed);
}
check(!bare.length, `no village fits the showcase at ${bare.join(', ')} of DEMO.seeds`);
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
// Each scenario and size has its numbers, and a range runs from its least to its most
const { measureAll, shipped, demoSeeds } = require('../tools/startfacts.js');
const facts = shipped();
check(demoSeeds().join() === DEMO.seeds.join(), 'tools/startfacts reads other seeds than DEMO.seeds');
for (const size of ['t', 's', 'm', 'l'])
  for (const sc of SCENARIOS) {
    const f = facts[size] && facts[size][sc];
    check(
      f && Object.values(f.n).every(([lo, hi]) => lo <= hi),
      `START_FACTS lacks ${sc} on ${size}, or a range is reversed`,
    );
  }
// A number that is the same on every map has to hold exactly; one that differs from map to map may drift a little as the game changes,
// by a tenth or by three, before the table is to be measured again.
const near = (got, want, exact) =>
  Array.isArray(want)
    ? Array.isArray(got) && got.length === want.length && want.every((x, k) => near(got[k], x, exact))
    : typeof want === 'number'
      ? Math.abs(got - want) <= (exact ? 0 : Math.max(3, want / 10))
      : got === want;
(async () => {
  if (process.argv.includes('--people')) {
    const now = await measureAll(DEMO.seeds);
    for (const [size, of] of Object.entries(now))
      for (const [sc, f] of Object.entries(of)) {
        const old = facts[size][sc],
          fixed = old.n.people[0] === old.n.people[1] && sc !== 'solo'; // a lone settler is a woman or a man
        const say = (what, got, want, exact) =>
          check(
            near(got, want, exact),
            `${sc} on ${size}, ${what}: ${JSON.stringify(got)}; START_FACTS says ${JSON.stringify(want)} ` +
              '(node tools/startfacts.js --write measures them again)',
          );
        for (const k of Object.keys(f.n)) say(k, f.n[k], old.n[k], old.n[k][0] === old.n[k][1]);
        say('ages', f.ages, old.ages, fixed);
        say('customs', f.customs, old.customs, fixed);
        for (const k of Object.keys(f.farm)) say(`ten farms' ${k}`, 10 * f.farm[k], 10 * old.farm[k], false);
        for (const k of Object.keys(f.who)) {
          say(k, f.who[k].n, old.who[k].n, fixed);
          say(`${k} by age`, f.who[k].ages, old.who[k].ages, fixed);
        }
      }
  }
  if (failed) process.exit(1);
  console.log('start ok');
})();
