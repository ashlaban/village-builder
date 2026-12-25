// @suite fast
// The seasons' weather (VB-354; design.md, Crops and the weather), on drawn years and a small constructed state: barley's factor over
// 1,000 drawn years has the mean and spread of the yearly factor it replaced (0.75 to 1.2 evenly: mean 0.975, deviation 0.13), both
// printed; each crop reads its own seasons (a dry summer leaves rye whole, a hard snowless winter touches only rye); the thaw falls on
// spring days 1 to 4 and nothing is sown before it; the frost on autumn days 8 to 12, most often the last (but in a hard year); a cold summer ripens barley (by the degree-days of GROW)
// up to 2 days later and a warm one a day earlier; two years are kept, plain data, and a season's line is told once as it begins.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const W = VB['sim/weather'],
  { SEASON_DAYS, DAY, cal } = VB['sim/rules'],
  { CROPS } = VB['sim/crops'];
const { makeStream } = VB['sim/rng'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');

// ---- 1,000 drawn years, on a bare state holding only the stream and the seasons ----
const bare = { rng: { weather: makeStream(7, 'weather') }, weather: [], record: [], t: 0 };
const stats = (a) => {
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  const sd = Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
  const q = [...a].sort((x, y) => x - y);
  return {
    mean: m,
    sd,
    p5: q[Math.floor(a.length * 0.05)],
    p95: q[Math.floor(a.length * 0.95)],
    min: q[0],
    max: q[q.length - 1],
  };
};
const years = [];
for (let y = 1; y <= 1000; y++) {
  bare.weather.push({ year: y, seasons: [], thaw: 0, frost: 0 });
  while (bare.weather.length > 2) bare.weather.shift();
  const r = bare.rng.weather,
    tri = () => Math.round((VB['sim/rng'].next(r) + VB['sim/rng'].next(r) - 1) * 100) / 100;
  for (let s = 0; s < 4; s++) bare.weather[bare.weather.length - 1].seasons.push([tri(), tri()]);
  years.push(Object.fromEntries(['barley', 'rye', 'peas'].map((k) => [k, W.cropFactor(bare, k)])));
}
const b = stats(years.map((x) => x.barley)),
  uniform = { mean: 0.975, sd: 0.45 / Math.sqrt(12) };
const fmt = (s) =>
  `mean ${s.mean.toFixed(3)}, deviation ${s.sd.toFixed(3)}, 5% ${s.p5.toFixed(2)}, 95% ${s.p95.toFixed(2)}, range ${s.min.toFixed(2)} to ${s.max.toFixed(2)}`;
console.log(`barley over 1,000 drawn years: ${fmt(b)}`);
console.log(
  `the yearly factor it replaced: mean ${uniform.mean}, deviation ${uniform.sd.toFixed(3)}, range 0.75 to 1.2`,
);
for (const k of ['rye', 'peas']) console.log(`${k}: ${fmt(stats(years.map((x) => x[k])))}`);
assert.ok(Math.abs(b.mean - uniform.mean) < 0.01, `barley's mean ${b.mean} is the old factor's`);
assert.ok(Math.abs(b.sd - uniform.sd) < 0.015, `barley's spread ${b.sd} is the old factor's`);
// ---- hard years (WEATHER.hard; Kim, 13 Dec 2026): off at p 0; on, about p of years, more after a hard one, a cold wet summer, an
// early frost, and barley's factor below the normal year's ----
{
  const H = W.WEATHER.hard,
    was = H.p;
  const draw = (p, n) => {
    H.p = p;
    const st = {
        rng: { weather: makeStream(11, 'weather'), hardYears: makeStream(11, 'hardYears') },
        weather: [],
        record: [],
        t: 0,
      },
      out = [];
    for (let y = 1; y <= n; y++) {
      for (let s = 0; s < 4; s++) W.seasonBegins(st, { year: y, season: s }, true);
      const now = st.weather[st.weather.length - 1];
      out.push({ hard: !!now.hard, frost: now.frost, summer: now.seasons[1], barley: W.cropFactor(st, 'barley') });
    }
    return out;
  };
  try {
    assert.ok(!draw(0, 200).some((x) => x.hard), 'p 0: no hard year');
    const calm = draw(0, 2000),
      ys = draw(0.1, 2000),
      hard = ys.filter((x) => x.hard),
      after = ys.filter((x, i) => i > 0 && ys[i - 1].hard),
      share = hard.length / ys.length;
    // the hard coin has its own stream: a year that is not hard has the weather it has with hard years off
    assert.ok(
      ys.every((x, i) => x.hard || (x.frost === calm[i].frost && String(x.summer) === String(calm[i].summer))),
      'years not hard are drawn as with p 0',
    );
    console.log(
      `hard years at p 0.1: ${(100 * share).toFixed(1)}%, after a hard one ${((100 * after.filter((x) => x.hard).length) / after.length).toFixed(0)}%`,
    );
    assert.ok(share > 0.08 && share < 0.16, `about a tenth of years hard (runs lift it): ${share}`);
    assert.ok(after.filter((x) => x.hard).length / after.length > 0.2, 'hard years come in runs');
    for (const x of hard) {
      assert.ok(x.summer[0] <= -0.4 && x.summer[1] >= 0.3, 'a hard summer is cold and wet');
      assert.ok(x.frost >= H.frostFrom && x.frost < W.WEATHER.frostFrom, 'its frost falls early');
    }
    const mean = (a) => a.reduce((t, x) => t + x.barley, 0) / a.length;
    assert.ok(mean(hard) < mean(ys.filter((x) => !x.hard)) - 0.15, 'barley reads worse in a hard year');
  } finally {
    H.p = was;
  }
}
const corr = (k) => {
  const xs = years.map((x) => x.barley),
    ys = years.map((x) => x[k]),
    mx = stats(xs).mean,
    my = stats(ys).mean;
  let sxy = 0,
    sxx = 0,
    syy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
};
console.log(`correlation with barley over the years: rye ${corr('rye').toFixed(2)}, peas ${corr('peas').toFixed(2)}`);
assert.ok(corr('rye') < 0.5, 'barley and rye fail in different years');

// ---- each crop's own seasons, on chosen weather ----
const set = (
  seasons,
  last = [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
) => {
  bare.weather = [
    { year: 0, seasons: last, thaw: 0, frost: 11 },
    { year: 1, seasons, thaw: 0, frost: 11 },
  ];
};
set([
  [0, 0],
  [0, -1],
  [0, 0],
  [0, 0],
]); // a drought summer
assert.ok(
  W.cropFactor(bare, 'barley') < W.factorOf(0) && W.cropFactor(bare, 'peas') < W.cropFactor(bare, 'barley'),
  'a drought: barley poor, peas poorer',
);
assert.strictEqual(W.cropFactor(bare, 'rye'), W.factorOf(0), 'and the rye whole');
set(
  [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  [
    [0, 0],
    [0, 0],
    [0, 0],
    [-1, -1],
  ],
); // last winter hard and snowless
assert.ok(
  W.cropFactor(bare, 'rye') < 0.6 && W.cropFactor(bare, 'barley') === W.factorOf(0),
  'a bare frost touches only the rye',
);
// a hard last year is seeded with its hard summer and autumn, as a year drawn in play
{
  const st = {
    rng: { weather: makeStream(5, 'weather'), hardYears: makeStream(5, 'hardYears') },
    weather: [],
    record: [],
  };
  st.rng.hardYears.fix = 0;
  W.seedWeather(st, { year: 3, season: 0 });
  const [last] = st.weather,
    { summer, autumn } = W.WEATHER.hard,
    in_ = (x, [lo, hi]) => x >= lo && x <= hi;
  assert.ok(last.hard && last.seasons.length === 4, 'last year is hard, and whole');
  for (const [s, H] of [
    [1, summer],
    [2, autumn],
  ])
    assert.ok(in_(last.seasons[s][0], H.warmth) && in_(last.seasons[s][1], H.wetness), `season ${s} is a hard year's`);
}
// ---- ripening by degree-days (sim/weather GROW; Kim, 19 Dec 2026) ----
// three tiles: the usual field (the middle world at sea level, GROW.hold of the open sea's hold), one a degree colder, one a degree warmer
{
  const { CLIMATE } = VB['sim/climate'],
    { CROPS } = VB['sim/crops'],
    { GROW } = W,
    c = CLIMATE.worlds.middle,
    { mean, amp } = VB['world/climate'].curve(c),
    jan = mean - amp + CLIMATE.seaJan * GROW.hold,
    jul = mean + amp + CLIMATE.seaJul * GROW.hold,
    w = { lat: c, tJan: new Float32Array([jan, jan - 1, jan + 1]), tJul: new Float32Array([jul, jul - 1, jul + 1]) };
  const usualDay = (k) => CROPS[k].sow[0] * 12 + GROW.usual[CROPS[k].sow[0]];
  for (const k of ['barley', 'peas', 'oats', 'wheat', 'rye'])
    assert.strictEqual(
      W.ripeAfter(w, 0, k, usualDay(k)),
      CROPS[k].ripe,
      `${k}: the usual field ripens on its CROPS days`,
    );
  const b = usualDay('barley');
  assert.ok(W.ripeAfter(w, 1, 'barley', b) > CROPS.barley.ripe, 'a colder tile ripens barley later');
  assert.ok(W.ripeAfter(w, 2, 'barley', b) < CROPS.barley.ripe, 'a warmer tile sooner');
  assert.ok(
    W.ripeAfter(w, 0, 'barley', 0) > W.ripeAfter(w, 0, 'barley', b),
    'sown on spring day 1, the cold ground gives little',
  );
  // the year's warmth: a field on the usual tile sown on its usual day of year 2, ripe by the drawn seasons' warmth
  const ripeOn = (summer) => {
    const st = {
        w,
        weather: [
          {
            year: 2,
            seasons: [
              [0, 0],
              [summer, 0],
              [0, 0],
              [0, 0],
            ],
            thaw: 0,
            frost: 11,
          },
        ],
      },
      fd = { tile: 0, crop: 'barley', sown: 48 + b };
    let d = fd.sown;
    while (!W.ripeBy(st, fd, d)) d++;
    return d - fd.sown;
  };
  assert.strictEqual(ripeOn(0), CROPS.barley.ripe, 'a normal summer: on its days');
  assert.ok(ripeOn(-1) > ripeOn(0) && ripeOn(-1) <= ripeOn(0) + 3, 'a cold summer: barley ripe up to 3 days later');
  assert.ok(ripeOn(1) < ripeOn(0) && ripeOn(1) >= ripeOn(0) - 2, 'a warm summer: sooner');
  // the sowing window by the tile's warmth: the usual field's is CROPS sow; a colder tile's spring later and its rye's end sooner; on a
  // tile a degree and a half colder wheat's window shuts before it opens (it would not ripen before the frost), and further north too
  const span = (k, t, ww = w) => W.sowSpanAt(k, ww, t);
  for (const k of ['barley', 'wheat', 'rye'])
    assert.deepStrictEqual(span(k, 0), span(k, null), `${k}: the usual field's window is CROPS sow`);
  assert.deepStrictEqual(span('barley', 0), [0, 9], 'barley on spring days 1 to 10');
  const cold = { lat: c, tJan: new Float32Array([jan - 1.5]), tJul: new Float32Array([jul - 1.5]) },
    sc = W.sowShift(cold, 0);
  assert.ok(
    sc.spring > 0 && sc.autumn > 0,
    `a degree and a half colder: spring later, autumn ends sooner (${JSON.stringify(sc)})`,
  );
  assert.deepStrictEqual(
    span('rye', 0, cold),
    [24, 29 - sc.autumn],
    'the rye sown earlier: its window ends sooner (it opens on autumn day 1)',
  );
  assert.strictEqual(span('barley', 0, cold)[0], sc.spring, 'the spring sowing opens later');
  const wheat = span('wheat', 0, cold);
  assert.ok(wheat[1] < 9 + sc.spring, `wheat's window closed by the frost: ${wheat}`);
  const bitter = { lat: c, tJan: new Float32Array([jan - 6]), tJul: new Float32Array([jul - 6]) },
    none = span('wheat', 0, bitter);
  assert.ok(none[1] < none[0], `six degrees colder: wheat does not ripen there (${none})`);
  const st = { w, weather: [{ year: 1, seasons: [[0, 0]], thaw: 2, frost: 11 }] },
    on = (doy, t, ww = w) =>
      W.sowOpen({ ...st, w: ww }, 'barley', { doy, season: Math.floor(doy / 12), sday: doy % 12 }, t);
  assert.ok(
    !on(1, 0) && on(2, 0) && on(9, 0) && !on(10, 0),
    'the usual field: open from the thaw (spring day 3) to day 10',
  );
  assert.ok(!on(1 + sc.spring, 0, cold) && on(2 + sc.spring, 0, cold), 'the cold tile: the thaw later by its spring');
  console.log(
    `weather: windows: a degree and a half colder ${JSON.stringify(sc)}, barley ${span('barley', 0, cold)}, wheat ${wheat}, rye ${span('rye', 0, cold)}`,
  );
  console.log(
    `weather: ripening by degree-days: barley needs ${Math.round(W.needOf('barley'))}, rye ${Math.round(W.needOf('rye'))}; ` +
      `barley ${W.ripeAfter(w, 1, 'barley', b)} days a degree colder, ${W.ripeAfter(w, 2, 'barley', b)} warmer; ` +
      `summer -1 ${ripeOn(-1)}, +1 ${ripeOn(1)}`,
  );
}

// ---- the days, over the 1,000 years' draws ----
const days = { thaw: {}, frost: {} };
const st0 = {
  rng: { weather: makeStream(11, 'weather'), hardYears: makeStream(11, 'hardYears') },
  weather: [],
  record: [],
  t: 0,
};
for (let y = 1; y <= 1000; y++) {
  W.seasonBegins(st0, { year: y, season: 0 }, true);
  const now = st0.weather[st0.weather.length - 1];
  days.thaw[now.thaw] = (days.thaw[now.thaw] || 0) + 1;
  if (!now.hard) days.frost[now.frost] = (days.frost[now.frost] || 0) + 1; // a hard year's early frost: below
}
console.log(`thaw (spring sday): ${JSON.stringify(days.thaw)}; frost (autumn sday): ${JSON.stringify(days.frost)}`);
assert.deepStrictEqual(
  Object.keys(days.thaw)
    .map(Number)
    .sort((x, y) => x - y),
  [0, 1, 2, 3],
  'the thaw on spring days 1 to 4',
);
assert.deepStrictEqual(
  Object.keys(days.frost)
    .map(Number)
    .sort((x, y) => x - y),
  [7, 8, 9, 10, 11],
  'the frost on autumn days 8 to 12',
);
assert.strictEqual(
  +Object.entries(days.frost).sort((x, y) => y[1] - x[1])[0][0],
  SEASON_DAYS - 1,
  'most often on the last',
);
assert.ok(st0.weather.length === 2, 'two years kept, nothing older');

// ---- in a run: nothing sown before the thaw, the line a season, plain data, the invariants ----
const st = tinyState(tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(20))), [{ at: [8, 7], farms: 2 }], {
  seed: 3,
});
const y1 = st.weather[st.weather.length - 1];
y1.thaw = 3;
let sownEarly = 0;
while (cal(st.t).doy < SEASON_DAYS) {
  Sim.advance(st, DAY / 4);
  const c = cal(st.t);
  if (c.season === 0 && c.sday < 3)
    for (const f of st.farmsteads)
      for (const fd of f.fields) if (fd.stage === 'plowed' || fd.sown !== null) sownEarly++;
}
assert.strictEqual(sownEarly, 0, 'no field hoed or sown before the thaw');
const lines = st.record.filter((e) => e && e.kind === 'weather');
assert.ok(
  lines.length === 1 && /^Summer comes in/.test(lines[0].text),
  `the summer named as it begins: ${JSON.stringify(lines)}`,
);
assert.strictEqual(
  st.weather[st.weather.length - 1].seasons.length,
  2,
  "spring's and summer's weather, drawn once each",
);
assert.deepStrictEqual(JSON.parse(JSON.stringify(st.weather)), st.weather, 'plain data');
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log('weather ok');
