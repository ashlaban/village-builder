// @suite integration
// Herding and grazing pressure (VB-136, sim/grazing; Kim, 30 Dec 2026: the herds stay out, tended once a game week): a household whose herds are
// due their tending posts `herd` from 5:00, an ordinary task
// (Kim, 18 Dec 2026: no minded charges) a herder of 7 or more takes; it takes the herds to a pasture within 8 steps (open land or wood,
// not a field or another household's), watches them HERD.herding.hours by the clock there, adding pressure, then brings them home. The pressure halves each year in closed form. A herd left by
// the farm gives half its milk (tests/milk.js) and may get into a crop through a broken fence: the crop loses 10%, the holder remembers it.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { scenario } = require('./lib/probe.js'),
  Z = VB['sim/grazing'],
  Y = VB['sim/byre'],
  Fd = VB['sim/fields'];
const { keepFence } = VB['sim/belongings'];
const { KINDS } = VB['sim/kinds'],
  { hexSteps } = VB['sim/hex'],
  { tread } = VB['sim/paths'];
const HD = Sim.HERD,
  H = HD.herding;
let failed = 0,
  remembered = 'no memory to check';
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('HERDING FAIL:', m);
  }
};

// --- the kind and who herds (Kim, 31 Oct)
const K = KINDS.herd,
  prio = (role) => Sim.ROLES[role].prio.herd;
check(
  K.rate === 1 && K.minAge === VB['sim/ages'].AGES.child && K.hours === H.hours && K.window.from === H.from,
  "herd is not a kind watched by the clock for HERD.herding.hours from a child's age (sim/ages)",
);
check(
  prio('child') === 8 &&
    prio('daughter') === 6 &&
    prio('son') === 5 &&
    prio('retired') === 4 &&
    prio('farmhand') === 3 &&
    prio('farmer') === 2 &&
    prio('wife') === 5 &&
    prio('maid') === 6,
  'herding priorities are not child 8, daughter 6, son 5, retired 4, farmhand 3, farmer 2, wife 5, maid 6',
);

// --- populous, seed 7, on the small island of tests/lib/probe.js (VB-855): a summer morning
const st = scenario('populous', 7);
Sim.advance(st, 15 * Sim.DAY + 10 - st.t); // summer day 3, 10:00
// the herds are out by now (turned out in the spring), and stay out day and night (Kim, 30 Dec 2026): the first morning from here on which some
// are due their weekly tending
const herding = () => [...st.jobs.values()].filter((j) => j.kind === 'herd' && j.claims.length).length;
for (let d = 0; d < 8 && herding() < 2; d++) Sim.advance(st, 24);
const day = Sim.cal(st.t).day,
  herdJobs = [...st.jobs.values()].filter((j) => j.kind === 'herd');
const withAnimals = st.liveHouseholds.map((id) => st.households[id]).filter((hh) => Z.herdLoad(st, hh) > 0);
check(
  herdJobs.length > 0 && herdJobs.length <= withAnimals.length,
  `${herdJobs.length} herd jobs for ${withAnimals.length} households with animals`,
);
const held = herdJobs.filter((j) => j.claims.length);
check(held.length >= 2, `only ${held.length} of ${herdJobs.length} herd jobs held at 10:00`);
for (const j of herdJobs) {
  const hh = st.households[j.owner.id],
    f = st.farmsteads[hh.farmstead];
  check(j.key === `herd:h${hh.id}:${day}`, `herd job ${j.key} not of today`);
  // on the household's own pastures, or its mown meadow
  const own = hh.grazing.tiles.includes(j.site) || f.meadows.some((m) => m.tile === j.site);
  check(
    own && hexSteps(st.w, f.house, j.site) <= H.lay.reach && j.site !== f.house,
    `${j.key}: pasture ${hexSteps(st.w, f.house, j.site)} steps from the house`,
  );
  const aftermath = f.meadows.some((m) => m.tile === j.site && m.stage === 'aftermath'); // the farm's own meadow, mown and carried
  // a field broken on the pasture this morning, after the herds went out (since VB-2128 shifted the work, seed 7 has one at 9:00): the
  // herds keep to it for the day, and the next day's pasture is chosen afresh (todaysPasture)
  const brokenToday = st.farmsteads.some((g) => g.fields.some((fd) => fd.tile === j.site && fd.used === day));
  check(
    brokenToday || ((!st.used.has(j.site) || aftermath) && !(st.owner[j.site] > 0 && st.owner[j.site] !== hh.id + 1)),
    `${j.key}: pasture on a field, a house or another's land`,
  );
  for (const id of j.claims) {
    const p = st.pawns[id],
      a = st.agents[id];
    check(
      p.household === hh.id && Sim.age(st, p) >= VB['sim/ages'].AGES.child,
      `${j.key}: herder ${id} of household ${p.household}, aged ${Sim.age(st, p)}`,
    );
    check(a.job === j, `${j.key}: herder ${id} does not have it in hand`);
    // a herd of the household is on the pasture, or on its way there with the herder
    check(
      hh.herds.some((hid) => st.herds[hid].afield || st.herds[hid].herder === id),
      `${j.key}: no herd out with ${id}`,
    );
    for (const hid of hh.herds)
      check(st.herds[hid].herder === id || st.herds[hid].herder === null, `${j.key}: herd ${hid} out with another`);
  }
}
// nobody under 8 herds
check(
  !held.some((j) => j.claims.some((id) => Sim.age(st, st.pawns[id]) < VB['sim/ages'].AGES.child)),
  'a small child herds',
);
// the evening: the herding done, the herds home, the pressure on the pastures
Sim.advance(st, 9);
const done = held.filter((j) => !st.jobs.has(j.key));
// the herds were out most of the day: some herding finished, or every held day at least three quarters herded (when the herders went
// out later in the morning, a day may end just short of its hours)
check(
  done.length > 0 || held.every((j) => !st.jobs.has(j.key) || st.jobs.get(j.key).done >= 0.75 * K.hours),
  'no herding finished by 20:00, nor most of the day herded',
);
// tended today, and out on the pasture for the night, or led home: to be shorn, or to go to another pasture; the milk of the week is in the house
for (const j of done) {
  const hh = st.households[j.owner.id];
  for (const hid of hh.herds) {
    const hd = st.herds[hid];
    if (hd.at !== undefined || Z.unshorn(hd, Sim.cal(st.t)) > 0) continue;
    check(hd.herder === null && hd.herded === day, `${j.key}: herd ${hid} with ${hd.herder}, not tended today`);
  }
  check(!hh.grazing.milk, `${j.key}: ${hh.grazing.milk} milk left on the pasture`);
}
// the midnight after, each herd out has grazed: its pressure and its grass on a tile of its household's pastures
Sim.advance(st, 5);
{
  const grazed = st.liveHouseholds
    .map((id) => st.households[id])
    .filter((hh) => hh.herds.some((hid) => st.herds[hid].afield));
  check(grazed.length > 0, 'no herd out for the night');
  for (const hh of grazed)
    check(
      (hh.grazing.drawn ?? hh.grazing.tiles).includes(hh.pasture.tile) ||
        st.farmsteads[hh.farmstead].meadows.some((m) => m.tile === hh.pasture.tile),
      `household ${hh.id}: its herds at night on ${hh.pasture.tile}, not its own`,
    );
  for (const hh of grazed) {
    // a farm with a hex or two of pasture may have it eaten bare before its herds are next tended
    check(
      hh.pasture.fed && hh.pasture.fed.day === day && (hh.pasture.fed.n > 0 || Z.grassOf(st, hh.pasture.tile) < 0.1),
      `household ${hh.id}: its herds ate nothing today, with grass where they stand`,
    );
    check(Z.grazeOf(st, hh.pasture.tile) > 0, `household ${hh.id}: no pressure on its pasture`);
  }
  // no tile lies in two farms' pastures but one the one claims of the other (sim/grassclaims), and each farm's feed its herds where there was land
  const seen = new Set(),
    claimed = new Set(VB['sim/grassclaims'].claimsNow(st).flatMap((c) => c.claim.tiles));
  for (const id of st.liveHouseholds) {
    const hh = st.households[id];
    if (!hh.grazing || !hh.herds.length) continue;
    for (const t of hh.grazing.tiles) {
      check(!seen.has(t) || claimed.has(t), `tile ${t} in two farms' pastures`);
      seen.add(t);
    }
  }
}
// after the working day nobody herds: each herder is home or on its way (the herds by it)
check(
  st.living.every(
    (id) => !st.agents[id].job || st.agents[id].job.kind !== 'herd' || !VB['sim/pose'].atWork(st.agents[id]),
  ),
  'a herder at its herds at night',
);
// no herding in the byre season
Sim.advance(st, (Sim.HERD.stall[0] + 1) * Sim.DAY + 8 - st.t);
check(
  [...st.jobs.values()].every(
    (j) => j.kind !== 'herd' || st.households[j.owner.id].herds.some((id) => st.herds[id].afield),
  ),
  'a herd job in the byre season, and no herd out',
);
Sim.advance(st, 3 * Sim.DAY);
check(!st.herds.some((hd) => hd.afield), `herds still out: ${st.herds.filter((hd) => hd.afield).map((hd) => hd.id)}`);

// --- a herd keeps its pasture: the same tile the next day, while its grass feeds the herds a day (Kim, 2 Dec), and while it may be grazed
{
  const s = scenario('populous', 7);
  Sim.advance(s, 15 * Sim.DAY + 7 - s.t);
  const hh = s.liveHouseholds
      .map((id) => s.households[id])
      .find((h) => h.pasture && Z.grassOf(s, h.pasture.tile) >= Z.herdLoad(s, h)), // one whose pasture has a day's grass
    c = Sim.cal(s.t),
    p = hh.pasture.tile;
  const next = (d) => ({ ...c, day: c.day + d });
  check(Z.todaysPasture(s, hh, next(1)) === p, 'the pasture not kept the next day');
  const g0 = [s.w.grass[p], s.w.grassAt[p]],
    need = Z.herdLoad(s, hh);
  Z.setGrass(s, p, need); // a day's grass left: kept
  check(Z.todaysPasture(s, hh, next(1)) === p, "a pasture with a day's grass left not kept");
  Z.setGrass(s, p, need * 0.5); // half a day's: moved on
  const moved = Z.todaysPasture(s, hh, next(1));
  check(moved !== p && moved >= 0 && hh.pasture.tile === moved, 'a pasture eaten down kept');
  check(Z.grassOf(s, moved) >= need, `the new pasture feeds them a day: ${Z.grassOf(s, moved)} against ${need}`);
  [s.w.grass[p], s.w.grassAt[p]] = g0;
  const q = hh.pasture.tile,
    was = s.owner[q];
  s.owner[q] = hh.id + 2; // another household's now
  check(Z.todaysPasture(s, hh, next(1)) !== q, "a pasture kept on another's land");
  s.owner[q] = was;
  check(
    s.liveHouseholds.every(
      (id) => !s.households[id].pasture || Z.grazable(s, s.households[id], s.households[id].pasture.tile),
    ),
    'a kept pasture not grazable',
  );
}

// --- the pressure halves each game year in closed form, put on the new year's scale at its first step
{
  const w = { N: 7, nb: new Int32Array(42).fill(-1), graze: new Float32Array(7) };
  w.nb[0] = 1;
  const s = { t: 10, w, liveHouseholds: [] };
  Z.graze(s, 0, 8);
  check(
    Math.abs(Z.grazeOf(s, 0) - 8) < 1e-5 && Math.abs(Z.grazeOf(s, 1) - 8 * H.nb) < 1e-5,
    "the pressure and its neighbour's as added",
  );
  s.t = 10 + Sim.YEAR / 2;
  check(
    Math.abs(Z.grazeOf(s, 0) - 8 / Math.SQRT2) < 1e-4,
    `half a year on: ${Z.grazeOf(s, 0)}, wanted ${8 / Math.SQRT2}`,
  );
  s.t = Sim.YEAR;
  Z.halveGraze(s);
  s.t = Sim.YEAR + 10;
  check(Math.abs(Z.grazeOf(s, 0) - 4) < 1e-4, `a year on, past the new year: ${Z.grazeOf(s, 0)}, wanted 4`);
}

// --- nothing teleports (VB-2455): from the first turning out to the winter, a herd out changes its place within its pasture alone, and comes
// off it with a herder; the milk of a herder who dies is left at the pasture
{
  const s = scenario('populous', 7);
  Sim.advance(s, 6 * Sim.DAY - s.t);
  const joined = (hh, a, b) => {
    const land = new Set(hh.grazing.drawn ?? hh.grazing.tiles),
      got = [a];
    for (const i of got)
      for (let k = 0; k < 6; k++) {
        const j = s.w.nb[i * 6 + k];
        if (land.delete(j)) got.push(j);
      }
    return got.includes(b);
  };
  let spilt = false;
  const wandered = new Set();
  const was = new Map(),
    end = (Sim.HERD.stall[0] + 3) * Sim.DAY;
  while (s.t < end) {
    Sim.advance(s, 1);
    for (const id of s.liveHouseholds) {
      const hh = s.households[id];
      for (const hid of hh.herds) {
        const hd = s.herds[hid],
          a = was.get(hid);
        if (a && a.out && hd.afield && a.tile !== hh.pasture.tile)
          check(
            joined(hh, a.tile, hh.pasture.tile),
            `herd ${hid} from ${a.tile} to ${hh.pasture.tile} by itself, hour ${s.t}`,
          );
        if (a && a.out && hd.afield && a.tile !== hh.pasture.tile) wandered.add(hid);
        if (
          a &&
          a.out &&
          !hd.afield &&
          hd.at === undefined &&
          (hd.head ? hd.head.length : hd.ewes + hd.rams + hd.lambs) > 0
        )
          check(hd.herder !== null || hd.herded >= Math.floor(s.t / 24) - 1, `herd ${hid} home alone, hour ${s.t}`);
        was.set(hid, { out: !!hd.afield, tile: hh.pasture && hh.pasture.tile });
      }
      const g = hh.grazing;
      if (!spilt && g && g.pail && hh.members.length > 3 && hh.holder !== g.pail.by) {
        const n = g.pail.n + (g.milk || 0);
        VB['sim/lifecycle'].killPawn(s, g.pail.by);
        check(!g.pail && Math.abs(g.milk - n) < 1e-9, `the milk of a dead herder: ${JSON.stringify(g)}, ${n}`);
        spilt = true;
      }
    }
  }
  check(spilt, 'no herder carried milk');
  // Kim, 30 Dec 2026: "they should move within the same pasture"
  check(wandered.size > was.size / 2, `${wandered.size} of ${was.size} herds wandered within their pasture`);
}

// --- the milk of the pastures and the land they lie on are watched (tests/lib/invariants.js): a state broken by hand is reported
{
  const { checkState } = require('./lib/invariants.js'),
    s = scenario('populous', 7);
  Sim.advance(s, 8 * Sim.DAY - s.t);
  const [a, b] = s.liveHouseholds
      .map((id) => s.households[id])
      .filter((hh) => hh.herds.length && hh.grazing?.tiles.length),
    reports = (m) => checkState(s).some((x) => x.includes(m));
  check(!reports('milk') && !reports('in the pastures of'), `the state as it is: ${checkState(s)[0]}`);
  const { milk } = a.grazing;
  a.grazing.milk = -3; // lint-allow: owner a test's broken state
  check(reports(`households[${a.id}]: milk -3`), 'milk below nothing on a pasture is not reported');
  a.grazing.milk = milk; // lint-allow: owner a test's broken state
  a.grazing.pail = { by: -1, n: 5 }; // lint-allow: owner a test's broken state
  check(reports(`households[${a.id}]: milk`), 'milk carried by nobody is not reported');
  a.grazing.pail = undefined; // lint-allow: owner a test's broken state
  a.grazing.tiles = [...a.grazing.tiles, b.grazing.tiles[0]]; // lint-allow: owner a test's broken state
  check(reports('in the pastures of'), "a tile laid out in two farms' pastures is not reported");
}

// --- a farm whose herds are gone lets its pasture go: with a herd again, it does not graze what another has laid out since (a night's run of
// 1 Jan 2027: two farms shared pasture, neither claiming it)
{
  const { checkState } = require('./lib/invariants.js'),
    s = scenario('populous', 7);
  Sim.advance(s, 8 * Sim.DAY - s.t);
  const [a, b] = s.liveHouseholds
      .map((id) => s.households[id])
      .filter((hh) => hh.herds.length && hh.grazing?.tiles.length),
    land = a.grazing.tiles;
  VB['sim/droving'].passHerds(s, a, null);
  check(!a.herds.length && !a.grazing.tiles.length, `its land is let go: ${JSON.stringify(a.grazing)}`);
  b.grazing.tiles = land; // lint-allow: owner a test's neighbour, moved onto it
  const H = VB['sim/herds'];
  H.addHead(s, H.makeHerd(s, a, 'cattle'), 'f', s.t - 5 * 48 * Sim.DAY, 'cow');
  const shared = () => checkState(s).filter((x) => x.includes('in the pastures of'));
  check(!shared().length, `shared as the herd comes: ${shared()[0]}`);
  const own = Z.grazingLand(s, a, Sim.cal(s.t));
  check(own.length > 0 && !own.some((t) => land.includes(t)), `laid out anew beside it: ${own} by ${land}`);
}

// --- a hand of another farm brings the herds it tended, and their milk, to the farm they are of before it goes home; one that dies or moves
// with them leaves them (a night's run of 31 Dec 2026: a hired hand kept a neighbour's milk to its death)
{
  const tend = (after) => {
    const s = scenario('populous', 7);
    Sim.advance(s, 15 * Sim.DAY + 10 - s.t);
    const grown = (h) =>
        h.members.find((m) => {
          const a = s.agents[m];
          return s.pawns[m].age >= 18 && !a.job && !a.path && a.away === undefined && !a.journey;
        }),
      hh = s.liveHouseholds
        .map((h) => s.households[h])
        .find((h) => h.pasture && h.herds.some((k) => s.herds[k].afield) && !h.grazing.pail),
      near = (h) => hexSteps(s.w, s.farmsteads[h.farmstead].house, s.farmsteads[hh.farmstead].house),
      [other] = s.liveHouseholds
        .map((h) => s.households[h])
        .filter((h) => h !== hh && grown(h) !== undefined)
        .sort((x, y) => near(x) - near(y)),
      id = grown(other),
      a = s.agents[id];
    a.inside = false;
    a.x = s.w.hx[hh.pasture.tile];
    a.y = s.w.hy[hh.pasture.tile];
    hh.grazing.milk = 5; // lint-allow: owner a test's milk of a week
    KINDS.herd.done(s, { site: hh.pasture.tile }, hh, Sim.cal(s.t), id);
    check(
      hh.grazing.pail?.by === id && Z.homeBound(s, id),
      `the hand has the milk: ${JSON.stringify(hh.grazing.pail)}`,
    );
    return after(s, hh, id, a);
  };
  tend((s, hh, id, a) => {
    check(Sim.command(s, { actor: id, verb: 'goHome', source: 'player' }) === true, 'sent home');
    const house = s.farmsteads[hh.farmstead].house,
      end = a.path && a.path[a.path.length - 1];
    check(end && Math.hypot(end[0] - s.w.hx[house], end[1] - s.w.hy[house]) < s.w.HW, 'by the farm it tended for');
    for (let i = 0; i < 40 && hh.grazing.pail; i++) Sim.advance(s, 0.1);
    check(!hh.grazing.pail && !hh.grazing.milk, `the milk is there: ${JSON.stringify(hh.grazing.pail)}`);
    check(a.herdsFor === undefined && !Z.homeBound(s, id), 'and the hand is free of it');
  });
  tend((s, hh, id, a) => {
    VB['sim/lifecycle'].killPawn(s, id);
    check(
      !hh.grazing.pail && hh.grazing.milk === 5 && a.herdsFor === undefined,
      'a dead hand leaves the milk at the pasture',
    );
  });
}

// --- a herd on the move wears the tiles it crosses, a quarter crossing a head
{
  const s = scenario('populous', 7),
    hh = s.households.find((h) => Z.heads(s, h)[0] > 0),
    id = hh.members[0];
  const n = Z.heads(s, hh)[0] + Z.heads(s, hh)[1];
  check(Z.driven(s, id) === 0, 'a pawn drives herds it has not taken out');
  Z.driveOut(s, hh, id, { ...Sim.cal(s.t), doy: 10 });
  check(Z.driven(s, id) === n, `driving ${Z.driven(s, id)} head, wanted ${n}`);
  const t = s.w.wear.findIndex((x, i) => !s.w.dev[i] && !s.w.water[i]),
    was = s.w.wear[t];
  tread(s.w, t, 1 + H.move * Z.driven(s, id));
  check(Math.abs(s.w.wear[t] - was - (1 + H.move * n)) < 1e-4, "the herds' crossing");
  Z.driveHome(s, hh, id);
  check(Z.driven(s, id) === 0, 'still driving once home');
}

// --- a herd left by the farm gets into a standing crop through a broken stretch of fence
{
  const s = scenario('populous', 7);
  Sim.advance(s, 15 * Sim.DAY + 1 - s.t);
  const c = Sim.cal(s.t),
    v = s.villages.find(
      (x) => x.fence.length && x.farmsteads.filter((f) => s.farmsteads[f].household !== null).length >= 2,
    );
  const farms = v.farmsteads.map((id) => s.farmsteads[id]).filter((f) => f.household !== null);
  const hh = farms
    .map((f) => s.households[f.household])
    .find((h) => h.herds.some((id) => s.herds[id].species === 'cattle' && s.herds[id].head.length));
  const herd = hh.herds.map((id) => s.herds[id]).find((x) => x.species === 'cattle'),
    g = farms.find((f) => f.household !== hh.id) || farms[0];
  const fd = g.fields[0];
  // the one standing crop by the gap: with the fields beside the houses, another field may lie nearer the herd's home
  for (const f of farms) for (const x of f.fields) if (x !== fd) x.stage = 'stubble';
  fd.stage = 'growing';
  fd.sown = c.day - 4;
  delete fd.trampled;
  for (const x of v.fence) keepFence(s, x, 1);
  const sx = v.fence[0];
  keepFence(s, sx, 0.3);
  sx.edges = [{ ...sx.edges[0], tile: fd.tile }];
  herd.herded = -1;
  check(Z.unherded(s, herd, c), 'a herd not taken out yesterday is not unherded');
  const events = s.record.length;
  s.rng.herds.fix = 0.99;
  Y.stray(s, hh, herd);
  check(!fd.trampled && s.record.length === events, 'the cattle got in against the chance');
  s.rng.herds.fix = 0;
  Y.stray(s, hh, herd);
  delete s.rng.herds.fix;
  check(fd.trampled === 1, `trampled ${fd.trampled}`);
  const e = s.record[s.record.length - 1];
  check(
    e && e.kind === 'cattleInCrop' && /broken fence/.test(e.text || ''),
    `the event ${JSON.stringify(e && e.kind)}`,
  );
  // its holder remembers it about the holder of the farm nearest the stretch, the stretch's keeper
  const keeper = farms.slice().sort((a, b) => hexSteps(s.w, sx.tile, a.house) - hexSteps(s.w, sx.tile, b.house))[0];
  const holder = s.households[g.household].holder,
    kept = s.households[keeper.household].holder;
  if (holder !== null && kept !== null && holder !== kept) {
    const r = s.pawns[holder].rel.get(kept);
    // a breach, felt by the holder's honour (VB-520: TRAITS.acts.honour.breach, 0.5 to 1.5 times the memory's value)
    const felt = VB['sim/traits'].act(s, holder, 'honour', 'breach');
    check(
      r && r.mem.crop && Math.abs(r.mem.crop.v - VB['sim/ties'].SOCIAL.memories.crop.v * felt) < 1e-9,
      `the holder's memory ${JSON.stringify(r && r.mem)}`,
    );
    remembered = 'the holder remembers it of the keeper';
  }
  // mended, it holds: no crop is lost
  keepFence(s, sx, 1);
  s.rng.herds.fix = 0;
  Y.stray(s, hh, herd);
  delete s.rng.herds.fix;
  check(fd.trampled === 1, 'cattle through a mended fence');
  // the reaping: the field gives 10% less for each time the cattle got in
  const yieldOf = (n) => {
    if (n) fd.trampled = n;
    else delete fd.trampled;
    fd.stage = 'ripe';
    delete fd.bore; // no reaping here is on its own stubble (SOIL.again)
    s.rng.fields.fix = 0.5;
    Fd.reaped(s, fd, c);
    delete s.rng.fields.fix;
    return fd.held;
  };
  const soil = fd.nutrients,
    plain = yieldOf(0);
  fd.nutrients = soil;
  const lost = yieldOf(1);
  fd.nutrients = soil;
  check(
    Math.abs(lost - Math.round(plain * (1 - HD.stray.loss))) <= 1 && lost < plain,
    `reaped ${lost} trampled, ${plain} not`,
  );
  check(fd.trampled === undefined, 'trampled kept past the reaping');
}

if (failed) process.exit(1);
console.log(
  `herding ok: populous 7, small island, summer day 3: ${held.length} of ${herdJobs.length} herd jobs held by 10:00, ${done.length} done by 20:00; ` +
    `pressure halves a year in closed form; herds wear the way; a broken fence lets cattle into the crop, ${remembered}`,
);
