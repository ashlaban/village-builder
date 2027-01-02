// @suite fast
// VB-1583: a site's water is weighed by the site search and carried by the sites a leader chooses among. On drawn maps (tests/lib/tiny.js):
// the leader's estimate (sim/water siteWater) is the least a house would lack, in hours a year, of the walk to fresh water, the well of the
// village the site would join and a well of its own at the middle of its band, spread over WELL.payYears; a candidate's score loses
// SETTLE.perWater for each, so of two sites alike but for their water the nearer ranks first; and no site is refused: where there is no
// source and no well, one is still offered. VB-1596: a plot's site in a village (sim/expansion findSite) is weighed alike, its water
// reckoned with the village's well.
const VB = require('../src/load.js'),
  Settle = VB['sim/settle'],
  Water = VB['sim/water'];
const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const { FRESH, WELL, NO_WELL, bandHours, bandMid } = VB['world/water'];
const { SETTLE } = VB['sim/rules'];
const { RIVER } = VB['sim/crops'];
const { WATER, siteLack, siteWater } = Water;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('SITEWATER FAIL:', m);
  }
};
const near = (x, y, e = 0.01) => Math.abs(x - y) <= e;
// a wide meadow between two woods, a village in its middle: land alike all along it
const COLS = 72,
  ROWS = 24,
  rows = Array.from({ length: ROWS }, (_, r) => (r < 4 || r >= ROWS - 4 ? 'F' : '.').repeat(COLS));
const brook = (w, i) => {
  w.river[i] = 1;
  w.fresh[i] = FRESH.BROOK;
};
// the land's water laid by hand: the depth of every tile's water, and the walk to fresh water searched again from the natural sources
// (as it is laid before the starting wells: wells are not in it)
const lay = (w, depth) => {
  const wells = [];
  for (let i = 0; i < w.N; i++) if (w.fresh[i] === FRESH.WELL) wells.push(i);
  for (const i of wells) w.fresh[i] = FRESH.NONE;
  w.waterDepth.fill(depth);
  delete w.freshWalk;
  Water.layWalk(w);
  for (const i of wells) w.fresh[i] = FRESH.WELL;
};
const world = (seed = 7) => {
  const w = tinyWorld(rows),
    st = tinyState(w, [{ at: [36, 12], farms: 2, sizes: [3, 3] }], { seed, gates: false });
  return { w, st, v: st.villages[0], at: (c, r) => tileAt(w, c, r) };
};
const cands = (st, v) => Settle.candidates(st, v, Settle.landInUse(st), Settle.reachOf(st, v));

// ---- 1. the leader's estimate ----
{
  const { w, st, v, at } = world();
  brook(w, at(60, 12));
  lay(w, NO_WELL);
  const by = siteWater(st, at(59, 12), null);
  check(
    by.by === 'source' &&
      by.source.name === 'a brook' &&
      near(by.source.walk, 0.125) &&
      near(by.good, 0.875) &&
      near(by.lack, WATER.worth * 0.125, 0.1) &&
      by.well === null,
    `beside a brook: the brook, a step off, nearly as good as at the door, no well (${JSON.stringify(by)})`,
  );
  const off = siteWater(st, at(53, 12), null);
  check(
    off.by === 'source' && near(off.source.walk, 0.875) && near(off.good, 0.125),
    `7 steps of meadow off: worth little (${JSON.stringify(off)})`,
  );
  check(near(siteLack(w, at(53, 12)), off.lack, 1e-6), 'the search weighs the same as the estimate shows');
  // a neighbour's well dug beside the way to the brook is not named for it
  w.fresh[at(54, 12)] = FRESH.WELL;
  const past = siteWater(st, at(53, 12), null).source;
  check(past.name === 'a brook' && past.walk === off.source.walk, `the brook, past a well (${JSON.stringify(past)})`);
  w.fresh[at(54, 12)] = FRESH.NONE;
  // a well of its own, where the ground has one: the digging at the band's middle over WELL.payYears
  w.waterDepth[at(53, 12)] = 3;
  const own = siteWater(st, at(53, 12), null),
    dig = bandMid(0) / WELL.payYears;
  check(
    own.by === 'well' &&
      near(own.lack, dig, 1e-9) &&
      own.good === 1 &&
      own.well.band === 'shallow' &&
      own.well.range.join() === bandHours(0).join(),
    `shallow ground far from the brook: a well of its own, ${dig.toFixed(1)} hours a year, its band and range (${JSON.stringify(own)})`,
  );
  check(
    near(bandMid(0), 26) && near(bandMid(1), 44) && near(bandMid(2), 76),
    "the bands' middles: 26, 44 and 76 hours",
  );
  check(siteWater(st, at(59, 12), null).by === 'source', 'beside the brook the brook is the less, well or no well');
  // the village a site would join: its well on the green, by the walk as it is now
  check(v.well && w.fresh[v.center] === FRESH.WELL, 'the village starts with its well');
  const t = at(41, 12),
    joined = siteWater(st, t);
  check(
    joined.by === 'village' &&
      joined.village.name === v.name &&
      near(joined.good, Water.near(joined.village.walk), 1e-9) &&
      joined.village.walk <= 1,
    `a site ${SETTLE.centreApart - 1} steps or fewer from a green with a well: the village's well (${JSON.stringify(joined)})`,
  );
  check(siteWater(st, at(53, 12)).village === null, 'a site far from every green joins none');
  const none = siteWater(st, at(10, 12), null);
  w.freshWalk[at(10, 12)] = Infinity;
  const dry = siteWater(st, at(10, 12), null);
  check(none.by === 'source' && none.good === 0, 'a long walk is a source still, worth nothing');
  check(
    dry.by === 'none' && dry.source === null && dry.well === null && near(dry.lack, WATER.worth, 1e-9),
    `no source and no well: none, all of it lacked (${JSON.stringify(dry)})`,
  );
}
// ---- 2. of two sites alike but for their water, the search ranks the nearer first ----
{
  const keep = RIVER.site.slice(),
    perWater = SETTLE.perWater;
  RIVER.site.fill(0); // the brook as water only: not the score a river's nearness adds to a site (sim/layout siteScore)
  const { w, st, v, at } = world();
  brook(w, at(62, 12));
  lay(w, NO_WELL);
  SETTLE.perWater = 0;
  const plain = new Map(cands(st, v).map(([t, , s]) => [t, s]));
  SETTLE.perWater = perWater;
  const weighed = cands(st, v),
    rank = new Map(weighed.map(([t], k) => [t, k]));
  check(weighed.length > 20, `the meadow has candidates (${weighed.length})`);
  check(
    weighed.every(([t, , s]) => near(plain.get(t) - s, SETTLE.perWater * siteLack(w, t), 1e-9)),
    `every candidate loses SETTLE.perWater (${SETTLE.perWater}) for each hour a year it lacks, and none is dropped (${plain.size}, ${weighed.length})`,
  );
  // pairs alike in land and nearness (their scores without the water within 0.05) whose water differs by 10 hours a year or more
  let pairs = 0,
    wrong = 0;
  const list = [...plain].sort((a, b) => a[1] - b[1]);
  for (let k = 1; k < list.length; k++) {
    const [a, sa] = list[k - 1],
      [b, sb] = list[k];
    if (sb - sa > 0.05 || Math.abs(siteLack(w, a) - siteLack(w, b)) < 10) continue;
    pairs++;
    const nearer = siteLack(w, a) < siteLack(w, b) ? a : b,
      further = nearer === a ? b : a;
    if (rank.get(nearer) > rank.get(further)) wrong++;
  }
  check(
    pairs > 0 && wrong === 0,
    `of two sites alike but for their water the nearer ranks first (${pairs} pairs, ${wrong} the other way)`,
  );
  // the sites a leader chooses among: at most SETTLE.shown, best first, the first the one a leader not played takes, each with its water
  const use = Settle.landInUse(st),
    shown = Settle.sites(st, v, use, weighed),
    first = Settle.newSite(st, v, use, weighed);
  check(
    shown.length > 1 && shown.length <= SETTLE.shown,
    `the leader is shown the best sites, at most ${SETTLE.shown} (${shown.length})`,
  );
  check(
    first && shown[0].house === first.house && shown[0].field === first.field,
    'the first shown is the one a leader not played takes',
  );
  check(
    shown.every((s, k) => !k || shown[k - 1].score >= s.score),
    `best first (${shown.map((s) => s.score.toFixed(2))})`,
  );
  check(
    shown.every(
      (s) =>
        s.water &&
        s.water.by === 'source' &&
        s.water.source.name === 'a brook' &&
        near(s.water.lack, siteLack(w, s.house), 1e-6),
    ),
    `each carries its water as the leader's estimate (${JSON.stringify(shown[0].water)})`,
  );
  RIVER.site.splice(0, keep.length, ...keep);
}
// ---- 3. no site is refused for its water: with no source and no well anywhere, one is still offered ----
{
  const { w, st, v } = world();
  lay(w, NO_WELL);
  check(
    w.freshWalk.every((x) => x === Infinity),
    'the drawn land has no fresh water',
  );
  const use = Settle.landInUse(st),
    list = cands(st, v),
    site = Settle.newSite(st, v, use, list),
    shown = Settle.sites(st, v, use, list);
  check(list.length > 0 && list.every(([, , s]) => Number.isFinite(s)), 'every candidate keeps a score');
  check(!!site, 'a site with no source and no well is still offered');
  check(
    shown.length > 0 && shown[0].water.by === 'none' && shown[0].house === site.house,
    `and shown as it is (${JSON.stringify(shown[0] && shown[0].water)})`,
  );
}
// ---- 4. a plot's site in a village (sim/expansion findSite, VB-1596): of two sites alike but for the walk to the village's well, the nearer ----
{
  const X = VB['sim/expansion'],
    { hexSteps } = VB['sim/hex'];
  const { w, st, v } = world(5); // at seeds 1-8 but 7 a worn way leads to such a site
  lay(w, NO_WELL); // no fresh water and no well of a site's own: the village's well is all the water there is
  w.worn.fill(0);
  const unweighed = () => X.findSite(st, v, false), // the walk to the green stands in for the water (sim/carry)
    walk = (t) => siteWater(st, t, v).village.walk;
  let plain = unweighed();
  const even = X.findSite(st, v);
  check(
    plain && even && even.house === plain.house,
    'on even ground the water moves no plot: every site as near the green walks as far',
  );
  // VB-1951: a plot places no field and stands by the green, whose rim leaves no second site as near: that site is taken (a test's
  // write), and the next, a step further out, is the first of the two
  if (hexSteps(w, v.center, plain.house) === 1) {
    st.used.add(plain.house);
    plain = unweighed();
  }
  // a worn way from the green to another site as far from it, which the plot's own score does not read
  const d = hexSteps(w, v.center, plain.house);
  let other = -1,
    by = -1;
  for (let k = 0; d > 1 && k < 6 && other < 0; k++) {
    const a = w.nb[v.center * 6 + k];
    if (a < 0 || st.used.has(a) || hexSteps(w, a, plain.house) < 2) continue;
    for (let m = 0; m < 6; m++) {
      const b = w.nb[a * 6 + m];
      if (
        b < 0 ||
        st.used.has(b) ||
        b === plain.house ||
        hexSteps(w, v.center, b) !== d ||
        hexSteps(w, b, plain.house) < 2
      )
        continue;
      w.worn[a] = w.worn[b] = 3;
      const s = unweighed(),
        t = X.findSite(st, v);
      // the walk out to the fields counts too, out of the gate over the ways (sim/carry): the unweighed search may move
      // with the way as well; the site chosen is the worn way's, near it if not on it, and never a longer walk to the well than its
      if (s && t && t.house !== plain.house && walk(t.house) < walk(plain.house) && walk(t.house) <= walk(s.house)) {
        other = t.house;
        by = a;
        break;
      }
      w.worn[a] = w.worn[b] = 0;
    }
  }
  check(d >= 1 && other >= 0, `a site as far from the green as the first (${d} steps), a worn way to it`);
  if (other >= 0) {
    check(
      walk(other) < walk(plain.house) && X.findSite(st, v).house === other,
      `of two plot sites alike but for the walk to the village's well the nearer is chosen (${walk(other)} against ${walk(plain.house)} hours, by ${by})`,
    );
  }
  // no site is refused for its water: with no well on the green either, the plot is the one the land alone gives
  w.worn.fill(0);
  v.well = false;
  w.fresh[v.center] = FRESH.NONE;
  const dry = X.findSite(st, v);
  check(siteWater(st, plain.house, v).by === 'none', 'a village with no water at all');
  check(
    dry && dry.house === plain.house && dry.land === plain.land,
    'a plot is still found where no site has water, the same as unweighed',
  );
}
if (failed) process.exit(1);
console.log(
  "sitewater ok: the leader's estimate (source, village well, own well), the search weighs it, no site refused for its water; a plot's site by the walk to the village's well",
);
