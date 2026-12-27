// @suite integration
// How often a house's roof is laid anew (sim/house roofNow, sim/roof newroof): a turf roof on a house kept in repair lasts about thirty years,
// so a house on the ground is rebuilt before it and one on stone has its roof laid anew; a tile roof lasts as long as the stone house.
// A worn-out roof keeps the house from being mended until it is laid.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  H = VB['sim/house'],
  { ROOF } = VB['sim/roof'],
  { KINDS } = VB['sim/kinds'],
  { YEAR, BUILD } = VB['sim/rules'],
  { checkState } = require('./lib/invariants.js');
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-6, `${m}: ${a}, ${b}`);

// ---- the years a roof lasts, the house mended as its household mends it, against the house's own ----
const years = (grade, roof, kept = true) => {
  const st = { t: 0 },
    f = { grade, condition: 1, condAt: 0, structure: 1, roofLife: 1, tarredUntil: 0, ...(roof ? { roof } : {}) },
    out = {};
  while (!out.roof || !out.house) {
    st.t += 24;
    if (!out.roof && H.roofNow(st, f) <= 0) out.roof = st.t / YEAR;
    if (!out.house && H.houseStructure(st, f) <= 0) out.house = st.t / YEAR;
    const c = H.houseCondition(st, f);
    if (kept && c < H.HOUSE.mendBelow) H.keepHouse(st, f, c + H.HOUSE.raise);
  }
  return out;
};
const ground = years('ground'),
  stone = years('stone'),
  tiles = years('stone', 'tile'),
  left = years('stone', undefined, false);
assert(stone.roof > 27 && stone.roof < 35, `turf lasts about thirty years (${stone.roof})`);
assert(ground.house < ground.roof, 'a house on the ground is rebuilt before its roof is worn out');
assert(stone.house > 2 * stone.roof, 'one on stone has its roof laid anew twice');
assert(tiles.roof >= tiles.house - 0.1, `tiles last as long as the house on stone (${tiles.roof}, ${tiles.house})`);
assert(left.roof < stone.roof * 0.7, `the worse kept, the sooner worn (${left.roof})`);

// ---- in play: laid anew in the slack of the year, at once when it is worn out, and no mending before it ----
const st = Sim.seed(island(8), 8, 'populous'),
  hh = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.farmstead !== null && h.holder !== null),
  f = st.farmsteads[hh.farmstead];
const posted = (kind, c) => {
  const out = [];
  KINDS[kind].available(st, hh, f, c, (key, site, extra) => out.push({ key, site, ...extra }));
  return out.filter((x) => x.farm === f);
};
const spring = { season: 0, sday: 1 },
  winter = { season: 3, sday: 1 };
const worn = (life, structure = 1) => Object.assign(f, { roofLife: life, structure, condition: 0.5, condAt: st.t });
assert(f.roofLife > f.structure, 'a farm starts with a roof as old as its house');
worn(0.5);
assert(!posted('newroof', winter).length && posted('repair', spring).length === 1, 'a sound roof: the house is mended');
worn(ROOF.due / 2);
assert(!posted('newroof', spring).length && posted('newroof', winter).length === 1, 'nearly worn: in the slack');
worn(0);
assert(
  posted('newroof', spring).length === 1 && !posted('repair', spring).length,
  'worn out: at once, before the mending',
);
assert(Math.round(Sim.farmView(st, f.id).roof.years) === 0, 'as the page reads it');
assert.strictEqual(posted('newroof', spring)[0].hours, BUILD.house.cottage.roof, "a cottage roof's hours");
worn(0, 0.1);
assert(!posted('newroof', winter).length, 'not on a house soon to be rebuilt');
worn(0);
KINDS.newroof.done(st, { kind: 'newroof', farm: f }, hh);
near(H.roofNow(st, f), 1, 'laid anew');
near(H.houseCondition(st, f), 0.5, 'the house as it stood');
assert(posted('repair', spring).length === 1 && !posted('newroof', winter).length, 'and mended again');
worn(0);
for (let d = 0; d < 48 && f.roofLife === 0; d++) Sim.advance(st, 24);
assert(H.roofNow(st, f) > 0.9, 'its household lays it within the year');
assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'the state holds');
console.log('roofs ok: turf about thirty years, tiles as long as the stone house, no mending under a worn-out roof');
