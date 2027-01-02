// @sys page/ui2who: who goes where (Kim, 30 Dec 2026): people sent to work on the map, each with one row of half days below it
// ======== who goes where ========
// Kim, 30 Dec 2026, on the week view that stood here until then: "This is just confusing… I want to be able to plan who goes where much more conveniently than
// whatever this is"; on this one's demo: "I like this"; on a card: it replaces the week view. Plan's submode Who
// goes where: every place with work wears its work and who goes; the paper below has a tab a game week, a row a person and a half day a
// step. Tap a face, then places in the order they are to go (a stroke does several), or a place, then faces. White is work nobody is
// named for. A bar goes along its row, or to another's. What is shown is reckoned by the sim from the plan (sim/whogoes) and every change is
// one act on it (the plan op lay), which can be undone: nothing is kept here but what is open.
/** @typedef {{task: object, i: number | null, kind: string, site: number, key: string | null, who: number[], hours: number, way: number,
 *   from: number | null, n?: number, due: {t: number, what: string} | null, starts: number | null, ends: number | null,
 *   late: boolean, what?: string}} WhoWork */
const WHO_HUES = [
  ['#cddc92', ['hay', 'mow']],
  ['#cfa981', ['wood', 'firewood', 'timber', 'leftTimber', 'poles']],
  ['#dcb6a4', ['farmstead', 'upgrade', 'stonebase', 'stonewalls', 'tileroof', 'outbuilding', 'publicwork', 'raise']],
  ['#dcb6a4', ['housewell', 'cobble', 'maintain', 'mendfacility']],
  ['#abcbd9', ['fishing', 'fish', 'hunting', 'hunt']],
];
const WHO_WEEK = 8, // half days in a game week
  WHO_WEEKS = ['This week', 'Next week', 'Week 3', 'Week 4'];
const whoCrop = (x) => (laneCropOf(x) || '').split(':')[1];
function whoHue(x) {
  const crop = whoCrop(x),
    row = WHO_HUES.find(([, kinds]) => kinds.includes(x.kind));
  return crop ? CROP_HUE[crop] || CROP_HUE.barley : row ? row[0] : '#d8cba8';
}
const whoIcon = (x) => {
  const crop = whoCrop(x);
  return x.kind === 'harvest' && crop ? cropIco(crop) : taskIcon(x);
};
const whoName = (x) => {
  const crop = whoCrop(x);
  if (newFieldOf(x)) return newFieldOf(x).name;
  if ((x.kind === 'outbuilding' || x.kind === 'upgrade') && LADDER[x.what]) return LADDER[x.what].name;
  if (giftName(x)) return cap(giftName(x)); // a church, a mill or a bridge
  return `${jobName(x.kind, x.key)}${crop ? `, ${crop}` : ''}`;
};
const whoRef = (x) => JSON.stringify(x.task);
// Hours of one hand as half days, never none; whole days from ten on
const whoDays = (h) => {
  const d = Math.max(0.5, h / (2 * LANE_HALF));
  return halfDays(d < 10 ? d : Math.round(d));
};
const whoFace = (m, cls = '') => faceImg(m, `u2-whof ${cls}`);
function whoMode(on = true) {
  if (on === !!ui.who) return;
  ui.who = on
    ? { held: -1, sel: null, off: -1, at: -1, week: 0, day: -1, past: [], say: null, drag: null, let: false }
    : null;
  if (on) {
    cropsMode(false);
    herdMode(false);
    projOpen(false);
    ui.tab = ui.msg = null;
    closePlace();
    whoView();
  }
  redraw('marks', 'modes', 'who', 'plan', 'placing');
}
// The map as the mode opens: left where it is while the farm and its near work can be read above the paper; else on them, as near as they
// all fit, and never so far that a place cannot be read. Work a long way off (a fishing ground) is brought into sight by its name below.
const WHO_NEAR = 7; // hexes from the house
function whoView() {
  const N = whoNow();
  if (!N || N.home < 0) return;
  const r = stage.getBoundingClientRect(),
    [left, right, top, foot] = [
      r.left + 88,
      r.right - 40,
      r.top + 160,
      r.bottom - 390 - 48 * Math.min(5, N.men.length),
    ],
    near = (i) => Math.hypot(w.hx[i] - w.hx[N.home], w.hy[i] - w.hy[N.home]) < WHO_NEAR * Math.sqrt(3) * w.R,
    tiles = [N.home, ...N.works.map((x) => x.tile).filter(near)],
    [xs, ys] = [tiles.map((i) => w.hx[i]), tiles.map((i) => w.hy[i])],
    [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)],
    on = (x, y) => [r.left + r.width / 2 + (x - cam.x) * cam.z, r.top + r.height / 2 + (y - cam.y) * cam.z],
    [a, b] = [on(x0, y0), on(x1, y1)];
  if (w.R * cam.z >= 24 && a[0] > left && b[0] < right && a[1] > top && b[1] < foot) return;
  stopIntro();
  vel.x = vel.y = 0;
  const fit = Math.min((right - left) / Math.max(1, x1 - x0), Math.max(60, foot - top) / Math.max(1, y1 - y0));
  cam.z = zt = Math.min(CROP_Z, Math.max(24 / w.R, fit));
  cam.x = (x0 + x1) / 2 - ((left + right) / 2 - (r.left + r.width / 2)) / cam.z;
  cam.y = (y0 + y1) / 2 - ((top + foot) / 2 - (r.top + r.height / 2)) / cam.z;
}
// Whether the mode is on still: a tab, a tile's panel, a thing to place or another mode opened over it ends it.
function whoOn() {
  if (ui.who && (ui.tab || ui.bmode || ui.place || ui.at >= 0 || ui.panel || ui.proj.on || ui.crops || ui.herd))
    whoMode(false);
  return !!ui.who;
}
// The people work may be given to, and the household's work laid on them: {men, works (with their tile `tile`), lanes, from, home, ...}
function whoNow() {
  return askOnce('who', () => {
    const men = bPawns()
        .filter((p) => p.ok)
        .map((p) => p.id),
      N = Sim.whoGoes(st, played(), men);
    return N && { ...N, men, works: N.works.map((x) => ({ ...x, tile: x.site >= 0 ? x.site : N.home })) };
  });
}
const whoSel = (N) => (ui.who.sel === null ? null : N.works.find((x) => whoRef(x) === ui.who.sel) || null);
// The half days shown: the day picked, else the week
const whoSpan = () => {
  const { week, day } = ui.who;
  return day < 0 ? [week * WHO_WEEK, (week + 1) * WHO_WEEK] : [day * 2, day * 2 + 2];
};
// A person's list: the work they are named for, in the plan's order
const whoList = (N, m) => N.works.filter((x) => x.i !== null && x.who.includes(m));

// The number of work x among those person m goes to, in order; the pieces of a field's work are one and have one number. 0: not theirs
function whoNth(N, m, x) {
  const one = (y) => (WHO_CUTS.includes(y.kind) ? `${y.kind}${y.site}` : whoRef(y));
  return [...new Set(whoList(N, m).map(one))].indexOf(one(x)) + 1;
}

// ---- the acts ----
function whoSay(text) {
  ui.who.say = { text, until: performance.now() + 5000 };
  redraw('who');
}
function whoLay(x, to) {
  const L = Sim.whoLay(st, played(), x.task, to),
    r = playerPlan('lay', L.lay);
  if (r !== true) return (whoSay(`${cap(plainWords(String(r)))}.`), false);
  ui.who.past.push([L.undo]);
  ui.who.say = null;
  redraw('who', 'marks');
  return true;
}
function whoRest(m, day, off) {
  const r = Sim.command(st, { actor: played(), verb: 'rest', target: m, args: { day, off }, source: 'player' });
  if (r !== true) whoSay(`${cap(plainWords(String(r)))}.`);
  return r === true;
}
// Undone: what the latest act laid, the last of its changes first
function whoUndo() {
  for (const L of (ui.who.past.pop() || []).reverse()) {
    if (L.rest !== undefined) {
      whoRest(L.rest, L.day, L.off);
      continue;
    }
    const r = L.pieces ? whoPieces(L.kind, L.site, L.pieces) : playerPlan('lay', L);
    if (r !== true) return whoSay(`${cap(plainWords(String(r)))}.`);
    if (L.pieces && ui.who.sel !== null) ui.who.sel = whoRef(whoPartsAt(L.kind, L.site)[L.pick].x); // the piece it was done on
  }
  ui.who.say = null;
  redraw('who', 'marks');
}
// The place in the plan right behind (or before) task i for work x
const whoBehind = (x, i) => (x.i !== null && x.i < i ? i : i + 1);
const whoBefore = (x, i) => (x.i !== null && x.i < i ? i - 1 : i);
// Work that cannot begin yet says when, as its bar stands in a week that may not be the one shown
function whoWaits(x) {
  if (x.from === null) return;
  const word = x.kind === 'harvest' ? 'Ripe' : 'Can begin';
  const k = Math.floor((x.from - whoNow().from) / Sim.DAY / 4);
  whoSay(
    `${word} ${laneDate(x.from)}, so it stands in ${k < WHO_WEEKS.length ? WHO_WEEKS[k].toLowerCase() : 'a later week'}.`,
  );
}
// ---- new work, from a tap on a place that has none (Kim, 30 Dec 2026: "continue") ----
// What the Projects panel adds with a place (page/ui2projadd), stone, and at the house brewing and the cutting of timber at home;
// what is built has its own menu
const WHO_CUT = {
  name: 'Cut firewood',
  icon: () => goodIcon('wood'),
  goal: 'firewood',
  takes: (i, f) => i === f.house && Sim.fireView(st, played()).cuttable > 0,
};
let whoNews = null; // made at its first use: the pieces it is of are read later than this
const whoNewOf = () => (whoNews ||= { ...PROJ_ADD, stone: projTrips('stone'), brew: projTrips('brew'), cut: WHO_CUT });
// The kinds of work tile i would take now
function whoOffers(i) {
  const { f } = playedHouse(),
    why = VB['sim/kinds'].goalWhy;
  return Object.keys(whoNewOf()).filter((k) => {
    const A = whoNewOf()[k];
    return A.goal && !(A.wait && A.wait()) && A.takes(i, f) && why(st, played(), A.goal, i) === null;
  });
}
// Whether hex i takes any new work, of the land or building
const whoTakes = (i) => whoOffers(i).length > 0 || whoBuilds(i).length > 0 || whoMenu(i);
// New work k at tile i: last on the list of the person held, or in the plan with nobody named yet. A cutting in the plan already takes the new
// trees too, behind their felling, with the person held beside those who cut
function whoNew(k, i) {
  const W = ui.who,
    A = whoNewOf()[k],
    N = whoNow(),
    held = W.held >= 0 ? [W.held] : [],
    { tasks } = projWork(A, i),
    lay = [],
    undo = [];
  for (const x of tasks) {
    const old = N.works.find((y) => y.i !== null && y.kind in x.task && y.site === x.task[y.kind]),
      L = Sim.whoLay(
        st,
        played(),
        old ? old.task : x.task,
        old
          ? { hand: [...new Set([...old.who, ...held])], at: planNow().tasks.length, n: 'n' in x ? x.n : undefined }
          : { hand: held },
      );
    lay.push(...L.lay.tasks);
    undo.push(...L.undo.tasks);
  }
  const r = playerPlan('lay', { tasks: lay });
  if (r !== true) return whoSay(`${cap(plainWords(String(r)))}.`);
  W.past.push([{ tasks: undo }]);
  W.at = -1;
  const x = whoNow().works.find((y) => y.i !== null && y.kind === A.goal && y.site === i);
  if (x) whoPick(x, W.held);
}
// ---- what is built (page/ui2tray's buildings, begun from here) ----
// What can be built on the house's hex now, as tasks of the plan: the house built up, its foundation, roof and walls, and the outbuildings
/** @returns {TrayItem[]} */
function whoBuilds(i) {
  const { f } = playedHouse();
  if (i !== f.house || campOf(f)) return [];
  return yardEntries(Sim.farmView(st, f.id, st.player.pawn))
    .filter((x) => x.what !== 'hall' && x.kind)
    .map((x) => trayYard(x))
    .flatMap((x) => (x.more ? [x, x.more] : [x]))
    .filter((x) => x.s === 'can');
}
// Whether the build menu has anything for hex i beyond that: a building of its own, or a workshop, begun on its card there
const whoMenu = (i) => {
  const { f } = playedHouse(),
    here = whoBuilds(i).map((x) => x.k);
  return trayHere(f, i).some((s) =>
    s.items.some((x) => traySizes(x).some((y) => y.s === 'can' && !here.includes(y.k))),
  );
};
// Building k begun on the house's hex, last on the list of the person held, or in the plan with nobody named yet
function whoBuild(k, i) {
  const W = ui.who,
    x = whoBuilds(i).find((y) => y.k === k),
    task = x && buildArgs(x.kind, x.what, i);
  if (!task || !whoLay({ task }, { hand: W.held >= 0 ? [W.held] : [] })) return;
  W.at = -1;
  const y = whoNow().works.find(
    (z) => z.i !== null && z.kind === x.kind && (task.what === undefined || z.what === task.what),
  );
  if (y) whoPick(y, W.held);
}
// The build menu opened at hex i, for the person held; once something is begun there, this view is back as it was left
let whoBack = null;
function whoToMenu(i) {
  const W = ui.who;
  whoMode(false);
  buildMode();
  trayHex(i);
  if (W.held >= 0) ui.bwho = [W.held];
  whoBack = Object.assign(W, { at: -1, sel: null, say: null });
}
const whoBuiltWas = UI_CLICKS.traybuild;
UI_CLICKS.traybuild = (d) => {
  const planned = () => (whoBack ? whoNow().works.filter((x) => x.i !== null) : []),
    before = planned();
  whoBuiltWas(d);
  if (!whoBack || ui.tpick || (ui.msg && ui.msg.bad)) return; // not begun
  const W = whoBack,
    x = planned().find((y) => !before.some((z) => whoSame(y, z)));
  [whoBack, ui.bmode, ui.at] = [null, false, -1];
  whoMode();
  ui.who = W;
  // a task of the plan is picked, and an undo takes it off; a new farm's clearing is a project, let go on its own card
  if (x) {
    W.past.push([{ tasks: [{ task: x.task, out: true }] }]);
    whoPick(x, W.held);
  }
  redraw('who', 'marks');
};
// The most trees or trips of work x at once, and what they are counted in
const whoTrip = (x) => Object.values(TRIPS).find((T) => T.goal === x.kind);
const whoUnit = (x) => (x.kind === 'wood' ? 'tree' : (whoTrip(x) || { unit: 'load' }).unit);
const whoMost = (x) => (x.kind === 'wood' ? fellMax(x.site) : whoTrip(x) ? whoTrip(x).max() : 0);
// Whether the cutting planned takes the timber of felling x: it takes that of the fellings nearest before it in the plan, as many as it cuts
function whoCut(x) {
  const cut = cutPlan(),
    all = planNow().tasks,
    at = all.findIndex((t) => ofTile(t) && t.kind === 'firewood' && cut && t.site === cut.site);
  if (!cut || cut.n === undefined) return null;
  let left = cutTo(cut, 0);
  for (let i = at - 1; i >= 0 && left > 0; i--) {
    if (all[i].kind !== 'wood') continue;
    if (i === x.i) return cut;
    left -= cutTo(all[i], 0) * Sim.ECON.woodPerTrip;
  }
  return null;
}
// Work x made n trees or trips, and the cutting of its timber as much more or less; the order and the hands stay as they are
function whoCount(x, n) {
  if (n < 1 || n > whoMost(x)) return;
  const cut = x.kind === 'wood' ? whoCut(x) : null,
    lay = [{ task: x.task, n }],
    back = [{ task: x.task, n: 'n' in x ? x.n : undefined }];
  if (cut) {
    const task = { firewood: cut.site };
    lay.push({ task, n: cutTo(cut, (n - x.n) * Sim.ECON.woodPerTrip) });
    back.push({ task, n: cutTo(cut, 0) });
  }
  const r = playerPlan('lay', { tasks: lay });
  if (r !== true) return whoSay(`${cap(plainWords(String(r)))}.`);
  ui.who.past.push([{ tasks: back }]);
}
// ---- a field's work in pieces (Kim, 29 Dec 2026: "I want to be able to easily split and merge pieces that belong together") ----
// By the plan's op cut (sim/laying); only the ploughing and the reaping, which are counted by the patch
const WHO_CUTS = ['plant', 'harvest'];
const whoSame = (x, y) => whoRef(x) === whoRef(y);
// The pieces of field work x in the plan's order, x itself alone where it is whole: {x, id (its step's), start, n (patches), got (done)}
function whoParts(N, x) {
  if (!x || x.i === null || !WHO_CUTS.includes(x.kind)) return [];
  const { steps } = VB['sim/steps'].taskPlan(st, played()),
    hid = playedHouse().hh.id;
  return N.works
    .filter((y) => y.i !== null && y.kind === x.kind && y.site === x.site)
    .sort((y, z) => y.i - z.i)
    .map((y) => {
      const s = steps[y.i];
      return { x: y, id: s.id, start: s.start ?? null, ...VB['sim/parts'].sizeOf(st, hid, s.what.goal) };
    });
}
// The pieces of kind `kind` at field `site` as the plan has them now
function whoPartsAt(kind, site) {
  const N = whoNow();
  return whoParts(
    N,
    N.works.find((y) => y.i !== null && y.kind === kind && y.site === site),
  );
}
// The work at field `site` laid as `pieces`: {n, hand, start, id (the task whose place it takes; none: behind the one before it), at (its place in
// the plan, where it is to be told), task (what it was called, laid back)}; true, or why not. A piece made anew has a new name: what is still
// to be undone, and what is picked, is told it
function whoPieces(kind, site, pieces) {
  const was = whoPartsAt(kind, site),
    ids = was.map((p) => p.id),
    r = playerPlan('cut', {
      ids,
      pieces: pieces.map(({ n, hand, start, id }) => ({ n, hand, start, place: ids.includes(id) ? id : undefined })),
    });
  if (r !== true) return r;
  const now = whoPartsAt(kind, site),
    W = ui.who,
    names = now.map((p, k) => {
      const old = was.length === now.length ? was[k].x.task : pieces[k].task;
      return [old && old.part, p.x.task.part];
    }),
    told = (text) =>
      text.replace(new RegExp(`(\\{"${kind}":${site},"part":)(\\d+)`, 'g'), (all, head, part) => {
        const name = names.find(([old]) => old === +part);
        return name && name[1] !== undefined ? head + name[1] : all;
      });
  W.past = JSON.parse(told(JSON.stringify(W.past)));
  if (W.sel !== null) W.sel = told(W.sel);
  const moved = pieces.flatMap((p, k) => (p.at === undefined ? [] : [{ task: now[k].x.task, at: p.at }]));
  if (moved.length) playerPlan('lay', { tasks: moved });
  return true;
}
// The field of work x laid as `to` makes of the list of its pieces, as one act; piece k of it is then the one picked
function whoRecut(x, to, k) {
  const was = whoPartsAt(x.kind, x.site),
    back = was.map((p) => ({ n: p.n, hand: p.x.who, start: p.start, id: p.id, at: p.x.i, task: p.x.task })),
    r = whoPieces(x.kind, x.site, to(was.map((p) => ({ n: p.n, hand: p.x.who, start: null, id: p.id }))));
  if (r !== true) return whoSay(`${cap(plainWords(String(r)))}.`);
  const W = ui.who,
    now = whoPartsAt(x.kind, x.site)[k].x;
  W.past.push([{ kind: x.kind, site: x.site, pieces: back, pick: was.findIndex((p) => whoSame(p.x, x)) }]);
  W.sel = whoRef(now);
  if (W.off >= 0 && !now.who.includes(W.off)) W.off = now.who[0] ?? -1;
}
// The piece picked and the one it shares a border with (the one behind it; for the last, the one before): {k (the place of the first of the two),
// a, b, ends (where their border may stand, in patches of the two: not within what is done)}; null for work that is whole
function whoBorder(N, x) {
  const all = whoParts(N, x);
  if (all.length < 2) return null;
  const k = Math.min(
      all.findIndex((p) => whoSame(p.x, x)),
      all.length - 2,
    ),
    [a, b] = [all[k], all[k + 1]],
    ends = [];
  for (let m = 1; m < a.n + b.n; m++) if (!VB['sim/parts'].doneAt([a, b], m)) ends.push(m);
  return { k, a, b, ends };
}
// Where work x is cut: in the middle of what is left of it (Kim: "only to default to 50/50"); 0 for work that is not cut
function whoHalf(N, x) {
  const p = laneOwn() === null ? null : whoParts(N, x).find((q) => whoSame(q.x, x));
  if (!p) return 0;
  const m = Math.ceil(p.got - 1e-6) + Math.floor((p.n - Math.ceil(p.got - 1e-6)) / 2);
  return m >= 1 && m < p.n && !VB['sim/parts'].doneAt([p], m) ? m : 0;
}
// Work x cut in its middle; the piece behind is then picked, to be given to whom it is for
function whoSnip(x) {
  const N = whoNow(),
    m = whoHalf(N, x),
    k = whoParts(N, x).findIndex((p) => whoSame(p.x, x)),
    cut = (all) => [
      ...all.slice(0, k),
      { ...all[k], n: m },
      { n: all[k].n - m, hand: all[k].hand, start: null },
      ...all.slice(k + 1),
    ];
  if (m) whoRecut(x, cut, k + 1);
}
// The border of the piece picked put at patch m of the two: what one no longer does the other does
function whoSlide(x, m) {
  const B = whoBorder(whoNow(), x);
  if (!B || !B.ends.length) return;
  const { k, a, b, ends } = B,
    to = ends.reduce((p, q) => (Math.abs(q - m) < Math.abs(p - m) ? q : p)),
    size = (p, j) => (j === k ? to : j === k + 1 ? a.n + b.n - to : p.n);
  if (to !== a.n) whoRecut(x, (all) => all.map((p, j) => ({ ...p, n: size(p, j) })), whoSame(b.x, x) ? k + 1 : k);
}
// The two pieces at that border made one, for the people of both
function whoJoin(x) {
  const B = whoBorder(whoNow(), x);
  if (!B) return;
  const { k, a, b } = B,
    one = { n: a.n + b.n, hand: [...new Set([...a.x.who, ...b.x.who])], start: null, id: a.id };
  whoRecut(x, (all) => [...all.slice(0, k), one, ...all.slice(k + 2)], k);
}
// Person m goes to work x, last on their list so far, or no longer goes
function whoToggle(m, x) {
  if (x.who.includes(m)) return whoLay(x, { hand: x.who.filter((y) => y !== m) });
  const last = whoList(whoNow(), m).at(-1),
    to = { hand: [...x.who, m] };
  // work others go to already keeps its place in their lists
  if (last && !x.who.length && (x.i === null || x.i < last.i)) to.at = whoBehind(x, last.i);
  if (whoLay(x, to)) whoWaits(x);
}
// The work at tile i as one, where it is one there: a work alone, or the pieces of a field's; null for several
function whoOne(N, i) {
  const xs = whoAt(N, i),
    cut = xs.length > 1 ? whoParts(N, xs[0]).map((p) => p.x) : xs;
  return cut.length && cut.length === xs.length ? cut : null;
}
// Person m goes to the whole of the work `xs` (whoOne), or no longer goes to any of it, as one act
function whoSend(m, xs) {
  const W = ui.who,
    on = xs.some((x) => x.who.includes(m)),
    before = W.past.length;
  for (const ref of xs.map((x) => whoRef(x))) {
    const x = whoNow().works.find((y) => whoRef(y) === ref); // where it stands after the one before
    if (x && x.who.includes(m) === on) whoToggle(m, x);
  }
  if (W.past.length > before + 1) W.past.splice(before, Infinity, W.past.slice(before).flat());
}
// Work x put one earlier or later on person m's list
function whoShift(m, x, by) {
  const list = whoList(whoNow(), m),
    o = list[list.findIndex((y) => whoRef(y) === whoRef(x)) + by];
  if (o) whoLay(x, { at: o.i });
}
// The bar of work x on `from`'s row let go on `to`'s at half day h; on a day by the hour a part of one, and it goes behind what is half done by then
function whoDrop(x, from, to, h) {
  const N = whoNow(),
    row = N.lanes[to],
    hour = N.from + Math.floor(h / 2) * Sim.DAY + (h % 2) * LANE_HALF,
    ahead = new Set(
      ui.who.day < 0
        ? row.slice(0, h).flatMap((c) => c.on)
        : N.hours[to].filter((y) => (y.from + y.to) / 2 < hour).map((y) => y.j),
    ),
    all = [...new Set(row.flatMap((c) => c.on))].filter((j) => j >= 0 && whoRef(N.works[j]) !== whoRef(x)),
    before = all.filter((j) => ahead.has(j)).map((j) => N.works[j].i),
    after = all.filter((j) => !ahead.has(j)).map((j) => N.works[j].i),
    at = before.length
      ? whoBehind(x, Math.max(...before))
      : after.length
        ? whoBefore(x, Math.min(...after))
        : undefined,
    hand = [...new Set([...x.who.filter((m) => m !== from), to])];
  if (whoLay(x, at === undefined ? { hand } : { hand, at })) {
    ui.who.off = to;
    if (x.from !== null && (x.from - N.from) / LANE_HALF / 2 > h) whoWaits(x);
  }
}
const whoPick = (x, off = -1) => {
  const W = ui.who,
    ref = x && whoRef(x);
  W.sel = ref === W.sel && off === W.off ? null : ref;
  W.off = W.sel === null ? -1 : off;
  W.at = -1;
  W.say = null;
};
Object.assign(UI_CLICKS, {
  whoweek: (d) => Object.assign(ui.who, { week: +d.k, day: -1 }),
  whoday: (d) => (ui.who.day = ui.who.day === +d.k ? -1 : +d.k),
  whoundo: () => whoUndo(),
  // a face: with a place picked, whether they go there; else theirs is the hand that the places tapped are given to
  whoface: (d) => {
    const W = ui.who,
      x = whoSel(whoNow()),
      m = +d.k;
    if (x) return (whoToggle(m, x), void (W.off = -1));
    W.held = W.held === m ? -1 : m;
    W.at = -1;
    W.say = null;
  },
  whobar: (d) => {
    const x = whoNow().works.find((y) => whoRef(y) === d.k);
    ui.who.held = -1;
    if (x) whoPick(x, +d.m);
  },
  // work named below: one of several at a place, or work nobody goes to, the map brought to it where it is out of sight
  whowork: (d) => {
    const x = whoNow().works.find((y) => whoRef(y) === d.k),
      W = ui.who;
    if (!x) return;
    if (W.held >= 0) return void whoToggle(W.held, x);
    whoPick(x);
    whoShow(x.tile);
  },
  whoshift: (d) => {
    const x = whoSel(whoNow());
    if (x && ui.who.off >= 0) whoShift(ui.who.off, x, +d.by);
  },
  whonew: (d) => whoNew(d.k, ui.who.at),
  whobuild: (d) => whoBuild(d.k, ui.who.at),
  whomenu: () => whoToMenu(ui.who.at),
  whocount: (d) => {
    const x = whoSel(whoNow());
    if (x) whoCount(x, x.n + +d.by);
  },
  whosnip: () => {
    const x = whoSel(whoNow());
    if (x) whoSnip(x);
  },
  whojoin: () => {
    const x = whoSel(whoNow());
    if (x) whoJoin(x);
  },
  whogone: (d) => whoSay(`${d.say}.`),
  // a day of rest for the person held, or no longer; a bar of rest tapped holds its person, whose days of rest stand below
  whorest: (d) => {
    const { held } = ui.who,
      off = VB['sim/worn'].restDays(st, held).includes(+d.k);
    if (whoRest(held, +d.k, off)) ui.who.past.push([{ rest: held, day: +d.k, off: !off }]);
  },
  whorests: (d) => Object.assign(ui.who, { held: +d.k, sel: null, at: -1, say: null }),
  whobin: () => {
    const x = whoSel(whoNow());
    if (x && whoLay(x, { out: true })) ui.who.sel = null;
  },
});
for (const k of [
  'whoweek',
  'whoday',
  'whoundo',
  'whoface',
  'whobar',
  'whowork',
  'whoshift',
  'whobin',
  'whonew',
  'whobuild',
  'whomenu',
  'whocount',
  'whosnip',
  'whojoin',
  'whogone',
  'whorest',
  'whorests',
]) {
  const act = UI_CLICKS[k];
  UI_CLICKS[k] = (d) => {
    if (ui.who) act(d);
    redraw('who', 'marks');
  };
}
// Tile i brought between the top bar and the paper, where it is not in sight there
function whoShow(i) {
  const r = stage.getBoundingClientRect(),
    [top, foot] = [r.top + 120, u2.who.getBoundingClientRect().top - 30],
    x = r.left + r.width / 2 + (w.hx[i] - cam.x) * cam.z,
    y = r.top + r.height / 2 + (w.hy[i] - cam.y) * cam.z;
  if (x > r.left + 30 && x < r.right - 30 && y > top && y < foot) return;
  stopIntro();
  vel.x = vel.y = 0;
  cam.x = w.hx[i];
  cam.y = w.hy[i] - ((top + foot) / 2 - (r.top + r.height / 2)) / cam.z;
}

// ---- the map ----
const whoAt = (N, i) => N.works.filter((x) => x.tile === i);
// The way person m goes, from the house from place to place: drawn in the landscape's pixels about the house
function whoWay(N, m) {
  const tiles = [N.home, ...whoList(N, m).map((x) => x.tile)].filter((t, k, a) => t >= 0 && t !== a[k - 1]);
  if (tiles.length < 2) return [];
  const pts = tiles
    .map((t) => `${(w.hx[t] - w.hx[N.home]).toFixed(1)},${(w.hy[t] - w.hy[N.home]).toFixed(1)}`)
    .join(' ');
  return [
    {
      id: 'whoway',
      tile: N.home,
      cls: 'u2-whoway',
      world: true,
      html: `<svg width="1" height="1" aria-hidden="true"><polyline points="${pts}"/><polyline class="d" points="${pts}"/></svg>`,
    },
  ];
}
function whoMark(N, i, there) {
  const W = ui.who,
    xs = whoAt(N, i),
    sel = whoSel(N),
    one = xs[0],
    goes = [...new Set(xs.flatMap((x) => x.who))].filter((m) => N.men.includes(m)),
    first = W.held >= 0 && whoList(N, W.held).find((x) => x.tile === i),
    n = first ? whoNth(N, W.held, first) : 0,
    loose = xs.some((x) => x.i !== null && !x.who.length), // in the plan, for whoever is free
    cls = [
      'u2-whop',
      goes.length ? '' : 'none',
      xs.some((x) => x.late) ? 'late' : '',
      W.at === i || (sel && sel.tile === i) ? 'sel' : '',
    ],
    faces = goes.length
      ? `<span class="who n${Math.min(4, goes.length)}">${goes
          .slice(0, 4)
          .map((m) => whoFace(m, xs.some((x) => there(m, x)) ? '' : 'off'))
          .join('')}</span>`
      : loose
        ? `<span class="any">${ICON.people}</span>`
        : '',
    kinds = xs.filter((x, k) => xs.findIndex((y) => y.kind === x.kind) === k), // the pieces of a field's work are one there
    head =
      kinds.length > 1
        ? kinds
            .slice(0, 3)
            .map((x) => whoIcon(x))
            .join('')
        : `${whoIcon(one)}<b>${whoDays(xs.reduce((t, x) => t + x.hours, 0))} d</b>`;
  return {
    id: `who${i}`,
    tile: i,
    cls: cls.filter(Boolean).join(' '),
    html:
      `<div style="--c:${whoHue(xs.find((x) => x.who.length) || one)}"><div><span class="w">${head}</span>${faces}</div></div>` +
      (n ? `<i>${n}</i>` : ''),
  };
}
// The marks of the mode, in place of the map's others (page/ui2land landMarks)
function whoMarks() {
  if (!needsRead('marks')) return;
  const N = whoNow(),
    W = ui.who,
    key = N && JSON.stringify([N.works, N.men, W.week, W.day, W.held, W.sel, W.at]);
  if (!needsDraw('marks', `who|${Math.floor(st.t)}|${key}`)) return;
  ui.pins = [];
  if (!N) return u2Marks([]);
  const [a, b] = whoSpan(),
    there = (m, x) => N.lanes[m].slice(a, b).some((c) => c.on.some((j) => j >= 0 && N.works[j].i === x.i));
  u2Marks([
    ...(W.held >= 0 ? whoWay(N, W.held) : []),
    ...[...new Set(N.works.map((x) => x.tile))].filter((i) => i >= 0).map((i) => whoMark(N, i, there)),
    ...(W.at >= 0 && !whoAt(N, W.at).length
      ? [
          {
            id: 'whonew',
            tile: W.at,
            cls: 'u2-whop none sel',
            html: `<div><div><span class="w">${actIcon('plus')}</span></div></div>`,
          },
        ]
      : []),
  ]);
}
// Whether hex i is the house's and something can be built there: a tap then lists that too, beside its work
const whoYard = (i) => whoBuilds(i).length > 0;
// A tap on the map in the mode: tile i
function whoTap(i) {
  const W = ui.who,
    N = whoNow(),
    xs = N ? whoAt(N, i) : [],
    whole = W.held >= 0 && xs.length ? whoOne(N, i) : null;
  W.say = null;
  if (!xs.length) {
    const open = W.at >= 0 || W.sel !== null,
      takes = N && W.at !== i && whoTakes(i);
    W.off = -1;
    W.sel = null;
    W.at = takes ? i : -1;
    if (!takes && !open) whoSay('No work to plan here.');
  } else if (whole && !whoYard(i)) ((W.at = -1), (W.sel = null), whoSend(W.held, whole));
  else if (xs.length > 1 || whoYard(i))
    ((W.at = W.at === i ? -1 : i), (W.sel = null)); // which work: asked below
  else whoPick(xs[0]);
  redraw('who', 'marks');
  return true;
}
// With a face held, a stroke that begins on a place sends them to each it goes over, as one change; elsewhere the map moves
const whoGrabWas = mapGrab;
mapGrab = (sx, sy) => {
  if (!ui.who || !u2Live()) return whoGrabWas(sx, sy);
  const W = ui.who,
    under = (x, y) => loc(...toWorld(x, y), [0, 0]),
    from = under(sx, sy);
  if (W.held < 0 || !whoAt(whoNow(), from).length) return null;
  const done = new Set(),
    before = W.past.length;
  return (x, y, first) => {
    if (first === true || first === 'cancel') return;
    for (const i of [from, under(x, y)]) {
      if (done.has(i)) continue;
      done.add(i);
      const whole = whoOne(whoNow(), i);
      if (whole && !whole.some((x) => x.who.includes(W.held))) whoSend(W.held, whole);
      if (W.past.length > before + 1) W.past.splice(before, Infinity, W.past.slice(before).flat()); // one stroke, one undo
    }
    renderHud();
  };
};

// ---- the paper below ----
function whoTabs(N) {
  const W = ui.who;
  return (
    '<div class="u2-croptabs u2-whotabs">' +
    WHO_WEEKS.map((name, k) => {
      const free = N.men.reduce(
          (n, m) => n + N.lanes[m].slice(k * WHO_WEEK, (k + 1) * WHO_WEEK).reduce((a, c) => a + c.free, 0),
          0,
        ),
        d = Math.floor(free / LANE_HALF) / 2;
      return (
        `<button type="button" data-hud="whoweek" data-k="${k}" aria-pressed="${W.week === k}">${name}` +
        `<b class="${d ? 'part' : ''}">${d ? `${halfDays(d)} d free` : 'full'}</b></button>`
      );
    }).join('') +
    '</div>'
  );
}
function whoHeads(N) {
  const W = ui.who;
  let out = '';
  for (let d = W.week * 4; d < W.week * 4 + 4; d++) {
    const c = Sim.cal(N.from + d * Sim.DAY),
      now = d === 0 ? 'Today' : c.sday + 1;
    out +=
      `<button type="button" data-hud="whoday" data-k="${d}" aria-pressed="${W.day === d}" ` +
      `aria-label="${laneDate(N.from + d * Sim.DAY)}">${d % 4 && c.sday ? '' : seasonIcon(c.season)}<b>${now}</b></button>`;
  }
  return `<div class="u2-whorow heads"><span></span><div>${out}</div></div>`;
}
// A day picked: the row is its working day by the hour, WHO_HOURS of it as wide as a half day of the week
const WHO_HOURS = (2 * LANE_HALF) / WHO_WEEK;
const whoDayFrom = (N) => N.from + ui.who.day * Sim.DAY; // its first hour
const whoDayBars = (N, m) =>
  N.hours[m]
    .map((x) => ({
      j: x.j,
      kind: x.kind,
      a: Math.max(0, (x.from - whoDayFrom(N)) / WHO_HOURS),
      b: Math.min(WHO_WEEK, (x.to - whoDayFrom(N)) / WHO_HOURS),
    }))
    .filter((x) => x.b > x.a);
// The hours over the rows of a day
const whoClock = () =>
  ui.who.day < 0
    ? ''
    : `<div class="u2-whorow hours"><span></span><div>${[0, 3, 6, 9, 12]
        .filter((h) => h <= 2 * LANE_HALF)
        .map((h) => `<i style="left:${(h / (2 * LANE_HALF)) * 100}%">${Sim.WORK[0] + h}</i>`)
        .join('')}</div></div>`;
// The bars of a row in the week shown: {j (the work, or -1: hired out), a, b (in half days from the week's first)}, a half day shared by what is
// done in it, and a work that goes on through several one bar
function whoBars(N, m) {
  if (ui.who.day >= 0) return whoDayBars(N, m);
  const cells = N.lanes[m].slice(ui.who.week * WHO_WEEK, (ui.who.week + 1) * WHO_WEEK),
    bars = [];
  cells.forEach((c, h) =>
    c.on.forEach((j, k) => {
      const last = bars.at(-1),
        [a, b] = [h + k / c.on.length, h + (k + 1) / c.on.length];
      if (last && last.j === j && Math.abs(last.b - a) < 1e-6) last.b = b;
      else bars.push({ j, a, b });
    }),
  );
  return bars;
}
function whoBar(N, m, { j, a, b, kind = null }) {
  const W = ui.who,
    at = `left:calc(${(a * 12.5).toFixed(2)}% + 1px);width:calc(${((b - a) * 12.5).toFixed(2)}% - 3px)`;
  if (j === VB['sim/whogoes'].RESTS || kind === 'rest') {
    const say = `${st.pawns[m].given} rests`;
    return (
      `<button type="button" class="u2-whobar hired" data-hud="whorests" data-key="rest/${a}" data-k="${m}" ` +
      `style="${at}" aria-label="${esc(say)}">${goodIcon('rest')}</button>`
    );
  }
  if (j === null || j < 0) {
    const [what, icon] =
        j === null
          ? [`at this: ${kindName(kind).toLowerCase()}`, actIcon(KIND_ICON[kind] || 'hoe')]
          : j === VB['sim/whogoes'].AWAY
            ? ['on a journey', actIcon('walk')]
            : ['at work for another farm', ICON.people],
      say = `${st.pawns[m].given} is ${what}`;
    return (
      `<button type="button" class="u2-whobar hired" data-hud="whogone" data-key="gone/${a}" data-say="${esc(say)}" ` +
      `style="${at}" aria-label="${esc(say)}">${icon}</button>`
    );
  }
  const x = N.works[j],
    ref = whoRef(x),
    n = W.held === m ? whoNth(N, m, x) : 0,
    // the walk there and back, gray at the bar's two ends (Kim, 30 Dec 2026)
    walk = `${Math.min(35, (x.way / (W.day < 0 ? LANE_HALF : WHO_HOURS) / (b - a)) * 100).toFixed(0)}%`,
    starts = whoFirst(N, m, j, a),
    ends = whoLast(N, m, j, b),
    cls = `${x.who.length ? '' : ' any'}${x.late ? ' late' : ''}${W.sel === ref ? ' sel' : ''}`;
  return (
    `<button type="button" class="u2-whobar${cls}" data-hud="whobar" data-key="${esc(ref)}/${a}" data-k="${esc(ref)}" data-m="${m}" ` +
    `style="${at};--c:${whoHue(x)}" aria-label="${esc(`${st.pawns[m].given}: ${whoName(x)}`)}">` +
    `${starts && x.way >= 0.5 ? `<u style="left:0;width:${walk}"></u>` : ''}${ends && x.way >= 0.5 ? `<u style="right:0;width:${walk}"></u>` : ''}` +
    `${n && b - a > 1.5 ? `<b>${n}</b>` : ''}${whoIcon(x)}</button>`
  );
}
// Whether the bar of work j that begins at a (ends at b) of the week shown is where person m first (last) is at it
const whoFirst = (N, m, j, a) =>
  ui.who.day >= 0
    ? !whoDayBars(N, m).some((x) => x.j === j && x.a < a - 1e-6)
    : !N.lanes[m].slice(0, ui.who.week * WHO_WEEK + Math.floor(a)).some((c) => c.on.includes(j));
const whoLast = (N, m, j, b) =>
  ui.who.day >= 0
    ? !whoDayBars(N, m).some((x) => x.j === j && x.b > b + 1e-6)
    : !N.lanes[m].slice(ui.who.week * WHO_WEEK + Math.ceil(b)).some((c) => c.on.includes(j));
function whoRow(N, m) {
  const W = ui.who,
    x = whoSel(N),
    gone =
      W.day < 0
        ? W.week
          ? 0
          : Math.min(2, Math.max(0, (st.t - N.from) / LANE_HALF))
        : W.day
          ? 0
          : Math.min(WHO_WEEK, Math.max(0, (st.t - N.from) / WHO_HOURS)), // today's hours gone by
    cls = x ? (x.who.includes(m) ? 'go' : 'ask') : '';
  return (
    `<div class="u2-whorow"><button type="button" class="u2-whoface ${cls}" data-hud="whoface" data-k="${m}" ` +
    `aria-pressed="${x ? x.who.includes(m) : W.held === m}" aria-label="${esc(st.pawns[m].given)}">${whoFace(m)}</button>` +
    `<div class="u2-wholane" data-lane="${m}">${gone ? `<s style="width:${(gone * 12.5).toFixed(1)}%"></s>` : ''}` +
    `${whoBars(N, m)
      .map((b) => whoBar(N, m, b))
      .join('')}</div></div>`
  );
}
// What stands under the rows: the place picked, the work at a place of several, the person held, or the work nobody goes to yet
const whoFaces = (x) =>
  x.who
    .slice(0, 2)
    .map((m) => whoFace(m))
    .join('');
const whoChip = (x, on = false) => {
  const piece = x.task.part !== undefined && whoParts(whoNow(), x).find((p) => whoSame(p.x, x));
  const ref = esc(whoRef(x));
  return (
    `<button type="button" class="u2-whochip${x.who.length ? '' : ' none'}" data-hud="whowork" data-key="${ref}" data-k="${ref}" ` +
    `style="--c:${x.who.length ? whoHue(x) : ''}" aria-pressed="${on}" aria-label="${esc(whoName(x))}">${whoIcon(x)}` +
    `${piece ? `${whoFaces(x)}${piece.n} patches` : `${whoDays(x.hours)} d`}</button>`
  );
};
const whoNewChip = (k) => {
  const A = whoNewOf()[k],
    hours = Sim.whoOffer(st, played(), A.goal, ui.who.at, A.n) + (A.cut ? A.n * Sim.KINDS.firewood.hours : 0); // a tree is a load to cut
  return (
    `<button type="button" class="u2-whochip none" data-hud="whonew" data-key="new/${k}" data-k="${k}">${A.icon()}${A.name}` +
    `<small>${whoDays(hours)} d</small></button>`
  );
};
// A building that can be begun: its days of work, and the timber, stone and tiles it takes
const whoBuildChip = (x) => {
  const n = x.needs || {},
    takes = [
      ['timber', n.timber],
      ['stone', n.stone],
      ['rooftile', n.tiles],
    ].filter(([, k]) => k > 0);
  return (
    `<button type="button" class="u2-whochip none" data-hud="whobuild" data-key="build/${x.k}" data-k="${x.k}">${x.icon()}${esc(x.name)}` +
    `<small>${whoDays(n.hours)} d` +
    `${takes.map(([good, k]) => `${goodIcon(good)}${Math.round(k)}`).join('')}</small></button>`
  );
};
// All the new work hex i takes: of the land, then what can be built, then the build menu for the rest
const whoNewChips = (i) =>
  whoOffers(i).map(whoNewChip).join('') +
  whoBuilds(i).map(whoBuildChip).join('') +
  (whoMenu(i)
    ? `<button type="button" class="u2-whochip none" data-hud="whomenu" data-key="new/menu">${actIcon('build')}${whoYard(i) ? 'More' : 'Building'}</button>`
    : '');
// When work x is done, or that it is too late; and the walk to it
function whoState(x) {
  const done =
      x.i === null
        ? `${x.from === null ? '' : `${x.kind === 'harvest' ? 'Ripe' : 'Can begin'} ${laneDate(x.from)}. `}Tap who goes`
        : !x.who.length
          ? 'Whoever is free does it. Tap who goes'
          : x.ends === null
            ? 'Not done in these four weeks'
            : `Done ${laneDate(x.ends - 0.1)}`,
    late = x.late && x.due ? `, too late: ${esc(x.due.what)} is ${laneDate(x.due.t - 0.1)}` : '',
    // work not done in the weeks shown ends after them
    ends = x.ends ?? (x.i === null ? null : whoNow().from + WHO_WEEKS.length * 4 * Sim.DAY),
    risk = !late && frostRisk(x.due, ends) ? '. The frost may come first' : '';
  return `<small class="${late ? 'bad' : ''}">${done}${late}${risk}${x.way >= 0.5 && !late && !risk ? `. Walk ${halfHours(x.way)} h` : ''}</small>`;
}
// A piece of a field's work: its border with the one beside it slid along the two, whose they are at its ends; cut again, and joined
function whoPiece(N, x, B, btn) {
  const { a, b, ends } = B,
    side = (p, word) =>
      `<span class="${whoSame(p.x, x) ? 'on' : ''}" data-side="${word}">` +
      `${p.x.who.length ? whoFaces(p.x) : ICON.people}<b>${p.n}<small>patches</small></b></span>`;
  return (
    `<div class="u2-whocut"><div>${whoIcon(x)}<p>${whoDays(x.hours)} ${x.hours < 3 * LANE_HALF ? 'day' : 'days'}` +
    `${whoState(x)}</p>` +
    (whoHalf(N, x) ? btn('whosnip', 'Cut in two', actIcon('snip')) : '') +
    btn('whojoin', 'Join the two', actIcon('link')) +
    btn('whobin', 'Take it off the plan', ICON.trash) +
    `</div><div class="row">${side(a, 'a')}<input type="range" data-key="${esc(whoRef(x))}/${a.n}" min="1" max="${a.n + b.n - 1}" ` +
    `value="${a.n}" aria-label="Patches of the first piece"${ends.length ? '' : ' disabled'}>${side(b, 'b')}</div></div>`
  );
}
function whoPicked(N, x) {
  const { off } = ui.who,
    list = off >= 0 ? whoList(N, off) : [],
    k = list.findIndex((y) => y === x),
    btn = (hud, label, icon, more = '') =>
      `<button type="button" class="u2-whobtn" data-hud="${hud}" aria-label="${label}" title="${label}"${more}>${icon}</button>`;
  const B = whoBorder(N, x);
  if (B) return whoPiece(N, x, B, btn);
  return (
    `<p>${esc(whoName(x))}, ${whoDays(x.hours)} ${x.hours < 3 * LANE_HALF ? 'day' : 'days'}${whoState(x)}</p>` +
    (x.n !== undefined && whoMost(x)
      ? btn('whocount', 'Fewer', '−', ` data-by="-1"${x.n > 1 ? '' : ' disabled'}`) +
        `<span class="u2-whon"><b>${x.n}</b>${whoUnit(x)}${x.n === 1 ? '' : 's'}</span>` +
        btn('whocount', 'More', '+', ` data-by="1"${x.n < whoMost(x) ? '' : ' disabled'}`)
      : '') +
    (whoHalf(N, x) ? btn('whosnip', 'Cut in two', actIcon('snip')) : '') +
    (k >= 0 && list.length > 1 && !(x.n !== undefined && whoMost(x))
      ? btn('whoshift', 'Earlier', '◂', ` data-by="-1"${k ? '' : ' disabled'}`) +
        btn('whoshift', 'Later', '▸', ` data-by="1"${k < list.length - 1 ? '' : ' disabled'}`)
      : '') +
    (x.i === null ? '' : btn('whobin', 'Take it off the plan', ICON.trash))
  );
}
// The days shown, each a day of rest for person m when pressed (Kim, 2 Jan 2027: "a rest you plan"); one that is another farm's is not offered
const whoRests = (N, m) => {
  const W = ui.who,
    days = W.day >= 0 ? [W.day] : [0, 1, 2, 3].map((d) => W.week * 4 + d),
    rests = VB['sim/worn'].restDays(st, m);
  return days
    .map((d) => {
      const day = Math.floor(N.from / Sim.DAY) + d,
        on = rests.includes(day),
        name = d ? String(Sim.cal(N.from + d * Sim.DAY).sday + 1) : 'Today';
      return (
        `<button type="button" class="u2-whochip none" data-hud="whorest" data-key="rest/${m}/${day}" data-k="${day}" aria-pressed="${on}" ` +
        `aria-label="Rest ${d ? laneDate(N.from + d * Sim.DAY) : 'today'}"${on || Sim.restWhy(st, m, day) === null ? '' : ' disabled'}>` +
        `${name}</button>`
      );
    })
    .join('');
};
const halfHours = (h) => halfDays(Math.round(h * 2) / 2);
function whoFoot(N) {
  const W = ui.who,
    x = whoSel(N),
    many = (xs, more = '') =>
      `<div class="many">${xs.map((y) => whoChip(y, W.held >= 0 && y.who.includes(W.held))).join('')}${more}</div>`,
    here = W.at >= 0 ? whoAt(N, W.at) : [],
    open = N.works.filter((y) => y.i === null);
  if (W.say) return `<p role="status">${esc(W.say.text)}</p>`;
  if (here.length && whoYard(W.at))
    return `<p class="lead">Which work?</p>${many(here, `<p class="lead">New</p>${whoNewChips(W.at)}`)}`;
  if (here.length > 1) return `<p class="lead">Which work?</p>${many(here)}`;
  if (x) return whoPicked(N, x);
  if (W.at >= 0) return `<p class="lead">New work here</p><div class="many">${whoNewChips(W.at)}</div>`;
  if (W.held >= 0)
    return (
      `<p>${esc(st.pawns[W.held].given)} goes<small>Tap places in order</small></p>` +
      `<div class="many rests"><p class="lead">${goodIcon('rest')}Rest</p>${whoRests(N, W.held)}</div>`
    );
  if (open.length) return `<p class="lead">Nobody goes here yet</p>${many(open)}`;
  return `<p>${N.works.length ? 'All work is in the plan' : 'No work is waiting'}<small>Tap a face, then places</small></p>`;
}
// Each frame in play (renderHud): the paper and the undo while the mode is on
function renderWho() {
  const on = whoOn();
  if (whoBack && !ui.bmode) whoBack = null; // the build menu left with nothing begun
  u2.who.hidden = !on;
  if (!on) return;
  const W = ui.who;
  if (W.say && performance.now() > W.say.until) {
    W.say = null;
    redraw('who');
  }
  if (W.drag || !needsRead('who')) return;
  const N = whoNow();
  if (!N) return void (u2.who.hidden = true);
  if (W.sel !== null && !whoSel(N)) W.sel = null; // done meanwhile
  if (!N.men.includes(W.held)) W.held = -1;
  patchHTML(
    u2.who,
    '<div class="u2-croptools">' +
      (W.past.length
        ? `<button type="button" class="u2-corner" data-hud="whoundo" aria-label="Undo" title="Undo">${ICON.undo}</button>`
        : '') +
      `</div><div class="u2-croppaper">${whoTabs(N)}${whoHeads(N)}${whoClock()}` +
      `<div class="u2-whorows${W.day < 0 ? '' : ' day'}">${N.men.map((m) => whoRow(N, m)).join('')}</div>` +
      `<div class="u2-whofoot">${whoFoot(N)}</div></div>`,
  );
}
// ---- a bar held: along its row, or to another person's ----
u2.who.addEventListener('pointerdown', (e) => {
  const b = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest('.u2-whobar[data-k]')),
    W = ui.who;
  if (!W) return;
  W.let = false;
  if (b && !W.drag && !e.button)
    W.drag = { k: b.dataset.k, m: +b.dataset.m, el: b, id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
});
addEventListener('pointermove', (e) => {
  const H = ui.who && ui.who.drag;
  if (!H || e.pointerId !== H.id) return;
  const [x, y] = [e.clientX - H.x, e.clientY - H.y];
  if (!H.on) {
    if (Math.hypot(x, y) < TAP_PX) return;
    H.on = true;
    H.el.classList.add('held');
    u2.who.setPointerCapture(e.pointerId);
  }
  H.el.style.transform = `translate(${x}px, ${y}px)`;
});
// the border of two pieces slid: its numbers go with the finger, the plan is changed when it is let go
const whoRange = (e) => (ui.who && e.target.matches('.u2-whocut input') ? e.target : null);
u2.who.addEventListener('input', (e) => {
  const r = whoRange(e);
  if (!r) return;
  const [a, b] = r.parentNode.querySelectorAll('span b');
  a.textContent = r.value;
  b.textContent = String(+r.max + 1 - +r.value);
});
u2.who.addEventListener('change', (e) => {
  const r = whoRange(e),
    x = r && whoSel(whoNow());
  if (x) whoSlide(x, +r.value);
  redraw('who', 'marks');
});
function whoLetGo(e) {
  const W = ui.who,
    H = W && W.drag;
  if (!H || e.pointerId !== H.id) return;
  W.drag = null;
  if (!H.on) return;
  W.let = true;
  const r = H.el.getBoundingClientRect(),
    lanes = [.../** @type {NodeListOf<HTMLElement>} */ (u2.who.querySelectorAll('.u2-wholane'))],
    far = (l) => Math.abs(l.getBoundingClientRect().top + l.offsetHeight / 2 - r.top - r.height / 2),
    lane = lanes.reduce((a, l) => (far(l) < far(a) ? l : a)),
    box = lane.getBoundingClientRect(),
    x = whoNow().works.find((y) => whoRef(y) === H.k);
  H.el.classList.remove('held');
  H.el.style.transform = '';
  if (x && e.type === 'pointerup') {
    const f = (r.left - box.left) / box.width,
      h = Math.max(0, Math.min(WHO_WEEK - 1, Math.round(f * WHO_WEEK)));
    W.sel = H.k;
    W.held = W.at = -1;
    whoDrop(
      x,
      H.m,
      +lane.dataset.lane,
      W.day < 0 ? W.week * WHO_WEEK + h : 2 * (W.day + Math.max(0, Math.min(0.99, f))),
    );
  }
  redraw('who', 'marks');
}
addEventListener('pointerup', whoLetGo);
addEventListener('pointercancel', whoLetGo);
// the click a browser makes of a finger lifted off a bar let go is no tap
u2.who.addEventListener(
  'click',
  (e) => {
    if (ui.who && ui.who.let) e.stopPropagation();
    if (ui.who) ui.who.let = false;
  },
  true,
);
