// @suite fast
// The alderman's call (Kim, 20 and 23 Dec 2026; sim/tradeparty): a trading party in the village's name; the alderman calls it when VOYAGE.least households of the
// village want iron from the same far seller; each head not played joins by its own reckoning; while it is called no household sends a
// party of its own; on its day one carrier, the biggest stake, fetches the whole purchase with the price carried out as grain, the
// others' stakes pay its food, and the blooms are shared out by stake as they come in; the village waits PARTY.wait from the return.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  P = VB['sim/tradeparty'],
  D = VB['sim/decisions'],
  Stores = VB['sim/stores'],
  { hexSteps } = VB['sim/hex'],
  { scenario } = require('./lib/probe.js');
const { setTools, setHours } = require('./lib/tools.js');
const assert = require('assert');
// seed 3 (7 until one village in four stood on a headland, 24 Dec 2026)
const st = scenario('populous', 3),
  hs = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.holder !== null),
  house = (h) => st.farmsteads[h.farmstead].house,
  villageOf = (h) => st.farmsteads[h.farmstead].village;
// the village with the most households, and the farthest household from it as the seller
const byV = new Map();
for (const h of hs) byV.set(villageOf(h), [...(byV.get(villageOf(h)) ?? []), h]);
const [v, mine] = [...byV.entries()].sort((a, b) => b[1].length - a[1].length)[0];
assert(mine.length >= P.PARTY.least, `a village of ${P.PARTY.least} households or more: ${mine.length}`);
let B = null,
  far = 0;
for (const b of hs) {
  if (villageOf(b) === v) continue;
  const d = Math.min(...mine.map((a) => hexSteps(st.w, house(a), house(b))));
  if (d > far) [far, B] = [d, b];
}
P.PARTY.near = Math.floor(far / 2);
P.PARTY.hours = 1000; // the island is small: any seller reached over land
for (const h of hs) h.metal.iron = 0; // nobody spares iron but the seller
B.metal.iron = 40;
setTools(B, 1);
const joiners = mine.slice(0, P.PARTY.least + 1);
for (const h of joiners) {
  setTools(h, 0.6);
  setHours(h, 300);
}
for (const h of mine) if (!joiners.includes(h)) setTools(h, 1); // the rest lack no iron
for (const h of joiners) assert(P.sellers(st, h).includes(B), 'each wants iron from the far seller');
// the alderman: a head of the village not played
const alder = joiners[0].holder;
st.villages[v].alderman = alder;
for (const h of hs) st.pawns[h.holder].control = false;
const calls = () => D.decisionsOf(st, alder).filter((d) => d.key === 'callparty');
const call = calls().find((d) => d.args.from === B.id);
assert(call, `the alderman is offered a party to the seller: ${JSON.stringify(calls().map((d) => d.args))}`);
assert(call.band === 'ready', `every prerequisite met: ${JSON.stringify(call.prereqs)}`);
assert(D.KINDS.callparty.weigh(st, alder, call.args) >= D.DECIDE.take, 'an alderman not played calls it');
// two households wanting are too few
for (const j of [joiners[2], joiners[3]]) setTools(j, 1);
assert(!calls().some((d) => d.args.from === B.id && d.band === 'ready'), 'not with fewer than VOYAGE.least wanting');
for (const j of [joiners[2], joiners[3]]) setTools(j, 0.6);
// called: the heads not played join at once, by their own reckoning
const choose = (actor, key, args) =>
  VB['sim/commands'].issue(st, { actor, verb: 'choose', args: { key, args }, source: 'player' });
const spareOf = () => VB['sim/woodsale'].spare(st, B, 'metal/iron'),
  spare0 = spareOf();
assert.strictEqual(choose(alder, 'callparty', call.args), true);
const x = st.tradeParties && st.tradeParties[0];
assert(x && x.seller === B.id && x.village === v, 'the party is called');
assert.deepStrictEqual(
  x.joined.map((j) => j.hh).sort((a, b) => a - b),
  joiners.map((h) => h.id).sort((a, b) => a - b),
  'each household wanting iron joined, none other',
);
assert(
  x.joined.every((j) => j.n >= 1),
  `each staked for whole blooms: ${JSON.stringify(x.joined)}`,
);
// from the call the blooms are held for the party: what the seller spares to anyone else falls by them (Kim, 23 Dec 2026)
const held = x.joined.reduce((k, j) => k + j.n, 0);
assert(
  Math.abs(spareOf() - (spare0 - held)) < 1e-9,
  `the seller holds ${held} blooms for the party: ${spare0} -> ${spareOf()}`,
);
// Q6: no household of the village sends its own party for iron meanwhile
for (const h of joiners) assert.strictEqual(P.sellers(st, h).length, 0, 'no own party while the party is called');
assert.strictEqual(calls().length, 0, 'no second party while one is called');
// sets out on its day: the purchase set aside at the seller's, one carrier fetches it with the price, tagged for the party
const was = new Map(joiners.map((h) => [h.id, Stores.heldOf(h, 'metal/iron')])),
  want = new Map(x.joined.map((j) => [j.hh, j.n])),
  total = x.joined.reduce((s, j) => s + j.n, 0),
  ironB = Stores.heldOf(B, 'metal/iron');
for (let i = 0; i < 4 && x.due === undefined; i++) Sim.advance(st, Sim.DAY);
assert(x.due, 'the party set out');
// one hold from the call until it is bought: set out, the blooms are still the seller's, held, and no one else may buy them
assert(
  Math.abs(Stores.heldOf(B, 'metal/iron') - ironB) < 1e-9,
  "set out, the purchase still lies in the seller's store",
);
assert(Math.abs(spareOf() - (spare0 - total)) < 1e-9, `and is still held for the party: ${spareOf()}`);
const stays = st.away.filter((j) => j.why === 'fetch' && j.gift && j.gift.stops.some((s) => s.party === x.id));
assert.strictEqual(stays.length, 1, 'one carrier for one back load');
const stop = stays[0].gift.stops.find((s) => s.party === x.id),
  carrier = st.households[stays[0].gift.to];
const biggest = Math.max(...x.joined.map((j) => j.n));
assert(want.get(carrier.id) === biggest, 'the carrier is of the biggest stake');
assert(stop.pay && stop.pay.to === B.id && stop.pay.n > 0, `the price is carried out: ${JSON.stringify(stop.pay)}`);
assert(st.villages[v].partyBack > st.t, 'the wait counts from the reckoned return');
// the others paid the carrier's food from their stakes
assert(
  carrier.ledger.some((e) => e.kind === 'party' && e.good === 'grain' && e.n > 0),
  "the carrier's food is paid from the stakes",
);
// bought as the carrier takes it up at the seller's door: then it leaves the seller's store and the hold is let go
for (let i = 0; i < 12 && Stores.heldOf(B, 'metal/iron') > ironB - total + 1e-9; i++) Sim.advance(st, Sim.DAY);
assert(Math.abs(Stores.heldOf(B, 'metal/iron') - (ironB - total)) < 1e-9, `bought at the door: ${total}`);
assert(!(VB['sim/targets'].heldFor(st, B, 'metal/iron') > 1e-9), 'the hold is let go');
// home: each household holds what it staked for, and the party is over
for (let i = 0; i < 16 && st.tradeParties.length; i++) Sim.advance(st, Sim.DAY);
for (const h of joiners)
  assert(
    Math.abs(Stores.heldOf(h, 'metal/iron') - was.get(h.id) - want.get(h.id)) < 1e-6,
    `household ${h.id} holds its share: ${Stores.heldOf(h, 'metal/iron') - was.get(h.id)} of ${want.get(h.id)}`,
  );
assert.strictEqual(st.tradeParties.length, 0, 'shared out, the party is over');
assert(!calls()[0] || calls()[0].band !== 'ready', 'no next voyage before the village has waited PARTY.wait');
console.log(
  `partycall ok: ${joiners.length} households, ${total} blooms over ${far} steps, carried by household ${carrier.id}`,
);
