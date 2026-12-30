// @sys page/ui2edit: a crop's work in pieces: cut, their borders moved, joined, and shared between people, on the card of its bar in the plan strip
// Kim, 29 Dec 2026 (thread "Review abstraction levels with Opus"): "I want to be able to easily split and merge pieces that belong together";
// "I want the cuts and joins to be behind an edit button, and I want the cuts only to default to 50/50. They should be arbitrarily tunable".
// The card's Edit shows the crop's whole work as one row of pieces, each as wide as its patches, with its person's face: longer work than the
// strip's days is cut there as easily as shorter. Scissors stand in the middle of the piece the card is open on and slide to any patch; a
// tap on them cuts there. Between two pieces a link: slid, it moves the border, what one person no longer does the other does; tapped, it
// joins them. The arrows step what was last held by one patch. Every act is one op of the plan, `cut` (sim/laying). Only where the
// household is planned by hand. Page state: ui.ledit, null with the card not in Edit.

// ---- the pieces of a crop's work, as the strip draws them ----
// The household whose plan the played pawn makes by hand, or null
function laneOwn() {
  const { hh } = playedHouse(),
    { headOf, byHand } = VB['sim/steps'];
  return hh && headOf(st, played()) === hh.id && byHand(st, hh.id) ? hh.id : null;
}
// Of the strip's lines (page/ui2crop laneCropsHand) those of a crop's work, `xs` the tasks drawn for them: each one's panel is told its
// piece, {of ([{id (its step's), pin, n (patches), got, t0, t1}], its fields), n, hands, start (the hour given), cut, t (its first task), pc,
// all (the crop's pieces, in the plan's order), k (its place among them)}
function lanePiecesOf(lines, xs) {
  const hid = laneOwn(),
    by = new Map();
  if (hid === null) return;
  lines.forEach((L, i) => {
    const { s, t } = L.parts[0].x;
    if (!L.crop || !s) return;
    const x = xs[i],
      of = L.parts.map(({ x: y, t0, t1 }) => {
        const { n, got } = VB['sim/parts'].sizeOf(st, hid, y.s.what.goal);
        return { id: y.s.id, pin: lanePinId(y.t), n, got, t0, t1 };
      }),
      all = by.get(L.crop) || [],
      n = of.reduce((k, o) => k + o.n, 0),
      W = {
        of,
        n,
        hands: [...s.who],
        start: s.start ?? null,
        cut: !!s.cut,
        t,
        pc: x.pc,
        crop: L.crop,
        all,
        k: all.length,
      };
    by.set(L.crop, all);
    all.push(W);
    x.pop.work = W;
    // a bar that is no number of whole fields says its patches
    if (!L.parts.some((p) => p.x.t.part !== undefined)) return;
    x.name += `, ${plural(n, 'patch', 'patches')}`;
    const inside = x.inside;
    x.pop.some = n;
    if (!inside) x.inside = () => `<b class="u2-lcount">${n}</b>`;
  });
  // a piece's bar ends where the one behind it on its lane begins, whatever more its work may come to
  lines.forEach((L, i) => {
    const on = lines.find((M, k) => k > i && M.own === L.own && M.t0 !== null && L.t1 !== null && M.t0 >= L.t1 - 0.01);
    if (xs[i].pin) xs[i].pin.next = on && on.crop && on.crop === L.crop ? on.t0 : undefined;
  });
}
// The patches a border moves by: one, or a whole tile where the work is cut between tiles alone (a meadow's mowing)
const laneUnit = (W) => (VB['sim/kinds'].GOALS[W.t.kind].parts ? 1 : VB['sim/landyear'].PATCHES);
// Where each piece of W's crop begins, in patches from the first one's beginning, and where the last ends
const laneEnds = (all) => all.reduce((a, W) => (a.push(a.at(-1) + W.n), a), [0]);
// The patches between a and b a border may stand at: not within work that is done
function laneBorders(all, a, b) {
  const of = all.flatMap((W) => W.of),
    unit = laneUnit(all[0]),
    out = [];
  for (let m = a + 1; m < b; m++) if (m % unit === 0 && !VB['sim/parts'].doneAt(of, m)) out.push(m);
  return out;
}
const laneNearest = (xs, m) => xs.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a), xs[0] ?? null);
// The hour patch m of piece W is come to: its fields' hours, each spread over its patches; null for one not laid in the days ahead
function laneAtPatch(W, m) {
  const { after, workBetween } = VB['sim/ahead'];
  let a = 0;
  for (const o of W.of) {
    if (o.t0 === null) return null;
    if (m <= a + o.n) return m === a ? o.t0 : after(o.t0, (workBetween(o.t0, o.t1) * (m - a)) / o.n);
    a += o.n;
  }
  return W.of.at(-1).t1;
}
// Whether piece b is worked right behind piece a, by the same people: it follows it, whatever a comes to
const laneTouch = (a, b) =>
  a.hands.join() === b.hands.join() &&
  (b.start === null || (a.of.at(-1).t1 !== null && Math.abs(b.of[0].t0 - a.of.at(-1).t1) < 0.01));

// ---- laid anew ----
const laneSame = (W) => ({ n: W.n, hand: W.hands, start: W.start, was: W, t0: W.of[0].t0 });
// The crop's work laid as `list`: {n (its patches), hand, start, was (the piece it was, null: a new one), t0 (the hour its bar begins at,
// null: as the agenda lays it)}; the card stays with piece `stay` (`field`: with that field of it picked, by its place). Its bars stay where
// they stood, cut where the work is (page/ui2pins: else each would be laid from now)
function laneLayPieces(W, list, stay, field = null) {
  const r = playerPlan('cut', {
    ids: W.all.flatMap((x) => x.of.map((o) => o.id)),
    pieces: list.map((p) => ({ n: p.n, hand: p.hand, start: p.start, place: p.was ? p.was.of[0].id : undefined })),
  });
  ui.aheadHTML = '';
  if (r !== true) return (sayResult(r, ''), false);
  const { after, workBetween } = VB['sim/ahead'],
    hid = laneOwn(),
    tasks = VB['sim/steps'].taskPlan(st, played()).tasks.filter((t) => laneCropOf(t) === W.crop);
  let k = 0,
    past = 0, // of piece k
    i = 0, // which of its tasks
    t = list[0].t0;
  for (const task of tasks) {
    const p = list[k];
    if (!p) break;
    const { n, got } = VB['sim/parts'].sizeOf(st, hid, task),
      by = p.was || W,
      // the working hours a patch of it takes
      rate = by.of[0].t0 === null ? NaN : workBetween(by.of[0].t0, by.of.at(-1).t1) / by.n,
      id = lanePinId(task);
    if (k === stay && i === (field ?? 0)) ui.lseek = { id, field: field !== null };
    if (t !== null && rate > 0 && ui.lanePins) {
      const t1 = after(t, n * rate);
      ui.lanePins.map.set(id, { t0: t, t1, total: NaN, frac: got / n, key: null, gone: null });
      t = t1;
    }
    past += n;
    i++;
    if (past >= p.n) ((k += 1), (past = i = 0), (t = list[k] ? list[k].t0 : null));
  }
  return true;
}

// Card X's bar is to be moved: the pieces of its crop, once cut, stay apart wherever they meet, until they are joined in Edit
function laneApart(X) {
  const all = X && X.work ? X.work.all : [];
  if (!all.some((W) => W.cut) || all.every((W) => W.cut)) return;
  playerPlan('lay', { tasks: all.filter((W) => !W.cut).map((W) => ({ task: laneNamed({ x: W }), cut: true })) });
  for (const W of all) W.cut = true;
}

// ---- shared between people (the faces of its card) ----
// The pieces beside W that are done at the same time as it by others: the people who share its work, W among them, in order
function laneSharing(W) {
  const { all, k } = W,
    beside = (x) =>
      x.start === W.start && x.hands.length && W.hands.length && !x.hands.some((h) => W.hands.includes(h));
  let a = k,
    b = k;
  while (all[b + 1] && all[b + 1].cut && beside(all[b + 1])) b++;
  while (a > 0 && all[a].cut && beside(all[a - 1])) a--;
  return all.slice(a, b + 1);
}
// Everybody the work of the card is given to
const laneWho = (X) => (X.work ? laneSharing(X.work).flatMap((x) => x.hands) : X.hands);
// `left` patches in m parts as equal as can be, the first the larger
const laneEqual = (left, m) => Array.from({ length: m }, (_, i) => Math.floor(left / m) + (i < left % m ? 1 : 0));
// A face tapped on a crop's card (Kim, 30 Dec 2026: "the interaction to share work between people isn't perfect yet"): one not at the work gets
// a part of its own, a bar on its own lane, begun at the hour given to this one, or with none as soon as that member is free. The first
// shares it half and half, and so on in equal parts, until a part was given another size: then this bar's work is halved. One at the work is
// taken off it, and its part goes back to the others; no id: whoever is free does it all. False where the members of one bar are ticked as
// any task's (page/ui2lpop lhand): one with nobody or several at it, or a tile that is not cut
function laneShare(X, id) {
  const { work: W } = X,
    { all } = W,
    S = laneSharing(W),
    first = S[0].k,
    unit = laneUnit(W),
    // the pieces that share it laid as `list`, the others as they are
    lay = (list, stay) =>
      laneLayPieces(
        W,
        [...all.slice(0, first), null, ...all.slice(first + S.length)].flatMap((x) => (x ? [laneSame(x)] : list)),
        first + stay,
      ),
    // the work of `off` given to `to`
    merge = (off, to) => {
      const rest = S.filter((x) => x !== off);
      return lay(
        rest.map((x) => ({ ...laneSame(x), n: x === to ? x.n + off.n : x.n })),
        rest.indexOf(to),
      );
    };
  if (ui.lfield && X.fields) return laneShareField(X, id);
  if (id === null) {
    if (S.length < 2) return false;
    return lay([{ ...laneSame(W), n: S.reduce((n, x) => n + x.n, 0), hand: [] }], 0);
  }
  if (W.hands.length !== 1 || (S.length < 2 && W.hands[0] === id)) return false;
  if (W.hands[0] === id) return merge(W, S[S.indexOf(W) + 1] || S[S.indexOf(W) - 1]);
  const its = S.find((x) => x.hands.includes(id));
  if (its) return merge(its, W);
  const done = (x) => Math.ceil(x.of.reduce((n, o) => n + o.got, 0) / unit - 1e-6),
    left = S.map((x) => x.n / unit - done(x)),
    even = Math.max(...left) - Math.min(...left) <= 1,
    of = even ? S : [W],
    parts = laneEqual(
      of.reduce((n, x) => n + x.n / unit - done(x), 0),
      of.length + 1,
    );
  if (!parts.at(-1)) return false; // too little of it to share
  const fresh = { n: parts.at(-1) * unit, hand: [id], start: W.start, was: null, t0: W.start },
    list = S.map((x) =>
      of.includes(x) ? { ...laneSame(x), n: (done(x) + parts[of.indexOf(x)]) * unit } : laneSame(x),
    );
  list.splice(S.indexOf(of.at(-1)) + 1, 0, fresh);
  return lay(list, S.indexOf(W));
}
// The field picked in a crop's card shared so: half of it is that member's, from the hour the bar comes to the field
function laneShareField(X, id) {
  const { work: W } = X,
    f = X.fields.findIndex((y) => y.id === ui.lfield),
    o = W.of[f];
  if (!o || id === null || W.hands.length !== 1 || W.hands[0] === id || laneUnit(W) > 1) return false;
  const before = W.of.slice(0, f).reduce((n, y) => n + y.n, 0),
    got = Math.ceil(o.got - 1e-6),
    [mine, its] = laneEqual(o.n - got, 2),
    rest = W.n - before - o.n;
  if (!its) return false;
  const at = W.start === null ? null : laneAtPatch(W, before),
    list = [
      { ...laneSame(W), n: before + got + mine },
      { n: its, hand: [id], start: at, was: null, t0: at },
      ...(rest ? [{ n: rest, hand: W.hands, start: null, was: null, t0: laneAtPatch(W, before + o.n - its) }] : []),
    ];
  return laneLayPieces(
    W,
    [...W.all.slice(0, W.k).map(laneSame), ...list, ...W.all.slice(W.k + 1).map(laneSame)],
    W.k,
    f,
  );
}

// ---- Edit ----
// ui.ledit: {h (what the arrows move: null the scissors, else the border after that piece), snip (where the scissors stand, in patches from the
// crop's beginning; null: half of what is left of the piece), at (where the border held stands while it is slid, null: where it is)}
const laneEditOff = () => ({ h: null, snip: null, at: null });
// The Edit of card X as it stands: the pieces and their ends, the borders the scissors and the border held may take, and where each is
function laneEditing(X) {
  const W = X.work,
    { all, k } = W,
    E = ui.ledit,
    ends = laneEnds(all),
    snips = laneBorders(all, ends[k], ends[k + 1]),
    left = W.of.reduce((n, o) => n + o.n - o.got, 0) / 2;
  let half = ends[k],
    to = left;
  for (const o of W.of) {
    if (to <= o.n - o.got) {
      half += o.got + to;
      break;
    }
    to -= o.n - o.got;
    half += o.n;
  }
  const h = E.h !== null && all[E.h + 1] ? E.h : null,
    seams = h === null ? [] : [...laneBorders(all, ends[h], ends[h + 2])];
  return {
    W,
    all,
    ends,
    snips,
    snip: laneNearest(snips, E.snip ?? half),
    h,
    seams,
    seam: h === null ? null : (E.at ?? ends[h + 1]),
  };
}
const LANE_WIDE = 300; // the least width of the row of pieces, px, by which a piece too narrow for its face or its number goes without
function laneEditHTML(X) {
  const { all, W, ends, snip, h, seam } = laneEditing(X),
    unit = laneUnit(W),
    total = ends.at(-1),
    pct = (m) => `${((m / total) * 100).toFixed(2)}%`,
    at = ends.map((m, i) => (h !== null && i === h + 1 ? seam : m)),
    amount = (m) => String(m / unit),
    word = unit > 1 ? 'meadow' : 'patch',
    named = (x) => x.hands.map((m) => st.pawns[m].given).join(' and ') || 'whoever is free',
    // n patches of a piece of `of`: the face of whose they are and how many, as there is room
    side = (x, n, of) => {
      const px = (n / total) * LANE_WIDE,
        face = x && x.hands.length ? `<i class="u2-lface">${faceImg(x.hands[0], 'face')}</i>` : ICON.people;
      return (
        `<span style="width:${((n / of) * 100).toFixed(1)}%">${x && px >= 48 ? face : ''}` +
        `${px >= 18 ? `<b>${amount(n)}</b>` : ''}</span>`
      );
    },
    pieces = all.map((x, i) => {
      const n = at[i + 1] - at[i],
        got = x.of.reduce((k, o) => k + o.got, 0),
        marks = x.of.slice(0, -1).reduce((a, o) => (a.push((a.at(-1) || 0) + o.n), a), []);
      return (
        `<button type="button" class="u2-lpiece${x === W ? ' on' : ''}" data-hud="lpiece" data-n="${i}" aria-pressed="${x === W}" ` +
        `style="left:${pct(at[i])};width:${pct(n)};--done:${((got / n) * 100).toFixed(1)}%" ` +
        `aria-label="${esc(`${amount(n)} of ${amount(total)} ${word}${unit > 1 ? 's' : 'es'}: ${named(x)}`)}">` +
        marks
          .map((m) => (m < n ? `<i class="u2-lfend" style="left:${((m / n) * 100).toFixed(1)}%"></i>` : ''))
          .join('') +
        // the piece the scissors stand in: what lies on each side of them
        (x === W && snip !== null && h === null
          ? side(x, snip - at[i], n) + side(null, at[i + 1] - snip, n)
          : side(x, n, n)) +
        '</button>'
      );
    }),
    handle = (cls, hud, n, m, icon, say) =>
      `<button type="button" class="u2-lgrip ${cls}" data-hud="${hud}" data-n="${n}" style="left:${pct(m)}" ` +
      `aria-label="${esc(say)}" title="${esc(say)}">${actIcon(icon)}</button>`,
    links = all
      .slice(1)
      .map((_, i) =>
        handle(`link${h === i ? ' on' : ''}`, 'llink', i, at[i + 1], 'link', 'Slide the border, tap to join'),
      ),
    snipped =
      snip === null
        ? ''
        : handle(`snip${h === null ? ' on' : ''}`, 'lsnip', 0, snip, 'snip', 'Slide the scissors, tap to cut'),
    // the act of what is held, with what lies on both sides of it
    [a, m, b] = h === null ? [ends[W.k], snip, ends[W.k + 1]] : [ends[h], seam, ends[h + 2]],
    step = (by, icon, say) =>
      `<button type="button" class="u2-fact" data-hud="lnudge" data-by="${by}" aria-label="${say}"${m === null ? ' disabled' : ''}>${actIcon(icon)}</button>`,
    act = h === null ? 'Cut here' : 'Join the two';
  return (
    `<div class="u2-ledit"><div class="u2-lpieces" data-n="${total}">${pieces.join('')}${links.join('')}${snipped}</div>` +
    `<div class="u2-ltools">${step(-1, 'back', 'One less')}` +
    `<button type="button" class="u2-fact act" data-hud="ldo" aria-label="${act}" title="${act}"${m === null ? ' disabled' : ''}>` +
    `<b>${m === null ? '' : amount(m - a)}</b>${actIcon(h === null ? 'snip' : 'link')}<b>${m === null ? '' : amount(b - m)}</b></button>` +
    `${step(1, 'next', 'One more')}<button type="button" class="u2-fact" data-hud="ledit" aria-label="Done" title="Done">${actIcon('vok')}</button></div></div>`
  );
}
// The Edit button of a crop's card
const laneEditButton = (X) =>
  X.work
    ? `<button type="button" class="u2-fact" data-hud="ledit" aria-label="Edit its pieces" title="Edit its pieces">${actIcon('snip')}<b>Edit</b></button>`
    : '';
const laneCard = () =>
  ui.ledit && ui.lpop && LANE_POPS[ui.lpop] && LANE_POPS[ui.lpop].work ? LANE_POPS[ui.lpop] : null;
// The piece cut in two at the scissors, both in their place and their person's: what is wanted elsewhere is dragged there
function laneSnip(X) {
  const { W, all, ends, snip } = laneEditing(X);
  if (snip === null) return;
  const m = snip - ends[W.k],
    two = [
      { ...laneSame(W), n: m },
      { n: W.n - m, hand: W.hands, start: null, was: null, t0: laneAtPatch(W, m) },
    ];
  if (laneLayPieces(W, [...all.slice(0, W.k).map(laneSame), ...two, ...all.slice(W.k + 1).map(laneSame)], W.k))
    ui.ledit = laneEditOff();
}
// The pieces beside border h made one: the first's person's and hour, or those of the piece the card is open on where they are two people's
function laneJoin(X, h) {
  const { W, all } = laneEditing(X),
    [a, b] = [all[h], all[h + 1]];
  if (!b) return;
  const to = b === W && !laneTouch(a, b) ? b : a,
    list = [...all.slice(0, h).map(laneSame), { ...laneSame(to), n: a.n + b.n }, ...all.slice(h + 2).map(laneSame)];
  if (laneLayPieces(W, list, W.k > h ? W.k - 1 : W.k)) ui.ledit = laneEditOff();
}
// Border h moved to patch m: one of the two does more, the other less; what follows on the same lane follows still
function laneSlide(X, h, m) {
  const { W, all, ends } = laneEditing(X),
    [a, b] = [all[h], all[h + 1]],
    list = all.map(laneSame);
  if (!b || m === ends[h + 1]) return;
  list[h].n = m - ends[h];
  list[h + 1].n = ends[h + 2] - m;
  if (laneTouch(a, b)) Object.assign(list[h + 1], { start: null, t0: laneAtPatch(a, a.n) });
  laneLayPieces(W, list, W.k);
}

// ---- held and slid by a finger ----
// grip: null, or {el (the row), h (as ui.ledit's), x0 (where the finger came down), on (under way)}; till: when the last slide ended, after
// which the browser's click is not a tap
const laneGrip = { held: null, till: 0 };
const LANE_CATCH = 7; // px: a border slid this near the end of a field stands at it
u2.lpop.addEventListener('pointerdown', (e) => {
  const X = laneCard(),
    el = X && e.target.closest('.u2-lpieces');
  if (!el || e.button > 0) return;
  const { ends, snip, W } = laneEditing(X),
    box = el.getBoundingClientRect(),
    x = (m) => box.left + (m / ends.at(-1)) * box.width,
    over = e.target.closest('.u2-lgrip'),
    // the grip under the finger, else the scissors of the piece it is on
    on = ends.findIndex((m) => x(m) > e.clientX) - 1,
    h = over ? (over.classList.contains('link') ? +over.dataset.n : null) : undefined;
  if (h === undefined && !(on === W.k && snip !== null && Math.abs(x(snip) - e.clientX) < 24)) return;
  laneGrip.held = { el, h: h ?? null, x0: e.clientX, on: false };
});
function laneGripTo(X, x) {
  const { el, h } = laneGrip.held;
  ui.ledit.h = h;
  const { all, ends, snips, seams } = laneEditing(X),
    box = el.getBoundingClientRect(),
    total = ends.at(-1),
    m = ((x - box.left) / box.width) * total,
    may = h === null ? snips : seams,
    // the end of a field catches it
    fields = laneFieldEnds(all).filter((f) => may.includes(f) && (Math.abs(f - m) / total) * box.width < LANE_CATCH),
    to = laneNearest(fields.length ? fields : may, m);
  if (h === null) ui.ledit.snip = to;
  else ui.ledit.at = to;
  // the card patched in place: the row under the finger stays the element it holds
  patchHTML(u2.lpop, (u2.lpop.dataset.key = lanePopHTML(ui.lpop)));
}
// Where a field ends in the crop's work, its parts together
function laneFieldEnds(all) {
  const of = all.flatMap((W) => W.of),
    site = (o) => o.pin.split(':')[1];
  let m = 0;
  return of.flatMap((o, i) => ((m += o.n), of[i + 1] && site(of[i + 1]) === site(o) ? [] : [m]));
}
addEventListener('pointermove', (e) => {
  const G = laneGrip.held,
    X = G && laneCard();
  if (!X || (!G.on && Math.abs(e.clientX - G.x0) < 4)) return;
  G.on = true;
  laneGripTo(X, e.clientX);
});
u2.lpop.addEventListener(
  'touchmove',
  (e) => {
    if (laneGrip.held && e.cancelable) e.preventDefault();
  },
  { passive: false },
);
addEventListener('pointerup', () => {
  const G = laneGrip.held,
    X = G && laneCard();
  laneGrip.held = null;
  if (!X || !G.on) return;
  laneGrip.till = performance.now() + 300;
  const m = ui.ledit.at;
  ui.ledit.at = null;
  if (G.h !== null && m !== null) laneSlide(X, G.h, m);
  redraw('plan', 'marks');
});
addEventListener('pointercancel', () => {
  if (laneGrip.held && ui.ledit) ui.ledit.at = null;
  laneGrip.held = null;
});
const laneSlid = () => performance.now() < laneGrip.till; // the click that ends a slide
Object.assign(UI_CLICKS, {
  ledit: () => {
    ui.ledit = ui.ledit ? null : laneEditOff();
    ui.lhands = ui.lstep = ui.lfield = null;
    ui.aheadHTML = '';
  },
  // another piece of the crop: the card goes to its bar
  lpiece: (d) => {
    const X = laneCard();
    if (!X || laneSlid() || !X.work.all[+d.n]) return;
    ui.lseek = { id: X.work.all[+d.n].of[0].pin, field: false };
    ui.ledit = laneEditOff();
    ui.aheadHTML = '';
  },
  lsnip: () => {
    const X = laneCard();
    if (X && !laneSlid()) laneSnip(X);
  },
  llink: (d) => {
    const X = laneCard();
    if (X && !laneSlid()) laneJoin(X, +d.n);
  },
  ldo: () => {
    const X = laneCard();
    if (X) laneEditing(X).h === null ? laneSnip(X) : laneJoin(X, ui.ledit.h);
  },
  lnudge: (d) => {
    const X = laneCard();
    if (!X) return;
    const { h, snip, snips, seam, seams } = laneEditing(X),
      may = h === null ? snips : seams,
      was = h === null ? snip : seam,
      to = +d.by > 0 ? may.find((m) => m > was) : may.findLast((m) => m < was);
    if (to === undefined) return;
    if (h === null) ui.ledit.snip = to;
    else laneSlide(X, h, to);
    ui.aheadHTML = '';
  },
});
