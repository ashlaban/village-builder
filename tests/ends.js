// @suite fast
// The map of goods to needs (sim/ends; Kim, 5-6 Dec). It is whole: every good a kind gives or uses fills a need, is a means, is open
// or is used by another kind, and every kind reaches a need or a means (a new good or kind fails here until it is placed). The 25 kinds of
// the day's former hand list keep their need; water is survival, ale drink and goodwill; timber serves warmth (firewood twice, the loom
// once); clearing stones gives tools, new ground and the house's foundation (Kim, 6 Dec); the order of the day reads the map.
const assert = require('assert');
const VB = require('../src/load.js'),
  E = VB['sim/ends'];
assert.deepStrictEqual(
  E.unmapped(),
  [],
  'the map places every good and kind: add the new ones to FILLS, STANDS, MEANS, OPEN, MORE or USES in sim/ends',
);
for (const n of Object.values(E.FILLS).flat()) assert.ok(n in E.TIER, `need ${n} has no tier`);
const HAND = {
  food: 'plow sow reap haul thresh leftGrain fish gather hunt rackfish dry milk slaughter cook grind millgrain grindAtMill salt',
  warmth: 'wood firewood cutpile',
  fodder: 'mow hay leftHay',
  drink: 'brew',
};
for (const [n, ks] of Object.entries(HAND))
  for (const k of ks.split(' ')) assert.strictEqual(E.endsOf(k).main, n, `${k} serves ${n} as on the former hand list`);
const main = (k) => E.endsOf(k).main;
assert.strictEqual(main('water'), 'water');
assert.strictEqual(E.TIER.water, 0, 'water is survival');
assert.deepStrictEqual(E.endsOf('brew').needs, ['drink', 'goodwill'], 'ale: drink (comfort) and goodwill');
assert.strictEqual(main('fell'), 'warmth', 'timber serves warmth by most of its uses');
assert.ok(E.endsOf('fell').needs.includes('clothes'), 'and clothes through the loom, kept for the shares');
assert.strictEqual(main('slaughter'), 'food', 'meat is eaten: its own good first, the hide second');
const clear = E.endsOf('clear');
assert.ok(
  clear.needs.includes('tools') && clear.means.includes('field') && clear.means.includes('house'),
  'clearing: tools, new ground, the house',
);
assert.deepStrictEqual(E.endsOf('walls').means, ['house'], 'a stage of the house serves the house, a means');
const all = E.allEnds();
assert.ok(
  Object.values(all).every((e) => (e.main === null) === (e.needs.length === 0)),
  'a main need exactly where there are needs',
);
// the order of the day reads the map: a household short of a need weighs a task serving it above one serving none
const N = VB['sim/needs'];
assert.ok(!('KIND_NEED' in N), 'no hand list beside the map');
console.log(
  `ends ok: ${Object.values(all).filter((e) => e.main).length} of ${Object.keys(all).length} kinds reach a need, ` +
    `${Object.values(all).filter((e) => !e.main && e.means.length).length} only a means; ${Object.keys(E.OPEN).length} goods open`,
);
