// @suite integration
// One check for every deal (sim/deal; Kim, 13 Dec 2026): a side takes a deal when its floor holds and gain plus allowance is not below
// zero, both in days of survival of its household (rations of welfare over its daily need). By need by default; a basis may value its
// lots itself (a gift at its size). The verdict does not depend on the unit: scaling by the daily need keeps every yes and no.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  Deal = VB['sim/deal'];
const { generated } = require('./lib/worlds.js');
const { dailyNeed } = VB['sim/hunger'];
const island = generated(3, { cols: 120, rows: 85 });
const st = Sim.seed(island, 3, 'founders');
const hh = st.households.find((h) => h.members.some((id) => st.pawns[id].died === null));
const need = dailyNeed(st, hh);
assert(need > 0, 'a household with mouths to feed');
const near = (a, b, what) => assert(Math.abs(a - b) < 1e-9, `${what}: ${a}, wanted ${b}`);

// a gift at its size: 30 rations given against an allowance of 40 is a yes; 50 is a no; the gain is -30 rations in days
const size = (st, hh, lot, sign) => sign * lot.n;
const gift = (n, allowance, floorOk = true) =>
  Deal.weigh(st, { hh, gives: [{ good: 'grain', n }], gets: [], allowance, floorOk, value: size });
let v = gift(30, 40);
assert(v.accept, 'a gift within the allowance goes ahead');
near(v.gain, -30 / need, 'the gain is the size given, in days of the household');
near(v.allowance, 40 / need, 'the allowance in days');
assert(!gift(50, 40).accept, 'a gift above the allowance does not');
assert(!gift(10, 40, false).accept, 'nor one below the floor');

// by need: a sack of grain taken is worth what the need rule says, over the daily need
v = Deal.weigh(st, { hh, gives: [], gets: [{ good: 'grain', n: 1 }], allowance: 0, floorOk: true });
near(v.gain, Deal.needValue(st, hh, 'grain', 1) / need, 'a lot taken by need, in days');
assert(v.accept, 'something for nothing is taken');
// a swap that costs more by need than it brings is refused between strangers, taken with enough allowance
const give = { good: 'grain', n: 2 },
  get = { good: 'grain', n: 1 };
v = Deal.weigh(st, { hh, gives: [give], gets: [get], allowance: 0, floorOk: true });
assert(!v.accept && v.gain < 0, 'two sacks for one is a loss');
const cover = -v.gain * need + 1e-6;
assert(
  Deal.weigh(st, { hh, gives: [give], gets: [get], allowance: cover, floorOk: true }).accept,
  'goodwill covers the loss',
);

// goods taken only to pass on share one room of KEEPING.cap, however many lots they come in: what the first fills, the next has not
{
  const { KEEPING, needValue } = Deal,
    worth = VB['sim/norms'].norm('worth', 'tar'),
    taker = { ...hh },
    room = 3 * worth,
    lot = { good: 'tar', n: 3, kept: KEEPING.cap - room };
  taker.goods = { ...hh.goods, tar: 50 }; // no need of its own
  near(needValue(st, taker, 'tar', 3, lot.kept), room, 'three barrels just fill the room');
  const all = Deal.weigh(st, { hh: taker, gives: [], gets: [lot, { ...lot }], allowance: 0, floorOk: true });
  near(all.gain, room / need, 'three more in the same deal are worth nothing');
}
console.log('deal: ok');
