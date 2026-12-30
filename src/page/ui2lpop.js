// @sys page/ui2lpop: the plan strip's bar panel (a tap unfolds it, an overlay with its arrow at the bar) and the drag of a task along its lane
// The small panel a tap on a bar unfolds (Kim, 2 Dec): an overlay like the map's panels, its arrow at the bar; the task's icon and name,
// its hours and when (icons first); on a task of the played pawn's own plan, its tools: who does it (the head names a member), remove,
// and "i" for the task's card. LANE_POPS: what each bar's panel shows, by its key ('t:i' a task of the plan, 'o:id:n' another's bar),
// filled as the lane is drawn ('c:' and its first field's pin the fields of a crop, page/ui2crop). Page state: ui.lpop (the key unfolded),
// ui.lfield (the field picked in a crop's), ui.ledit (a crop's in Edit, page/ui2edit).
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
// ---- the task's steps (Kim, 3 Dec: "when you click a task you should see info about its steps") ----
// A task of the plan as its steps in order, each a chip: the walk out to it, the work of each of its jobs, and the carry home where the
// work's method hauls a load (Kim, 3 Dec: "include walking to the task as a step, and returning if there is something to carry or
// return"). A felling is walk / fell / carry, again for each load (Kim: "walk / fell / carry (/ walk / carry)"): its round the
// loads home of its whole. The jobs are a task at a tile's steps (sim/kinds goalSteps, as the layout's entry holds those left), a field
// project's steps after it to the sowing (entry.then), else the task's one job. A job done leaves the entry's list: the jobs seen are
// remembered by the task's pin id (page state, ui.laneSeen; laid again from the jobs left after a reload, as the pins).
// A step: {leg ('walk', 'work', 'carry', 'round'), kind (its job's), state ('done', 'now', 'next'), hours, f (the share done of the
// work under way), n (a count, "2/6"), rough (not posted yet: estimated), from (the hour it may begin), what (what it waits for then)}.
// The legs of job kind k as its method declares them (sim/methods: go, work, haul; a kind with no methods walks out and works).
const LANE_LEG = { go: 'walk', work: 'work', haul: 'carry' };
function laneLegs(k) {
  const K = Sim.KINDS[k],
    m = K && K.methods && K.methods.length ? K.methods[0].steps : null;
  if (!m) return ['walk', 'work'];
  const out = m.map((s) => LANE_LEG[s.prim]).filter(Boolean);
  return out.length ? out : ['walk', 'work'];
}
// The leg the pawn on job j is on now, or null: walking out, working, or walking home with its load.
function laneLegNow(j) {
  if (!j) return null;
  for (const a of st.agents)
    if (a && a.job === j)
      return a.leg && a.leg.kind === 'walk'
        ? a.hand
          ? 'carry'
          : 'walk'
        : a.leg && a.leg.kind === 'work'
          ? 'work'
          : null;
  return null;
}
function laneTaskSteps(t, e, id) {
  const jobs = [];
  if (e && e.steps && e.steps.length)
    for (const x of e.steps)
      jobs.push({ kind: x.kind, key: x.key, hours: x.hours.mid, rough: !!x.rough, from: x.from, what: x.what });
  else if (e && e.hours) jobs.push({ kind: e.kind || t.kind, key: e.key ?? t.key, hours: e.hours.mid, rough: false });
  if (e && e.then)
    for (const x of e.then.steps) jobs.push({ kind: x.kind, key: null, hours: x.hours.mid, rough: true });
  const seen = ui.laneSeen || (ui.laneSeen = new Map()),
    was = seen.get(id) || [],
    k0 = jobs.length ? jobs[0].kind : null,
    at = k0 === null ? was.length : was.indexOf(k0),
    done = at > 0 ? was.slice(0, at) : [];
  seen.set(id, [...done, ...jobs.map((x) => x.kind)]);
  const { f: farm } = playedHouse(),
    site = e && Number.isFinite(e.site) && e.site >= 0 ? e.site : t.site,
    home = farm ? farm.house : null,
    way = VB['sim/ahead'].walk(st, home, site) || 0, // one way, as the crow flies at a meadow's pace (as the lane's own walks)
    out = done.map((kind) => ({ leg: 'work', kind, state: 'done', hours: 0, f: 1 }));
  if (!jobs.length) return out;
  const j0 = jobs[0].key !== null && jobs[0].key !== undefined ? st.jobs.get(jobs[0].key) : null,
    legNow = laneLegNow(j0);
  // the walk out to it, once: the task's first step (a day's sleep at home between is ordinary, Kim: "start and end positions matter little")
  if (way > 0 && site !== home)
    out.push({
      leg: 'walk',
      kind: jobs[0].kind,
      state: legNow === 'walk' ? 'now' : legNow ? 'done' : 'next',
      hours: way,
      f: 0,
    });
  jobs.forEach((x, n) => {
    const j = x.key !== null && x.key !== undefined ? st.jobs.get(x.key) : null,
      whole = j ? (j.hours ?? (Sim.KINDS[j.kind] && Sim.KINDS[j.kind].hours) ?? 0) : 0,
      f = j && whole > 0 ? Math.min(1, VB['sim/progress'].doneOf(st, j, whole) / whole) : 0,
      legs = laneLegs(x.kind),
      loads = x.kind === 'wood' && t.kind === 'wood' && Number.isFinite(t.n) ? { got: t.got || 0, n: t.n } : null,
      trips = loads ? Math.max(1, Math.ceil(loads.n - loads.got - 1e-6)) : 1,
      first = n === 0,
      state = (leg) => {
        if (!first) return 'next';
        if (legNow) {
          const order = ['walk', 'work', 'carry'];
          return leg === legNow ? 'now' : order.indexOf(leg) < order.indexOf(legNow) ? 'done' : 'next';
        }
        return leg === 'work' && f >= 0.01 ? 'now' : 'next';
      };
    const base = { kind: x.kind, rough: x.rough, from: x.from, what: x.what },
      // a load's tree: what is left of the one under way, else a tree's hours (sim/wood WOOD_HOURS.fell)
      tree = Sim.KINDS[x.kind] ? Sim.KINDS[x.kind].hours : 0;
    out.push({
      ...base,
      leg: 'work',
      state: state('work'),
      hours: loads ? (j && whole > 0 ? whole * (1 - f) : tree) : x.hours,
      f: legNow === 'work' || !legNow ? f : 0,
    });
    if (legs.includes('carry') && site !== home && home !== null)
      out.push({ ...base, leg: 'carry', state: state('carry'), hours: way, f: 0 });
    // a felling's loads: the walk out, the tree and the carry home again for each load left (its count, of the whole)
    if (loads)
      out.push({
        ...base,
        leg: 'round',
        state: 'next',
        hours: (trips - 1) * (tree + 2 * way), // the loads after this one, each a walk out, a tree and a carry home
        n: `${Math.floor(loads.got + 1e-6)}/${loads.n}`,
        f: loads.got / loads.n,
        trips,
      });
  });
  return out;
}
// A step's icon: the walk, the work's own, the load carried home, the round of loads.
const laneStepIcon = (s) =>
  s.leg === 'walk'
    ? actIcon('walk')
    : s.leg === 'carry'
      ? actIcon('sack')
      : s.leg === 'round'
        ? actIcon('round')
        : actIcon(KIND_ICON[s.kind] || 'hoe');
// A step's line of words, shown on a tap of its chip: its name, then its state, its hours and what it waits for.
function laneStepWords(s) {
  const work = kindName(s.kind),
    h = (x) => fmtWork(Math.max(1, Math.round(x))),
    name =
      s.leg === 'walk' ? 'Walk there' : s.leg === 'carry' ? 'Carry it home' : s.leg === 'round' ? 'Each load' : work;
  if (s.state === 'done') return `${name}: done.`;
  const bits = [];
  if (s.leg === 'round')
    bits.push(
      `walk, ${work.toLowerCase()} and carry home again for each load; ${s.n.replace('/', ' of ')} loads home`,
      s.trips > 1 ? `about ${h(s.hours)} for the ${plural(s.trips - 1, 'load')} after this one` : 'this is the last',
    );
  else {
    if (s.state === 'now' && s.leg === 'work' && s.f >= 0.01) bits.push(`${Math.round(s.f * 100)}% done`);
    else if (s.state === 'now') bits.push('under way');
    if (s.hours > 0) bits.push(`about ${h(s.hours)}${s.leg === 'work' ? ' of work' : ''}${s.rough ? ', roughly' : ''}`);
  }
  if (s.leg === 'work' && Number.isFinite(s.from) && s.from > st.t)
    bits.push(`waits for ${s.what || 'its window'}, from ${laneDate(s.from)}`);
  return `${name}: ${bits.join('; ') || 'to come'}.`;
}
// The task's steps as the ring's unfold draws an act's (page/ui2place flowPart, flowArrow, flowSum; Kim, 3 Dec: "the same visual
// component as the steps for the action menu"): each step's icon, the arrow out of it with its hours left above, on to what the task
// ends in (its own icon; a felling's round of loads, home of the whole), and the sum of the hours left. A step done is faded and
// ticked, the one under way ringed and filled to its share done; each a button, its line of words below on a tap.
function laneStepsHTML(X) {
  if (!X.steps || !X.steps.length) return '';
  const left = (s) => (s.state === 'done' ? 0 : s.hours || 0),
    node = (s, n, icon, badge) =>
      `<button type="button" class="u2-rpart u2-lstep ${s.state} ${s.leg}${s.rough ? ' rough' : ''}${ui.lstep === n ? ' on' : ''}" ` +
      `data-hud="lstep" data-n="${n}" style="--f:${(s.state === 'done' ? 100 : s.state === 'now' || s.leg === 'round' ? s.f * 100 : 0).toFixed(0)}%" ` +
      `aria-label="${esc(laneStepWords(s))}" title="${esc(laneStepWords(s))}">${icon}` +
      `${s.state === 'done' ? '<s>✓</s>' : badge ? `<b>${esc(badge)}</b>` : ''}</button>`;
  let h = '';
  X.steps.forEach((s, n) => {
    if (s.leg === 'round')
      h += node(s, n, laneStepIcon(s), s.n); // the end: home, the loads of the whole
    else
      h +=
        node(
          s,
          n,
          laneStepIcon(s),
          s.state === 'now' && s.leg === 'work' && s.f >= 0.01 ? `${Math.round(s.f * 100)}%` : '',
        ) + flowArrow(left(s));
  });
  if (X.steps[X.steps.length - 1].leg !== 'round') h += `<span class="u2-rpart">${X.icon}</span>`; // what the task ends in
  const total = X.steps.reduce((t, s) => t + left(s), 0),
    on = Number.isInteger(ui.lstep) ? X.steps[ui.lstep] : null;
  return (
    `<div class="u2-runf u2-lflow" role="group" aria-label="Its steps">${h}${total > 0 ? flowSum(total) : ''}</div>` +
    (on ? `<p class="u2-lsay">${esc(laneStepWords(on))}</p>` : '')
  );
}
// The tools of a task's panel, or of the fields of a crop's (page/ui2crop): who does it (the head names a member), remove; `at` the attributes
// that name it to them, `off` the act that removes it; `before`, `after`: others beside them.
function laneToolsHTML(X, at, off, { before = '', after = '' } = {}) {
  const head = typeof bRoles === 'function' && bRoles().some((r) => r.k === 'household'),
    who = X.hands,
    face = (m) => `<i class="u2-lface">${faceImg(m, 'face')}</i>`;
  let h = `<div class="u2-ltools">${before}`;
  h += `<button type="button" class="u2-fact" data-hud="${off}" ${at} aria-label="Remove" title="Remove">${actIcon('no')}</button>${after}</div>`;
  if (head)
    h +=
      '<div class="u2-lhands" role="group" aria-label="Who does it">' +
      `<button type="button" data-hud="lhand" ${at} aria-pressed="${!who.length}" title="Whoever is free">${ICON.people}</button>` +
      bPawns()
        .filter((p) => p.ok || p.id === played())
        .map(
          (p) =>
            `<button type="button" data-hud="lhand" ${at} data-hand="${p.id}" aria-pressed="${who.includes(p.id)}" ` +
            `title="${esc(st.pawns[p.id].given)}">${face(p.id)}</button>`,
        )
        .join('') +
      '</div>';
  return h;
}
// A task's hours of work in short, on to those it takes if it goes slowly where these read otherwise: "1d", "1–2d", "7h–1d"
function laneHours(mid, most = mid) {
  const [a, b] = [mid, Math.max(mid, most || 0)].map((h) => fmtWork(Math.max(1, Math.round(h)), 'short'));
  return a === b ? a : `${a.at(-1) === b.at(-1) ? a.slice(0, -1) : a}–${b}`;
}
function lanePopHTML(key) {
  const X = LANE_POPS[key];
  if (!X) return '';
  const W = Number.isFinite(X.t0) && Number.isFinite(X.t1) ? laneWhen(X.t0, X.t1) : null,
    hours = X.hours !== undefined ? X.hours : W && W.work,
    fact = (icon, n) => `<span class="u2-fact">${icon}<b>${esc(n)}</b></span>`;
  let f = '';
  // its share done, as the ring says: a ring of its own, the number beside it
  if (X.frac > 0.005)
    f += fact(`<span class="u2-lpicon">${progRing(X.frac)}</span>`, `${Math.round(Math.min(1, X.frac) * 100)}%`);
  if (hours) f += fact(actIcon('clock'), laneHours(hours, X.most));
  if (W) f += fact(actIcon(W.days ? 'day' : 'clock'), W.when);
  // field work by the patch, a patch one of the field's 49 small hexes: how many the plan has done on the first day it stands on
  if (X.patches && X.patches.days.length) {
    const [d, n] = X.patches.days[0],
      day = d === Math.floor(st.t / Sim.DAY) ? 'today' : `on ${laneDayN(d * Sim.DAY)}`;
    f += fact(actIcon(KIND_ICON.plow), `${n} of ${X.patches.all} ${day}`);
  }
  if (X.spare) f += fact(actIcon('wait'), 'When there is time');
  const top = `<header><span class="u2-lpicon">${X.icon}${progRing(X.frac || 0)}</span><b>${esc(X.name)}</b></header>`;
  if (ui.ledit && X.work) return top + laneEditHTML(X);
  let h = top + (f ? `<div class="u2-facts">${f}</div>` : '') + (X.fields ? laneFieldsHTML(X) : laneStepsHTML(X));
  if (X.sown) h += `<p class="u2-lsay">${esc(X.sown)}</p>`;
  if (X.say) h += `<p class="u2-lsay">${esc(X.say)}</p>`; // a problem explained (Kim, 4 Dec): an overlap, a household task running late
  if (X.fields)
    h += laneFieldHTML(X, key) || laneToolsHTML(X, `data-k="${esc(key)}"`, 'lcropoff', { after: laneEditButton(X) });
  else if (X.i !== undefined)
    h += laneToolsHTML(X, `data-i="${X.i}"`, 'premove', {
      after:
        `<button type="button" class="u2-fact" data-pc="t:${X.i}" aria-label="More" title="More"><b>i</b></button>` +
        laneEditButton(X),
    });
  return h;
}
// The overlay placed over its bar, after the lane is drawn: above it, its arrow at the bar's middle; shut when the bar is gone.
function placeLanePop() {
  const el = u2.lpop,
    bar = ui.lpop && !u2.ahead.hidden ? u2.ahead.querySelector(`[data-lp="${ui.lpop}"]`) : null;
  if (!bar) {
    ui.lpop = ui.lstep = ui.lfield = ui.ledit = null;
    el.hidden = true;
    el.dataset.key = '';
    return;
  }
  const html = lanePopHTML(ui.lpop);
  if (el.dataset.key !== html) writeHTML(el, (el.dataset.key = html));
  el.hidden = false;
  const r = (bar.querySelector('.u2-lfsel') || bar).getBoundingClientRect(), // the field picked in a crop's bar, else the bar
    w = el.offsetWidth,
    mid = Math.min(r.left + 11 + Math.max(0, r.width - 22) / 2, r.left + r.width / 2),
    left = Math.max(12, Math.min(innerWidth - w - 12, mid - w / 2));
  el.style.left = `${left}px`;
  el.style.bottom = `${innerHeight - r.top + 12}px`;
  el.style.setProperty('--ax', `${mid - left}px`);
}
Object.assign(UI_CLICKS, {
  // a step's chip shows its line of words; a second tap shuts it
  lstep: (d) => {
    ui.lstep = ui.lstep === +d.n ? null : +d.n;
  },
  lhand: (d) => {
    // a face ticks that member in or out (several work it together, Kim 2 Dec); the people icon gives it to none (whoever is free)
    if (d.k) return laneCropHand(LANE_POPS[d.k], d.hand === undefined ? null : +d.hand); // a crop's fields (page/ui2crop)
    const X = Object.values(LANE_POPS).find((x) => x.i === +d.i);
    const now = X ? X.hands : [],
      id = d.hand !== undefined ? +d.hand : null,
      hands = id === null ? [] : now.includes(id) ? now.filter((m) => m !== id) : [...now, id],
      r = playerPlan('hand', { i: +d.i, hand: hands.length ? hands : null });
    ui.aheadHTML = '';
    if (r !== true) sayResult(r, '');
    else if (X) ui.lseek = { id: lanePinId(planNow().tasks[X.i]), field: false }; // its card stays open, on another's lane if need be
  },
});
// A tap on a bar unfolds its panel (a second shuts it); a task of the plan slides along its lane to a new place in the order (Kim, 2 Dec),
// or is dragged onto another lane, to be given to that member (Kim, 15 Dec: "I can't drag an unassigned task to a pawn").
// A finger picks a task up as it moves, like a mouse (Kim, 18 Dec: "Tasks should be draggable without long press"); the strip still
// scrolls from anywhere but a task's bar. A long press selects none of the panel's text (the browser's menu is stopped game-wide, page/input).
// A finger's tap slides a little too: a quick touch that ends near where it came down opens the card, though the bar began to follow it
// (Kim, 30 Dec: "I can’t edit, only drag the task": any slide of 8 px was a drag, let go where it stood).
const laneDrag = { el: null, lane: null, x0: 0, y0: 0, y: 0, on: false, at: 0, to: null, down: 0, far: 0 },
  LANE_TAP = { px: 20, ms: 300 };
function laneTap(b) {
  ui.lpop = ui.lpop === b.dataset.lp ? null : b.dataset.lp;
  ui.lstep = ui.lfield = ui.ledit = null;
  ui.pc = ui.msg = null;
  ui.aheadHTML = '';
  redraw('plan', 'marks'); // the task's pin on the map is ringed with its bar
}
u2.ahead.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lp]');
  if (b && performance.now() - laneDrag.at >= 300) laneTap(b);
});
u2.ahead.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.u2-lbar.mine');
  if (!b || e.button > 0) return;
  const down = e.pointerType === 'touch' ? performance.now() : -Infinity;
  Object.assign(laneDrag, { el: b, x0: e.clientX, y0: e.clientY, y: e.clientY, on: false, to: null, down, far: 0 });
});
// a task being dragged: the finger moves it, the strip does not scroll. Not before it is on its way: a finger trembles as it taps, and
// Safari makes no click of a touch whose move was stopped
u2.ahead.addEventListener(
  'touchmove',
  (e) => {
    if (laneDrag.on && e.cancelable) e.preventDefault();
  },
  { passive: false },
);
addEventListener('pointercancel', () => {
  const D = laneDrag;
  if (D.el) ((D.el.style.transform = ''), D.el.classList.remove('drag'));
  if (D.el && D.el.dataset.f) D.el.remove();
  if (D.to) D.to.classList.remove('drop');
  laneLandOff();
  D.el = D.to = null;
  D.on = false;
});
// The game hour bar b, let go where it hangs over `lane`, would begin at: by its left edge, as the span plans (page/ui2ahead
// laneStartAt: a quarter of an hour on a day's span; on a week's, the half working day's first hour free that day).
function laneLetGo(b, lane) {
  const box = lane.getBoundingClientRect(),
    m = lane.dataset.m;
  return laneStartAt(
    ui.laneS,
    ((b.getBoundingClientRect().left - box.left) / box.width) * 100,
    m === 'u' || m === 'w' ? null : +m,
    +b.dataset.i,
  );
}
// Where a dragged task will land (Kim, 18 Dec: "highlight where the task is about to land, not only the lane"): an outline of the bar on
// the lane it would go to, at the start the drop would set (laneLetGo), with that start's hour.
let laneLandEl = null;
function laneLandOff() {
  if (laneLandEl) laneLandEl.remove();
  laneLandEl = null;
}
function laneLand(b, lane) {
  const S = ui.laneS;
  if (!S) return laneLandOff();
  const slot = laneFieldSlot(b, lane), // a field over its own crop's line (page/ui2crop)
    t = slot ? slot.t : laneLetGo(b, lane),
    h = t - Math.floor(t / Sim.DAY) * Sim.DAY,
    hm = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`,
    // named as the strip's head names days: the hour on a day's span, the day and hour on a week's, the day on the season's
    day = Math.floor(t / Sim.DAY) === S.day0 ? 'Today' : String(Sim.cal(t).sday + 1),
    say = S.n === 1 ? hm : S.n > 4 ? day : `${day} ${hm}`;
  if (!laneLandEl) ((laneLandEl = document.createElement('div')), (laneLandEl.className = 'u2-lland'));
  if (laneLandEl.parentNode !== lane) lane.appendChild(laneLandEl);
  Object.assign(laneLandEl.style, {
    left: lanePct(S.x(t)),
    top: `${b.offsetTop}px`,
    width: `${b.offsetWidth}px`,
    height: `${b.offsetHeight}px`,
  });
  laneLandEl.dataset.hm = say;
}
// The lane a dragged task would be given to, under the pointer's height: a member the head may give work to (the Who-does-it faces),
// or the unassigned row; none if the plan is not the household's, or it is the lane the task came from.
function laneDropAt(from, y) {
  const row = [...u2.ahead.querySelectorAll('.u2-lane[data-m]')].find((o) => {
    const r = o.getBoundingClientRect();
    return y >= r.top && y < r.bottom;
  });
  if (!row || row === from) return null;
  const m = row.dataset.m;
  if (!(typeof bRoles === 'function' && bRoles().some((r) => r.k === 'household'))) return null;
  if (m === 'w') return null; // the household's own, when there is time: a task is given to nobody by dropping it there
  if (m !== 'u' && !bPawns().some((p) => p.ok && p.id === +m)) return null;
  return row;
}
addEventListener('pointermove', (e) => {
  const D = laneDrag;
  if (!D.el) return;
  const dx = e.clientX - D.x0,
    dy = e.clientY - D.y0;
  D.far = Math.max(D.far, Math.hypot(dx, dy));
  if (!D.on && D.far < 8) return;
  // a field picked in the crop's card comes off the bar alone (page/ui2crop)
  if (!D.on) D.el = laneFieldPiece(D.el, D.x0) || D.el;
  else if (!D.el.isConnected && D.lane) D.lane.appendChild(D.el); // the strip was drawn anew meanwhile
  D.on = true;
  D.y = e.clientY;
  D.lane = D.el.closest('.u2-lane');
  D.el.classList.add('drag');
  D.el.style.transform = `translate(${dx}px, ${dy}px)`;
  const to = laneDropAt(D.el.closest('.u2-lane'), e.clientY);
  if (to !== D.to) {
    if (D.to) D.to.classList.remove('drop');
    if (to) to.classList.add('drop');
    D.to = to;
  }
  const own = D.el.closest('.u2-lane');
  if (!to && own.dataset.m === 'w') laneLandOff();
  else laneLand(D.el, to || own);
});
addEventListener('pointerup', () => {
  const D = laneDrag,
    b = D.el;
  D.el = null;
  if (!b || !D.on) return;
  D.at = performance.now();
  if (!b.isConnected && D.lane) D.lane.appendChild(b);
  laneLandOff();
  if (D.to) D.to.classList.remove('drop');
  const lane = b.closest('.u2-lane'),
    onto = laneDropAt(lane, D.y);
  D.to = null;
  if (!b.dataset.f && D.far < LANE_TAP.px && D.at - D.down < LANE_TAP.ms) {
    b.style.transform = '';
    b.classList.remove('drag');
    return laneTap(b);
  }
  if (LANE_POPS[b.dataset.lp] && LANE_POPS[b.dataset.lp].fields) {
    laneCropDrop(b, lane, onto);
    b.style.transform = '';
    b.classList.remove('drag');
    if (b.dataset.f) b.remove();
    ui.aheadHTML = '';
    redraw('marks', 'plan');
    return;
  }
  laneApart(LANE_POPS[b.dataset.lp]);
  if (onto) {
    // dropped on another lane: given to that member in place of the lane it came from (the others working it with it stay), or to no
    // one on the unassigned row
    const i = +b.dataset.i,
      X = Object.values(LANE_POPS).find((x) => x.i === i),
      was = lane.dataset.m === 'u' || lane.dataset.m === 'w' ? null : +lane.dataset.m,
      m = onto.dataset.m === 'u' ? null : +onto.dataset.m,
      hands = m === null ? [] : [...new Set([...(X ? X.hands : []).filter((h) => h !== was), m])],
      // planned to begin where it was let go, as on its own lane: reckoned before it changes hands, from the lanes as they are drawn
      at = ui.laneS ? laneLetGo(b, onto) : null,
      r = playerPlan('hand', { i, hand: hands.length ? hands : null });
    if (r === true && at !== null) playerPlan('start', { i, start: at });
    b.style.transform = '';
    b.classList.remove('drag');
    ui.lpop = null;
    ui.aheadHTML = '';
    if (r !== true) sayResult(r, '');
    redraw('marks', 'plan');
    return;
  }
  if (lane.dataset.m === 'w') {
    // let go on its own row: still when there is time
    b.style.transform = '';
    b.classList.remove('drag');
    return;
  }
  const from = +b.dataset.i,
    { left, width } = b.getBoundingClientRect(),
    // where it was let go: the hour under its left edge, the hour it is planned to begin at (Kim, 17 Dec: "I should be able to specify
    // the precise time it should start"); the pawn still begins it early when free, or late when the work before it runs over
    start = ui.laneS ? laneLetGo(b, lane) : null,
    // its place among the plan's tasks in its own lane: before the first it was dropped ahead of, else after the last
    to = lanePlaceAt(lane, left + width / 2, [from]);
  b.style.transform = '';
  b.classList.remove('drag');
  if (start !== null) {
    const r = playerPlan('start', { i: from, start });
    if (r !== true) sayResult(r, '');
  }
  if (to !== from) {
    ui.lpop = null;
    UI_CLICKS.pmove({ from, to });
    // the knock-on waits for the player's word on the task's card; else the strip shows the new order, and no card opens
    if (ui.pmove) ui.pc = `t:${from}`;
    else if (!ui.msg || !ui.msg.bad) ui.pc = ui.msg = null;
  }
  ui.aheadHTML = '';
  redraw('marks', 'plan');
});
