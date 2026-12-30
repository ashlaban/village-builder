// @suite fast
// The stages of a body's review (a household's or a village's, `body`) run in the order of `at`, declared by their owners (VB.reviewStage; Kim, 10 Dec 2026: the AI's step
// A, in place of the 26 listeners of the event planReviewed, which ran in load order). ORDER holds that order: a stage added, moved or
// removed is re-recorded here on purpose, as tests/clock.js holds the calendar's.
const assert = require('assert');
const VB = require('../src/load.js');

const ORDER = [
  '1 sim/surprise household,village every',
  '5 sim/plans household every',
  '7 sim/ways household day,store,rethink',
  '10 sim/water household day',
  '20 sim/yields household day',
  '30 sim/dress household day',
  '31 sim/hangings household season',
  '41 sim/workshops household season',
  '42 sim/goal household season',
  '45 sim/foodbuy household day,week',
  '50 sim/help household day,store',
  '60 sim/help household day',
  '70 sim/followers household day',
  '80 sim/wells household day',
  '90 sim/facilities household day',
  '100 sim/sites household day',
  '110 sim/occasions household day',
  '120 sim/venues household day',
  '130 sim/gathering household every',
  '140 sim/loans household day,store',
  '141 sim/paying household day,store',
  '148 sim/farmoffered household day',
  '149 sim/fieldasked household day',
  '150 sim/enforcement household day',
  '152 sim/chest household season',
  '155 sim/ironwork household every',
  '157 sim/ironware household day',
  '160 sim/asks household day,week',
  '161 sim/commission household day',
  '162 sim/seabuy household day',
  '163 sim/gifts household day',
  '164 sim/commission household week',
  '165 sim/selling household week',
  '166 sim/mending household every',
  '167 sim/salttrip household every',
  '170 sim/estimate household every',
  '180 sim/levies household every',
  '190 sim/levies household every',
  '200 sim/voice household every',
  '210 sim/day household every',
  '220 sim/authored household every',
  '230 sim/projectmenu household every',
  '240 sim/surprise household rethink',
  '250 sim/trust household day',
  '260 sim/advice household day',
  '1000 sim/routines village every',
  '1010 sim/levies village every',
  '1020 sim/routines village every',
  '1030 sim/tar village every',
  '1040 sim/facilities village every',
  '1050 sim/routines village season',
];
const got = VB.REVIEW_STAGES.map(
  (s) => `${s.at} ${s.owner} ${(s.body || ['household']).join(',')} ${s.on ? s.on.join(',') : 'every'}`,
);
assert.deepStrictEqual(got, ORDER, 'the review stages in their recorded order');
for (const s of VB.REVIEW_STAGES) {
  assert.ok(typeof s.note === 'string' && s.note.length > 0, `stage ${s.at} says what it does`);
  for (const w of s.on || [])
    assert.ok(
      ['day', 'store', 'window', 'rethink', 'week', 'season'].includes(w),
      `stage ${s.at}: a review's why, not ${w}`,
    );
}
// two at one place are refused
assert.throws(() => VB.reviewStage({ at: 10, owner: 'test', note: 'twice', run: () => {} }), /declared twice/);
// a stage runs only at the reviews its `on` names
{
  const ran = [];
  const save = VB.REVIEW_STAGES.splice(0);
  try {
    VB.reviewStage({ at: 1, owner: 'test', on: ['day'], note: 'day only', run: () => ran.push('day') });
    VB.reviewStage({ at: 2, owner: 'test', note: 'every', run: () => ran.push('every') });
    VB.runReviewStages(null, { plan: null, c: null, why: 'store' });
    VB.runReviewStages(null, { plan: null, c: null, why: 'day' });
  } finally {
    VB.REVIEW_STAGES.splice(0, VB.REVIEW_STAGES.length, ...save);
  }
  assert.deepStrictEqual(ran, ['every', 'day', 'every'], 'a day-only stage skips a store review');
}
console.log('review stages: ok');
