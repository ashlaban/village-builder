// @suite fast
// What a craft earns, counted as food (VB-2218; sim/yields dealt; design.md, A craftsman's food): the price of goods at the door or the
// gathering (sim/credit settle) is the seller's deals and off the buyer's, so what a seller paid for goods it sold on is off what they
// brought; a year that cost more than it brought is remembered as 0; and a smith whose fees bring half its household's need three years
// running trusts that income by its head's caution, and wants fewer fields.
const VB = require('../src/load.js');
const Y = VB['sim/yields'],
  Credit = VB['sim/credit'],
  Stores = VB['sim/stores'],
  Fields = VB['sim/fieldplans'],
  Traits = VB['sim/traits'],
  yearlyRations = Fields.yearlyRations;
const { checkState } = require('./lib/invariants.js');
const probe = require('./lib/probe.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('CRAFTINCOME FAIL:', m);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-9;
const st = probe.state();
const [maker, trader, buyer] = st.villages
  .flatMap((v) => v.farmsteads)
  .slice(0, 3)
  .map((id) => st.households[st.farmsteads[id].household]);
const deals = (hh) => Y.of(hh).tally.deals;
// the trader buys goods for 20 rations and sells them on for 30: the maker earned 20, the trader 10, the buyer nothing
for (const hh of [trader, buyer]) Stores.put(st, hh, 'grain/barley', 2000, 'start');
const gifts = Y.of(maker).tally.gifts;
check(near(Credit.settle(st, maker, trader, 20).paid, 20), 'the trader pays the maker at once');
check(near(Credit.settle(st, trader, buyer, 30).paid, 30), 'the buyer pays the trader at once');
check(
  near(deals(maker), 20) && near(deals(trader), 10) && near(deals(buyer), -30),
  `deals of maker, trader and buyer: ${deals(maker)}, ${deals(trader)}, ${deals(buyer)}`,
);
check(Y.of(maker).tally.gifts === gifts, 'a price is no gift');
check(checkState(st).length === 0, 'invariants ' + checkState(st).join('; '));
Y.close(buyer, 1);
check(Y.of(buyer).ring.deals.at(-1) === 0 && deals(buyer) === 0, 'a year that cost more than it brought is 0');

// three years of fees worth half the household's need
const smith = maker,
  head = st.plans.households.get(smith.id).head,
  half = yearlyRations(st, smith) / 2,
  wants = () => Fields.fieldsWanted(st, smith, 99, 1);
Y.of(smith).tally.deals = 0;
const before = wants();
const fees = [half, half, half * 1.5];
fees.forEach((n, i) => {
  check(i === 0 || wants() === before, `after ${i} years the head does not trust the craft yet`);
  Y.dealt(smith, n);
  Y.close(smith, i + 1);
});
const trusted = (bias) => {
  head.bias.fields = bias;
  return Y.trusted(st, smith).by.deals;
};
const mean = fees.reduce((a, b) => a + b, 0) / 3;
check(near(trusted(1 + Traits.HEAD.bias), half), 'a cautious head trusts the poor year');
check(near(trusted(1 - Traits.HEAD.bias), mean), 'a bold head trusts the mean');
check(wants() < before, `the smith wants fewer fields: ${wants()} against ${before}`);
if (failed) process.exit(1);
console.log(`craftincome ok: fields wanted ${before} -> ${wants()}`);
