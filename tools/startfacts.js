#!/usr/bin/env node
// What each scenario starts with, over many maps (the start screen's numbers, page/startfacts): every scenario seeded on every map size,
// at the seeds of DEMO.seeds (page/loader), the islands planned and as they fall. A range is the least and the most of those runs, a bar
// their mean. `node tools/startfacts.js --write` measures and writes src/page/startfacts.js; tests/start.js --people compares it.
const fs = require('fs'),
  path = require('path'),
  vm = require('vm'),
  { execFile } = require('child_process');
const VB = require('../src/load.js'),
  { readSource } = require('./lib/source.js'),
  G = VB.gen,
  Sim = VB.sim,
  Customs = VB['sim/customs'];
const FILE = 'src/page/startfacts.js',
  SCENARIOS = ['founders', 'solo', 'heirs', 'populous'],
  SIZES = { t: [120, 85], s: [180, 130], m: [280, 200], l: [380, 270] };
// a map as the page makes it, its islands planned or as they fall
function mapOf(seed, [cols, rows], isles) {
  const it = G.generate(seed, { cols, rows, ...(isles ? { isles: {} } : {}) });
  let r;
  while (!(r = it.next()).done);
  return r.value;
}
// The page's own reading of positions and story archetypes (page/positions), run on a state: its icons are left out.
const page = vm.createContext({
  Sim,
  st: null,
  ADULT: Number(readSource('src/page/play.js').match(/const ADULT = (\d+);/)[1]),
  ACT_STEN: {},
  GOOD_STEN: {},
  ICON_STEN: {},
  SEASON_STEN: [],
  RINGS_STEN: '',
  PEOPLE_STEN: '',
});
vm.runInContext(readSource('src/page/positions.js') + '\nthis.STORIES = STORIES; this.inStory = inStory;', page);
vm.runInContext(readSource(FILE).replace(/const START_FACTS = [\s\S]*/, '') + '\nthis.AGE_BANDS = AGE_BANDS;', page);
const bandOf = (age) => page.AGE_BANDS.findIndex(([from]) => age >= from);
// One run counted: `n` its numbers, `ages` its people by age band and sex (women, men), `who` the same for each story archetype.
function count(st) {
  page.st = st;
  const living = st.pawns.filter((p) => p.died === null),
    lived = st.farmsteads.filter((f) => f.household !== null && !st.households[f.household].dissolved);
  const depth = new Map();
  const line = (id) => {
    if (id === null || id === undefined) return 0;
    if (!depth.has(id)) depth.set(id, 1 + Math.max(line(st.pawns[id].father), line(st.pawns[id].mother)));
    return depth.get(id);
  };
  const byAge = (ps) => {
    const out = page.AGE_BANDS.map(() => [0, 0]);
    for (const p of ps) out[bandOf(Sim.age(st, p))][p.sex === 'f' ? 0 : 1]++;
    return out;
  };
  return {
    n: {
      people: living.length,
      villages: st.villages.length,
      farms: lived.length,
      empty: st.farmsteads.length - lived.length,
      fields: lived.reduce((s, f) => s + f.fields.length, 0),
      gens: Math.max(...st.pawns.map((p) => line(p.id))),
    },
    ages: byAge(living),
    odd: oddCustoms(st),
    farm: farmHolds(
      lived.map((f) => st.households[f.household]),
      st,
    ),
    who: Object.fromEntries(
      page.STORIES[st.scenario].map(([key]) => {
        const ps = living.filter((p) => page.inStory(key, p.id));
        return [key, { n: ps.length, ages: byAge(ps) }];
      }),
    ),
  };
}
// What a farm holds, a mean over the run's farms: the rations its food makes and the seasons they last (the head's own reckoning, as in
// the stores panel), its loads of firewood and of hay, and its beasts.
function farmHolds(hhs, st) {
  const sum = { food: 0, seasons: 0, wood: 0, hay: 0, cattle: 0, sheep: 0 };
  for (const hh of hhs) {
    const food = Sim.giftOutlook(st, hh.id).food;
    sum.food += food.parts.store;
    sum.seasons += Math.min(4, food.own);
    sum.wood += hh.goods.wood;
    sum.hay += hh.goods.hay;
    for (const h of Sim.herdsOf(st, hh)) {
      if (h.species === 'cattle') sum.cattle += h.head.length;
      else sum[h.species] = (sum[h.species] || 0) + h.ewes + h.rams + h.lambs;
    }
  }
  return Object.fromEntries(Object.entries(sum).map(([k, n]) => [k, n / hhs.length]));
}
// How many villages keep each custom that is not the old Nordic one: {"custom option": villages}.
function oddCustoms(st) {
  const base = Customs.ARCHETYPES.oldNordic,
    out = {};
  for (const v of st.villages) {
    const kept = Sim.practice(st, v.id);
    for (const { key } of Customs.DIMS)
      if (base[key] && kept[key] !== base[key]) out[`${key} ${kept[key]}`] = (out[`${key} ${kept[key]}`] || 0) + 1;
  }
  return out;
}
// The table as it stands in the file, a paragraph a scenario.
const TABLE = /const START_FACTS = [\s\S]*/;
const tableText = (facts) =>
  `const START_FACTS = {\n${Object.entries(facts)
    .map(
      ([size, of]) =>
        `  ${size}: {\n${Object.entries(of)
          .map(([sc, f]) => `    ${sc}: ${JSON.stringify(f).replace(/.{1,130},/g, '$&\n      ')},\n`)
          .join('')}  },\n`,
    )
    .join('')}};\n`;
const range = (xs) => [Math.min(...xs), Math.max(...xs)],
  mean = (xs) => +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1);
const means = (runs) => page.AGE_BANDS.map((_, b) => [0, 1].map((sex) => mean(runs.map((r) => r[b][sex]))));
// The runs of one scenario on one map size, together.
function together(runs) {
  const keys = Object.keys(runs[0].n);
  return {
    n: Object.fromEntries(keys.map((k) => [k, range(runs.map((r) => r.n[k]))])),
    ages: page.AGE_BANDS.map((_, b) =>
      [0, 1].map((sex) => {
        const xs = runs.map((r) => r.ages[b][sex]);
        return [...range(xs), mean(xs)];
      }),
    ),
    customs: [...new Set(runs.flatMap((r) => Object.keys(r.odd)))]
      .sort()
      .map((k) => [...k.split(' '), ...range(runs.map((r) => r.odd[k] || 0))]),
    farm: Object.fromEntries(Object.keys(runs[0].farm).map((k) => [k, mean(runs.map((r) => r.farm[k]))])),
    who: Object.fromEntries(
      Object.keys(runs[0].who).map((k) => {
        const of = runs.map((r) => r.who[k]);
        return [k, { n: range(of.map((x) => x.n)), ages: means(of.map((x) => x.ages)) }];
      }),
    ),
  };
}
function measure(size, seeds) {
  const runs = Object.fromEntries(SCENARIOS.map((sc) => [sc, []]));
  for (const seed of seeds)
    for (const isles of [false, true]) {
      const wd = mapOf(seed, SIZES[size], isles);
      for (const sc of SCENARIOS) runs[sc].push(count(Sim.seed(structuredClone(wd), seed, sc)));
    }
  return Object.fromEntries(SCENARIOS.map((sc) => [sc, together(runs[sc])]));
}
// Every size, each in a process of its own; {size: {scenario: facts}}.
async function measureAll(seeds) {
  const one = (size) =>
    new Promise((ok, no) =>
      execFile(process.execPath, [__filename, '--size', size, seeds.join()], { maxBuffer: 1 << 26 }, (e, out) =>
        e ? no(e) : ok([size, JSON.parse(out)]),
      ),
    );
  return Object.fromEntries(await Promise.all(Object.keys(SIZES).map(one)));
}
const demoSeeds = () =>
  readSource('src/page/loader.js')
    .match(/seeds: \[([\d, ]+)\]/)[1]
    .split(',')
    .map(Number);
function shipped() {
  const c = vm.createContext({});
  vm.runInContext(readSource(FILE) + '\nthis.START_FACTS = START_FACTS;', c);
  return JSON.parse(JSON.stringify(c.START_FACTS));
}
module.exports = { measureAll, shipped, demoSeeds };
if (require.main === module)
  (async () => {
    const at = process.argv.indexOf('--size');
    if (at > 0) {
      const [size, seeds] = process.argv.slice(at + 1);
      process.stdout.write(JSON.stringify(measure(size, seeds.split(',').map(Number))));
      return;
    }
    const facts = await measureAll(demoSeeds());
    if (!process.argv.includes('--write')) {
      console.log(JSON.stringify(facts, null, 1));
      return;
    }
    const file = path.join(__dirname, '..', FILE);
    fs.writeFileSync(
      file,
      fs.readFileSync(file, 'utf8').replace(TABLE, () => tableText(facts)),
    );
    console.log(`${FILE} written`);
  })();
