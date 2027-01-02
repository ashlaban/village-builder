// @suite integration
// Hamlets (VB-2474; Kim, 2 Jan 2027): ten households over four villages near each other, no oxen, no cart, no iron ploughshare, a few cows and a
// few sheep, a field's seed and food until the first harvest each; and a land with no room for four villages still holds its ten farms.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { hexSteps } = VB['sim/hex'],
  { HAMLETS } = VB['sim/scenarios'],
  { dailyNeed } = VB['sim/hunger'],
  Toolset = VB['sim/toolset'];
const map = (seed, isles) => {
  const it = VB.gen.generate(seed, { cols: 120, rows: 85, ...(isles ? { isles: {} } : {}) });
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('HAMLETS FAIL:', m);
  }
};
for (const seed of [3, 7, 42]) {
  const w = map(seed, true),
    st = Sim.seed(w, seed, 'hamlets', null, { spring: true }),
    sizes = st.villages.map((v) => v.farmsteads.length),
    at = `seed ${seed}`;
  check(st.scenario === 'hamlets' && st.households.length === 10, `${at}: ${st.households.length} households`);
  check(sizes.slice().sort().join() === '2,2,3,3', `${at}: villages of ${sizes}`);
  for (const a of st.villages)
    for (const b of st.villages)
      if (a.id < b.id) {
        const d = hexSteps(w, a.center, b.center);
        check(d >= 10 && d <= 2 * HAMLETS.reach, `${at}: ${a.name} and ${b.name} lie ${d} steps apart`);
      }
  const head = st.herds.flatMap((h) => h.head || []),
    sum = (k) => st.herds.reduce((n, h) => n + (h[k] || 0), 0);
  check(!head.some((h) => h.kind === 'ox') && !st.households.some((h) => h.carts.length), `${at}: an ox or a cart`);
  check(
    head.filter((h) => h.kind === 'cow').length === 4 && head.filter((h) => h.kind === 'bull').length === 2,
    `${at}: cattle ${head.map((h) => h.kind)}`,
  );
  check(sum('ewes') === 6 && sum('rams') === 2, `${at}: ${sum('ewes')} ewes and ${sum('rams')} rams`);
  for (const hh of st.households) {
    const days = (hh.grain.barley - 50) / dailyNeed(st, hh);
    check(days > 29 && days < 35, `${at}: household ${hh.id} brings food for ${days.toFixed(1)} days`);
    check(
      Toolset.condition(hh, 'ploughshare') === Toolset.WEAR.wooden,
      `${at}: household ${hh.id} has an iron ploughshare`,
    );
  }
  const other = st.households.map((hh) => ['rye', 'peas'].filter((k) => hh.grain[k]).join()).filter(Boolean);
  check(other.sort().join() === 'peas,peas,rye,rye', `${at}: seed of other crops: ${other}`);
  if (seed === 42) {
    // a village whose wood is cut bare takes the next free forest, though it lies nearer another village's green: three farms froze here
    const { reckonWood } = VB['sim/territory'],
      v = st.villages.find((u) => u.wood.length < 6) || st.villages[2];
    for (const t of v.wood) w.trees[t] = 0;
    check(reckonWood(st, v).length > 0, `${at}: ${v.name} finds no wood to cut, with forest within a day's walk`);
  }
  if (seed === 7) {
    Sim.advance(st, 24 * 12);
    check(
      st.farmsteads.some((f) => f.fields.length),
      `${at}: no field broken in the first spring`,
    );
  }
}
// the islands of seed 2 as they fall have no room for four: the ten farms in fewer
const few = Sim.seed(map(2, false), 2, 'hamlets');
check(
  few.villages.length < 4 && few.households.length === 10,
  `seed 2: ${few.villages.map((v) => v.farmsteads.length)}`,
);
if (failed) process.exit(1);
console.log('hamlets ok');
