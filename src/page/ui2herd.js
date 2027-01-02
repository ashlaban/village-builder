// @sys page/ui2herd: the animal planning mode (Kim, 30 Dec 2026): the meadows mown year by year on the map, over the herd that eats their hay
// ======== the animal planning mode ========
// Plan's submode Animal planning, made as the crop planning mode is (page/ui2cropplan; Kim: "very similar in feel to the farm mode"): every
// meadow of the played farm wears its hay of the year chosen, the hours of making it and the years it is mown in; the paper below has a
// tab a year and all years together. With the scythe held, a tap or a stroke over the meadows not mown that year puts them in, from that
// year on, and free ground becomes a new meadow; with the eye the map is only looked at. Below, each animal is a cell, whose tap or
// swipe sends it to slaughter at that autumn's count or keeps it. All it shows is reckoned by the sim (sim/herdlook) and every change is
// an act of the head (the verb herdPlan; project and dropProject for a meadow not made yet): nothing is kept here but what is open.
/** @typedef {{plan: object[], made?: number, dropped?: number}} HerdPast what an undo lays again: `made`: a new meadow begun since, `dropped`:
 *    one given up */
/** @typedef {{row: string, from: number, on: boolean, plan: Parameters<typeof herdLay>[0], base: number[], last: number}} HerdSwipe the row and cell
 *    a finger went down on, whether it culls or keeps, the plan before and that row's culls in it, the cell the finger is on */
// The rows of the herd (sim/herdpicks): the icon, their name, the name of one
const HERD_KINDS = {
  cow: ['cow', 'Cows', 'cow'],
  ox: ['cow', 'Oxen', 'ox'],
  bull: ['cow', 'Bulls', 'bull'],
  young: ['calf', 'Young', 'young beast'],
  ewe: ['sheep', 'Ewes', 'ewe'],
  ram: ['sheep', 'Rams', 'ram'],
  lamb: ['lamb', 'Lambs', 'lamb'],
};
const HAY_HUE = '#ecc65d',
  REST_HUE = '#cfd8b4',
  HERD_FREE = 8; // the most new meadows offered at once
const herdSim = () => Sim.herdLook(st, playedHouse().hh.id);
function herdMode(on = true) {
  if (on === !!ui.herd) return;
  ui.herd = on
    ? { view: 'hay', year: 0, total: false, tool: false, sel: -1, past: [], at: 0, say: null, hit: -1, swipe: null }
    : null;
  if (on) {
    ui.tab = ui.msg = null;
    projOpen(false);
    closePlace();
    const L = herdSim(),
      { f } = playedHouse();
    cropsView(f, L && L.meadows.length ? L.meadows.map((m) => m.tile) : [f.house]);
  }
  redraw('marks', 'modes', 'herd', 'plan', 'placing');
}
// Whether the mode is on still, as the crops' (cropsOn)
function herdOn() {
  if (ui.herd && (ui.tab || ui.bmode || ui.place || ui.at >= 0 || ui.panel || ui.proj.on)) herdMode(false);
  return !!ui.herd;
}
const herdAct = (verb, args) => Sim.head(st, st.player.pawn, verb, args);
function herdSay(text) {
  ui.herd.say = { text, until: performance.now() + 3500 };
  redraw('herd');
}
const herdRefused = (r) => herdSay(`${cap(plainWords(String(r)))}.`);
// The head's plan laid out as `plan`; the one before is kept for the undo. True when done.
function herdLay(plan, was = Sim.herdLists(herdSim()), more = {}) {
  const r = herdAct('herdPlan', { years: plan });
  if (r !== true) return (herdRefused(r), false);
  ui.herd.say = null;
  if (was) ui.herd.past.push({ plan: was, ...more });
  redraw('herd', 'marks', 'plan');
  return true;
}
const herdProject = (i) =>
  VB['sim/projects']
    .projectsOf(st, 'household', playedHouse().hh.id)
    .find((p) => p.what === 'meadow' && p.steps[0].place === i);
// The meadow on tile i mown in the year chosen and those after it. True when something changed.
function herdMow(i) {
  const C = ui.herd,
    L = herdSim(),
    m = L && L.meadows.find((x) => x.tile === i);
  if (!m || m.mow[C.year]) return false;
  if (!C.year && !L.open) return (herdSay('The haymaking is over for this year. Mow it from next year.'), false);
  const plan = Sim.herdLists(L);
  for (let y = C.year; y < plan.length; y++) if (!plan[y].mow.includes(i)) plan[y].mow.push(i);
  C.hit = i;
  return herdLay(plan);
}
// A new meadow begun on tile i, mown from the year chosen
function herdBegin(i) {
  const C = ui.herd,
    was = Sim.herdLists(herdSim()),
    r = herdAct('project', { what: 'meadow', tile: i });
  if (r !== true) return herdRefused(r);
  const L = herdSim();
  if (!L.meadows.some((m) => m.tile === i)) return herdSay('The ground is another’s to mow.');
  const plan = was.map((y) => ({ ...y, mow: [...y.mow] }));
  for (let y = L.open ? C.year : Math.max(1, C.year); y < plan.length; y++) plan[y].mow.push(i);
  C.past.push({ plan: was, made: i });
  herdAct('herdPlan', { years: plan });
  C.hit = i;
  herdSay('A new meadow: its clearing is in Projects now.');
  redraw('marks', 'plan');
}
// The last change taken back
function herdUndo() {
  const C = ui.herd,
    was = C.past.pop();
  if (!was) return;
  C.say = null;
  if (was.dropped !== undefined) herdAct('project', { what: 'meadow', tile: was.dropped });
  herdLay(was.plan, null);
  if (was.made !== undefined) {
    const p = herdProject(was.made);
    if (p) herdAct('dropProject', { id: p.id });
    if (C.sel === was.made) C.sel = -1;
  }
  C.year = Math.min(C.year, was.plan.length - 1);
  redraw('herd', 'marks');
}
// The meadow picked taken out of the plan: mown in no year still open; one not made yet is given up. The scythe can put it back.
function herdBin() {
  const C = ui.herd,
    L = herdSim(),
    i = C.sel,
    p = herdProject(i),
    was = Sim.herdLists(L),
    plan = was.map((y, n) => (n || L.open ? { ...y, mow: y.mow.filter((t) => t !== i) } : y));
  C.sel = -1;
  if (!herdLay(plan, was, p ? { dropped: i } : {})) return;
  if (p) herdAct('dropProject', { id: p.id });
  herdSay(p ? 'The new meadow is given up.' : 'The meadow is out of the plan.');
  redraw('marks');
}
// One year more, as the last with the culls by the count's own rule, or one fewer
function herdYears(by) {
  const C = ui.herd,
    was = Sim.herdLists(herdSim()),
    n = was.length + by;
  if (n < 1 || n > Sim.HERD_YEARS) return;
  const plan =
    by < 0 ? was.slice(0, n) : [...was, { ...was[was.length - 1], mow: [...was[was.length - 1].mow], cull: {} }];
  if (!herdLay(plan, was)) return;
  C.year = by > 0 ? n - 1 : Math.min(C.year, n - 1);
  C.total = false;
}
Object.assign(UI_CLICKS, {
  herdyear: (d) => {
    const C = ui.herd;
    C.total = d.k === 'total';
    if (C.total) C.tool = false;
    else C.year = +d.k;
    redraw('herd', 'marks');
  },
  herdyears: (d) => herdYears(+d.by),
  herdscythe: () => {
    const C = ui.herd;
    C.tool = !C.tool;
    C.total = false;
    C.sel = -1;
    redraw('herd', 'marks');
  },
  herdlook: () => {
    ui.herd.tool = false;
    redraw('herd', 'marks');
  },
  herdundo: () => herdUndo(),
  herdbin: () => (ui.herd.view === 'grass' ? grassBin() : herdBin()),
  herdmow: (d) => {
    const i = ui.herd.sel,
      y = +d.y,
      L = herdSim(),
      plan = Sim.herdLists(L);
    if (!y && !L.open) return herdSay('The haymaking is over for this year.');
    plan[y].mow = plan[y].mow.includes(i) ? plan[y].mow.filter((t) => t !== i) : [...plan[y].mow, i];
    herdLay(plan);
  },
});

// ---- on the map ----
// The marks of the mode, in place of the map's others (page/ui2land landMarks)
function herdMarks() {
  if (ui.herd.view === 'grass') return grassMarks();
  if (!needsRead('marks')) return;
  const C = ui.herd,
    L = herdSim();
  if (
    !needsDraw('marks', `herd|${Math.floor(st.t)}|${JSON.stringify([L && L.meadows, C.year, C.total, C.tool, C.sel])}`)
  )
    return;
  const marks = [];
  if (L) {
    herdYearIn(L);
    const y = C.year,
      size = Math.min(17, Math.floor(58 / L.years)),
      scythe = actIcon(KIND_ICON.mow),
      strip = (m) =>
        `<span class="u2-cropyr" style="--s:${size}px">${m.mow
          .map((on, n) => `<i class="${C.total || n === y ? 'on' : ''}">${on ? scythe : ''}</i>`)
          .join('')}</span>`;
    for (const m of L.meadows) {
      const cls = `${C.sel === m.tile ? 'sel ' : ''}${C.hit === m.tile ? 'pop ' : ''}`;
      if (C.total) {
        const n = m.mow.filter(Boolean).length,
          h = addUp(m.hours.filter((_, k) => m.mow[k]));
        marks.push(cropMark(m.tile, cls, `<em>${n ? fmtWork(h, 'short') : ''}</em>${n * m.hay || 'rest'}${strip(m)}`));
      } else if (m.mow[y]) {
        const over = !y && m.done;
        marks.push(
          cropMark(
            m.tile,
            cls,
            `<em>${over ? '' : fmtWork(m.hours[y], 'short')}</em>${over ? `<u>${actIcon('vok')}</u>` : m.hay}${strip(m)}`,
            HAY_HUE,
          ),
        );
      } else if (C.tool && (y || L.open))
        marks.push(cropMark(m.tile, 'free', `+${m.hay}<em>${fmtWork(m.hours[y], 'short')}</em>`));
      else marks.push(cropMark(m.tile, cls, `<em></em>rest${strip(m)}`, REST_HUE));
    }
    if (C.tool)
      for (const g of Sim.newMeadows(st, playedHouse().hh.id, HERD_FREE))
        marks.push(cropMark(g.tile, 'free', `+${g.hay}<em>${fmtWork(g.hours, 'short')}</em>`));
  }
  C.hit = -1;
  ui.pins = [];
  u2Marks(marks);
}
// The year chosen, kept among those shown; the turn of the year forgets what could be undone
function herdYearIn(L) {
  const C = ui.herd;
  if (C.at && C.at !== L.from) C.past = [];
  C.at = L.from;
  C.year = Math.max(0, Math.min(L.years - 1, C.year));
}
// A tap on the map in the mode: tile i
function herdTap(i) {
  if (ui.herd.view === 'grass') return grassTap(i);
  const C = ui.herd,
    L = herdSim(),
    own = L && L.meadows.find((m) => m.tile === i);
  C.say = null;
  if (own && (!C.tool || own.mow[C.year])) C.sel = C.sel === i ? -1 : i;
  else {
    C.sel = -1;
    if (own) herdMow(i);
    else if (C.tool && u2Anchor.has(`crop${i}`)) herdBegin(i);
  }
  redraw('herd', 'marks');
  return true;
}
// With the scythe held, a press on a meadow not mown is a stroke that mows those it goes over, as one change; elsewhere the map moves
const herdEdGrab = mapGrab;
mapGrab = (sx, sy) => {
  if (!ui.herd || ui.herd.view === 'grass' || !u2Live()) return herdEdGrab(sx, sy);
  const C = ui.herd,
    L = C.tool && !C.total && herdSim(),
    under = (x, y) => loc(...toWorld(x, y), [0, 0]),
    from = under(sx, sy);
  if (!L || !L.meadows.some((m) => m.tile === from && !m.mow[C.year])) return null;
  const done = new Set(),
    before = C.past.length;
  return (x, y, first) => {
    if (first === true || first === 'cancel') return;
    for (const i of [from, under(x, y)]) {
      if (done.has(i)) continue;
      done.add(i);
      herdMow(i);
      C.past.length = Math.min(C.past.length, before + 1); // one stroke, one undo
    }
    C.sel = -1;
    renderHud();
  };
};

// ---- the herd, a cell an animal ----
// The cells of a row of n animals, [the first's place, how many]: one each while they fit, HERD_CELLS of them; beyond that two and two put
// together from the left, then fours, eights (Kim, 30 Dec 2026: "in batches, first of two, then of four, but do it adaptively"). The last stay
// single, so that any number can be picked.
const HERD_CELLS = 8;
function herdCells(n) {
  const count = [n], // of cells of 1, 2, 4... animals
    of = (i) => count[i] || 0;
  for (let k = n; k > HERD_CELLS; k--) {
    const i = [4, 3, 2].map((most) => count.findIndex((q) => q >= most)).find((q) => q >= 0);
    count[i] -= 2;
    count[i + 1] = of(i + 1) + 1;
  }
  const out = [];
  let at = 0;
  for (let i = count.length - 1; i >= 0; i--)
    for (let q = 0; q < of(i); q++) {
      out.push([at, 2 ** i]);
      at += 2 ** i;
    }
  return out;
}
// Whether a cell goes: half its animals or more
const herdGoes = (r, [from, n]) => r.goes.filter((i) => i >= from && i < from + n).length * 2 >= n;
// The cells of row k from the one the finger went down on to cell j sent to slaughter, or kept, as the first was set
function herdSwipe(j) {
  const C = ui.herd,
    s = C.swipe,
    r = herdSim().look[C.year].rows.find((q) => q.k === s.row);
  if (!r) return;
  const cells = herdCells(r.n).slice(Math.min(s.from, j), Math.max(s.from, j) + 1),
    go = new Set(s.base);
  for (const [from, n] of cells) for (let i = from; i < from + n; i++) s.on ? go.add(i) : go.delete(i);
  const plan = s.plan.map((y, n) =>
      n === C.year ? { ...y, cull: { ...y.cull, [s.row]: [...go].sort((a, b) => a - b) } } : y,
    ),
    done = herdLay(plan, C.past.at(-1)?.plan === s.plan ? null : s.plan),
    now = done && herdSim().look[C.year].rows.find((q) => q.k === s.row);
  if (now && !s.on && now.forced.some((i) => cells.some(([from, n]) => i >= from && i < from + n)))
    herdSay('The byre has no room for more cattle.');
}
const herdCell = (e) => e.target.closest?.('.u2-hcells button');
u2.herd.addEventListener('pointerdown', (e) => {
  const b = herdCell(e);
  if (!b || !ui.herd) return;
  e.preventDefault();
  const C = ui.herd,
    L = herdSim(),
    row = b.parentNode.dataset.row,
    r = L.look[C.year].rows.find((q) => q.k === row),
    from = [...b.parentNode.children].indexOf(b);
  if (!r) return;
  C.swipe = { row, from, on: !herdGoes(r, herdCells(r.n)[from]), plan: Sim.herdLists(L), base: r.goes, last: from };
  herdSwipe(from);
  renderHud();
});
addEventListener('pointermove', (e) => {
  const s = ui.herd && ui.herd.swipe,
    row = s && u2.herd.querySelector(`.u2-hcells[data-row="${s.row}"]`);
  if (!row) return;
  const cells = [...row.children];
  let j = cells.findIndex((c) => e.clientX <= c.getBoundingClientRect().right);
  if (j < 0) j = cells.length - 1;
  if (j === s.last) return;
  s.last = j;
  herdSwipe(j);
  renderHud();
});
addEventListener('pointerup', () => ui.herd && (ui.herd.swipe = null));
// a swipe the phone took for itself (page/away) picks nothing: the plan is as it was
addEventListener('pointercancel', () => {
  const C = ui.herd,
    s = C && C.swipe;
  if (!s) return;
  C.swipe = null;
  if (C.past.at(-1)?.plan === s.plan) C.past.pop();
  herdLay(s.plan, null);
  renderHud();
});
// by the keyboard: a click no finger made
u2.herd.addEventListener('click', (e) => {
  const b = herdCell(e);
  if (!b || e.detail || !ui.herd) return;
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  ui.herd.swipe = null;
});

// ---- the paper below ----
const hayNet = (v) => (v < 0 ? minus(-v) : String(v)),
  netOf = (v) => `<b class="${v < 0 ? 'bad' : 'good'}">${hayNet(v)}</b>`;
function herdYearBody(L) {
  const q = L.look[ui.herd.year],
    hay = q.barn + q.mown - q.spoils,
    sums = [
      [L.spring && !ui.herd.year ? 'In spring' : 'In barn', q.barn],
      ['Mown', q.mown],
      ['Spoils', minus(q.spoils)],
      ['Eaten', minus(q.eaten)],
      [q.left < 0 ? 'Missing' : 'Left over', Math.abs(q.left), q.left < 0 ? 'bad' : ''],
    ];
  let eaten = 0;
  const rows = q.rows.map((r) => {
    const [icon, name, one] = HERD_KINDS[r.k],
      kept = r.n - r.goes.length,
      cells = herdCells(r.n).map((c) => {
        const [from, n] = c,
          go = herdGoes(r, c),
          stay = n - r.goes.filter((i) => i >= from && i < from + n).length;
        eaten += stay * r.each;
        const none = !go && eaten > hay + stay * r.each * 0.5,
          who = n > 1 ? `${n} ${name.toLowerCase()}` : (r.who[from] && r.who[from].name) || `1 ${one}`;
        const wide = (1 + 0.35 * Math.log2(n)).toFixed(2),
          says = `${esc(who)}: ${go ? 'slaughtered in autumn' : none ? 'no hay' : 'kept'}`;
        return (
          `<button type="button" class="${n > 1 ? 'many ' : ''}${go ? 'go' : none ? 'un' : ''}" style="flex-grow:${wide}"` +
          ` aria-pressed="${go}" aria-label="${says}">${goodIcon(icon)}${n > 1 ? `<i>${n}</i>` : ''}</button>`
        );
      });
    return (
      `<div class="u2-hrow" data-key="${r.k}"><span>${name}</span>` +
      `<div class="u2-hcells${r.n > 2 * HERD_CELLS ? ' num' : ''}" data-row="${r.k}">${cells.join('')}</div>` +
      `<b>${kept}</b><b>${Math.round(kept * r.each)}</b></div>`
    );
  });
  return (
    `<div class="u2-hsum">${sums.map(([name, v, cls = '']) => `<span>${name}<b class="${cls}">${v}</b></span>`).join('')}</div>` +
    `<div class="u2-hrow head"><span>Herd</span><span>${rows.length ? 'Tap or swipe to cull' : 'No animals'}</span><span>Kept</span><span>Hay</span></div>` +
    rows.join('')
  );
}
function herdMeadowBody(L, m) {
  const C = ui.herd,
    many = (g) => m.mow.map((on, y) => (on ? g(y) : '–')),
    n = m.mow.filter(Boolean).length,
    line = (name, cells, sum) => cropLine(name, cells, sum);
  return [
    line(
      m.making ? 'New meadow' : 'Meadow',
      m.mow.map((_, y) => (y === C.year && !C.total ? `<b>${y + 1}</b>` : y + 1)),
      'All years',
    ),
    line(
      'Mow',
      m.mow.map(
        (on, y) =>
          `<button type="button" data-hud="herdmow" data-y="${y}" aria-pressed="${on}" aria-label="Mow it, year ${y + 1}">${on ? 'on' : 'off'}</button>`,
      ),
      n,
    ),
    line(
      'Hay',
      many(() => `<b>${m.hay}</b>`),
      `<b>${n * m.hay}</b>`,
    ),
    line(
      'Work',
      many((y) => fmtWork(m.hours[y], 'short')),
      n ? fmtWork(addUp(m.hours.filter((_, y) => m.mow[y])), 'short') : '–',
    ),
  ].join('');
}
function herdAllBody(L) {
  const by = (g) => L.look.map(g),
    row = (name, g, total, show = (v) => v) => {
      const list = by(g);
      return cropLine(name, list.map(show), total ? show(addUp(list)) : '');
    };
  return [
    cropLine(
      'Hay',
      by((_, y) => y + 1),
      'All years',
      'head',
    ),
    row('In barn', (q) => q.barn),
    row('Mown', (q) => q.mown, true),
    row('Spoils', (q) => q.spoils, true, minus),
    row('Eaten', (q) => q.eaten, true, minus),
    row('Left over', (q) => q.left, false, netOf),
    row('Culled', (q) => q.goes, true),
    row('Meals', (q) => q.meals, true),
  ].join('');
}
// The chips of the hay view's tabs, [what they say, short], and its last tab's name and chip
function hayChips(L) {
  const lack = addUp(L.look.map((q) => Math.min(0, q.left)));
  return {
    chips: L.look.map((q) => [hayNet(q.left), q.left < 0]),
    last: ['All years', hayNet(lack || L.look[L.years - 1].left), !!lack],
  };
}
const herdView = (k, name, icon) =>
  `<button type="button" data-hud="herdview" data-k="${k}" aria-pressed="${ui.herd.view === k}">${icon}${name}</button>`;
const herdViews = () =>
  '<div class="u2-pick u2-herdviews" role="group" aria-label="What is planned">' +
  `${herdView('hay', 'Hay', goodIcon('hay'))}${herdView('grass', 'Pasture', ICON.grazing)}</div>`;
function herdTabs(L, { chips, last }) {
  const C = ui.herd,
    many = L.years > 3;
  let out = '';
  chips.forEach(([say, bad], y) => {
    const on = !C.total && y === C.year;
    out +=
      `<span><button type="button" data-hud="herdyear" data-k="${y}" aria-pressed="${on}">${yearName(y, many)}` +
      `<b class="${bad ? 'bad' : ''}">${say}</b></button>` +
      (on && y === L.years - 1 && L.years > 1
        ? '<button type="button" class="u2-cropdel" data-hud="herdyears" data-by="-1" aria-label="Remove this year">×</button>'
        : '') +
      '</span>';
  });
  const more = L.years < Sim.HERD_YEARS;
  if (more)
    out +=
      '<button type="button" class="u2-cropadd" data-hud="herdyears" data-by="1" aria-label="Add a year">+</button>';
  return (
    `<div class="u2-croptabs" style="grid-template-columns:repeat(${L.years},minmax(0,1fr)) ${more ? '38px ' : ''}84px">${out}` +
    `<button type="button" data-hud="herdyear" data-k="total" aria-pressed="${C.total}">${last[0]}` +
    `<b class="${last[2] ? 'bad' : ''}">${last[1]}</b></button></div>`
  );
}
function herdTools() {
  const C = ui.herd,
    grass = C.view === 'grass',
    corner = (hud, label, icon, more = '') =>
      `<button type="button" class="u2-corner" data-hud="${hud}" data-key="${hud}" aria-label="${label}" title="${label}"${more}>${icon}</button>`;
  return (
    `<div class="u2-croptools">${C.say ? `<p role="status">${esc(C.say.text)}</p>` : ''}` +
    (C.past.length ? corner('herdundo', 'Undo', ICON.undo) : '') +
    '<span></span>' +
    (C.sel >= 0 ? corner('herdbin', `Take this ${grass ? 'pasture' : 'meadow'} out`, ICON.trash) : '') +
    corner('herdlook', 'Look around', ICON.eye, ` aria-pressed="${!C.tool}"`) +
    corner(
      'herdscythe',
      grass ? 'Draw the pasture' : 'Mow meadows',
      grass ? ICON.grazing : actIcon(KIND_ICON.mow),
      ` aria-pressed="${C.tool}"${C.tool ? ` style="--c:${grass ? GRASS_HUE : HAY_HUE}"` : ''}`,
    ) +
    '</div>'
  );
}
// Each frame in play (renderHud): the paper and the map's tools while the mode is on
function renderHerd() {
  const on = herdOn();
  u2.herd.hidden = !on;
  if (!on) return;
  const C = ui.herd;
  if (C.say && performance.now() > C.say.until) {
    C.say = null;
    redraw('herd');
  }
  if (!needsRead('herd')) return;
  const L = herdSim();
  if (!L) return patchHTML(u2.herd, '');
  herdYearIn(L);
  const G = C.view === 'grass' ? grassPaper(grassSim()) : null,
    m = !G && L.meadows.find((q) => q.tile === C.sel);
  if (!G && !m) C.sel = -1;
  // as tall as the year with the most rows, so that the paper does not jump from one to the next: the air above and below them (ui2.css
  // .u2-cropbody), the sums, the head, and the rows
  const tall = Math.max(176, 9 + 12 + 38 + 21 + 26 * Math.max(...L.look.map((q) => q.rows.length)));
  patchHTML(
    u2.herd,
    herdTools() +
      `<div class="u2-croppaper">${herdViews()}${herdTabs(L, G || hayChips(L))}<div class="u2-cropbody" style="--n:${L.years};--h:${tall}px">` +
      `${G ? G.body : m ? herdMeadowBody(L, m) : C.total ? herdAllBody(L) : herdYearBody(L)}</div></div>`,
  );
}
