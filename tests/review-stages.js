// @suite fast
// The stages of a household's review run in the order of `at`, declared by their owners (VB.reviewStage; Kim, 10 Dec 2026: the AI's step
// A, in place of the 26 listeners of the event planReviewed, which ran in load order). ORDER holds that order: a stage added, moved or
// removed is re-recorded here on purpose, as tests/clock.js holds the calendar's.
const assert = require('assert');
const VB = require('../src/load.js');

const ORDER = [
  '10 sim/water day',
  '20 sim/yields day',
  '30 sim/dress day',
  '40 sim/ironwork day',
  '50 sim/help day,store',
  '60 sim/help day',
  '70 sim/followers day',
  '80 sim/wells day',
  '90 sim/facilities day',
  '100 sim/sites day',
  '110 sim/occasions day',
  '120 sim/venues day',
  '130 sim/gathering every',
  '140 sim/loans day,store',
  '150 sim/enforcement day',
  '160 sim/asks every',
  '170 sim/estimate every',
  '180 sim/levies every',
  '190 sim/levies every',
  '200 sim/voice every',
  '210 sim/day every',
  '220 sim/authored every',
  '230 sim/projectmenu every',
  '240 sim/outlook every',
  '250 sim/trust day',
  '260 sim/advice day',
];
const got = VB.REVIEW_STAGES.map((s) => `${s.at} ${s.owner} ${s.on ? s.on.join(',') : 'every'}`);
assert.deepStrictEqual(got, ORDER, 'the review stages in their recorded order');
for (const s of VB.REVIEW_STAGES) {
  assert.ok(typeof s.note === 'string' && s.note.length > 0, `stage ${s.at} says what it does`);
  for (const w of s.on || [])
    assert.ok(['day', 'store', 'window'].includes(w), `stage ${s.at}: a review's why, not ${w}`);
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
