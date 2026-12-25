// @suite integration
// The manual scenario (the archipelago editor's Settlement tool): places laid in their order, a village by the generator about a tile and a
// household on a very tile; households close to a village's centre are of that village, a far one is a village of its own; a place with no
// room names itself (only water and a tile taken refuse: the rest bends, with warnings); a field, a meadow and a way are laid where they were placed; a household set out person by person is those people; a field painted for a farm is its, however far; the state is sound and runs; and a world kept before seeding and put back seeds the same run again.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Cover = VB['gen/cover'],
  { SETTLE } = VB['sim/rules'],
  { hexSteps } = VB['sim/hex'];
const { checkState } = require('./lib/invariants.js');
// a 60 by 44 island at seed 11 (8 until the lakes' marine clay and silt, 21 Dec 2026: of 1 to 10 none then fit; 7 until the seed's wind blew from the south-west to west, 21 Dec 2026: of seeds 1 to 7 none then had two
// villages apart with a way between them; 8 until marsh stood at any height, 20 Dec 2026; 19 until lakes stood at their own level, 20 Dec 2026; 3 until houses and fields could clear a wood, 16 Dec: its villages no longer well apart; tests/lib/probe.js, VB-856; 120 by 85 at seed 42 before), whose populous seeding has villages well apart
const { island, generate } = require('./lib/probe.js'),
  SIZE = { cols: 60, rows: 44 },
  SEED = 11,
  world = () => island(SEED, SIZE);
const w = world(),
  probe = Sim.seed(world(), SEED, 'populous'); // a populous run on the same land shows where villages and houses can stand
const centre = probe.villages[0].center,
  far = probe.villages.find((v) => hexSteps(w, v.center, centre) >= 3 * SETTLE.centreApart);
assert(far, 'the test island has two villages well apart');
// free farmable tiles by distance from a tile, as the probe left them: house sites for households placed by hand
const sites = (from, lo, hi) => {
  const out = [];
  for (let i = 0; i < w.N; i++) {
    const d = hexSteps(w, from, i);
    if (d >= lo && d <= hi && VB['sim/crops'].farmable(w, i) && !w.river[i]) out.push(i);
  }
  return out;
};
const kept = Cover.keep(w);
// the walk to fresh water is a run's own: land painted since it was laid does not give it to the next run
{
  VB['sim/water'].layWalk(w);
  const painted = Cover.keep(w);
  Cover.restore(w, painted);
  assert(!w.freshWalk, 'land put back holds the walk to water of before it was painted');
}
const tryPlaces = (places) => {
  Cover.restore(w, kept);
  try {
    return Sim.seed(w, SEED, 'manual', places);
  } catch (e) {
    return e;
  }
};

// a village of up to five farms, laid by the generator
let st = tryPlaces([{ village: centre, farms: 5 }]);
assert(!(st instanceof Error), `a village on a village site: ${st.message}`);
assert.strictEqual(st.scenario, 'manual');
assert.strictEqual(st.villages.length, 1);
const laid = st.villages[0].farmsteads.length;
assert(laid >= 3 && laid <= 5, `the generator lays the farms that fit: ${laid}`);
assert(st.villages[0].green && st.pawns.length >= 10 && st.households.every((h) => h.grain.barley > 0));
assert.deepStrictEqual(checkState(st), []);

// households on chosen tiles: one near the village joins it; two far ones, close to each other, are one village of their own
const place = (base, cands) => {
  for (const t of cands) {
    const s = tryPlaces([...base, { farm: t }]);
    if (!(s instanceof Error)) return t;
  }
  return -1;
};
const base = [{ village: centre, farms: 5 }];
const near = place(base, sites(centre, 5, SETTLE.centreApart));
assert(near >= 0, 'a household finds a site near the village');
const a = place([...base, { farm: near }], sites(far.center, 0, 3));
assert(a >= 0, 'a household finds a site far from the village');
const b = place([...base, { farm: near }, { farm: a }], sites(a, 3, 6));
assert(b >= 0, 'a second household finds a site close to the first');
const places = [...base, { farm: near }, { farm: a }, { farm: b }];
st = tryPlaces(places);
const farmOn = (t) => st.farmsteads.find((f) => f.house === t);
assert(farmOn(near) && farmOn(a) && farmOn(b), 'each household stands on its very tile');
assert.strictEqual(farmOn(near).village, 0, 'a household close to a village is of that village');
assert.strictEqual(st.villages[0].farmsteads.length, laid + 1);
assert(
  farmOn(a).village !== 0 && farmOn(a).village === farmOn(b).village,
  'two close households far from any village are one village',
);
assert.strictEqual(st.villages.length, 2);
assert(!st.villages[1].green, 'a village of households placed by hand has no green');
// only what is placed (Kim, 20 Dec 2026): a household placed by hand has no field, meadow or herd it was not given, and a year's grain
assert(
  farmOn(a).fields.length === 0 &&
    farmOn(a).meadows.length === 0 &&
    st.households[farmOn(a).household].members.length >= 2,
);
assert(
  st.households.every((h) => !h.herds.length && h.grain.barley > 0),
  'no herds; grain for the year',
);
assert.deepStrictEqual(checkState(st), []);

// a field and a meadow on chosen tiles are of the farm nearest; a way is worn where it was laid; far from any farm they find no room
const free = (from, lo, hi, ok) => sites(from, lo, hi).find((t) => !st.used.has(t) && ok(t)); // the first that will do: each try seeds a run
const withPlace = (p) => tryPlaces([...places, p]);
const fieldT = free(a, 2, 4, (t) => !(withPlace({ field: t }) instanceof Error));
assert(fieldT !== undefined, 'a field finds a tile by the household');
const meadowT = free(
  a,
  2,
  5,
  (t) => t !== fieldT && !(tryPlaces([...places, { field: fieldT }, { meadow: t }]) instanceof Error),
);
assert(meadowT !== undefined, 'a meadow finds a tile by the household');
const way = VB['sim/routes'].findRoute(w, near, a, 1e9);
assert(way && way.length > 5, 'a way is found over the unsettled land from one house to the other');
const all = [...places, { field: fieldT }, { meadow: meadowT }, { way, stage: 3 }];
st = tryPlaces(all);
assert(!(st instanceof Error), `fields, meadows and ways: ${st.message}`);
const owner = st.farmsteads.find((f) => f.fields.some((fd) => fd.tile === fieldT));
assert(owner && (owner.house === a || owner.house === b), 'the field is of a farm near it');
assert(
  st.farmsteads.some((f) => f.meadows.some((m) => m.tile === meadowT) && (f.house === a || f.house === b)),
  'the meadow is of a farm near it',
);
const worn = way.filter((t) => st.w.worn[t] === 3).length;
assert(
  worn > way.length / 2 && way.every((t) => st.w.dev[t] || st.w.worn[t] === 3),
  `the way is a lane where nothing is built: ${worn} of ${way.length}`,
);
assert.deepStrictEqual(checkState(st), []);
Sim.advance(st, 24 * 6); // and the run goes on, sound (runs of days cut by a third since VB-856); the world is put back by the next seeding
assert.deepStrictEqual(checkState(st), []);
const lonely = sites(a, 3 * SETTLE.centreApart, 9 * SETTLE.centreApart).find((t) =>
  st.farmsteads.every((f) => hexSteps(w, f.house, t) > 8),
);
// the rules bent (Kim, 20 Dec 2026: only "not on water" and "one thing per tile" hold): a far field or meadow is of the nearest farm
if (lonely !== undefined)
  for (const p of [{ field: lonely }, { meadow: lonely }]) {
    const s2 = withPlace(p),
      kind = p.field !== undefined ? 'fields' : 'meadows';
    assert(!(s2 instanceof Error), `a far ${kind.slice(0, -1)} is laid: ${s2.message}`);
    assert(
      s2.farmsteads.some((f) => f[kind].some((x) => x.tile === lonely)),
      `the far ${kind.slice(0, -1)} has a farm`,
    );
  }
// a house on ground no farm takes (sand, bare rock) with a field there, and a house right beside a green: laid, the poor ground warned,
// the run sound; villages laid by the generator (several seeds) are warned of nothing
{
  const poor = [];
  for (let i = 0; i < w.N && poor.length < 40; i++)
    if (!w.water[i] && !w.river[i] && !VB['sim/crops'].clearable(w, i) && !st.used.has(i)) poor.push(i);
  assert(poor.length > 3, 'the test island has ground no farm takes');
  const nb = (t) => [0, 1, 2, 3, 4, 5].map((k) => w.nb[t * 6 + k]).filter((j) => j >= 0 && !w.water[j] && !w.river[j]);
  const green = st.villages.find((v) => v.green).center,
    by = nb(green).find((t) => !st.used.has(t));
  for (const seed of [SEED, 3, 11]) {
    Cover.restore(w, kept);
    const g = Sim.seed(w, seed, 'populous'),
      ws = [...VB['sim/scenarios'].handWarnings(g)];
    assert.strictEqual(ws.length, 0, `a generated village is warned of nothing (seed ${seed}): ${JSON.stringify(ws)}`);
  }
  const bent = [...places, { farm: poor[0] }, { field: poor[1], of: poor[0] }, { farm: by, fill: 'couple' }];
  const s3 = tryPlaces(bent);
  assert(!(s3 instanceof Error), `the rules bent: ${s3.message}`);
  const f0 = s3.farmsteads.find((f) => f.house === poor[0]);
  assert(f0 && f0.fields.some((x) => x.tile === poor[1]), 'a house and a field on poor ground');
  assert(
    s3.farmsteads.some((f) => f.house === by),
    'a house right beside a green',
  );
  const warned = VB['sim/scenarios'].handWarnings(s3);
  for (const t of [poor[0], poor[1]]) assert(warned.has(t), `a warning on tile ${t}`);
  assert.deepStrictEqual(checkState(s3), []);
  Sim.advance(s3, 24 * 48); // a game year
  assert.deepStrictEqual(checkState(s3), []);
}
assert(tryPlaces([{ way, stage: 3 }]) instanceof Error, 'a way alone is no settlement');
st = tryPlaces(places);

// households built by hand: a couple; an empty farm peopled one by one, its first adult the holder; a servant added to a family; an empty
// farm and a ruin with no one; a green and well for the village of households placed by hand
const built = [
  ...base,
  { farm: near },
  { farm: a, fill: 'couple' },
  { farm: b, fill: 'empty' },
  { pawn: b, sex: 'f', age: 40 },
  { pawn: b, sex: 'm', age: 12 },
  { pawn: near, sex: 'm', age: 17, servant: true },
];
st = tryPlaces(built);
assert(!(st instanceof Error), `households built by hand: ${st.message}`);
const hhOf = (t) => st.households[farmOn(t).household],
  ages = (t) =>
    hhOf(t)
      .members.map((id) => st.pawns[id].age)
      .sort((x, y) => x - y);
assert.strictEqual(hhOf(a).members.length, 2, 'a couple');
assert(st.unions.some((u) => hhOf(a).members.includes(u.a) && hhOf(a).members.includes(u.b)));
assert.deepStrictEqual(ages(b), [12, 40]);
assert.strictEqual(st.pawns[hhOf(b).holder].age, 40, 'the first adult placed holds the farm');
assert(
  hhOf(near).members.some((id) => st.pawns[id].servant && st.pawns[id].age === 17),
  'a servant joins the family',
);
assert.deepStrictEqual(checkState(st), []);
Sim.advance(st, 24 * 10);
assert.deepStrictEqual(checkState(st), []);
const greenT = sites(a, 1, 3).find(
  (t) =>
    !(tryPlaces([...base, { farm: a, fill: 'couple' }, { farm: b, fill: 'empty' }, { green: t }]) instanceof Error),
);
assert(greenT !== undefined, 'a green finds a tile by the households');
st = tryPlaces([...base, { farm: a, fill: 'couple' }, { farm: b, fill: 'empty' }, { green: greenT }]);
const vb = st.villages[farmOn(a).village];
assert(vb.green && vb.well && vb.center === greenT, "the green is the village's centre, with its well");
assert(
  farmOn(b).household === null && farmOn(b).state === 'derelict' && farmOn(b).emptySince < 0,
  'a farm with no one stands empty',
);
assert.deepStrictEqual(checkState(st), []);
Sim.advance(st, 24 * 10);
assert.deepStrictEqual(checkState(st), []);
st = tryPlaces([...base, { farm: a, fill: 'ruin' }]);
assert(farmOn(a).state === 'ruin' && farmOn(a).condition < 0.2 && farmOn(a).household === null, 'a ruin');
assert.deepStrictEqual(checkState(st), []);
for (const [bad, k] of [
  [[...base, { farm: a, fill: 'empty' }, { pawn: a, sex: 'm', age: 9 }], 2],
  [[...base, { pawn: a, sex: 'm', age: 30 }], 1],
  [[...base, { farm: a, fill: 'ruin' }, { pawn: a, sex: 'm', age: 30 }], 2],
  [[...base, { green: centre }], 1],
]) {
  const e = tryPlaces(bad);
  assert(e instanceof Error && e.place === k, `refused, place ${k}: ${e.message || 'seeded'}`);
}
st = tryPlaces([{ farm: a, fill: 'empty' }]); // houses with no one are a run too, for the editor to show: Play waits for someone
assert(!(st instanceof Error) && st.households.length === 0 && st.farmsteads.length === 1);
assert.deepStrictEqual(checkState(st), []);
st = tryPlaces(places);

// a village asked for with its fields (the editor's cluster; Kim, 21 Dec 2026) has the generator's; without, its farms are bare
{
  const fieldsOf = (s) => s.farmsteads.map((f) => f.fields.length);
  assert(fieldsOf(tryPlaces([{ village: centre, farms: 5 }])).every((n) => n === 0));
  const s = tryPlaces([{ village: centre, farms: 5, fields: true }]);
  assert(
    !(s instanceof Error) && fieldsOf(s).every((n) => n >= 1),
    `a cluster has its fields: ${s.message || fieldsOf(s)}`,
  );
  assert.strictEqual(VB['sim/scenarios'].handWarnings(s).size, 0, 'a cluster is warned of nothing');
  assert.deepStrictEqual(checkState(s), []);
}
// a row village (Kim, 21 Dec 2026): farms along a drawn line, their fields behind the house, away from the line; laid it is one village
{
  const { rowOf } = VB['sim/byhand'],
    toLine = (line, t) => Math.min(...line.map((l) => hexSteps(w, l, t)));
  Cover.restore(w, kept);
  let best = null;
  // the straight line of 9 tiles east with the most fields behind its farms, open on both sides
  for (let i = 0; i < w.N; i++) {
    const line = [i];
    while (line.length < 9) {
      const last = line[line.length - 1],
        j = [0, 1, 2, 3, 4, 5]
          .map((k) => w.nb[last * 6 + k])
          .find((n) => n >= 0 && w.hy[n] === w.hy[last] && w.hx[n] > w.hx[last]);
      if (j === undefined || w.water[j] || w.river[j]) break;
      line.push(j);
    }
    if (line.length < 9 || w.water[i] || w.river[i]) continue;
    const row = rowOf(w, line, 2, new Set());
    const side = row.farms.map((f) => Math.sign(w.hy[f.house] - w.hy[i])),
      fields = row.farms.reduce((n, f) => n + f.fields.length, 0);
    if (side.some((x, k) => k && x === side[k - 1])) continue;
    if (!best || fields > best.fields) best = { line, row, fields };
  }
  assert(best && best.row.farms.length >= 4, 'a line has room for a row, its farms on alternating sides');
  const { line, row } = best;
  assert(line.includes(row.green), 'the green lies on the line');
  const tiles = row.farms.flatMap((f) => [f.house, ...f.fields]);
  assert.strictEqual(
    new Set([...tiles, ...line]).size,
    tiles.length + line.length,
    'one thing to a tile, and the line open',
  );
  for (const f of row.farms) {
    assert.strictEqual(toLine(line, f.house), 1, 'a house stands beside the line');
    assert(f.fields.length >= 1, 'a farm of a row has its field');
    f.fields.forEach((t, k) =>
      assert.strictEqual(toLine(line, t), k + 2, 'the fields lie behind the house, one beyond the other'),
    );
  }
  const n = (gap) => rowOf(w, line, gap, new Set()).farms.length;
  assert(n(1) > n(2) && n(2) > n(3), `the spacing sets the farms: ${[n(1), n(2), n(3)]}`);
  assert.strictEqual(rowOf(w, line, 2, new Set(), [line[4]]).green, -1, 'no second green beside one that stands');
  const s = tryPlaces([
    ...row.farms.map((f) => ({ farm: f.house })),
    { green: row.green },
    ...row.farms.flatMap((f) => f.fields.map((t) => ({ field: t, of: f.house }))),
  ]);
  assert(!(s instanceof Error), `a row laid: ${s.message}`);
  assert.strictEqual(s.villages.length, 1, 'a row is one village');
  assert.strictEqual(s.villages[0].center, row.green);
  for (const f of row.farms)
    assert.deepStrictEqual(
      s.farmsteads.find((g) => g.house === f.house).fields.map((x) => x.tile),
      f.fields,
    );
  assert.strictEqual(VB['sim/scenarios'].handWarnings(s).size, 0, 'a row on good land is warned of nothing');
  assert.deepStrictEqual(checkState(s), []);
  Sim.advance(s, 24 * 10);
  assert.deepStrictEqual(checkState(s), []);
}

// a ring village (Kim, 21 Dec 2026): farms round an open green, their fields outward behind the houses
{
  const { ringOf } = VB['sim/byhand'],
    dist = (c, t) => hexSteps(w, c, t);
  Cover.restore(w, kept);
  let c = -1,
    most = -1;
  for (let i = 0; i < w.N; i++) {
    const n = ringOf(w, i, 6, 2, new Set()).farms.reduce((m, f) => m + f.fields.length, 0);
    if (n > most) {
      most = n;
      c = i;
    }
  }
  const ring = ringOf(w, c, 6, 2, new Set()),
    tiles = ring.farms.flatMap((f) => [f.house, ...f.fields]);
  assert(ring.farms.length >= 5 && ring.green === c, `a place with room for a ring: ${ring.farms.length}`);
  assert.strictEqual(new Set([...tiles, c]).size, tiles.length + 1, 'one thing to a tile');
  for (const f of ring.farms) {
    assert.strictEqual(dist(c, f.house), 2, 'the houses stand on one ring');
    assert(f.fields.length >= 1, 'a farm of a ring has its field');
    f.fields.forEach((t, k) => assert.strictEqual(dist(c, t), k + 3, 'the fields run outward behind the house'));
  }
  const wide = ringOf(w, c, 6, 3, new Set()).farms;
  assert(wide.length && wide.every((f) => dist(c, f.house) === 3), 'looser spacing, a wider ring');
  const again = ringOf(w, c, 6, 2, new Set([ring.farms[0].house, ring.farms[1].fields[0]])).farms.flatMap((f) => [
    f.house,
    ...f.fields,
  ]);
  assert(
    !again.includes(ring.farms[0].house) && !again.includes(ring.farms[1].fields[0]),
    'a tile taken is left as it is',
  );
  assert.strictEqual(ringOf(w, w.water.indexOf(1), 6, 2, new Set()).farms.length, 0, 'no ring about a tile of water');
  const s = tryPlaces([
    ...ring.farms.map((f) => ({ farm: f.house })),
    { green: c },
    ...ring.farms.flatMap((f) => f.fields.map((t) => ({ field: t, of: f.house }))),
  ]);
  assert(!(s instanceof Error), `a ring laid: ${s.message}`);
  assert(s.villages.length === 1 && s.villages[0].center === c, 'a ring is one village about its green');
  assert.strictEqual(VB['sim/scenarios'].handWarnings(s).size, 0, 'a ring on good land is warned of nothing');
  assert.deepStrictEqual(checkState(s), []);
  Sim.advance(s, 24 * 10);
  assert.deepStrictEqual(checkState(s), []);
}

// no room: the place says which it is; nothing placed is refused
const sea = w.water.indexOf(1);
for (const [bad, k] of [
  [[...places, { farm: sea }], 4],
  [[{ village: sea, farms: 3 }], 0],
  [[...places, { farm: near }], 4],
]) {
  const e = tryPlaces(bad);
  assert(e instanceof Error && e.place === k, `no room is reported for place ${k}: ${e.message || 'seeded'}`);
}
assert(tryPlaces([]) instanceof Error);

// a world put back seeds the same run; and that run goes on, sound
// a household set out person by person (the editor's household panel, Kim 20 Dec 2026): those people exactly, named, wed and kin as listed
{
  const people = [
    { sex: 'm', age: 40, given: 'Arvid', fatherName: 'Hans', spouse: 1 },
    { sex: 'f', age: 37, given: 'Tora', fatherName: 'Lars', spouse: 0 },
    { sex: 'f', age: 9, given: 'Kerstin', father: 0, mother: 1 },
    { sex: 'm', age: 17, given: 'Per', fatherName: 'Mats', servant: true },
  ];
  const s = tryPlaces([...base, { farm: a, people }]),
    f = s.farmsteads.find((g) => g.house === a),
    hh = s.households[f.household],
    of = (n) => s.pawns.find((q) => q.given === n && hh.members.includes(q.id));
  assert.deepStrictEqual(hh.members.map((m) => s.pawns[m].given).sort(), ['Arvid', 'Kerstin', 'Per', 'Tora']);
  assert.strictEqual(hh.holder, of('Arvid').id, 'the first grown one not a servant holds the farm');
  assert(of('Per').servant && of('Kerstin').father === of('Arvid').id && of('Kerstin').mother === of('Tora').id);
  assert(
    s.unions.some((u) => u.end === null && [u.a, u.b].sort().join() === [of('Arvid').id, of('Tora').id].sort().join()),
  );
  assert.deepStrictEqual(checkState(s), []);
  const none = tryPlaces([...base, { farm: a, people: [{ sex: 'f', age: 6 }] }]);
  assert(none.farmsteads.find((g) => g.house === a).household === null, 'a child alone makes no household');
}
// a field painted for a farm (the editor, Kim 20 Dec 2026): that farm's, however far from its house
{
  const far2 = sites(near, 9, 14).find((t) => {
    const s = tryPlaces([...base, { farm: near }, { field: t, of: near }]);
    return !(s instanceof Error);
  });
  assert(far2 !== undefined, 'a far field can be painted for a farm');
  const s = tryPlaces([...base, { farm: near }, { field: far2, of: near }]);
  assert(
    s.farmsteads.find((g) => g.house === near).fields.some((x) => x.tile === far2),
    'the painted field is the farm’s',
  );
  assert(
    tryPlaces([...base, { farm: near }, { field: far2 }]).farmsteads.some((g) => g.fields.some((x) => x.tile === far2)),
    'unpainted, a field that far is of the nearest farm (the rules bent)',
  );
}
const one = JSON.stringify(Sim.save(tryPlaces(places))),
  two = JSON.stringify(Sim.save(tryPlaces(places)));
assert.strictEqual(one, two, 'a world kept and put back seeds the same run');
const fresh = generate(SEED, SIZE); // and the same as on a world never seeded before, generated anew
assert.strictEqual(
  JSON.stringify(Sim.save(Sim.seed(fresh, SEED, 'manual', places))),
  one,
  'a world put back is as a world raised anew',
);
st = tryPlaces(places);
Sim.advance(st, 24 * 12);
assert.deepStrictEqual(checkState(st), []);
console.log(
  `manual: a village of ${laid} and 3 households placed by hand, ${st.pawns.length} people in ${st.villages.length} villages; no room named; a world put back seeds the same run`,
);
