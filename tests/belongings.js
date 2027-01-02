// @suite fast
// The belongings' table (VB-2136; design.md, Goods, production and animals: Belongings): every kind of thing owned is one row.
// 1. Each row is well formed: a group, an owner tier, fixed or movable, and its wear in years or uses or neither.
// 2. Each facility kind, making and cart kind is a row (or named here as no belonging, with the reason).
// 3. Each entity field a row names is a field of that entity in src/types.ts.
// 4. Each field of Household, Farmstead, Village or Pawn whose @state line says it is built, made, worn or has a condition is a row's
//    field (or named here as no belonging, with the reason): a new thing cannot be added without a row.
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const VB = require('../src/load.js'),
  { BELONGINGS, belongingOf } = VB['sim/belongings'],
  { FACILITY } = VB['sim/facilityrecords'],
  { MAKINGS } = VB['sim/makings'];
const SRC = path.join(__dirname, '../src');
const GROUPS = ['building', 'way', 'vehicle', 'implement', 'ware', 'worth'];

// 1. Rows well formed
for (const [kind, B] of Object.entries(BELONGINGS)) {
  assert.ok(Object.isFrozen(B), `${kind}: frozen`);
  assert.ok(GROUPS.includes(B.group), `${kind}: group ${B.group}`);
  assert.ok(B.owner === 'body' || B.owner === 'pawn', `${kind}: owner ${B.owner}`);
  assert.strictEqual(typeof B.fixed, 'boolean', `${kind}: fixed`);
  assert.strictEqual(
    B.fixed,
    B.group === 'building' || B.group === 'way' || kind === 'memorial',
    `${kind}: fixed by its group`,
  );
  assert.ok(B.at.length > 0, `${kind}: where it is kept`);
  const years = B.years === null ? [] : typeof B.years === 'number' ? [B.years] : Object.values(B.years);
  for (const y of years) assert.ok(y > 0, `${kind}: years above 0`);
  const lasts = B.lasts === undefined ? [] : typeof B.lasts === 'number' ? [B.lasts] : Object.values(B.lasts);
  for (const y of lasts)
    assert.ok(
      y > 0 && (B.group === 'building' || B.group === 'vehicle'),
      `${kind}: a building's or vehicle's structure lasts above 0 years`,
    );
  assert.ok(B.uses === null || (B.uses > 0 && typeof B.use === 'string'), `${kind}: uses and their unit`);
  assert.ok(B.mend === null || (B.mend > 0 && B.mend < 1), `${kind}: mend within 0..1`);
  assert.strictEqual(typeof B.graded, 'boolean', `${kind}: graded`);
  if (B.graded) assert.ok(!['building', 'way', 'vehicle'].includes(B.group), `${kind}: a built thing is not graded`);
  assert.ok(B.from.length > 0, `${kind}: names what it mirrors`);
}
assert.strictEqual(belongingOf('quern'), BELONGINGS.quern);
assert.strictEqual(belongingOf('grain'), null);

// 2. Registries: facility kinds, makings, cart kinds
const MAKING_ROW = {
  millwalls: 'mill',
  timberhouse: 'house',
  greathouse: 'house',
  decoration: 'house',
  rebuild: 'house',
  maintainwell: 'well',
  enlarge: 'church',
  stonechurch: 'church',
}; // the farmhouse is a rung of the house; a rebuilding, the house anew; maintaining, the well kept
const NOT_THINGS = {
  heirFarm: 'a farm for the heir: land, not a belonging',
  gate: "turning a farm's gate: a building's entrance (w.gate), not a thing",
  work: 'a gift to the village: a bridge or a church, each a facility kind with a row of its own (checked above)',
};
for (const kind of Object.keys(FACILITY)) assert.ok(belongingOf(kind), `facility kind ${kind} has a belongings row`);
for (const what of Object.keys(MAKINGS))
  if (!NOT_THINGS[what]) assert.ok(belongingOf(MAKING_ROW[what] || what), `making ${what} has a belongings row`);
for (const kind of ['hand', 'ox']) assert.strictEqual(belongingOf('cart').group, 'vehicle', `cart ${kind}`);

// 3. Named fields exist in src/types.ts
// (and in the modules: a module declares the fields it owns beside its code, as its part of the interface)
const types = fs
  .readdirSync(SRC, { recursive: true })
  .filter((f) => f.endsWith('.ts'))
  .sort()
  .map((f) => fs.readFileSync(path.join(SRC, f), 'utf8'))
  .join('\n');
function fieldsOf(iface) {
  const parts = [...types.matchAll(new RegExp(`^( *)(?:export )?interface ${iface} \\{\\n([\\s\\S]*?)^\\1\\}`, 'gm'))];
  assert.ok(parts.length, `interface ${iface} in src`);
  return new Set(parts.flatMap((m) => [...m[2].matchAll(new RegExp(`^${m[1]}  (\\w+)\\??:`, 'gm'))].map((x) => x[1])));
}
const IFACE = { household: 'Household', farmstead: 'Farmstead', village: 'Village', pawn: 'Pawn' };
const FIELDS = Object.fromEntries(Object.entries(IFACE).map(([k, I]) => [k, fieldsOf(I)]));
const named = new Set();
for (const [kind, B] of Object.entries(BELONGINGS))
  for (const at of B.at) {
    const m = at.match(/^(household|farmstead|village|pawn)\.(\w+)/);
    if (!m) continue;
    assert.ok(FIELDS[m[1]].has(m[2]), `${kind}: ${at} is a field of ${IFACE[m[1]]}`);
    named.add(`${m[1]}.${m[2]}`);
  }

// 4. Every field whose @state line says it is a thing has a row
const NOT_BELONGINGS = {
  'farmstead.ironware': "a part of the house, as its roof's kind is (sim/ironware)",
  'farmstead.left': 'the record of a household leaving its farm',
  'household.clientIn': 'a memo of a deed (the year a household became a client)',
  'household.fitsIron': 'a choice of its head',
  'household.hangingsDue': 'which of its hangings wait for a buyer (the pieces are household.hangings)',
  'household.commission': 'an order taken of a neighbour',
  'household.gathering': "a household's plan for the gathering",
  'village.gathering': "a village's gathering",
  'pawn.goodwill': 'a relation',
  'pawn.looksTo': 'a relation',
  'pawn.sleep': "a pawn's sleep",
  'pawn.worn': 'how long its days of late were, and the days it is to rest',
  'village.plots': 'land',
};
const THING = /built|made|condition|\bcond\b|wear|worn|tarred/i;
const lines = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.ts$/.test(f)) lines.push(...fs.readFileSync(p, 'utf8').split('\n'));
  }
})(path.join(SRC, 'sim'));
const things = new Set();
lines.forEach((l, i) => {
  const m = l.match(/@state (household|farmstead|village|pawn)\.(\w+)/);
  if (m && THING.test(lines.slice(i, i + 3).join(' '))) things.add(`${m[1]}.${m[2]}`);
});
assert.ok(things.size >= 10, 'the @state lines were read');
for (const f of things)
  assert.ok(
    named.has(f) || NOT_BELONGINGS[f],
    `${f} looks like a thing (its @state line): give it a belongings row or name it here`,
  );
for (const f of Object.keys(NOT_BELONGINGS))
  assert.ok(things.has(f), `${f} is no longer read as a thing: take it out of NOT_BELONGINGS`);
console.log(`belongings: ${Object.keys(BELONGINGS).length} kinds, ${things.size} thing-like fields checked`);

// 5. The fence wears in a line (VB-2137 part 1b): mended whole, half its years later it is at half, after them at nothing
{
  const { fenceCondition, keepFence } = VB['sim/belongings'],
    { YEAR } = VB['sim/rules'],
    years = BELONGINGS.fence.years,
    st = { t: 100 },
    s = { cond: 0, condAt: 0 };
  keepFence(st, s, 1);
  assert.strictEqual(fenceCondition(st, s), 1, 'mended whole');
  st.t = 100 + (years * YEAR) / 2;
  assert.ok(Math.abs(fenceCondition(st, s) - 0.5) < 1e-9, `half its years: half (${fenceCondition(st, s)})`);
  st.t = 100 + years * YEAR * 2;
  assert.strictEqual(fenceCondition(st, s), 0, 'never below nothing');
}
