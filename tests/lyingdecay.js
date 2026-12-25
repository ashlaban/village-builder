// @suite integration
// What lies out spoils (VB-1910; design.md, Goods and the farming year, Risk; Kim, 20 Dec 2026: only food and fodder, by wet and warmth
// all year, not from the frost): a lying load of food or fodder loses the day's share of its amount by the weather on its tile
// (sim/weather spoilOn: none in frost, more in warm and wet), booked to its owner as spoilage is ('lying'), and is gone once worn under
// LYING.quantum, told as spoilt; timber, stone and a cart left standing keep. The head's estimate (sim/outlook, parts.lying) is the same
// reckoning at the normal weather (sim/weather keepExpected). A tiny world: one village of two farms. Stooks in the field and hay mown on
// the meadow wear by the same reckoning (VB-2001).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  L = VB['sim/lying'];
const { LYING, TRAVEL, DAY, YEAR, SEASON_DAYS, cal } = VB['sim/rules'],
  W = VB['sim/weather'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { setClock } = require('./lib/clock.js');
const { checkState } = require('./lib/invariants.js');
const near = (a, b) => Math.abs(a - b) < 1e-6;
// summer day 5 of the coming year at 6:00, and winter day 5: a warm day, and one in frost
const summer = (st) => setClock(st, Math.ceil(st.t / YEAR) * YEAR + (SEASON_DAYS + 4) * DAY + 6);
const winter = (st) => setClock(st, Math.ceil(st.t / YEAR) * YEAR + (3 * SEASON_DAYS + 4) * DAY + 6);
const today = (st) => Math.floor(st.t / DAY);
const scene = () => {
  const w = tinyWorld(Array.from({ length: 10 }, () => '.'.repeat(20)));
  const st = tinyState(w, [{ at: [8, 5], farms: 2, sizes: [6, 6] }], { seed: 3 });
  const hh = st.households.find((h) => !h.dissolved && h.farmstead !== null),
    f = st.farmsteads[hh.farmstead];
  return { w, st, hh, f, owner: { type: 'household', id: hh.id } };
};
const booked = (hh, good) =>
  (hh.totals || []).filter((x) => x.kind === 'lying' && x.good === good).reduce((s, x) => s + x.n, 0);
const out = [];

// 1. the shares: on a summer day food and fodder lose the day's share, booked as the owner's; stone keeps; the estimate of a
// day at that share is the day's loss
{
  const { st, hh, f, owner } = scene();
  summer(st);
  const q = W.spoilOn(st, f.house, today(st));
  assert(q > 0.02 && q < 0.2, `a summer day's share: ${q}`);
  const sheaves = L.leave(st, 'haul', 100, f.house, owner),
    hay = L.leave(st, 'hay', 60, f.house, owner),
    stone = L.leave(st, 'stone', 30, f.house, owner);
  const est = L.lyingOut(st, owner, 'grain', () => 1 - q),
    estHay = L.lyingOut(st, owner, 'hay', () => 1 - q);
  assert(near(est.n, 100) && near(est.lost, 100 * q), `the estimate of a day: ${JSON.stringify(est)}`);
  L.decay(st);
  assert(near(sheaves.n, 100 * (1 - q)) && near(hay.n, 60 * (1 - q)), `a day's share: ${sheaves.n}, ${hay.n}`);
  assert(near(stone.n, 30), 'the stone keeps');
  assert(
    near(100 - sheaves.n, est.lost) && near((60 - hay.n) * TRAVEL.hay, estHay.lost),
    'the loss is the estimate, one reckoning',
  );
  assert(
    near(booked(hh, 'grain'), -est.lost) && near(booked(hh, 'hay'), -estHay.lost),
    "booked as the household's, its reason lying",
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants');
  out.push(`a summer day: ${(100 - sheaves.n).toFixed(1)} of 100 sheaves, ${(60 - hay.n).toFixed(1)} of 60 hay`);
}

// 2. a load worn under its quantum is dropped, its whole amount lost, and told; one laid under the quantum is not lost at once
{
  const { st, hh, f, owner } = scene();
  summer(st);
  const q = W.spoilOn(st, f.house, today(st)),
    n = LYING.quantum / (1 - q) - 0.01; // over the quantum, under it after a day
  L.leave(st, 'haul', n, f.house, owner);
  const big = L.leave(st, 'haul', 1000, f.house + 1, owner),
    small = L.leave(st, 'leftGrain', 5, f.house + 2, owner);
  const r0 = st.record.length;
  L.decay(st);
  assert(
    st.lying.length === 2 && st.lying.includes(big) && st.lying.includes(small),
    'the worn load is gone, the large one and the small one lie',
  );
  assert(near(small.n, 5 * (1 - q)), `the small one spoils as any: ${small.n}`);
  assert(near(booked(hh, 'grain'), -(n + 1000 * q + 5 * q)), 'all of the worn one booked lost');
  assert(
    st.record.slice(r0).some((e) => e && e.kind === 'spoilt' && /sheaves/.test(e.text)),
    'its spoiling is told',
  );
  L.decay(st, 400);
  assert(!st.lying, 'many warm days wear them all away');
  out.push(`worn under ${LYING.quantum}: dropped`);
}

// 2b. trade goods left lying: pots and cloth keep, salted food loses the share it loses in a store, whatever the weather, and ale goes by the
// barrel; like goods of one grade lie as one, and nothing of none is laid (Kim, 25 Dec 2026)
{
  const { st, hh, f, owner } = scene();
  summer(st);
  const lay = (good, n, grade) => L.leaveGoods(st, { good, grade }, n, f.house, owner),
    share = VB['sim/goods'].dailyShare(st, 'salt meat');
  const pot = lay('cookpot', 1, 3),
    meat = lay('salt meat', 40),
    ale = lay('ale', 1);
  assert(lay('cookpot', 2, 3) === pot && pot.n === 3, 'pots of one grade are one pile');
  assert(lay('cookpot', 1, 1) !== pot && lay('cloth', 0) === null, 'of another grade another; none is no pile');
  L.decay(st);
  assert(pot.n === 3 && near(meat.n, 40 * (1 - share)), `pots keep, salt meat as in a store: ${pot.n}, ${meat.n}`);
  assert(st.lying.includes(ale), 'a barrel does not go in a day');
  const r0 = st.record.length;
  L.decay(st, 48);
  assert(
    !st.lying.includes(ale) && st.lying.includes(meat) && pot.n === 3,
    'a year on: the ale is gone, the meat lies',
  );
  assert(
    st.record.slice(r0).some((e) => e && e.kind === 'spoilt' && /ale/.test(e.text)),
    'the ale lost is told by its name',
  );
  // a village's (its household gone) is a goal of the village's, as any stray load of its
  L.leaveGoods(st, { good: 'cloth', grade: 2 }, 1, f.house, { type: 'village', id: f.village });
  const posted = [];
  L.bringWork(st, st.villages[f.village], -1, null, (key) => posted.push(key));
  L.bringWork(st, hh, f.house, null, (key) => posted.push(key));
  assert.deepStrictEqual(posted, [`leftGoods:v${f.village}`, `leftGoods:h${hh.id}`], 'one goal an owner');
  assert.deepStrictEqual(checkState(st), [], 'invariants');
}

// 3. the weather: nothing spoils in frost; a wet season spoils twice a normal one, a dry one half; a warmer tile more
{
  const { st, f } = scene();
  winter(st);
  assert.strictEqual(W.spoilOn(st, f.house, today(st)), 0, 'a winter day in frost spoils nothing');
  summer(st);
  const c = cal(st.t),
    y = {
      year: c.year,
      seasons: [
        [0, 0],
        [0, 0],
      ],
      thaw: 0,
      frost: 11,
      hard: false,
    };
  st.weather.push(y);
  const normal = W.spoilOn(st, f.house, today(st));
  y.seasons[1] = [0, 1];
  const wet = W.spoilOn(st, f.house, today(st));
  y.seasons[1] = [0, -1];
  const dry = W.spoilOn(st, f.house, today(st));
  y.seasons[1] = [1, 0];
  const warm = W.spoilOn(st, f.house, today(st));
  assert(
    near(wet, normal * W.SPOIL.wet) && near(dry, normal / W.SPOIL.wet),
    `wet ${wet}, normal ${normal}, dry ${dry}`,
  );
  assert(warm > normal, `a warm summer spoils more: ${warm} against ${normal}`);
  st.weather.pop();
  out.push(
    `a summer day's share: ${normal.toFixed(3)} normal, ${wet.toFixed(3)} wet, ${dry.toFixed(3)} dry; none in frost`,
  );
}

// 4. a save from before: a lying load carries nothing but its amount, so a save made before VB-1910 loads and is worn as any
{
  const { w, st, f, owner } = scene();
  summer(st);
  L.leave(st, 'haul', 80, f.house, owner);
  const save = JSON.parse(JSON.stringify(Sim.save(st)));
  assert.deepStrictEqual(
    Object.keys(save.state.lying[0]).sort(),
    ['id', 'kind', 'n', 'of', 'owner', 't', 'tile', 'x', 'y'],
    'the fields of a load before',
  );
  const st2 = Sim.load(w, save),
    q = W.spoilOn(st2, f.house, today(st2));
  L.decay(st2);
  assert(near(st2.lying[0].n, 80 * (1 - q)), 'the loaded load is worn');
  assert.deepStrictEqual(checkState(st2), [], 'invariants');
}

// 5. the outlook shows the head's estimate: what lies out, and what of it spoils by the season's end at the normal weather, by the same
// reckoning
{
  const { st, hh, f, owner } = scene();
  summer(st);
  const c = cal(st.t),
    plan = st.plans && st.plans.households.get(hh.id);
  L.leave(st, 'haul', 50, f.house, owner);
  const O = VB['sim/outlook'].reckon(st, hh, plan || { tasks: [], targets: [] }, c),
    keep = W.keepExpected(st.w, f.house, c.day, SEASON_DAYS - c.sday);
  assert(
    O.food.parts.lying && near(O.food.parts.lying.n, 50),
    `the outlook shows the sheaves lying: ${JSON.stringify(O.food.parts.lying)}`,
  );
  assert(
    near(O.food.parts.lying.lost, Math.round(10 * L.lyingOut(st, owner, 'grain', () => keep).lost) / 10),
    'lost as the decay reckons it',
  );
  assert(O.food.parts.lying.lost > 0, 'some of it by the summer end');
  assert(near(O.hay.parts.lying.n, 0), 'no hay lies');
  out.push(`the outlook: ${O.food.parts.lying.lost} of 50 by summer's end`);
}
// 6. stooks in the field and hay mown on the meadow wear as a load lying does (VB-2001): the day's share on their tile, booked to the
// household, gone under the quantum; the outlook counts them less what the season's days take, by the same reckoning
{
  const w = tinyWorld(Array.from({ length: 10 }, () => '.'.repeat(20)));
  const st = tinyState(w, [{ at: [8, 5], farms: 2, sizes: [6, 6] }], { seed: 3, herds: true });
  const f = st.farmsteads.find(
      (x) => x.household !== null && x.meadows.length && st.households[x.household].herds.length,
    ),
    hh = st.households[f.household];
  const F = VB['sim/fields'],
    M = VB['sim/meadows'];
  const fd = f.fields[0],
    m = f.meadows[0];
  for (const x of f.fields) if (x !== fd) Object.assign(x, { stage: 'stubble', sown: null, held: 0 });
  for (const x of f.meadows) if (x !== m) Object.assign(x, { stage: 'aftermath', held: 0 });
  [...st.jobs].forEach((j) => {
    if (j.field || j.meadow) VB['sim/agents'].dropJob(st, j);
  });
  summer(st);
  Object.assign(fd, { crop: 'barley', stage: 'stooks', sown: 0, held: 80, reaped: 0 });
  Object.assign(m, { stage: 'mown', held: 30, mown: 0 });
  const c = cal(st.t),
    days = SEASON_DAYS - c.sday;
  const keptSheaves = 80 - L.lossOver(80, W.keepExpected(st.w, fd.tile, c.day, days)),
    keptHay = 30 - L.lossOver(30 / TRAVEL.hay, W.keepExpected(st.w, m.tile, c.day, days)) * TRAVEL.hay;
  assert(keptSheaves < 80 && keptHay < 30, 'the days ahead wear them in the reckoning');
  const qf = W.spoilOn(st, fd.tile, today(st)),
    qm = W.spoilOn(st, m.tile, today(st));
  F.stooksDecay(st);
  M.hayDecay(st);
  assert(near(fd.held, 80 * (1 - qf)), `a day's share of the stooks: ${fd.held}`);
  assert(near(m.held, 30 * (1 - qm)), `a day's share of the hay: ${m.held}`);
  assert(
    near(booked(hh, 'grain'), -80 * qf) && near(booked(hh, 'hay'), -30 * qm),
    "booked as the household's, its reason lying",
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants');
  const r0 = st.record.length;
  F.stooksDecay(st, 400);
  M.hayDecay(st, 400);
  assert(
    fd.stage === 'stubble' && fd.held === 0 && m.stage === 'aftermath' && m.held === 0,
    'worn under the quantum, they are gone',
  );
  assert(
    st.record.slice(r0).some((e) => e && e.kind === 'spoilt' && /stooks/.test(e.text)),
    'the spoilt stooks are told',
  );
  assert(near(booked(hh, 'grain'), -80) && near(booked(hh, 'hay'), -30), 'all of it booked lost');
  assert.deepStrictEqual(checkState(st), [], 'invariants');
  out.push(
    `stooks and hay: ${(80 * qf).toFixed(1)} of 80 sheaves and ${(30 * qm).toFixed(1)} of 30 hay a summer day; the outlook keeps ` +
      `${keptSheaves.toFixed(1)} and ${keptHay.toFixed(1)}`,
  );
}
console.log(`lyingdecay ok: ${out.join('; ')}`);
