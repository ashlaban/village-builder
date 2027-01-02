// @sys page/ui2plan: the plan as the page reads it: its tasks' names, icons and entries, dates in words, and the card of the sleeping hours
// Planned by hand (Kim; whoever is played, 28 Dec 2026): the played pawn follows the plan the player lays (Sim.plan, Sim.planView;
// VB-1646), automatic planning off.
// The first morning's sleeping hours: 9 of them, an hour more than a day's need (SLEEP.need 8), so a walk home after the hour struck
// is slept off within a few nights (playtest of 11 Dec: with 22 to 6, every hour slept was a waking day's owed and no more, a late walk
// home was never paid back, and lack of sleep wore at health all year).
const SLEEP_HOURS = { from: 21, until: 6 };
const planNow = () => (Sim.planView ? askOnce('plan', () => Sim.planView(st, st.player.pawn)) : null);
const agendaNow = () => askOnce('agenda', () => Sim.agenda(st, st.player.pawn));
// The first morning: automatic planning off, the night for sleep, and nothing planned (Kim, 28 Dec 2026: start with an empty plan):
// what the household's ways suggest waits on the rings of its tiles for the player's tap (page/ui2conds ideaActs).
function planBegin() {
  if (!Sim.plan || !st || played() < 0) return;
  Sim.setAuto(st, st.player.pawn, false);
  // an edit has its household's plan reviewed at once: the suggestions stand while the game is still paused
  Sim.plan(st, st.player.pawn, 'routine', { kinds: [] });
  Sim.plan(st, st.player.pawn, 'sleep', SLEEP_HOURS);
}
const clockHour = (h) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
// the steps of a farmstead's move from its landing (VB-1667), each by what it brings over
const MOVE_STEPS = {
  drove: 'Drive the animals over',
  leftCart: 'Fetch the cart',
  leftGrain: 'Fetch the grain',
  leftHay: 'Fetch the hay',
  leftTimber: 'Fetch the wood',
  leftGoods: 'Fetch the goods', // no move's, but left lying as they are
};
const HOLY_NAMES = {
  rite: 'The season’s rite',
  evening: 'The village evening',
  wedding: 'The wedding day',
  rest: 'Rest',
  hired: 'Work for another farm',
}; // hours the faith claims (sim/holytime)
const kindName = (k) =>
  HOLY_NAMES[k] ||
  (k === 'sleep'
    ? 'Sleep'
    : TILE_CHAINS[k]
      ? TILE_CHAINS[k].name
      : MOVE_STEPS[k] || (Sim.KINDS[k] && Sim.KINDS[k].name) || k);
// A job's name, by its key where that says more than its kind: which building is mended ("Mend the barn"; sim/facilities mendingOf)
const jobName = (kind, key) => {
  const m = kind === 'mendfacility' && key ? VB['sim/facilities'].mendingOf(st, key) : null;
  return m ? `Mend the ${m.name}` : kindName(kind);
};
// An agenda entry for a job's key, wherever the agenda holds it.
// A plan task's entry in the agenda: a plant task by its tile, another by its job's key; and its icon.
// The tasks at a tile that carry a chain of work through (VB-1649, VB-1650): the goals with an act of their own (sim/kinds TileAct: the
// name, what the callout offers and says, the recipe), each with its icon drawn.
const chainIcon = (s) => {
  const [k, n] = s.split(':');
  return () => (k === 'act' ? actIcon(n) : goodIcon(n));
};
const TILE_CHAINS = Object.fromEntries(
  Object.entries(VB['sim/kinds'].GOALS)
    .filter(([, g]) => g.tileAct)
    .map(([k, g]) => [k, { ...g.tileAct, icon: chainIcon(g.tileAct.icon) }]),
);
// The name and icon of the making of a field on ground that is none yet, its clearing to its sowing: one and the same on the ring, in the
// plan, in crop planning, in Who goes where and on the map (Kim, 2 Jan 2027); null for other work, a field's own ploughing and sowing among it.
const NEW_FIELD = { ...TILE_CHAINS.plant.anew, icon: chainIcon(TILE_CHAINS.plant.anew.icon) };
function newFieldOf(t) {
  if (t.kind !== 'plant' || !(t.site >= 0)) return null;
  const { f } = playedHouse();
  return f && f.fields.some((x) => x.tile === t.site) ? null : NEW_FIELD;
}
// When a game hour comes, in words: at its hour today, tomorrow, or in so many days
const whenWords = (t) => {
  const d = Math.floor(t / Sim.DAY) - Math.floor(st.t / Sim.DAY);
  return d <= 0 ? `at ${clockHour(Math.floor(t % Sim.DAY))}` : d === 1 ? 'tomorrow' : `in ${fmtDays(d)}`;
};
// Task t's entry in the agenda A: by its kind and tile for every goal, whether or not a tile's ring offers it (a fishing has none, and
// read the hours of whatever other task had no job yet), else by its job
const taskEntry = (A, t) =>
  VB['sim/kinds'].GOALS[t.kind]
    ? (A && (A.plan || []).find((x) => x.kind === t.kind && x.site === t.site && x.part === t.part)) || null
    : agendaEntry(A, t.key);
const taskIcon = (t) =>
  (t.kind === 'outbuilding' || t.kind === 'upgrade') && t.what && LADDER[t.what] // the building's own icon (page/ui2build)
    ? LADDER[t.what].icon()
    : giftName(t) // a bridge or a church (page/ui2work)
      ? giftOf(t.what).icon()
      : forgeWare(t) // the thing made (page/ui2forge)
        ? goodIcon(forgeWare(t).good)
        : TILE_CHAINS[t.kind]
          ? (newFieldOf(t) || TILE_CHAINS[t.kind]).icon()
          : actIcon(KIND_ICON[t.kind] || 'hoe');
const agendaEntry = (A, key) =>
  A
    ? (A.plan || []).find((x) => x.key === key) ||
      A.queue.find((x) => x.key === key) ||
      A.open.find((x) => x.key === key)
    : null;
// The way out of a planning screen is the lit button at the foot, and nothing on the screen itself: the Projects button for Projects
// (page/ui2proj), and the plan's for Plan's three submodes, whose icon and name it wears while one is open.
const planScreen = () =>
  U2_SUBS.plan.find((s) => s.k === (ui.crops ? 'crops' : ui.herd ? 'animals' : ui.who ? 'who' : ''));
// Each frame (renderHud): the plan's button, lit while a submode of Plan is open; the sleep card; the Projects panel
function renderPlan() {
  if (!needsRead('plan')) return;
  const P = planNow(),
    screen = planScreen();
  if (!P) return (u2.pcard.hidden = u2.proj.hidden = true);
  const S = Sim.sleepOf(st),
    key = [
      Math.floor(st.t * 4),
      ui.pc,
      JSON.stringify(P),
      S ? Math.floor(S.owed) : 0,
      ui.msg ? ui.msg.text : '',
      ui.pinfo || '',
      screen ? screen.k : '',
      ui.proj.on ? 'proj' : '',
    ].join('|');
  if (!needsDraw('plan', key)) return;
  patchHTML(u2.planbtn, screen && !ui.who ? screen.icon() : actIcon('queue'));
  u2.planbtn.setAttribute('aria-pressed', String(!!screen));
  u2.planbtn.title = screen ? screen.name : 'Who goes where';
  u2.planbtn.setAttribute('aria-label', screen ? `${screen.name}: tap to close` : 'Who goes where');
  u2.pcard.hidden = !ui.pc;
  if (ui.pc) writeHTML(u2.pcard, sleepCard(P, S));
  renderProjects();
}
// The button: out of the submode open, or in to Who goes where from any mode or tab (the build menu too)
UI_CLICKS.planstrip = () => {
  const on = !planScreen();
  u2Open(null);
  whoMode(on);
};
// The sleeping hours, opened by the alert of a lack of sleep (page/ui2alerts). Its chips' words are a tap away (ui.pinfo: a fact's k, or
// 'all' under "i").
function sleepCard(P, S) {
  const btn = (act, label, extra = '') =>
      `<button type="button" class="u2-chip" data-hud="${act}"${extra}>${label}</button>`,
    facts = [];
  let acts = '';
  const owed = S ? S.owed : 0;
  ui.sleepWas = P.sleep || ui.sleepWas || SLEEP_HOURS;
  facts.push(
    P.sleep
      ? {
          k: 'hours',
          icon: actIcon('clock'),
          n: `${clockHour(P.sleep.from).slice(0, 2)}–${clockHour(P.sleep.until).slice(0, 2)}`,
          label: `Sleeps ${clockHour(P.sleep.from)} to ${clockHour(P.sleep.until)}`,
          why: `Sleeps ${clockHour(P.sleep.from)} to ${clockHour(P.sleep.until)}. Work in the plan stops for the night and is taken up in the morning.`,
        }
      : {
          k: 'hours',
          icon: actIcon('no'),
          n: '',
          label: 'No hours for sleep',
          why: 'No hours for sleep. The plan’s work stops at 18:00 all the same and is taken up at 6:00.',
        },
  );
  const h = Math.round(owed);
  facts.push(
    owed < 1
      ? { k: 'owed', icon: actIcon('vok'), n: '', cls: 'v0', label: 'Rested', why: 'Rested.' }
      : {
          k: 'owed',
          icon: actIcon('wait'),
          n: `${h}h`,
          cls: owed >= 16 ? 'v2' : owed >= 8 ? 'v1' : '',
          label: `Owes ${h} hours of sleep`,
          why:
            `Owes ${plural(h, 'hour')} of sleep` +
            (S.mood ? `: mood ${S.mood}` : '') +
            (S.health ? ', and health suffers' : '') +
            '.',
        },
  );
  const night = (st.player.days || []).slice(-1)[0],
    rough = night ? (night.why.cold || 0) + (night.why.damp || 0) : 0;
  if (rough >= 0.25)
    facts.push({
      k: 'rough',
      icon: goodIcon('chill'),
      n: '',
      cls: 'v2',
      label: 'A cold, damp night',
      why: 'The last night was cold and damp, and took of its health: a roof would mend that.',
    });
  if (P.sleep)
    acts +=
      btn('psleep', 'To bed earlier', ` data-from="${P.sleep.from - 1}" data-until="${P.sleep.until}"`) +
      btn('psleep', 'To bed later', ` data-from="${P.sleep.from + 1}" data-until="${P.sleep.until}"`) +
      btn('psleep', 'Up earlier', ` data-from="${P.sleep.from}" data-until="${P.sleep.until - 1}"`) +
      btn('psleep', 'Up later', ` data-from="${P.sleep.from}" data-until="${P.sleep.until + 1}"`) +
      btn('psleep', 'No sleep', ' data-off="1"');
  else acts += btn('psleep', 'Sleep at night', ` data-from="${ui.sleepWas.from}" data-until="${ui.sleepWas.until}"`);
  const chips = factChips(facts, 'pinfo'),
    // the card's own icon folds it, as a second tap on what opened it does (the playtest of 12 Dec)
    head = `<button type="button" class="u2-pico" data-pc="sleep" aria-label="Close: Sleep">${actIcon('idle')}</button>`;
  return (
    `<div class="u2-verdict">${head}<h2>Sleep</h2>` +
    factI('pinfo') +
    '</div>' +
    (chips ? `<div class="u2-facts">${chips}</div>` : '') +
    factWords(facts, 'pinfo') +
    (ui.msg ? `<p class="u2-msg${ui.msg.bad ? '' : ' ok'}">${esc(ui.msg.text)}</p>` : '') +
    (acts ? `<div class="u2-row2">${acts}</div>` : '')
  );
}
// ---- dates, deadlines and what work is of, as the planning views say them ----
// Half a working day, the morning or the afternoon: what a week is planned by (page/ui2who, page/ui2projdrag).
const LANE_HALF = (Sim.WORK[1] - Sim.WORK[0]) / 2;
// A game hour as the calendar's words: "autumn day 9".
const laneDate = (t) => {
  const c = Sim.cal(t);
  return `${Sim.SEASONS[c.season]} day ${c.sday + 1}`;
};
// The icon of a deadline, by what it is: the frost, a sowing's end, the end of haymaking.
const laneDeadIcon = (d) =>
  /frost/.test(d.what)
    ? goodIcon('cold')
    : /sowing/.test(d.what)
      ? actIcon('sow')
      : /hay/.test(d.what)
        ? actIcon('hay')
        : actIcon('target');
// The day of the season a game hour falls on: the chip's number for a date.
const laneDayN = (t) => String(Sim.cal(t).sday + 1);
// A second date after a first: its day alone in the same season ("10"), else in full.
const laneDayOf = (a, b) => (Sim.cal(a).season === Sim.cal(b).season ? laneDayN(b) : laneDate(b));
// The plan's task steps, by the tasks' index (at risk: state 'at-risk', risk.short in hours).
const laneSteps = () => {
  const pp = VB['sim/steps'].taskPlan(st, st.player.pawn); // a head's tasks are its household's
  return pp ? pp.steps : [];
};
// The crop's work a task of the plan is of: 'plant:barley', 'harvest:rye', 'hay'; null for any other. New ground is planted with barley
// (sim/projectview fieldsByCrop says so too), and ground that waits for its season (the crop plan) is a line of its own.
function laneCropOf(t) {
  if (t.kind === 'hay') return 'hay';
  if (t.kind !== 'plant' && t.kind !== 'harvest') return null;
  const { f } = playedHouse(),
    fd = f && f.fields.find((x) => x.tile === t.site),
    crop = fd ? fd.crop : 'barley',
    waits =
      !fd &&
      VB['sim/projects']
        .projectsOf(st, 'household', playedHouse().hh.id)
        .some((p) => p.opens > st.t && p.steps[0].place === t.site),
    C = VB['sim/crops'].CROPS[crop];
  return C && !C.fallow && !waits ? `${t.kind}:${crop}` : null;
}

// The household whose plan the played pawn makes by hand, or null
function laneOwn() {
  const { hh } = playedHouse(),
    { headOf, byHand } = VB['sim/steps'];
  return hh && headOf(st, played()) === hh.id && byHand(st, hh.id) ? hh.id : null;
}
