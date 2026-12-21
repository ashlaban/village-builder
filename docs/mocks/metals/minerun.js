// Metals prototype (21 Dec 2026, VB-736): the mining account of a run. Throwaway measurement, not game code.
// node docs/mocks/metals/minerun.js ROOT SEED YEARS [MAP]  ->  one JSON line on stdout (ROOT: the tree whose src/load.js runs)
// Populous. Rock-ore veins on the map and found by a village (all of them once veins are open knowledge, 21 Dec), loads dug from each kind of deposit (the tiles' first amount less what is
// left), firewood burnt in the pits (the ledger's wood taken for 'dig'), blooms smelted, households with tools above half, the living.
const [root, seed = 7, years = 15, map = 'small'] = process.argv.slice(2);
const VB = require(require('path').resolve(root) + '/src/load.js');
const SIZES = { tiny: [60, 44], small: [180, 130], medium: [280, 200] };
const Sim = VB['sim'], GEO = VB['world/geology'];
const it = VB['gen'].generate(+seed, { cols: SIZES[map][0], rows: SIZES[map][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seed, 'populous', null, {});
const w = st.w, YEAR = Sim.YEAR, DAY = Sim.DAY;
const NAMES = Object.fromEntries(GEO.DEPOSITS.map((d, i) => [i, d.key]));
let pitWood = 0, smelted = 0, last = st.t;
const seen = new Set();
function read() {
  for (const hh of st.households) {
    for (const e of hh.ledger || []) {
      if (!(e.t > last && e.t <= st.t)) continue;
      if (e.good === 'wood' && e.kind === 'dig') pitWood -= e.n;
      if (e.good === 'iron' && e.kind === 'smelt') smelted += e.n;
    }
    for (const x of hh.totals || []) {
      const key = `${hh.id}:${x.year}:${x.good}:${x.kind}`;
      if (seen.has(key) || x.year >= Math.floor(st.t / YEAR)) continue;
      seen.add(key);
      if (x.good === 'wood' && x.kind === 'dig') pitWood -= x.n;
      if (x.good === 'iron' && x.kind === 'smelt') smelted += x.n;
    }
  }
  last = st.t;
}
for (let y = 0; y < +years; y++) {
  for (let d = 0; d < Math.round(YEAR / DAY); d++) Sim.advance(st, DAY);
  read();
}
const dug = {}, veins = {}, found = new Set();
if (st.finds) for (const v of st.finds.values()) for (const id of v) found.add(id);
const ROCK = new Set(['iron', 'copper', 'leadSilver', 'tin', 'gold']);
for (let t = 0; t < w.N; t++) {
  const k = NAMES[w.deposit[t]];
  if (!k) continue;
  if (ROCK.has(k)) {
    const v = (veins[k] ||= { tiles: 0, found: 0, loads: 0 });
    v.tiles++;
    v.loads += w.depositLeft[t] < 65535 ? w.depositLeft[t] : 0;
    if (!st.finds || found.has(w.vein[t])) v.found++; // with no finds (21 Dec on) every vein is known
  }
  if (w.depositFull && w.depositFull[t]) dug[k] = (dug[k] || 0) + Math.max(0, w.depositFull[t] - w.depositLeft[t]);
}
const live = st.households.filter((hh) => !hh.dissolved && hh.holder !== null);
const cond = (hh) => (hh.tools === undefined ? 1 : hh.tools);
const minedBy = new Set(live.filter((hh) => hh.ore && hh.ore.iron > 0).map((hh) => st.farmsteads[hh.farmstead]?.village));
console.log(JSON.stringify({
  seed: +seed, years: +years, map, households: live.length, living: st.pawns.filter((p) => p.alive).length,
  villagesFinding: st.finds ? st.finds.size : null, veins, dug, pitWood: +pitWood.toFixed(1), smelted: +smelted.toFixed(1),
  holdRockOre: live.filter((hh) => hh.ore && hh.ore.iron > 0).length, villagesHoldingRockOre: minedBy.size,
  toolsAboveHalf: live.filter((hh) => cond(hh) > 0.5 + 1e-9).length,
}));
