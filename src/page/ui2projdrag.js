// @sys page/ui2projdrag: the Projects panel's bars dragged and its people changed: the plan is what the bars show, and what a move solves is said
// Kim, 28 Dec 2026 (thread "Make the plan panel intuitive on mobile"): no buttons that solve a trouble for the player. A bar is dragged at
// once, with no long press (as on the plan strip); while it is held the days its people are busy are shaded and a bubble over the finger
// says how it would stand there; placed right, that trouble is clearly solved: the head says so in green, and its rows with a tick. A new
// trouble is said in amber. Every move can be undone for a while. The move is the plan's (Sim.layStep, the plan op lay: sim/laying).
/** @typedef {{id: string, start: number, was: number, wide: number, pointer: number, x: number, x0: number, left: number, on: boolean}} ProjHeld
 *  the step held: the hour it stands at now and stood at, its bar's width then, the finger and where it began, and whether it has moved */
/** @typedef {{text: string, tone: 'won' | 'new', undo: object | null, rows: string[]}} ProjSaid what a move did, and the rows it solved all of */

const PROJ_SAID = 5000, // ms of the player's time that what a move did, and its Undo, stand in the head
  PROJ_SNAP = Sim.DAY / 4; // a bar begins on a quarter of a game day
let projTimer = 0;

// ---- what the rows show of it (page/ui2proj) ----
const projHolds = (P) => !!ui.proj.held && ui.proj.held.on && P.steps.some((s) => s.id === ui.proj.held.id);
// The held bar's classes: green where it stands well
const projHeld = (s) => {
  const H = ui.proj.held;
  return H && H.on && H.id === s.id ? ` drag${s.clash || s.late ? '' : ' ok'}` : '';
};
// Where the held bar stood, dashed; and the tick on a row whose troubles a move has solved
function projMoved(v, P, bars) {
  const H = ui.proj.held,
    b = projHolds(P) ? bars.find((x) => x.s.id === H.id) : null;
  if (b)
    return `<i class="u2-jwas" style="top:${projTop(b)}px;left:${projPx(projT(v, H.was))};width:${projPx(H.wide)}"></i>`;
  return projSolved(P) && bars.length
    ? `<i class="u2-jtick" style="left:${projPx(Math.max(0, bars[0].x - 11))}">✓</i>`
    : '';
}
const projSolved = (P) => !!ui.proj.said && ui.proj.said.rows.includes(P.key);
function projSaid() {
  const S = ui.proj.said;
  return S
    ? `<div class="u2-jhead ${S.tone}"><b role="status">${esc(S.text)}</b>` +
        (S.undo ? '<button type="button" class="u2-jundo" data-hud="projundo">Undo</button>' : '') +
        '</div>'
    : '';
}
// The people who may work a step, those who do lit; a step that cannot be planned yet shows only who would
const projCrew = (v, s) =>
  `<span class="u2-jcrew">${
    s.tasks.length
      ? v.hands
          .map(
            (m) =>
              `<button type="button" data-hud="projcrew" data-s="${esc(s.id)}" data-m="${m}" aria-pressed="${s.crew.includes(m)}" ` +
              `aria-label="${esc(Sim.fullName(st.pawns[m]))}">${faceImg(m, 'face')}</button>`,
          )
          .join('')
      : projFaces(s.crew)
  }</span>`;
// The bubble over the held bar: whom it finds busy and with what, how late it is, or that it fits
function projBubble(v) {
  const H = ui.proj.held,
    on = !!v && !!H && H.on;
  u2.projbub.hidden = !on;
  if (!on) return;
  const P = v.projects.find((x) => x.steps.some((s) => s.id === H.id)),
    s = P && P.steps.find((x) => x.id === H.id),
    bar = u2.proj.querySelector('.u2-jbar.drag');
  if (!s || !bar) return;
  const m = s.meets[0];
  u2.projbub.className = `u2-jbub${s.clash || s.late ? '' : ' ok'}`;
  u2.projbub.innerHTML = m
    ? `${projFaces(m.who)} busy: ${esc(
        projOf(
          v.projects.find((x) => x.key === m.key),
          m.label,
        ).replace(/^the /, ''),
      )}`
    : s.late
      ? `${projDays((s.end - s.win.close) / Sim.DAY)}d late`
      : H.start < s.start - 0.5 && s.start > st.t + 0.5
        ? `not before ${esc(laneDate(s.start))}`
        : s.takes && s.takes.need - s.takes.home > 0.5
          ? `${goodIcon('timber')} ${projN(s.takes.need - s.takes.home)} to fell`
          : `✓ ${s.win ? `${projDays((s.win.close - s.end) / Sim.DAY)}d spare` : 'fits'}`;
  const r = bar.getBoundingClientRect(),
    half = u2.projbub.offsetWidth / 2,
    mid = r.left + r.width / 2;
  u2.projbub.style.left = projPx(Math.min(innerWidth - half - 6, Math.max(half + 6, mid)));
  u2.projbub.style.top = projPx(r.top - 12);
}

// ---- a move ----
const projSteps = (v) => v.projects.flatMap((P) => P.steps);
// Step `id` moved: laid on the plan, and what it did said
function projMove(id, to) {
  const v = Sim.projectsView(st, played()),
    L = Sim.layStep(st, played(), id, to);
  if (!v || !L) return;
  // more or fewer trees while the cutting takes at least all that is felled: its amount follows (Kim, 30 Dec 2026: what it cuts is reserved)
  const s0 = projSteps(v).find((s) => s.id === id),
    cut = projSteps(v).find((s) => s.cuts !== null && s.count),
    trees = projSteps(v).reduce((n, s) => n + (s.kind === 'wood' && s.count ? s.count.n : 0), 0);
  if (to.n && s0.kind === 'wood' && s0.count && cut && cut.count.n >= trees * Sim.ECON.woodPerTrip) {
    const task = { firewood: playedHouse().f.house };
    L.lay.tasks.push({ task, n: Math.max(1, cut.count.n + (to.n - s0.count.n) * Sim.ECON.woodPerTrip) });
    L.undo.tasks.push({ task, n: cut.count.n });
  }
  const before = projTroubles(v),
    r = playerPlan('lay', L.lay);
  if (r !== true) return projSay({ text: cap(plainWords(String(r))), tone: 'new', undo: null, rows: [] });
  const P = v.projects.find((x) => x.steps.some((s) => s.id === id)),
    was = P.steps.find((s) => s.id === id),
    did = was.open
      ? 'is in the plan'
      : to.crew
        ? 'has other hands'
        : to.n
          ? to.n > was.count.n
            ? 'grows'
            : 'shrinks'
          : 'is moved';
  projDid(before, `✓ ${cap(projOf(P, was.label))} ${did}`, L.undo);
}
// What a change of the plan did, said in the head: the first trouble it solved of those `before`, and the first it caused; else `text`
function projDid(before, text, undo) {
  const now = projTroubles(Sim.projectsView(st, played())),
    won = [...before].filter(([k]) => !now.has(k)).map((x) => x[1]),
    later = (k, x) => before.has(k) && x.late > before.get(k).late + 1,
    lost = [...now]
      .filter(([k, x]) => !before.has(k) || later(k, x))
      .map(([k, x]) => (later(k, x) ? { ...x, bad: x.bad.replace('is too late', 'is later still') } : x)),
    low = (t) => t[0].toLowerCase() + t.slice(1),
    left = new Set([...now.values()].flatMap((x) => x.rows)); // still in another trouble: its row stays red
  projSay({
    text: won.length
      ? `✓ ${won[0].good}${lost.length ? `, but ${low(lost[0].bad)}` : ''}`
      : lost.length
        ? lost[0].bad
        : text,
    tone: lost.length ? 'new' : 'won',
    undo,
    rows: won.flatMap((x) => x.rows).filter((k) => !left.has(k)),
  });
}
function projSay(said) {
  clearTimeout(projTimer);
  ui.proj.said = said;
  if (said)
    projTimer = setTimeout(() => {
      ui.proj.said = null;
      redraw('plan', 'proj');
    }, PROJ_SAID);
  ui.aheadHTML = null;
  redraw('plan', 'proj');
}
UI_CLICKS.projundo = () => {
  const S = ui.proj.said;
  if (S && S.undo) playerPlan('lay', S.undo);
  projSay(null);
};
UI_CLICKS.projcrew = (d) => {
  const s = projSteps(Sim.projectsView(st, played())).find((x) => x.id === d.s),
    m = +d.m;
  if (!s) return;
  const crew = s.crew.includes(m) ? s.crew.filter((x) => x !== m) : [...s.crew, m];
  if (crew.length) projMove(s.id, { crew }); // the last one stays: work without anyone is not planned
};

// ---- a bar dragged ----
// The hour the held bar stands at with the finger where it is: a quarter day, or the edge of other work of the same people close by
function projSnap(H) {
  const v = Sim.projectsView(st, played()),
    s = v && projSteps(v).find((x) => x.id === H.id);
  if (!s) return H.start;
  const box = u2.proj.querySelector('.u2-jscroll'),
    t = H.was + ((H.x - H.x0 + box.scrollLeft - H.left) / PROJ_DAY) * Sim.DAY,
    long = s.end - s.start;
  let best = Math.round(t / PROJ_SNAP) * PROJ_SNAP,
    near = 0.3 * Sim.DAY;
  const edges = [st.t];
  for (const o of projSteps(v))
    if (o !== s && o.crew.some((m) => s.crew.includes(m))) edges.push(o.end, o.start - long);
  for (const e of edges) if (e >= st.t && Math.abs(e - t) < near) ((near = Math.abs(e - t)), (best = e));
  return Math.max(st.t, Math.min(v.yEnd - Sim.DAY, best));
}
function projPlace() {
  const H = ui.proj.held,
    to = projSnap(H);
  if (to === H.start && U2_DRAWN.has('proj')) return;
  H.start = to;
  redraw('plan', 'proj');
}
// Held at the timeline's edge, it scrolls on
function projEdge() {
  const H = ui.proj.held,
    box = H && H.on ? u2.proj.querySelector('.u2-jscroll') : null;
  if (!box) return;
  const r = box.getBoundingClientRect(),
    by = H.x > r.right - 26 ? 4 : H.x < r.left + 132 ? -4 : 0,
    was = box.scrollLeft;
  if (by) box.scrollLeft += by;
  if (box.scrollLeft !== was) {
    projPlace();
    redraw('plan', 'proj'); // the bubble goes with it
  }
  requestAnimationFrame(projEdge);
}
// The click a browser makes of a finger lifted, off a bar let go or off the hex a work was put on, as the panel comes up under it: not a tap
u2.proj.addEventListener(
  'click',
  (e) => {
    if (ui.proj.let) e.stopPropagation();
    ui.proj.let = false;
  },
  true,
);
u2.proj.addEventListener('pointerdown', (e) => {
  ui.proj.let = false;
  const b = /** @type {Element} */ (e.target).closest('[data-b]');
  if (!b || ui.proj.held || e.button) return;
  const v = Sim.projectsView(st, played()),
    s = v && projSteps(v).find((x) => x.id === /** @type {HTMLElement} */ (b).dataset.b);
  if (!s) return;
  ui.proj.held = {
    id: s.id,
    start: s.start,
    was: s.start,
    wide: b.getBoundingClientRect().width,
    pointer: e.pointerId,
    x: e.clientX,
    x0: e.clientX,
    left: u2.proj.querySelector('.u2-jscroll').scrollLeft,
    on: false,
  };
});
addEventListener('pointermove', (e) => {
  const H = ui.proj.held;
  if (!H || e.pointerId !== H.pointer) return;
  H.x = e.clientX;
  if (!H.on) {
    if (Math.abs(H.x - H.x0) < 5) return;
    H.on = true;
    u2.proj.setPointerCapture(e.pointerId);
    projSay(null);
    requestAnimationFrame(projEdge);
  }
  projPlace();
});
function projDrop(e) {
  const H = ui.proj.held;
  if (!H || e.pointerId !== H.pointer) return;
  ui.proj.held = null;
  if (!H.on) return;
  ui.proj.let = true;
  redraw('plan', 'proj');
  if (e.type === 'pointerup' && Math.abs(H.start - H.was) > 0.5) projMove(H.id, { start: H.start });
}
addEventListener('pointerup', projDrop);
addEventListener('pointercancel', projDrop);
u2.proj.addEventListener('touchmove', (e) => ui.proj.held && e.cancelable && e.preventDefault(), { passive: false });
u2.proj.addEventListener('keydown', (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest('[data-b]'),
    by = { ArrowLeft: -PROJ_SNAP, ArrowRight: PROJ_SNAP }[e.key];
  if (!b || !by) return;
  e.preventDefault();
  e.stopPropagation(); // the arrows move the map elsewhere
  const id = /** @type {HTMLElement} */ (b).dataset.b,
    s = projSteps(Sim.projectsView(st, played())).find((x) => x.id === id);
  if (s) projMove(id, { start: Math.max(st.t, s.start + by) });
});
