// @suite integration
// Geology (gen/geology): the same on every generation and leaving the rest of the world as it was; bedrock on land only; each deposit
// on a tile that can hold it, with loads left; tin only in granite; no island of the test maps with every kind. Every rule on three
// 48 by 34 islands of tests/lib/probe.js (VB-856; three 180 by 130 maps before, which held over 50 deposits: these hold 36).
const VB = require('../src/load.js'),
  G = VB.gen,
  Geo = VB['gen/geology'],
  { landComponents } = VB['sim/hex'];
const { ROCK, DEPOSIT, ROCKS, DEPOSITS, ENDLESS } = VB['world/geology'],
  { VEINS } = Geo,
  B = VB['world/biomes'].B;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('GEOLOGY FAIL:', m);
  }
};
const { island, generate, ROOMY: SIZE } = require('./lib/probe.js');
const same = (a, b) => Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer)) === 0;
const amount = new Map(VEINS.filter((v) => v.deposit).map((v) => [v.deposit, v.amount]));
const kinds = ROCKS.length - 1 + DEPOSITS.length - 1,
  differ = [];
let deposits = 0,
  highIslands = 0;
for (const seed of [7, 42, 3]) {
  const w = island(seed, SIZE),
    again = generate(seed, SIZE);
  for (const k of ['rock', 'deposit', 'depositLeft'])
    check(same(w[k], again[k]), `seed ${seed}: ${k} differs between generations`);
  const comp = landComponents(w),
    has = new Map(),
    high = new Set(); // the islands with high ground that no rarer ore took
  for (let i = 0; i < w.N; i++) {
    const r = w.rock[i],
      d = w.deposit[i],
      left = w.depositLeft[i],
      b = w.biome[i];
    if (w.water[i]) {
      check(!r && !d && !left, `seed ${seed}: water tile ${i} has rock ${r}, deposit ${d}, ${left} left`);
      continue;
    }
    check(r >= 1 && r < ROCKS.length, `seed ${seed}: land tile ${i} has rock ${r}`);
    check(d < DEPOSITS.length, `seed ${seed}: tile ${i} has deposit ${d}`);
    let set = has.get(comp.id[i]);
    if (!set) has.set(comp.id[i], (set = new Set()));
    set.add('r' + r);
    if (w.hp[i] > 0.76 && b !== B.TUNDRA && (!d || d === DEPOSIT.IRON)) high.add(comp.id[i]);
    if (!d) {
      check(left === 0, `seed ${seed}: tile ${i} has no deposit but ${left} loads`);
      continue;
    }
    deposits++;
    set.add('d' + d);
    const [lo, hi] = amount.get(d);
    check(
      left === ENDLESS || (left >= lo && left <= hi),
      `seed ${seed}: tile ${i} has ${left} loads of ${DEPOSITS[d].key}`,
    );
    check(
      b !== B.TUNDRA &&
        (b !== B.BEACH || d === DEPOSIT.AMBER || d === DEPOSIT.FLINT) &&
        (d !== DEPOSIT.AMBER || b === B.BEACH),
      `seed ${seed}: ${DEPOSITS[d].key} on tile ${i} of biome ${b}`,
    );
    if (d === DEPOSIT.SALT) check(left === ENDLESS, `seed ${seed}: the salt spring on tile ${i} runs out`);
    if (d === DEPOSIT.PEAT) check(b === B.MARSH, `seed ${seed}: peat on tile ${i} of biome ${b}`);
    if (d === DEPOSIT.FLINT) check(r === ROCK.LIMESTONE, `seed ${seed}: flint on tile ${i} in rock ${ROCKS[r].key}`);
    if (d === DEPOSIT.TIN) check(r === ROCK.GRANITE, `seed ${seed}: tin on tile ${i} in rock ${ROCKS[r].key}`);
    if (d === DEPOSIT.CLAY) check(w.hp[i] < 0.4, `seed ${seed}: clay on high tile ${i}`);
    if (d >= DEPOSIT.IRON && d <= DEPOSIT.GOLD)
      check(w.hp[i] > 0.76, `seed ${seed}: ${DEPOSITS[d].key} on low tile ${i}`);
  }
  for (const c of high) {
    highIslands++;
    check(has.get(c).has('d' + DEPOSIT.IRON), `seed ${seed}: an island with high ground has no iron vein`);
  }
  for (const [c, set] of has) {
    check(set.size < kinds, `seed ${seed}: an island of ${comp.size[c]} tiles has every kind`);
    if (comp.size[c] >= 60) differ.push([...set].sort().join());
  }
}
check(highIslands > 2, `only ${highIslands} islands with high ground on three maps`);
check(deposits > 20, `only ${deposits} deposit tiles on three maps`);
check(
  new Set(differ).size > differ.length / 2,
  `islands too alike: ${new Set(differ).size} sets of kinds on ${differ.length} islands`,
);
// VB-1925: exactly one salt spring to a map, endless, the same on every generation; a save keeps the springs it holds
const springs = (w) => {
  let n = 0;
  for (let i = 0; i < w.N; i++)
    if (w.deposit[i] === DEPOSIT.SALT) {
      n++;
      check(w.depositLeft[i] === ENDLESS, `salt on tile ${i} runs out`);
    }
  return n;
};
for (const seed of [3, 7, 11, 42, 99]) {
  const w = island(seed, SIZE),
    n = springs(w);
  check(n === 1, `seed ${seed}: ${n} salt springs`);
  check(same(w.deposit, generate(seed, SIZE).deposit), `seed ${seed}: the spring moves between generations`);
}
{
  const w = generate(5, { cols: 120, rows: 90 }),
    n = springs(w);
  check(n === 1, `a map of ${landComponents(w).size.length} islands holds ${n} springs`);
}
{
  const Sim = VB.sim,
    st = require('./lib/probe.js').scenario('heirs', 7),
    w = st.w;
  w.deposit.fill(0);
  w.depositLeft.fill(0);
  const land = [];
  for (let i = 0; i < w.N && land.length < 3; i++) if (!w.water[i]) land.push(i);
  for (const i of land) {
    w.deposit[i] = DEPOSIT.SALT;
    w.depositLeft[i] = ENDLESS;
  }
  const data = JSON.parse(JSON.stringify(Sim.save(st))),
    back = Sim.load(island(data.seed, data), data);
  check(same(back.w.deposit, w.deposit), 'a save with three springs lost them');
  w.deposit.fill(0);
  const none = JSON.parse(JSON.stringify(Sim.save(st)));
  check(springs(Sim.load(island(none.seed, none), none).w) === 0, 'a save with no spring was given one');
}
// ---- each island rich in a good of its own (a choice of the new game, `own`): two islands made by hand, a marsh and damp low meadows ----
{
  const N = 60 * 30,
    isle = (i) => {
      const c = i % 60,
        r = (i / 60) | 0;
      return r < 3 || r > 26 || c < 3 || c > 56 || (c > 25 && c < 30) ? 0 : c < 28 ? 1 : 2;
    },
    { tinyWorld } = require('./lib/tiny.js'),
    grid = tinyWorld(
      Array.from({ length: 30 }, (_, r) =>
        Array.from({ length: 60 }, (_, c) => (isle(r * 60 + c) ? '.' : '~')).join(''),
      ),
    ),
    of = (f) => Array.from({ length: N }, (_, i) => f(isle(i))),
    g = {
      ...grid,
      N,
      seed: 5,
      hp: of((k) => (k === 1 ? 0.45 : 0.2)),
      hm: of(() => 0.8),
      water: of((k) => (k ? 0 : 1)),
      river: of(() => 0),
      biome: of((k) => (k === 1 ? B.MARSH : k ? B.MEADOW : B.SEA)),
    },
    count = (w, k, d) => w.deposit.reduce((n, x, i) => n + (x === d && isle(i) === k ? 1 : 0), 0),
    own = Geo.lay({ ...g, own: true }),
    alike = Geo.lay(g);
  check(count(own, 1, DEPOSIT.BOG_IRON) > count(alike, 1, DEPOSIT.BOG_IRON), 'more iron on the marsh island');
  check(count(own, 1, DEPOSIT.CLAY) > 0, 'and clay by it, for the furnaces');
  check(count(own, 2, DEPOSIT.CLAY) > 5 * count(own, 1, DEPOSIT.CLAY), 'plenty of clay on the other');
}

if (failed) process.exit(1);
console.log(
  `geology ok: ${deposits} deposit tiles on three maps, ${new Set(differ).size} sets of kinds on ${differ.length} islands`,
);
