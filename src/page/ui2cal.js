// @sys page/ui2cal: the calendar corner of the new interface: its button and the year it unfolds (sow, grow, harvest, hay, frost)
// ======== the calendar (Kim's mobile layout, 28 Nov 2026) ========
// The calendar is not the plan (Kim): it shows the year and its seasons, mainly when to sow and when to harvest. The button at top left
// shows the season and the week (I to III) over twelve pips, one a game week; a tap unfolds the year: a row per crop the household
// holds seed for, then hay and frost, across the twelve game weeks, with a line at today. A tap on a bar unfolds a small panel right
// there with what the bar does not already show (needs → gives, as icons); its words are behind its i.
let u2CalTap = null; // the tapped bar: {k: row key, kind, x, y} (x, y in the sheet's pixels)
const U2_WEEK = ['I', 'II', 'III'];
// The year as shown begins at winter's second week (Kim: winter I is December): the sim's own year still turns in spring,
// so what is drawn is moved by U2_Y0 game days, and the year's number turns there too. A run starts at winter II (VB-2120), in the
// sim's year 1, whose spring is the sim's year 2: the year shown is 1 from the start to the next winter II.
const U2_Y0 = Sim.SHOWN_DOY, // winter week II, in the sim's days of the year (sim/rules)
  u2ShownDay = (doy) => (doy - U2_Y0 + 48) % 48,
  u2Year = (c) => Sim.shownYearOf(c.year, c.doy),
  u2WeekName = (k) => U2_WEEK[((k + U2_Y0 / 4) % 12) % 3]; // a shown game week's numeral
const u2CropIcon = (k) => goodIcon(k === 'barley' ? 'grain' : k);
function u2CalButton(c) {
  const wk = Math.floor(c.doy / 4), // the week of the sim's year, 0 to 11 (a week is 4 game days)
    shown = Math.floor(u2ShownDay(c.doy) / 4); // and of the year as shown
  let pips = '';
  for (let k = 0; k < 12; k++)
    pips += `<i class="${k < shown ? 'p' : k === shown ? 't' : ''}${(k + U2_Y0 / 4) % 3 === 0 && k ? ' g' : ''}"></i>`;
  if (!needsDraw('calbtn', `${wk}|${u2Year(c)}`)) return; // it is asked for at every step of the clock
  const s = Sim.SEASONS[c.season];
  u2.cal.innerHTML = `<span class="u2-calrow">${seasonIcon(c.season)}<b>${U2_WEEK[wk % 3]}</b></span><span class="u2-pips">${pips}</span>`;
  u2.cal.setAttribute('aria-label', `The calendar: ${s}, week ${U2_WEEK[wk % 3]}, year ${u2Year(c)}`);
  u2.cal.title = `${cap(s)}, week ${U2_WEEK[wk % 3]}`;
}
// The rows: [{k, icon, label, segs: [{a, b, kind}]}], a and b game days of the year (0 to 47), b inclusive, never across the year's end.
// Every task's window is read from the land year's table (sim/windows, Kim 30 Nov: the calendar shows every task window): a crop's
// ploughing and sowing window, its harvest from the first day it can be ripe to the day its reaping window closes (the frost the
// head expects; a crop that is lost standing, rye, the day before it is lost), the haymaking, the frost; and for a farm with salmon rapids in
// reach the week the salmon run (Kim, 22 Dec 2026).
function u2CalRows(hh) {
  const CROPS = VB['sim/crops'].CROPS,
    Win = VB['sim/windows'],
    S = Sim.SEASON_DAYS,
    N = Sim.YEAR_DAYS,
    span = (a, b, kind, out) => {
      // a run of days, split where it crosses the year's end
      a = ((a % N) + N) % N;
      b = ((b % N) + N) % N;
      if (a <= b) out.push({ a, b, kind });
      else out.push({ a, b: N - 1, kind }, { a: 0, b, kind });
    },
    held = Object.keys(CROPS).filter((k) => CROPS[k].sow && !CROPS[k].fallow && (hh.grain || {})[k] !== undefined),
    crops = held.length ? held : Object.keys(CROPS).filter((k) => CROPS[k].sow && !CROPS[k].fallow),
    rows = crops.map((k) => {
      const C = CROPS[k],
        [a, b] = Win.sowSpan(k),
        segs = [];
      let close = C.lost ? C.lost[0] * S + C.lost[1] - 1 : Win.lastDay(st, { kind: 'reap', field: { crop: k } });
      while (close < a + C.ripe) close += N; // the harvest after the sowing, in the year it falls in
      span(a, b, 'sow', segs);
      if (a + C.ripe - 1 > b) span(b + 1, a + C.ripe - 1, 'grow', segs);
      span(a + C.ripe, close, 'cut', segs);
      return { k, icon: u2CropIcon(k), label: k, segs };
    }),
    frost = Win.lastDay(st, { kind: 'haul' }); // the frost a head expects (carrying in's last day), never this year's draw
  rows.push({
    k: 'hay',
    icon: goodIcon('hay'),
    label: 'hay',
    segs: [{ a: Win.HAYING[0], b: Win.HAYING[1], kind: 'cut' }],
  });
  const farm = st.farmsteads[hh.farmstead ?? -1],
    Marks = VB['world/landmarks'],
    run = Marks.BONUS.run;
  if (farm && VB['sim/fish'].salmonInReach(w, farm.house))
    rows.push({
      k: 'salmon',
      icon: goodIcon('rapids'),
      label: 'salmon',
      segs: [{ a: run.season * S + run.from, b: run.season * S + run.to, kind: 'cut' }],
    });
  rows.push({
    k: 'frost',
    icon: goodIcon('cold'),
    label: 'frost',
    segs: [
      { a: 0, b: 3, kind: 'risk' }, // the thaw falls on spring day 1 to 4 (sim/weather WEATHER.thaw)
      { a: frost - 3, b: frost - 1, kind: 'risk' },
      { a: frost, b: N - 1, kind: 'frost' },
    ],
  });
  return rows;
}
const U2_ROW_ICON = { hay: () => actIcon('mow'), salmon: () => goodIcon('fish') }; // a row's own icon on its bar, else by the bar's kind
const U2_SEG_ICON = { sow: () => actIcon('sow'), cut: () => goodIcon('sheaves'), frost: () => goodIcon('cold') };
function renderCal() {
  const hh = playedHouse().hh || { grain: {} }; // watching: every crop
  const c = Sim.cal(st.t),
    key = `${c.year}|${c.doy}|${hh.id}|${Object.keys(hh.grain || {}).join()}|${u2CalTap ? `${u2CalTap.k}${u2CalTap.kind}${u2CalTap.info}` : ''}`;
  if (!needsDraw('cal', key)) return;
  const N = Sim.YEAR_DAYS,
    pct = (d) => `${((d / N) * 100).toFixed(3)}%`,
    rows = u2CalRows(hh),
    s = Sim.SEASONS[c.season];
  // the seasons' blocks over the shown weeks: winter's last two, spring, summer, autumn, winter's first
  const blocks = [];
  for (let k = 0; k < 12; k++) {
    const se = Math.floor(((k + U2_Y0 / 4) % 12) / 3),
      last = blocks[blocks.length - 1];
    if (last && last.se === se) last.n++;
    else blocks.push({ se, k, n: 1 });
  }
  let h =
    `<header><b>Year ${u2Year(c)}</b><span>${cap(s)} · ` +
    `week ${U2_WEEK[Math.floor(c.sday / 4)]} · day ${c.sday + 1}</span></header>` +
    `<div class="u2-cyear"><div class="u2-cseasons">${blocks
      .map(
        (x) =>
          `<span class="${x.se === c.season ? 'on' : ''}" style="grid-column:${x.k + 1}/span ${x.n}" title="${Sim.SEASONS[x.se]}">${seasonIcon(x.se)}</span>`,
      )
      .join('')}</div><div class="u2-cweeks">${Array.from(
      { length: 12 },
      (_, k) => `<span class="${k === Math.floor(u2ShownDay(c.doy) / 4) ? 'now' : ''}">${u2WeekName(k)}</span>`,
    ).join('')}</div>`;
  for (const r of rows) {
    const label = cap(r.label);
    h += `<div class="u2-crow"><span class="u2-cicon" title="${label}">${r.icon}</span><div class="u2-ctrack">`;
    const shown = [];
    for (const g of r.segs) {
      // moved to the year as shown, split where it crosses the shown year's end
      const a = u2ShownDay(g.a),
        b = u2ShownDay(g.b);
      if (a <= b) shown.push({ ...g, sa: g.a, a, b });
      else shown.push({ ...g, sa: g.a, a, b: N - 1 }, { ...g, sa: g.a, a: 0, b });
    }
    for (const g of shown) {
      const sel = u2CalTap && u2CalTap.k === r.k && u2CalTap.kind === g.kind,
        icon =
          g.b - g.a < 2 ? '' : U2_ROW_ICON[r.k] ? U2_ROW_ICON[r.k]() : U2_SEG_ICON[g.kind] ? U2_SEG_ICON[g.kind]() : '';
      h +=
        `<button type="button" class="u2-seg ${g.kind}${sel ? ' sel' : ''}" data-cal="${r.k}" data-kind="${g.kind}" data-a="${g.sa}" ` +
        `style="left:${pct(g.a)};width:${pct(g.b - g.a + 1)}" aria-label="${esc(`${label}: ${u2SegName(r.k, g.kind)}`)}">${icon}</button>`;
    }
    h += '</div></div>';
  }
  h += `<u class="u2-cnow" style="left:calc(34px + (100% - 34px) * ${((u2ShownDay(c.doy) + 0.5) / N).toFixed(4)})"></u></div>`;
  if (u2CalTap) h += u2CalPop(u2CalTap);
  u2.calp.innerHTML = h;
}
function u2SegName(k, kind) {
  if (k === 'frost') return kind === 'risk' ? 'frost likely' : 'frost';
  if (k === 'hay') return 'haymaking';
  if (k === 'salmon') return 'the salmon run';
  return { sow: 'sowing', grow: 'growing', cut: 'harvest' }[kind];
}
// The panel a tapped bar unfolds: what the bar does not show already, as icons; words behind its i.
function u2CalPop(t) {
  const CROPS = VB['sim/crops'].CROPS,
    C = CROPS[t.k],
    q = (icon, n, cls) =>
      `<span class="u2-q${cls ? ` ${cls}` : ''}">${icon}${n !== undefined ? `<b>${n}</b>` : ''}</span>`,
    ar = '<span class="u2-ar">→</span>',
    pl = '<span class="u2-ar">+</span>';
  let line, words;
  if (t.k === 'frost') {
    const d = VB['sim/weather'].frostExpected(st) + 1;
    line = q(goodIcon('cold')) + ar + q(goodIcon('field'), undefined, 'v2');
    words =
      t.kind === 'risk' && t.a < 12
        ? 'Night frost is still likely until the thaw, early in spring: no ground is tilled or sown before it.'
        : `The first frost is expected about autumn day ${d}. A spring crop still standing in its field is lost, and goods left outside spoil.`;
  } else if (t.k === 'hay') {
    line = q(goodIcon('meadow')) + pl + q(actIcon('mow')) + ar + q(goodIcon('hay'), undefined, 'out');
    words = 'Meadows are mown from the start of summer to early autumn. Hay feeds the animals through the winter.';
  } else if (t.k === 'salmon') {
    const much = VB['world/landmarks'].BONUS.salmon;
    line = q(goodIcon('rapids')) + pl + q(goodIcon('fish')) + ar + q(goodIcon('meals'), `×${much}`, 'out');
    words = `The salmon run up the river. A fishing trip to the rapids brings home ${much} times as much, but hands there are missed in the hay.`;
  } else if (t.kind === 'sow') {
    line = q(goodIcon('field')) + pl + q(u2CropIcon(t.k), C.seed) + ar + q(u2CropIcon(t.k), C.yield, 'out');
    words = `A ploughed field sown with ${C.seed} of seed gives about ${C.yield} of ${t.k} in a fair year.`;
  } else if (t.kind === 'grow') {
    line = q(u2CropIcon(t.k)) + q(actIcon('wait'), `${C.ripe}${unitIcon('day', 'days')}`);
    words = `${cap(t.k)} takes ${plural(C.ripe, 'day')} from sowing to ripe.${C.winter ? ' It stands through the winter.' : ''}`;
  } else {
    line =
      q(actIcon('sickle'), `${C.hours.reap}${unitIcon('clock', 'hours of work')}`) +
      ar +
      q(u2CropIcon(t.k), C.yield, 'out');
    words = `Reaping a field of ${t.k} takes about ${C.hours.reap} hours. A ripe crop left standing is lost to the frost.`;
  }
  return (
    `<div class="u2-cpop" style="left:${t.x}px;top:${t.y}px"><div class="u2-cpline">${line}` +
    `<button type="button" class="u2-ci" data-calinfo aria-pressed="${!!t.info}" aria-label="Explain">i</button></div>` +
    (t.info ? `<p>${esc(words)}</p>` : '') +
    '</div>'
  );
}
u2.calp.addEventListener('click', (e) => {
  const seg = e.target.closest('[data-cal]'),
    info = e.target.closest('[data-calinfo]');
  if (info && u2CalTap) u2CalTap.info = !u2CalTap.info;
  else if (seg) {
    const r = u2.calp.getBoundingClientRect(),
      sr = seg.getBoundingClientRect(),
      same = u2CalTap && u2CalTap.k === seg.dataset.cal && u2CalTap.kind === seg.dataset.kind,
      x = Math.max(8, Math.min(r.width - 250, e.clientX - r.left - 40));
    u2CalTap = same
      ? null
      : {
          k: seg.dataset.cal,
          kind: seg.dataset.kind,
          a: +seg.dataset.a,
          x,
          y: sr.bottom - r.top + 8,
          info: false,
        };
  } else if (!e.target.closest('.u2-cpop')) u2CalTap = null;
  else return;
  redraw('cal');
  renderCal();
});
