// @sys page/ui2plan: the new interface's plan bar: every day's routine, the sleeping hours and the tasks in order as a row of icons, each with its card
// ---- the plan: every day's routine, the sleeping hours and the tasks in order, a row of icons; the words are a tap away ----
// Planned by hand (Kim; whoever is played, 28 Dec 2026): the played pawn follows the plan the player lays (Sim.plan, Sim.planView;
// VB-1646), automatic planning off.
// The first morning's sleeping hours: 9 of them, an hour more than a day's need (SLEEP.need 8), so a walk home after the hour struck
// is slept off within a few nights (playtest of 11 Dec: with 22 to 6, every hour slept was a waking day's owed and no more, a late walk
// home was never paid back, and lack of sleep wore at health all year).
const SLEEP_HOURS = { from: 21, until: 6 };
const planNow = () => (Sim.planView ? askOnce('plan', () => Sim.planView(st, st.player.pawn)) : null);
// The played child's head, whom it asks for work of the household's (sim/childask; Kim, 28 Dec 2026), or null for one who asks nobody.
// What a head would add to the plan is then judged as the head's (planner), and lies in its plan (workPlan).
const askedOf = () => askOnce('asked', () => VB['sim/childask'].askedHead(st, st.player.pawn));
const mayPlan = () => holdsRole('household') || askedOf() !== null; // plans the household's work, or asks for it
const planner = () => askedOf() ?? st.player.pawn;
const workPlan = () => (askedOf() === null ? planNow() : askOnce('workplan', () => Sim.planView(st, askedOf())));
// Work added to the plan, or the head's answer to a child: its yes, shown where it was asked (`told`; the child's own plan does not show it),
// or why not
const sayAdded = (r, what) => {
  const head = askedOf();
  sayResult(r, head === null ? `Added to the plan: ${what}.` : `${st.pawns[head].given} says yes: ${what}.`);
  if (r === true && head !== null) ui.msg.told = true;
};
const agendaNow = () => askOnce('agenda', () => Sim.agenda(st, st.player.pawn));
// The first morning: automatic planning off, the necessities as the day's routine, and the night for sleep.
function planBegin() {
  if (!Sim.plan || !st || played() < 0) return;
  Sim.setAuto(st, st.player.pawn, false);
  Sim.plan(st, st.player.pawn, 'routine', { kinds: DAILY_KINDS });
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
const HOLY_NAMES = { rite: 'The season’s rite', evening: 'The village evening' }; // hours the faith claims (sim/holytime)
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
// Why a task of the plan waits (Sim.planView's `waits`, VB-1651), in words; '' while it is worked or next.
const whenWords = (t) => {
  const d = Math.floor(t / Sim.DAY) - Math.floor(st.t / Sim.DAY);
  return d <= 0 ? `at ${clockHour(Math.floor(t % Sim.DAY))}` : d === 1 ? 'tomorrow' : `in ${fmtDays(d)}`;
};
function waitsWords(x) {
  if (!x) return '';
  if (x.why === 'hand') {
    const ago = x.since === null ? '' : `, begun ${fmtWork(Math.max(1, st.t - x.since))} ago`;
    return `Waits for the order given by hand (${commandWords(x)})${ago}: it goes first.`;
  }
  if (x.why === 'before') return `Waits its turn: number ${x.i + 1} in the plan is worked first.`;
  if (x.why === 'routine') return `Waits for the day’s routine (${kindName(x.kind).toLowerCase()}).`;
  if (x.why === 'vital')
    return `Waits for the household’s ${kindName(x.kind).toLowerCase()}, which nobody else is given today.`;
  if (x.why === 'sleep') return `Waits for the night to end, at ${clockHour(x.until)}.`;
  if (x.why === 'opens') return `Waits for ${x.what}, ${whenWords(x.t)}: nothing of it can be done before.`;
  if (x.why === 'unposted' && x.text) return `Cannot go on now: ${x.text}.`;
  if (x.why === 'unposted') return `Cannot go on now: there is no work open for “${kindName(x.kind)}” at present.`;
  return `Cannot go on: ${x.text}.`;
}
const taskEntry = (A, t) =>
  TILE_CHAINS[t.kind]
    ? (A && (A.plan || []).find((x) => x.kind === t.kind && x.site === t.site)) || null
    : agendaEntry(A, t.key);
const taskIcon = (t) =>
  (t.kind === 'outbuilding' || t.kind === 'upgrade') && t.what && LADDER[t.what] // the building's own icon (page/ui2build)
    ? LADDER[t.what].icon()
    : giftName(t) // a bridge or a church (page/ui2work)
      ? giftOf(t.what).icon()
      : TILE_CHAINS[t.kind]
        ? TILE_CHAINS[t.kind].icon()
        : actIcon(KIND_ICON[t.kind] || 'hoe');
const agendaEntry = (A, key) =>
  A
    ? (A.plan || []).find((x) => x.key === key) ||
      A.queue.find((x) => x.key === key) ||
      A.open.find((x) => x.key === key)
    : null;
function renderPlan() {
  if (!needsRead('plan')) return laneNow();
  const P = planNow();
  u2.plan.hidden = !P;
  if (!P) return (u2.pcard.hidden = u2.days.hidden = u2.ahead.hidden = u2.proj.hidden = true);
  const S = Sim.sleepOf(st),
    A = agendaNow(),
    owed = S ? Math.floor(S.owed) : 0,
    key = [
      Math.floor(st.t * 4),
      ui.pc,
      ui.days3,
      Sim.controlOf(st, st.player.pawn).auto,
      JSON.stringify(P),
      owed,
      ui.msg ? ui.msg.text : '',
      ui.pmove ? `${ui.pmove.from}>${ui.pmove.to}` : '',
      ui.pinfo || '',
      ui.planOff || ui.planAside ? 'off' : '', // the strip put away (page/ui2ahead)
      ui.brole || '', // the role its lanes are for
      ui.laneSpan || '',
      ui.laneBig ? 'big' : '', // the strip made larger
      ui.proj.on ? 'proj' : '', // the Projects panel in its place (page/ui2proj)
    ].join('|');
  if (!needsDraw('plan', key)) return laneNow();
  const now = P.now || {},
    chip = (pc, cls, inner, label) =>
      `<button type="button" class="u2-pc ${cls}" data-pc="${esc(pc)}" aria-pressed="${ui.pc === pc}" ` +
      `aria-label="${esc(label)}" title="${esc(label)}">${inner}</button>`;
  let h = P.routine
    .map((r) =>
      chip(
        `r:${r.kind}`,
        `${r.done ? 'done' : ''}${now.what === 'routine' && now.kind === r.kind ? ' on' : ''}`,
        actIcon(KIND_ICON[r.kind] || 'hoe'),
        `Every day: ${kindName(r.kind)}`,
      ),
    )
    .join('');
  h += chip(
    'sleep',
    `sleep${P.sleep ? '' : ' off'}${owed >= 16 ? ' v2' : owed >= 8 ? ' v1' : ''}${now.what === 'sleep' ? ' on' : ''}`,
    roundIcon(actIcon('idle'), owed >= 8 ? Math.round(S.owed) : ''), // an ordinary evening owes 6: the number shows once a night is owed
    'Sleep',
  );
  // work ordered for now, by hand: it goes before the plan
  const more = Sim.controlOf(st, st.player.pawn)
    .queue.map((q, i) =>
      q.plan
        ? ''
        : chip(
            `q:${i}`,
            `task queue${q.begun !== null ? ' on' : ''}`,
            `<s>!</s>${actIcon(KIND_ICON[String(q.target).split(':')[0]] || 'walk')}`,
            `Now: ${commandWords(q)}`,
          ),
    )
    .join('');
  // the tasks are on the Ahead lane (page/ui2ahead), each a bar in game days against its deadline; with none, the way to plan one
  const tail = more + (P.tasks.length ? '' : chip('empty', 'empty', roundIcon(goodIcon('tile'), '+'), 'Plan work'));
  if (tail) h += `<i class="u2-pdiv"></i>${tail}`;
  patchHTML(u2.plan, h);
  u2.pcard.hidden = !ui.pc;
  if (ui.pc) u2.pcard.innerHTML = planCard(P, A, S);
  renderDay(A, P);
  renderAhead(A, P);
  renderProjects();
}
// A chip of the plan's card: its icons, its number and its kind; its words a tap away (ui.pinfo: a fact's k, or 'all' under "i").
function planCard(P, A, S) {
  const [what, arg] = String(ui.pc).split(':'),
    btn = (act, label, extra = '') =>
      `<button type="button" class="u2-chip" data-hud="${act}"${extra}>${label}</button>`;
  let title,
    icon = '',
    facts = [],
    warn = '',
    acts = '';
  if (what === 'r') {
    const r = P.routine.find((x) => x.kind === arg);
    title = kindName(arg);
    icon = actIcon(KIND_ICON[arg] || 'hoe');
    facts.push({ k: 'every', icon: actIcon('round'), n: '', label: 'Every day', why: 'Every day, in the routine.' });
    if (r)
      facts.push(
        r.done
          ? {
              k: 'state',
              icon: actIcon('vok'),
              n: '',
              cls: 'v0',
              label: 'Done today',
              why: 'Seen to today: its icon is faded until tomorrow.',
            }
          : r.open
            ? { k: 'state', icon: actIcon('next'), n: '', label: 'Next', why: 'Next in turn today.' }
            : { k: 'state', icon: actIcon('wait'), n: '', label: 'Nothing yet', why: 'Nothing of it to do yet today.' },
      );
    else
      facts.push({ k: 'state', icon: actIcon('no'), n: '', label: 'Not in the routine', why: 'Not in the routine.' });
    if (r && !r.done) facts.push(...dayFacts(A, P, ui.pc));
    if (r) acts += btn('pdrop', `${actIcon('no')}Drop`, ` data-kind="${esc(arg)}" aria-label="Drop from the routine"`);
  } else if (what === 'sleep') {
    const owed = S ? S.owed : 0;
    ui.sleepWas = P.sleep || ui.sleepWas || SLEEP_HOURS;
    title = 'Sleep';
    icon = actIcon('idle');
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
            why: 'No hours for sleep: the plan’s work goes on through the night.',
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
    const out = DAILY_KINDS.filter((k) => !P.routine.some((r) => r.kind === k));
    if (out.length)
      acts += out
        .map((k) =>
          btn(
            'padd',
            `${actIcon('plus')}${esc(kindName(k))}`,
            ` data-kind="${esc(k)}" aria-label="${esc(`Every day: ${kindName(k)}`)}"`,
          ),
        )
        .join('');
  } else if (what === 't') {
    const i = +arg,
      t = P.tasks[i],
      e = t && taskEntry(A, t);
    if (!t) return ((ui.pc = null), '');
    title = laneShort(t);
    icon = `${taskIcon(t)}<s class="sq">${i + 1}</s>`;
    facts = [...laneTaskFacts(t, e, i), ...dayFacts(A, P, ui.pc, t)];
    // a reorder that would make another task worse waits here for the player's word (page/ui2ahead laneKnock): the task, the red
    // badge of its new verdict, the deadline and its day; the sentence behind "i"
    const pm = ui.pmove && ui.pmove.from === i ? ui.pmove : null;
    if (pm) {
      facts = [
        ...pm.worse.map((k) => ({
          k: 'knock',
          chip: false,
          icon: k.icon + laneVerdictIcon(k.to),
          cls: `v${VERDICT_TONE[k.to] || 0}`,
          why: `${laneKnockWords(k)} Move: change the order anyway. Keep: leave it as it is.`,
        })),
        ...facts,
      ];
      warn =
        '<div class="u2-knock">' +
        pm.worse
          .map(
            (k) =>
              `<button type="button" class="u2-kn" data-hud="pinfo" data-k="knock" aria-pressed="${ui.pinfo === 'knock'}" ` +
              `aria-label="${esc(laneKnockWords(k))}" title="${esc(laneKnockWords(k))}">${k.icon}` +
              `<span class="u2-fact v${VERDICT_TONE[k.to] || 0}">${laneVerdictIcon(k.to)}</span>` +
              `${laneDeadIcon(k.deadline)}<b>${esc(laneDayN(k.deadline.t))}</b></button>`,
          )
          .join('') +
        '</div>' +
        '<div class="u2-row2">' +
        btn(
          'pmove',
          `${actIcon(pm.to < i ? 'back' : 'next')}Move`,
          ` data-from="${i}" data-to="${pm.to}" data-sure="1" aria-label="Move ${pm.to < i ? 'earlier' : 'later'} anyway"`,
        ) +
        `${btn('pmovecancel', `${actIcon('pin')}Keep`, ' aria-label="Keep the order"')}</div>`;
    }
    acts +=
      (t.site >= 0 ? btn('fly', `${actIcon('target')}Show`, ` data-tile="${t.site}"`) : '') +
      btn('pmove', `${actIcon('back')}Earlier`, ` data-from="${i}" data-to="${i - 1}"${i > 0 ? '' : ' disabled'}`) +
      btn(
        'pmove',
        `Later${actIcon('next')}`,
        ` data-from="${i}" data-to="${i + 1}"${i < P.tasks.length - 1 ? '' : ' disabled'}`,
      ) +
      btn('premove', `${actIcon('no')}Remove`, ` data-i="${i}"`) +
      laneKeepButton(i);
  } else if (what === 'q') {
    const q = Sim.controlOf(st, st.player.pawn).queue[+arg];
    if (!q) return ((ui.pc = null), '');
    title = `Now: ${commandWords(q)}`;
    icon = `<s>!</s>${actIcon(KIND_ICON[String(q.target).split(':')[0]] || 'walk')}`;
    facts.push({
      k: 'hand',
      chip: false,
      icon: '<s>!</s>',
      why: 'Ordered by hand: it goes before the plan, and is not broken off for sleep.',
    });
    acts += btn('unqueue', q.begun !== null ? 'Stop' : 'Remove', ` data-i="${arg}"`);
  } else if (what === 'l') {
    const g = laneLyingCard(arg);
    if (!g) return ((ui.pc = null), '');
    ({ title, icon, facts, acts } = g);
  } else if (what === 's') {
    const g = laneSuggestCard(String(ui.pc).slice(2)); // a job's key may hold a colon
    if (!g) return ((ui.pc = null), '');
    ({ title, icon, facts, acts } = g);
  } else if (what === 'g') {
    const g = laneGapCard(+arg);
    if (!g) return ((ui.pc = null), '');
    ({ title, icon, facts, acts } = g);
  } else {
    title = 'Nothing planned';
    icon = goodIcon('tile');
    facts.push({
      k: 'how',
      chip: false,
      icon: goodIcon('tile'),
      why: `Tap the land where work is to be done, and add it to the plan. ${st.pawns[played()].given} does the day’s routine and then waits.`,
    });
  }
  const chips = factChips(facts, 'pinfo'),
    head =
      what === 't'
        ? `<button type="button" class="u2-pico" data-hud="pinfo" data-k="place" aria-pressed="${ui.pinfo === 'place'}" ` +
          `aria-label="Its place in the plan">${icon}</button>`
        : // the card's own icon folds it, as a second tap on what opened it does (the playtest of 12 Dec: the sleep card opened by the
          // lack-of-sleep alert would not close by any tap on the card)
          `<button type="button" class="u2-pico" data-pc="${esc(String(ui.pc))}" aria-label="Close: ${esc(title)}">${icon}</button>`;
  return (
    `<div class="u2-verdict">${head}<h2>${esc(title)}</h2>` +
    (facts.length ? factI('pinfo') : '') + // closed by a tap on its step again: no close button
    '</div>' +
    (chips ? `<div class="u2-facts">${chips}</div>` : '') +
    factWords(facts, 'pinfo') +
    (ui.msg ? `<p class="u2-msg${ui.msg.bad ? '' : ' ok'}">${esc(ui.msg.text)}</p>` : '') +
    warn +
    (acts && !warn ? `<div class="u2-row2">${acts}</div>` : '')
  );
}
