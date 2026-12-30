// @suite fast
// What a place carries (sim/carry; Kim, 14 Dec 2026): the hours a person a year that feeding a household takes there, its ways to food
// filled best first. On the probe's small state: a household with fields is carried, its fields filled before poorer ways; the hours
// are the need over the rations an hour of what was filled; a free site is reckoned for CARRY's household; a tile in use is no site;
// the state is not changed.
const assert = require('assert'),
  VB = require('../src/load.js');
const probe = require('./lib/probe.js');
const C = VB['sim/livelihood'],
  K = VB['sim/carry'];

const st = probe.state();
const before = JSON.stringify(st.households.map((h) => [h.members, h.goods]));
const hh = st.households.find(
  (h) => !h.dissolved && h.farmstead !== null && st.farmsteads[h.farmstead].fields.length > 0,
);
assert(hh, 'the probe has a household with fields');
const c = C.carryOf(st, hh);
assert(
  c && c.perPerson > 0 && c.short === null,
  `its place carries it: ${JSON.stringify(c && { ...c, options: undefined })}`,
);
for (let i = 1; i < c.options.length; i++)
  assert(c.options[i - 1].perHour >= c.options[i].perHour, 'the options are ordered best first');
const filled = c.used.reduce((s, u) => s + u.rations, 0),
  hours = c.used.reduce((s, u) => s + u.hours, 0);
assert(Math.abs(filled - c.need) < 1e-6, 'what was filled meets the need');
assert(Math.abs(hours / c.people - c.perPerson) < 1e-9, 'the hours a person are the hours over its people');
assert(c.labour > c.hours, 'its labour covers the hours');
// a household with too little labour is not carried; ranks: a carried site above one that is not, fewer hours above more
// the fields it could still make are those its head may take in (sim/fieldplans fieldWhy): none on another village's land, none claimed
{
  const { fieldWhy } = VB['sim/fieldplans'],
    fm = st.farmsteads[hh.farmstead],
    open = (o) => o.kind === 'field' && !o.own,
    may = c.options.filter(open);
  assert(may.length, 'there is land it may still break');
  for (const o of may) assert.strictEqual(fieldWhy(st, fm, hh, o.tile), null, `tile ${o.tile}`);
  const t = may[0].tile,
    was = st.owner[t];
  st.owner[t] = -100; // lint-allow: owner a constructed state: another village's outland
  assert(!C.carryOf(st, hh).options.some((o) => o.tile === t), "another village's land is none it may break or mow");
  st.owner[t] = was; // lint-allow: owner a constructed state
}
const lame = C.carryOf(st, { ...hh, members: [] });
assert(lame === null || lame.perPerson === null, 'a household with no members is not carried');
// the grown people a barley field feeds (the Fertility overlay): its net yield over a year of rations, none where the seed is not won back
{
  const { FIELDS, ECON, YEAR_DAYS } = VB['sim/rules'],
    { barley } = VB['sim/crops'].CROPS;
  assert(
    Math.abs(K.feeds(1) * YEAR_DAYS * ECON.ration.adult - (barley.yield * FIELDS.expect - barley.seed)) < 1e-9,
    'middling land feeds its net yield',
  );
  assert(
    K.feeds(1.2) > K.feeds(1) && K.feeds(0.1) === 0,
    'better land feeds more; land that only eats its seed, nobody',
  );
  // poor land leaves rye, the poor man's grain, more of its yield than barley, and wheat less
  const { farmable, fertility } = VB['sim/crops'],
    poor = [...st.w.biome.keys()].find((i) => farmable(st.w, i) && fertility(st.w, i) < 0.7);
  assert(poor !== undefined, 'the island has poor farmland');
  const [rye, bar, wheat] = ['rye', 'barley', 'wheat'].map((k) => K.landOf(st.w, poor, k));
  assert(rye > bar && bar > wheat, `poor land by crop: rye ${rye}, barley ${bar}, wheat ${wheat}`);
}
// a free site, and a tile in use
const f = st.farmsteads[hh.farmstead];
assert.strictEqual(C.siteCarried(st, f.house), null, 'a house stands there: no site');
let site = null;
for (let t = 0; t < st.w.N && !site; t++) {
  const s = C.siteCarried(st, t);
  if (s && s.perPerson !== null) site = s;
}
assert(site, 'some free tile carries a household');
assert(
  K.carryRank(site) > K.carryRank({ ...site, perPerson: null, rations: 0 }),
  'a site that carries ranks above one that does not',
);
assert(K.carryRank({ ...site, perPerson: 10 }) > K.carryRank({ ...site, perPerson: 20 }), 'fewer hours rank higher');
// a free wood is a site too, read as the ground it is once felled and grubbed (sim/crops clearable), as the generator reads it (Kim,
// 20 Dec 2026: the House sites overlay scored no wood)
{
  const { VEG, setVeg } = VB['world/terrain'],
    w = st.w;
  let t = 0;
  while (t < w.N && !(C.siteCarried(st, t) && w.veg[t] !== VEG.WOOD)) t++;
  const was = w.veg[t];
  const open = C.siteStartup(st, t, C.siteCarried(st, t));
  setVeg(w, t, VEG.WOOD);
  const s = C.siteCarried(st, t),
    wood = C.siteStartup(st, t, s),
    F = VB['sim/forest'],
    felled = F.wooded(w, t);
  setVeg(w, t, was);
  assert(s && s.perPerson !== null, 'a free wood carries a household as a site');
  // the start-up (Kim, 20 Dec 2026): the cottage's hours and the making of the fields taken; a wood under the house felled and grubbed
  const cottage = Object.values(VB['sim/rules'].BUILD.house.cottage).reduce((a, b) => a + b, 0);
  assert(open >= cottage, `the start-up holds the cottage's ${cottage} hours: ${open}`);
  assert(felled, 'the wood is a wood by its biome');
  assert(Math.abs(wood - open - F.FELL_HOURS - F.GRUB_HOURS) < 1e-6, 'a wood under the house adds its felling');
  assert.strictEqual(C.siteStartup(st, t, null), null, 'no site, no start-up');
  // the overlay's colour: the hours a person a year with the start-up spread over the head's making years
  const years = VB['sim/fieldplans'].SITE.years;
  assert(
    Math.abs(C.siteYearly(s, wood) - (s.perPerson + wood / (years * s.people))) < 1e-9,
    'the start-up spread over its years',
  );
  assert.strictEqual(C.siteYearly(null, null), null, 'no site, no yearly cost');
}
// water that runs down is shared by a site as by a house standing there: by the other houses in reach of it and itself
{
  const { tinyWorld, tinyState } = require('./lib/tiny.js'),
    w = tinyWorld(['..........', '..........', '....o.....', '..........', '..........']),
    [site, other] = [3 * 10 + 3, 3 * 10 + 6];
  const caps = (...at) => K.fishOptions(w, site, undefined, undefined, (t) => at.includes(t)).map((o) => o.hours);
  assert(caps().length === 1 && caps()[0] > 0, 'one lake tile to fish');
  assert(Math.abs(caps(other)[0] - caps()[0] / 2) < 1e-9, 'a site by a water one house fishes gets half of it');
  assert.deepStrictEqual(caps(site, other), caps(other), 'and as much once its house stands');
  // one test asked by several sites, whose waters are searched once, answers each of them as one made for it alone
  const both = (t) => t === site || t === other,
    hours = (h, test) => K.fishOptions(w, h, undefined, undefined, test).map((o) => o.hours);
  for (const h of [site, other, site + 1])
    assert.deepStrictEqual(
      hours(h, both),
      hours(h, (t) => both(t)),
      `the site ${h} after others`,
    );
  // the House sites overlay shares it with the houses standing, as the plot search does
  const ts = tinyState(w, [{ at: [6, 3], farms: 1 }], { seed: 4 }),
    fish = C.siteCarried(ts, site).options.find((o) => o.kind === 'fish');
  assert(Math.abs(fish.hours - caps(other)[0]) < 1e-9, `the overlay's site gets half too: ${fish.hours}`);
}
const { adults, children } = K.CARRY.people;
assert.strictEqual(site.people, adults + children, "a site is reckoned for CARRY's household");
assert.strictEqual(JSON.stringify(st.households.map((h) => [h.members, h.goods])), before, 'reading changes nothing');
console.log(
  `carry ok: household ${hh.id} ${c.perPerson.toFixed(1)} h a person a year (${c.used.map((u) => u.kind).join(', ')})`,
);
