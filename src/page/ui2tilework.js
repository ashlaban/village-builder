// @sys page/ui2tilework: the work on a tile, told in its panel: what it is, how far it is, who is at it (Kim, 30 Dec 2026)
// Kim: "clicking a tile where there is work should show info about the work". Whoever's work it is: the played household's, a neighbour's,
// a village's. Work is on a tile when someone is given to it, some of it is done, or the played pawn's plan holds it; a job only posted is
// not (the ring offers the household's own as acts). A task of the plan is told by the plan's name and with the strip's own share done, so
// that the two never disagree, and under it the step it is at; without the strip on screen, whose shares then stand still, by its job.
const TILE_WORKS = 3; // at most so many a tile; the rest are counted
const taskFrac = (t) => (u2.ahead.hidden ? null : (ui.lanePins?.map.get(lanePinId(t))?.frac ?? null));
// The share of job j done, and the hours until it is done by those at it (sim/estimate, as the plan's own: the walk not counted; NaN with
// nobody at it). Of work that goes on load after load (felling, cutting firewood) no share: its end is not the job's.
function jobStands(j) {
  const K = Sim.KINDS[j.kind],
    whole = j.hours ?? K.hours ?? 0,
    frac = K.loads || !(whole > 0) ? null : Math.min(1, VB['sim/progress'].doneOf(st, j, whole) / whole);
  return { frac, left: j.claims.length ? VB['sim/estimate'].estimate(st, null, j, j.claims).mid : NaN };
}
// The works on tile i, those with people at them first: {icon, name, step (the step a task of the plan is at, and `at` its own
// share), frac, left, ids (who is given
// to it now), given (whom the plan names, nobody being at it), of (whose it is, the played household's own unsaid)}.
function tileWorks(i, hh) {
  const P = planNow(),
    A = agendaNow(),
    steps = P ? laneSteps() : [],
    out = [],
    told = new Set(),
    jobs = [...st.jobs.values()].filter((j) => j.site === i);
  ((P && P.tasks) || []).forEach((t, n) => {
    const e = taskEntry(A, t),
      key = (e && e.key) || t.key,
      j = key ? st.jobs.get(key) : undefined;
    if ((t.site !== i && !(j && j.site === i)) || (j && told.has(j.key))) return; // the parts of a field are one job
    if (j) told.add(j.key);
    const frac = taskFrac(t),
      whole = frac !== null || !j,
      name = whole ? kindName(t.kind) : jobName(j.kind, j.key),
      step = whole && TILE_CHAINS[t.kind] ? (j && j.kind) || t.step : null,
      s = steps[n];
    out.push({
      icon: whole ? taskIcon(t) : actIcon(KIND_ICON[j.kind] || 'hoe'),
      name,
      step: step && kindName(step) !== name ? step : null,
      at: whole && j ? jobStands(j).frac : null,
      ...(j && !whole ? jobStands(j) : { frac, left: tasksLeft(e) }),
      ids: j ? j.claims : [],
      given: (s && s.who) || [],
      of: '',
    });
  });
  for (const j of jobs)
    if (!told.has(j.key) && (j.claims.length || j.done > 0))
      out.push({
        icon: actIcon(KIND_ICON[j.kind] || 'hoe'),
        name: jobName(j.kind, j.key),
        step: null,
        at: null,
        ...jobStands(j),
        ids: j.claims,
        given: [],
        of: workOf(j, hh),
      });
  return out.sort((a, b) => +!!b.ids.length - +!!a.ids.length);
}
// The hours of a task of the plan left, the steps after it to the sowing counted in (as its card's, page/ui2ahead laneWorkFact)
const tasksLeft = (e) =>
  e && e.hours ? e.hours.mid + (e.then ? e.then.steps.reduce((n, x) => n + x.hours.mid, 0) : 0) : NaN;
// Whose job j is, by its farm's or village's name; '' of the played household's own
function workOf(j, hh) {
  const o = j.owner;
  if (!o) return '';
  if (o.type === 'village') return st.villages[o.id].name;
  const x = o.type === 'household' ? st.households[o.id] : null;
  return !x || x.id === hh.id || x.farmstead === null ? '' : st.farmsteads[x.farmstead].name;
}
// People as small faces in a row, one alone by name too
const workFaces = (ids) =>
  `<span class="u2-workers">${ids
    .map((p) => `<i class="u2-lface" title="${esc(st.pawns[p].given)}">${faceImg(p, 'face')}</i>`)
    .join('')}${ids.length === 1 ? esc(st.pawns[ids[0]].given) : ''}</span>`;
// A share done, unsaid while there is none (as the strip's card)
const workShare = (frac) => (frac > 0.005 ? `${Math.round(Math.min(1, frac) * 100)}%` : '');
// The panel's section of them, '' with none. `owned`: the panel says already whose the tile is.
function tileWorkSeg(i, hh, owned = false) {
  const all = tileWorks(i, hh),
    atIt = (p) => VB['sim/pose'].atWork(st.agents[p]);
  let rows = '';
  for (const x of all.slice(0, TILE_WORKS)) {
    const at = x.ids.filter(atIt),
      way = x.ids.filter((p) => !atIt(p));
    rows += placeRow(x.icon, esc(x.name), workShare(x.frac), 'The share done');
    if (x.step) rows += placeRow(actIcon('next'), esc(kindName(x.step)), workShare(x.at), 'The step it is at');
    if (Number.isFinite(x.left) && x.left > 0)
      rows += placeRow(actIcon('clock'), 'Time left', fmtWork(Math.max(1, Math.round(x.left)), 'short'));
    if (at.length) rows += placeRow(goodIcon('people'), 'At work', workFaces(at));
    if (way.length) rows += placeRow(actIcon('walk'), 'Walking', workFaces(way)); // out to it, or home with its load
    if (!x.ids.length)
      rows +=
        placeRow(goodIcon('people'), 'At work', 'Nobody now') +
        (x.given.length ? placeRow(actIcon('me'), 'Given to', workFaces(x.given)) : '');
    if (x.of && !owned) rows += placeRow(actIcon('home'), 'Work of', esc(x.of));
  }
  if (all.length > TILE_WORKS) rows += placeRow(actIcon('plus'), 'More work', String(all.length - TILE_WORKS));
  return placeSeg('work', actIcon('build'), 'Work', rows);
}
// For the marks' key (page/ui2land landMarks) while a tile is open: who is at its work, so that a hand come or gone shows at once
const workKey = (i) =>
  i < 0
    ? ''
    : [...st.jobs.values()]
        .filter((j) => j.site === i && j.claims.length)
        .map((j) => `${j.key}:${j.claims.map((p) => p + (VB['sim/pose'].atWork(st.agents[p]) ? '' : 'w')).join()}`)
        .join(';');
