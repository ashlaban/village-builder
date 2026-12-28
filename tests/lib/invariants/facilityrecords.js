// State invariants owned by sim/facilityrecords (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { projectSteps, tileOk, within } = $;
  for (const f of st.farmsteads) {
    // VB-1587: the well a site was chosen for (sim/wells): a mark, true or absent, and none once the house's tile has its well
    if (f.wellMeant !== undefined && (f.wellMeant !== true || st.w.fresh[f.house] === VB['world/water'].FRESH.WELL))
      bad.push(
        `farmsteads[${f.id}]: wellMeant ${JSON.stringify(f.wellMeant)}${f.wellMeant === true ? ' beside its well' : ''}`,
      );
    // VB-1582: the farm's source (sim/water): none, or a tile its household may draw at, of the class named: a well its own or on a
    // green, running water on its own tile, a lake or a marsh from the tile or beside it; the walk within WATER.search hours
    if (f.water !== undefined) {
      const { FRESH } = VB['world/water'],
        s = f.water,
        w = st.w,
        by = (c) => [0, 1, 2, 3, 4, 5].some((k) => w.nb[s.tile * 6 + k] >= 0 && w.fresh[w.nb[s.tile * 6 + k]] === c);
      const ok =
        s.tile === -1
          ? s.cls === FRESH.NONE
          : !(
                Number.isInteger(s.tile) &&
                s.tile >= 0 &&
                s.tile < w.N &&
                s.walk >= 0 &&
                s.walk <= VB['sim/water'].WATER.search
              )
            ? false
            : s.cls === FRESH.WELL
              ? w.fresh[s.tile] === FRESH.WELL && (s.tile === f.house || st.villages.some((v) => v.well === s.tile))
              : s.cls === FRESH.LAKE
                ? by(FRESH.LAKE)
                : s.cls === FRESH.MARSH
                  ? w.fresh[s.tile] === FRESH.MARSH || by(FRESH.MARSH)
                  : [FRESH.BROOK, FRESH.STREAM, FRESH.RIVER].includes(s.cls) && w.fresh[s.tile] === s.cls;
      if (!ok || !Number.isInteger(s.year))
        bad.push(`farmsteads[${f.id}]: water ${JSON.stringify(s)} is no source its household may draw at`);
    }
    const want = f.household === null ? ['derelict', 'ruin'] : ['occupied'];
    if (!want.includes(f.state)) bad.push(`farmsteads[${f.id}]: state ${f.state} with household ${f.household}`);
    // VB-1911: the barn, the byre and the storehouse are facilities of the farm, no longer its fields (VB-255, VB-1665, VB-1898); none
    // stands on a camp but a barn
    for (const k of ['barn', 'byre', 'storehouse']) if (k in f) bad.push(`farmsteads[${f.id}]: a field ${k}`);
    if (f.camp === true && st.facilities)
      for (const k of ['byre', 'storehouse'])
        if (globalThis.VB['sim/facilityrecords'].standing(st, f, k)) bad.push(`farmsteads[${f.id}]: a ${k} on a camp`);
    // VB-1664: the rung stored where it cannot be derived: the timber house, or the shelter of a farm with no cottage yet (VB-1937, in
    // place of the booth's mark farmstead.booth, which no longer is)
    if (f.rung !== undefined && f.rung !== null && f.rung !== 'timber' && f.rung !== 'hall' && f.rung !== 'shelter')
      bad.push(`farmsteads[${f.id}]: rung ${JSON.stringify(f.rung)}`);
    if ('booth' in f)
      bad.push(`farmsteads[${f.id}]: the booth's mark ${JSON.stringify(f.booth)} after its load (VB-1937)`);
    // the house's condition (VB-306): 0..1 as last set, at a time not after now, and its tar not further than a barrel's years ahead
    if (f.condition !== undefined && !(f.condition >= 0 && f.condition <= 1))
      bad.push(`farmsteads[${f.id}]: condition ${f.condition}`);
    if (f.condAt !== undefined && !(f.condAt <= st.t))
      bad.push(`farmsteads[${f.id}]: condAt ${f.condAt} is in the future`);
    if (
      f.tarredUntil !== undefined &&
      !(f.tarredUntil <= st.t + globalThis.VB['sim/house'].HOUSE.tarYears * globalThis.VB['sim/rules'].YEAR)
    )
      bad.push(`farmsteads[${f.id}]: tarredUntil ${f.tarredUntil}`);
    if (!tileOk(f.house)) bad.push(`farmsteads[${f.id}]: house tile ${f.house} out of range`);
    // a farm's own site (VB-1937; sim/sites farmSite): only on a farm at its shelter; no cottage plan is left of the booth's (VB-1411)
    const own = globalThis.VB['sim/sites'].ofFarm(st, f.id);
    if (own && f.rung !== 'shelter') bad.push(`farmsteads[${f.id}]: its own site ${own.id} with its cottage standing`);
    if (st.plans && st.plans.projects) {
      const P = st.plans.projects,
        mine = (p) => p.what === 'cottage' && p.farmstead === f.id;
      if ([...(P.household.get(f.household) || []), ...(P.village.get(f.village) || [])].some(mine))
        bad.push(`farmsteads[${f.id}]: a cottage plan, not its site`);
    }
    // the camp (VB-1655): absent, or true (nothing stands: no booth of its household raised by its house) or false, on a booth farm while true
    if (f.camp !== undefined && f.camp !== true && f.camp !== false)
      bad.push(`farmsteads[${f.id}]: camp ${JSON.stringify(f.camp)}`);
    if (
      f.camp === true &&
      (f.rung !== 'shelter' ||
        (st.booths || []).some(
          (b) => b.by === f.household && globalThis.VB['sim/hex'].hexSteps(st.w, b.tile, f.house) <= 1,
        ))
    )
      bad.push(`farmsteads[${f.id}]: a camp ${f.rung === 'shelter' ? 'with its booth raised' : 'not at the shelter'}`);
    // the shelter on the house tile (VB-1666): absent or null, or on a farm with no cottage yet {cleared, wood, done, built (null while raised, else
    // not after now), cond 0..1, condAt not after now}; a camp's never stands
    const sh = f.shelter;
    if (sh !== undefined && sh !== null) {
      const num = (x) => Number.isFinite(x) && x >= 0;
      if (f.rung !== 'shelter') bad.push(`farmsteads[${f.id}]: a shelter on a farm with its cottage`);
      if (
        typeof sh.cleared !== 'boolean' ||
        (!sh.cleared && (sh.wood > 0 || sh.done > 0 || sh.built !== null)) || // its ground cleared first (Kim, 15 Dec)
        !num(sh.wood) ||
        !num(sh.done) ||
        !(sh.cond >= 0 && sh.cond <= 1) ||
        !(sh.condAt <= st.t) ||
        !(sh.built === null || sh.built <= st.t)
      )
        bad.push(`farmsteads[${f.id}]: shelter ${JSON.stringify(sh)}`);
      if (f.camp === true && sh.built !== null) bad.push(`farmsteads[${f.id}]: a camp with its shelter standing`);
    }
    if (f.grade !== 'ground' && f.grade !== 'stone') bad.push(`farmsteads[${f.id}]: grade ${f.grade}`); // VB-332
    if (f.roof !== undefined && (f.roof !== 'tile' || f.rung === 'shelter'))
      bad.push(`farmsteads[${f.id}]: roof ${f.roof}`); // VB-369
    for (const fd of f.fields)
      if (!tileOk(fd.tile)) bad.push(`farmsteads[${f.id}]: field ${fd.id} tile ${fd.tile} out of range`);
    // VB-1520: a field's ground is the key of a farmable ground (a biome with a row of GROUND)
    for (const fd of f.fields)
      if (!VB['sim/fieldrec'].farmableKeys().includes(fd.ground))
        bad.push(`farmsteads[${f.id}]: field ${fd.id} ground ${fd.ground}`);
    // VB-768: the fields let go, absent or counted; the fields' ids distinct and under the fields ever made (none used again)
    const L = f.left;
    if (
      L !== undefined &&
      !(
        L &&
        Number.isInteger(L.gone) &&
        L.gone >= 1 &&
        Number.isInteger(L.year) &&
        L.year >= 0 &&
        L.year <= Math.floor(st.t / VB['sim/rules'].YEAR) + 1 &&
        Number.isInteger(L.inYear) &&
        L.inYear >= 0 &&
        L.inYear <= L.gone
      )
    )
      bad.push(`farmsteads[${f.id}]: fields let go ${JSON.stringify(L)}`);
    const made = f.fields.length + (L ? L.gone : 0),
      ids = new Set(f.fields.map((fd) => fd.id));
    if (ids.size !== f.fields.length || f.fields.some((fd) => !(Number.isInteger(fd.id) && fd.id >= 0 && fd.id < made)))
      bad.push(`farmsteads[${f.id}]: field ids ${[...ids].join(',')} not distinct under ${made}`);
    if (st.owner) {
      const want = f.household === null ? -f.village - 1 : f.household + 1;
      for (const tile of [f.house, ...f.fields.map((fd) => fd.tile), ...(f.meadows || []).map((m) => m.tile)]) {
        const t = VB['sim/ownership'].titleAt(st, tile),
          use = t ? (t.user.type === 'household' ? t.user.id + 1 : -t.user.id - 1) : want; // VB-311
        if (st.owner[tile] !== use)
          bad.push(`farmsteads[${f.id}]: owner cache on tile ${tile} is ${st.owner[tile]}, expected ${use}`);
      }
      for (const m of f.meadows || [])
        if (!st.used.has(m.tile)) bad.push(`farmsteads[${f.id}]: meadow ${m.id} tile ${m.tile} unused`);
    }
    // a claim on an empty farm (VB-033): only on an empty, derelict farm, its hours in range, and the claimant's claim on its house
    // (its claimant's project plan, VB-123)
    const fc = VB['sim/farmclaims'].claimOn(st, f);
    if ('claim' in f) bad.push(`farmsteads[${f.id}]: a claim kept on the farm`);
    if (fc) {
      const c = st.claims && VB['sim/claims'].claimOf(st, f.house, { type: 'pawn', id: fc.by });
      if (f.household !== null || f.state !== 'derelict' || !st.pawns[fc.by])
        bad.push(`farmsteads[${f.id}]: claim by ${fc.by} on a farm ${f.state}, held by ${f.household}`);
      if (!within(fc.done, 0, fc.hours + 1e-6) || !within(fc.hours, 0, 120))
        bad.push(`farmsteads[${f.id}]: claim hours ${fc.done} of ${fc.hours}`);
      if (st.claims && (!c || c.why !== 'farm' || c.state !== 'unrealised'))
        bad.push(`farmsteads[${f.id}]: claim by ${fc.by} without its claim on the house`);
    }
    // a field or meadow in the making (its household's project plan, VB-123) is staked by its household, not owned by it (VB-158); the
    // farm holds no project of its own
    if ('project' in f) bad.push(`farmsteads[${f.id}]: a project kept on the farm`);
    for (const pj of f.household === null ? [] : projectSteps(f.household))
      if (st.claims) {
        const c = VB['sim/claims'].claimOf(st, pj.place, { type: 'household', id: f.household });
        if (!c || c.state !== 'unrealised' || c.why !== pj.stake)
          bad.push(`farmsteads[${f.id}]: project on ${pj.place} not staked by its household`);
        if (st.owner[pj.place] === f.household + 1)
          bad.push(`farmsteads[${f.id}]: project tile ${pj.place} owned before it is made`);
      }
  }
  // the facilities (VB-361): ids their indexes, a known kind on a tile of the world, one a tile (a church aside, below), owned by a household or a village that
  // is; a farm's outbuilding (VB-1911) a kind declared `farm`, owned by a farm, at its house, one of a kind a farm; a stage within its kind's stages (all of them once built), its hours done within the stage's, its condition in 0..1 at a time not
  // after now; built not after now, and null exactly while a stage is left to raise
  if (st.facilities !== undefined) {
    const F = globalThis.VB['sim/facilityrecords'].FACILITY,
      tiles = new Map(),
      outs = new Set();
    st.facilities.forEach((fac, n) => {
      const at = `facilities[${n}]`,
        K = F[fac.kind];
      if (fac.id !== n) bad.push(`${at}: id ${fac.id}`);
      if (!K) {
        bad.push(`${at}: no kind ${fac.kind}`);
        return;
      }
      // a farm's outbuilding stands with its farm and is owned by nobody (buildings own nothing: Kim, 13 Dec 2026)
      const farm = fac.farm !== undefined;
      if (farm !== !!K.farm || (farm && fac.owner !== null))
        bad.push(`${at}: kind ${fac.kind} of farm ${fac.farm}, owned by ${JSON.stringify(fac.owner)}`);
      if (farm) {
        const f = st.farmsteads[fac.farm],
          k = `${fac.farm}:${fac.kind}`;
        if (!f || fac.tile !== f.house || outs.has(k))
          bad.push(`${at}: ${fac.kind} of farm ${fac.farm} at ${fac.tile}`);
        outs.add(k);
      } else {
        // one a tile, but that a larger church is raised round a smaller one, which leaves its record as it is replaced (sim/works, VB-2315)
        const C = globalThis.VB['sim/works'].CHURCHES,
          round = C.includes(fac.kind) && fac.built === null,
          there = tiles.get(fac.tile);
        if (!tileOk(fac.tile)) bad.push(`${at}: tile ${fac.tile}`);
        if (fac.replaced !== undefined) {
          const by = st.facilities[fac.replaced];
          if (!by || by.tile !== fac.tile || C.indexOf(by.kind) <= C.indexOf(fac.kind))
            bad.push(`${at}: ${fac.kind} replaced by ${fac.replaced}`);
        } else {
          if (there && !(round && C.includes(there.kind) && C.indexOf(there.kind) < C.indexOf(fac.kind)))
            bad.push(`${at}: ${fac.kind} on tile ${fac.tile} of ${there.kind} ${there.id}`);
          tiles.set(fac.tile, fac);
        }
        const o =
          fac.owner &&
          (fac.owner.type === 'household' ? st.households : fac.owner.type === 'village' ? st.villages : null);
        if (!o || !o[fac.owner.id]) bad.push(`${at}: owner ${JSON.stringify(fac.owner)}`);
      }
      const n2 = K.stages.length;
      // the hour it fell in, kept until work on it begins again: of none that stands, or on which work is done
      if (fac.fell !== undefined && !(fac.built === null && fac.fell <= st.t && fac.stage === 0 && fac.done === 0))
        bad.push(`${at}: fell ${fac.fell}, built ${fac.built}, stage ${fac.stage}, done ${fac.done}`);
      if (
        !Number.isInteger(fac.stage) ||
        fac.stage < 0 ||
        fac.stage > n2 ||
        (fac.built === null) !== (fac.stage < n2 || fac.replaced !== undefined)
      )
        bad.push(`${at}: stage ${fac.stage} of ${n2}, built ${fac.built}`);
      if (
        !(fac.done >= 0) ||
        (fac.stage < n2 && fac.done > K.stages[fac.stage].hours + 1e-6) ||
        (fac.stage === n2 && fac.done !== 0)
      )
        bad.push(`${at}: done ${fac.done}`);
      if (
        !(fac.condition >= 0 && fac.condition <= 1) ||
        !(fac.condAt <= st.t) ||
        (fac.built !== null && !(fac.built <= st.t))
      )
        bad.push(`${at}: condition ${fac.condition} at ${fac.condAt}, built ${fac.built}`);
    });
  }
};
