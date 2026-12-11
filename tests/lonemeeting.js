// @suite integration
// A village of one household holds no meeting (Kim, 10 Dec 2026; the playtest of 10 Dec: a lone settler read "The meeting had no quorum
// (0 of 1 voice there)"): no call to the green, no failed meeting in the record; the office stays filled and the gathering is chosen.
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { island } = require('./lib/probe.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
let called = 0;
for (let d = 0; d < 48; d++) {
  Sim.advance(st, Sim.DAY);
  if ((st.occasions || []).some((o) => o.kind === 'meeting')) called++;
}
assert.strictEqual(st.households.filter((h) => !h.dissolved).length, 1, 'one household all year');
assert.strictEqual(called, 0, 'no meeting called to the green');
assert.strictEqual(st.record.filter((e) => e && e.kind === 'meetingFailed').length, 0, 'no failed meeting');
assert.strictEqual(st.villages[0].alderman, id, 'the settler holds the office');
assert(st.villages[0].gathering && st.villages[0].gathering.chosen !== undefined, 'the gathering is chosen');
console.log('lonemeeting: a village of one household held no meeting over a year');
