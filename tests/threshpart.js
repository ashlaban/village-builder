// @suite integration
// Threshing gives grain as its hours are worked (Kim, 12 Dec 2026): a lone settler with all its food in sheaves has grain to eat after
// its first session at the flail, not only once the whole barn is threshed (the playtest of 11 Dec: three hungry days beside 156 rations
// of sheaves while threshing every day). The sheaves and grain together keep their sum.
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { island } = require('./lib/probe.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
Sim.plan(st, id, 'routine', { kinds: ['water', 'cook', 'fodder', 'milk', 'grind', 'thresh'] });
const hh = st.households[st.pawns[id].household];
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const g = sum(hh.grain);
hh.grain = {};
hh.unthreshed = [g];
let seen = null;
for (let h = 0; h < 48 && !seen; h++) {
  Sim.advance(st, 1);
  const j = st.jobs.get(`thresh:h${hh.id}`);
  if (j && j.done > 0 && j.done < (j.hours ?? 0) && sum(hh.grain) > 0) seen = { h, done: j.done, hours: j.hours };
}
assert(seen, 'grain threshed while the task is still under way');
const left = hh.unthreshed[0] || 0;
assert(left > 0 && left < g, `sheaves part threshed: ${left} of ${g}`);
// a lot threshed bit by bit is counted as threshed: a late load of its field makes an entry of its own, not part of the next crop's
{
  const Stores = VB['sim/stores'];
  hh.unthreshed = [];
  hh.sheafCrops = undefined;
  const rye = Stores.sheaf(st, hh, 100, -1, 'rye');
  Stores.sheaf(st, hh, 100, -1, 'barley');
  Stores.threshPart(st, hh, 100);
  Stores.thresh(st, hh);
  Stores.sheaf(st, hh, 30, rye, 'rye');
  assert.deepStrictEqual(
    [hh.unthreshed, hh.sheafCrops],
    [
      [100, 30],
      ['barley', 'rye'],
    ],
    'the late rye stays rye',
  );
}
console.log(
  `threshpart: grain ${sum(hh.grain).toFixed(1)} after ${seen.done.toFixed(1)} of ${seen.hours} hours (hour ${seen.h}), ${left.toFixed(1)} rations still in sheaf`,
);
