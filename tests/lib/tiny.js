// Tiny worlds for fast tests (VB-155): a world drawn as a text map, one character a tile, and a state with villages placed by hand through the
// real generators, so a rule is tested in milliseconds on land drawn for the case instead of a generated island run for years.
//   const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
//   const w = tinyWorld([
//     '..........',
//     '..FF....~~',
//     '.........~',
//   ]);
//   const st = tinyState(w, [{ at: [2, 1], farms: 2 }, { at: [8, 2], farms: 1 }], { seed: 7 });
// Rows run north to south, columns west to east; odd rows are shifted half a tile east, as the generator lays them (pointy-top, odd-r).
// Characters: . meadow, h heath, m marsh, F forest, P pine, ^ hills, M mountain, * snow, ~ sea, o lake, , beach.
const VB = require('../../src/load.js'),
  G = VB.gen,
  { mulberry32 } = VB['gen/noise'],
  { B } = VB['world/biomes'],
  T = VB['world/terrain'],
  { DIR_EVEN, DIR_ODD } = VB['world/grid'];
const CHARS = {
  '.': B.MEADOW,
  h: B.HEATH,
  m: B.MARSH,
  F: B.FOREST,
  P: B.PINE,
  '^': B.HILLS,
  M: B.MOUNTAIN,
  '*': B.TUNDRA,
  '~': B.SEA,
  o: B.LAKE,
  ',': B.BEACH,
};

// rows: array of equal-length strings. opt.stones: stones on every meadow tile (0..255, default 0); opt.seed: for the fixed tile noise.
function tinyWorld(rows, opt = {}) {
  const ROWS = rows.length,
    COLS = rows[0].length,
    N = COLS * ROWS,
    R = 28,
    SQ3 = Math.sqrt(3),
    HW = SQ3 * R,
    AP = (SQ3 / 2) * R;
  if (rows.some((r) => r.length !== COLS)) throw new Error('tinyWorld: rows of different lengths');
  const W = Math.ceil(HW * (COLS + 0.5)),
    H = Math.ceil(1.5 * R * (ROWS - 1) + 2 * R),
    STEP = 16,
    CW = Math.ceil(W / STEP) + 2,
    CH = Math.ceil(H / STEP) + 2;
  const hx = new Float32Array(N),
    hy = new Float32Array(N),
    he = new Float32Array(N),
    hp = new Float32Array(N),
    hm = new Float32Array(N);
  const biome = new Uint8Array(N),
    soil = new Uint8Array(N),
    veg = new Uint8Array(N),
    water = new Uint8Array(N),
    ocean = new Uint8Array(N),
    hrnd = new Float32Array(N),
    nb = new Int32Array(N * 6);
  const trees = new Float32Array(N),
    treesMax = new Uint8Array(N),
    stones = new Uint8Array(N),
    landDist = new Int16Array(N);
  const rand = mulberry32(opt.seed ?? 1);
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++) {
      const i = row * COLS + col,
        ch = rows[row][col],
        b = CHARS[ch];
      if (b === undefined) throw new Error(`tinyWorld: unknown tile '${ch}' at ${col}, ${row}`);
      hx[i] = HW * (col + 0.5 * (row & 1)) + AP;
      hy[i] = 1.5 * R * row + R;
      biome[i] = b;
      water[i] = b === B.SEA || b === B.LAKE ? 1 : 0;
      ocean[i] = b === B.SEA ? 1 : 0;
      he[i] = water[i] ? -0.1 : b === B.HILLS ? 0.5 : b === B.MOUNTAIN || b === B.TUNDRA ? 0.8 : 0.2;
      hp[i] = water[i] ? 0 : he[i];
      hm[i] = b === B.MARSH ? 0.8 : b === B.HEATH ? 0.25 : b === B.PINE ? 0.75 : 0.5; // pine: wet enough for its type (world/terrain)
      if (!water[i]) [soil[i], veg[i]] = T.layersOf(b, b === B.HILLS);
      hrnd[i] = rand();
      if (b === B.FOREST || b === B.PINE) trees[i] = treesMax[i] = b === B.PINE ? 80 : 60;
      if (b === B.MEADOW) stones[i] = opt.stones ?? 0;
      landDist[i] = water[i] ? 1 : 0;
      const dirs = row & 1 ? DIR_ODD : DIR_EVEN;
      for (let d = 0; d < 6; d++) {
        const c2 = col + dirs[d][0],
          r2 = row + dirs[d][1];
        nb[i * 6 + d] = c2 >= 0 && c2 < COLS && r2 >= 0 && r2 < ROWS ? r2 * COLS + c2 : -1;
      }
    }
  // the climate's normal per tile (world/climate): one climate over the whole tiny world, the middle world's at sea level, inland, so a
  // test's households burn and plan alike wherever their hearths stand
  const temps = () => {
      const { mean, amp } = VB['world/climate'].curve(59);
      const G = VB['world/climate'].growDegrees(mean - amp, mean + amp);
      return {
        tJan: new Float32Array(N).fill(mean - amp),
        tJul: new Float32Array(N).fill(mean + amp),
        gdd: new Float32Array(N).fill(G),
      };
    },
    land = N - water.reduce((s, x) => s + x, 0),
    CN = CW * CH;
  return {
    seed: opt.seed ?? 1,
    name: 'Tiny',
    R,
    COLS,
    ROWS,
    RR: 7,
    W,
    H,
    HW,
    AP,
    N,
    STEP,
    CW,
    CH,
    KS: W / 3264,
    elev: new Float32Array(CN),
    macro: VB['world/grid'].keepTint(new Float32Array(CN).fill(0.5), CW, CH),
    hx,
    hy,
    he,
    hp,
    hm,
    biome,
    soil,
    veg,
    water,
    ocean,
    hrnd,
    nb,
    landDist,
    region: new Int32Array(N),
    regions: [{ cq: 0, cr: 0, tiles: N, land, label: 1 }],
    ang: new Float32Array(2 * N),
    trees,
    treesMax,
    stones,
    river: new Uint16Array(N),
    riverTo: new Int32Array(N).fill(-1),
    crossing: new Uint8Array(N),
    rivers: [],
    ...temps(), // w.tJan, w.tJul
    ...VB['gen/water'].lay({ N, nb, he, hm, water, ocean, biome, soil }), // w.fresh and w.waterDepth, as the generator lays them (VB-1581)
  };
}
// The tile index at column col, row row.
const tileAt = (w, col, row) => row * w.COLS + col;

// A state on world w with villages at given tiles: [{at: [col, row], farms, sizes: [household sizes]}] (or {house: [col, row], sizes:
// [size]}: a lone farm whose house stands on that tile), built as the populous scenario builds
// its villages (houses along a street through the green, or close round it, each farm's fields one block beyond the yards), with its
// households, culture and owners.
// opt.seed (default 1); opt.customs: practice to set in every village, e.g. {dispute: 'kin'}; opt.herds: the populous herds and meadows;
// opt.gates: false opens every house on every side (a test of something else than the gate, VB-1951);
// opt.hearths: true keeps the rule that a new hearth needs wood for it (WOOD.hearths, sim/territory hearthWhy), which a tiny world's few
// trees would refuse; off by default, for the process (a test of the rule turns it on);
// opt.outland: true (default) the villages hold their outland, 'claimed' they have only claimed it, false neither. Nothing is advanced: st.t is the start of year 1.
function tinyState(w, villages, opt = {}) {
  const { settlementGenerator } = VB['sim/layout'],
    { populousHouseholds, drawSize } = VB['sim/people'];
  const { nameKit } = VB['sim/records'],
    { makeState } = VB['sim/scenarios'],
    { initCulture } = VB['sim/society'];
  // the land is laid by a stream of its own (VB-1951), so that the people drawn after it do not move when the layout's rules change
  const S = VB['sim/rng'].fromState(((opt.seed ?? 1) * 2654435761) ^ 0x7177),
    rand = VB['sim/rng'].drawer(S),
    sizes = [];
  const gen = settlementGenerator(
    w,
    VB['sim/rng'].drawer(VB['sim/rng'].fromState(((opt.seed ?? 1) * 2246822519) ^ 0x1a7d)),
  );
  for (const v of villages) {
    if (v.house) {
      // a lone farm whose house stands on this very tile, placed by hand (sim/byhand farmAt), its fields as the generator's
      const f = VB['sim/byhand'].farmAt(w, gen, Array.isArray(v.house) ? tileAt(w, v.house[0], v.house[1]) : v.house);
      if (!f) throw new Error(`tinyState: no farm can stand at ${v.house}`);
      sizes[f.id] = v.sizes ? v.sizes[0] : drawSize(rand);
      continue;
    }
    const c = Array.isArray(v.at) ? tileAt(w, v.at[0], v.at[1]) : v.at;
    const made = gen.addVillage(c, v.farms);
    made.farmsteads.forEach((fid, k) => {
      sizes[fid] = v.sizes ? v.sizes[k] : drawSize(rand);
    });
  }
  const { used, farmsteads, villages: vs } = gen.finish();
  VB['sim/rules'].WOOD.hearths = !!opt.hearths;
  if (opt.gates === false) w.gate.fill(-1); // opt.gates false: every house open on every side, as before gates (VB-1951)
  const R = { rand, pawns: [], unions: [], ...nameKit(rand) };
  // opt.people(R, farmsteads, kit): the households made by hand (a test's families across farms), else Populous families of the sizes
  const households = opt.people
    ? opt.people(R, farmsteads, VB['sim/records'])
    : populousHouseholds(R, farmsteads, sizes);
  const st = makeState(w, S, R, households, farmsteads, vs, used, 'populous', VB['sim/scenarios'].SPRING); // a spring start, as before VB-2120
  initCulture(st, null);
  VB['sim/heirs'].countDemand(st);
  if (opt.customs) for (const s of st.cenv.settlements) setPractice(st, s.id, opt.customs);
  if (opt.herds) {
    VB['sim/herds'].populousHerds(st);
    VB['sim/meadows'].placeMeadows(st);
  }
  if (opt.outland !== false) VB['sim/territory'].seedOutland(st, opt.outland !== 'claimed'); // as the populous scenario; 'claimed': as the founders
  VB['sim/scenarios'].startStreams(st, opt.seed ?? 1);
  if (!opt.winter) openGround(st);
  return opt.still ? still(st) : st; // opt.still: a still world (below)
}
// Open ground (VB-808): every tile of the climate in its summer state and no date due before the autumn's reckoning (its winter run to
// its last day, when the water is open everywhere), for a test of a
// local mechanism whose hours were set on summer ground (a run starts on spring day 1, under the last of the winter's snow and ice). The
// winter's ground is tests/winter.js's; tinyState opens it unless given {winter: true}.
function openGround(st) {
  if (!st.climate) return st;
  st.climate.day = VB['sim/rules'].YEAR_DAYS - 1; // a test's write
  if (st.w.ground) VB['sim/climate'].layGround(st);
  return st;
}
// Sets village vid's practice of the given customs: {key: option key}.
function setPractice(st, vid, customs) {
  const C = VB.culture,
    Customs = VB['sim/customs'],
    s = st.cenv.settlements[vid];
  for (const [key, opt] of Object.entries(customs)) {
    const k = Customs.IDX[key],
      o = Customs.optIndex(key, opt);
    if (k === undefined || o < 0) throw new Error(`setPractice: no custom ${key}: ${opt}`);
    s.practice[k] = o;
  }
}
// A pawn's foresight as head (sim/traits' skill: the mean of wits and husbandry) set to `skill` (VB-351): 0.55 an ordinary head, 0.3 a poor
// one, 0.8 a good one (sim/rotations' SOWING).
function setForesight(st, id, skill) {
  const N = VB['sim/rules'].TRAITS.names,
    t = st.pawns[id].traits;
  t[N.indexOf('wits')] = t[N.indexOf('husbandry')] = skill;
}
// Ordinary weather (sim/weather, VB-354), for a test built on the calendar as it was before the seasons were drawn: this year and the last
// at the normal, all four seasons of this year set now (none is drawn later in it), the thaw on spring's first day and the frost on
// autumn's last. A later year is drawn as any.
function ordinaryWeather(st) {
  for (const y of st.weather)
    Object.assign(y, { seasons: [0, 1, 2, 3].map(() => [0, 0]), thaw: 0, frost: VB['sim/rules'].SEASON_DAYS - 1 });
}
// Each village with no alderman given one: the holder of its first farm with a household (sim/membership setAlderman). A village acts
// through its alderman (VB-2130): its meeting's choices are his acts.
// A pawn's stake of n, set by a test: lying at its home (VB-1696: pawn.stakeAt sums to pawn.stake).
function giveStake(st, p, n) {
  p.stake = n;
  p.stakeAt = n > 0 ? { [st.households[p.household].farmstead]: n } : {};
}
function aldermen(st) {
  const M = globalThis.VB['sim/membership'];
  for (const v of st.villages) {
    if (v.alderman !== undefined && v.alderman !== null) continue;
    const f = v.farmsteads
      .map((id) => st.farmsteads[id])
      .find((x) => x.household !== null && st.households[x.household].holder !== null);
    if (f) M.setAlderman(st, v, st.households[f.household].holder, f.id);
  }
  return st;
}
// Household hid's head leans to more fields (its bias, VB-485), as far as a head leans (Traits.HEAD.bias). A constructed
// state for the tests that follow a field project from the first review (the player's tiny village, its first farm): since a field
// yields twice the grain for twice the work (Kim, 8 Dec) its head no longer wants a fourth field of its own accord.
function wantsField(st, hid = 0) {
  st.plans.households.get(hid).head.bias.fields = 1 + VB['sim/traits'].HEAD.bias;
  return st;
}
// A still world (Kim, 10 Dec 2026): every living pawn's own behaviour off (the verb `auto`, sim/controller), so nobody takes up
// work of its own accord and a household's plan gains no task of its head's. A test of one mechanism then moves only when that
// mechanism does: what the pawns do is what the test tells them (doWork below, Sim.plan, a queued command), not what a household
// happens to find most pressing this year. Pawns still drink, sleep and eat. A pawn born or arriving later has its own behaviour on.
// Made still at its making (tinyState's opt.still) a state has no plans yet; a state made still after it has run keeps the tasks its
// heads had taken up (a head that plans by hand keeps what its rules proposed: sim/controller's verb auto).
// Use it for a test of one mechanism; a test of what a head chooses of its own accord keeps a living world.
function still(st) {
  const { issue } = VB['sim/commands'];
  for (const p of st.pawns)
    if (p && !p.dead) {
      const ok = issue(st, { actor: p.id, verb: 'auto', target: null, args: { on: false }, source: 'debug' });
      if (ok !== true) throw new Error(`still: pawn ${p.id}: ${ok}`);
    }
  return st;
}
// Pawn id takes up the open work of `kind` (a job kind, or a RegExp on it) as a player would: the first such opportunity it is offered
// (Sim.opportunities), issued as its own command. Returns the job's key; throws, with what it was offered, when there is none.
// opt.within: game hours to wait for it, an hour at a time (work begun at night is given out at the morning's review); default 0.
function doWork(st, id, kind, opt = {}) {
  const is = (k) => (kind instanceof RegExp ? kind.test(k) : k === kind);
  let offered, o;
  for (let h = 0; ; h++) {
    offered = VB.sim.opportunities(st, id).filter((x) => x.verb === 'work');
    o = offered.find((x) => !x.why && is(x.kind));
    if (o || h >= (opt.within || 0)) break;
    VB.sim.advance(st, 1);
  }
  if (!o)
    throw new Error(
      `doWork: pawn ${id} is offered no ${kind}: ${offered.map((x) => `${x.kind}${x.why ? ` (${x.why})` : ''}`).join(', ') || 'no work'}`,
    );
  const ok = VB['sim/commands'].issue(st, {
    actor: id,
    verb: 'work',
    target: o.target,
    args: o.args,
    source: 'player',
  });
  if (ok !== true) throw new Error(`doWork: pawn ${id}, ${o.target}: ${ok}`);
  return o.target;
}
module.exports = {
  still,
  doWork,
  wantsField,
  aldermen,
  giveStake,
  tinyWorld,
  tinyState,
  tileAt,
  setPractice,
  setForesight,
  ordinaryWeather,
  openGround,
  CHARS,
};
