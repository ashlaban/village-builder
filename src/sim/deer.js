// @sys sim/deer [material]: roe deer (VB-139), the one wild grazer: a stock in each region with forest, growing towards a capacity set by its
import * as VB from '../vb.js';
import { B } from '../world/biomes.js';
import * as M_sim_eventkinds from './eventkinds.js';
import * as M_sim_customs from './customs.js';
import * as M_sim_rules from './rules.js';
import { DEER, HERD, DAY, YEAR_DAYS } from './rules.js';
import * as M_sim_methods from './methods.js';
import { next as rnd } from './rng.js';
import { hexSteps } from './hex.js';
import { reachTiles } from './walking.js';
import * as M_sim_ownership from './ownership.js';
import { log, atFarm } from './records.js';
import { graze } from './grazing.js';
import { addFood } from './larder.js';
import * as Stores from './stores.js';
import { spareUrgency } from './hunger.js';
import { trample } from './fields.js';
// forest-edge tiles; their grazing at the edges, their browsing of crops through a broken fence, and hunting them in autumn and winter

  // The kinds of event it writes on the record (sim/eventkinds, VB-1946).
  M_sim_eventkinds.eventKinds('sim/deer', {
    deerInCrop: { keep: 'generation' },
    hunt: { keep: 'short' }, // leave to hunt given, or no alderman to give it (VB-713)
  });
  
  
  
  
  
  
  
  
  
  // The deer live by the woods and graze the open land beside them (design.md, Animals: forest edges and meadows). A region's deer are one
  // stock, as fish are a water tile's (sim/fish): no deer is followed, and none walks from one region to another (they are counted where
  // they live; a region with no forest edge has none, and one that gains its first edge gains no deer until deer can move, later).
  // @state st.deer: {head[], since[], cap[], edges[][]}, one entry a region of w.regions: head the region's deer as of the game day in
  //   since, read in closed form as logistic growth towards cap at DEER.growth a year (stock; Rules for cost, 3); cap DEER.perEdge a forest-edge tile;
  //   edges the region's forest-edge tiles in tile order, the year's (recounted at the year's first step, recount). Written here only.
  const wooded = (w, i) => w.biome[i] === B.FOREST || w.biome[i] === B.PINE;
  // A forest-edge tile: a wood tile with open land (not wood, not water) beside it.
  function edgeTile(w, i) {
    if (!wooded(w, i)) return false;
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j >= 0 && !w.water[j] && !wooded(w, j)) return true;
    }
    return false;
  }
  // A tile with a wood tile beside it.
  function byWood(w, i) {
    for (let k = 0; k < 6; k++) {
      const j = w.nb[i * 6 + k];
      if (j >= 0 && wooded(w, j)) return true;
    }
    return false;
  }
  const today = (st) => Math.floor(st.t / DAY);
  // Region r's deer now: logistic growth from head towards cap since the day they were set, in years.
  function stock(st, r) {
    const D = st.deer,
      K = D.cap[r],
      n0 = D.head[r];
    if (!(K > 0) || !(n0 > 0)) return 0;
    return K / (1 + (K / n0 - 1) * Math.exp((-DEER.growth * (today(st) - D.since[r])) / YEAR_DAYS));
  }
  // Region r's deer against its capacity, from 0 to 1: how often they are met, in a crop or on a hunt.
  function density(st, r) {
    const K = st.deer.cap[r];
    return K > 0 ? Math.min(1, stock(st, r) / K) : 0;
  }
  // The forest edges counted again, once a year: a felled or cleared wood moves them, and the capacity with them; the deer of each region
  // are what they were, towards the new capacity (none where it has no edge left).
  function recount(st) {
    const w = st.w,
      D = st.deer,
      R = w.regions.length,
      found = Array.from({ length: R }, () => []);
    for (let i = 0; i < w.N; i++) if (edgeTile(w, i)) found[w.region[i]].push(i); // lint-allow: owner a list of this call's own
    for (let r = 0; r < R; r++) {
      const s = stock(st, r);
      D.cap[r] = found[r].length * DEER.perEdge;
      D.head[r] = D.cap[r] > 0 ? s : 0;
      D.since[r] = today(st);
    }
    D.edges = found;
  }
  // The deer of a new run (sim/scenarios) or of a save made before them (sim/saves): every region at its capacity, as wild woods are.
  function initDeer(st) {
    const R = st.w.regions.length;
    st.deer = { head: new Array(R).fill(0), since: new Array(R).fill(0), cap: new Array(R).fill(0), edges: [] };
    recount(st);
    for (let r = 0; r < R; r++) st.deer.head[r] = st.deer.cap[r];
  }
  // Each day the deer of a region graze DEER.graze cow-hours a deer over DEER.spots of its edge tiles, in turn through the year.
  function deerGraze(st, c) {
    const D = st.deer,
      S = DEER.spots;
    for (let r = 0; r < D.edges.length; r++) {
      const e = D.edges[r];
      if (!e.length) continue;
      const n = stock(st, r);
      if (!(n > 0)) continue;
      for (let k = 0; k < S; k++)
        graze(st, e[(((c.day * S + k) % e.length) + e.length) % e.length], (n * DEER.graze) / S);
    }
  }
  // A standing crop, sown and not yet reaped.
  const STANDING = ['sown', 'growing', 'ripe'];
  VB.counter(
    'deerCrop',
    'Fields of villages with a broken fence stretch tested for roe deer in the crop, once a summer day (sim/deer; VB-139)',
  );
  // In summer (sim/clock, CALENDAR): a standing crop beside a wood and beside a broken stretch of its village's fence (below
  // DEER.crop.below) is browsed with DEER.crop.chance times its region's deer against the capacity; it loses DEER.crop.loss of its yield
  // (sim/fields). Nobody is blamed: the deer are nobody's (the fence's keeper answers for cattle, sim/byre).
  function browseCrops(st) {
    const w = st.w;
    for (const v of st.villages) {
      const broken = v.fence.filter((s) => s.cond < DEER.crop.below);
      if (!broken.length) continue;
      for (const fid of v.farmsteads) {
        const g = st.farmsteads[fid];
        if (g.household === null) continue;
        for (const fd of g.fields) {
          VB.count.deerCrop++;
          if (!STANDING.includes(fd.stage) || !byWood(w, fd.tile)) continue;
          if (!broken.some((s) => s.edges.some((e) => hexSteps(w, e.tile, fd.tile) <= 1))) continue;
          const d = density(st, w.region[fd.tile]);
          if (!(d > 0) || rnd(st.rng.deer) >= DEER.crop.chance * d) continue;
          trample(fd, true);
          log(st, `Roe deer got into the crop at ${g.name} through a broken fence.`, {
            kind: 'deerInCrop',
            ...atFarm(g),
          });
        }
      }
    }
  }
  VB.counter(
    'deerGround',
    'Tiles within reach of a house searched for its hunting ground, when its hunting is asked for in autumn and winter (sim/deer; VB-139)',
  );
  // ---- hunting ----
  // The hunting ground of a house: the nearest forest-edge tile within DEER.hunt.reach walking steps, not built on, whose region holds
  // DEER.hunt.least deer or more (ties by the search's order), or -1.
  // Whether household hh of farm f may hunt on tile t under its culture's rule of hunting (VB-713): under `landed` only a tile its household
  // or its village holds; under `leave` those, and only with the village's leave for the year (v.huntRights, given by its alderman at the
  // autumn meeting); with no alderman `leave` acts as `landed`, said in the log once a village.
  function mayHunt(st, f, hh, t, rule) {
    if (rule === 'free') return true;
    const o = M_sim_ownership.ownerOf(st, t);
    return !!o && ((o.type === 'household' && o.id === hh.id) || (o.type === 'village' && o.id === f.village));
  }
  // Household hh holds a `hunt` right this year: its village's alderman has given leave (sim/meetings grantHunt).
  function holdsLeave(st, v, hh) {
    const g = v.huntRights;
    return !!g && g.year === M_sim_rules.cal(st.t).year && g.hh.includes(hh.id);
  }
  // The hunting rule in force for hh of farm f: 'free', 'landed' or 'leave' (a `leave` with no alderman acts as `landed`, once told).
  function ruleFor(st, f) {
    const v = st.villages[f.village],
      s = st.cenv && st.cenv.settlements[f.village],
      rule = s ? M_sim_customs.practiceOf(st.cenv.cultures[s.culture], 'hunting') : 'free';
    if (rule !== 'leave' || (v.alderman !== undefined && v.alderman !== null)) return rule;
    if (!v.huntNoLeave) {
      v.huntNoLeave = true;
      log(st, `${v.name} has no alderman to give leave to hunt: its own land only.`, { kind: 'hunt', village: v.id });
    }
    return 'landed';
  }
  function ground(st, house, hh = null, f = null) {
    const rule = hh && f ? ruleFor(st, f) : 'free',
      leave = rule === 'leave' && holdsLeave(st, st.villages[f.village], hh);
    if (rule === 'leave' && !leave) return -1;
    const w = st.w,
      tiles = reachTiles(w, house, DEER.hunt.reach);
    for (let n = 0; n < tiles.length; n++) {
      const t = tiles[n];
      VB.count.deerGround++;
      if (
        edgeTile(w, t) &&
        !w.dev[t] &&
        stock(st, w.region[t]) >= DEER.hunt.least &&
        (rule === 'free' || mayHunt(st, f, hh, t, rule))
      )
        return t;
    }
    return -1;
  }
  // A hunt at tile `site`, as its work ends (VB-1748: the game is made where the work is done): a kill with DEER.hunt.chance times the
  // region's deer against its capacity (none below DEER.hunt.least), `frac` of it for a hunt cut at that share of its hours; one deer
  // fewer. The kills, 0 or 1.
  function kill(st, site, frac = 1) {
    const D = st.deer,
      r = st.w.region[site],
      s = stock(st, r);
    if (s < DEER.hunt.least || rnd(st.rng.deer) >= frac * DEER.hunt.chance * Math.min(1, s / D.cap[r])) return 0;
    D.head[r] = s - 1;
    D.since[r] = today(st);
    return 1;
  }
  // Game brought home: `n` rations of fresh meat in the larder, to be salted as the slaughter's is (sim/byre), and the hide with it, for
  // leather (VB-424), a carcass's share of each.
  function game(st, hh, n) {
    if (!(n > 0)) return;
    addFood(st, hh, 'meat', n);
    Stores.record(st, hh, 'meat', n, 'hunt');
    Stores.put(st, hh, 'hide', (DEER.hunt.hide * n) / DEER.hunt.meat, 'hunt');
  }
  // A hunt at `site` for household hh, made and brought home at once (the tests' whole trip): the kills, 0 or 1.
  function hunt(st, hh, site) {
    const k = kill(st, site);
    game(st, hh, k * DEER.hunt.meat);
    return k;
  }
  // The job kind (sim/kinds registers it, with fishing's urgency by the household's spare food): in autumn and winter, a trip to the
  // house's hunting ground; foraging work for the men alone (ROLES' exceptions), from DEER.hunt.minAge. The pawn comes home with or
  // without a kill.
  const KIND = {
    verb: 'Hunting roe deer',
    go: 'Going hunting',
    name: 'Go hunting',
    at: ['woods'],
    needs: [],
    gives: ['meat'],
    label: 'Hunting',
    anim: null,
    hours: DEER.hunt.hours,
    hands: 1,
    type: 'foraging',
    minAge: DEER.hunt.minAge,
    spot: (st, a, j) => [st.w.hx[j.site] + a.ox * 0.5, st.w.hy[j.site] + a.oy * 0.4],
    urgency: (st, j, c, U) => spareUrgency(st, j, U), // fishing's, by the household's spare food
    accrues: true,
    make: (st, a, j, frac) => {
      a.load = kill(st, j.site, frac) * DEER.hunt.meat;
    },
    // the key names the tile, so a ground whose region is hunted out is left for the next one at the following review
    available: (st, hh, f, c, post) => {
      if (c.season < 2) return;
      const t = ground(st, f.house, hh, f);
      if (t >= 0) post(`hunt:h${hh.id}:${t}`, t, { farm: f });
    },
  };
  // the trips that make their good at the work go on from the world (VB-1749: sim/methods trip)
  M_sim_methods.trip(KIND, 'game', {
    look: 'game',
    words: 'Coming home from the hunt',
    deliver: (st, j, hh, f, a) => game(st, hh, a.load),
  });
  export { edgeTile, stock, density, recount, initDeer, deerGraze, browseCrops, ground, hunt, KIND };

