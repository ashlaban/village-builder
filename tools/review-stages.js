// The stages of a body's review (a household's or a village's) (VB.reviewStage; Kim, 10 Dec 2026: the AI's step A): what the head does at the review of its plan
// after sim/plans' own part, in the order they run, each with its owner, the reviews it runs at (`on`: 'day' the planning day, 'store' a
// store crossing a target, 'window' a window closing; "every" for all) and what it does. Read from the declarations, so nothing is kept
// by hand.
// node tools/review-stages.js          a line a stage
// node tools/review-stages.js --json   [{at, owner, body, on, note}]
require('./help.js')(__filename);
const VB = require('../src/load.js');
const rows = VB.REVIEW_STAGES.map((s) => ({
  at: s.at,
  owner: s.owner,
  body: s.body || ['household'],
  on: s.on || null,
  note: s.note,
}));
if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 1));
else
  for (const r of rows)
    console.log(
      `${String(r.at).padStart(4)}  ${r.owner.padEnd(17)} ${r.body.join(',').padEnd(10)} ${(r.on ? r.on.join(',') : 'every').padEnd(10)} ${r.note}`,
    );
