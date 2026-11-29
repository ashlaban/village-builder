// @sys sim/farmclaims [social]: claims on empty farms (VB-033): the old family's birthright, who may claim a farm in the order of the village's
// "Claims on empty farms" custom, the claim at the moving round, the restoration, and the claimants moving in
VB['sim/farmclaims'] = (() => {
  // The kinds of event it writes on the record (sim/eventkinds, VB-1946).
  VB['sim/eventkinds'].eventKinds('sim/farmclaims', {
    claim: { group: 'land', notice: 'farm', skip: 'farm', word: 'farms claimed' },
    claimEnded: {},
  });
  const { living } = VB['sim/records'];
  const { issue, register } = VB['sim/commands'];
  const { YEAR, CLAIMS, MARRIAGE } = VB['sim/rules'],
    { CROPS } = VB['sim/crops'];
  const Offers = VB['sim/offers'];
  const { bufferOf } = VB['sim/traits'];
  const { withinDay } = VB['sim/villagehours'];
  const { keptDone } = VB['sim/progress'];
  const { spouseOf, kinDegree, practice, settlementIdOf, log, fullName, personEvent, atFarm, atHousehold } =
    VB['sim/records'];
  const { wishOf, moveWhy: whose } = VB['sim/wishes'];
  const CL = VB['sim/claims'],
    Disputes = VB['sim/disputes'];
  const { reserved } = VB['sim/stores'];
  const { activePlots, MAX_PLOTS } = VB['sim/expansion'],
    { hasPlot } = VB['sim/allotment'];
  const { landed, barredWhy, goesWith, contribute } = VB['sim/holding'];
  const { emit } = VB['sim/events'],
    { onFarm, projectsOf } = VB['sim/projects'];
  const { opinionOf } = VB['sim/relations'];
  // ---- a vacant tenancy (sim/tenancy, VB-317): a farm foreclosed whose household is gone, let by its owner as an empty farm is claimed ----
  // The owner household of farm f when it is a vacant tenancy with a living holder to let it, or null.
  // (st.tenancyEnds 'vacant', written by sim/tenancy at the moving round).
  function lettorOf(st, f) {
    const t =
        f.household === null && st.tenancyEnds && st.tenancyEnds.get(f.house) === 'vacant'
          ? st.titles.get(f.house)
          : null,
      hh = t && t.owner.type === 'household' ? st.households[t.owner.id] : null;
    return hh && !hh.dissolved && hh.holder !== null && st.pawns[hh.holder].alive ? hh : null;
  }
  // Its owner lets it only to one it does not think ill of (an opinion below 0, as at a tenant's handover).
  const lets = (st, O, id) => opinionOf(st, O.holder, id) >= 0;
  // A claim on an empty farm being restored is its claimant's project plan (VB-123; sim/plans makes it on the event projectBegun): {...,
  //   holder: {type: 'pawn', id: the claimant}, what: 'restore', farm (its id), since (game hours), steps: [{kind: 'restore', place (the
  //   house), hours (to restore, by the condition when claimed), done (hours worked), stake: 'farm'}]}; the claimant's unrealised claim
  //   (`why` 'farm') stands on the house. `claimOn` reads it as farmstead.claim was read: {by, since, hours, done}, or null.
  const claimOn = (st, f) => {
    const p = onFarm(st, f.id);
    return p && { by: p.holder.id, since: p.since, hours: p.steps[0].hours, done: p.steps[0].done, plan: p };
  };
  // ---- the birthright (bördsrätt; Kim, 1 Nov): when a farm empties, its last holder's family keeps a realised claim on its house ----
  const PAWN = (id) => ({ type: 'pawn', id });
  // Farm f has emptied (at `since`, game hours) after `holder` held it: a realised birthright claim by that pawn on its house, until
  // CLAIMS.birthrightYears after; none once that has passed (a scenario's farm empty longer).
  function birthright(st, f, holder, since = st.t) {
    const until = since + CLAIMS.birthrightYears * YEAR;
    if (holder === null || holder === undefined || until <= st.t) return null;
    return CL.addClaim(st, f.house, PAWN(holder), 'birthright', { state: 'realised', until });
  }
  // The birthright standing on farm f, or null.
  const birthrightOn = (st, f) => CL.claimsOn(st, f.house).find((c) => c.why === 'birthright') || null;
  // ---- restoration (Kim, 30 Oct): hours along straight lines through 0 h at condition 1, 20 h at 0.4, 60 h at 0.15 and 120 h at 0 ----
  const CURVE = [
    [1, 0],
    [0.4, 20],
    [0.15, 60],
    [0, 120],
  ];
  function restoreHours(c) {
    c = Math.max(0, Math.min(1, c));
    for (let k = 1; k < CURVE.length; k++) {
      const [c0, h0] = CURVE[k - 1],
        [c1, h1] = CURVE[k];
      if (c >= c1) return h0 + ((h1 - h0) * (c0 - c)) / (c0 - c1);
    }
    return CURVE[CURVE.length - 1][1];
  }
  // A farm that may be claimed: empty, and derelict rather than a ruin (below 15%; left out until the full rebuild, Kim 1 Nov), with no claim
  // under way.
  const claimable = (st, f) => f.household === null && f.state === 'derelict' && !onFarm(st, f.id);
  // ---- who may claim, and in what order ----
  // A pawn of `ids` (st.demand: landless adults who want out) who may claim a farm at all: every bar of sim/holding's table (grown, a home,
  // no farm, no claim under way, no plot coming, no ward to keep). barred says which of these stands in the way, or null.
  const barred = (st, id) => barredWhy(st, id, 'claim');
  const free = (st, id) => barred(st, id) === null;
  // Pawn id's restoration under way (its project plan 'restore'), or null.
  const restoring = (st, id) => projectsOf(st, 'pawn', id).find((p) => p.what === 'restore') || null;
  // The farm whose claim pawn id, or their spouse, has under way, or null.
  function claimOf(st, id) {
    const sp = spouseOf(st, id);
    const p = restoring(st, id) || (sp !== null ? restoring(st, sp) : null);
    return p ? st.farmsteads[p.farm] : null;
  }
  contribute('claim', (st, id) => claimOf(st, id) !== null); // a bar of sim/holding's table
  // The claimants of farm f among `ids`, best first, under its village's `claims` practice (a key of the custom):
  //   kin       while the old family's birthright stands, its kin first (any village within CLAIMS.farmHours), closest degree first; then the
  //             farm's own villagers; once it lapses, the villagers only
  //   villagers the farm's villagers, then those of villages within reach
  //   anyone    any landless adult of a village within reach
  //   assembly  the meeting assigns it to one of its own: most voice-weighted support through ties first (sim/claims, support)
  // Then married couples before singles, then the oldest. One of a married couple stands for both (the first of them).
  // Which farm a pawn would take is its own wish (pawn.wish, sim/wishes; the player's for the played pawn, VB-212, VB-680); the order is a rule.
  // A vacant tenancy (sim/tenancy, VB-317) is let by its owner as an empty farm is claimed, to those of its own village only, and not to
  // one its owner's holder thinks ill of.
  function claimants(st, f, ids = st.demand, rule = practice(st, f.village).claims) {
    const vid = f.village,
      right = rule === 'kin' ? birthrightOn(st, f) : null,
      lettor = lettorOf(st, f);
    const home = (id) => settlementIdOf(st, st.pawns[id]);
    const near = (id) => withinDay(st, home(id), vid, CLAIMS.farmHours); // there and back in a day (VB-290)
    const degree = new Map();
    if (right)
      for (const id of ids) {
        const d = kinDegree(st, id, right.by.id);
        if (Number.isFinite(d)) degree.set(id, d);
      }
    const keep = (id) => {
      if (!free(st, id)) return false;
      if (lettor && (home(id) !== vid || !lets(st, lettor, id))) return false;
      const wish = wishOf(st, id, 'claim');
      if (wish !== null && wish !== f.id) return false; // its wish: no farm, or only the one it names
      if (rule === 'kin') return home(id) === vid || (degree.has(id) && near(id));
      if (rule === 'assembly') return home(id) === vid;
      return near(id);
    };
    let list = ids.filter(keep);
    const cls = (id) =>
      rule === 'kin' ? (degree.has(id) ? 0 : 1) : rule === 'villagers' ? (home(id) === vid ? 0 : 1) : 0;
    const key = new Map();
    if (rule === 'kin') for (const id of list) key.set(id, degree.has(id) ? degree.get(id) : 0);
    if (rule === 'assembly') {
      const sup = Disputes.support(
        st,
        list.map((id) => ({ by: PAWN(id) })),
        vid,
      );
      list.forEach((id, k) => key.set(id, -sup[k]));
    }
    const couple = (id) => {
      const sp = spouseOf(st, id);
      return sp !== null && st.pawns[sp].alive ? 0 : 1;
    };
    list.sort(
      (a, b) =>
        cls(a) - cls(b) ||
        (key.get(a) || 0) - (key.get(b) || 0) ||
        couple(a) - couple(b) ||
        st.pawns[a].born - st.pawns[b].born ||
        a - b,
    );
    const seen = new Set();
    list = list.filter((id) => {
      const sp = spouseOf(st, id);
      if (seen.has(id)) return false;
      seen.add(id);
      if (sp !== null) seen.add(sp);
      return true;
    });
    return list;
  }
  // ---- the claim, at the moving round ----
  const HH = (id) => ({ type: 'household', id });
  // The claimant of farm f may still take it: alive, in a household, with no farm of their own meanwhile.
  const valid = (st, f) => {
    const p = st.pawns[claimOn(st, f).by];
    return p.alive && p.household !== null && !landed(st, p.id) && f.household === null;
  };
  // Pawn id claims farm f: the claim, the claimant's unrealised claim on the house, renewed by the restoration (`worked`); no longer waiting
  // for land (st.demand; sim/heirs' wantsOut leaves claimants out).
  function startClaim(st, f, id) {
    const p = st.pawns[id],
      sp = spouseOf(st, id),
      right = birthrightOn(st, f),
      v = st.villages[f.village];
    const hours = restoreHours(f.condition);
    emit(st, 'projectBegun', {
      type: 'pawn',
      id,
      project: {
        what: 'restore',
        farm: f.id,
        since: st.t,
        steps: [{ kind: 'restore', place: f.house, hours, done: 0, stake: 'farm' }],
      },
    });
    CL.addClaim(st, f.house, PAWN(id), 'farm', { state: 'unrealised', until: null }); // the last holder's own birthright is taken up by it
    st.demand = st.demand.filter((q) => q !== id && q !== sp);
    const kin = right && Number.isFinite(kinDegree(st, id, right.by.id)) && practice(st, f.village).claims === 'kin';
    personEvent(st, id, 'claim', `Claimed the empty farm ${f.name} in ${v.name}${kin ? ' by birthright' : ''}`, false); // recorded below
    log(
      st,
      `${fullName(p)} claims the empty farm ${f.name} in ${v.name}${kin ? ", by the old family's birthright," : ''} and sets about ` +
        `mending it (${Math.round(hours)} hours).`,
      { kind: 'claim', pawn: id, ...atFarm(f) },
    );
  }
  // The claim ends unfulfilled (the claimant died or took land, or the claim lapsed): the farm stands empty, claimable again.
  function endClaim(st, f, text) {
    const by = claimOn(st, f).by;
    CL.dropClaim(st, f.house, PAWN(by));
    emit(st, 'rightLost', { type: 'pawn', id: by, tile: f.house, told: true }); // its plan is dropped (sim/plans); told below
    if (text) log(st, text, { kind: 'claimEnded', ...atFarm(f) });
  }
  const ended = (st, f) => {
    const p = st.pawns[claimOn(st, f).by];
    endClaim(
      st,
      f,
      p.alive
        ? `${fullName(p)} gives up the claim on ${f.name}, having land now.`
        : `The claim on ${f.name} died with ${fullName(p)}.`,
    );
  };
  // At the moving round, after st.demand is counted and before plots are started (sim/allotment): each farm that may be claimed, in id order,
  // goes to its first claimant (claimants) who has not claimed another this round. Claims whose claimant died or took land end first.
  // The first claimant asks the one who speaks for the farm's village for it (the basis `land`, due at once: VB-692); one who holds an
  // open offer about its future takes part only in that offer's step.
  function claimFarms(st) {
    for (const f of st.farmsteads) if (onFarm(st, f.id) && !valid(st, f)) ended(st, f);
    for (const f of st.farmsteads) {
      if (!claimable(st, f)) continue;
      const pick = claimants(st, f).find((id) => st.pawns[id].ask === undefined || st.pawns[id].ask === null);
      if (pick !== undefined) askLand(st, pick, f.village, { farm: f.id });
    }
  }
  // ---- the basis `land` of sim/offers (VB-692; plan VB-682, sections 2 and 4.4): {from (a landless adult), to (who speaks for the
  // village: its eldest living holder until it has an alderman, VB-314), wants {farm} (an empty farm's id) or {plot (a village id), house
  // (the site, or absent for the village to find one; a plot places no field, VB-1951)}}. The one asked answers by the village's custom,
  // today's rule: a farm to the first of its claimants (claimants), a plot to one with none coming; where the asker speaks for the
  // village itself, nobody else is asked. A yes is the claim (the claim verb) or the plot begun for the asker (sim/expansion, on the
  // event plotGranted). A no is told, and nobody remembers it (a custom's no; the grievance is the claims review's). ----
  function speakerOf(st, vid) {
    const al = st.villages[vid].alderman; // the village's agent (VB-314), while the office is filled
    if (al !== undefined && al !== null && st.pawns[al].alive) return al;
    let best = null;
    for (const id of st.villages[vid].farmsteads) {
      const f = st.farmsteads[id],
        hh = f.household === null ? null : st.households[f.household],
        p = hh && !hh.dissolved && hh.holder !== null ? st.pawns[hh.holder] : null;
      if (p && p.alive && (best === null || p.born < st.pawns[best].born)) best = p.id;
    }
    return best;
  }
  const landVillage = (st, w) => (w.farm !== undefined ? st.farmsteads[w.farm].village : w.plot);
  // Who is asked for land `w`: a vacant tenancy's owner's holder (sim/tenancy, VB-317), else the one who speaks for its village.
  function askedFor(st, w) {
    const O = w.farm !== undefined ? lettorOf(st, st.farmsteads[w.farm]) : null;
    return O ? O.holder : speakerOf(st, landVillage(st, w));
  }
  const moveWhy = (st, id) => whose(st, id, null, 'found');
  function landWhy(st, o) {
    const w = o.wants || {},
      p = Number.isInteger(o.from) ? st.pawns[o.from] : null;
    if (!p || !p.alive || p.household === null) return `pawn ${o.from} is not a living pawn with a home`;
    if (landed(st, p.id)) return `pawn ${p.id} has land`;
    if (w.farm !== undefined) {
      if (!st.farmsteads[w.farm] || !claimable(st, st.farmsteads[w.farm])) return `farm ${w.farm} cannot be claimed`;
    } else if (!st.villages[w.plot]) return 'land is an empty farm or a plot in a village';
    else if (w.house !== undefined && !Number.isInteger(w.house)) return "a plot's site is a house tile";
    else if (hasPlot(st, p.id)) return `pawn ${p.id} has a plot coming`;
    const sp = askedFor(st, w);
    if (o.to !== (sp === null ? p.id : sp)) return 'land is asked of the one who speaks for its village, or lets it';
    const whose = moveWhy(st, p.id);
    return typeof whose === 'string' ? whose : {};
  }
  const landAnswers = (st, o) =>
    [{ key: 'to', by: o.to }, ...moveWhy(st, o.from)]
      .filter((a) => a.by !== o.from)
      .map((a) => ({ key: a.key, by: a.by, yes: null }));
  function landYes(st, o, a) {
    const w = o.wants;
    if (a.key !== 'to') return true;
    if (w.farm === undefined) return !hasPlot(st, o.from);
    const ids = st.demand.includes(o.from) ? st.demand : [...st.demand, o.from];
    return claimants(st, st.farmsteads[w.farm], ids)[0] === o.from;
  }
  // A plot is given as startPlots gave it: two at a time in a village (the line is `MAX_PLOTS`), to one with none coming (VB-697).
  const landWhat = (st, o) =>
    o.wants.farm !== undefined
      ? `the empty farm ${st.farmsteads[o.wants.farm].name} for ${fullName(st.pawns[o.from])}`
      : `a plot in ${st.villages[o.wants.plot].name} for ${fullName(st.pawns[o.from])}`;
  const plotFull = (st, vid) =>
    activePlots(st, st.villages[vid]).filter((p) => p.holder.type === 'village').length >= MAX_PLOTS;
  const landYesPlot = (st, o) => !hasPlot(st, o.from) && !plotFull(st, o.wants.plot);
  // The line of the custom that stood in the way of a no, for the log and the asker's record (no memory is booked against the alderman).
  function landNo(st, o) {
    const w = o.wants,
      p = st.pawns[o.from];
    if (w.farm === undefined)
      return hasPlot(st, o.from)
        ? 'it has a plot coming'
        : `${st.villages[w.plot].name} clears ${MAX_PLOTS} plots at a time and both are under way`;
    const f = st.farmsteads[w.farm],
      rule = practice(st, f.village).claims,
      ids = st.demand.includes(o.from) ? st.demand : [...st.demand, o.from],
      first = claimants(st, f, ids)[0];
    if (!claimable(st, f)) return `${f.name} cannot be claimed now`;
    if (first === undefined || first === o.from)
      return `the claims custom of ${st.villages[f.village].name} (${rule}) allows it no claim`;
    return `by the claims custom of ${st.villages[f.village].name} (${rule}), ${fullName(st.pawns[first])} stands before ${fullName(p)}`;
  }
  function landRefused(st, o, no) {
    const p = st.pawns[o.from],
      txt = `${fullName(p)} is refused ${landWhat(st, o)}: ${landNo(st, o)}.`;
    log(st, txt, { kind: 'offerRefused', pawn: o.from, other: no.by });
  }
  function settleLand(st, o) {
    const w = o.wants;
    if (w.farm !== undefined) return issue(st, { actor: o.from, verb: 'claim', target: w.farm, source: 'round' });
    const site = w.house === undefined ? null : { house: w.house };
    emit(st, 'plotGranted', { village: w.plot, pawn: o.from, site });
    return hasPlot(st, o.from) ? true : `no site for a plot is left in ${st.villages[w.plot].name}`;
  }
  Offers.basis('land', {
    books: 'nothing',
    memory: false,
    wait: () => MARRIAGE.offerDays,
    check: landWhy,
    answers: landAnswers,
    weigh: (st, o, a) => (a.key === 'to' && o.wants.farm === undefined ? landYesPlot(st, o) : landYes(st, o, a)),
    refused: landRefused,
    settle: settleLand,
    subject: (st, o) => o.from,
    where: (st, o) => landVillage(st, o.wants),
    what: landWhat,
  });
  // Pawn id asks for land in village vid (wants: {farm} or {plot, house, field}) at the moving round, due at once (the round's choosers),
  // or at `due`, the round's time, from its asking day (sim/asking, VB-823)
  function askLand(st, id, vid, wants, due = null) {
    const sp = wants.farm !== undefined ? askedFor(st, wants) : speakerOf(st, vid);
    return issue(st, {
      actor: id,
      verb: 'offer',
      target: sp === null ? id : sp,
      args: { basis: 'land', wants, ...(due !== null ? { due, round: true } : {}) },
      source: due !== null ? 'asking' : 'round',
    });
  }
  // The farm pawn id may claim now, or null (sim/expansion clears a plot only for those with none).
  // Of those it may claim, the one with the most fields, then the best kept, then the lowest id (VB-697).
  function claimableFarm(st, id) {
    let best = null;
    for (const f of st.farmsteads) {
      if (!claimable(st, f) || claimants(st, f, [id]).length === 0) continue;
      if (
        best === null ||
        f.fields.length > best.fields.length ||
        (f.fields.length === best.fields.length && f.condition > best.condition)
      )
        best = f;
    }
    return best;
  }
  // ---- the restoration: one job, owned by the claimant's household; progress kept on the claim ----
  // The restoration jobs to post: [key, kind, owner, site, extra]. A claim no longer valid ends here. The key names the household, so a
  // claimant who moves house goes on with the hours done (kept on the plan's step at each posting).
  function claimJobs(st) {
    const out = [];
    for (const f of st.farmsteads) {
      const c = claimOn(st, f);
      if (!c) continue;
      if (!valid(st, f)) {
        ended(st, f);
        continue;
      }
      const hid = st.pawns[c.by].household,
        key = `restore:f${f.id}.h${hid}`;
      c.done = c.plan.steps[0].done = keptDone(st, key, c.hours, c.done);
      out.push([
        key,
        'restore',
        HH(hid),
        f.house,
        { farm: f, claim: { by: c.by, since: c.since }, done: c.done, hours: c.hours },
      ]);
    }
    return out;
  }
  // Role priority (0..10) for a restoration job: the claimant and spouse CLAIMS.claimantPrio, the other grown members of the household
  // CLAIMS.helperPrio (Kim, 1 Nov; as for a plot).
  function claimPrio(st, p, j) {
    const by = j.claim.by;
    return p.id === by || p.id === spouseOf(st, by) ? CLAIMS.claimantPrio : p.role === 'child' ? 0 : CLAIMS.helperPrio;
  }
  // The job is still that claim's (it did not end meanwhile).
  const ofClaim = (st, j) => {
    const c = claimOn(st, j.farm);
    return !!c && c.by === j.claim.by && c.since === j.claim.since;
  };
  const workClaim = (st, j) => {
    if (ofClaim(st, j)) CL.renewClaim(st, j.farm.house, PAWN(j.claim.by));
  };
  const restored = (st, j) => {
    if (ofClaim(st, j)) moveIn(st, j.farm);
  };
  // Once a day, after sim/claims' lapseClaims: a claim on a farm unworked for CLAIMS.years has lapsed; the farm is claimable again.
  function lapsedFarmClaims(st, dropped) {
    for (const [tile, c] of dropped) {
      if (c.why !== 'farm') continue;
      const f = st.farmsteads.find((x) => x.house === tile && claimOn(st, x)?.by === c.by.id);
      if (f)
        emit(st, 'rightLost', {
          type: 'pawn',
          id: c.by.id,
          tile,
          text: `The claim on ${f.name} has lapsed: nobody mended it for ${CLAIMS.years} years.`,
          at: { kind: 'claimEnded', ...atFarm(f) },
        }); // its plan is dropped and the lapse told (sim/plans)
    }
  }
  // ---- moving in (the roof mended): a new household, as a new plot's (Kim, 1 Nov) ----
  const Stores = VB['sim/stores'];
  const rationsOf = (st, ids) =>
    ids.reduce((s, id) => s + (st.pawns[id].age >= 14 ? st.ECON.ration.adult : st.ECON.ration.child), 0);
  // The claimants' grain: their stakes, made up to seed for the farm's fields and CLAIMS.farmFood days of their food from their old households'
  // grain above the seed and food (the holder's buffer) of those who stay, as far as it goes. {n, grain (by crop, VB-347), piles ([household,
  // n]: where each part was taken, where it lies for the new household to fetch, VB-675)}.
  function provisions(st, f, members) {
    const grain = {},
      piles = [];
    const need = Math.ceil(CLAIMS.farmFood * rationsOf(st, members)) + f.fields.length * CROPS.barley.seed;
    let have = members.reduce((s, id) => s + (st.pawns[id].stake || 0), 0);
    for (const h of new Set(members.map((id) => st.pawns[id].household))) {
      if (have >= need) break;
      const hh = st.households[h],
        stay = hh.members.filter((m) => !members.includes(m));
      const keep = reserved(st, hh, 'grain') + bufferOf(st, hh.holder) * rationsOf(st, stay);
      const give = Math.min(need - have, Math.max(0, Math.floor(Stores.grainOf(hh) - keep)));
      if (give > 0) {
        Stores.take(st, hh, 'grain', give, 'provisions', grain, 'seedFirst');
        piles.push([h, give]);
        have += give;
      }
    }
    for (const id of members) {
      const n = Stores.take(st, st.pawns[id], 'grain', st.pawns[id].stake || 0, 'provisions', grain);
      if (n > 0 && st.pawns[id].household !== null) piles.push([st.pawns[id].household, n]);
    }
    return { n: have, grain, piles };
  }
  // The claimant, their spouse and their minor children living with either move in: a new household holds the farm, its house, fields and
  // meadows, with the grain of `provisions` and the firewood of a founders household; no cooked food is given (VB-1175, from VB-675: it
  // came from nothing), so it eats from the grain it brought until its first meal is cooked. The claim on the house and the
  // old family's birthright are spent.
  function moveIn(st, f) {
    if (!valid(st, f)) {
      ended(st, f);
      return;
    }
    const c = claimOn(st, f),
      holder = st.pawns[c.by],
      v = st.villages[f.village];
    const members = goesWith(st, holder.id);
    const years = Math.round((st.t - f.emptySince) / YEAR),
      { n, grain, piles } = provisions(st, f, members);
    issue(st, {
      actor: holder.id,
      verb: 'foundHousehold',
      target: f.id,
      args: { members, grain, piles },
      source: 'restoration',
    });
    const hh = st.households[f.household];
    emit(st, 'stepDone', { type: 'pawn', id: holder.id, plan: c.plan }); // mended: the plan is finished (sim/plans)
    f.condition = 1;
    f.condAt = st.t;
    f.emptySince = null;
    CL.clearClaims(st, f.house);
    st.demand = st.demand.filter((id) => !members.includes(id));
    personEvent(st, holder.id, 'moved', `Moved into ${f.name}, mended after ${years} years empty`, false); // recorded below
    log(
      st,
      `${fullName(holder)} moves into ${f.name} in ${v.name}, empty for ${years} years, with ${Math.round(n)} rations of grain.`,
      {
        kind: 'moved',
        pawn: holder.id,
        ...atHousehold(st, hh),
      },
    );
  }
  // claim(target): the actor claims the empty farm `target` and sets about restoring it. The right is the village's yes to an offer of
  // land (the land basis, its check landWhy by the claims custom), which the round settles (settleLand): no pawn claims by its own
  // command (VB-681)
  register('claim', {
    sources: ['round', 'debug'],
    check: (st, c) =>
      living(st, c.actor) ||
      (!st.farmsteads[c.target]
        ? `there is no farm ${c.target}`
        : !claimable(st, st.farmsteads[c.target])
          ? `farm ${c.target} cannot be claimed`
          : null),
    run: (st, c) => startClaim(st, st.farmsteads[c.target], c.actor),
  });
  // Asked once for the island: empty farms being restored, each by its claimant's household while the claim holds (sim/farmclaims).
  function claimWork(st, holder, at, c, post) {
    for (const [key, kind, owner, site, extra] of claimJobs(st)) post(key, site, extra, kind, owner);
  }
  // The job kinds (sim/kinds joins them into KINDS; a kind's fields are described there).
  const KINDS = {
    restore: {
      // an empty farm's house mended by its claimant (sim/farmclaims); its hours by the condition when claimed
      verb: 'Mending an empty farm',
      go: 'Going to mend an empty farm',
      name: 'Mend an empty farm',
      at: ['farm'],
      needs: [],
      gives: ['house'],
      label: 'Mending a farm',
      anim: 'mallet',
      hours: 20,
      hands: Infinity,
      type: 'wood',
      project: true,
      worked: workClaim,
      done: restored,
      available: claimWork,
    },
  };
  return {
    KINDS,
    claimWork,
    claimOn,
    birthright,
    birthrightOn,
    restoreHours,
    claimable,
    lettorOf,
    lets,
    startClaim,
    claimOf,
    claimants,
    claimFarms,
    claimableFarm,
    claimPrio,
    restored,
    lapsedFarmClaims,
    askLand,
    moveIn,
    barred,
  };
})();
