// @sys page/ui2proj: the Projects plan mode: the household's long, labour-heavy work over a year, a row a project, each hand's load a day
// Kim, 18 Dec 2026 (thread "Review and improve the plan panel"): the plan strip is for a day and a week of tasks; the long work that wants
// several hands across the seasons has a mode of its own, by its own button beside the plan's, project-centric, the projects' overlaps
// visible. One project per crop with its fields folded in, the haymaking, the wood, the building, and the plan's other work of a day's
// hand-hours or more (sim/projectview, Sim.projectsView). It flags clashes, late steps and the days spare first; it offers no fixes yet
// and nothing drags (the first step). Icons first: words only behind a tap (a project's card).

// The year from the start of this season: the season's icon on its quarter, its game weeks (I, II, III) under it.
function projAxis(v, pct) {
  let h = '';
  for (let k = 0; k < 4; k++) {
    const se = (v.season + k) % 4,
      l = pct(v.y0 + k * 12 * Sim.DAY);
    h +=
      `<span class="u2-jsea" style="left:${l}%;width:25%" title="${esc(Sim.SEASONS[se])}">${seasonIcon(se)}</span>` +
      [1, 2]
        .map(
          (w) =>
            `<span class="u2-jwk" style="left:${pct(v.y0 + (k * 12 + w * 4) * Sim.DAY)}%">${['II', 'III'][w - 1]}</span>`,
        )
        .join('');
  }
  return h;
}
// The lines under a row: the seasons strong, the game weeks faint, the past hatched to now.
function projLines(v, pct) {
  let h = '';
  for (let k = 1; k < 12; k++)
    h += `<i class="u2-jvl${k % 3 ? '' : ' s'}" style="left:${pct(v.y0 + k * 4 * Sim.DAY)}%"></i>`;
  const now = pct(v.today);
  return h + `<i class="u2-jpast" style="width:${now}%"></i><i class="u2-jnow" style="left:${now}%"></i>`;
}
// A project's icon: the crop's, or its work's.
const projIcon = (P) =>
  P.kind === 'crop'
    ? goodIcon(P.crop === 'barley' ? 'grain' : P.crop)
    : P.kind === 'hay'
      ? actIcon('hay')
      : P.kind === 'torp'
        ? goodIcon('torp')
        : actIcon(P.icon === 'chop' || P.icon === 'build' ? P.icon : KIND_ICON[P.icon] || 'hoe');
const projStepIcon = (s) => actIcon(s.label === 'harvest' ? 'sickle' : KIND_ICON[s.kind] || 'hoe');
const projDays = (x) => String(Math.round(x * 10) / 10);
// The window's close as an icon: the frost, the sowing's end, the haymaking's end, a crop lost standing.
const projWinIcon = (w) => laneDeadIcon({ what: w.what });
// The step with the fewest days spare before its window closes, and those days as a chip's text ("+2.5d", "−1d")
const projTight = (P) =>
  P.steps.filter((s) => s.win).sort((a, b) => a.win.close - a.end - (b.win.close - b.end))[0] || null;
const projSpare = (P) => `${P.spare >= 0 ? '+' : '−'}${projDays(Math.abs(P.spare))}d`;
// The crop growing from its first field sown to its first ripe: a dotted line
const projGrow = (a, b, top) =>
  b > a ? `<i class="u2-jgrow" style="top:${top}px;left:${a}%;width:${b - a}%"></i>` : '';
// A project's row: its windows tinted, their closes marked, its steps as bars (a lane each where they run at once), its days spare.
function projRow(v, P, pct) {
  const ends = [],
    lane = new Map();
  for (const s of [...P.steps].sort((a, b) => a.start - b.start)) {
    let k = ends.findIndex((e) => e <= s.start + 1e-6);
    if (k < 0) k = ends.length;
    ends[k] = s.end;
    lane.set(s, k);
  }
  const ty = (s) => 10 + 26 * lane.get(s),
    clip = (x) => Math.max(0, Math.min(100, pct(x)));
  let h = '';
  for (const s of P.steps) {
    if (!s.win) continue;
    const o = clip(s.win.open),
      c = clip(s.win.close);
    if (c > o) h += `<i class="u2-jwin${s.late ? ' over' : ''}" style="left:${o}%;width:${c - o}%"></i>`;
    if (s.win.close > v.y0 && s.win.close < v.yEnd)
      h += `<span class="u2-jdl${s.late ? ' late' : ''}" style="left:${pct(s.win.close)}%" title="${esc(s.win.what)}">${projWinIcon(s.win)}</span>`;
  }
  const sow = P.steps.find((s) => s.label === 'sow'),
    reap = P.steps.find((s) => s.label === 'harvest');
  if (sow && reap && reap.wait !== null && reap.start > sow.end)
    h += projGrow(
      clip(sow.start + (sow.end - sow.start) / Math.max(1, P.fields.length)),
      clip(reap.start),
      ty(sow) + 11,
    );
  for (const s of P.steps) {
    if (s.end <= v.y0 || s.start >= v.yEnd) continue;
    const l = clip(s.start),
      w = clip(s.end) - l;
    h +=
      `<i class="u2-jbar${s.clash ? ' clash' : ''}${s.late ? ' late' : ''}${s.planned ? ' plan' : ''}" ` +
      `style="top:${ty(s)}px;left:${l}%;width:max(${w}%,8px)">` +
      `${w > 3 ? projStepIcon(s) : ''}${s.clash || s.late ? '<b>!</b>' : ''}</i>`;
  }
  // the days spare before the tightest window, where its step ends
  const tight = projTight(P);
  if (tight && tight.end < v.yEnd)
    h +=
      `<span class="u2-jspare${P.spare < 0 ? ' bad' : P.spare < 1.5 ? ' tight' : ''}" ` +
      `style="top:${ty(tight) - 9}px;left:min(${clip(tight.end)}%, calc(100% - 34px))">${projSpare(P)}</span>`;
  const crew = [...new Set(P.steps.flatMap((s) => s.crew))],
    n = P.fields.length > 1 ? `<s>×${P.fields.length}</s>` : '',
    sel = ui.projSel === P.key,
    bad = P.steps.some((s) => s.clash || s.late);
  return (
    `<button type="button" class="u2-jgut${sel ? ' sel' : ''}${bad ? ' bad' : ''}" data-hud="projsel" data-k="${esc(P.key)}" ` +
    `aria-pressed="${sel}" aria-label="${esc(P.name)}" title="${esc(P.name)}"><span class="u2-jpi">${projIcon(P)}${n}</span>` +
    `<span class="u2-jfaces">${crew.map((m) => faceImg(m, 'face')).join('')}</span></button>` +
    `<div class="u2-jtrk" data-hud="projsel" data-k="${esc(P.key)}" style="height:${44 + 26 * (ends.length - 1)}px">${projLines(v, pct)}${h}</div>`
  );
}
// Each hand's load a day: a cell a day, darker as the day fills, red over its free hours.
function projHands(v, pct) {
  let h = `<div class="u2-jsep">${actIcon('home')}</div>`;
  for (const m of v.hands) {
    h += `<div class="u2-jgut hand">${faceImg(m, 'face')}</div><div class="u2-jtrk hand">${projLines(v, pct)}`;
    v.load[m].forEach((x, d) => {
      if (x < 0.05) return;
      const c = x > v.free + 0.05 ? 4 : x > v.free * 0.67 ? 3 : x > v.free * 0.34 ? 2 : 1;
      h +=
        `<i class="u2-jcell c${c}" style="left:${pct(v.y0 + d * Sim.DAY)}%;width:calc(${100 / v.days}% - 1px)" ` +
        `title="${projDays(x)} / ${projDays(v.free)} h"></i>`;
    });
    h += '</div>';
  }
  return h;
}
// A project's card, a tap away: its fields, then its steps in order, each with its hand-hours, its days, its crew and its flags.
function projCard(v, P) {
  const fields = P.fields.length
    ? `<div class="u2-jfacts">${P.fields.map((x) => `<span>${actIcon('hoe')}${esc(x.stage)}</span>`).join('')}</div>`
    : '';
  const steps = P.steps
    .map((s, i) => {
      const flags =
        (s.clash ? `<span class="u2-jflag">${actIcon('vlate')}clash</span>` : '') +
        (s.late ? `<span class="u2-jflag">${projWinIcon(s.win)}late</span>` : '');
      return (
        (i ? '<span class="u2-jarrow">›</span>' : '') +
        `<div class="u2-jstep${s.clash || s.late ? ' bad' : ''}">` +
        `<b>${projStepIcon(s)}${Math.round(s.hours)} h · ${projDays((s.end - s.start) / Sim.DAY)}d</b>` +
        `<span class="u2-jdate">${esc(laneDate(s.start))}</span><span class="u2-jfaces">${s.crew.map((m) => faceImg(m, 'face')).join('')}</span>${flags}</div>`
      );
    })
    .join('');
  const spare =
    P.spare === null
      ? ''
      : `<div class="u2-jfacts"><span>${projWinIcon(projTight(P).win)}${projSpare(P)} ${esc(projTight(P).win.what)}</span></div>`;
  // a new farm: when it should stand finished, at the pace so far (sim/projectview torpProjects)
  const ready =
    P.kind === 'torp'
      ? `<div class="u2-jfacts"><span>${actIcon('home')}ready about ${esc(laneDate(P.steps.at(-1).end))}</span></div>`
      : '';
  return `<div class="u2-jcard"><header>${projIcon(P)}<b>${esc(P.name)}</b></header>${fields}<div class="u2-jchain">${steps}</div>${spare}${ready}</div>`;
}
function projHTML(v) {
  const pct = (t) => ((t - v.y0) / (v.yEnd - v.y0)) * 100;
  let g = `<div class="u2-jgut axis"></div><div class="u2-jtrk axis">${projAxis(v, pct)}${projLines(v, pct)}</div>`;
  for (const P of v.projects) g += projRow(v, P, pct);
  if (!v.projects.length)
    g += `<div class="u2-jgut"></div><div class="u2-jtrk empty">${roundIcon(goodIcon('tile'), '+')}</div>`;
  g += projHands(v, pct);
  const P = v.projects.find((x) => x.key === ui.projSel);
  return (
    `<div class="u2-jhead">${actIcon('projects')}<b>Projects</b>` +
    `<button type="button" class="u2-jclose" data-hud="projects" aria-label="Close the projects" title="Close">${actIcon('no')}</button></div>` +
    `<div class="u2-jgrid">${g}</div>${P ? projCard(v, P) : ''}`
  );
}
// The Projects button beside the plan's, and its panel in place of the plan strip while open (ui.projOn, page state).
function renderProjects() {
  const on = !!ui.projOn && played() >= 0;
  u2.projbtn.innerHTML = actIcon('projects');
  u2.projbtn.setAttribute('aria-pressed', String(on));
  u2.projbtn.setAttribute('aria-label', on ? 'Projects: tap to close' : 'Projects: the year’s long work');
  u2.projbtn.title = 'Projects';
  u2.proj.hidden = !on;
  if (!on) return;
  u2.ahead.hidden = true;
  if (!needsDraw('proj', `${Math.floor(st.t)}|${ui.projSel || ''}|${played()}`)) return;
  const v = Sim.projectsView(st, played());
  u2.proj.innerHTML = v ? projHTML(v) : '';
  u2.proj.hidden = !v;
}
UI_CLICKS.projects = () => {
  ui.projOn = !ui.projOn;
  U2_DRAWN.delete('proj');
};
UI_CLICKS.projsel = (d) => {
  ui.projSel = ui.projSel === d.k ? null : d.k;
};
