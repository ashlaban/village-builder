// @sys page/ui2alerts: the alerts at three levels, info, warning, problem (Kim, 2 Dec), in the column at the left edge (Kim, 6 Dec)
// ======== alerts in the top bar (Kim, 2 Dec: the playtest's barley taken by the frost with no word before) ========
// One general system, its first rules the grain's: each rule reads the played farm and gives an alert or null:
// {k (its key, the slot ui.yinfo opens it by), level (0 info, 1 warning, 2 problem), icon, n (a number or a mark beside it), line (its
// words, behind a tap), go ({tile, chain?}: where the act is; with a chain, the tile's card opens with that chain first), fix ({tile, hud,
// chain?}, a list of them, or absent: the act on that tile's ring that mends it, by its data-hud and chain; Kim, 2 Dec: the same level is
// marked on the act, on its group and on the tile, so that the player is led to the button that fixes it, for the fire and the crops)}.
// Info: fields ripe for harvest. Warning: the frost a few days off, with a crop still out. Problem: a crop lost.
// A rule is plain page code over what the player may know: the frost's earliest day (sim/weather WEATHER, never this year's drawn day,
// which nobody knows before it falls) and the frost once seen (frostSeen).
const ALERT_FROST_DAYS = 3; // game days before the earliest frost the warning shows
// How long an event stays in the column: 5 real minutes of running play (Kim, 6 Dec: to begin with; a tuning value), or until dismissed.
// A warning or a problem stays while its rule holds.
const ALERT_SHOW = 5 * 60 * 1000;
const ALERT_LAPSE_DAYS = 3; // game days before a Decision lapses that its alert turns a warning (Kim, 10 Dec)
// The farm's latest crop lost to the frost: the record read from where it was last read to its end, never again from its start.
/** @type {{st: object | null, at: number, farm: number, ev: any}} */
const lostSeen = { st: null, at: 0, farm: -1, ev: null };
/** @param {{id: number}} f */
function lostFrost(f) {
  if (lostSeen.st !== st || lostSeen.farm !== f.id || lostSeen.at > st.record.length)
    Object.assign(lostSeen, { st, farm: f.id, at: Math.max(0, st.record.length - 500), ev: null });
  for (; lostSeen.at < st.record.length; lostSeen.at++) {
    const ev = st.record[lostSeen.at];
    if (ev && ev.kind === 'frost' && ev.farm === f.id) lostSeen.ev = ev;
  }
  return lostSeen.ev;
}
const ALERT_LEVEL = ['info', 'warning', 'problem'];
// Whether household hh's food is in sheaves: sheaves held and less than three days' rations of food it can eat (threshed grain above the
// seed kept, flour, meals); then the thresh suggested to its plan ({key}) or already planned ({planned}), else null.
function inSheaves(hh) {
  if (!hh) return null;
  const sheaves = (hh.unthreshed || []).reduce((t, x) => t + (+x || 0), 0),
    eat = Math.max(0, Sim.grainOf(hh) - Sim.seedReserve(st, hh)) + (hh.flour || 0) + (hh.meals || 0),
    need = VB['sim/hunger'].dailyNeed(st, hh);
  if (!(sheaves > 0) || eat >= 3 * need) return null;
  const P = planNow(),
    planned = !!P && P.tasks.some((t) => t.kind === 'thresh' || (t.key && t.key.startsWith('thresh:'))),
    chore = !!P && P.routine.some((r) => r.kind === 'thresh'), // a daily chore (Kim, 11 Dec: on in a new hand plan)
    j = laneSuggested().find((x) => x.kind === 'thresh');
  return { planned, chore, key: planned || chore || !j ? null : j.key };
}
// The household's rules that hold a task of the plan back for good (sim/controller HOLDS), warned of; the others lift by waiting (the
// thaw, the seed, timber on its way home, the woodpile's goal met, the next planning day).
const ALERT_HOLDS = ['window', 'wood', 'stone'];
// The settler's agenda for the plan P as it stands (Sim.agenda, the plan laid end to end at its own estimate): read once for each moment
// and plan, not at each of the frame's several reads of the alerts.
const agendaSeen = { at: -1, sig: '', st: null, A: null };
function agendaFor(P) {
  const sig = P.tasks.map((t) => `${t.kind}:${t.site}:${t.key}`).join(',');
  if (agendaSeen.at !== st.t || agendaSeen.sig !== sig || agendaSeen.st !== st)
    Object.assign(agendaSeen, { at: st.t, sig, st, A: Sim.agenda(st, st.player.pawn) });
  return agendaSeen.A;
}
// The ails of the house (page/ui2land AILS, by their icon) that are alerts too: hunger and lack of sleep (Kim, 10 Dec); the cold is the
// fire's alert, water the routine's.
const ALERT_AILS = ['hunger', 'mood'];
// The earliest day the year's first frost may come, as a day of the year: the draw's first autumn day on this world's climate.
function frostEarliest() {
  const W = VB['sim/weather'].WEATHER,
    d = W.frostFrom + VB['sim/climate'].shiftOf(w).frost;
  return 2 * Sim.SEASON_DAYS + Math.max(0, Math.min(Sim.SEASON_DAYS - 1, d));
}
// A crop out on a field of the farm: sown, growing, ripe or in stooks.
const ALERT_OUT = ['sown', 'growing', 'ripe', 'stooks'];
// The plan's task of `chain` at tile, if any.
const alertPlanned = (chain, tile) => {
  const P = planNow();
  return !!P && P.tasks.some((t) => t.kind === chain && t.site === tile);
};
/** @typedef {{k: string, level: number, icon: string, n: string, line: string, event?: boolean, go?: any, fix?: any, life?: any,
 *   at?: number}} Alert */
/** @type {((hh: object, f: any) => Alert | Alert[] | null)[]} the rules, in no order: the bar sorts by level */
const ALERT_RULES = [
  // info: a Decision ready and not yet seen, one an alert (Kim, 10 Dec: one look at the list clears them all; no pause), its tap opening
  // the list at its row; a warning in the last ALERT_LAPSE_DAYS before it lapses (a portion). One a kind: a kind ready for several
  // (ask for the hand of three) is one entry, its count beside it. Gives a list: each is its own entry.
  () => {
    if (played() < 0) return null;
    const byKind = new Map();
    for (const d of Sim.choices(st, played()))
      if (d.band === 'ready' && !ui.decSeen.has(decId(d))) byKind.set(d.key, [...(byKind.get(d.key) || []), d]);
    return [...byKind.values()].map((ds) => ({
      k: `dec-${ds[0].key}`,
      level: ds.some((d) => Number.isFinite(d.lapses) && d.lapses - st.t <= ALERT_LAPSE_DAYS * Sim.DAY) ? 1 : 0,
      icon: decIcon(ds[0].icon),
      n: ds.length > 1 ? String(ds.length) : '',
      line: `Ready: ${ds.length > 1 ? `${ds[0].label} (${ds.length})` : ds[0].title || ds[0].label}`,
      go: { dec: decId(ds[0]) },
    }));
  },
  // (the line's news, the played pawn's death and its successor, is the life events' succession badge: page/ui2life)
  // info: fields ripe for harvest
  (hh, f) => {
    const ripe = f.fields.filter((fd) => fd.stage === 'ripe');
    if (!ripe.length) return null;
    const open = ripe.find((fd) => !alertPlanned('harvest', fd.tile)) || ripe[0];
    return {
      k: 'ripe',
      level: 0,
      icon: u2CropIcon(open.crop),
      n: String(ripe.length),
      line: `${plural(ripe.length, 'field')} ripe for harvest`,
      go: { tile: open.tile, chain: alertPlanned('harvest', open.tile) ? null : 'harvest' },
      fix: ripe
        .filter((fd) => !alertPlanned('harvest', fd.tile))
        .map((fd) => ({ tile: fd.tile, hud: 'chain', chain: 'harvest' })),
    };
  },
  // the fire (sim fireView, the stores' verdict): problem when the house went cold or no firewood is left, warning when the fuel falls
  // short of the year (Kim: when the system warns for firewood); the fix the first act that mends it (page/ui2wood fireView's mend):
  // Cut firewood at the house, or Fell at the nearest wood
  (hh, f) => {
    const F = Sim.fireView ? Sim.fireView(st, st.player.pawn) : null;
    if (!F || campOf(f)) return null;
    const level = F.cold || F.wood < 1 ? 2 : F.short ? 1 : -1;
    if (level < 0) return null;
    const k = F.mend[0] || (F.cuttable > 0 ? 'firewood' : 'fell'),
      planned = !!F.planned[k],
      near = k === 'fell' ? woodNear(f) : null,
      fix = planned
        ? undefined
        : k === 'firewood'
          ? { tile: f.house, hud: 'cutwood' }
          : near && near.tile >= 0
            ? { tile: near.tile, hud: 'fell' }
            : undefined;
    return {
      k: 'fire',
      level,
      icon: goodIcon('wood'),
      n: '!',
      line:
        `${F.cold ? 'The house went cold' : fireTitle(F)}: ` +
        (planned
          ? `${k === 'fell' ? 'felling' : 'cutting firewood'} is in the plan`
          : k === 'firewood'
            ? 'cut firewood at the house'
            : 'fell timber in the wood'),
      go: fix ? { tile: fix.tile, chain: null } : { tile: f.house, chain: null },
      fix,
    };
  },
  // warning: the frost may come within a few days, and a crop is still out
  (hh, f) => {
    const c = Sim.cal(st.t);
    if (c.season !== 2 || VB['sim/weather'].frostSeen(st) !== null) return null;
    const out = f.fields.filter((fd) => ALERT_OUT.includes(fd.stage));
    if (!out.length) return null;
    const n = frostEarliest() - c.doy;
    if (n > ALERT_FROST_DAYS) return null;
    // ripe or in stooks with its harvest not yet in the plan: what the player can still save (a growing crop cannot be brought in)
    const open = out.filter(
      (fd) => (fd.stage === 'ripe' || fd.stage === 'stooks') && !alertPlanned('harvest', fd.tile),
    );
    return {
      fix: open.map((fd) => ({ tile: fd.tile, hud: 'chain', chain: 'harvest' })),
      k: 'frost',
      level: 1,
      icon: goodIcon('cold'),
      n: n > 0 ? String(n) : '!',
      line:
        (n > 0 ? `Frost may come in ${fmtDays(n)}` : 'Frost may come any day') +
        `: ${plural(out.length, 'field')} still out`,
      go: open.length ? { tile: open[0].tile, chain: 'harvest' } : { tile: out[0].tile, chain: null },
    };
  },
  // warning: a window of the crops that presses with nothing in the plan for it (Sim.planGaps, as the land's gap pins): sow or make hay
  // before it shuts (the harvest's are the ripe and frost alerts'); the fix that tile's act of the goal (Kim, 2 Dec: the warnings guide
  // the player for the crops as well)
  (hh, f) => {
    const gaps = planGapsShown().filter((g) => ['plant', 'hay'].includes(g.goal));
    if (!gaps.length) return null;
    const g = gaps.reduce((a, b) => (b.days < a.days ? b : a)),
      what = { plant: 'sow', hay: 'make hay' }[g.goal];
    return {
      k: 'gap',
      level: 1,
      icon: TILE_CHAINS[g.goal].icon(),
      n: String(g.days), // plain text: the column escapes n (fmtDays 'icon' is markup)
      line:
        `${cap(what)} before ${g.deadline.what}: ${fmtDays(g.days)} left, and nothing in the plan` +
        (gaps.length > 1 ? ` (${plural(gaps.length, 'place')})` : ''),
      go: { tile: g.tile, chain: g.goal },
      fix: gaps.map((x) => ({ tile: x.tile, hud: 'chain', chain: x.goal })),
    };
  },
  // warning: loads or a cart of the household lying out while the frost takes a share of them each day, or may come within a few days
  // (the playtest of 2 Dec: timber left in the woods was lost to the frost in winter, unwarned)
  (hh, f) => {
    const c = Sim.cal(st.t),
      seen = VB['sim/weather'].frostSeen(st) !== null,
      n = frostEarliest() - c.doy;
    if (!seen && !(c.season === 2 && n <= ALERT_FROST_DAYS)) return null;
    const out = (VB['sim/lying'].ownedPiles(st, { type: 'household', id: hh.id }) || []).filter((l) => l.n > 0);
    if (!out.length) return null;
    // the fix: the work that fetches a load home, where it is posted (a cart left standing, timber, grain, hay: page/ui2plan
    // MOVE_STEPS' kinds), at a tile where a load lies; fetching already in the plan needs no fix (the playtest of 2 Dec: Show went to a
    // load with no act, and the fetching sat in Upkeep unmarked)
    const tiles = new Set(out.map((l) => l.tile)),
      P = planNow(),
      fetch = Sim.opportunities(st, played()).filter(
        (o) => o.verb === 'work' && o.why === null && MOVE_STEPS[o.kind] && tiles.has(o.site),
      ),
      open = fetch.filter((o) => !(P && P.tasks.some((t) => t.key === o.target)));
    return {
      k: 'lying',
      level: 1,
      icon: goodIcon('cold') + actIcon('sack'),
      n: String(out.length),
      line:
        `${plural(out.length, 'load')} lying out ${seen ? 'spoil a little each day in the frost' : 'may be lost to the frost'}` +
        (fetch.length && !open.length ? ': fetching is in the plan' : ''),
      go: { tile: out[0].tile, chain: null },
      fix: open.map((o) => ({ tile: o.site, hud: 'planadd', target: o.target })),
    };
  },
  // warning: a task of the plan held back by a household rule that will not lift by waiting (sim/controller HOLDS: the sowing
  // window's hours left, no wood or stone in reach); the playtest of 10 Dec: a second field cleared and broken was held by
  // "the household's hands till 1 field", its task left the plan at the window's close, and nothing on the screen had said so
  () => {
    const P = planNow();
    if (!P) return null;
    const held = P.tasks.filter((t) => t.waits && t.waits.why === 'unposted' && ALERT_HOLDS.includes(t.waits.rule));
    if (!held.length) return null;
    const t = held[0],
      C = TILE_CHAINS[t.kind];
    return {
      k: 'held',
      level: 1,
      icon: (C ? C.icon() : '') + actIcon('no'),
      n: held.length > 1 ? String(held.length) : '!',
      line:
        `${C ? C.name : cap(t.kind)} is held: ${plainWords(t.waits.text)}` +
        (held.length > 1 ? ` (and ${held.length - 1} more)` : ''),
      go: Number.isInteger(t.site) && t.site >= 0 ? { tile: t.site, chain: null } : undefined,
    };
  },
  // warning: a task of the plan the settler's own estimate finishes after its window's deadline (Kim, 10 Dec: a warning, no reordering of
  // its own; the playtest of 10 Dec: Plant tasks queued behind a 13-day cottage would have missed the sowing unwarned). One entry for
  // them all, the first first; Jump to its tile, where its pin and its card (Earlier) are.
  () => {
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
    if (!late.length) return null;
    const { t, e } = late[0],
      C = TILE_CHAINS[t.kind],
      d = (e.then && e.then.deadline) || e.deadline;
    return {
      k: 'late',
      level: 1,
      icon: taskIcon(t) + actIcon('wait'),
      n: late.length > 1 ? String(late.length) : '!',
      // first in the plan, there is no earlier place (the playtest of 11 Dec: "move it earlier" on the first task, Earlier greyed out)
      line:
        `${C ? C.name : cap(t.kind)} will miss ${d.what || 'its deadline'} ` +
        (P.tasks.indexOf(t) === 0 ? 'even first in the plan' : 'at this place in the plan') +
        (late.length > 1 ? ` (and ${late.length - 1} more)` : '') +
        (P.tasks.indexOf(t) === 0 ? '' : ': move it earlier'),
      go: Number.isInteger(t.site) && t.site >= 0 ? { tile: t.site, chain: null } : undefined,
    };
  },
  // warning: hunger or lack of sleep wore down the settler's health at the last day's reckoning (Kim, 10 Dec: as alerts; the playtest of
  // 10 Dec saw them only as words at the house, "all year"); the house's own ail icons and words (page/ui2land AILS). Each leads to its
  // fix: lack of sleep to the plan's sleep card; hunger with the food in sheaves to threshing (the playtest of 11 Dec: hungry all year
  // with 466 rations of sheaves "in store" and no thresh in the plan), else to the house.
  (hh, f) =>
    ailsNow()
      .filter(([icon]) => ALERT_AILS.includes(icon))
      .map(([icon, words]) => {
        const base = plainWords(words).replace('its health', 'health').replace(/\.+$/, ''),
          sheaves = icon === 'hunger' ? inSheaves(hh) : null;
        return {
          k: `ail-${icon}`,
          level: 1,
          icon: goodIcon(icon),
          n: '!',
          line: sheaves
            ? `${base}: the food is in sheaves, ${sheaves.planned ? 'threshing is in the plan' : sheaves.chore ? 'threshing is a daily chore' : 'thresh them'}`
            : base,
          go:
            icon === 'mood'
              ? { pc: 'sleep', icon: actIcon('idle'), label: 'Sleep', say: 'The sleeping hours' }
              : sheaves && sheaves.chore && !sheaves.planned
                ? {
                    pc: 'r:thresh',
                    icon: actIcon(KIND_ICON.thresh || 'hoe'),
                    label: 'Thresh',
                    say: 'Threshing, a daily chore',
                  }
                : sheaves && sheaves.key
                  ? {
                      pc: `s:${sheaves.key}`,
                      icon: actIcon(KIND_ICON.thresh || 'hoe'),
                      label: 'Thresh',
                      say: 'Threshing, suggested',
                    }
                  : { tile: f.house, chain: null },
        };
      }),
  // the stores (the head's reckoning, Sim.supplyOutlook, as the stores panel's chips): a problem when a store is empty while it is
  // needed now, a warning when even with the plan it runs short (the playtest of 11 Dec: hay at half a season had no warning till 0); firewood is the
  // fire's alert. The playtest of 11 Dec: the year-2 hay ran out over the winter with nothing in the column. Jump to the house, whose
  // stores mark unfolds the reckoning.
  () => {
    const { hh, f } = playedHouse(),
      O = hh && f ? Sim.supplyOutlook(st, hh.id) : null;
    if (!O || campOf(f)) return [];
    return STORE_GOODS.filter(({ k }) => k !== 'fuel' && O[k] && O[k].state !== 'none').flatMap(({ k, icon, name }) => {
      const s = O[k],
        empty = s.parts.store <= 0 && (s.parts.need[0] || 0) > 0;
      if (!empty && s.state === 'safe') return [];
      // hay short: cull what cannot make it through the winter (Kim, 12 Dec 2026: an important mechanic), the slaughter the count marked
      // and the household's ways suggest; the playtest of 12 Dec: both hay alerts led to the house, which has no fix
      const cull = k === 'hay' ? laneSuggested().find((x) => x.kind === 'slaughter') : null;
      return [
        {
          k: `store-${k}`,
          level: empty ? 2 : 1,
          icon: goodIcon(icon),
          n: empty ? '0' : '!',
          line: empty
            ? `${name}: none left in store, and it is needed now`
            : `${name} ${lastsWords(O, k)}, even with the plan${cull ? ': cull what the hay cannot carry' : ''}`,
          go: cull
            ? {
                pc: `s:${cull.key}`,
                icon: actIcon(KIND_ICON.slaughter || 'hoe'),
                label: 'Cull',
                say: 'Slaughter, suggested',
              }
            : { tile: f.house, chain: null },
        },
      ];
    });
  },
  // info: a gathering of the played pawn's village has begun, or the fair (Kim, 6 Dec: the notice as it begins). An event, by the
  // gathering's id; its act unfolds the gathering's panel at its mark (page/ui2occ), the map centred on it as Jump does.
  () => {
    const me = played(),
      v = me >= 0 ? Sim.settlementIdOf(st, st.pawns[me]) : null,
      o = occOn()
        .filter((x) => x.kind === 'gathering' || x.village === v)
        .sort((a, b) => b.start - a.start)[0];
    if (!o) return null;
    return {
      k: `occ-${o.id}`,
      level: 0,
      event: true,
      icon: occasionIcon(o.kind),
      n: '',
      line: `${occTitle(o)} has begun`,
      go: { tile: loc(o.x, o.y, [0, 0]), chain: null, occ: o.id },
    };
  },
  // problem: a crop lost to the frost (the record's frost line, its words), or the played pawn's harvest ended with its crop not in. An
  // event: it shows ALERT_SHOW of running play, or until dismissed (Kim, 6 Dec); its key names the loss, so a later one shows anew.
  (hh, f) => {
    const ev = lostFrost(f);
    if (ev)
      return {
        k: `lost-${ev.t}`,
        level: 2,
        event: true,
        icon: goodIcon('cold'),
        n: '!',
        line: String(Sim.eventLine(st, ev)).replace(/\.$/, ''),
        go: Number.isInteger(ev.tile) ? { tile: ev.tile, chain: null } : null,
      };
    const P = Sim.planView(st, st.player.pawn),
      last = P && P.last; // the played pawn's harvest task ended with its crop not in
    if (last && last.kind === 'harvest' && last.which !== 'in')
      return {
        k: `lost-h${last.t}`,
        level: 2,
        event: true,
        icon: goodIcon('cold'),
        n: '!',
        line: 'The harvest was lost',
        go: { tile: last.site, chain: null },
      };
    return null;
  },
];
// The alerts of the played farm now, the worst first. One rule for all (Kim, 2 Dec: is there a general pattern?): an alert with a fix
// shows where its first fix is, so Show and the marked act never part; one with none goes where its rule says.
/** @returns {Alert[]} */
function alertsNow(hh, f) {
  if (!hh || !f) return [];
  return ALERT_RULES.flatMap((r) => r(hh, f))
    .filter(Boolean)
    .map((a) => {
      const all = fixesOf(a),
        fx = (a.go && all.find((x) => x.tile === a.go.tile)) || all[0];
      return fx ? { ...a, go: { tile: fx.tile, chain: fx.hud === 'chain' ? fx.chain : null } } : a;
    })
    .sort((a, b) => b.level - a.level);
}
// What the column shows: the rules' alerts, an event among them while its time lasts and it is not dismissed, and the life events'
// badges (page/ui2life), every one an entry alike (Kim, 6 Dec: one stack).
function alertsShown(hh, f) {
  return alertsNow(hh, f)
    .filter((a) => !a.event || ((ui.alertAge.get(a.k) || 0) < ALERT_SHOW && !ui.alertGone.has(a.k)))
    .concat(lifeAlerts());
}
// Each frame: ms of running play (the game not paused, the page in sight) added to the time of each event shown.
let alertClock = 0;
function alertTick(hh, f) {
  const now = performance.now(),
    ms = alertClock && speed > 0 && !document.hidden ? Math.min(1000, now - alertClock) : 0;
  alertClock = now;
  if (!ms || !hh || !f) return;
  for (const a of alertsNow(hh, f)) if (a.event) ui.alertAge.set(a.k, (ui.alertAge.get(a.k) || 0) + ms);
  lifeAge(ms);
}
// The alerts as one column at the left edge, under the portrait (Kim, 6 Dec; VB-2176): an inverted stack, read from its foot up, problems
// at the foot, then warnings, then info; within a level the newest nearest the foot. Every entry is the same round mark, its level its
// colour; a tap unfolds its words and its act beside it. `room` is the column's height in px: when the entries do not fit, those farthest
// from the foot overlap (a compressed stack), and past that a +N stands for the rest. An empty column is all well.
const ALERT_STEP = 56, // a whole entry's height and its gap (each entry's box as tall as a problem's mark, 48 px)
  ALERT_TIGHT = 14, // the least step of a compressed column; past it the rest are counted as +N
  ALERT_MORE = 28; // the +N's height and its gap
function alertOrder(list) {
  // when each alert first showed (page state: ui.alertSeen), so that within a level the newest stands nearest the foot
  const seen = ui.alertSeen;
  for (const k of [...seen.keys()]) if (!list.some((a) => a.k === k)) seen.delete(k);
  for (const a of list) if (!seen.has(a.k)) seen.set(a.k, ++ui.alertSeq);
  // top to foot: info first, problems last; within a level the oldest first
  return [...list].sort((a, b) => a.level - b.level || seen.get(a.k) - seen.get(b.k));
}
// The column in `room` px: {step, shown, rest}. Whole entries while they fit; else every entry overlaps the one above it by the same
// step (Kim, 7 Dec: all compressed equally), the foot's entry whole and in front; past the least step the rest are counted as +N.
function alertFit(n, room) {
  if (n * ALERT_STEP - 8 <= room) return { step: ALERT_STEP, shown: n, rest: 0 };
  const fit = Math.max(1, Math.floor((room - 48) / ALERT_TIGHT) + 1),
    shown = fit >= n ? n : Math.max(1, Math.floor((room - 48 - ALERT_MORE) / ALERT_TIGHT) + 1),
    step =
      shown > 1
        ? Math.min(ALERT_STEP, Math.floor((room - 48 - (shown < n ? ALERT_MORE : 0)) / (shown - 1)))
        : ALERT_STEP;
  return { step, shown, rest: n - shown };
}
function alertColumn(list, room) {
  const order = alertOrder(list),
    { step, rest } = alertFit(order.length, room);
  return (
    (rest > 0 ? `<span class="u2-amore" aria-label="${esc(`${rest} more`)}">+${rest}</span>` : '') +
    order
      .slice(rest)
      .map((a, i, all) => {
        const open = ui.yinfo === `alert-${a.k}`,
          // a later entry is drawn over the one above it: the foot's in front (problems over the rest, Kim)
          css = i < all.length - 1 && step < ALERT_STEP ? ` style="margin-bottom:${step - ALERT_STEP}px"` : '';
        if (a.life) return `<div class="u2-acell"${css}>${lifeBadgeHTML(a)}</div>`; // its card opens on a tap (page/ui2life)
        return (
          `<div class="u2-acell${open ? ' open' : ''}"${css}><button type="button" class="u2-yalert a${a.level}" data-hud="pinfo" ` +
          `data-slot="yinfo" data-k="alert-${a.k}" aria-pressed="${open}" aria-label="${esc(`${cap(ALERT_LEVEL[a.level])}: ${a.line}`)}" ` +
          `title="${esc(a.line)}">${a.icon}${a.n ? `<b>${esc(a.n)}</b>` : ''}</button>${open ? alertPanel(a) : ''}</div>`
        );
      })
      .join('')
  );
}
// The open alert's panel beside its entry: its words and its act.
function alertPanel(a) {
  const go = !a.go
    ? ''
    : a.go.pc
      ? `<button type="button" class="u2-ygo" data-hud="openPc" data-pc="${esc(a.go.pc)}" aria-label="${esc(a.go.say)}" ` +
        `title="${esc(a.go.say)}">${a.go.icon}<span>${esc(a.go.label)}</span></button>`
      : a.go.dec !== undefined
        ? `<button type="button" class="u2-ygo" data-hud="openDec" data-id="${esc(a.go.dec)}" aria-label="Open the Decision" ` +
          `title="Open the Decision">${ICON.signpost}<span>Open</span></button>`
        : a.go.occ !== undefined
          ? `<button type="button" class="u2-ygo" data-hud="jumpToOcc" data-tile="${a.go.tile}" data-occ="${a.go.occ}" ` +
            `aria-label="Show the gathering" title="Show the gathering">${actIcon('target')}<span>Show</span></button>`
          : a.go.chain
            ? `<button type="button" class="u2-ygo" data-hud="jumpToAlert" data-tile="${a.go.tile}" data-chain="${a.go.chain}" ` +
              `aria-label="${esc(`${TILE_CHAINS[a.go.chain].name}: jump there`)}" title="${esc(TILE_CHAINS[a.go.chain].name)}">` +
              `${actIcon('target')}${TILE_CHAINS[a.go.chain].icon()}<span>${YEAR_GO[a.go.chain]}</span></button>`
            : `<button type="button" class="u2-ygo" data-hud="jumpToAlert" data-tile="${a.go.tile}" aria-label="Jump to the alert" title="Jump to the alert">` +
              `${actIcon('target')}<span>Jump</span></button>`;
  const gone = a.event
    ? `<button type="button" class="u2-ygo" data-hud="alertGone" data-k="${esc(a.k)}" aria-label="Dismiss">Dismiss</button>`
    : '';
  return `<div class="u2-abody u2-ypanel side a${a.level}"><p class="u2-ywords">${esc(a.line)}.</p>${go}${gone}</div>`;
}
// Whether a task's entry e of the lane, due by the frost, ends after the earliest day the frost may come (Kim, 2 Dec: plans keep the
// frost's likeliest day, the task shows the risk): {at (the game hour the frost may first come)} or null.
function frostRisk(e, P) {
  const d = laneDeadline(e);
  if (!d || d.what !== 'the frost' || !e || !Number.isFinite(e.ends)) return null;
  const y = Math.floor(d.t / Sim.YEAR) * Sim.YEAR,
    at = y + frostEarliest() * Sim.DAY;
  if (y === Math.floor(st.t / Sim.YEAR) * Sim.YEAR && VB['sim/weather'].frostSeen(st) !== null) return null;
  const hi = laneHi(e, P),
    end = hi === null ? e.ends : Math.max(e.ends, hi);
  return end > at ? { at } : null;
}
// ---- the fix marked where the player acts (Kim, 2 Dec) ----
// The worst level of the alerts whose fix is act `a` on tile i's ring, or -1 (alerts: alertsNow's).
function fixLevel(alerts, a, i) {
  let L = -1;
  for (const x of alerts)
    if (
      fixesOf(x).some(
        (fx) =>
          fx.tile === i &&
          a.data &&
          a.data.hud === fx.hud &&
          (!fx.chain || a.data.chain === fx.chain) &&
          (!fx.target || a.data.target === fx.target),
      )
    )
      L = Math.max(L, x.level);
  return L;
}
// An alert's fixes as a list.
const fixesOf = (x) => (!x.fix ? [] : Array.isArray(x.fix) ? x.fix : [x.fix]);
// The alerts of the played farm, for the ring and the pins.
const alertsPlayed = () => {
  const { hh, f } = playedHouse();
  return alertsNow(hh, f);
};
// The mark of a fix's level: a small round '!' in the level's colour, on an act, a group or a tile's pin.
const fixBadge = (L) => (L < 0 ? '' : `<b class="u2-afix a${L}" aria-hidden="true">!</b>`);
// Pins on the land at each alert's fix (its tile's ring unfolds the act there), but on the tile open now.
function fixPins(alerts) {
  const seen = new Map();
  for (const x of alerts)
    for (const fx of fixesOf(x)) if (fx.tile !== ui.at) seen.set(fx.tile, Math.max(seen.get(fx.tile) ?? -1, x.level));
  return [...seen].map(([tile, L]) => ({
    id: `fix-${tile}`,
    tile,
    cls: `u2-round u2-fixpin a${L}`,
    off: [-24, -4],
    html: roundIcon('<i class="u2-fixbang">!</i>'),
    why: alerts
      .filter((x) => fixesOf(x).some((fx) => fx.tile === tile))
      .map((x) => `${x.line}.`)
      .join(' '),
  }));
}
