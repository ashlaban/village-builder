// @sys page/ui2conds: the condition alerts, one conditionAlert each (Kim, 12 Dec: one list), in the order the column took them; what
// a condition alert is, and the event alerts beside them, is page/ui2alerts' head

const ALERT_FROST_DAYS = 3; // game days before the earliest frost the warning shows
const ALERT_LAPSE_DAYS = 3; // game days before a Decision lapses that its alert turns a warning (Kim, 10 Dec)
// The household's rules that hold a task of the plan back for good (sim/controller HOLDS), warned of; the others lift by waiting (the
// thaw, the seed, timber on its way home, the woodpile's goal met, the next planning day).
const ALERT_HOLDS = ['window', 'wood', 'stone'];
// The settler's agenda for the plan P as it stands (Sim.agenda, the plan laid end to end at its own estimate): read once for each moment
// and plan, not at each of the frame's several reads of the alerts.
const agendaSeen = { at: -1, sig: '', st: null, A: null };
function agendaFor(P) {
  const sig = P.tasks.map((t) => `${t.kind}:${t.site}:${t.key}`).join(',');
  if (agendaSeen.at !== st.t || agendaSeen.sig !== sig || agendaSeen.st !== st)
    Object.assign(agendaSeen, { at: st.t, sig, st, A: agendaNow() });
  return agendaSeen.A;
}
// The ails of the house (page/ui2land AILS, by their icon) that are alerts too: hunger and lack of sleep (Kim, 10 Dec); the cold is the
// fire's alert.
const ALERT_AILS = ['hunger', 'tired'];
// A crop out on a field of the farm: sown, growing, ripe or in stooks.
const ALERT_OUT = ['sown', 'growing', 'ripe', 'stooks'];
// Whether the plan has all the work of `chain` at tile: its task, or a field's parts with nothing left outside them (sim/parts).
const alertPlanned = (chain, tile) => {
  const P = planNow(),
    t = P && P.tasks.find((x) => x.kind === chain && x.site === tile);
  return !!t && (t.part === undefined || VB['sim/parts'].freeAt(st, playedHouse().hh.id, chain, tile) < 1);
};

// The household a landlord's Decision is about, its lease run out or its rent unpaid, or null for any other kind
const decTenant = (d) =>
  d.key === 'renewLease' || d.key === 'endLease'
    ? (VB['sim/ownership'].titles(st).get(d.args.key)?.user.id ?? null)
    : d.key === 'forgiveRent'
      ? (st.obligations?.[d.args.rent]?.debtor.id ?? null)
      : null;
// Where a ready Decision is taken: a move at the new home, a grant at the torp (Kim, 2 Jan 2027), a portion at the child, a tenant's lease or
// rent at its row in the Debts and obligations tab (Kim, 1 Jan 2027), a trading party in the farm's Trade tab, any other in the list
function decGo(d) {
  const plan = d.key === 'grant' ? torpPlans(playedHouse().hh).find((p) => p.id === d.args.plan) : null,
    tile = d.key === 'move' ? VB['sim/moving'].houseOf(st, d.args) : plan ? torpHouse(plan) : null,
    tenant = decTenant(d);
  if (d.key === 'endow') return { kid: d.args.to, act: kidKey('endow', d.args.to) }; // a portion: the child's own panel
  if (tenant !== null) return { debts: true, owes: tenant };
  if (PARTY_DECS[d.key]) return { party: decId(d) }; // a trading party: the farm's Trade tab (Kim, 2 Jan 2027)
  return tile === null ? { dec: decId(d) } : { tile, chain: null, low: true };
}
// What is told of ready Decisions ds of one kind: for a tenant what has happened, else what may be decided
function decLine(ds) {
  const more = ds.length > 1 ? ` (${ds.length})` : '',
    tenant = decTenant(ds[0]);
  if (tenant === null) return `Ready: ${ds.length > 1 ? `${ds[0].label}${more}` : ds[0].title || ds[0].label}`;
  const h = st.households[tenant],
    who = h.holder === null ? 'A tenant' : Sim.fullName(st.pawns[h.holder]);
  return ds[0].key === 'forgiveRent'
    ? `${who} owes you ${fmtRations(VB['sim/obligations'].left(st.obligations[ds[0].args.rent]))} grain of rent${more}`
    : `The lease of ${who} has run out${more}`;
}
// info: a Decision ready and not yet seen, one an alert (Kim, 10 Dec: one look at the list clears them all; no pause), its tap opening
// the place it is taken (decGo); a warning in the last ALERT_LAPSE_DAYS before it lapses (a portion). One a kind: a kind ready for several
// (ask for the hand of three) is one entry, its count beside it. A lease run out is told once, though it may be renewed or ended.
conditionAlert('dec', {
  each: true,
  check: () => {
    if (played() < 0) return null;
    const byKind = new Map();
    for (const d of decisionsNow(played()))
      if (d.band === 'ready' && d.key !== 'endLease' && !ui.decSeen.has(decId(d)))
        byKind.set(d.key, [...(byKind.get(d.key) || []), d]);
    return [...byKind.values()];
  },
  key: (ds) => ds[0].key,
  look: (ds) => ({
    level: ds.some((d) => Number.isFinite(d.lapses) && d.lapses - st.t <= ALERT_LAPSE_DAYS * Sim.DAY)
      ? 'warning'
      : 'info',
    icon: decIcon(ds[0].icon),
    n: ds.length > 1 ? String(ds.length) : '',
    line: decLine(ds),
    go: decGo(ds[0]),
  }),
});
// The buildings of household hh worn below their mending that its plan does not see to, the worst first (sim/facilities wornOf)
const wornNow = (hh) => (hh ? VB['sim/facilities'].wornOf(st, VB['sim/jobs'].suggestedTo(st, hh.id)) : []);
// Their mending on the ring of tile i, for the head who plans: a suggestion is open to nobody, so it is no work of the tile until a tap
// puts it into the plan.
const mendActs = (hh, i) => {
  const W = planNow() ? wornNow(hh).filter((x) => x.tile === i) : [];
  // several stand under Upkeep, each by its building's icon and name; one alone says what it does
  return W.map((x) =>
    act(
      { hud: 'planadd', target: x.key },
      W.length > 1 ? ladderOf(x.kind).icon() : actIcon('build'),
      W.length > 1 ? cap(x.name) : `Mend ${x.name}`,
      {
        group: 'work',
        say: `Mend the ${x.name}, ${Math.round(x.condition * 100)}% sound: add to the plan`,
        plan: true,
      },
    ),
  );
};
// The other work the played head's household is suggested, on the ring of the tile it is done at (the grinding on the house's), nobody's
// until a tap plans it (Kim, 28 Dec 2026). Left out is what has an act of its own there: mending
// (mendActs), the trips and the brewing (page/ui2wood TRIPS), the felling, and the slaughter (page/ui2cull).
const IDEA_OWN = new Set(['mendfacility', 'slaughter', 'wood', 'firewood']);
const ideaActs = (hh, i) => {
  if (!planNow() || hh.holder !== played()) return [];
  const byName = new Map(); // one of a kind
  for (const j of VB['sim/jobs'].suggestedTo(st, hh.id))
    if (j.site === i && !IDEA_OWN.has(j.kind) && !TRIPS[j.kind] && !byName.has(jobName(j.kind, j.key)))
      byName.set(jobName(j.kind, j.key), j);
  return [...byName].map(([name, j]) =>
    act({ hud: 'planadd', target: j.key }, actIcon(KIND_ICON[j.kind] || 'hoe'), name, {
      group: GROUP_OF_TYPE[Sim.KINDS[j.kind].type] || 'more',
      say: `${name}: add to the plan`,
      plan: true,
      recipe: actRecipe(j.kind, {}, j.hours ?? Sim.KINDS[j.kind].hours, tripLegs(i, givesLoad(j.kind) ? 1 : 0)),
    }),
  );
};
// warning: an outbuilding or a workshop of the farm worn below its mending, which nothing in the plan sees to (Kim, 28 Dec 2026: planning
// by hand, nothing said so). Its fixes put the mending of each into the plan.
conditionAlert('worn', {
  level: 'warning',
  icon: actIcon('build'),
  check: (hh) => {
    const W = wornNow(hh);
    return W.length ? W : null;
  },
  look: (W) => ({
    n: alertCount(W),
    line: `The ${W[0].name} is worn, ${Math.round(W[0].condition * 100)}% sound${alertMore(W)}: mend it`,
    fix: W.map((x) => ({ tile: x.tile, hud: 'planadd', target: x.key })),
  }),
});
// info: an outbuilding or a workshop of the farm at the end of its life (its structure, which no mending gives back): it falls in soon.
conditionAlert('aged', {
  level: 'info',
  icon: actIcon('build') + actIcon('wait'),
  check: (hh, f) => {
    const O = f ? VB['sim/facilities'].oldOf(st, f) : [];
    return O.length ? O : null;
  },
  look: (O) => ({
    n: alertCount(O),
    line: `The ${O[0].name} is worn out by age${alertMore(O)}: it falls in within a year or so, and must then be built anew`,
    go: { tile: O[0].tile, chain: null },
  }),
});
// warning: a torp of the household roofed and empty, with no child of the head nor any landless couple of its villages to grant it to
// (Kim, 21 Dec 2026: an alert when one stands empty); its tap goes to the torp's house
conditionAlert('torp', {
  level: 'warning',
  icon: actIcon('home'),
  check: (hh) => {
    const E = hh ? VB['sim/torpgrant'].emptyTorps(st, hh) : [];
    return E.length ? E : null;
  },
  look: (E) => ({
    n: alertCount(E),
    line:
      E.length > 1
        ? `${E.length} torps stand empty: no one to grant them to`
        : 'A torp stands empty: no one to grant it to',
    go: { tile: E[0].house, chain: null },
  }),
});
// warning: a torp cleared for no one named (Kim, 28 Dec 2026), or whose one has moved elsewhere, is the head's: an unused house to let or
// to give away (Kim, 27 Dec 2026); its tap goes to the torp, whose panel has the act
conditionAlert('torpback', {
  level: 'warning',
  icon: actIcon('home'),
  check: (hh) => {
    if (!hh) return null;
    const { emptyTorps, unusedTorps } = VB['sim/torpgrant'],
      none = new Set(emptyTorps(st, hh).map((x) => x.plan)),
      U = unusedTorps(st, hh).filter((x) => !none.has(x.plan));
    return U.length ? U : null;
  },
  look: (U) => {
    const take = decisionsNow(played()).some(
        (d) => d.key === 'grant' && d.band === 'ready' && U.some((x) => x.plan === d.args.plan),
      ),
      what =
        U.length > 1
          ? `${U.length} houses you built stand unused`
          : U[0].was === null
            ? 'The farmstead you built stands unused'
            : `The house built for ${st.pawns[U[0].was].given} stands unused`;
    return {
      n: alertCount(U),
      line: what + (take ? ': let it or give it away' : '. No couple without a farm is here to take it yet'),
      go: { tile: U[0].house, chain: null },
    };
  },
});
// info: a torp of the household finished and empty that a child of the head may take, now or once grown and wed (Kim, 27 Dec 2026); its
// tap goes to the torp, whose panel once open ends the alert (the grant, once it may be made, is told as a Decision)
conditionAlert('torpdone', {
  level: 'info',
  icon: goodIcon('torp'),
  check: (hh) => {
    if (!hh) return null;
    const { emptyTorps, unusedTorps } = VB['sim/torpgrant'],
      none = new Set([...emptyTorps(st, hh), ...unusedTorps(st, hh)].map((x) => x.plan)),
      T = torpPlans(hh).filter(
        (p) => p.granted === undefined && torpDone(p) && !none.has(p.id) && !ui.torpSeen.has(p.id),
      );
    return T.length ? T : null;
  },
  look: (T) => ({
    n: alertCount(T),
    line: T.length > 1 ? `${T.length} new farms stand finished and empty` : 'A new farm stands finished and empty',
    go: { tile: torpHouse(T[0]), chain: null },
  }),
});
// info: a child at home has turned 14 with no farm of its own nor one under way (Kim, 27 Dec 2026: told, so that one can stand ready when it
// comes of age); its button opens the build mode's New farm site for that child, which ends the alert
conditionAlert('torpkid', {
  level: 'info',
  icon: actIcon('build'),
  each: true,
  check: (hh) =>
    hh && hh.holder === played()
      ? kidsHome(hh.holder).filter(
          (k) => st.pawns[k].age >= AGES_OF().youth && !ui.torpSeen.has(`kid${k}`) && kidSiteWhy(hh, k) === null,
        )
      : null,
  key: (k) => String(k),
  look: (k) => ({
    line: `${st.pawns[k].given} is ${Math.floor(st.pawns[k].age)} and has no farm waiting`,
    go: { site: k },
  }),
});
// (the line's news, the played pawn's death and its successor, is the life events' succession badge: page/ui2life)
// info: fields ripe for harvest; the fix each ripe field's harvest not yet in the plan
conditionAlert('ripe', {
  level: 'info',
  check: (hh, f) => {
    const ripe = f.fields.filter((fd) => fd.stage === 'ripe');
    if (!ripe.length) return null;
    const open = ripe.filter((fd) => !alertPlanned('harvest', fd.tile));
    return { ripe, open, first: open[0] || ripe[0] };
  },
  look: ({ ripe, open, first }) => ({
    icon: u2CropIcon(first.crop),
    n: String(ripe.length),
    line: `${plural(ripe.length, 'field')} ripe for harvest`,
    go: { tile: first.tile, chain: open.length ? 'harvest' : null },
    fix: open.map((fd) => chainFix(fd.tile, 'harvest')),
  }),
});
// ---- what the head looks after as bonde: the Projects panel's rows (page/ui2projrole), one verdict for both (sim/projectroles needsOf) ----
// Kim, 28 Dec 2026: "The active alerts are not the most pressing ones, sync these with the project plan farmer role." A red row is a
// problem, a tight one a warning, and each alert's button opens its row. Null for a farm not built yet, and for a household planned
// automatically, whose panel has no such rows: its alerts go by the stores' own reckoning.
const NEED_LEVEL = { tight: 'warning', red: 'problem' };
function bondeNow(f) {
  const v = f && !campOf(f) ? Sim.projectsView(st, played()) : null;
  return v && v.byHand ? v : null;
}
// too few fields for the food its people eat in a year, those planned counted
conditionAlert('fields', {
  icon: actIcon('hoe'),
  check: (hh, f) => {
    const v = bondeNow(f);
    return v && v.needs.fields !== 'ok' ? { F: v.roles.fields, level: NEED_LEVEL[v.needs.fields] } : null;
  },
  look: ({ F, level }) => {
    const need = F.need - F.other,
      more = Math.ceil((need - F.has) / F.each);
    return {
      level,
      n: String(more),
      line:
        `${F.next ? 'Next year’s' : 'This year’s'} fields give ${Math.round(F.has)} of the ${Math.round(need)} meals needed: ${more} more to sow, ` +
        `${laneDate(F.when.open)} to ${laneDate(F.when.close)}`,
      go: { proj: 'fields' },
    };
  },
});
// the fire (sim fireView, the stores' verdict): problem when the house went cold or no firewood is left, warning when the fuel falls
// short of the year (Kim: when the system warns for firewood); the fix the first act that mends it (page/ui2wood fireView's mend):
// Cut firewood at the house, or Fell at the nearest wood. Planned by hand it goes by the bonde's firewood row, and the wood to fell in is
// chosen from there, among all that will do (Kim, 28 Dec 2026: the mark on the nearest wood seemed the neighbour's)
conditionAlert('fire', {
  icon: goodIcon('wood'),
  check: (hh, f) => {
    const F = Sim.fireView ? Sim.fireView(st, st.player.pawn) : null;
    if (!F || campOf(f)) return null;
    const v = bondeNow(f),
      need = v ? NEED_LEVEL[v.needs.fuel] : F.short && 'warning';
    if (!(F.cold || F.wood < 1 || need)) return null;
    const k = F.mend[0] || (F.cuttable > 0 ? 'firewood' : 'fell'),
      planned = !!F.planned[k],
      near = k === 'fell' && !v ? woodNear(f) : null,
      fix = planned
        ? undefined
        : k === 'firewood'
          ? { tile: f.house, hud: 'cutwood' }
          : near && near.tile >= 0
            ? { tile: near.tile, hud: 'fell' }
            : undefined;
    return { F, k, planned, fix, house: f.house, need, out: v && v.goods.fuel.out };
  },
  look: ({ F, k, planned, fix, house, need, out }) => ({
    level: F.cold || F.wood < 1 ? 'problem' : need,
    line:
      `${F.cold ? 'The house went cold' : out && F.wood >= 1 ? `Firewood lasts to ${laneDate(out)}` : fireTitle(F)}: ` +
      (planned
        ? `${k === 'fell' ? 'felling' : 'cutting firewood'} is in the plan`
        : k === 'firewood'
          ? 'cut firewood at the house'
          : 'fell timber in the wood'),
    go: out === null ? { tile: fix ? fix.tile : house, chain: null } : { proj: 'fuel' },
    fix,
  }),
});
// warning: the frost may come within a few days, and a crop is still out; the fix each ripe or stooked field whose harvest is not yet
// in the plan: what the player can still save (a growing crop cannot be brought in)
conditionAlert('frost', {
  level: 'warning',
  icon: goodIcon('cold'),
  check: (hh, f) => {
    const c = Sim.cal(st.t);
    if (c.season !== 2 || VB['sim/weather'].frostSeen(st) !== null) return null;
    const out = f.fields.filter((fd) => ALERT_OUT.includes(fd.stage)),
      n = frostEarliest() - c.doy;
    if (!out.length || n > ALERT_FROST_DAYS) return null;
    const open = out.filter(
      (fd) => (fd.stage === 'ripe' || fd.stage === 'stooks') && !alertPlanned('harvest', fd.tile),
    );
    return { out, open, n };
  },
  look: ({ out, open, n }) => ({
    n: n > 0 ? String(n) : '!',
    line:
      (n > 0 ? `Frost may come in ${fmtDays(n)}` : 'Frost may come any day') +
      `: ${plural(out.length, 'field')} still out`,
    go: open.length ? { tile: open[0].tile, chain: 'harvest' } : { tile: out[0].tile, chain: null },
    fix: open.map((fd) => chainFix(fd.tile, 'harvest')),
  }),
});
// warning: a window of the crops that presses with nothing in the plan for it (Sim.planGaps, as the land's gap pins): sow or make hay
// before it shuts (the harvest's are the ripe and frost alerts'); the fix that tile's act of the goal (Kim, 2 Dec: the warnings guide
// the player for the crops as well)
conditionAlert('gap', {
  level: 'warning',
  check: () => {
    const gaps = planGapsShown().filter((g) => ['plant', 'hay'].includes(g.goal));
    return gaps.length ? { gaps, g: gaps.reduce((a, b) => (b.days < a.days ? b : a)) } : null;
  },
  look: ({ gaps, g }) => ({
    icon: TILE_CHAINS[g.goal].icon(),
    n: String(g.days), // plain text: the column escapes n (fmtDays 'icon' is markup)
    line:
      `${cap({ plant: 'sow', hay: 'make hay' }[g.goal])} before ${g.deadline.what}: ${fmtDays(g.days)} left, and nothing in the plan` +
      (gaps.length > 1 ? ` (${plural(gaps.length, 'place')})` : ''),
    go: { tile: g.tile, chain: g.goal },
    fix: gaps.map((x) => chainFix(x.tile, x.goal)),
  }),
});
// warning: loads or a cart of the household lying out while the frost takes a share of them each day, or may come within a few days
// (the playtest of 2 Dec: timber left in the woods was lost to the frost in winter, unwarned). The fix: the work that fetches a load
// home, on each tile where some lies that is not in the plan yet (sim/carryhome); one in the plan needs no fix (the playtest of 2 Dec: Show
// went to a load with no act, and the fetching sat in Upkeep unmarked)
conditionAlert('lying', {
  level: 'warning',
  icon: goodIcon('cold') + actIcon('sack'),
  check: (hh) => {
    const c = Sim.cal(st.t),
      seen = VB['sim/weather'].frostSeen(st) !== null,
      n = frostEarliest() - c.doy;
    if (!seen && !(c.season === 2 && n <= ALERT_FROST_DAYS)) return null;
    const out = (VB['sim/lying'].ownedPiles(st, { type: 'household', id: hh.id }) || []).filter((l) => l.n > 0);
    if (!out.length) return null;
    const L = VB['sim/lying'],
      tasks = (planNow() || { tasks: [] }).tasks,
      kindsAt = (i) => L.fetchable(st, { type: 'household', id: hh.id }, i).map((k) => L.BRING[k]),
      tiles = [...new Set(out.map((l) => l.tile))].filter((i) => kindsAt(i).length),
      // in the plan: the tile's own carrying, the farmstead's move, or a fetching of every load of each kind there
      seenTo = (i) =>
        alertPlanned('carryhome', i) ||
        tasks.some((t) => t.kind === 'farmstead') ||
        kindsAt(i).every((k) => tasks.some((t) => t.kind === k)),
      planned = tiles.filter(seenTo),
      open = tiles.filter((i) => !planned.includes(i));
    return { out, seen, planned, open };
  },
  look: ({ out, seen, planned, open }) => ({
    n: String(out.length),
    line:
      `${plural(out.length, 'load')} lying out ${seen ? 'spoil a little each day in the frost' : 'may be lost to the frost'}` +
      (planned.length && !open.length ? ': fetching is in the plan' : ''),
    go: { tile: out[0].tile, chain: null },
    fix: open.map((i) => chainFix(i, 'carryhome')),
  }),
});
// warning: a task of the plan held back by a household rule that will not lift by waiting (sim/controller HOLDS: the sowing
// window's hours left, no wood or stone in reach); the playtest of 10 Dec: a second field cleared and broken was held by
// "the household's hands till 1 field", its task left the plan at the window's close, and nothing on the screen had said so
conditionAlert('held', {
  level: 'warning',
  check: () => {
    const P = planNow(),
      held = P
        ? P.tasks.filter((t) => t.waits && t.waits.why === 'unposted' && ALERT_HOLDS.includes(t.waits.rule))
        : [];
    return held.length ? held : null;
  },
  look: (held) => {
    const t = held[0],
      C = TILE_CHAINS[t.kind];
    return {
      icon: (C ? C.icon() : '') + actIcon('no'),
      n: alertCount(held),
      line: `${C ? C.name : cap(t.kind)} is held: ${plainWords(t.waits.text)}` + alertMore(held),
      go: Number.isInteger(t.site) && t.site >= 0 ? { tile: t.site, chain: null } : undefined,
    };
  },
});
// warning: a task of the plan the settler's own estimate finishes after its window's deadline (Kim, 10 Dec: a warning, no reordering of
// its own; the playtest of 10 Dec: Plant tasks queued behind a 13-day cottage would have missed the sowing unwarned). One entry for
// them all, the first first; Jump to its tile, where its pin is.
conditionAlert('late', {
  level: 'warning',
  check: () => {
    const P = planNow(),
      A = P && P.tasks.length ? agendaFor(P) : null;
    if (!A) return null;
    const late = P.tasks
      .map((t) => ({ t, e: taskEntry(A, t) }))
      .filter(
        (x) =>
          x.e &&
          (x.e.deadline || (x.e.then && x.e.then.deadline)) &&
          entryVerdict(x.e) === 'late' &&
          !(x.t.waits && x.t.waits.why === 'unposted'),
      );
    return late.length ? { late, first: P.tasks.indexOf(late[0].t) === 0 } : null;
  },
  look: ({ late, first }) => {
    const { t, e } = late[0],
      C = TILE_CHAINS[t.kind],
      d = (e.then && e.then.deadline) || e.deadline;
    return {
      icon: taskIcon(t) + actIcon('wait'),
      n: alertCount(late),
      // first in the plan, there is no earlier place (the playtest of 11 Dec: "move it earlier" on the first task)
      line:
        `${C ? C.name : cap(t.kind)} will miss ${d.what || 'its deadline'} ` +
        (first ? 'even first in the plan' : 'at this place in the plan') +
        alertMore(late) +
        (first ? '' : ': drag it earlier'),
      go: Number.isInteger(t.site) && t.site >= 0 ? { tile: t.site, chain: null } : undefined,
    };
  },
});
// warning: hunger or lack of sleep wore down the settler's health at the last day's reckoning (Kim, 10 Dec: as alerts; the playtest of
// 10 Dec saw them only as words at the house, "all year"); the house's own ail icons and words (page/ui2land AILS). Each leads to its
// fix: lack of sleep to the plan's sleep card; hunger to the house.
conditionAlert('ail', {
  level: 'warning',
  each: true,
  check: (hh, f) =>
    ailsNow()
      .filter(([icon]) => ALERT_AILS.includes(icon))
      .map(([icon, words]) => ({
        icon,
        base: plainWords(words).replace('its health', 'health').replace(/\.+$/, ''),
        house: f.house,
      })),
  key: (x) => x.icon,
  look: ({ icon, base, house }) => ({
    icon: goodIcon(icon),
    line: base,
    go:
      icon === 'tired'
        ? { pc: 'sleep', icon: actIcon('idle'), label: 'Sleep', say: 'The sleeping hours' }
        : { tile: house, chain: null },
  }),
});
// the stores (the head's reckoning, Sim.supplyOutlook, as the stores panel's chips): a problem when a store is empty while it is
// needed now, a warning when even with the plan it runs short (the playtest of 11 Dec: hay at half a season had no warning till 0);
// firewood is the fire's alert. The playtest of 11 Dec: the year-2 hay ran out over the winter with nothing in the column. Jump to the
// house, whose stores mark unfolds the reckoning.
conditionAlert('store', {
  each: true,
  check: () => {
    const { hh, f } = playedHouse(),
      O = hh && f ? Sim.supplyOutlook(st, hh.id) : null;
    if (!O || campOf(f)) return [];
    const v = bondeNow(f);
    return (
      STORE_GOODS.filter(({ k }) => k !== 'fuel' && O[k] && O[k].state !== 'none')
        .map((g) => ({ ...g, O, house: f.house, empty: O[g.k].parts.store <= 0 && (O[g.k].parts.need[0] || 0) > 0 }))
        .filter((x) => x.empty || x.O[x.k].state !== 'safe')
        // hay short: cull what cannot make it through the winter (Kim, 12 Dec 2026: an important mechanic; cull any time, the warning
        // before the winter): the Cull act on the house's ring is its fix, and its button opens the cull's panel (page/ui2cull)
        .map((x) => ({ ...x, cull: x.k === 'hay' && cullable(hh), need: x.k === 'hay' && v ? v.needs.hay : null }))
    );
  },
  key: (x) => x.k,
  look: ({ empty, name, icon, O, k, house, cull, need }) => ({
    level: empty ? 'problem' : NEED_LEVEL[need] || NEED_LEVEL[Sim.standOf(O[k], O.season)] || 'warning',
    icon: goodIcon(icon),
    n: empty ? '0' : '!',
    line: empty
      ? `${name}: none left in store, and it is needed now`
      : `${name} ${lastsWords(O, k)}, even with the plan${cull ? ': cull what the hay cannot carry' : ''}`,
    go: cull ? { tile: house, cull: true } : need ? { proj: 'hay' } : { tile: house, chain: null },
    ...(cull ? { fix: { tile: house, hud: 'cull' } } : {}),
  }),
});
// what the household owes and must pay itself (sim/paying: nothing is paid for a played head; Kim, 24 Dec 2026), one entry for all, the
// most pressing first: a problem once a loan or a rent is defaulted (it may be pressed at the meeting), a warning when one is overdue or
// due within ALERT_DEBT_DAYS; a share or a wage, owed from the reckoning with no day to miss, an info while something of it can be paid.
// Its button opens the Debts and obligations tab; dismissed, it is back when a debt more is due or one gets worse.
const ALERT_DEBT_DAYS = 4;
const DEBT_LEVEL = { info: 0, warning: 1, problem: 2 };
function debtLevel(x) {
  if (x.status === 'defaulted') return 'problem';
  if (x.kind === 'share' || x.kind === 'wage') return x.pay > 0 || x.animals.length ? 'info' : null;
  return x.status === 'overdue' || x.due - st.t <= ALERT_DEBT_DAYS * Sim.DAY ? 'warning' : null;
}
conditionAlert('debt', {
  icon: actIcon('scales'),
  dismissable: true,
  check: (hh) => {
    const due = Sim.debtsOf(st, hh)
      .filter((x) => x.payable)
      .map((x) => ({ x, level: debtLevel(x) }))
      .filter((d) => d.level !== null)
      .sort((a, b) => DEBT_LEVEL[b.level] - DEBT_LEVEL[a.level] || (a.x.due ?? 0) - (b.x.due ?? 0));
    return due.length ? due : null;
  },
  key: (due) => due.map((d) => `${d.x.id}${d.level[0]}`).join('.'),
  look: (due) => {
    const { x, level } = due[0],
      when =
        level === 'info'
          ? 'is owed'
          : x.status === 'defaulted'
            ? 'is unpaid after two harvests'
            : x.status === 'overdue'
              ? 'is overdue'
              : `is due in ${fmtDays(Math.max(1, Math.ceil((x.due - st.t) / Sim.DAY)))}`;
    return {
      level,
      n: alertCount(due),
      line: `${debtName(x)} to ${x.with} ${when}${alertMore(due)}`,
      go: { debts: true },
    };
  },
});
// info: a gathering of the played pawn's village is on, or the fair (Kim, 6 Dec: the notice as it begins), the newest; dismissable, by
// the gathering's id. Its act unfolds the gathering's panel at its mark (page/ui2occ), the map centred on it as Jump does. A condition,
// not an event: it shows while the gathering is on (and no longer: its panel would be gone).
conditionAlert('occ', {
  level: 'info',
  dismissable: true,
  check: () => {
    const me = played(),
      v = me >= 0 ? Sim.settlementIdOf(st, st.pawns[me]) : null;
    return (
      occOn()
        .filter((x) => x.kind === 'gathering' || x.village === v)
        .sort((a, b) => b.start - a.start)[0] || null
    );
  },
  key: (o) => String(o.id),
  look: (o) => ({
    icon: occasionIcon(o.kind),
    n: '',
    line: `${occTitle(o)} has begun`,
    go: { tile: loc(o.x, o.y, [0, 0]), chain: null, occ: o.id },
  }),
});
