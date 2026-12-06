// @suite fast
// The needs read from goods (sim/ends; Kim, 5-6 Dec): every kind on the day's hand list (sim/needs KIND_NEED) reads the same main need from
// its goods; every good named as filling a need is one some kind gives; a good's needs carry a tier; water is survival, ale comfort and
// goodwill; timber serves warmth (firewood twice, the loom once), and hoeing the crop's need.
const assert = require('assert');
const VB = require('../src/load.js'),
  E = VB['sim/ends'],
  { KINDS } = VB['sim/kinds'];
assert.deepStrictEqual(E.disagree(), [], 'the hand list and the goods agree');
const given = new Set(Object.values(KINDS).flatMap((K) => K.gives));
for (const g of Object.keys(E.FILLS)) assert.ok(given.has(g), `${g} fills a need but no kind gives it`);
for (const n of Object.values(E.FILLS).flat()) assert.ok(n in E.TIER, `need ${n} has no tier`);
for (const [k, n] of Object.entries(E.WRITTEN)) assert.ok(KINDS[k] && n in E.TIER, `written ${k}: ${n}`);
const main = (k) => E.endsOf(k).main;
assert.strictEqual(main('water'), 'water');
assert.strictEqual(E.TIER.water, 0, 'water is survival');
assert.deepStrictEqual(E.endsOf('brew').needs, ['drink', 'goodwill'], 'ale: drink (comfort) and goodwill');
assert.strictEqual(main('fell'), 'warmth', 'timber serves warmth by most of its uses');
assert.ok(E.endsOf('fell').needs.includes('clothes'), 'and clothes through the loom, kept for the shares');
assert.strictEqual(main('plow'), 'food', "hoeing: the crop's need");
assert.strictEqual(main('slaughter'), 'food', 'meat is eaten: its own good first, the hide second');
const all = E.allEnds();
assert.ok(
  Object.values(all).every((e) => (e.main === null) === (e.needs.length === 0)),
  'a main need exactly where there are needs',
);
assert.deepStrictEqual(E.endsOf('walls').needs, [], 'a means (walls) reaches no need here');
console.log(
  `ends ok: ${Object.values(all).filter((e) => e.main).length} of ${Object.keys(all).length} kinds reach a need`,
);
