// @sys page/ui2alerts: the alerts at three levels, info, warning, problem (Kim, 2 Dec), in the column at the left edge (Kim, 6 Dec)
// ======== alerts: one general system (Kim, 2 Dec), two kinds of alert (Kim, 12 Dec: it must be clear from the code) ========
//
//   1. EVENT ALERT: something HAPPENED (a crop lost to the frost). Declared on its event kind, in the module that records it
//      (sim/eventkinds: `alert: {level, icon}`), and raised only by recording such an event (records log/record): page code never raises
//      one. Shown ALERT_SHOW of running play, or until dismissed; the newest of each kind. See raisedAlerts below.
//
//   2. CONDITION ALERT: something IS TRUE NOW (fields ripe, the hay short). Declared here, one conditionAlert(k, spec) each in page/ui2conds, and shown
//      while its check finds something; gone once it finds nothing. Nothing raises it: the system asks every condition. One may be
//      dismissable: the player can hide it until it holds anew. See conditionAlert below.
//
// When: both are worked out once per game hour, or at once when the player acts (a tap, a key, a drag), never each frame (alertsNow's
// memo; Kim, 12 Dec: a frame-by-frame check cost 4-17% of a core).
// What every alert is, for the column, the ring and the pins: {k (its key, the slot ui.yinfo opens it by), level (0 info, 1 warning,
// 2 problem), icon, n (a number or a mark beside it), line (its words, behind a tap), go (where its button leads: a target of ALERT_GO),
// fix ({tile, hud, chain?, target?}, a list of them, or absent: the act on that tile's ring that mends it; Kim, 2 Dec: the same level is
// marked on the act, on its group and on the tile, so that the player is led to the button that fixes it), event?, dismissable?}.
// A condition is plain page code over what the player may know: the frost's earliest day (sim/weather WEATHER, never this year's drawn
// day, which nobody knows before it falls) and the frost once seen (frostSeen).
// How long an event alert stays in the column: 5 real minutes of running play (Kim, 6 Dec: to begin with; a tuning value), or until
// dismissed.
const ALERT_SHOW = 5 * 60 * 1000;
const ALERT_LEVEL = ['info', 'warning', 'problem'];
// ---- 1. event alerts: an event kind declared with an `alert` (sim/eventkinds), raised by recording one ----
// Read from the record where it was last read to its end, never again from its start: of each such kind the newest event that names
// the played farm or household. Each is an event alert: it shows ALERT_SHOW of running play, or until dismissed (Kim, 6 Dec); its key
// names the event, so a later one shows anew. Its words are the event's sentence; Jump goes to its tile, if it names one.
/** @type {{st: object | null, at: number, farm: number, last: Map<string, any>}} */
const raised = { st: null, at: 0, farm: -1, last: new Map() };
function raisedAlerts(hh, f) {
  if (raised.st !== st || raised.farm !== f.id || raised.at > st.record.length)
    Object.assign(raised, { st, farm: f.id, at: Math.max(0, st.record.length - 500), last: new Map() });
  for (; raised.at < st.record.length; raised.at++) {
    const ev = st.record[raised.at]; // a folded slot is a number, with no kind
    if (ev && ev.kind && Sim.EVENTS[ev.kind]?.alert && (ev.farm === f.id || ev.household === hh.id))
      raised.last.set(ev.kind, ev);
  }
  return [...raised.last.values()].map((ev) => {
    const A = Sim.EVENTS[ev.kind].alert;
    return {
      k: `ev-${ev.kind}-${ev.t}`,
      level: ALERT_LEVEL.indexOf(A.level),
      event: true,
      icon: goodIcon(A.icon),
      n: '!',
      line: String(Sim.eventLine(st, ev)).replace(/\.$/, ''),
      go: Number.isInteger(ev.tile) ? { tile: ev.tile, chain: null } : null,
    };
  });
}
// The earliest day the year's first frost may come, as a day of the year: the draw's first autumn day on this world's climate.
function frostEarliest() {
  const W = VB['sim/weather'].WEATHER,
    d = W.frostFrom + VB['sim/climate'].shiftOf(w).frost;
  return 2 * Sim.SEASON_DAYS + Math.max(0, Math.min(Sim.SEASON_DAYS - 1, d));
}
/** @typedef {{k: string, level: number, icon: string, n: string, line: string, event?: boolean, dismissable?: boolean, go?: any, fix?: any, life?: any,
 *   offer?: any, panel?: string, at?: number}} Alert */
// ---- 2. condition alerts: one conditionAlert(k, spec) each, declared in page/ui2conds ----
// A spec has a static part, fixed when it is declared, and a dynamic part, read from the game each time the alerts are worked out:
//   static   level        'info', 'warning' or 'problem' (a look may give another, for a level that changes: the fire's, the stores')
//            icon         its mark's markup, when it is always the same (a look may give it instead)
//            dismissable  true: the player may hide it (until its key changes)
//            each         true: check gives a list of readings, each its own entry
//   dynamic  check(hh, f) what the condition finds now (a reading: the fields ripe, the task held), or null when it does not hold
//            look(x)      how a reading x shows: {line (its words; no full stop), n? (beside the icon; default '!'), icon?, level?,
//                         go? (where its button leads, when it has no fix: a target of ALERT_GO), fix? (see above; chainFix for a
//                         tile's chain)}
//            key(x)       what follows k in its key, so that each reading is its own entry ('store-hay'); none: the key is k
/** @typedef {'info' | 'warning' | 'problem'} AlertLevel */
/** @typedef {{line: string, n?: string, icon?: string, level?: AlertLevel, go?: any, fix?: any, offer?: any, panel?: string}} AlertLook */
/** @typedef {{level?: AlertLevel, icon?: string, dismissable?: boolean, each?: boolean, check: (hh: any, f: any) => any,
 *   look: (x: any) => AlertLook, key?: (x: any) => string}} ConditionSpec */
/** @type {Map<string, ConditionSpec>} the conditions in the order declared: the column sorts by level */
const CONDITIONS = new Map();
/** @param {string} k @param {ConditionSpec} spec */
function conditionAlert(k, spec) {
  if (CONDITIONS.has(k)) throw new Error(`condition alert ${k} declared twice`);
  CONDITIONS.set(k, spec);
}
// The entries of condition k now.
function conditionAlerts(k, spec, hh, f) {
  const got = spec.check(hh, f);
  if (got === null || got === undefined) return [];
  return (spec.each ? got : [got]).map((x) => {
    const L = spec.look(x),
      level = L.level || spec.level,
      icon = L.icon ?? spec.icon;
    if (!level || icon === undefined) throw new Error(`condition alert ${k}: no level or icon`);
    /** @type {Alert} */
    const a = {
      k: spec.key ? `${k}-${spec.key(x)}` : k,
      level: ALERT_LEVEL.indexOf(level),
      icon,
      n: L.n ?? '!',
      line: L.line,
    };
    if (spec.dismissable) a.dismissable = true;
    if (L.offer) a.offer = L.offer;
    if (L.panel) a.panel = L.panel;
    if ('go' in L) a.go = L.go;
    if ('fix' in L) a.fix = L.fix;
    return a;
  });
}
// A tile's chain as an alert's fix: the act of that chain on its ring.
const chainFix = (tile, chain) => ({ tile, hud: 'chain', chain });
// For a list of things an alert names, the first standing for them all: the count beside its icon ('!' for one), and its words' tail.
const alertCount = (list) => (list.length > 1 ? String(list.length) : '!');
const alertMore = (list) => (list.length > 1 ? ` (and ${list.length - 1} more)` : '');

// ---- worked out once per game hour or player act (Kim, 12 Dec) ----
// The alerts are read each frame by the column, its clock, the ring and the pins; worked out anew only when the game hour turns, the
// played pawn or the game changes, or the player acts (u2Epoch, page/ui2kit: a tap, a key, a drag or a field's change on the page).
// Later (Kim, 12 Dec): each condition names what it reads (stores, plan, fields), and the game marks what changed (VB-2198).
// Marks the alerts and every part that reads the game out of date (page/ui2kit needsRead): for code that changes what they read outside
// a player's act (a test's hook).
const alertsStale = () => ((alertMemo.st = null), u2Epoch++);
// The conditions are asked a few a drawing (alertsRound), and the last answer stands until all are, a moment later: asked together they
// held a phone for up to 145 ms, at an hour's turn or a tap. Another pawn played, and alertsStale, ask them all at once.
// When only time has passed they are asked again once a second of the player's at most: at 10x four game hours pass in it.
const ALERTS_MS = 1000;
/** @type {{who: string, key: string, st: object | null, A: Alert[], epoch: number, at: number}} */
const alertMemo = { who: '', key: '', st: null, A: [], epoch: -1, at: 0 };
/** @type {{key: string, st: object, epoch: number, steps: Generator<void, Alert[], void>} | null} */
let alertJob = null;
const alertsWho = (hh, f) => `${played()}|${hh.id}|${f.id}`;
const alertsKey = (hh, f) => `${alertsWho(hh, f)}|${Math.floor(st.t)}|${u2Epoch}`;
const alertsHeld = (hh, f) => alertMemo.st === st && alertMemo.who === alertsWho(hh, f);
// The alerts of the played farm now, the worst first. One rule for all (Kim, 2 Dec: is there a general pattern?): an alert with a fix
// shows where its first fix is, so Show and the marked act never part; one with none goes where its rule says.
/** @returns {Generator<void, Alert[], void>} */
function* alertSteps(hh, f) {
  /** @type {Alert[]} */
  const A = [];
  for (const [k, spec] of CONDITIONS) {
    A.push(...conditionAlerts(k, spec, hh, f));
    yield;
  }
  return A.concat(raisedAlerts(hh, f))
    .map((a) => {
      const all = fixesOf(a),
        fx = (a.go && all.find((x) => x.tile === a.go.tile)) || all[0];
      // a go at the fix's own tile keeps its own target too (the hay's Cull opens the cull's panel there, page/ui2cull)
      const own = a.go && a.go.tile === fx?.tile ? a.go : {};
      // the Projects panel's row, where the work is chosen, before the fix's tile
      return fx && !a.go?.proj
        ? { ...a, go: { ...own, tile: fx.tile, chain: fx.hud === 'chain' ? fx.chain : null } }
        : a;
    })
    .sort((a, b) => b.level - a.level);
}
/** @returns {Alert[]} */
function alertsNow(hh, f) {
  if (!hh || !f) return [];
  const key = alertsKey(hh, f);
  if (alertsHeld(hh, f) && (alertMemo.key === key || drawingHud())) return alertMemo.A;
  const steps = alertSteps(hh, f),
    epoch = u2Epoch;
  let r = steps.next();
  while (!r.done) r = steps.next();
  alertJob = null;
  Object.assign(alertMemo, { who: alertsWho(hh, f), key, st, A: r.value, epoch, at: performance.now() });
  return r.value;
}
// A game's first alerts, in steps, before its first frame (page/loader warmUp)
function* alertsFirst() {
  const { hh, f } = playedHouse();
  if (!hh || !f || alertsHeld(hh, f)) return;
  const key = alertsKey(hh, f),
    epoch = u2Epoch,
    A = yield* alertSteps(hh, f);
  alertJob = null;
  Object.assign(alertMemo, { who: alertsWho(hh, f), key, st, A, epoch, at: performance.now() });
}
// Once a drawing, before what shows them: as many conditions as the drawing has time for. An act or an hour come meanwhile waits for its
// turn, so that the round always ends; what shows the alerts is drawn again if they changed.
function alertsRound(hh, f) {
  if (!alertsHeld(hh, f)) return void alertsNow(hh, f);
  const key = alertsKey(hh, f);
  if (alertJob && (alertJob.st !== st || !alertJob.key.startsWith(`${alertMemo.who}|`))) alertJob = null;
  if (pressHeld()) return; // what they would change lies still under the finger (page/ui2kit)
  if (
    !alertJob &&
    alertMemo.key !== key &&
    (alertMemo.epoch !== u2Epoch || performance.now() - alertMemo.at >= ALERTS_MS)
  )
    alertJob = { key, st, epoch: u2Epoch, steps: alertSteps(hh, f) };
  while (alertJob) {
    const r = alertJob.steps.next();
    if (r.done) {
      const was = JSON.stringify(alertMemo.A);
      Object.assign(alertMemo, { key: alertJob.key, A: r.value, epoch: alertJob.epoch, at: performance.now() });
      alertJob = null;
      if (JSON.stringify(r.value) !== was) redraw('year', 'marks');
    } else if (readsSpent()) return;
  }
}
// What the column shows: the alerts, an event alert while its time lasts and it is not dismissed, a dismissable condition while it is
// not dismissed, and the life events under one book (page/ui2life), every one an entry alike (Kim, 6 Dec: one stack).
function alertsShown(hh, f) {
  return alertsNow(hh, f)
    .filter((a) =>
      a.event
        ? (ui.alertAge.get(a.k) || 0) < ALERT_SHOW && !ui.alertGone.has(a.k)
        : !(a.dismissable && ui.alertGone.has(a.k)),
    )
    .concat(offerSaid(), lifeAlerts());
}
// Each frame: ms of running play (the game not paused, the page in sight) added to the time of each event shown.
let alertClock = 0;
function alertTick(hh, f) {
  const now = performance.now(),
    ms = alertClock && speed > 0 && !document.hidden ? Math.min(1000, now - alertClock) : 0;
  alertClock = now;
  offerSlipTick(now);
  if (!hh || !f) return;
  alertsRound(hh, f);
  if (!ms) return;
  for (const a of alertsNow(hh, f))
    if (a.event) {
      const was = ui.alertAge.get(a.k) || 0;
      ui.alertAge.set(a.k, was + ms);
      if (was < ALERT_SHOW && was + ms >= ALERT_SHOW) redraw('year'); // its time is up: the column drawn again without it
    }
  lifeAge(ms);
}
// The alerts as one column at the left edge, under the portrait (Kim, 6 Dec; VB-2176): an inverted stack, read from its foot up, problems
// at the foot, then warnings, then info; within a level the newest nearest the foot. Every entry is the same round mark, its level its
// colour; a tap unfolds its words and its act beside it. Many entries overlap (a compressed stack), also where the screen has height to
// spare; `room` is the height there is, in px, and what it cannot hold is a +N. An empty column is all well.
const ALERT_STEP = 56, // a whole entry's height and its gap (each entry's box as tall as a problem's mark, 48 px)
  ALERT_WHOLE = 4, // as many stand whole; more are many, and overlap into the height of these (Kim, 6 Dec and 1 Jan)
  ALERT_READ = 24, // the least step while there is room: half an icon shows, and a finger finds it; the column grows instead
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
// The column in `room` px: {step, shown, rest}. A few entries stand whole; of many, every entry overlaps the one above it by the same
// step (Kim, 7 Dec: all compressed equally), the foot's entry whole and in front. Short of room the step shrinks further; past the
// least step the rest are counted as +N.
function alertFit(n, room) {
  const many = Math.floor(((ALERT_WHOLE - 1) * ALERT_STEP) / Math.max(1, n - 1)),
    want = n <= ALERT_WHOLE ? ALERT_STEP : Math.max(ALERT_READ, many);
  if ((n - 1) * want + 48 <= room) return { step: want, shown: n, rest: 0 };
  const fit = Math.max(1, Math.floor((room - 48) / ALERT_TIGHT) + 1),
    shown = fit >= n ? n : Math.max(1, Math.floor((room - 48 - ALERT_MORE) / ALERT_TIGHT) + 1),
    step =
      shown > 1
        ? Math.min(ALERT_STEP, Math.floor((room - 48 - (shown < n ? ALERT_MORE : 0)) / (shown - 1)))
        : ALERT_STEP;
  return { step, shown, rest: n - shown };
}
// What an entry unfolds: a life event's, a proposal's and one with a panel (page/ui2goal, page/ui2rite) their own, any other its words and its act
const alertUnfold = (a) => (a.life ? lifePanel(a) : a.offer ? offerPanel(a) : a.panel || alertPanel(a));
function alertColumn(list, room) {
  const order = alertOrder(list),
    { step, rest } = alertFit(order.length, room);
  return (
    (rest > 0 ? `<span class="u2-amore" data-key="more" aria-label="${esc(`${rest} more`)}">+${rest}</span>` : '') +
    order
      .slice(rest)
      .map((a, i, all) => {
        const open = ui.yinfo === `alert-${a.k}`,
          // a later entry is drawn over the one above it: the foot's in front (problems over the rest, Kim)
          css = i < all.length - 1 && step < ALERT_STEP ? ` style="margin-bottom:${step - ALERT_STEP}px"` : '';
        return (
          `<div class="u2-acell${open ? ' open' : ''}${step < ALERT_STEP ? ' tight' : ''}" data-key="${esc(a.k)}"${css}>` +
          `<button type="button" class="u2-yalert a${a.level}" ` +
          `${a.offer ? offerOpens(a.offer) : 'data-hud="pinfo"'} ` + // a match: the table (page/ui2table)
          `data-slot="yinfo" data-k="alert-${a.k}" aria-pressed="${open}" aria-label="${esc(`${cap(ALERT_LEVEL[a.level])}: ${a.line}`)}" ` +
          `title="${esc(a.line)}">${a.icon}${a.n ? `<b>${esc(a.n)}</b>` : ''}</button>` +
          `${open ? alertUnfold(a) : a.offer && ui.yinfo === null ? offerSlip(a) : ''}</div>`
        );
      })
      .join('')
  );
}
// ---- where an alert's button leads: one row a target (Kim, 12 Dec: adding an alert is one simple step) ----
// An alert's go names its target by its fields; the first row whose `is` holds draws the button: data-hud `hud`, its data-* attributes
// `data`, its icon, label and words (`say`, its aria-label; `title`, its tooltip, default say), and `tap` is what the tap does (joined
// to the page's clicks, page/ui2hud UI_CLICKS, under `hud`). A new kind of target is one row here.
// the alert's place (Kim, 2 Dec: Jump, centred on its tile): the map centred on it at once, and its tile's card open, whose first act is
// the chain (its first button, "go"); the season's act in the top bar uses it too (page/ui2hud)
const jumpToAlert = (d) => {
  centreOn(+d.tile);
  // an act in its card, which stands above the tile: the tile lower, so that the act is clear of the top buttons on a phone
  if (d.low) cam.y -= (stage.clientHeight * 0.2) / cam.z;
  ui.tab = ui.msg = ui.yinfo = null;
  ui.at = +d.tile;
  ui.goAt = { tile: +d.tile, chain: d.chain };
  ui.tapAt = performance.now();
};
/** @type {{hud: string, is: (g: any) => boolean, data: (g: any) => object, icon: (g: any) => string, label: (g: any) => string,
 *   say: (g: any) => string, title?: (g: any) => string, tap: (d: any) => void}[]} */
const ALERT_GO = [
  // the sleep card, where the sleeping hours are set (page/ui2plan), for a lack of sleep: go {pc, icon, label, say}
  {
    hud: 'openPc',
    is: (g) => g.pc !== undefined,
    data: (g) => ({ pc: g.pc }),
    icon: (g) => g.icon,
    label: (g) => g.label,
    say: (g) => g.say,
    tap: (d) => {
      u2Open(null); // a tab or a planning mode over it gives way
      projOpen(false);
      ui.pc = d.pc;
      ui.yinfo = ui.msg = ui.pinfo = null;
      redraw('plan');
    },
  },
  // a Decision: the list opens at its row (page/ui2dec): go {dec}
  {
    hud: 'openDec',
    is: (g) => g.dec !== undefined,
    data: (g) => ({ id: g.dec }),
    icon: () => ICON.signpost,
    label: () => 'Open',
    say: () => 'Open the Decision',
    tap: (d) => {
      decUI.row = d.id;
      decUI.pre = null;
      ui.yinfo = null;
      u2Fold('dec');
    },
  },
  // a trading party: the farm's Trade tab, its row unfolded (page/ui2party): go {party}
  {
    hud: 'partyopen',
    is: (g) => g.party !== undefined,
    data: (g) => ({ id: g.party }),
    icon: () => actIcon('purse'),
    label: () => 'Open',
    say: () => 'Open the farm’s Trade tab',
    tap: (d) => partyOpen(d.id),
  },
  // a child's own panel, its act unfolded (page/ui2kid): go {kid, act}
  {
    hud: 'openKid',
    is: (g) => g.kid !== undefined,
    data: (g) => ({ pawn: g.kid, k: g.act }),
    icon: () => actIcon('me'),
    label: () => 'Open',
    say: () => 'Open the child’s panel',
    tap: (d) => {
      ui.yinfo = null;
      openFace(+d.pawn);
      ui.kidAct = d.k;
    },
  },
  // a gathering: the map centred on it, and its panel unfolded from its mark (page/ui2occ): go {tile, occ}
  {
    hud: 'jumpToOcc',
    is: (g) => g.occ !== undefined,
    data: (g) => ({ tile: g.tile, occ: g.occ }),
    icon: () => actIcon('target'),
    label: () => 'Show',
    say: () => 'Show the gathering',
    tap: (d) => {
      centreOn(+d.tile);
      ui.tab = ui.msg = ui.yinfo = null;
      ui.at = -1;
      ui.panel = { kind: 'occ', tile: +d.tile, over: `occ${d.occ}`, id: +d.occ };
      ui.ainfo = null;
      ui.tapAt = performance.now();
    },
  },
  // what the household owes and is owed: the portrait's Debts and obligations tab (page/ui2pawn openDebts): go {debts}, {owes} a debtor's row
  {
    hud: 'openDebts',
    is: (g) => !!g.debts,
    data: (g) => (g.owes === undefined ? {} : { k: g.owes }),
    icon: () => actIcon('scales'),
    label: () => 'Open',
    say: () => 'Open the debts and obligations',
    tap: (d) => {
      ui.yinfo = null;
      openDebts(d.k === undefined ? null : +d.k);
    },
  },
  // a farm for a child: the build mode's New farm site, for that child (page/ui2torp): go {site}
  {
    hud: 'openSite',
    is: (g) => g.site !== undefined,
    data: (g) => ({ pawn: g.site }),
    icon: () => actIcon('build'),
    label: () => 'Build',
    say: () => 'Choose a farm site in the build menu',
    tap: (d) => {
      ui.yinfo = null;
      torpPick(+d.pawn);
    },
  },
  // a building of the household's own: the build menu, its card open (page/ui2tray): go {build}
  {
    hud: 'openBuild',
    is: (g) => !!g.build,
    data: (g) => ({ k: g.build }),
    icon: () => actIcon('build'),
    label: () => 'Build',
    say: () => 'Open it in the build menu',
    tap: (d) => {
      ui.yinfo = null;
      buildMode();
      trayOpen(d.k);
      redraw('all');
    },
  },
  // a row of the head's roles in the Projects panel, unfolded (page/ui2projrole): go {proj ('fields', 'hay' or 'fuel')}
  {
    hud: 'openRole',
    is: (g) => !!g.proj,
    data: (g) => ({ k: g.proj }),
    icon: () => actIcon('projects'),
    label: () => 'Projects',
    say: () => 'Open it in the Projects panel',
    tap: (d) => {
      closePlace();
      ui.yinfo = null;
      projOpen(true);
      if (d.k === 'fuel') UI_CLICKS.projgood(d);
      else Object.assign(ui.proj, { sel: `role:${d.k}`, to: 'row' });
      redraw('plan', 'proj');
    },
  },
  // the cull (page/ui2cull): the map centred on the house, its card open as the cull's: go {tile, cull}
  {
    hud: 'openCull',
    is: (g) => !!g.cull,
    data: (g) => ({ tile: g.tile }),
    icon: () => actIcon(KIND_ICON.slaughter || 'sack'),
    label: () => 'Cull',
    say: () => 'Cull: choose the animals that go to slaughter',
    tap: (d) => {
      jumpToAlert(d);
      ui.cull = { cut: {} };
      ui.cinfo = null;
    },
  },
  // a tile's chain: Jump, its card open with the chain first: go {tile, chain}
  {
    hud: 'jumpToAlert',
    is: (g) => !!g.chain,
    data: (g) => ({ tile: g.tile, chain: g.chain }),
    icon: (g) => actIcon('target') + TILE_CHAINS[g.chain].icon(),
    label: (g) => YEAR_GO[g.chain],
    say: (g) => `${TILE_CHAINS[g.chain].name}: jump there`,
    title: (g) => TILE_CHAINS[g.chain].name,
    tap: jumpToAlert,
  },
  // a tile: Jump: go {tile}, {low} where its card holds the act
  {
    hud: 'jumpToAlert',
    is: () => true,
    data: (g) => ({ tile: g.tile, ...(g.low ? { low: 1 } : {}) }),
    icon: () => actIcon('target'),
    label: () => 'Jump',
    say: () => 'Jump to the alert',
    tap: jumpToAlert,
  },
];
for (const r of ALERT_GO) {
  if (UI_CLICKS[r.hud] && UI_CLICKS[r.hud] !== r.tap)
    throw new Error(`alert target ${r.hud}: a click of that name exists`);
  UI_CLICKS[r.hud] = r.tap;
}
// An alert's go as its button.
function alertGoButton(g) {
  const r = ALERT_GO.find((x) => x.is(g)),
    say = r.say(g),
    data = Object.entries(r.data(g))
      .map(([k, v]) => ` data-${k}="${esc(v)}"`)
      .join('');
  return (
    `<button type="button" class="u2-ygo" data-hud="${r.hud}"${data} aria-label="${esc(say)}" ` +
    `title="${esc(r.title ? r.title(g) : say)}">${r.icon(g)}<span>${esc(r.label(g))}</span></button>`
  );
}
// The open alert's panel beside its entry: its words and its act.
function alertPanel(a) {
  const go = a.go ? alertGoButton(a.go) : '';
  const gone =
    a.event || a.dismissable
      ? `<button type="button" class="u2-ygo" data-hud="alertGone" data-k="${esc(a.k)}" aria-label="Dismiss">Dismiss</button>`
      : '';
  return `<div class="u2-abody u2-ypanel side a${a.level}"><p class="u2-ywords">${esc(a.line)}.</p>${go}${gone}</div>`;
}
// Whether work due by the frost that ends at game hour `ends` is done after the earliest day the frost may come (Kim, 2 Dec: plans keep
// the frost's likeliest day, the task shows the risk; page/ui2who whoState)
function frostRisk(due, ends) {
  if (!due || due.what !== 'the frost' || ends === null) return false;
  const y = Math.floor(due.t / Sim.YEAR) * Sim.YEAR;
  if (y === Math.floor(st.t / Sim.YEAR) * Sim.YEAR && VB['sim/weather'].frostSeen(st) !== null) return false;
  return ends > y + frostEarliest() * Sim.DAY;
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
// Pins on the land at each alert's fix (its tile's ring unfolds the act there), but on the tile open now. Each shows its alert's icon, as
// in the column, on the middle of its own tile; at the shoulder of the mark that stands there, if any (`taken`: the tiles with one). A bare
// "!" beside the middle lay on the farm next to it and seemed to be the neighbour's (Kim, 28 Dec 2026).
function fixPins(alerts, taken) {
  const seen = new Map();
  for (const x of alerts)
    for (const fx of fixesOf(x)) if (fx.tile !== ui.at) seen.set(fx.tile, Math.max(seen.get(fx.tile) ?? -1, x.level));
  const iconAt = (tile, L) => alerts.find((x) => x.level === L && fixesOf(x).some((fx) => fx.tile === tile)).icon;
  return [...seen].map(([tile, L]) => ({
    id: `fix-${tile}`,
    tile,
    ...(taken.has(tile)
      ? { cls: `u2-round u2-fixpin a${L}`, off: [-24, -4], html: roundIcon('<i class="u2-fixbang">!</i>') }
      : { cls: `u2-round u2-fixpin own a${L}`, html: roundIcon(iconAt(tile, L), '!') }),
    says: true,
    note: {
      icon: '<i class="u2-fixbang">!</i>',
      name: alerts.find((x) => x.level === L && fixesOf(x).some((fx) => fx.tile === tile)).line,
      n: '',
      press: L,
    },
    why: alerts
      .filter((x) => fixesOf(x).some((fx) => fx.tile === tile))
      .map((x) => `${x.line}.`)
      .join(' '),
  }));
}
