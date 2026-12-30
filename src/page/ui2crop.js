// @sys page/ui2crop: the fields of one crop as one line of the plan strip: one bar for them, a mark where each field ends, moved, given and removed as one
// Kim, 29 Dec 2026 (thread "Review abstraction levels with Opus"): "What if you have many tiles of, for example, barley?", and on the card:
// "Start with one line per crop". Most farms with a crop have several fields of it, and a bar a field filled the week with the same icon.
// The plan still holds a task a field (sim/steps), each worked as before; this is how they are shown and moved. The same work on the
// fields of one crop, given to the same people, one field after another, is one bar: their order is their tasks' order in the plan. The
// first begins at its hour, each other where the one before it ends. A field planned half a working day or more after the one before it, or
// with other work of its people between, is a bar of its own. The bar's card lists the fields; one picked there is given, removed, put
// earlier or later, or dragged off the bar, alone. The meadows of the haymaking are put together likewise, as the Projects panel does.

// The crop's work a task of the plan is of: 'plant:barley', 'harvest:rye', 'hay'; null for any other. New ground is planted with barley
// (sim/projectview fieldsByCrop says so too), and ground that waits for its season (the crop plan) is a line of its own.
function laneCropOf(t) {
  if (t.kind === 'hay') return 'hay';
  if (t.kind !== 'plant' && t.kind !== 'harvest') return null;
  const { f } = playedHouse(),
    fd = f && f.fields.find((x) => x.tile === t.site),
    crop = fd ? fd.crop : 'barley',
    waits =
      !fd &&
      VB['sim/projects']
        .projectsOf(st, 'household', playedHouse().hh.id)
        .some((p) => p.opens > st.t && p.steps[0].place === t.site),
    C = VB['sim/crops'].CROPS[crop];
  return C && !C.fallow && !waits ? `${t.kind}:${crop}` : null;
}

// ---- which tasks are one line ----
// The strip's tasks (page/ui2ahead laneTask) with those of one crop's work put together.
function laneCrops(A, tasks, table, sleep) {
  for (const x of tasks) {
    x.crop = laneCropOf(x.t);
    if (x.t.kind === 'plant' && x.crop) x.pop.sown = laneSownWords(x.crop.split(':')[1]);
  }
  return table ? laneCropsTable(tasks, table) : laneCropsHand(tasks, sleep);
}
// A household planned by hand: along the plan's order, a field after another of its crop and its people. One with no hour of its own is
// laid where the one before it ends, its pin with it, whatever the agenda reckoned from now. One the player cut off from it (step.cut, page/
// ui2edit) is laid there too, a bar of its own.
function laneCropsHand(tasks, sleep) {
  const last = new Map(), // the line a lane's work so far ends in
    lines = [];
  for (const x of tasks) {
    const own = x.lanes.join(),
      L = last.get(x.lanes[0]),
      with_ = !!x.crop && !!L && L.crop === x.crop && x.lanes.every((m) => last.get(m) === L),
      set = x.s && x.s.start !== undefined,
      one = with_ && L.own === own && !(x.s && x.s.cut); // it may be one line with it
    let part = { x, t0: x.pin ? x.pin.t0 : null, t1: x.pin ? x.pin.t1 : null },
      joins = one && with_ && !x.pin && L.t1 === null; // neither is laid in the days ahead
    if (with_ && x.pin && L.t1 !== null) {
      if (!set) laneSooner(L, x, sleep);
      const near = part.t0 > L.t0 - 1e-6 && VB['sim/ahead'].workBetween(L.t1, part.t0) < LANE_HALF;
      if (!set || (near && one)) {
        const t0 = set ? Math.max(part.t0, L.t1) : L.t1,
          { t0: a, t1: b } = set || !x.e ? part : { t0: x.e.starts, t1: x.e.ends }, // the hours its work is laid in
          long = Math.max(set ? 0 : x.pin.long || 0, laneAwake(a, b, sleep)); // it only takes longer, as every bar (page/ui2pins)
        part = { x, t0, t1: VB['sim/ahead'].past(t0, long, sleep) };
        joins = one;
        if (!set) Object.assign(x.pin, { t0, t1: part.t1, long, follows: true });
      }
    } else if (x.pin && x.pin.follows && !set) {
      // the one before it is done or gone: it begins as the agenda has it
      x.pin.follows = false;
      if (x.e && x.e.starts < x.pin.t0) x.pin.t0 = part.t0 = Math.max(st.t, x.e.starts);
    }
    if (joins) (L.parts.push(part), (L.t1 = part.t1));
    else lines.push({ crop: x.crop, own, parts: [part], t0: part.t0, t1: part.t1 });
    for (const m of x.lanes) last.set(m, joins ? L : lines.at(-1));
  }
  const xs = lines.map((L) => (L.parts.length > 1 ? laneCrop(L.parts, null) : L.parts[0].x));
  lanePiecesOf(lines, xs);
  return xs;
}
// Where all of line L waits (a reaped field's sheaves drying, all that is left of it), and the agenda has task x of the same crop done
// meanwhile: the line begins when x does, not when the wait is over
function laneSooner(L, x, sleep) {
  const at = x.e ? Math.max(st.t, x.e.starts) : Infinity;
  if (!(L.t0 > at + 0.5) || !L.parts.every(({ x: y }) => y.e && y.e.starts > at + 0.5 && !(y.s && y.s.start > st.t)))
    return;
  let t = at;
  for (const p of L.parts) {
    const t1 = VB['sim/ahead'].past(t, laneAwake(p.t0, p.t1, sleep), sleep);
    (Object.assign(p, { t0: t, t1 }), Object.assign(p.x.pin, { t0: t, t1 }), (t = t1));
  }
  ((L.t0 = at), (L.t1 = t));
}
// An automatic household: along each lane of its timetable, the bars of a crop's fields that follow one another; its other bars as they are.
function laneCropsTable(tasks, table) {
  const out = [],
    taken = new Set();
  for (const [m, row] of table) {
    let run = [];
    const close = () => {
      if (new Set(run.map((b) => b.i)).size > 1) {
        for (const b of run) taken.add(b);
        out.push(
          laneCrop(
            run.map((b) => ({ x: tasks[b.i], t0: b.pin.t0, t1: b.pin.t1, b })),
            m,
          ),
        );
      }
      run = [];
    };
    for (const b of [...row].sort((p, q) => p.pin.t0 - q.pin.t0)) {
      const was = run.at(-1),
        crop = b.i === null ? null : tasks[b.i].crop;
      if (was && (tasks[was.i].crop !== crop || VB['sim/ahead'].workBetween(was.pin.t1, b.pin.t0) >= LANE_HALF))
        close();
      if (crop) run.push(b);
    }
    close();
  }
  for (const x of tasks) {
    const left = x.bars.filter((b) => !taken.has(b));
    if (left.length || !x.bars.length) out.push(Object.assign(x, { bars: left }));
  }
  return out.sort((a, b) => a.i - b.i);
}
// Why a field turns up sown with no sowing of its own in the plan, for the card: the one job does both; and how many of the crop's are sown
function laneSownWords(crop) {
  const fields = playedHouse().f.fields.filter((fd) => fd.crop === crop),
    n = fields.filter((fd) => ['sown', 'growing', 'ripe'].includes(fd.stage)).length;
  return `Each field is sown as it is ploughed.${n ? ` ${n} of your ${fields.length} ${crop} fields ${n === 1 ? 'is' : 'are'} sown.` : ''}`;
}
// Several fields of a crop as one of the strip's tasks: `parts` their stretches {x, t0, t1, b} in order, on lane m of a timetable (null: by
// hand). What the bar says of them all: the worst verdict, the first deadline, the work and the share done of the whole.
function laneCrop(parts, m) {
  const xs = [...new Set(parts.map((p) => p.x))],
    fields = xs.map((x) => {
      const mine = parts.filter((p) => p.x === x);
      return {
        id: lanePinId(x.t),
        x,
        i: x.i,
        pop: x.pop,
        t0: mine[0].t0,
        t1: mine.at(-1).t1,
        work: mine.reduce((n, p) => n + VB['sim/ahead'].workBetween(p.t0 ?? 0, p.t1 ?? 0), 0),
      };
    }),
    tone = (x) => (x.v ? 1 : 0) + (VERDICT_TONE[x.v] || 0),
    worst = xs.reduce((a, b) => (tone(b) > tone(a) ? b : a)),
    risk = xs.find((x) => x.late) || xs.find((x) => x.risk),
    dead = xs.filter((x) => x.d).sort((a, b) => a.d.t - b.d.t)[0],
    head = xs[0],
    sum = (of) => xs.reduce((n, x) => n + (of(x) || 0), 0),
    total = (x) => (x.pin && x.pin.total > 0 ? x.pin.total : 1),
    frac = sum((x) => (x.pin ? x.pin.frac * total(x) : 0)) / sum(total),
    { t0 } = parts[0],
    { t1, x: tail } = parts.at(-1),
    pin = t0 === null ? null : { t0, t1, frac, next: parts.at(-1).b ? parts.at(-1).b.pin.next : undefined },
    n = xs.length,
    name = laneCropName(head);
  const x = {
    ...head,
    is: xs.map((y) => y.i),
    keys: xs.flatMap((y) => y.keys),
    pc: `c:${lanePinId(head.t)}`, // by its first field, not its place, which other tasks done before it change
    v: worst.v,
    d: dead ? dead.d : null,
    deadPc: dead ? dead.pc : head.pc,
    risk: !!risk,
    late: !!risk && risk.late,
    riskWord: risk ? risk.riskWord : '',
    riskPc: risk ? risk.pc : head.pc,
    name: `${name}, ${laneFieldsWord(head, n)}`,
    keep: xs.every((y) => y.keep) ? head.keep : '',
    doneWord: frac >= 0.01 ? `, ${Math.round(frac * 100)}% done` : '',
    // the top of its range: what each field may take beyond its middle, one after another
    hiT:
      pin && tail.hiT !== null
        ? VB['sim/ahead'].past(
            t1,
            sum((y) => (y.e && y.e.hours ? Math.max(0, y.e.hours.hi - y.e.hours.mid) : 0)),
            (planNow() || {}).sleep,
          )
        : null,
    pin,
    bars: m === null ? null : [{ m, pin, first: parts.some((p) => p.b.first), last: parts.at(-1).b.last }],
  };
  if (m === null && pin) for (const y of xs) if (y.pin) y.pin.lanes = head.lanes;
  x.pop = {
    icon: head.pop.icon,
    name,
    is: x.is,
    fields,
    m,
    start: (head.s && head.s.start) ?? null, // the hour the player gave the first
    hands: head.pop.hands.filter((h) => fields.every((f) => f.pop.hands.includes(h))),
    hours: sum((y) => y.pop.hours),
    patches: lanePatches(fields),
    t0: pin ? t0 : undefined,
    t1: pin ? t1 : undefined,
    frac,
    say: head.pop.say,
    sown: head.pop.sown,
  };
  x.inside = (a, c) => laneCropInside(x, a, c);
  return x;
}
const laneFieldsWord = ({ t }, n) => plural(n, t.kind === 'hay' ? 'meadow' : 'field');
// "Harvest barley", "Hay"
const laneCropName = ({ t, crop }) => (t.kind === 'hay' ? laneShort(t) : `${laneShort(t)} ${crop.split(':')[1]}`);
// The patches done on the first day the timetable has any of the fields', of all their patches; null where it has none
function lanePatches(fields) {
  const P = fields.map((f) => f.pop.patches).filter((p) => p && p.days.length);
  if (!P.length) return null;
  const day = Math.min(...P.map((p) => p.days[0][0])),
    n = P.reduce((k, p) => k + p.days.filter(([d]) => d === day).reduce((j, x) => j + x[1], 0), 0);
  return { all: P.reduce((k, p) => k + p.all, 0), days: [[day, n]] };
}
// What the bar shows beside its icon, drawn from a to c (%): how many fields it stands for, a mark where each but the last ends, and the
// field picked in its card.
function laneCropInside({ S, pc, pop }, a, c) {
  const w = Math.max(0.01, c - a),
    at = (t) => ((S.x(t) - a) / w) * 100,
    n = pop.fields.length,
    on = ui.lpop && ui.lpop.split('@')[0] === pc ? pop.fields.find((f) => f.id === ui.lfield) : null; // laneKey
  let h = `<b class="u2-lcount">${pop.some ?? `×${n}`}</b>`; // or, cut into pieces that are not whole fields, its patches
  if (pop.t0 === undefined) return h;
  pop.fields.forEach((f, k) => {
    if (k < n - 1 && f.t1 > pop.t0 && f.t1 < S.end)
      h += `<i class="u2-lfend" style="left:${at(f.t1).toFixed(1)}%"></i>`;
  });
  if (on && on.t0 < S.end)
    h += `<i class="u2-lfsel" data-i="${on.i}" style="left:${at(on.t0).toFixed(1)}%;width:${(at(on.t1) - at(on.t0)).toFixed(1)}%"></i>`;
  return h;
}
// After an act that puts the plan in another order the card stays with its work: the bar that now stands for it (ui.lseek: {id (of a task's
// pin), field: whether it was that field alone the card was at}).
function laneFound(tasks) {
  const { id, field } = ui.lseek,
    x = tasks.find((y) => (y.pop.fields ? y.pop.fields.some((f) => f.id === id) : lanePinId(y.t) === id));
  ui.lseek = null;
  // on the lane it was open on, while the task is on it still
  const on = x ? (x.bars && x.bars.length ? x.bars.map((b) => b.m) : x.lanes) : [],
    was = on.find((m) => (/@\d+$/.exec(ui.lpop ?? '')?.[0] ?? '') === laneKey('', m));
  ui.lpop = x ? laneKey(x.pc, was ?? on[0]) : null;
  ui.lfield = x && x.pop.fields && field ? id : null;
}

// ---- its card (page/ui2lpop lanePopHTML) ----
// The fields in the order they are worked, as a task's steps are drawn: each with its place and its share done, the hours left of it on the
// arrow out of it, and the sum. One tapped is picked: its own steps and tools unfold in place of the crop's.
function laneFieldsHTML(X) {
  const total = X.fields.reduce((n, f) => n + (f.pop.hours || 0), 0);
  return (
    `<div class="u2-runf u2-lflow u2-lfields" role="group" aria-label="Its fields, in the order they are worked">` +
    X.fields
      .map((f, k) => {
        const on = f.id === ui.lfield,
          done = Math.round(f.pop.frac * 100),
          say = `${cap(laneFieldsWord(f.x, 1).slice(2))} ${k + 1}${done ? `, ${done}% done` : ''}`;
        return (
          `<button type="button" class="u2-rpart u2-lstep work ${done ? 'now' : 'next'}${on ? ' on' : ''}" data-hud="lfield" ` +
          `data-id="${esc(f.id)}" aria-pressed="${on}" style="--f:${done}%" aria-label="${esc(say)}" title="${esc(say)}">` +
          `<i class="u2-lfno">${k + 1}</i></button>${flowArrow(f.pop.hours || 0)}`
        );
      })
      .join('') +
    `${total > 0 ? flowSum(total) : ''}</div>`
  );
}
// The tools of the field picked: earlier, later, who does it, remove, its card
function laneFieldHTML(X, key) {
  const k = X.fields.findIndex((f) => f.id === ui.lfield),
    f = X.fields[k];
  if (!f) return '';
  const at = `data-k="${esc(key)}"`,
    step = (by, icon, word) =>
      `<button type="button" class="u2-fact" data-hud="lfieldmove" ${at} data-by="${by}" aria-label="${word}" title="${word}"` +
      `${X.fields[k + by] ? '' : ' disabled'}>${actIcon(icon)}</button>`;
  return (
    laneStepsHTML(f.pop) +
    laneToolsHTML(f.pop, at, 'lcropoff', {
      before: step(-1, 'back', 'Earlier') + step(1, 'next', 'Later'),
      after: `<button type="button" class="u2-fact" data-pc="t:${f.i}" aria-label="More" title="More"><b>i</b></button>`,
    })
  );
}

// ---- moved, given and removed: each one act on the plan, its op lay (sim/laying) ----
const laneNamed = ({ x: { t } }) => ({ [t.kind]: t.site, ...(t.part === undefined ? {} : { part: t.part }) });
// Fields laid from hour `start` (null: as the agenda has them), one after another. By hand the first alone has an hour and the others follow
// it; a timetable lays every task at its own hour, or else in the first free ones (sim/ahead layHousehold), so there each has one. A piece cut
// off from the one before it is so still, by the first.
function laneLayFields(X, fields, start) {
  let t = start;
  return fields.map((f, k) => {
    const from = k === 0 || (X.m !== null && start !== null) ? t : null;
    if (t !== null) t = VB['sim/ahead'].after(t, f.work);
    return { task: laneNamed(f), start: from, ...(X.work && X.work.cut ? { cut: k === 0 } : {}) };
  });
}
// Laid on the plan; the card then stays with task `id`
function laneLay(tasks, id = null, field = false) {
  const r = playerPlan('lay', { tasks });
  ui.aheadHTML = '';
  if (r !== true) sayResult(r, '');
  else if (id !== null) ui.lseek = { id, field };
  return r === true;
}
// What is left of the crop's line as `gone` leaves it: where the first goes, the next takes the hour the player gave the line
const laneRest = (X, gone) =>
  gone.includes(X.fields[0]) && (X.start !== null || (X.work && X.work.cut))
    ? laneLayFields(
        X,
        X.fields.filter((f) => !gone.includes(f)),
        X.start,
      )
    : [];
// The fields a tool of the card is for: the one picked, else all
const lanePicked = (X) => {
  const f = X.fields.find((y) => y.id === ui.lfield);
  return f ? [f] : X.fields;
};
// The place in the plan, among the tasks not in `is`, of what is let go at x on `lane`: before the first bar whose middle lies beyond x, else
// behind the last; `is` where it was with no other bar there. A crop's bar counts as one: nothing is put between its fields
function lanePlaceAt(lane, x, is) {
  const mid = (r) => r.left + r.width / 2,
    row = [...lane.querySelectorAll('.u2-lbar.mine[data-is]:not(.drag)')]
      .map((o) => ({
        is: o.dataset.is
          .split(' ')
          .map(Number)
          .filter((i) => !is.includes(i)),
        x: mid(o.getBoundingClientRect()),
      }))
      .filter((o) => o.is.length)
      .sort((p, q) => p.x - q.x),
    k = row.filter((o) => o.x < x).length,
    before = k < row.length ? Math.min(...row[k].is) : row.length ? Math.max(...row[k - 1].is) + 1 : Math.min(...is);
  return before - is.filter((i) => i < before).length;
}
// The fields of a crop in another order: their places in the plan, and the hour the player gave the line, stay
function laneReorder(X, order) {
  const places = [...X.is].sort((a, b) => a - b);
  return laneLay(
    laneLayFields(X, order, X.start).map((l, n) => ({ ...l, at: places[n] })),
    ui.lfield,
    true,
  );
}
// The place among its crop's fields the piece b of one hangs over on their own lane, by its left edge: {order, t (the hour it would begin
// at there)}; null off their line: ahead of it, or half a working day or more behind what is left of it
function laneFieldSlot(b, lane) {
  const X = LANE_POPS[b.dataset.lp],
    S = ui.laneS;
  if (!b.dataset.f || !X || !X.fields || X.t0 === undefined || !S || b.closest('.u2-lane') !== lane) return null;
  const { after } = VB['sim/ahead'],
    box = lane.getBoundingClientRect(),
    x = ((b.getBoundingClientRect().left - box.left) / box.width) * 100,
    f = X.fields.find((y) => y.id === b.dataset.f),
    rest = X.fields.filter((y) => y !== f),
    slots = [X.t0];
  for (const o of rest) slots.push(after(slots.at(-1), o.work));
  if (x < S.x(X.t0) - 1 || x >= S.x(after(slots.at(-1), LANE_HALF))) return null;
  const off = slots.map((t) => Math.abs(S.x(t) - x)),
    k = off.indexOf(Math.min(...off));
  return { order: [...rest.slice(0, k), f, ...rest.slice(k)], t: slots[k] };
}
// The crop's bar b, or the piece of one field dragged off it, let go: on its own lane at the hour under its left edge and at its place among
// the others there; a field over its own line: at its place among the crop's; `onto` another lane: given to that member in place of the
// one it came from, or to nobody
function laneCropDrop(b, lane, onto) {
  const X = LANE_POPS[b.dataset.lp],
    slot = onto ? null : laneFieldSlot(b, lane);
  if (slot) return void (slot.order.every((f, k) => f === X.fields[k]) || laneReorder(X, slot.order));
  laneApart(X);
  const fields = b.dataset.f ? X.fields.filter((f) => f.id === b.dataset.f) : X.fields,
    card = !onto && ui.lpop === b.dataset.lp ? fields[0].id : null, // its card, while open, goes with it along its lane
    start = ui.laneS ? laneLetGo(b, onto || lane) : X.start,
    laid = laneLayFields(X, fields, start),
    box = lane.getBoundingClientRect(),
    is = fields.map((f) => f.i),
    // by the hour it begins at, not the middle of a bar that may be days long
    to = start === null ? is[0] : lanePlaceAt(lane, box.left + (ui.laneS.x(start) / 100) * box.width, is);
  if (onto) {
    const of = (o) => (o.dataset.m === 'u' ? [] : [+o.dataset.m]),
      [was, now] = [of(lane), of(onto)];
    laid.forEach((l, k) => {
      l.hand = now.length ? [...new Set([...fields[k].pop.hands.filter((h) => !was.includes(h)), ...now])] : [];
    });
  }
  if (onto) ui.lpop = null;
  if (!laneLay([...laid, ...laneRest(X, fields)], card, !!b.dataset.f) || onto) return;
  const at = laid.map(({ task }, k) => ({ task, at: to + k }));
  if (at.every((l, k) => l.at === is[k])) return;
  // the knock-on of the new order waits for the player's word on the first one's card, as a task's does (page/ui2hud pmove)
  const worse = laneKnock('lay', { tasks: at });
  if (!worse.length) return void laneLay(at, card, !!b.dataset.f);
  ui.pmove = { from: is[0], to, worse, lay: at };
  ui.lseek = ui.lpop = null;
  ui.pc = `t:${is[0]}`;
}
// The field picked in the card of bar b as a bar of its own under the finger, to be dragged off it, where the finger came down (x) on it;
// null elsewhere on the bar, which then goes whole
function laneFieldPiece(b, x) {
  const X = LANE_POPS[b.dataset.lp],
    on = X && X.is && ui.lpop === b.dataset.lp ? b.querySelector('.u2-lfsel') : null;
  if (!on || x < on.getBoundingClientRect().left || x > on.getBoundingClientRect().right) return null;
  const f = X.fields.find((y) => y.id === ui.lfield),
    lane = b.closest('.u2-lane'),
    box = lane.getBoundingClientRect(),
    r = on.getBoundingClientRect(),
    el = document.createElement('button');
  el.className = 'u2-lbar mine drag';
  Object.assign(el.dataset, { lp: b.dataset.lp, i: b.dataset.i, is: String(f.i), f: f.id });
  Object.assign(el.style, { left: `${r.left - box.left}px`, width: `${r.width}px`, top: `${b.offsetTop}px` });
  el.innerHTML = X.icon;
  lane.appendChild(el);
  return el;
}
Object.assign(UI_CLICKS, {
  lfield: (d) => {
    ui.lfield = ui.lfield === d.id ? null : d.id;
    ui.lstep = null;
    ui.aheadHTML = '';
    redraw('plan', 'marks'); // its pin on the map is ringed
  },
  // the field picked put a place earlier or later among the crop's, which keep their places in the plan between them
  lfieldmove: (d) => {
    const X = LANE_POPS[d.k],
      k = X.fields.findIndex((f) => f.id === ui.lfield),
      to = k + +d.by,
      order = [...X.fields];
    if (k < 0 || !order[to]) return;
    [order[k], order[to]] = [order[to], order[k]];
    laneReorder(X, order);
  },
  lcropoff: (d) => {
    const X = LANE_POPS[d.k],
      off = lanePicked(X),
      r = playerPlan('lay', { tasks: [...off.map((f) => ({ task: laneNamed(f), out: true })), ...laneRest(X, off)] });
    sayResult(
      r,
      off.length > 1 ? `${laneFieldsWord(off[0].x, off.length)} taken out of the plan.` : 'Taken out of the plan.',
    );
    ui.pc = ui.lpop = ui.lfield = null;
    ui.aheadHTML = '';
  },
});
// A face ticked on the crop's card, or the picked field's: that member at all of them, or at none; no id: whoever is free
function laneCropHand(X, id) {
  const fields = lanePicked(X),
    all = fields.every((f) => f.pop.hands.includes(id)),
    laid = fields.map((f) => ({
      task: laneNamed(f),
      hand: id === null ? [] : all ? f.pop.hands.filter((h) => h !== id) : [...f.pop.hands.filter((h) => h !== id), id],
    }));
  // nobody had it, and it has no hour of its own: its bar is laid behind what the lane it comes to holds, not at the hour it waited at
  if (ui.lanePins && X.start === null && !fields.some((f) => f.pop.hands.length))
    for (const f of fields) ui.lanePins.map.delete(f.id);
  laneLay([...laid, ...(ui.lfield ? laneRest(X, fields) : [])], fields[0].id, !!ui.lfield);
}
