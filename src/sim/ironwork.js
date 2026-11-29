// @sys sim/ironwork [material]: iron tools, a first version (VB-701): a household's tools and their condition, worn by field work and felling and
// slowing it, never barring it; bog ore smelted with firewood into a bloom at the household's bloomery (VB-364: a facility built near the
// house); a winter's mending with iron
// Design: design.md, Goods, production and animals (Goods of place; Skill and tools); AGENTS.md, Deciding without Kim (7, 9, 16). Kim, 16
// Nov: the wear is the recurring sink, and the place is the bog. A farm's tools keep one condition (VB-762 adds the grade of the set's
// ironwork: the wear and the tools' share of the rate each take its multiplier here, wearOf and shareOf). VB-364 the bloomery as a
// facility (smelting skill is rate only, Kim 16 Nov: the bloom is a material, so the yield stays one); VB-121 the winter crafts (the
// mending's autumn rule and a ceiling without iron); VB-743 the whetstone's multiplier on the wear. The winter crafts (VB-121): mending is
// craft work (type crafts) up to a wooden ceiling without iron and to whole with it, in autumn too while the tools are poor; fence poles
// cut in the village's wood in winter, used by the mending of a fence.
VB['sim/ironwork'] = (() => {
  const Rules = VB['sim/registry'];
  const Stores = VB['sim/stores'],
    Targets = VB['sim/targets'],
    Goods = VB['sim/goods'],
    Whet = VB['sim/whetstone'],
    Records = VB['sim/facilityrecords'],
    Projects = VB['sim/projects'];
  const { bfs, hexSteps } = VB['sim/hex'],
    { freeFor } = VB['sim/territory'];
  const { on } = VB['sim/events'],
    { issue } = VB['sim/commands'];
  // @tunable TOOLS: a household's tools (VB-701; Proposed, the numbers of VB-121's plan, no source but the reckoning here, for the tuning
  // run). kinds: the job kinds the tools wear at and speed (ploughing and breaking ground, reaping, felling for a plot, firewood and timber:
  // the plough's share, the spade, the sickle and the axe; VB-121 adds the hoe's weeding and the scythe's mowing, the tending and harvest
  // work done with an iron edge: sowing, hauling and raking are done by hand, basket and rake, and wear nothing); wear: the condition an
  // hour of that work takes (a tenth in 100 hours, about a farm's year of it: docs/tuning.md); share: the part of a hand's rate at that
  // work its tools give, by their condition (at 0 the work
  // goes at 1 - share: a wooden spade still digs); mend: the condition a mending restores; mendHours: its hours, by one hand in the house;
  // mendIron: the blooms a mending takes for its part above `wooden` (half a bloom mends the set from the wooden ceiling to whole);
  // seasons: when tools are mended (winter: the slack); wooden: the ceiling without iron (VB-121; Kim, 11 Nov: wooden spades and ards,
  // mended from the household's own wood); autumn: the season in which tools below `autumnBelow` are mended too (after the harvest's wear).
  const TOOLS = {
    kinds: ['plow', 'break', 'reap', 'fell', 'wood', 'timber', 'weed', 'mow'],
    wear: 0.001,
    share: 0.15,
    mend: 0.1,
    mendHours: 4,
    mendIron: 0.1,
    seasons: [3],
    wooden: 0.5,
    autumn: 2,
    autumnBelow: 0.6,
  };
  // @tunable POLES: fence poles (VB-121; Proposed, the task's numbers, for the tuning run): hours, one hand's work cutting them in the
  // village's wood and carrying them home; n, the poles a trip brings (and a tree felled); keep, the household's stock below which a trip
  // is posted in `seasons` (winter); patch: the condition a stretch is mended to without a pole (wattle of brush cut at the fence), a pole
  // mending it whole (WORKDAY.fenceBelow's 0.9: a work day's stretch patched is closed, sim/workdays).
  const POLES = { hours: 4, n: 4, keep: 8, seasons: [3], patch: 0.9 };
  // @tunable IRON: smelting bog ore in a pit at the farm (VB-701; Proposed, VB-364's numbers for the pit, which its bloomery betters): ore,
  // the loads of bog ore a bloom takes (DIG.stock's four: the household's dug stock); wood, the loads of firewood burnt (charcoal and the
  // pit's fire); hours, the work by all hands at it; hands, how many may work it; seasons, autumn and winter (after the harvest, the bog
  // ore dug in the slack of summer); urgency: a side craft's (MATCH.urgency's scale), as digging's, tar's and salt's.
  const IRON = { ore: 4, wood: 6, hours: 10, hands: 2, seasons: [2, 3], urgency: 0.5 };
  // @tunable BLOOM: the bloomery (VB-364; Proposed, slice 6's plan, VB-185): a small furnace of stone lined with clay, built by a household
  // on its own land or its village's outland within `reach` steps of its house, in one stage of `hours` taking `stone` and `clay` loads.
  const BLOOM = { reach: 3, hours: 20, stone: 4, clay: 2 };
  // ---- the bloomery (VB-364): a facility of the household's (sim/facilityrecords), where it smelts ----
  const ownerRef = (hh) => ({ type: 'household', id: hh.id });
  // Why the bloomery may not stand on tile t for owner ref, or null: a household with a farm of its own, the tile within BLOOM.reach steps
  // of its house and not the house's, dry, not in use, and its own land or its village's outland that no other holds a claim on.
  function mayBloom(st, t, ref) {
    if (ref.type !== 'household') return 'a bloomery is built by a household';
    const hh = st.households[ref.id],
      f = st.farmsteads[hh.farmstead],
      w = st.w;
    if (t === f.house || hexSteps(w, t, f.house) > BLOOM.reach)
      return `the bloomery stands within ${BLOOM.reach} steps of the house`;
    if (w.water[t] || st.used.has(t)) return 'the tile is in use or under water';
    const o = st.owner[t];
    return o === hh.id + 1 || (o !== 0 && freeFor(st, t, f.village))
      ? null
      : 'the tile is neither the household’s land nor its village’s outland';
  }
  Records.declare('bloomery', {
    name: 'bloomery',
    stages: [{ hours: BLOOM.hours, loads: { stone: BLOOM.stone, clay: BLOOM.clay }, name: 'building the bloomery' }],
    may: mayBloom,
    can: ['smelt'],
    small: true,
  });
  // The household's bloomery within BLOOM.reach of house `house` (standing, or half-built when `built` is false), or null: its own few
  // facilities, by the index. One left behind by a move to a farm further off is not its smelting place.
  function bloomeryOf(st, hh, house, built = true) {
    for (const id of Records.ofOwner(st, ownerRef(hh))) {
      const fac = st.facilities[id];
      if (fac.kind !== 'bloomery' || (built && fac.built === null)) continue;
      if (hexSteps(st.w, fac.tile, house) <= BLOOM.reach) return fac;
    }
    return null;
  }
  VB.counter(
    'bloomAsk',
    "Tiles read for a household's bloomery site, when it means to build one (sim/ironwork, VB-364)",
  );
  // The tile the household founds its bloomery on: the nearest within BLOOM.reach of its house where one may stand; -1 with none.
  function bloomSite(st, hh, f) {
    const w = st.w,
      ref = ownerRef(hh),
      { dist } = bfs(w, f.house, BLOOM.reach, (j) => !w.water[j]);
    for (const t of dist.keys()) {
      VB.count.bloomAsk++;
      if (!Records.at(st, t) && !mayBloom(st, t, ref)) return t;
    }
    return -1;
  }
  const freeOf = (st, hh, good) => Stores.heldOf(hh, good) - Stores.reserved(st, hh, good);
  // The household's planning day (sim/plans' planReviewed, why 'day'): a household on a farm of its own with none in reach, holding the ore
  // of a bloom and wanting iron (its tools' mending, or a target above it: the side craft's, VB-698), and the stone and the clay free,
  // has its head found a bloomery (the verb found, sim/facilities); a half-built one whose plan was dropped is taken up again.
  on('planReviewed', (st, d) => {
    if (d.why !== 'day' || d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.dissolved || hh.farmstead === null || (hh.bogOre || 0) < IRON.ore || !wants(st, hh)) return;
    const f = st.farmsteads[hh.farmstead];
    if (f.household !== hh.id || Projects.heldOff(st, hh.id)) return;
    let fac = bloomeryOf(st, hh, f.house, false);
    if (fac && (fac.built !== null || Projects.projectsOf(st, 'household', hh.id).some((p) => p.facility === fac.id)))
      return;
    if (!fac && (freeOf(st, hh, 'stone') < BLOOM.stone || freeOf(st, hh, 'clay') < BLOOM.clay)) return;
    const t = fac ? fac.tile : bloomSite(st, hh, f);
    if (t < 0) return;
    const actor = hh.holder === null ? { household: hh.id } : hh.holder;
    issue(st, { actor, verb: 'found', target: t, args: { kind: 'bloomery', owner: ownerRef(hh) }, source: 'pawn' });
  });
  const TOOLED = Object.freeze(Object.fromEntries(TOOLS.kinds.map((k) => [k, true])));
  // @state household.tools: the condition of the household's tools, 0 (worn out: wood and stone) to 1 (sound), undefined for sound (a new
  //   household's first set is its own, made of what its members brought); written only here
  const condition = (hh) => (hh.tools === undefined ? 1 : hh.tools);
  // The seams for the set's grade (VB-762) and the whetstone (VB-743): what an hour wears, and the tools' share of the rate. 1 and TOOLS.share now.
  const wearOf = (st, hh) => TOOLS.wear * Whet.wearFactor(st, hh);
  const shareOf = () => TOOLS.share;
  // The household a job's tools are of: its owner's, where a household owns it; null for a village's work (its common fields: the tools
  // its households bring are not reckoned) and for any kind the tools do not touch.
  const toolsOf = (st, j) =>
    TOOLED[j.kind] && j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null;
  // The factor on a hand's rate at job j (sim/work manning, sim/estimate): 1 - share + share × condition at a tooled kind, 1 otherwise.
  // Allocates nothing.
  function rate(st, j) {
    const hh = toolsOf(st, j);
    if (!hh) return 1;
    const s = shareOf(st, hh);
    return 1 - s + s * condition(hh);
  }
  // `hours` of work done at job j (as sim/work reckons it: the hours of progress) wear its household's tools.
  function wear(st, j, hours) {
    const hh = toolsOf(st, j);
    if (!hh || !(hours > 0)) return;
    hh.tools = Math.max(0, condition(hh) - hours * wearOf(st, hh));
  }
  // ---- iron ----
  const ironOf = (hh) => hh.iron || 0;
  // The blooms the household's mending wants: what would mend its tools whole from their condition now, or from the wooden ceiling if
  // below it (the mending up to it takes none; the head's target by default, VB-698).
  const mendingNeed = (hh) => ((1 - Math.max(condition(hh), TOOLS.wooden)) * TOOLS.mendIron) / TOOLS.mend;
  const wants = (st, hh) => ironOf(hh) < Targets.target(st, hh, 'iron');
  // Iron as a made good (VB-698): its need the mending's; beyond it what the household's spare hours smelt, where its digging ground has bog
  // ore (as last searched, sim/dig: the view reads no new search; a ground not yet searched is taken to have it).
  Targets.made({
    good: 'iron',
    unit: 'bloom',
    whole: false,
    need: (st, hh) => mendingNeed(hh),
    most: (st, hh, f, spare) =>
      !hh.digAt || !f || hh.digAt.house !== f.house || hh.digAt.bogOre >= 0 ? Math.floor(spare / IRON.hours) : 0,
    held: (st, hh) => ironOf(hh),
  });
  // Iron as a good of the fair (design.md, Quanta and worth: a bloom at the culture's worth, VB-364's 30 rations; it keeps, and every
  // household's tools wear, so it is a keeping good). Not eaten.
  Goods.declareGood({
    id: 'iron',
    kind: 'iron',
    class: 'wares',
    unit: 'bloom',
    quantum: 1,
    lump: 'bloom',
    rations: 0,
    weight: 5,
    perish: null,
    keeping: true,
  });
  // Iron's need term (the rule sim/foodneed declares): what a household lacks of its target (by default its mending need) is worth the
  // good's customary worth a bloom, so a village with no bog takes iron at the fair and as a gift; beyond the target it is a keeping good.
  const worthCtx = { good: null }; // reused: the term allocates nothing
  const lack = (due, n) => (due > n ? due - n : 0);
  Rules.contribute({
    rule: 'need',
    source: 'sim/ironwork',
    key: 'iron',
    label: 'Iron, for mending the tools',
    tunables: ['TOOLS.mendIron', 'TOOLS.mend'],
    value: (st, c) => {
      if (c.good.id !== 'iron' || !c.hh) return 0;
      const due = Targets.target(st, c.hh, 'iron'),
        n = ironOf(c.hh);
      worthCtx.good = c.good;
      return (Rules.value(st, 'worth', worthCtx) / c.good.quantum) * (lack(due, n) - lack(due, Math.max(0, n + c.n)));
    },
  });
  // The firewood the household may burn in the pit: its pile less what a project holds back.
  const freeWood = (st, hh) => (hh.wood || 0) - Stores.reserved(st, hh, 'wood');
  const canSmelt = (st, hh) => (hh.bogOre || 0) >= IRON.ore && freeWood(st, hh) >= IRON.wood;
  // A smelting finished: the ore and the wood are taken and a bloom put in the store; none if either was used meanwhile.
  function smelted(st, hh) {
    if (!canSmelt(st, hh)) return 0;
    Stores.take(st, hh, 'bogOre', IRON.ore, 'smelt');
    Stores.take(st, hh, 'wood', IRON.wood, 'smelt');
    return Stores.put(st, hh, 'iron', 1, 'smelt');
  }
  // The condition the household's mending reaches: whole with iron for a mending, else the wooden ceiling (VB-121).
  const ceiling = (hh) => (ironOf(hh) >= TOOLS.mendIron - 1e-9 ? 1 : TOOLS.wooden);
  // A mending finished: the tools a tenth sounder, up to whole; what it mends above the wooden ceiling takes iron, a tenth of a bloom for
  // a tenth, and goes only as far as the iron held. 1 if it mended anything, else 0.
  function mended(st, hh) {
    const c = condition(hh),
      free = Math.max(0, Math.min(TOOLS.mend, TOOLS.wooden - c));
    let above = Math.max(0, Math.min(TOOLS.mend - free, 1 - c - free));
    const iron = (above * TOOLS.mendIron) / TOOLS.mend;
    if (iron > 1e-12) {
      const got = Stores.take(st, hh, 'iron', Math.min(ironOf(hh), iron), 'mendtools');
      above *= got / iron;
    } else above = 0;
    if (free + above <= 1e-12) return 0;
    hh.tools = Math.min(1, c + free + above);
    return 1;
  }
  // Worn by more than half a mending below its ceiling; in autumn only while below TOOLS.autumnBelow too (VB-121).
  const needsMending = (hh, season) => {
    const c = condition(hh);
    if (!(c < ceiling(hh) - TOOLS.mend / 2)) return false;
    return TOOLS.seasons.includes(season) || (season === TOOLS.autumn && c < TOOLS.autumnBelow);
  };
  // ---- fence poles (VB-121) ----
  // The household's fence poles (household.poles, sim/stores): put by a poles trip, carried out by a mender of the fence (takePole).
  const polesOf = (hh) => hh.poles || 0;
  // @state agent.pole: 1 while the pawn carries a fence pole out of its household's store to a stretch it mends (VB-121), else absent;
  //   taken as it sets out from its house, used by the mending, put back in its household's store when it is next home (sim/agents)
  // A mender setting out (sim/methods labour's setOut): from inside its house, a pole of its own household's taken into its hand; none
  // where it sets out from elsewhere or the household holds none. Returns 0: nothing set out with but the pole.
  function takePole(st, a) {
    if (a.pole || !a.inside) return 0;
    const hh = st.households[st.pawns[a.id].household];
    if (hh && !hh.dissolved && polesOf(hh) >= 1 && Stores.take(st, hh, 'poles', 1, 'mend') > 0) a.pole = 1;
    return 0;
  }
  // A pole in hand brought home (sim/agents placeAtHome): into its household's store.
  function homePole(st, a) {
    if (!a.pole) return;
    const hh = st.households[st.pawns[a.id].household];
    if (hh && !hh.dissolved) Stores.put(st, hh, 'poles', a.pole, 'mend');
    delete a.pole;
  }
  // The condition a stretch at `cond` is mended to by pawn `a` (its owner writes it): whole with the pole it carried, used here, else
  // POLES.patch (or what it had).
  function mendTo(st, a, cond) {
    if (a && a.pole) {
      delete a.pole;
      return 1;
    }
    return Math.max(cond, POLES.patch);
  }
  const atHouse = (dx, dy) => (st, a, j) => [st.w.hx[j.site] + dx + a.ox * 0.3, st.w.hy[j.site] + dy + a.oy * 0.3];
  // The job kinds (sim/kinds registers them; their fields are described there).
  const KINDS = {
    smelt: {
      verb: 'Smelting bog ore',
      go: 'Going to the bloomery',
      name: 'Smelt bog ore',
      at: ['farm'],
      needs: ['ore', 'firewood', 'bloomery'],
      gives: ['iron'],
      label: 'Smelting',
      anim: 'mallet',
      hours: IRON.hours,
      hands: IRON.hands,
      type: 'upkeep',
      craft: 'smelting',
      spot: atHouse(0, 4),
      urgency: () => IRON.urgency,
      done: (st, j, hh) => {
        smelted(st, hh);
      },
      // in autumn and winter, at the household's bloomery standing in reach of its house (VB-364), while it wants iron and holds the ore
      // and the wood for a bloom
      available: (st, hh, f, c, post) => {
        if (!IRON.seasons.includes(c.season) || !wants(st, hh) || !canSmelt(st, hh)) return;
        const fac = bloomeryOf(st, hh, f.house);
        if (fac) post(`smelt:h${hh.id}`, fac.tile, { farm: f });
      },
    },
    mendtools: {
      verb: 'Mending the tools',
      go: 'Going home to mend the tools',
      name: 'Mend the tools',
      at: ['house'],
      needs: [],
      gives: ['tools'],
      label: 'Mending',
      anim: 'mallet',
      hours: TOOLS.mendHours,
      hands: 1,
      type: 'crafts',
      craft: 'smithing',
      spot: atHouse(0, 0),
      urgency: () => IRON.urgency,
      done: (st, j, hh) => {
        mended(st, hh);
      },
      // in winter, while the tools are worn by more than half a mending below their ceiling (whole with iron, else wooden); in autumn
      // only while they are below TOOLS.autumnBelow too
      available: (st, hh, f, c, post) => {
        if (!needsMending(hh, c.season)) return;
        const k = Whet.mendFactor(st, hh); // a grindstone shortens the mending (VB-743)
        post(`mendtools:h${hh.id}`, f.house, k === 1 ? { farm: f } : { farm: f, hours: TOOLS.mendHours * k });
      },
    },
    poles: {
      verb: 'Cutting fence poles',
      go: 'Going to the woods for fence poles',
      name: 'Cut fence poles',
      at: ['woods'],
      needs: [],
      gives: ['poles'],
      label: 'Poles',
      anim: 'chop',
      hours: POLES.hours,
      hands: 1,
      type: 'wood',
      spot: (st, a, j) => [st.w.hx[j.site] - 8 + a.ox * 0.4, st.w.hy[j.site] + 6],
      urgency: () => IRON.urgency,
      // a tile drawn from the village's wood, as a firewood trip's
      draw: (st, j) => VB['sim/forest'].drawWood(st, st.villages[j.farm.village]),
      // the poles cut as the work ends: a tree of the tile felled, POLES.n poles in the hand; none where the tile has no tree left
      make: (st, a, j) => {
        const t = j.site;
        a.load = t >= 0 && st.w.trees[t] > 0 ? POLES.n : 0;
        if (a.load) VB['sim/forest'].fellTree(st, t);
      },
      // in winter, while the household holds fewer than POLES.keep poles and its village has a wood
      available: (st, hh, f, c, post) => {
        const wood = st.villages[f.village].wood;
        if (POLES.seasons.includes(c.season) && polesOf(hh) < POLES.keep && wood.length)
          post(`poles:h${hh.id}`, wood[0], { farm: f });
      },
    },
  };
  // carried home from the wood (sim/methods trip): the poles into the store
  VB['sim/methods'].trip(KINDS.poles, 'poles', {
    look: 'logs',
    words: 'Carrying fence poles home',
    deliver: (st, j, hh, f, a) => {
      if (a.load > 0) Stores.put(st, hh, 'poles', a.load, 'poles');
    },
  });
  // worked indoors (VB-1820: the work step says it, sim/methods labour; no field of the kind)
  VB['sim/methods'].labour(KINDS.mendtools, { inside: true });
  return {
    TOOLS,
    IRON,
    BLOOM,
    POLES,
    KINDS,
    condition,
    ceiling,
    rate,
    wear,
    wants,
    mendingNeed,
    smelted,
    mended,
    takePole,
    homePole,
    mendTo,
  };
})();
