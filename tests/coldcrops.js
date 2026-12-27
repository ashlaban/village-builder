// @suite fast
// Crops that will not ripen (Kim, 19 Dec 2026: the head refuses a crop that will not ripen on its tile, and the Yield overlay marks it).
// A tiny farm at seed 7 with its fields' tiles made colder than the usual field (sim/weather GROW): a degree and a half shuts wheat's
// window (sim/weather ripensOn), so the player's crop out of turn and a rotation with wheat are warned of (not refused), a good head's
// choice passes over it, and a farm already in barley and wheat leaves it for a rotation that ripens; barley still ripens there.
const assert = require('assert'),
  VB = require('../src/load.js');
const W = VB['sim/weather'],
  R = VB['sim/rotations'],
  { CLIMATE } = VB['sim/climate'];
const { cal } = VB['sim/rules'],
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');

const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f = st.farmsteads[0],
  hh = st.households[f.household],
  fd = f.fields[0];
assert(fd, 'the farm has a field');
assert(W.ripensOn(st.w, fd.tile, 'wheat'), 'on the tiny world (inland, the middle world) wheat ripens');
assert.strictEqual(R.turnWhy(st, f, hh, fd.tile, 'wheat', cal(st.t)), null, 'and may be chosen out of turn');
// the farm's fields a degree and a half colder than the usual field
const { mean, amp } = VB['world/climate'].curve(CLIMATE.worlds.middle);
for (const q of f.fields) {
  st.w.tJan[q.tile] = mean - amp + CLIMATE.seaJan * W.GROW.hold - 1.5;
  st.w.tJul[q.tile] = mean + amp + CLIMATE.seaJul * W.GROW.hold - 1.5;
}
const cold = { ...st.w }; // a fresh world object: the tiles' normal and shifts are kept per world (sim/weather), not state
st.w = cold;
assert(!W.ripensOn(st.w, fd.tile, 'wheat'), 'a degree and a half colder: wheat does not ripen');
assert(W.ripensOn(st.w, fd.tile, 'barley'), 'barley does');
// the player is warned, not refused (Kim, 19 Dec 2026): the verb takes it, the field's view marks it cold
assert.strictEqual(
  R.turnWhy(st, f, hh, fd.tile, 'wheat', cal(st.t)),
  null,
  "the player's wheat out of turn is not refused",
);
const FV = R.fieldView(st, fd.tile);
assert(
  FV.crops.find((x) => x.crop === 'wheat').cold && !FV.crops.find((x) => x.crop === 'barley').cold,
  'wheat warned, barley not',
);
assert.strictEqual(FV.rotations.find((x) => x.key === 'wheat').cold, 'wheat', 'barley and wheat warned of its wheat');
assert.strictEqual(R.turnWhy(st, f, hh, fd.tile, 'peas', cal(st.t)), null, 'peas may be chosen');
hh.grain = { ...(hh.grain || {}), wheat: 500, barley: 500 };
assert.strictEqual(R.rotationWhy(st, f, hh, 'wheat'), null, 'nor barley and wheat for the player');
// a farm in barley and wheat already, its fields free: the head leaves it for one that ripens
for (const q of f.fields)
  Object.assign(q, { rotation: 'wheat', step: 0, crop: 'barley', stage: 'stubble', sown: null });
const ch = R.rotationChoice(st, f, hh, cal(st.t), null);
assert(ch && ch.to !== 'wheat' && !VB['sim/crops'].ROTATIONS[ch.to].courses.includes('wheat'), JSON.stringify(ch));
const rk = W.ripenReckoning(st.w, fd.tile, 'wheat');
assert(rk.got < rk.need, `the reckoning: needs ${rk.need}, gets ${rk.got}`);
// ---- sowing late (Kim, 19 Dec 2026): the player sows any day its ground is open, warned when the crop would not ripen; heads keep the
// windows. A second tiny farm, on the usual climate, at summer day 10: its head by rule may not sow barley, the played head may, and
// barley sown then would not ripen before the frost (sim/weather sownLate); the ground is shut in winter.
{
  const { setAutoOff } = require('./lib/byhand.js')(VB),
    { setClock } = require('./lib/clock.js'),
    { DAY, SEASON_DAYS, YEAR_DAYS } = VB['sim/rules'],
    { sowWhy } = VB['sim/fieldwork'];
  const w2 = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24))),
    s2 = tinyState(w2, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
    f2 = s2.farmsteads[0],
    h2 = s2.households[f2.household],
    g = f2.fields[0];
  const late = Math.ceil(s2.t / DAY / YEAR_DAYS) * YEAR_DAYS + SEASON_DAYS + 9; // summer day 10 of the coming year
  setClock(s2, late * DAY + 8);
  Object.assign(g, { crop: 'barley', stage: 'stubble', sown: null, turn: undefined });
  h2.grain = { ...(h2.grain || {}), barley: 500 };
  const c2 = cal(s2.t);
  assert(/not sown in this season/.test(sowWhy(s2, h2, g, c2, f2) || ''), 'a head by rule keeps to the window');
  Sim.inhabit(s2, h2.holder);
  setAutoOff(s2, s2.player.pawn);
  assert.strictEqual(sowWhy(s2, h2, g, c2, f2), null, 'the played head may sow in summer');
  assert(
    W.sownLate(s2.w, g.tile, 'barley', late),
    'barley sown on summer day 10 would not ripen before the frost: warned',
  );
  assert(!W.sownLate(s2.w, g.tile, 'barley', late - SEASON_DAYS + 4), 'sown on spring day 6 it ripens');
  assert(!W.sownLate(s2.w, g.tile, 'rye', late), 'rye stands the frost: no warning');
  setClock(s2, (late + 2 * SEASON_DAYS) * DAY + 8); // winter
  assert(!W.groundOpen(s2, g.tile, cal(s2.t)), 'in winter the ground is shut');
}
// ---- the frost per tile (Kim, 19 Dec 2026; third batch): a field three degrees colder than the usual field expects its frost three days
// sooner (sim/weather frostExpectedAt) and the frost takes its standing crop on its own day (sim/fields fieldsFrost), while a field on
// the usual climate keeps today's day; the usual field's frost is the world's.
{
  const { setClock } = require('./lib/clock.js'),
    { DAY, SEASON_DAYS, YEAR_DAYS } = VB['sim/rules'],
    { fieldsFrost } = VB['sim/fields'];
  const w3 = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24))),
    s3 = tinyState(w3, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
    [a, b] = s3.farmsteads[0].fields;
  assert(a && b, 'the farm has two fields');
  assert.strictEqual(W.frostExpectedAt(s3.w, a.tile), W.frostExpected(s3), "the usual field's frost is the world's");
  // a crop asked of with no tile (the page's calendar, page/ui2cal) is reaped until the usual field's frost
  assert.strictEqual(
    VB['sim/windows'].lastDay(s3, { kind: 'reap', field: { crop: 'barley' } }),
    2 * SEASON_DAYS + W.frostExpected(s3),
    'a harvest with no tile closes at the usual frost',
  );
  s3.w = { ...s3.w, tJan: s3.w.tJan.slice(), tJul: s3.w.tJul.slice() };
  s3.w.tJan[b.tile] = mean - amp + CLIMATE.seaJan * W.GROW.hold - 3;
  s3.w.tJul[b.tile] = mean + amp + CLIMATE.seaJul * W.GROW.hold - 3;
  const ea = W.frostExpectedAt(s3.w, a.tile),
    eb = W.frostExpectedAt(s3.w, b.tile);
  assert.strictEqual(ea - eb, 3, `three degrees colder: the frost expected three days sooner (${ea} vs ${eb})`);
  const autumn = Math.ceil(s3.t / DAY / YEAR_DAYS) * YEAR_DAYS + 2 * SEASON_DAYS; // autumn day 1 of the coming year
  setClock(s3, autumn * DAY + 8);
  const day = W.frostDayAt(s3, b.tile);
  assert(day < W.frostDayAt(s3, a.tile), 'this year the cold field is frosted first');
  for (const q of [a, b]) Object.assign(q, { crop: 'barley', stage: 'growing', sown: autumn - SEASON_DAYS });
  setClock(s3, (autumn + day) * DAY + 8);
  fieldsFrost(s3, cal(s3.t));
  assert.notStrictEqual(b.stage, 'growing', "on the cold field's frost day its barley is taken");
  assert.strictEqual(a.stage, 'growing', 'the field on the usual climate stands');
  assert.strictEqual(W.frostSeenAt(s3, b.tile), day, 'the frost is seen on the cold field');
  assert.strictEqual(W.frostSeenAt(s3, a.tile), null, 'and not yet on the other');
}
// ---- the window's end per tile: on a field two degrees colder barley is sown to spring day 12, not 10, and a field unsown keeps its
// course until that window has closed (sim/fields unsown); one on the usual climate goes on at the usual day's end.
{
  const { setClock } = require('./lib/clock.js'),
    { DAY, YEAR_DAYS } = VB['sim/rules'],
    { fieldsDay } = VB['sim/fields'];
  const w4 = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24))),
    s4 = tinyState(w4, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
    [a, b] = s4.farmsteads[0].fields;
  s4.w = { ...s4.w, tJan: s4.w.tJan.slice(), tJul: s4.w.tJul.slice() };
  s4.w.tJan[b.tile] = mean - amp + CLIMATE.seaJan * W.GROW.hold - 2;
  s4.w.tJul[b.tile] = mean + amp + CLIMATE.seaJul * W.GROW.hold - 2;
  const ends = [a, b].map((q) => W.sowSpanAt('barley', s4.w, q.tile)[1]);
  assert.deepStrictEqual(ends, [9, 11], 'the last sowing days of the two fields');
  const spring = Math.ceil(s4.t / DAY / YEAR_DAYS) * YEAR_DAYS;
  for (const q of [a, b])
    Object.assign(q, { rotation: 'two', step: 0, crop: 'barley', stage: 'stubble', sown: null, turn: undefined });
  const crops = [];
  for (let d = 9; d <= 12; d++) {
    setClock(s4, (spring + d) * DAY + 1);
    fieldsDay(s4, cal(s4.t));
    crops.push([a, b].map((q) => q.crop).join());
  }
  assert.deepStrictEqual(
    crops,
    ['barley,barley', 'fallow,barley', 'fallow,barley', 'fallow,fallow'],
    'each goes on the day after its own window',
  );
  const plan = s4.plans.households.get(s4.farmsteads[0].household);
  assert(plan.dirty, "the household's plan is reviewed that day");
}
// ---- the head's choices and the field's panel read the tile's own window (sim/rotations inWindow): two degrees colder, rye is sown to
// autumn day 4, not 6: a poor head in a hungry year sows its fallow field with it on day 4 and not on day 5; barley to spring day 12
{
  const { DAY, YEAR_DAYS, SEASON_DAYS } = VB['sim/rules'],
    w5 = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24))),
    s5 = tinyState(w5, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
    f5 = s5.farmsteads[0],
    h5 = s5.households[f5.household],
    q = f5.fields[0],
    poor = { skill: 0, pawn: h5.holder };
  s5.w = { ...s5.w, tJan: s5.w.tJan.slice(), tJul: s5.w.tJul.slice() };
  s5.w.tJan[q.tile] = mean - amp + CLIMATE.seaJan * W.GROW.hold - 2;
  s5.w.tJul[q.tile] = mean + amp + CLIMATE.seaJul * W.GROW.hold - 2;
  for (const x of f5.fields)
    Object.assign(x, { rotation: 'two', step: 1, crop: 'fallow', stage: 'stubble', sown: null, turn: undefined });
  f5.fields.length = 1;
  h5.grain = { rye: 60 };
  const spring = Math.ceil(s5.t / DAY / YEAR_DAYS) * YEAR_DAYS,
    on = (sday) => cal((spring + 2 * SEASON_DAYS + sday) * DAY + 5),
    act = (sday) => R.fieldsChoice(s5, f5, h5, on(sday), poor);
  assert.strictEqual(W.sowSpanAt('rye', s5.w, q.tile)[1], 2 * SEASON_DAYS + 3, 'the last sowing day of rye there');
  assert.strictEqual(act(3)?.args.crop, 'rye', 'on its last day there rye is chosen');
  assert.strictEqual(act(4), null, 'the day after, on which it could not be sown, it is not');
  assert.strictEqual(R.fieldView(s5, q.tile).next.when, 'in spring, days 3 to 12', "the panel says the tile's window");
}
console.log(
  `coldcrops ok: wheat warned of a degree and a half colder (needs ${Math.round(rk.need)} °C·d, gets ${Math.round(rk.got)}); ` +
    `the head leaves barley and wheat for ${ch.to}`,
);
