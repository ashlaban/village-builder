// @sys sim/mill [material]: the village mill (VB-093): a water mill on a river tile within reach of the green, else a windmill on a free open
import * as VB from '../vb.js';
import { B } from '../world/biomes.js';
import { DAY, YEAR } from './rules.js';
import * as M_sim_methods from './methods.js';
import * as M_sim_registry from './registry.js';
import { issue } from './commands.js';
import { agentOf } from './decisions.js';
import { bfs, hexSteps } from './hex.js';
import * as Workmanship from './workmanship.js';
import { freeFor } from './territory.js';
import * as Goods from './goods.js';
import * as Stores from './stores.js';
import * as Records from './facilityrecords.js';
import { dailyNeed } from './hunger.js';
import * as Facilities from './facilities.js';
// tile, hills first; decided at the moving round by a village of MILL.farms farms or more with none; its pair of millstones hewn first as a
// village job (hewMillstones) from loads of sandstone or granite carried off its households' heaps to the green; its stone, timber and
// iron carried load by load from its households' stores to the mill's tile (millstuff) until it holds them all; and grinding at the mill:
// a household carries its grain there (millgrain), grinds it MILL.speed times the sandstone quern (grindAtMill) and carries the flour
// home, a household of another village leaving MILL.toll of the grain at the mill, the owning village's
// Design: design.md, Long work and processing (Milling at a mill; Windmill: Agreed, 30 Oct) and The mill and the loom, the kiln and the
// quarry (The mill: Decided, 11 Nov; granite millstones a fifth slower, 16 Nov). Wind and the river's flow are ignored at first. The mill
// is a facility (sim/facilities, VB-361) owned by the village, raised as its commons job.
// Cost (docs/cost.md): a village's round looks at its own facilities by the index and, wanting a mill, its tiles within MILL.reach once a
// round (millAsk); a household reads the island's mills (one a village at most) once a game day at most, cached by its house.

  
  
  
  
  
  
  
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
  // The loads still wanting at the mill's site: MILL's less those carried there (village.mill.held).
  const wanting = (m, g) => Math.max(0, LOADS()[g] - ((m.held && m.held[g]) || 0));
  // The first load the mill's site still wants, or null.
  const lackOf = (m) => Object.keys(LOADS()).find((g) => wanting(m, g) > 1e-9) || null;
  // The household of hhs whose store holds the most of good free (one load at least), the first in the farms' order on a tie; or null.
  function fullest(st, hhs, good) {
    let best = null,
      n = 1 - 1e-9;
    for (const hh of hhs) if (free(st, hh, good) > n) ((n = free(st, hh, good)), (best = hh));
    return best;
  }
  // The rock a pair of millstones can be hewn of from the loads laid at the green (village.mill.rock) and the households' heaps together
  // (the quern's kinds, the best grit first), or null.
  const laid = (m, rock) => (m && m.rock && m.rock[rock]) || 0;
  function stonesRock(st, hhs, m) {
    for (const rock of Goods.kindsOf('quern'))
      if (laid(m, rock) + freeOf(st, hhs, 'stone/' + rock) + 1e-9 >= MILL.stones) return rock;
    return null;
  }
  // @state village.millstones: {kind (a kind of the good 'quern': 'sandstone' | 'granite'), grade (0 to 4, VB-761)} or absent: the pair of
  //   millstones hewn for the village's mill (VB-093), set in it when it is founded and kept as its stones. Written only here.
  // @notstock village.millstones: land, buildings and their records (fields, meadows, a site's timber)
  // @state village.mill: {wanted (the game year a moving round first found the village wanting a mill), lacks (what its last round found
  //   wanting: 'millstones', 'stone', 'timber', 'iron', 'tile', or null once founded), site (the tile chosen for it once its millstones
  //   are hewn, or null), kind ('mill' | 'windmill', the site's), held ({stone, timber, iron}: the loads carried to the site, up to MILL's;
  //   spent as it is founded), rock ({[rock]: n}: the loads of sandstone or granite carried to the green for its millstones, spent as they
  //   are hewn), grist ({[household id]: grain}: the grain a household carried to the standing mill, ground there by it), toll (the grain
  //   other villages' households left at the mill, the owning village's, lying there)} or absent: the village's want of a mill (VB-093).
  //   Written only here.
  const ownMill = (st, v) => {
    for (const id of Records.ofOwner(st, { type: 'village', id: v.id }))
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
  Records.declare('mill', {
    name: 'water mill',
    stages: [{ hours: MILL.water, name: 'raising the water mill' }],
    may: mayWater,
    can: ['grind'],
  });
  Records.declare('windmill', {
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
    const m =
      v.mill || (v.mill = { wanted: Math.floor(st.t / YEAR), lacks: null, site: null, kind: null, held: {}, rock: {} });
    if (!v.millstones) return void (m.lacks = 'millstones');
    // the site chosen once its millstones are hewn, the loads carried to it from then on; kept while it may hold the mill (a site lost
    // with loads lying there waits, 'tile')
    const ref = { type: 'village', id: v.id },
      chosen = m.site !== null && m.site !== undefined;
    if (!chosen || (!lackOf(m) && Facilities.foundWhy(st, m.kind, m.site, ref))) {
      if (chosen && Object.values(m.held).some((n) => n > 0)) return void (m.lacks = 'tile');
      const site = siteFor(st, v);
      if (!site) return void (m.lacks = 'tile');
      Object.assign(m, { site: site.tile, kind: site.kind });
    }
    const lack = lackOf(m);
    if (lack) return void (m.lacks = lack);
    const a = agentOf(st, v.id);
    if (a === null) return;
    const r = issue(st, {
      actor: a,
      verb: 'found',
      target: m.site,
      args: { kind: m.kind, owner: ref },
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
  M_sim_registry.contribute({
    rule: 'millNear',
    source: 'sim/mill',
    key: 'mill',
    label: 'A mill in reach',
    tunables: ['MILL.use'],
    value: (st, c) => (inReach(st, c.hh) ? 1 : 0),
  });
  // ---- the jobs ----
  // The millstones hewn (by pawn `by`, whose skill at stonework draws their grade) at the green: of MILL.stones loads of one rock carried
  // there (village.mill.rock), the best grit first; none if they do not lie there or the village has its pair.
  function hewn(st, v, by) {
    const m = v.mill;
    if (!m || v.millstones) return false;
    const rock = Goods.kindsOf('quern').find((r) => laid(m, r) + 1e-9 >= MILL.stones);
    if (rock === undefined) return false;
    m.rock[rock] -= MILL.stones;
    v.millstones = {
      kind: rock,
      grade: by === null || by === undefined ? Workmanship.SOUND : Workmanship.draw(st, by, 'stonework'),
    };
    return true;
  }
  // ---- the loads carried: one taken off a household's store at its house and laid at its place (the green for the millstones' rock,
  // the mill's site for its stone, timber and iron; the mill itself for a household's grain) ----
  // job: {village, from (the household), good ('stone/<rock>' for the millstones, 'stone', 'timber', 'iron', 'grain'), dest, use ('hew',
  // 'build' or 'grind'), n (a load's amount: 1, or the grain the household grinds a trip)}.
  function stillWanted(st, j) {
    const v = st.villages[j.village],
      m = v && v.mill;
    if (!m || v.dissolved) return false;
    if (j.use === 'hew') return !v.millstones && laid(m, j.good.slice(6)) < MILL.stones;
    if (j.use === 'build') return !ownMill(st, v) && m.site === j.dest && wanting(m, j.good) >= 1 - 1e-9;
    return !!ownMill(st, v) && !((m.grist && m.grist[j.from]) > 1e-9);
  }
  function loadFree(st, j) {
    const hh = st.households[j.from];
    if (!hh || hh.dissolved || !stillWanted(st, j)) return false;
    return j.use === 'grind'
      ? Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain') > 1e-9
      : free(st, hh, j.good) >= 1 - 1e-9;
  }
  // The load taken up at the household's house: its amount, 0 with none free or none wanted.
  function loadTaken(st, j) {
    if (!loadFree(st, j)) return 0;
    const hh = st.households[j.from];
    if (j.use === 'grind') return Stores.takeSpare(st, hh, j.n, 'grind');
    return Stores.take(st, hh, j.good, 1, j.use === 'hew' ? 'mill' : 'build');
  }
  // The load laid at its place: the millstones' rock at the green, the mill's loads at its site (none beyond MILL's), the grain at the
  // mill, less the toll a household of another village leaves there.
  function loadLaid(st, j, n) {
    const v = st.villages[j.village],
      m = v.mill;
    if (j.use === 'hew') {
      m.rock = m.rock || {};
      const rock = j.good.slice(6);
      m.rock[rock] = (m.rock[rock] || 0) + n;
    } else if (j.use === 'build') m.held[j.good] = Math.min(LOADS()[j.good], (m.held[j.good] || 0) + n);
    else {
      const hh = st.households[j.from],
        f = hh && st.farmsteads[hh.farmstead],
        toll = f && f.village !== v.id ? n * MILL.toll : 0;
      m.toll = (m.toll || 0) + toll;
      m.grist = m.grist || {};
      m.grist[j.from] = (m.grist[j.from] || 0) + n - toll;
    }
  }
  // The grain a household carries to the mill fac for a grinding: what MILL.grindHours grind at its speed, at most what its flour stock
  // lacks.
  const batch = (st, hh, fac) =>
    Math.min(
      MILL.perHour * MILL.grindHours * speedOf(st, fac),
      Math.max(0, MILL.flourDays * dailyNeed(st, hh) - hh.flour),
    );
  // A grinding at the mill fac for household hh: the grain it carried there, ground. The flour.
  function ground(st, hh, fac) {
    const m = st.villages[fac.owner.id].mill,
      n = (m && m.grist && m.grist[hh.id]) || 0;
    if (n > 0) delete m.grist[hh.id];
    return n;
  }
  const flourLow = (st, hh) => hh.flour < MILL.low * MILL.flourDays * dailyNeed(st, hh);
  const carried = (K, key, words, look) =>
    M_sim_methods.carry(K, key, {
      look,
      words,
      deliver: (st, j, hh, f, a) => loadLaid(st, j, a.load),
      name: 'to the mill',
      op: 'take',
      source: true,
      why: 'nothing free to carry',
      to: 'dest',
      run: (st, j, g, at, a) => {
        a.load = loadTaken(st, j);
      },
      met: (st, g) => (g.job.made || 0) > 0,
    });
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
    millstuff: {
      verb: 'Loading for the mill',
      go: 'Going for loads for the mill',
      name: 'Carry loads for the mill',
      at: ['site'],
      needs: ['stone', 'timber', 'iron'],
      gives: [],
      label: 'Mill loads',
      anim: 'gather',
      hours: 0.25,
      hands: 1,
      type: 'upkeep',
      urgency: () => MILL.urgency.hew,
    },
    millgrain: {
      verb: 'Taking up grain for the mill',
      go: 'Going home for grain for the mill',
      name: 'Carry grain to the mill',
      at: ['site'],
      needs: ['grain', 'facility'],
      gives: [],
      label: 'Mill grain',
      anim: 'gather',
      hours: 0.25,
      hands: 1,
      type: 'household',
      urgency: () => MILL.urgency.grind,
      // while the household has a mill in reach, grain above its seed reserve, none lying at the mill and flour for less than MILL.low
      // of the days it keeps (a trip to the mill grinds a batch, not the day's top-up of the quern at home)
      available: (st, hh, f, c, post) => {
        const fac = millFor(st, hh, f);
        if (!fac || !flourLow(st, hh) || Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain') <= 1e-9) return;
        const m = st.villages[fac.owner.id].mill;
        if (m && m.grist && m.grist[hh.id] > 1e-9) return;
        const n = batch(st, hh, fac);
        if (n > 1e-9)
          post(`millgrain:h${hh.id}`, f.house, {
            village: fac.owner.id,
            from: hh.id,
            good: 'grain',
            dest: fac.tile,
            use: 'grind',
            n,
          });
      },
    },
    grindAtMill: {
      verb: 'Grinding grain at the mill',
      go: 'Going to grind at the mill',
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
      // the grain carried there ground: the flour in the hand, carried home
      make: (st, a, j, n, hh) => {
        const fac = st.facilities[j.mill];
        a.load = fac && hh ? ground(st, hh, fac) : 0;
      },
      // while the household's grain lies at its mill
      available: (st, hh, f, c, post) => {
        const fac = millFor(st, hh, f),
          m = fac && st.villages[fac.owner.id].mill;
        if (m && m.grist && m.grist[hh.id] > 1e-9) post(`grindAtMill:h${hh.id}`, fac.tile, { farm: f, mill: fac.id });
      },
    },
  };
  carried(KINDS.millstuff, 'millstuff', 'Carrying loads for the mill', 'basket');
  carried(KINDS.millgrain, 'millgrain', 'Carrying grain to the mill', 'sack');
  for (const K of [KINDS.millstuff, KINDS.millgrain])
    Object.assign(K, { places: { dest: (st, g) => g.job.dest }, can: { source: (st, g) => loadFree(st, g.job) } });
  M_sim_methods.trip(KINDS.grindAtMill, 'flour', {
    look: 'sack',
    words: 'Carrying the flour home',
    deliver: (st, j, hh, f, a) => Stores.put(st, hh, 'flour', a.load, 'grind'),
  });
  // A village's work (asked at the village, sim/kinds ASK) while it wants a mill and has none: before its millstones, a load of their
  // rock carried to the green from the fullest heap, and the hewing there once both loads lie; after, a load the site still wants carried
  // to it from the store that holds most of it.
  function villageWork(st, v, at, c, post) {
    const m = v.mill;
    if (!m || v.dissolved || ownMill(st, v)) return;
    const hhs = householdsOf(st, v),
      own = { type: 'village', id: v.id };
    let good, dest, use;
    if (!v.millstones) {
      const rock = stonesRock(st, hhs, m);
      if (rock === null) return;
      if (laid(m, rock) + 1e-9 >= MILL.stones)
        return void post(`hewMillstones:v${v.id}`, v.center, { village: v.id }, 'hewMillstones', own);
      ((good = 'stone/' + rock), (dest = v.center), (use = 'hew'));
    } else {
      const g = m.site === null || m.site === undefined ? null : lackOf(m);
      if (g === null) return;
      ((good = g), (dest = m.site), (use = 'build'));
    }
    const hh = fullest(st, hhs, good);
    if (hh)
      post(
        `millstuff:v${v.id}`,
        st.farmsteads[hh.farmstead].house,
        { village: v.id, from: hh.id, good, dest, use, n: 1 },
        'millstuff',
        own,
      );
  }
  export { MILL, KINDS, KIND_LIST, isMill, ownMill, speedOf, siteFor, round, millFor, inReach, hewn, ground, batch, loadTaken, loadLaid, villageWork };

