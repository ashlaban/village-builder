// @suite fast
// Seasons on the map (VB-083; draw/season): a tile's look from its state and its normal dates, a colder tile turning before a warmer, no snow
// in a winter that has none, and a chunk baked in each look: the land tinted and under snow, a lake iced, pine staying green, the summer's
// paint unchanged when no look is given.
const VB = require('../src/load.js'),
  S = VB['draw/season'],
  C = VB['sim/climate'],
  { DAY, SEASON_DAYS, YEAR_DAYS } = VB['sim/rules'];
const { tinyWorld } = require('./lib/tiny.js'),
  { B } = VB['world/biomes'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('SEASON FAIL:', m);
  }
};
const { TINT, ICE } = S;

// 1. One tile through a winter on the middle world, at its normal dates (sim/climate datesOf, warmth 0).
const normalAt = (lat, warm = 0) => {
  const d = C.datesOf(lat, warm);
  return { frost: d.frost, open: d.open, shuts: d.soundShut !== null };
};
const LAT = 59,
  N = C.datesOf(LAT, 0),
  NL = normalAt(LAT),
  at = (k) => (2 * SEASON_DAYS + k) * DAY + 4; // k days after autumn day 1, year 1
const look = (state, t) => {
  const c = S.tileLook(state, NL, t);
  return [S.tintOf(c), S.lakeOf(c), S.seaOf(c)];
};
const same = (a, b) => a.join() === b.join();
check(same(look('open', SEASON_DAYS * DAY + 5 * DAY), [TINT.summer, 0, 0]), 'midsummer: full green, open water');
check(same(look('open', at(N.frost - 1)), [TINT.autumn, 0, 0]), 'the day before the normal frost: autumn');
check(
  same(look('open', at(N.frost + 3)), [N.frost + 3 >= SEASON_DAYS ? TINT.bare : TINT.autumn, 0, 0]),
  'a frost later than the normal: autumn until winter begins',
);
// a mild south where no snow lies: red through the autumn, bare all winter
{
  const NS = normalAt(57, 1),
    tint = (k) => S.tintOf(S.tileLook('open', NS, at(k)));
  check(tint(SEASON_DAYS - 1) !== TINT.bare, 'the south, the last of autumn: not bare yet');
  const from = Math.max(SEASON_DAYS, C.datesOf(57, 1).frost);
  for (let k = from; k < 2 * SEASON_DAYS; k++)
    check(tint(k) === TINT.bare, `the south without snow, winter day ${k - SEASON_DAYS + 1}: bare`);
}
check(
  same(look('open', at(N.frost - S.TURN.autumn - 1)), [TINT.summer, 0, 0]),
  'autumn starts TURN.autumn days before the frost',
);
check(same(look('frost', at(N.frost)), [TINT.snow, ICE.weak, 0]), 'the frost: snow, lake ice that does not bear');
check(same(look('lakeBears', at(N.lakeBears)), [TINT.snow, ICE.bears, 0]), 'lakeBears: lake ice bears');
check(
  same(look('soundShut', at(N.soundShut)), [TINT.snow, ICE.bears, ICE.weak]),
  'soundShut: the sound skins over, not bearing',
);
check(same(look('soundBears', at(N.soundShut + 4)), [TINT.snow, ICE.bears, ICE.bears]), 'soundBears: every ice bears');
check(
  same(look('thaw', at(N.thaw)), [TINT.spring, ICE.weak, ICE.weak]),
  'the thaw: the break-up, alike on lake and sea; no snow',
);
check(same(look('open', at(N.open)), [TINT.spring, 0, 0]), 'open water, fresh green');
check(same(look('open', at(N.open + S.TURN.spring + 1)), [TINT.summer, 0, 0]), 'summer after the fresh green');
// the south of the southern world, where the sound does not shut: a thaw breaks up the lakes alone
check(
  C.datesOf(57.5, 0).soundShut === null && S.seaOf(S.tileLook('thaw', normalAt(57.5), at(26))) === 0,
  'no sea ice at a thaw where the sound does not shut',
);
// a tile whose normal winter has no frost: never snow, never ice; the broadleaf bare in winter by the calendar
let snowy = 0,
  iced = 0;
for (let d = 0; d < YEAR_DAYS; d++) {
  const c = S.tileLook('open', normalAt(55), d * DAY + 12);
  if (S.tintOf(c) === TINT.snow) snowy++;
  if (S.lakeOf(c) || S.seaOf(c)) iced++;
}
check(
  C.datesOf(55, 0).frost === null && snowy === 0 && iced === 0,
  `no snow or ice in a winter with no frost (${snowy}, ${iced})`,
);
check(
  S.tintOf(S.tileLook('open', normalAt(55), at(SEASON_DAYS + 5))) === TINT.bare,
  'bare broadleaf in a winter with no snow',
);

// 2. A world whose top row is three degrees colder than the rest, through a winter as the dates fall: the cold row's leaves turn, and its
// snow lies, first.
const cw = tinyWorld(['......', '......', '......', '......']);
for (let i = 0; i < cw.COLS; i++) {
  cw.tJan[i] -= 3;
  cw.tJul[i] -= 3;
}
const st = { w: cw, t: at(0), climate: null };
C.reckon(st, 1, 0);
const firstOf = (tint, i) => {
  for (let h = at(0); h < at(36); h += 6) {
    st.climate.day = Math.floor((h - 4) / DAY) - 2 * SEASON_DAYS;
    st.t = h;
    if (S.tintOf(S.tileLooks(st)[i]) === tint) return h;
  }
  return Infinity;
};
const cold = 0,
  warm = 3 * cw.COLS;
const turn = [firstOf(TINT.autumn, cold), firstOf(TINT.autumn, warm)],
  snow = [firstOf(TINT.snow, cold), firstOf(TINT.snow, warm)];
check(turn[0] < turn[1] && snow[0] < snow[1], `the cold row turns before the rest: autumn ${turn}, snow ${snow}`);
check(S.tileLooks(st).length === cw.N, 'a look a tile');

// 3. A chunk baked in each look on a tiny world: meadow, broadleaf, pine and a lake.
const w = tinyWorld(['..FFPP..', '..FFPP..', '..oooo..', '..oooo..', '........']);
const P = VB['draw/paint'].paint(w),
  Bake = VB['draw/bake'];
const bake = (code) => {
  const img = { data: new Uint8ClampedArray(Bake.TEX * Bake.TEX * 4) };
  const rows = code === null ? null : new Uint8Array(w.N).fill(code);
  for (const _ of Bake.bakeChunk(w, P, 0, 0, 0, img, rows));
  return img.data;
};
const px = (d, i) => {
  const p = (Math.round(w.hy[i]) * Bake.TEX + Math.round(w.hx[i])) * 4;
  return [d[p], d[p + 1], d[p + 2], d[p + 3]];
};
const tile = (b) => {
  for (let i = 0; i < w.N; i++) if (w.biome[i] === b && ((i / w.COLS) | 0) < 4) return i;
  return -1;
};
const meadow = 4 * w.COLS + 3,
  forest = tile(B.FOREST),
  pine = tile(B.PINE),
  lake = tile(B.LAKE);
const plain = bake(null),
  summer = bake(S.code(TINT.summer, 0, 0));
check(Buffer.compare(Buffer.from(plain.buffer), Buffer.from(summer.buffer)) === 0, "summer's look paints as no look");
const autumn = bake(S.code(TINT.autumn, 0, 0)),
  winter = bake(S.code(TINT.snow, ICE.bears, 0)),
  freeze = bake(S.code(TINT.snow, ICE.weak, 0));
const [fr, fg] = px(autumn, forest),
  [sr, sg] = px(summer, forest);
check(fr - fg > sr - sg + 20, `autumn's broadleaf is russet (${px(summer, forest)} -> ${px(autumn, forest)})`);
check(same(px(autumn, pine), px(summer, pine)), 'pine stays green in autumn');
const light = (c) => c[0] + c[1] + c[2];
check(light(px(winter, meadow)) > 650, `snow on the meadow (${px(winter, meadow)})`);
check(px(winter, pine)[1] < px(winter, meadow)[1], 'the pine wood under snow darker than the open snow');
check(px(summer, lake)[3] === 0, "open lake water is the water layer's, not the chunk's");
const bears = px(winter, lake),
  weak = px(freeze, lake);
check(
  bears[3] === 255 && weak[3] === 255 && light(bears) - light(weak) > 150,
  `ice that bears and ice that does not told apart (${bears}, ${weak})`,
);

// Under snow what stands wears it: a pine is drawn from the snowy set, and in summer from the green one.
const drawn = (code) => {
  const seen = new Set(),
    set = (name) => Array.from({ length: 10 }, () => ({ name })),
    sprites = Object.fromEntries(['broad', 'bare', 'pine', 'pineSnow', 'shrub', 'shrubSnow'].map((n) => [n, set(n)])),
    ctx = new Proxy({}, { get: (_, k) => (k === 'drawImage' ? (im) => seen.add(im.name) : () => {}), set: () => true });
  Bake.decorateChunk(w, ctx, 0, 0, 0, sprites, new Uint8Array(w.N).fill(code));
  return seen;
};
const winterWood = drawn(S.code(TINT.snow, 0, 0)),
  summerWood = drawn(S.code(TINT.summer, 0, 0));
check(
  winterWood.has('pineSnow') && winterWood.has('bare') && !winterWood.has('broad'),
  `snow on the wood (${[...winterWood]})`,
);
check(
  summerWood.has('pine') && summerWood.has('broad') && !summerWood.has('pineSnow'),
  `a green wood in summer (${[...summerWood]})`,
);

// Fewer decorations: about the share asked for of the trees, and of those the full map shows; all of them unless asked.
const treesAt = (share) => {
  const at = [],
    ctx = new Proxy(
      {},
      { get: (_, k) => (k === 'drawImage' ? (_im, x, y) => at.push(`${x},${y}`) : () => {}), set: () => true },
    ),
    one = Array(10).fill({});
  Bake.decorateChunk(w, ctx, 0, 0, 0, { broad: one, bare: one, pine: one, shrub: one }, null, share);
  return at;
};
const [every, halved, few] = [undefined, 0.5, 0.25].map(treesAt);
check(treesAt(1).join() === every.join(), 'all the decorations unless fewer are asked for');
check(Math.abs(halved.length / every.length - 0.5) < 0.08, `half: ${halved.length} trees of ${every.length}`);
check(Math.abs(few.length / every.length - 0.25) < 0.08, `few: ${few.length} trees of ${every.length}`);
check(
  few.concat(halved).every((p) => every.includes(p)),
  'a thinned wood has a tree where the full one has none',
);

// A hill's humps stand where they stood when the zoom goes from one level to the next: the stones of the closest are drawn beside them.
const hills = tinyWorld(Array(12).fill('^'.repeat(12)));
const humpsAt = (l) => {
  const at = [];
  let from = null;
  const ctx = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'moveTo'
          ? (x, y) => (from = [x, y])
          : k === 'quadraticCurveTo'
            ? (_cx, _cy, x, y) => from && y === from[1] && at.push(`${from},${x}`)
            : () => {},
      set: () => true,
    },
  );
  Bake.decorateChunk(hills, ctx, l, 0, 0, { pine: Array(8).fill({}) });
  return at;
};
const [humps, further] = [0, 1].map(humpsAt);
check(
  humps.length > 20 && humps.every((p) => further.includes(p)),
  `${humps.filter((p) => !further.includes(p)).length} of ${humps.length} humps jump between the two closest levels`,
);
// The lone pines on hills wear the snow too.
{
  const seen = new Set(),
    set = (name) => Array(10).fill({ name }),
    ctx = new Proxy({}, { get: (_, k) => (k === 'drawImage' ? (im) => seen.add(im.name) : () => {}), set: () => true });
  Bake.decorateChunk(
    hills,
    ctx,
    0,
    0,
    0,
    { pine: set('pine'), pineSnow: set('pineSnow') },
    new Uint8Array(hills.N).fill(S.code(TINT.snow, 0, 0)),
  );
  check([...seen].join() === 'pineSnow', `pines on snowy hills: ${[...seen]}`);
}

// Two kinds of ground meet on a wandering line, both ways over the side; by a field and by the water the line keeps to the hexagon.
const strayed = (from, onto) => {
  let n = 0;
  for (let x = -w.AP + 0.5; x < w.AP; x++)
    for (let y = -12; y <= 12; y++)
      // the brush pulls all it can, one way and the other
      for (const pull of [0, 1])
        if (Bake.groundAt(w, from, w.hx[from] + x, w.hy[from] + y, x, y, pull, 0.5) === onto) n++;
  return n;
};
const wood = w.COLS + 3, // the last broadleaf of its row, a pine east of it
  pineBy = wood + 1;
check(w.biome[wood] === B.FOREST && w.biome[pineBy] === B.PINE, 'the two woods lie side by side');
check(strayed(wood, pineBy) + strayed(pineBy, wood) > 0, 'the line between two kinds of ground keeps to the side');
w.dev = new Uint8Array(w.N);
w.dev[pineBy] = 1;
check(strayed(wood, pineBy) + strayed(pineBy, wood) === 0, "ground strays over a field's side");
w.dev[pineBy] = 0;
for (let i = 0; i < w.N; i++)
  if (!w.water[i])
    for (let d = 0; d < 6; d++)
      if (w.water[w.nb[i * 6 + d]]) check(!strayed(i, w.nb[i * 6 + d]), 'ground strays into water');

// Ice on part of a lake: the iced tile's middle is ice, a tile clear of it stays open water, and no land is iced over.
const some = new Uint8Array(w.N);
some[lake] = S.code(TINT.summer, ICE.weak, 0);
const partly = { data: new Uint8ClampedArray(Bake.TEX * Bake.TEX * 4) };
for (const _ of Bake.bakeChunk(w, P, 0, 0, 0, partly, some));
check(px(partly.data, lake)[3] === 255, 'the iced tile shows its ice');
check(px(partly.data, lake + 2)[3] === 0, 'open water two tiles off the ice');
check(same(px(partly.data, meadow), px(summer, meadow)), 'the land beside the ice as before');

// Bare rock is drawn as knolls, with a peak only on a high summit.
const fell = tinyWorld(['.....', '.MMM.', '.MMM.', '.....']);
const [top, side] = [6, 7];
fell.metres = 350;
fell.he.fill(0.3);
fell.he[side] = 0.6;
fell.he[top] = 0.8;
check(Bake.summit(fell, top) && !Bake.summit(fell, side), 'a peak on the summit, none on its shoulder');
fell.he[top] = 0.4;
fell.he[side] = 0.3;
check(!Bake.summit(fell, top), 'no peak on a top under 170 m');

// 4. The archipelago editor's look at a start date, with no run (normalLooks): each tile at the state its normal dates have brought.
{
  const w = tinyWorld(['......', '......', '......']);
  const looksAt = (doy) => S.normalLooks(w, doy * DAY + 6),
    snowy = (doy) => looksAt(doy).filter((c) => S.tintOf(c) === TINT.snow).length,
    winterII = 3 * SEASON_DAYS + 4,
    summerII = SEASON_DAYS + 4;
  check(looksAt(winterII).length === w.N, 'a look for every tile');
  const k = winterII - 2 * SEASON_DAYS,
    want = Array.from({ length: w.N }, (_, i) => {
      const d = C.normalDates(w, i),
        s = C.normalState(w, i, k);
      return d.frost !== null && s !== 'open' && s !== 'thaw';
    }).filter(Boolean).length;
  check(snowy(winterII) === want, `snow at winter II where a normal winter has it (${snowy(winterII)} of ${want})`);
  check(snowy(summerII) === 0, 'no snow in summer');
  check(
    looksAt(summerII).every((c) => S.lakeOf(c) === ICE.none && S.seaOf(c) === ICE.none),
    'no ice in summer',
  );
  const lastWeek = 3 * SEASON_DAYS - 2;
  check(
    looksAt(lastWeek).some((c) => S.tintOf(c) === TINT.autumn),
    "the leaves turn in autumn's last days",
  );
}

if (failed) {
  console.error(`season: ${failed} failed`);
  process.exit(1);
}
console.log('season: ok');
