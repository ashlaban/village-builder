// @suite fast
// The trample tax (Kim, 2 Jan 2027; sim/foot TRAMPLE): a small hex of a field walked bare bears nothing, so the field yields a
// forty-ninth less for each; what a step costs stays as it was, crop or none; sowing a field
// wipes its wear. On a tiny world, through the rules, not a run.
const assert = require('assert');
const VB = require('../src/load.js'),
  F = VB['sim/foot'],
  Fields = VB['sim/fields'],
  { cal } = VB['sim/rules'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');

const st = tinyState(tinyWorld(Array(12).fill('.'.repeat(16))), [{ at: [8, 7], farms: 1 }], { seed: 4 });
const w = st.w,
  f = st.farmsteads[st.villages[0].farmsteads[0]],
  fd = f.fields[0],
  t = fd.tile,
  { TRAMPLE, SMALL } = F;
const part = () => Object.fromEntries(Fields.yieldParts(st, fd)).trodden;

// ---- the tax ----
w.foot.delete(t);
assert.strictEqual(F.trodden(w, t), 0, 'an unwalked field has no small hex bare');
assert.strictEqual(part(), 1, 'and yields in full');
const bare = [3, 10, 17, 24, 31, 38, 45];
for (const s of bare) F.layCell(w, t * 49 + s, SMALL.at[TRAMPLE.stage]);
F.layCell(w, t * 49 + 5, SMALL.at[TRAMPLE.stage] - 1); // one crossing short: it still bears
F.fadeFoot(w, 1);
assert.strictEqual(F.trodden(w, t), bare.length, 'the small hexes walked bare are counted');
assert.ok(Math.abs(part() - (1 - bare.length / 49)) < 1e-12, 'and the field yields a forty-ninth less for each');

// ---- a step costs what it did ----
const priced = () => {
  const c = F.costsOf(w);
  F.price(w, c, t);
  return Array.from(c.fine.slice(c.slot[t] * 49, c.slot[t] * 49 + 49));
};
if (!w.shut) w.shut = new Uint8Array(w.N);
w.shut[t] = 0;
const open = priced();
w.shut[t] = 1;
assert.deepStrictEqual(
  priced(),
  open,
  'a standing crop changes nothing of what a step costs (Kim, 2 Jan 2027: natural paths)',
);
w.shut[t] = 0;

// ---- sowing wipes the wear ----
Fields.sownIn(st, fd, cal(st.t));
assert.strictEqual(w.foot.has(t), false, 'a field sown has no wear left');
assert.strictEqual(part(), 1, 'and bears all over again');
console.log('trample ok');
