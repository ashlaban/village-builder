// @sys page/ui2lpop: the plan strip's bar panel (a tap unfolds it, an overlay with its arrow at the bar) and the drag of a task along its lane
// The small panel a tap on a bar unfolds (Kim, 2 Dec): an overlay like the map's panels, its arrow at the bar; the task's icon and name,
// its hours and when (icons first); on a task of the played pawn's own plan, its tools: who does it (the head names a member), remove,
// and "i" for the task's card. LANE_POPS: what each bar's panel shows, by its key ('t:i' a task of the plan, 'o:id:n' another's bar),
// filled as the lane is drawn. Page state: ui.lpop (the key unfolded), ui.lhands (the member list unfolded).
const LANE_POPS = {};
function laneWhen(t0, t1) {
  const D = Sim.DAY,
    [h0, h1] = Sim.WORK,
    days = Math.floor(t1 / D) - Math.floor(t0 / D),
    work = days * (h1 - h0) + Math.min(h1, Math.max(h0, t1 % D)) - Math.min(h1, Math.max(h0, t0 % D)),
    hh = (h) => String(h % D).padStart(2, '0'),
    a = Math.floor(t0 % D);
  return {
    days,
    work,
    when: days ? `${laneDayN(t0)}–${laneDayOf(t0, t1)}` : `${hh(a)}–${hh(Math.max(a + 1, Math.ceil(t1 % D)))}`,
  };
}
function lanePopHTML(key) {
  const X = LANE_POPS[key];
  if (!X) return '';
  const W = Number.isFinite(X.t0) && Number.isFinite(X.t1) ? laneWhen(X.t0, X.t1) : null,
    hours = X.hours !== undefined ? X.hours : W && W.work,
    fact = (icon, n) => `<span class="u2-fact">${icon}<b>${esc(n)}</b></span>`;
  let h = `<header>${X.icon}<b>${esc(X.name)}</b></header><div class="u2-facts">`;
  if (hours) h += fact(actIcon('clock'), fmtWork(Math.max(1, Math.round(hours)), 'short'));
  if (W) h += fact(actIcon(W.days ? 'day' : 'clock'), W.when);
  h += '</div>';
  if (X.i !== undefined) {
    const head = typeof bRoles === 'function' && bRoles().some((r) => r.k === 'household'),
      face = (m) => `<i class="u2-lface">${faceImg(m, 'face')}</i>`;
    h += '<div class="u2-ltools">';
    if (head)
      h +=
        `<button type="button" class="u2-fact" data-hud="lhands" aria-expanded="${!!ui.lhands}" aria-label="Who does it" title="Who does it">` +
        `${X.hands.length === 1 ? face(X.hands[0]) : X.hands.length ? `${face(X.hands[0])}<small>+${X.hands.length - 1}</small>` : ICON.people}</button>`;
    h +=
      `<button type="button" class="u2-fact" data-hud="premove" data-i="${X.i}" aria-label="Remove" title="Remove">${actIcon('no')}</button>` +
      `<button type="button" class="u2-fact" data-pc="t:${X.i}" aria-label="More" title="More"><b>i</b></button></div>`;
    if (head && ui.lhands)
      h +=
        '<div class="u2-lhands" role="group" aria-label="Who does it">' +
        `<button type="button" data-hud="lhand" data-i="${X.i}" aria-pressed="${!X.hands.length}" title="Whoever is free">${ICON.people}</button>` +
        bPawns()
          .filter((p) => p.ok || p.id === played())
          .map(
            (p) =>
              `<button type="button" data-hud="lhand" data-i="${X.i}" data-hand="${p.id}" aria-pressed="${X.hands.includes(p.id)}" ` +
              `title="${esc(st.pawns[p.id].given)}">${face(p.id)}</button>`,
          )
          .join('') +
        '</div>';
  }
  return h;
}
// The overlay placed over its bar, after the lane is drawn: above it, its arrow at the bar's middle; shut when the bar is gone.
function placeLanePop() {
  const el = u2.lpop,
    bar = ui.lpop && !u2.ahead.hidden ? u2.ahead.querySelector(`[data-lp="${ui.lpop}"]`) : null;
  if (!bar) {
    ui.lpop = ui.lhands = null;
    el.hidden = true;
    el.dataset.key = '';
    return;
  }
  const html = lanePopHTML(ui.lpop);
  if (el.dataset.key !== html) el.innerHTML = el.dataset.key = html;
  el.hidden = false;
  const r = bar.getBoundingClientRect(),
    w = el.offsetWidth,
    mid = Math.min(r.left + 11 + Math.max(0, r.width - 22) / 2, r.left + r.width / 2),
    left = Math.max(12, Math.min(innerWidth - w - 12, mid - w / 2));
  el.style.left = `${left}px`;
  el.style.bottom = `${innerHeight - r.top + 12}px`;
  el.style.setProperty('--ax', `${mid - left}px`);
}
Object.assign(UI_CLICKS, {
  lhands: () => {
    ui.lhands = !ui.lhands;
  },
  lhand: (d) => {
    // a face ticks that member in or out (several work it together, Kim 2 Dec); the people icon gives it to none (whoever is free)
    const X = Object.values(LANE_POPS).find((x) => x.i === +d.i),
      now = X ? X.hands : [],
      id = d.hand !== undefined ? +d.hand : null,
      hands = id === null ? [] : now.includes(id) ? now.filter((m) => m !== id) : [...now, id],
      r = playerPlan('hand', { i: +d.i, hand: hands.length ? hands : null });
    ui.aheadHTML = '';
    if (r !== true) sayResult(r, '');
  },
});
// A tap on a bar unfolds its panel (a second shuts it); a task of the plan slides along its lane to a new place in the order (Kim, 2 Dec).
const laneDrag = { el: null, x0: 0, on: false, at: 0 };
if (UI2) {
  u2.ahead.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lp]');
    if (!b || performance.now() - laneDrag.at < 300) return;
    ui.lpop = ui.lpop === b.dataset.lp ? null : b.dataset.lp;
    ui.lhands = null;
    ui.pc = null;
    ui.aheadHTML = '';
    redraw('plan');
  });
  u2.ahead.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.u2-lbar.mine');
    if (b) Object.assign(laneDrag, { el: b, x0: e.clientX, on: false });
  });
  addEventListener('pointermove', (e) => {
    const D = laneDrag;
    if (!D.el) return;
    const dx = e.clientX - D.x0;
    if (!D.on && Math.abs(dx) < 8) return;
    D.on = true;
    D.el.classList.add('drag');
    D.el.style.transform = `translateX(${dx}px)`;
  });
  addEventListener('pointerup', () => {
    const D = laneDrag,
      b = D.el;
    D.el = null;
    if (!b || !D.on) return;
    D.at = performance.now();
    const from = +b.dataset.i,
      mid = (r) => r.left + r.width / 2,
      x = mid(b.getBoundingClientRect()),
      // its place among the plan's tasks in its own lane: before the first it was dropped ahead of, else after the last
      row = [...b.closest('.u2-lane').querySelectorAll('.u2-lbar.mine')]
        .filter((o) => o !== b)
        .map((o) => ({ i: +o.dataset.i, x: mid(o.getBoundingClientRect()) }))
        .sort((p, q) => p.x - q.x),
      k = row.filter((o) => o.x < x).length,
      to =
        k < row.length
          ? row[k].i > from
            ? row[k].i - 1
            : row[k].i
          : row.length
            ? row[k - 1].i > from
              ? row[k - 1].i
              : row[k - 1].i + 1
            : from;
    b.style.transform = '';
    b.classList.remove('drag');
    if (to !== from) {
      ui.lpop = null;
      UI_CLICKS.pmove({ from, to });
      if (ui.pmove) ui.pc = `t:${from}`; // the knock-on waits for the player's word on the task's card
    }
    ui.aheadHTML = '';
    redraw('sheet', 'marks', 'plan');
  });
}
