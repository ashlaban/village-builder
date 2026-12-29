// @suite fast
// Field work planned by the patch (Kim, 28 Dec 2026; sim/ahead patchDays): the patches of a field its hands are to do on each day the task
// stands in the timetable, by the hours laid that day.
const assert = require('assert');
const VB = require('../src/load.js');
const { patchDays } = VB['sim/ahead'],
  DAY = 24;
const plow = { kind: 'plow', patches: 49, field: { patches: 9 } },
  reap = { kind: 'reap', patches: 20, field: { part: 25 / 49, cut: 5 } },
  jobs = new Map([
    ['plow:a', plow],
    ['reap:b', reap],
    ['fence:c', { kind: 'fence' }],
  ]),
  st = { t: 6, jobs },
  bar = (key, d, from, to) => ({ who: 1, i: 0, kind: 'x', key, from: d * DAY + from, to: d * DAY + to });
// two hands on the first day, one on the next: 12 + 4 + 4 hours of the 40 patches left
const two = {
  1: [bar('plow:a', 0, 6, 12), bar('plow:a', 1, 6, 10)],
  2: [bar('plow:a', 0, 6, 12), bar('plow:a', 2, 6, 10)],
};
assert.deepStrictEqual(patchDays(st, two, 'plow:a'), {
  all: 49,
  days: [
    [0, 24],
    [1, 8],
    [2, 8],
  ],
});
// a field sown in part is reaped in part; whole patches only, and they add up to those left
const three = { 1: [0, 1, 2].map((d) => bar('reap:b', d, 6, 13)) };
const R = patchDays(st, three, 'reap:b');
assert.strictEqual(R.all, 25);
assert.strictEqual(
  R.days.reduce((n, [, k]) => n + k, 0),
  20,
);
assert.ok(R.days.every(([, k]) => Number.isInteger(k) && k >= 6 && k <= 7));
// a night between: a bar over it counts its working hours on each side
assert.deepStrictEqual(patchDays(st, { 1: [{ ...bar('plow:a', 0, 14, 18), to: DAY + 10 }] }, 'plow:a').days, [
  [0, 20],
  [1, 20],
]);
assert.strictEqual(patchDays(st, two, 'fence:c'), null, 'other work has none');
assert.strictEqual(patchDays(st, two, null), null);
console.log('patchdays ok');
