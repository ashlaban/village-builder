// @sys page/ui2proj: the Projects plan mode: the household's long, labour-heavy work over a year, a row a project on a timeline that scrolls
// Kim, 18 Dec 2026 (thread "Review and improve the plan panel"): the long work that wants
// several hands across the seasons has a mode of its own, by its own button beside the plan's, project-centric, the projects' overlaps
// visible. One project per crop with its fields folded in, the haymaking, the wood, the building, and the plan's other work of a day's
// hand-hours or more (sim/projectview, Sim.projectsView).
// Kim, 28 Dec 2026 (thread "Make the plan panel intuitive on mobile"): a list to read on a phone. The most urgent work first, each row
// with its name and how it stands; a tap unfolds it in place and says why; the days are wide enough to see and scroll sideways; every
// deadline carries its name. Nothing here solves a trouble for the player: it shows what stands in the way of what, and the player moves
// the bars (page/ui2projdrag).

const PROJ_DAY = 26, // px a game day takes on the timeline (src/ui2.css --jday)
  PROJ_BAR = 24; // the least width of a bar, so that its icon shows
const projT = (v, t) => ((t - v.y0) / Sim.DAY) * PROJ_DAY; // a game hour's place on the timeline, in px
const projPx = (n) => `${Math.round(n * 10) / 10}px`;
const projDays = (x) => String(Math.round(Math.abs(x) * 10) / 10);
const projLong = (x) => `${projDays(x)} day${projDays(x) === '1' ? '' : 's'}`;

// ---- the words ----
const PROJ_NAME = {
  hay: 'Haymaking',
  wood: 'Wood',
  build: 'Building',
  torp: 'New farm',
  ground: 'New fields',
  burntar: 'Tar', // the work's own names are too long for a row
  boilsalt: 'Salt',
  dig: 'Digging',
};
const projName = (P) =>
  P.kind === 'crop'
    ? cap(P.name)
    : P.kind === 'shop'
      ? WORKSHOPS[P.name].label // a workshop begun (page/ui2smith)
      : PROJ_NAME[P.kind] || PROJ_NAME[P.icon] || kindName(P.icon);
const PROJ_STEP = {
  sow: 'ploughing and sowing',
  plant: 'ploughing and sowing',
  harvest: 'harvest',
  clear: 'clearing',
  hay: 'hay',
  farmstead: 'farmstead',
  wood: 'felling',
  firewood: 'firewood',
  upgrade: 'build',
  outbuilding: 'outbuilding',
  stonebase: 'foundation',
  tileroof: 'tile roof',
  stonewalls: 'stone walls',
  melting: 'melt down',
  give: 'gift',
  publicwork: 'gift',
};
const projStepName = (label) => PROJ_STEP[label] || kindName(label).toLowerCase();
// A step in a sentence: "the barley harvest", "haymaking", "felling"
const projOf = (P, label) =>
  P.kind === 'crop'
    ? `the ${P.name} ${projStepName(label)}`
    : P.kind === 'wood' || P.kind === 'build'
      ? projStepName(label)
      : projName(P).toLowerCase();
// A window's close: its name on the timeline, and what it does in a sentence ("before the frost comes")
const PROJ_END = {
  sowing: ['Sowing ends', 'the sowing ends'],
  'end of haymaking': ['Haymaking ends', 'haymaking ends'],
  frost: ['Frost', 'the frost comes'],
  fuel: ['Firewood runs out', 'the firewood runs out'],
  'lost standing': ['Crop lost', 'the crop is lost where it stands'],
};
const projEnd = (win) => PROJ_END[win.what] || [cap(win.what), win.what];

// ---- the icons ----
const projIcon = (P) =>
  P.kind === 'crop'
    ? goodIcon(P.crop === 'barley' ? 'grain' : P.crop)
    : P.kind === 'hay'
      ? actIcon('hay')
      : P.kind === 'torp'
        ? goodIcon('torp')
        : P.kind === 'shop'
          ? WORKSHOPS[P.name].icon()
          : actIcon(P.icon === 'chop' || P.icon === 'build' ? P.icon : KIND_ICON[P.icon] || 'hoe');
const projStepIcon = (s) => actIcon(s.label === 'harvest' ? 'sickle' : KIND_ICON[s.kind] || 'hoe');
const projFaces = (crew) => crew.map((m) => faceImg(m, 'face')).join('');

// ---- how a project stands ----
const projLate = (P) => P.steps.some((s) => s.late);
const projClash = (P) => P.steps.some((s) => s.clash);
const projOpenSteps = (P) => P.steps.filter((s) => s.open && s.tasks.length > 0); // work to be planned that is not in the plan
// Whether the work that comes next is among it: a crop whose sowing is planned is not "unplanned" for the harvest of a field sown already
const projOpenWork = (P) => {
  const next = P.steps.filter((s) => s.tasks.length > 0).sort((a, b) => a.start - b.start)[0];
  return !!next && next.open;
};
// The troubles to solve, by a name of each: a step past its deadline, and each two steps that want the same hands on the same days; with the
// rows it is in (`rows`), how late (`late`), and the words for it and for its solving. What a move solves and what it causes is
// what differs between two of these
function projTroubles(v) {
  const T = new Map();
  for (const P of v.projects)
    for (const s of P.steps) {
      const me = `${P.key}/${s.label}`,
        name = projOf(P, s.label);
      if (s.late)
        T.set(me, {
          rows: [P.key],
          late: s.end - s.win.close,
          bad: `${cap(name)} is too late`,
          good: `${cap(name)} is in time`,
        });
      for (const m of s.meets) {
        const o = projOf(
          v.projects.find((x) => x.key === m.key),
          m.label,
        );
        T.set([me, `${m.key}/${m.label}`].sort().join(' '), {
          rows: [P.key, m.key],
          bad: `${cap(name)} and ${o} clash`,
          good: `${cap(name)} and ${o} no longer clash`,
        });
      }
    }
  if (projCold(v))
    T.set('fuel', {
      rows: v.projects.filter(projCuts).map((P) => P.key),
      bad: `Firewood runs out on ${laneDate(v.goods.fuel.out)}`,
      good: 'Firewood lasts the winter',
    });
  return T;
}
// Its chip: late first, then the clash, then the days to spare before its tightest deadline
function projChip(v, P) {
  if (projLate(P)) return `<span class="u2-jchip red">${projDays(P.spare)}d late</span>`;
  if (projClash(P)) return '<span class="u2-jchip red">clash</span>';
  if (projCuts(P) && projCold(v)) return '<span class="u2-jchip red">too little</span>';
  if (projOpenWork(P)) return '<span class="u2-jchip tight">unplanned</span>';
  if (P.spare === null) return '<span class="u2-jchip no">any time</span>';
  return `<span class="u2-jchip${P.spare < 1.5 ? ' tight' : ''}">${projDays(P.spare)}d spare</span>`;
}
// The rows, the most urgent first, in the order they had when the panel was opened (a row never jumps while it is read); what came since last
function projRows(v) {
  const rank = (P) => (projLate(P) ? -200 : projClash(P) ? -100 : 0) + (P.spare ?? 90);
  if (!ui.proj.order) ui.proj.order = [...v.projects].sort((a, b) => rank(a) - rank(b)).map((P) => P.key);
  for (const P of v.projects) if (!ui.proj.order.includes(P.key)) ui.proj.order.push(P.key);
  return ui.proj.order.flatMap((k) => v.projects.filter((P) => P.key === k));
}

// ---- the timeline ----
// The days along the top: the season's name stays in sight while its days are, each day's number, today's red
function projAxis(v) {
  const now = Math.floor((v.today - v.y0) / Sim.DAY),
    len = Sim.SEASON_DAYS;
  let h = '';
  for (let d = 0; d < v.days; d += len) {
    const se = (v.season + d / len) % 4;
    h +=
      `<span class="u2-jsea" style="left:${d * PROJ_DAY}px;width:${len * PROJ_DAY}px"><b>${seasonIcon(se)}` +
      `${esc(cap(Sim.SEASONS[se]))}</b></span>`;
  }
  for (let d = 0; d < v.days; d++)
    h += `<span class="u2-jdn${d === now ? ' now' : ''}" style="left:${d * PROJ_DAY}px">${(d % len) + 1}</span>`;
  return h;
}
const projNow = (v) => {
  const x = projPx(projT(v, v.today));
  return `<i class="u2-jpast" style="width:${x}"></i><i class="u2-jnow" style="left:${x}"></i>`;
};
// A project's windows tinted, and each one's close a line with its name. The next to come waits at the edge while it is out of sight.
function projWindows(v, P) {
  const wins = P.steps
    .filter((s) => s.win && s.win.close > v.y0 && s.win.close < v.yEnd)
    .sort((a, b) => a.win.close - b.win.close);
  return wins
    .map((s, i) => {
      const o = Math.max(0, projT(v, s.win.open)),
        c = projT(v, s.win.close),
        late = s.late ? ' late' : '',
        room = wins[i + 1] ? projPx(projT(v, wins[i + 1].win.close) - c) : 'none',
        name = `${laneDeadIcon(s.win)}<span>${esc(projEnd(s.win)[0])}</span>`;
      return (
        (c > o ? `<i class="u2-jwin${late}" style="left:${projPx(o)};width:${projPx(c - o)}"></i>` : '') +
        `<i class="u2-jend${late}" style="left:${projPx(c)}"></i>` +
        `<div class="u2-jflag${late}"><s style="width:${projPx(c)}"></s>` +
        `<em class="${i ? '' : 'next'}" style="max-width:${room}">${name}</em></div>`
      );
    })
    .join('');
}
// The bars of a project, each on the first line where it has room: {s, x, wide, line}
function projBars(v, P) {
  const ends = [];
  return [...P.steps]
    .filter((s) => s.end > v.y0 && s.start < v.yEnd)
    .sort((a, b) => a.start - b.start)
    .map((s) => {
      const x = Math.max(0, projT(v, s.start)),
        wide = Math.max(PROJ_BAR, Math.min(v.days * PROJ_DAY, projT(v, s.end)) - x);
      let line = ends.findIndex((e) => e <= x + 0.5);
      if (line < 0) line = ends.length;
      ends[line] = x + wide;
      return { s, x, wide, line };
    });
}
// Where each but the last of a step's fields ends, a notch at that share of its bar
function projEnds(s) {
  const all = s.tasks.reduce((n, x) => n + x.hours, 0);
  let t = 0;
  return s.tasks
    .slice(0, -1)
    .map((x) => `<s class="u2-lfend" style="left:${(((t += x.hours) / all) * 100).toFixed(1)}%"></s>`)
    .join('');
}
// A bar: its step's icon, the hours it shares with other work of the same hands red on it
function projBar(v, P, b) {
  const { s, x, wide } = b,
    hits = s.meets
      .map((m) => {
        const a = Math.max(0, projT(v, m.from) - x);
        return `<u style="left:${projPx(a)};width:${projPx(Math.min(wide, projT(v, m.to) - x) - a)}"></u>`;
      })
      .join('');
  return (
    `<i class="u2-jbar${s.clash ? ' clash' : ''}${s.late ? ' late' : ''}${s.open ? ' open' : ''}${projHeld(s)}" ` +
    (s.tasks.length
      ? `data-b="${esc(s.id)}" tabindex="0" role="slider" aria-label="${esc(`${projOf(P, s.label)}, the day it begins`)}" ` +
        `aria-valuenow="${Math.floor((s.start - v.y0) / Sim.DAY) + 1}" aria-valuetext="${esc(laneDate(s.start))}" `
      : '') +
    `style="top:${projTop(b)}px;left:${projPx(x)};width:${projPx(wide)}">${hits}${projEnds(s)}${projStepIcon(s)}</i>`
  );
}
const projTop = (b) => 21 + 32 * b.line;
// Where the unfolded work's people are busy with other work: shaded, with that work's icon
const projBusy = (v, P) =>
  v.projects
    .filter((o) => o !== P)
    .flatMap((o) =>
      o.steps
        .filter((s) => s.end > v.y0 && s.crew.some((m) => P.steps.some((x) => x.crew.includes(m))))
        .map((s) => {
          const x = Math.max(0, projT(v, s.start));
          return `<i class="u2-jbusy" style="left:${projPx(x)};width:${projPx(projT(v, s.end) - x)}">${projIcon(o)}</i>`;
        }),
    )
    .join('');
// The dotted line of a crop growing, from its sowing's end to its harvest
function projGrow(bars) {
  const sow = bars.find((b) => b.s.label === 'sow'),
    reap = bars.find((b) => b.s.label === 'harvest' && b.s.wait !== null);
  if (!sow || !reap || reap.line !== sow.line) return '';
  const x = sow.x + sow.wide + 8 + 18 * sow.s.crew.length,
    wide = reap.x - x - 6;
  return wide > 0
    ? `<i class="u2-jgrow" style="top:${projTop(sow) + 13}px;left:${projPx(x)};width:${projPx(wide)}"></i>`
    : '';
}
function projTrack(v, P, open) {
  const bars = projBars(v, P),
    faces = bars
      .filter(({ s, x, wide, line }) => {
        const need = x + wide + 10 + 18 * s.crew.length;
        return s.crew.length && !bars.some((o) => o.line === line && o.x > x && o.x < need); // no room before the next bar
      })
      .map(
        (b) =>
          `<span class="u2-jfaces" style="top:${projTop(b) + 3}px;left:${projPx(b.x + b.wide + 4)}">${projFaces(b.s.crew)}</span>`,
      )
      .join('');
  return {
    high: 56 + 32 * Math.max(0, ...bars.map((b) => b.line)),
    // the bars first: what comes and goes stands after them, so that the bar under the finger keeps its element as it is drawn again
    html:
      bars.map((b) => projBar(v, P, b)).join('') +
      projWindows(v, P) +
      (open || projHolds(P) ? projBusy(v, P) : '') +
      projGrow(bars) +
      faces +
      projMoved(v, P, bars) +
      projNow(v),
  };
}

// ---- a row, and what it unfolds ----
function projRow(v, P) {
  const open = ui.proj.sel === P.key,
    bad = projLate(P) || projClash(P) || (projCuts(P) && projCold(v)),
    T = projTrack(v, P, open),
    n = P.fields.length > 1 ? `<s>×${P.fields.length}</s>` : '',
    at = `data-hud="projsel" data-k="${esc(P.key)}"`;
  return (
    `<div class="u2-jrow${open ? ' open' : ''}${bad ? ' bad' : ''}${projSolved(P) ? ' done' : ''}" style="height:${T.high}px">` +
    `<button type="button" class="u2-jname" ${at} aria-expanded="${open}"><i>${projIcon(P)}${n}</i>` +
    `<span><b>${esc(projName(P))}</b>${projChip(v, P)}</span></button><div class="u2-jtrk" ${at}>${T.html}</div></div>` +
    (open ? projMore(v, P) : '')
  );
}
// Why it stands as it does: whom it wants on days they are wanted elsewhere, what it comes too late for, or how much time there is
function projWhy(v, P) {
  const out = [];
  for (const s of P.steps) {
    const met = new Map(); // a line for each other step, however many days it is met on
    for (const m of s.meets) met.set(`${m.key}/${m.label}`, m);
    for (const m of met.values()) {
      const o = v.projects.find((x) => x.key === m.key);
      const both = `${esc(projOf(P, s.label))} and ${projIcon(o)} ${esc(projOf(o, m.label))}`;
      out.push(`${projFaces(m.who)} <b>can’t do both</b> ${both} on the same days.`);
    }
    if (s.late)
      out.push(
        `<b>${projLong((s.end - s.win.close) / Sim.DAY)} too late:</b> ` +
          `${esc(projEnd(s.win)[1])} before ${P.kind === 'crop' ? esc(projOf(P, s.label)) : 'it'} is done.`,
      );
  }
  if (P.todo)
    out.push(
      'Nobody works at it yet: it is not in the plan. Drag its bar to the day it should begin, or put it there now.',
    );
  else if (P.kind === 'torp' || P.kind === 'shop') out.push(`Ready about ${esc(laneDate(P.steps.at(-1).end))}.`);
  if (projOpenWork(P) && !P.todo) {
    const what = projOpenSteps(P).map((s) => esc(projOf(P, s.label)));
    out.push(
      `<b>Not in the plan yet:</b> ${what.join(' and ')}. Nobody does it until you drag its bar to the day it should begin.`,
    );
  }
  if (projClash(P)) out.push('Drag a bar to days that aren’t shaded.');
  else if (projLate(P)) out.push('Drag it earlier, or add people.');
  const goods = projGoodsWhy(v, P);
  if (out.length || goods.length) return [...out, ...goods];
  const tight = P.steps.filter((s) => s.win).sort((a, b) => a.win.close - a.end - (b.win.close - b.end))[0];
  return [
    tight
      ? `Done ${projLong(P.spare)} before ${esc(projEnd(tight.win)[1])}, ${esc(laneDate(tight.win.close))}.`
      : 'No deadline.',
  ];
}
// A step's line: what it is, when, how much work, and who does it, a tap on a face taking them on or off it
function projStep(v, s) {
  const from = laneDate(s.start),
    to = laneDate(s.end) === from ? '' : ` to ${laneDayOf(s.start, s.end)}`;
  return (
    `<li${s.late || s.clash ? ' class="bad"' : ''}>${projStepIcon(s)}<span><b>${esc(cap(projStepName(s.label)))}</b>` +
    `${esc(from + to)}</span>` +
    `<em>${actIcon('clock')}${Math.round(s.hours)}h</em>${projCrew(v, s)}${projAmount(s)}</li>`
  );
}
function projMore(v, P) {
  const show = P.tiles.length
    ? `<button type="button" class="u2-jshow" data-hud="projshow" data-k="${esc(P.key)}">${ICON.minimap}Show on the map</button>`
    : '';
  // a workshop nobody is set to: a household planned by hand raises it only once its work is in the plan
  const plan = P.todo
    ? `<button type="button" class="u2-jshow" data-hud="planadd" data-target="${esc(P.todo)}">${actIcon('plus')}Put it in the plan</button>`
    : '';
  return (
    `<div class="u2-jmore"><p>${projWhy(v, P).join('<br>')}</p>` +
    `<ul>${[...P.steps]
      .sort((a, b) => a.start - b.start)
      .map((s) => projStep(v, s))
      .join('')}</ul><div class="u2-jacts">${plan}${projOff(v, P)}${show}</div></div>`
  );
}
// A row for each hand wanted for more hours than a day has, and only then: the hours on each such day
function projHands(v) {
  return v.hands
    .filter((m) => v.load[m].some((x) => x > v.free + 0.5))
    .map(
      (m) =>
        `<div class="u2-jrow hand"><div class="u2-jname">${faceImg(m, 'face')}<span class="u2-jchip red">too much</span></div>` +
        `<div class="u2-jtrk">${v.load[m]
          .map((x, d) =>
            x > v.free + 0.5 ? `<i class="u2-jhr" style="left:${d * PROJ_DAY}px">${Math.round(x)}h</i>` : '',
          )
          .join('')}${projNow(v)}</div></div>`,
    )
    .join('');
}
// ---- the hands of each game week ----
// Kim, 29 Dec 2026 (thread "Fit the plan to hand-days"): the work is planned by the season and tuned by the week, in days of hands. In
// the row of the days, so that it stays in sight: under each game week the days of work planned in it, of the days the household's
// people have (sim/projectview weeksOf: one person working one day is 1; the days owed outside and the faith's hours are taken out). A
// week with more work than days is red, a nearly full one amber. The row's name is the rest of the season it is, and a tap on it
// unfolds what the numbers are. {name, cells, more: the row's name, its numbers on the days' track, what it unfolds; open, bad}
const projOver = (w) => w.taken > w.free + 0.05;
// The game weeks of the season it is, the first of the year shown, and their sum of k
const projHere = (v) => v.weeks.slice(0, Math.round((Sim.SEASON_DAYS * v.weeks.length) / v.days));
const projSeason = (v, k) => projHere(v).reduce((n, w) => n + w[k], 0);
function projWeeks(v) {
  const open = ui.proj.sel === 'hands',
    wide = (v.days / v.weeks.length) * PROJ_DAY,
    tone = (w) => (projOver(w) ? ' red' : w.taken > 0.85 * w.free ? ' tight' : ''),
    bad = v.weeks.some(projOver), // the row's mark: any week of the year shown
    red = projHere(v).some(projOver), // the chip is the season it is, so red for its own weeks only
    of = (a, b) => `${projDays(a)} of ${projDays(b)}`,
    season = { taken: projSeason(v, 'taken'), free: projSeason(v, 'free') };
  return {
    open,
    bad,
    name:
      `<button type="button" class="u2-jname" data-hud="projsel" data-k="hands" aria-expanded="${open}" ` +
      `aria-label="Hands: ${of(season.taken, season.free)} days of work planned in the rest of this season"><i>${ICON.people}</i>` +
      `<span><b>Hands</b><span class="u2-jchip${red ? ' red' : tone(season)}">${of(season.taken, season.free)}</span></span></button>`,
    cells: v.weeks
      .map((w, i) =>
        w.free < 0.05 && w.taken < 0.05 // a week gone by
          ? ''
          : `<i class="u2-jwk${tone(w)}" style="left:${i * wide}px;width:${wide}px"><b>${projDays(w.taken)}</b> of ${projDays(w.free)}</i>`,
      )
      .join(''),
    more: open ? projWeeksMore(v) : '',
  };
}
function projWeeksMore(v) {
  const owed = projSeason(v, 'owed'),
    holy = projSeason(v, 'holy');
  return (
    '<div class="u2-jmore"><p>Days of work planned in each week, of the days your people have. ' +
    'One person working one day is 1. <b>Red:</b> more work than days.</p>' +
    roleFacts([
      ['People', v.hands.length],
      ['This season', projDays(projSeason(v, 'taken')), ` of ${projDays(projSeason(v, 'free'))}`],
      ...(owed > 0.05 ? [['Owed outside', projDays(owed)]] : []),
      ...(holy > 0.05 ? [['Holy days', projDays(holy)]] : []),
    ]) +
    '</div>'
  );
}
// The head: how many troubles there are to solve; for a while after a move, what it did (page/ui2projdrag)
function projHead(v, rows) {
  const said = projSaid();
  if (said) return said;
  const n = projTroubles(v).size,
    open = rows.filter(projOpenWork).length,
    chip = n ? [' red', `${n} to solve`] : open ? [' tight', `${open} unplanned`] : ['', 'all in time'];
  return (
    `<div class="u2-jhead">${actIcon('projects')}<b>Projects</b>` +
    (rows.length ? `<span class="u2-jchip${chip[0]}">${chip[1]}</span>` : '') +
    `<button type="button" class="u2-jclose" data-hud="projects" aria-label="Close the projects"><i>${actIcon('no')}</i></button></div>`
  );
}
function projHTML(v) {
  const rows = projRows(v),
    W = projWeeks(v);
  return (
    projHead(v, rows) +
    `<div class="u2-jscroll"><div class="u2-jyear" style="--jdays:${v.days}">` +
    `<div class="u2-jrow axis${W.open ? ' open' : ''}${W.bad ? ' bad' : ''}">${W.name}<div class="u2-jtrk">${projAxis(v)}${W.cells}</div></div>` +
    W.more +
    (rows.map((P) => projRow(v, P)).join('') || '<p class="u2-jnone">Nothing planned yet.</p>') +
    `${projAdder()}${projGoods(v)}${projHands(v)}</div></div>`
  );
}

// ---- shown on the map ----
const projG = new PIXI.Graphics(); // the tiles of the project shown, ringed in gold
L.hover.addChild(projG);
function projMark() {
  const at = projPicking(),
    P = ui.proj.on ? ui.proj.shown : null,
    key = at ? `${at.k}|${at.tiles.size}|${cam.z.toFixed(3)}` : P ? `${P.key}|${P.tiles}|${cam.z.toFixed(3)}` : '';
  if (!needsDraw('projmark', key)) return;
  projG.clear();
  if (at) return projPickMark(projG, at.tiles);
  if (!P) return;
  for (const [width, color] of [
    [9, 0x2c201c],
    [5, 0xf2c14e],
  ]) {
    for (const i of P.tiles) projG.poly(hexPoly(i, 0.9));
    projG.stroke({ width: width / cam.z, color });
  }
}
const projBack = (P) =>
  `<button type="button" class="u2-jback" data-hud="projback">${projIcon(P)}<b>${esc(projName(P))}</b>` +
  `<span>Back to the list</span></button>`;

// ---- the panel ----
// Scrolled after a draw: to today as the panel opens, or no further than the row just unfolded needs
function projScroll(v) {
  const box = u2.proj.querySelector('.u2-jscroll'),
    more = u2.proj.querySelector('.u2-jmore'),
    to = ui.proj.to;
  ui.proj.to = null;
  if (!box || !to) return;
  if (to === 'now') box.scrollLeft = projT(v, v.today) - PROJ_DAY;
  if (!more) return;
  const axis = box.querySelector('.u2-jrow.axis');
  if (more.previousElementSibling === axis) return void (box.scrollTop = 0); // what the hands unfold stands under the days, at the top
  const r = box.getBoundingClientRect(),
    over = more.getBoundingClientRect().bottom - r.bottom,
    room = more.previousElementSibling.getBoundingClientRect().top - r.top - axis.offsetHeight; // the row itself stays under the days
  const foot = box.querySelectorAll('.u2-jrow.pin').length * (PROJ_LEVEL + 1); // the goods kept in sight over it
  if (room < 0)
    box.scrollTop += room; // unfolded above what is in sight
  else if (over + foot > 0) box.scrollTop += Math.min(over + foot, room);
}
// The Projects button beside the plan's, and its panel in place of the plan strip while open; one of the two buttons is lit.
function renderProjects() {
  const S = ui.proj,
    on = S.on && played() >= 0;
  patchHTML(u2.projbtn, actIcon('projects'));
  u2.projbtn.setAttribute('aria-pressed', String(on));
  u2.projbtn.setAttribute('aria-label', on ? 'Projects: tap to close' : 'Projects: the year’s long work');
  u2.projbtn.title = 'Projects';
  u2.proj.hidden = !on;
  if (needsDraw('projtall', `${on}${!!S.shown}${!!S.pick}`)) redraw('year'); // the alerts' column ends above the panel
  if (on) projDraw(S);
  projMark();
}
function projDraw(S) {
  const held = S.held && S.held.on ? { id: S.held.id, start: S.held.start } : null, // a bar held: the view as if it stood there
    key = [
      Math.floor(st.t),
      S.sel,
      S.shown && S.shown.key,
      S.to,
      played(),
      u2Epoch,
      held && held.start,
      S.adding,
      S.pick && S.pick.k,
    ].join('|');
  if (!needsDraw('proj', key)) return;
  const v = Sim.projectsView(st, played(), held),
    P = (v && S.shown && v.projects.find((x) => x.key === S.shown.key)) || null;
  S.shown = P && { key: P.key, tiles: P.tiles }; // done meanwhile: the list again; another farm played: its own tiles
  u2.proj.hidden = !v;
  u2.proj.classList.toggle('back', !!P || !!S.pick);
  patchHTML(u2.proj, v && S.pick ? projPickBar(S.pick) : P ? projBack(P) : v ? projHTML(v) : '');
  if (v && !P && !S.pick) projScroll(v);
  projBubble(v);
}
function projOpen(on) {
  Object.assign(ui.proj, {
    on,
    sel: null,
    shown: null,
    order: null,
    to: on ? 'now' : null,
    held: null,
    said: null,
    adding: false,
    pick: null,
  });
  redraw('plan', 'proj');
}
UI_CLICKS.projects = () => projOpen(!ui.proj.on);
UI_CLICKS.projsel = (d) => {
  ui.proj.sel = ui.proj.sel === d.k ? null : d.k;
  ui.proj.to = ui.proj.sel ? 'row' : null;
  ui.proj.adding = false;
};
UI_CLICKS.projshow = (d) => {
  const P = Sim.projectsView(st, played()).projects.find((x) => x.key === d.k);
  if (!P) return;
  ui.proj.shown = { key: P.key, tiles: P.tiles };
  centreOn(P.tiles[0], false);
};
UI_CLICKS.projback = () => {
  if (ui.proj.pick && ui.proj.pick.map) return projOpen(false); // the picking began on the map (page/ui2projadd cutpick)
  ui.proj.shown = ui.proj.pick = null;
  ui.proj.to = 'now';
};
