// @sys sim/mill [material]: the village mill (VB-093): a water mill on a river tile within reach of the green, else a windmill on a free open
// tile, hills first; decided at the moving round by a village of MILL.farms farms or more with none; its pair of millstones hewn first as a
// village job (hewMillstones) from loads of sandstone or granite off its households' heaps; its stone, timber and iron taken from its
// households' stores in turn at its rounds until it holds them all; and grinding at the mill (grindAtMill), MILL.speed times the sandstone quern, a toll of
// MILL.toll of the grain to the owning village from a household of another
// Design: design.md, Long work and processing (Milling at a mill; Windmill: Agreed, 30 Oct) and The mill and the loom, the kiln and the
// quarry (The mill: Decided, 11 Nov; granite millstones a fifth slower, 16 Nov). Wind and the river's flow are ignored at first. The mill
// is a facility (sim/facilities, VB-361) owned by the village, raised as its commons job.
// Cost (docs/cost.md): a village's round looks at its own facilities by the index and, wanting a mill, its tiles within MILL.reach once a
// round (millAsk); a household reads the island's mills (one a village at most) once a game day at most, cached by its house.
VB['sim/mill'] = (() => {
  const { DAY, YEAR } = VB['sim/rules'];
  const { B } = VB['world/biomes'];
  const { bfs, hexSteps } = VB['sim/hex'];
  const Facilities = VB['sim/facilities'],
    Stores = VB['sim/stores'],
    Goods = VB['sim/goods'],
    Workmanship = VB['sim/workmanship'],
    { freeFor } = VB['sim/territory'];
  const { agentOf } = VB['sim/decisions'];
  const { issue } = VB['sim/commands'];
  const { dailyNeed } = VB['sim/hunger'];
  // @tunable MILL: the village mill (VB-093; Agreed, 30 Oct: the windmill's hours, the speed, the toll; Decided, 11 Nov: the water mill's
  // hours, the stones and the iron; the rest Proposed). farms: the occupied farms a village has before it builds one; reach: steps from
  // the green to the mill's tile; use: steps from a household's house to a mill it grinds at; water, wind: the hours of raising each;
  // stone, timber, iron: the loads it takes (stone and timber loads, iron in blooms), from the village's households' stores in turn;
  // stones, hewHours: the loads of one rock a pair of millstones is hewn from, and the hewing's hours; speed: the mill's grinding against
  // the sound sandstone quern (times its stones' grit and grade, as a quern's: granite's 0.8 makes it 4); toll: the share of the grain a
  // household of another village leaves to the owning village's store; grindHours: one grinding at the mill (its grain is
  // perHour * speed an hour); perHour, flourDays: the sound sandstone quern's grain an hour and the days of flour a household keeps, as
  // QUERN's (sim/quern; tests/mill.js holds them equal); low: the share of those days' flour below which a household goes to grind; urgency:
  // the hewing a side craft's, the grinding the quern's.
  const MILL = {
    farms: 3,
    reach: 6,
    use: 10,
    water: 100,
    wind: 140,
    stone: 10,
    timber: 20,
    iron: 1,
    stones: 2,
    hewHours: 30,
    speed: 5,
    toll: 1 / 16,
    grindHours: 2,
    perHour: 4,
    flourDays: 10,
    low: 0.5,
    urgency: { hew: 0.5, grind: 1 },
  };
  const KIND_LIST = ['mill', 'windmill'];
  const isMill = (fac) => fac.kind === 'mill' || fac.kind === 'windmill';
  const LOADS = () => ({ stone: MILL.stone, timber: MILL.timber, iron: MILL.iron });
  VB.counter('millAsk', "Tiles and mills read for a village's mill and a household's mill in reach (sim/mill, VB-093)");
  // The live households of village v's farms, in its farms' order: the turn the loads are taken in.
  function householdsOf(st, v) {
    const out = [];
    for (const id of v.farmsteads) {
      const f = st.farmsteads[id],
        hh = f.household === null ? null : st.households[f.household];
      if (hh && !hh.dissolved) out.push(hh);
    }
    return out;
  }
  const free = (st, hh, good) => Math.max(0, Stores.heldOf(hh, good) - Stores.reserved(st, hh, good));
  // What the village's households hold free of good, together.
  const freeOf = (st, hhs, good) => hhs.reduce((n, hh) => n + free(st, hh, good), 0);
  // Takes n of good from the households in turn, each its free store, reason why.
  function takeInTurn(st, hhs, good, n, why) {
    for (const hh of hhs) {
      if (n <= 1e-9) break;
      const x = Math.min(free(st, hh, good), n);
      if (x > 0) n -= Stores.take(st, hh, good, x, why);
    }
  }
  // The loads still wanting at the mill's site: MILL's less those gathered there (village.mill.held).
  const wanting = (m, g) => Math.max(0, LOADS()[g] - (m.held[g] || 0));
  // At the round: what the households hold free of each load still wanting is taken from their stores in turn and laid at the site; the
  // first load still wanting after that, or null.
  function gather(st, hhs, v) {
    const m = v.mill;
    let lack = null;
    for (const g in LOADS()) {
      const n = Math.min(wanting(m, g), freeOf(st, hhs, g));
      if (n > 1e-9) {
        takeInTurn(st, hhs, g, n, 'build');
        v.mill.held[g] = (v.mill.held[g] || 0) + n;
      }
      if (lack === null && wanting(m, g) > 1e-9) lack = g;
    }
    return lack;
  }
  // The rock a pair of millstones can be hewn of from the households' heaps together (the quern's kinds, the best grit first), or null.
  function stonesRock(st, hhs) {
    for (const rock of Goods.kindsOf('quern')) if (freeOf(st, hhs, 'stone/' + rock) + 1e-9 >= MILL.stones) return rock;
    return null;
  }
  // @state village.millstones: {kind (a kind of the good 'quern': 'sandstone' | 'granite'), grade (0 to 4, VB-761)} or absent: the pair of
  //   millstones hewn for the village's mill (VB-093), set in it when it is founded and kept as its stones. Written only here.
  // @notstock village.millstones: land, buildings and their records (fields, meadows, a site's timber)
  // @state village.mill: {wanted (the game year a moving round first found the village wanting a mill), lacks (what its last round found
  //   wanting: 'millstones', 'stone', 'timber', 'iron', 'tile', or null once founded), held ({stone, timber, iron}: the loads taken from
  //   its households' stores at its rounds and laid by for the mill, up to MILL's; spent as it is founded)} or absent: the village's want
  //   of a mill (VB-093). Written only here.
  const ownMill = (st, v) => {
    for (const id of Facilities.ofOwner(st, { type: 'village', id: v.id }))
      if (isMill(st.facilities[id])) return st.facilities[id];
    return null;
  };
  // The speed of a mill's grinding against the sound sandstone quern: MILL.speed times its stones' grit at their grade.
  function speedOf(st, fac) {
    const s = st.villages[fac.owner.id].millstones;
    const q = s ? Goods.kindRow('quern', s.kind).grades[s.grade] : null;
    return MILL.speed * (q ? q.grit : 1);
  }
  // ---- where it may stand ----
  // A tile a village may build on: its green's reach, not water, nobody's but its own outland or wilderness, not in use, not its green.
  function mayStand(st, t, ref) {
    if (ref.type !== 'village') return 'a mill is built by a village';
    const v = st.villages[ref.id],
      w = st.w;
    if (t === v.center || hexSteps(w, t, v.center) > MILL.reach)
      return `the mill stands within ${MILL.reach} steps of the green`;
    if (w.water[t] || st.used.has(t)) return 'the tile is in use or under water';
    const n = st.owner[t];
    if (n !== 0 && n !== -ref.id - 1) return 'the tile is not the village’s nor anybody’s';
    if (ownMill(st, v)) return `${v.name} has a mill`;
    return null;
  }
  const OPEN = new Set([B.MEADOW, B.HEATH, B.HILLS, B.BEACH]);
  const mayWater = (st, t, ref) =>
    mayStand(st, t, ref) || (st.w.river[t] ? null : 'a water mill stands on running water');
  const mayWind = (st, t, ref) =>
    mayStand(st, t, ref) ||
    (st.w.river[t] || !OPEN.has(st.w.biome[t]) || (st.w.trees && st.w.trees[t] > 0)
      ? 'a windmill stands on open land'
      : freeFor(st, t, ref.id)
        ? null
        : 'the tile is claimed');
  Facilities.declare('mill', {
    name: 'water mill',
    stages: [{ hours: MILL.water, name: 'raising the water mill' }],
    may: mayWater,
    can: ['grind'],
  });
  Facilities.declare('windmill', {
    name: 'windmill',
    stages: [{ hours: MILL.wind, name: 'raising the windmill' }],
    may: mayWind,
    can: ['grind'],
  });
  // The tile and kind of village v's mill: the nearest river tile within MILL.reach where it may stand, else the nearest open tile, a hill
  // first; null with none.
  function siteFor(st, v) {
    const w = st.w,
      ref = { type: 'village', id: v.id },
      { dist } = bfs(w, v.center, MILL.reach, (j) => !w.water[j]);
    VB.count.millAsk += dist.size;
    let wind = -1,
      hill = -1;
    for (const t of dist.keys()) {
      if (w.river[t]) {
        if (!Facilities.foundWhy(st, 'mill', t, ref)) return { kind: 'mill', tile: t };
      } else if (hill < 0 && !Facilities.foundWhy(st, 'windmill', t, ref)) {
        if (w.biome[t] === B.HILLS) hill = t;
        else if (wind < 0) wind = t;
      }
    }
    const t = hill >= 0 ? hill : wind;
    return t >= 0 ? { kind: 'windmill', tile: t } : null;
  }
  // ---- the moving round: a village of MILL.farms farms or more with no mill wants one; with its millstones hewn and the loads held by
  // its households, its alderman founds it (the verb found) and the loads are taken from their stores in turn ----
  function round(st, vi) {
    const v = st.villages[vi];
    if (!v || v.dissolved || ownMill(st, v)) return;
    const hhs = householdsOf(st, v);
    if (hhs.length < MILL.farms) return;
    const m = v.mill || (v.mill = { wanted: Math.floor(st.t / YEAR), lacks: null, held: {} });
    const lack = gather(st, hhs, v);
    if (!v.millstones) return void (m.lacks = 'millstones');
    if (lack) return void (m.lacks = lack);
    const a = agentOf(st, v.id),
      site = a === null ? null : siteFor(st, v);
    if (!site) return void (m.lacks = 'tile');
    const r = issue(st, {
      actor: a,
      verb: 'found',
      target: site.tile,
      args: { kind: site.kind, owner: { type: 'village', id: v.id } },
      source: 'round',
    });
    if (r !== true) return;
    Object.assign(m, { lacks: null, held: {} });
  }
  // ---- a household's mill in reach: its own village's where it is within MILL.use steps of the house, else the nearest other ----
  const CACHE = new WeakMap(); // st -> Map of a household id to {house, day, id}: derived, rebuilt after a load
  function millFor(st, hh, f) {
    if (!st.facilities || !st.facilities.length || !f) return null;
    let C = CACHE.get(st);
    if (!C) CACHE.set(st, (C = new Map()));
    const day = Math.floor(st.t / DAY),
      c = C.get(hh.id);
    if (c && c.house === f.house && c.day === day) return c.id < 0 ? null : st.facilities[c.id];
    let best = null,
      near = Infinity;
    for (const fac of st.facilities) {
      VB.count.millAsk++;
      if (!isMill(fac) || fac.built === null) continue;
      const d = hexSteps(st.w, f.house, fac.tile);
      if (d > MILL.use) continue;
      if (fac.owner.id === f.village) {
        best = fac;
        break;
      }
      if (d < near) ((near = d), (best = fac));
    }
    C.set(hh.id, { house: f.house, day, id: best ? best.id : -1 });
    return best;
  }
  const inReach = (st, hh) => hh.farmstead !== null && millFor(st, hh, st.farmsteads[hh.farmstead]) !== null;
  // sim/quern's rule: a household with a mill in reach neither hews a quern nor turns one
  VB['sim/registry'].contribute({
    rule: 'millNear',
    source: 'sim/mill',
    key: 'mill',
    label: 'A mill in reach',
    tunables: ['MILL.use'],
    value: (st, c) => (inReach(st, c.hh) ? 1 : 0),
  });
  // ---- the jobs ----
  // The millstones hewn (by pawn `by`, whose skill at stonework draws their grade): MILL.stones loads of the best rock the households'
  // heaps hold, from each in turn; none if the heaps no longer hold them or the village has its pair.
  function hewn(st, v, by) {
    const hhs = householdsOf(st, v),
      rock = v.millstones ? null : stonesRock(st, hhs);
    if (rock === null) return false;
    takeInTurn(st, hhs, 'stone/' + rock, MILL.stones, 'mill');
    v.millstones = {
      kind: rock,
      grade: by === null || by === undefined ? Workmanship.SOUND : Workmanship.draw(st, by, 'stonework'),
    };
    return true;
  }
  // A grinding at the mill fac for household hh: the grain MILL.grindHours grind at the mill's speed, at most what its flour stock lacks
  // and its grain above the seed reserve; a household of another village leaves MILL.toll of it to the owning village. The flour.
  function ground(st, hh, fac) {
    const want = Math.max(0, MILL.flourDays * dailyNeed(st, hh) - hh.flour),
      n = Math.min(MILL.perHour * MILL.grindHours * speedOf(st, fac), want),
      v = st.villages[fac.owner.id];
    let toll = 0;
    if (st.farmsteads[hh.farmstead].village !== v.id && !v.dissolved) {
      const parts = {};
      toll = Stores.takeSpare(st, hh, n * MILL.toll, 'toll', parts);
      if (toll > 0) Stores.put(st, v, 'grain', toll, 'toll', parts);
    }
    return Stores.takeSpare(st, hh, n - toll, 'grind');
  }
  const KINDS = {
    hewMillstones: {
      verb: 'Hewing millstones',
      go: 'Going to hew the millstones',
      name: 'Hew a pair of millstones',
      at: ['site'],
      needs: ['stone'],
      gives: ['millstones'],
      label: 'Millstones',
      anim: 'mallet',
      hours: MILL.hewHours,
      hands: 2,
      type: 'upkeep',
      craft: 'stonework',
      spot: (st, a, j) => [st.w.hx[j.site] + 6 + a.ox * 0.4, st.w.hy[j.site] + 4 + a.oy * 0.3],
      urgency: () => MILL.urgency.hew,
      done: (st, j, hh, c, by) => {
        hewn(st, st.villages[j.village], by);
      },
    },
    grindAtMill: {
      verb: 'Grinding grain at the mill',
      go: 'Carrying grain to the mill',
      name: 'Grind grain at the mill',
      at: ['site'],
      needs: ['grain', 'facility'],
      gives: ['flour'],
      label: 'Mill',
      anim: null,
      hours: MILL.grindHours,
      hands: 1,
      type: 'household',
      craft: 'milling',
      spot: (st, a, j) => [st.w.hx[j.site] + a.ox * 0.3, st.w.hy[j.site] + 4 + a.oy * 0.3],
      urgency: () => MILL.urgency.grind,
      // the grinding done at the mill: the flour in the hand, carried home
      make: (st, a, j, n, hh) => {
        const fac = st.facilities[j.mill];
        a.load = fac && hh ? ground(st, hh, fac) : 0;
      },
      // while the household has a mill in reach, grain above its seed reserve and flour for less than MILL.low of the days it keeps
      // (a trip to the mill grinds a batch, not the day's top-up of the quern at home)
      available: (st, hh, f, c, post) => {
        const fac = millFor(st, hh, f);
        if (!fac || Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain') <= 1e-9) return;
        if (hh.flour >= MILL.low * MILL.flourDays * dailyNeed(st, hh)) return;
        post(`grindAtMill:h${hh.id}`, fac.tile, { farm: f, mill: fac.id });
      },
    },
  };
  VB['sim/methods'].trip(KINDS.grindAtMill, 'flour', {
    look: 'sack',
    words: 'Carrying the flour home',
    deliver: (st, j, hh, f, a) => Stores.put(st, hh, 'flour', a.load, 'grind'),
  });
  // A village's work (asked at the village, sim/kinds ASK): its millstones hewn at the green while it wants a mill and has none, and its
  // households' heaps hold the stone.
  function villageWork(st, v, at, c, post) {
    if (!v.mill || v.millstones || ownMill(st, v)) return;
    if (stonesRock(st, householdsOf(st, v)) === null) return;
    post(`hewMillstones:v${v.id}`, v.center, { village: v.id }, 'hewMillstones', { type: 'village', id: v.id });
  }
  return {
    MILL,
    KINDS,
    KIND_LIST,
    isMill,
    ownMill,
    speedOf,
    siteFor,
    round,
    millFor,
    inReach,
    hewn,
    ground,
    villageWork,
  };
})();
