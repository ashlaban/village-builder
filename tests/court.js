// @suite fast
// A farm's yard grown onto a second hex for its great house (sim/court, sim/courtsale; Kim, 27 Dec 2026: one open yard; free land, else a
// meadow, else a field of its own, "or you have to buy the land from someone else"). 1. The tile is taken as the great house is begun, in
// that order, and is the farm's. 2. People raise the house there and live there, walking from yard to court by the open side alone, and
// count as at the farm. 3. With no land of its own a farm buys a neighbour's; a played neighbour is asked first; none sells its last field.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const Sim = VB.sim,
  { issue } = VB['sim/commands'],
  { DAY } = VB['sim/rules'],
  { newHouse } = VB['sim/house'],
  { hallWhy } = VB['sim/greathouse'],
  { courtSites, layCourt } = VB['sim/court'],
  { courtLots, courtDeal, askFor } = VB['sim/courtsale'],
  { COURT, otherHalf, isCourt, homeTile, dwellingIn } = VB['world/yards'],
  { hexAt, spotOn } = VB['world/grid'],
  { smallRoute, smallWay } = VB['sim/smallhex'],
  { findRoute } = VB['sim/routes'],
  Land = VB['sim/land'],
  Own = VB['sim/ownership'],
  Stores = VB['sim/stores'];
const rows = Array.from({ length: 14 }, (_, i) => (i < 4 ? 'FFFFFFFFFFFFFFFFFF' : '..................'));
function setup() {
  const st = tinyState(tinyWorld(rows, { stones: 200 }), [{ at: [9, 8], farms: 3 }], { seed: 4 });
  st.naturalDeaths = false;
  Sim.advance(st, 1);
  const hh = st.households[2],
    f = st.farmsteads[hh.farmstead];
  f.rung = 'timber';
  f.grade = 'stone';
  newHouse(st, f);
  Stores.put(st, hh, Stores.grainGood('barley'), 4000, 'harvest');
  return { st, hh, f, w: st.w };
}
const begin = (st, hh, args = {}) =>
  issue(st, {
    actor: hh.holder,
    verb: 'project',
    target: hh.id,
    args: { what: 'greathouse', ...args },
    source: 'pawn',
  });
const beside = (w, t) => [0, 1, 2, 3, 4, 5].map((k) => w.nb[t * 6 + k]);
// Every tile beside f's house that is nobody's made another village's land, so that no free land is left there
function closeIn(st, f) {
  for (const t of beside(st.w, f.house)) if (!st.used.has(t)) Own.setOwner(st, t, { type: 'village', id: 99 });
}
const kinds = (st, f) => courtSites(st, f).map((s) => s.from);
const idle = (st, fd) => Object.assign(fd, { stage: 'stubble', held: 0 });

// ---- 1. the land it takes ----
{
  const { st, hh, f, w } = setup(),
    sites = courtSites(st, f);
  assert(sites.length > 1 && sites[0].from === 'free', 'free land first');
  assert(
    sites.every((s) => s.side !== w.gate[f.house]),
    'never before the gate',
  );
  assert.match(String(begin(st, hh, { site: f.house })), /cannot stand on/);
  const pick = sites[1];
  assert.strictEqual(begin(st, hh, { site: pick.tile }), true);
  assert.strictEqual(f.court, pick.tile, 'the tile its head named');
  assert.deepStrictEqual(
    [w.dev[f.court], w.yard[f.court], otherHalf(w, f.court), otherHalf(w, f.house), homeTile(w, f.court)],
    [3, COURT.open, f.house, f.court, f.house],
  );
  assert.deepStrictEqual(Own.ownerOf(st, f.court), { type: 'household', id: hh.id });
  assert(st.used.has(f.court) && isCourt(w, f.court) && !isCourt(w, f.house));
  assert.deepStrictEqual(kinds(st, f), [], 'one court a farm');
  assert.deepStrictEqual(checkState(st), []);
}
// its own meadow before its field; its last field never
{
  const { st, f, w, hh } = setup();
  closeIn(st, f);
  const free = beside(w, f.house).filter((t, k) => !st.used.has(t) && k !== w.gate[f.house] && !w.water[t]);
  assert.deepStrictEqual(kinds(st, f), []);
  assert.match(hallWhy(st, hh), /must buy some/);
  const own = { type: 'household', id: hh.id },
    put = (t) => {
      Land.take(st, t);
      Land.ground(st, t, Land.GROUND.worked);
      Own.setOwner(st, t, own);
    };
  const can = free.filter((t) => {
    Own.setOwner(st, t, null);
    const ok = courtSites(st, f).some((s) => s.tile === t);
    Own.setOwner(st, t, { type: 'village', id: 99 });
    return ok;
  });
  assert(can.length >= 2);
  const [a, b] = can;
  put(a);
  const fd = idle(st, { ...f.fields[0], id: 90, tile: a });
  f.fields.push(fd);
  assert.deepStrictEqual(
    courtSites(st, f).map((s) => [s.tile, s.from]),
    [[a, 'field']],
  );
  fd.stage = 'growing';
  assert.deepStrictEqual(kinds(st, f), [], 'not a field in crop');
  assert(
    courtSites(st, f, 'planned').some((s) => s.tile === a && s.from === 'field'),
    'but one may be planned on',
  );
  assert.deepStrictEqual([hallWhy(st, hh, a) === null, hallWhy(st, hh, a, true)], [false, null]);
  fd.stage = 'stubble';
  put(b);
  const m = { id: 90, tile: b, stage: 'grass', inherent: 1, mown: null, held: 0 };
  f.meadows.push(m);
  assert.deepStrictEqual(
    courtSites(st, f).map((s) => s.from),
    ['meadow', 'field'],
  );
  const kept = f.fields.splice(0, f.fields.length - 1);
  assert.deepStrictEqual(
    courtSites(st, f).map((s) => s.from),
    ['meadow'],
    'not its last field',
  );
  assert.strictEqual(courtSites(st, f, 'planned').length, 2, 'unless its head chooses it');
  f.fields.unshift(...kept);
  const n = f.fields.length;
  m.held = 5;
  layCourt(st, hh, f, courtSites(st, f)[0]);
  assert.deepStrictEqual(
    [f.court, f.fields.length, f.meadows.includes(m)],
    [a, n - 1, true],
    'the field left the farm',
  );
}

// a load meant for the court itself, as for a boat on a shore since taken for one, is set down there: who stands in it counts as at the farm
{
  const { st, hh, f } = setup();
  assert.strictEqual(begin(st, hh), true);
  const bears = (a) => a.job && a.job.kind === 'timber' && a.hand;
  for (let h = 0; h < 30 * DAY && !st.agents.some(bears); h++) Sim.advance(st, 1);
  const a = st.agents.find(bears),
    j = a.job;
  j.dest = f.court; // a test's write: its site is the court's own tile
  Sim.advance(st, DAY);
  assert(a.job !== j, 'its load set down, the trip is over');
}

// ---- 2. raised there, and lived in ----
{
  const { st, hh, f, w } = setup();
  assert.strictEqual(begin(st, hh), true);
  const side = w.court[f.house],
    way = findRoute(w, st.villages[0].center, f.house, Infinity),
    middle = [w.hx[way[0]], w.hy[way[0]]],
    end = dwellingIn(w, f.house, true).map((v, i) => v + (i ? w.hy : w.hx)[f.house]);
  assert.strictEqual(hexAt(w, end[0], end[1] + 3), f.court, 'the great house stands in the court');
  // the way there: through the gate, then over the open side
  const cells = smallRoute(w, way, middle[0], middle[1], end[0], end[1] + 3),
    tiles = cells.map((c) => Math.floor(c / 49)).filter((t, i, a) => t !== a[i - 1]);
  assert.deepStrictEqual(tiles.slice(-3), [way[way.length - 2], f.house, f.court]);
  const back = smallRoute(w, [...way].reverse(), end[0], end[1] + 3, middle[0], middle[1]);
  assert.strictEqual(Math.floor(back[0] / 49), f.court, 'and back');
  const line = smallWay(w, way, [middle, [end[0], end[1] + 3, 1]]);
  assert(line && Math.hypot(line.at(-1)[0] - end[0], line.at(-1)[1] - end[1] - 3) < 1e-6);
  f.walls = 'stone'; // a test's write: a farmhouse walled in stone (sim/stonewalls)
  let days = 0,
    there = 0;
  while (f.rung !== 'hall' && days < 400) {
    for (let h = 0; h < DAY; h++) {
      Sim.advance(st, 1);
      for (const a of st.agents)
        if (a.job && /^hall/.test(a.job.kind) && a.leg && a.leg.kind === 'work' && hexAt(w, a.x, a.y) === f.court) {
          there++;
          assert.strictEqual(VB['sim/pose'].tileAt(st, a.x, a.y), f.house, 'they count as at the farm');
        }
    }
    days++;
    Stores.put(st, hh, Stores.grainGood('barley'), 40, 'harvest');
  }
  assert.strictEqual(f.rung, 'hall', `finished within ${days} days`);
  assert.deepStrictEqual(
    [f.walls, f.oldWalls],
    [undefined, 'stone'],
    'the great house in timber, the farmhouse in stone as it was',
  );
  assert(there > 0, 'built by people standing in the court');
  assert.deepStrictEqual([w.yard[f.court], w.court[f.house]], [COURT.hall, side]);
  const door = spotOn('door', w, { ox: 0, oy: 0 }, f.house);
  assert.strictEqual(hexAt(w, door[0], door[1]), f.court, 'their door is the great house’s');
  assert.deepStrictEqual(checkState(st), []);
  const again = Sim.load(tinyWorld(rows, { stones: 200 }), JSON.parse(JSON.stringify(Sim.save(st))));
  assert.deepStrictEqual(
    [again.farmsteads[f.id].court, again.w.court[f.house], again.w.yard[f.court]],
    [f.court, side, COURT.hall],
    'kept in a save',
  );
  // the farm passing to another takes its court along
  Own.farmTo(st, f, { type: 'village', id: 0 });
  assert.deepStrictEqual(Own.ownerOf(st, f.court), { type: 'village', id: 0 });
}

// ---- 3. bought of a neighbour ----
function market() {
  const o = setup(),
    { st, f, w, hh } = o;
  const site = courtSites(st, f)[0].tile;
  closeIn(st, f);
  const S = st.households[0],
    g = st.farmsteads[S.farmstead];
  Land.take(st, site);
  Land.ground(st, site, Land.GROUND.worked);
  Own.setOwner(st, site, { type: 'household', id: S.id });
  const fd = idle(st, { ...g.fields[0], id: 90, tile: site });
  g.fields.push(fd);
  assert.deepStrictEqual(kinds(st, f), []);
  assert.strictEqual(w.dev[site], 1);
  return { ...o, S, g, fd, site, hh };
}
for (const say of [undefined, true, false]) {
  const { st, hh, f, S, g, fd, site } = market();
  if (say !== undefined) Sim.inhabit(st, S.holder);
  const [lot] = courtLots(st, hh),
    had = Stores.grainOf(hh);
  assert.deepStrictEqual([lot.tile, lot.from, lot.holder], [site, 'field', S.holder]);
  assert.strictEqual(courtDeal(st, hh, 1e9), null, 'not with the wages for the house gone');
  assert.strictEqual(askFor(st, hh, courtDeal(st, hh, 0)), true);
  if (say !== undefined) {
    const o = st.offers.find((x) => x.basis === 'courtSale');
    assert.strictEqual(f.court, undefined, 'a played neighbour is asked');
    issue(st, { actor: S.holder, verb: 'answer', target: o.id, args: { yes: say }, source: 'player' });
  }
  if (say === false) {
    assert.deepStrictEqual([f.court, g.fields.includes(fd), courtDeal(st, hh, 0)], [undefined, true, null]);
    continue;
  }
  assert.strictEqual(f.court, site);
  assert(!g.fields.includes(fd) && had - Stores.grainOf(hh) >= lot.price - 1, 'paid in grain, the field gone');
  assert.strictEqual(hallWhy(st, hh), null, 'and it may build');
  assert.deepStrictEqual(checkState(st), []);
}
{
  const { st, hh, g, fd } = market();
  g.fields = [fd];
  assert.deepStrictEqual(courtLots(st, hh), [], 'nobody sells its last field');
}
console.log('court: ok');
