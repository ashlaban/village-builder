// @sys page/ui2cropplan: the crop planning mode (Kim, 30 Dec 2026): the crops of every field year by year, painted on the map, with what they bring
// ======== the crop planning mode ========
// Plan's submode Crop planning: every field of the played farm wears its crop of the year chosen, its food and its crops of all years; the
// paper below has a tab a year and the farm's total. One button holds a crop, which a tap or a stroke over the fields lays there in that
// year; with the eye the map is only looked at. All it shows is reckoned by the sim (sim/croplook) and every change is an act of the head
// (the verb cropPlan; project and dropProject for a field not made yet, letField for one that is): nothing is kept here but what is open.
// A new field is cleared in the season picked in the paper while a crop is held (Kim, 30 Dec 2026: "i want to clear 3 fields in the spring,
// and three in summer").
/** @typedef {{fields: {tile: number, courses: string[], bare: boolean[], clear?: any}[], made?: number, dropped?: number}} CropsPast what an undo
 *    lays again: `made`: a new field begun since, `dropped`: one given up */
const CROP_HUE = {
  barley: '#ecc65d',
  rye: '#d79a5b',
  peas: '#a9cf83',
  wheat: '#f1dc8f',
  oats: '#cfcf9a',
  fallow: '#c4ab8a',
};
const cropName = (k) => cap(k),
  cropIco = (k) => goodIcon(k === 'barley' ? 'grain' : k),
  yearName = (y, many) => (y === 0 ? (many ? 'Now' : 'This year') : y === 1 && !many ? 'Next year' : `Year ${y + 1}`),
  minus = (n) => (n > 0 ? `−${n}` : n < 0 ? `−${-n}` : '0');
// Days in halves, as the plan speaks of them
function halfDays(v) {
  const h = Math.round(v * 2);
  return `${h >> 1 || !(h % 2) ? h >> 1 : ''}${h % 2 ? '½' : ''}`;
}
// The map as the mode opens: left where it is while the farm's fields can be read above the paper; else on the farm, near enough to read them.
const CROP_Z = 1.25;
function cropsView(f, tiles = f.fields.length ? f.fields.map((q) => q.tile) : [f.house]) {
  const r = stage.getBoundingClientRect(),
    [top, foot] = [r.top + 130, r.bottom - 370], // under the top bar, above the paper and its tools
    at = (i) => [r.left + r.width / 2 + (w.hx[i] - cam.x) * cam.z, r.top + r.height / 2 + (w.hy[i] - cam.y) * cam.z],
    seen = tiles.every((i) => {
      const [x, y] = at(i);
      return x > r.left + 30 && x < r.right - 30 && y > top && y < foot;
    });
  if (seen && w.R * cam.z >= 24) return;
  stopIntro();
  vel.x = vel.y = 0;
  if (w.R * cam.z < 24) cam.z = zt = CROP_Z;
  const mid = (list) => (Math.min(...list) + Math.max(...list)) / 2;
  cam.x = mid(tiles.map((i) => w.hx[i])) - 28 / cam.z; // clear of the alerts at the left edge
  cam.y = mid(tiles.map((i) => w.hy[i])) - ((top + foot) / 2 - (r.top + r.height / 2)) / cam.z;
}
function cropsMode(on = true) {
  if (on === !!ui.crops) return;
  ui.crops = on
    ? {
        year: -1,
        total: false,
        brush: null,
        open: false,
        sel: -1,
        sure: false,
        past: [],
        at: 0,
        say: null,
        hit: -1,
        season: null,
      }
    : null;
  if (on) {
    ui.tab = ui.msg = null;
    closePlace();
    cropsView(playedHouse().f);
  }
  redraw('marks', 'modes', 'crops', 'plan', 'placing');
}
// Whether the mode is on still: a tab, a tile's panel, a thing to place or another mode opened over it ends it.
function cropsOn() {
  if (ui.crops && (ui.tab || ui.bmode || ui.place || ui.at >= 0 || ui.panel || ui.proj.on)) cropsMode(false);
  return !!ui.crops;
}
// What the played farm's fields bear and bring: {P (Sim.cropPlan), L (Sim.cropLook), first, last}: the years shown, from the first with a crop still
// to come on any field; null for a farm with no field, made or being made.
function cropsNow() {
  const { f } = playedHouse(),
    P = Sim.cropPlan(st, f.id);
  if (!P) return null;
  const L = Sim.cropLook(st, f.id);
  return { P, L, first: L.first, last: L.first + P.years - 1 };
}
// The season a field waits for goes with its crops, while it may still be moved
const cropWaits = (q) => (q.making && !q.begun ? { clear: q.clear } : {}),
  cropLists = (P) =>
    P.fields.map((q) => ({ tile: q.tile, courses: [...q.courses], bare: [...q.bare], ...cropWaits(q) }));
// ---- the season a new field is cleared in ----
const CROP_SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter']; // as sim/croplook's work has them, the winter that before the year's spring
// How many years from this one the winter belongs to that it is or that comes next, as the page counts its years (from winter II)
const cropWinter = () => Sim.shownYear(Sim.cal(st.t).year * Sim.YEAR_DAYS * Sim.DAY) - Sim.shownYear(st.t),
  cropFrozen = (y) => Sim.winterDays(st, playedHouse().f.house, y) <= 0;
// The seasons of year y (with no field yet, N null, the first there is) a new field may be cleared in: {s (as CROP_SEASONS; -1: now, an
// autumn that has no row there), clear (as the verb cropPlan takes it: null, at once)}. Not a winter whose ground is frozen throughout
// (Kim, 30 Dec 2026: "winter and autumn should also be possible, but not frozen ground").
function cropSeasons(N, y) {
  const now = Sim.cal(st.t).season,
    wy = cropWinter(),
    out = N && N.L.now && y === N.first ? [{ s: -1, clear: null }] : [];
  if (!N) y = now === 3 ? wy : 0;
  if (y >= wy && !cropFrozen(y)) out.push({ s: 3, clear: now === 3 && y === wy ? null : { year: y, season: 3 } });
  for (let s = 0; s < 3; s++)
    if (y > 0 || now === 3 || s >= now) out.push({ s, clear: y === 0 && s === now ? null : { year: y, season: s } });
  return out;
}
// The one picked of those of the year chosen, else its first
function cropSeason(N) {
  const all = cropSeasons(N, ui.crops.year);
  return all.find((x) => x.s === ui.crops.season) || all[0];
}
const cropWhenIcon = (clear) => {
    const now = Sim.cal(st.t).season;
    return seasonIcon(clear ? clear.season : now === 3 && cropFrozen(cropWinter()) ? 0 : now);
  },
  cropWhenSay = (clear) => {
    if (!clear) return 'now';
    const { season, year } = clear,
      on = season === 3 ? year - cropWinter() : year;
    return `in ${CROP_SEASONS[season].toLowerCase()}${on > 0 ? (year > 1 ? `, year ${year + 1}` : ' next year') : ''}`;
  };
// New field `tile` cleared in the season `clear`. True when done.
function cropMove(N, tile, clear) {
  const F = cropLists(N.P);
  F.find((q) => q.tile === tile).clear = clear;
  if (!cropLay(F)) return false;
  cropSay(`Cleared ${cropWhenSay(clear)}.`);
  return true;
}
// A household planned by hand does what its plan holds: the new field on tile i goes into it, or out. One that plans for itself takes the
// field up on its own.
function cropPlanned(i, on) {
  if (Sim.controlOf(st, st.player.pawn).auto) return;
  const at = planNow().tasks.findIndex((x) => x.kind === 'plant' && x.site === i);
  if (on && at < 0) playerPlan('add', { plant: i, inTime: true });
  if (!on && at >= 0) playerPlan('remove', { i: at });
}
function cropGiveUp(i) {
  const p = cropProject(i),
    r = p ? cropAct('dropProject', { id: p.id }) : true;
  if (r === true) cropPlanned(i, false);
  return r;
}
// The fields' crops with field `tile` bearing k in year y
const cropsWith = (P, tile, y, k) => {
  const F = cropLists(P);
  F.find((q) => q.tile === tile).courses[y % P.years] = k;
  return F;
};
// The same crops over n years, year by year from the first shown
const cropsOver = ({ P, first }, n) =>
  P.fields.map((q) => {
    const courses = Array(n),
      bare = Array(n);
    for (let y = first; y < first + n; y++) {
      courses[y % n] = q.courses[y % P.years];
      bare[y % n] = q.bare[y % P.years];
    }
    return { tile: q.tile, courses, bare, ...cropWaits(q) };
  });
const cropAct = (verb, args) => Sim.head(st, st.player.pawn, verb, args);
function cropSay(text) {
  ui.crops.say = { text, until: performance.now() + 3500 };
  redraw('crops');
}
const cropRefused = (r) => cropSay(`${cap(plainWords(String(r)))}.`);
// The fields laid out as `fields`; what they bore before is kept for the undo. True when done.
function cropLay(fields, was = cropLists(Sim.cropPlan(st, playedHouse().f.id)), more = {}) {
  const r = cropAct('cropPlan', { fields });
  if (r !== true) return (cropRefused(r), false);
  ui.crops.say = null;
  if (was) ui.crops.past.push({ fields: was, ...more });
  redraw('crops', 'marks');
  return true;
}
// Crop held laid on the field at tile i in the year chosen. True when something changed.
function cropPaint(i) {
  const C = ui.crops,
    N = cropsNow(),
    q = N && N.P.fields.find((x) => x.tile === i);
  if (!q || q.courses[C.year % N.P.years] === C.brush) return false;
  if (C.year < q.from)
    return (
      cropSay(
        q.making
          ? 'It is made first. Paint the year it bears in.'
          : 'This year’s crop is in already here. Paint it on next year.',
      ),
      false
    );
  C.hit = i;
  return cropLay(cropsWith(N.P, i, C.year, C.brush));
}
// A new field begun on tile i, to bear the crop held, cleared in the season picked
function cropBegin(i) {
  const C = ui.crops,
    { f } = playedHouse(),
    had = Sim.cropPlan(st, f.id),
    { clear } = cropSeason(cropsNow()),
    r = cropAct('project', { what: 'field', tile: i });
  if (r !== true) return cropRefused(r);
  const P = Sim.cropPlan(st, f.id);
  if (!P || !P.fields.some((q) => q.tile === i)) return cropSay('The ground is another’s to work.');
  const F = cropLists(P);
  const q = F.find((x) => x.tile === i);
  q.courses.fill(C.brush);
  q.clear = clear;
  const laid = cropAct('cropPlan', { fields: F });
  if (laid !== true) return (cropGiveUp(i), cropRefused(laid));
  cropPlanned(i, true);
  C.past.push({ fields: had ? cropLists(had) : [], made: i });
  C.hit = i;
  if (C.year < 0) C.year = 0;
  cropSay(`A new field, cleared ${cropWhenSay(clear)}.`);
  redraw('marks');
}
const cropProject = (i) =>
  VB['sim/projects']
    .projectsOf(st, 'household', playedHouse().hh.id)
    .find((p) => p.what === 'field' && p.steps[0].place === i);
// The last change taken back
function cropUndo() {
  const C = ui.crops,
    was = C.past.pop();
  if (!was) return;
  if (was.made !== undefined) {
    cropGiveUp(was.made);
    if (C.sel === was.made) C.sel = -1;
  }
  if (was.dropped !== undefined && cropAct('project', { what: 'field', tile: was.dropped }) === true)
    cropPlanned(was.dropped, true);
  C.say = null;
  redraw('crops', 'marks');
  if (was.fields.length) cropLay(was.fields, null);
}
// The field picked taken out: one not made yet is given up; one that is goes back to the village, asked twice, as it cannot be undone.
function cropBin() {
  const C = ui.crops,
    { f } = playedHouse(),
    p = cropProject(C.sel),
    fd = f.fields.find((x) => x.tile === C.sel);
  if (p) {
    const was = cropLists(Sim.cropPlan(st, f.id)),
      r = cropGiveUp(C.sel);
    if (r !== true) return cropRefused(r);
    C.past.push({ fields: was, dropped: C.sel });
    cropSay('The new field is given up.');
  } else if (fd) {
    if (!C.sure) {
      C.sure = true;
      return cropSay('Tap the bin again: the field goes back to the village, for good.');
    }
    const r = cropAct('letField', { field: fd.id });
    if (r !== true) return ((C.sure = false), cropRefused(r));
    C.past = [];
    cropSay('The field is let go.');
  }
  C.sel = -1;
  C.sure = false;
  redraw('marks');
}
// The farm's crops over one year more, or one fewer
function cropYears(by) {
  const C = ui.crops,
    N = cropsNow(),
    n = N.P.years + by;
  if (n < 1 || n > Sim.PLAN_YEARS || !cropLay(cropsOver(N, n))) return;
  C.year = N.first + n - 1;
  C.total = false;
}
Object.assign(UI_CLICKS, {
  cropyear: (d) => {
    const C = ui.crops;
    C.total = d.k === 'total';
    if (C.total) C.brush = null;
    else C.year = +d.k;
    C.open = false;
    redraw('crops', 'marks');
  },
  cropyears: (d) => cropYears(+d.by),
  cropbrushes: () => {
    const C = ui.crops;
    C.open = !C.open;
    C.sel = -1;
    C.total = false;
    redraw('crops', 'marks');
  },
  cropbrush: (d) => {
    const C = ui.crops;
    C.brush = C.brush === d.k ? null : d.k;
    C.open = false;
    redraw('crops', 'marks');
  },
  croplook: () => {
    ui.crops.brush = null;
    ui.crops.open = false;
    redraw('crops', 'marks');
  },
  // the field picked with dung in its ploughing that year, or without
  cropdung: (d) => {
    const N = cropsNow(),
      F = cropLists(N.P),
      q = F.find((x) => x.tile === ui.crops.sel);
    if (!q) return;
    q.bare[+d.k % N.P.years] = !q.bare[+d.k % N.P.years];
    cropLay(F);
  },
  // the season new fields are cleared in, while a crop is held
  cropseason: (d) => {
    ui.crops.season = +d.k;
    redraw('crops', 'marks');
  },
  // the new field picked cleared in year k: in the next season there, or its first
  cropclear: (d) => {
    const N = cropsNow(),
      q = N.P.fields.find((x) => x.tile === ui.crops.sel);
    if (!q) return;
    const all = cropSeasons(N, +d.k),
      at = all.findIndex((x) => JSON.stringify(x.clear) === JSON.stringify(q.clear));
    cropMove(N, q.tile, all[(at + 1) % all.length].clear);
  },
  cropundo: () => cropUndo(),
  cropbin: () => cropBin(),
});
// ---- on the map ----
// The ground near the farm where a new field may be made, free by the head's own check: all of it within CROP_NEAR hexes of the house, and
// farther out, to CROP_FAR, only where that is too little (CROP_FREE). The ground of fields being made counts as if free still, so that a
// tap adds no other mark (Kim, 30 Dec 2026: "Why is a field possibility added all of a sudden?").
const CROP_NEAR = 3,
  CROP_FAR = 6,
  CROP_FREE = 8;
function cropGround(k) {
  const { f, hh } = playedHouse(),
    { fieldWhy, builtTiles } = VB['sim/fieldplans'],
    built = builtTiles(st),
    mine = new Set(f.fields.map((x) => x.tile)),
    out = [];
  let ring = [f.house],
    found = 0;
  const seen = new Set(ring);
  for (let d = 1; d <= CROP_NEAR || (d <= CROP_FAR && found < CROP_FREE); d++) {
    const next = [];
    for (const i of ring)
      for (let e = 0; e < 6; e++) {
        const j = w.nb[i * 6 + e];
        if (j < 0 || seen.has(j)) continue;
        seen.add(j);
        next.push(j);
        const made = !!cropProject(j);
        if (mine.has(j) || (!made && fieldWhy(st, f, hh, j, built) !== null)) continue;
        const G = Sim.newGround(st, f.id, j, k);
        if (made || G.food > 0) found++;
        if (!made && G.food > 0) out.push({ tile: j, ...G });
      }
    ring = next;
  }
  return out;
}
const cropMark = (tile, cls, body, hue = '') => ({
  id: `crop${tile}`,
  tile,
  cls: `u2-cropf ${cls}`,
  html: `<div${hue ? ` style="--c:${hue}"` : ''}><div>${body}</div></div>`,
});
// A field's crops of the years shown, a small icon each, the year chosen on white
function cropStrip(q, N, y0) {
  const size = Math.min(17, Math.floor(58 / N.P.years));
  let out = '';
  for (let y = N.first; y <= N.last; y++)
    out += `<i class="${y0 < 0 || y === y0 ? 'on' : ''}">${cropIco(q.courses[y % N.P.years])}</i>`;
  return `<span class="u2-cropyr" style="--s:${size}px">${out}</span>`;
}
// The soil, and whether it gains or wears
const soilSay = (n, by) =>
  `<em class="${by < -0.004 ? 'down' : 'up'}">${by < -0.004 ? '▼ ' : by > 0.004 ? '▲ ' : ''}×${n.toFixed(2)}</em>`;
// The marks of the mode, in place of the map's others (page/ui2land landMarks)
function cropMarks() {
  if (!needsRead('marks')) return;
  const C = ui.crops,
    N = cropsNow(),
    held = C.brush && !C.total ? C.brush : null;
  if (
    !needsDraw(
      'marks',
      `crops|${Math.floor(st.t)}|${JSON.stringify([N && N.P, C.year, C.total, C.brush, C.sel, C.season])}`,
    )
  )
    return;
  const marks = [];
  if (N) {
    cropYearIn(N);
    const y = C.year;
    N.P.fields.forEach((q, n) => {
      const R = N.L.fields[n].rows,
        cls = `${C.sel === q.tile ? 'sel ' : ''}${C.hit === q.tile ? 'pop ' : ''}${q.making ? 'new' : ''}`;
      if (C.total) {
        const T = R.slice(N.first),
          to = T[T.length - 1].to,
          food = addUp(T.map((r) => r.food)),
          soil = soilSay(to, to - T[0].soil);
        return marks.push(cropMark(q.tile, cls, `${soil}${food}${cropStrip(q, N, -1)}`));
      }
      const r = R[y],
        rest = r.crop === 'fallow';
      let line = soilSay(r.soil, r.to - r.soil);
      if (q.making && !q.begun && y === (q.clear ? q.clear.year : N.first))
        line = `<em>${NEW_FIELD.icon()}${cropWhenIcon(q.clear)}</em>`;
      else if (q.making && r.over) line = '';
      if (held && held !== r.crop && !r.over) {
        const p = Sim.cropLook(st, playedHouse().f.id, cropsWith(N.P, q.tile, y, held)).fields[n].rows[y].food;
        line = `<em class="${p >= r.food ? 'up' : 'down'}">→ ${held === 'fallow' ? 'rest' : p}</em>`;
      }
      const main = r.over ? (q.making ? '<u>–</u>' : `<u>${actIcon('vok')}</u>`) : rest ? 'rest' : r.food;
      marks.push(
        cropMark(q.tile, `${cls}${r.over ? ' over' : ''}`, `${line}${main}${cropStrip(q, N, y)}`, CROP_HUE[r.crop]),
      );
    });
  }
  if (held && held !== 'fallow') {
    const when = cropWhenIcon(cropSeason(N).clear);
    for (const g of cropGround(held))
      marks.push(
        cropMark(g.tile, 'free', `+${g.food}<em>${NEW_FIELD.icon()}${when} ${fmtWork(g.hours, 'short')}</em>`),
      );
  }
  C.hit = -1;
  ui.pins = [];
  u2Marks(marks);
}
// The year chosen, kept among those shown; the turn of the year forgets what could be undone, as it was of other years.
function cropYearIn(N) {
  const C = ui.crops,
    at = Sim.shownYear(st.t);
  if (C.at && C.at !== at) C.past = [];
  C.at = at;
  C.year = Math.max(N.first, Math.min(N.last, C.year));
}
// With a crop held and a season picked, new field q, nothing to paint on it there, goes to that season. True when it did.
function cropShift(N, q) {
  const C = ui.crops;
  if (!C.brush || C.total || C.season === null || !q.making || q.begun) return false;
  if (C.year >= q.from && q.courses[C.year % N.P.years] !== C.brush) return false;
  const { clear } = cropSeason(N);
  return JSON.stringify(clear) !== JSON.stringify(q.clear) && cropMove(N, q.tile, clear);
}
// A tap on the map in the mode: tile i
function cropTap(i) {
  const C = ui.crops,
    N = cropsNow(),
    own = N && N.P.fields.find((q) => q.tile === i);
  C.sure = false;
  C.say = null;
  if (C.open) C.open = false;
  else if (own && cropShift(N, own)) C.sel = -1;
  else if (own && (!C.brush || C.total || own.courses[C.year % N.P.years] === C.brush)) C.sel = C.sel === i ? -1 : i;
  else if (own) ((C.sel = -1), cropPaint(i));
  else if (C.brush && C.brush !== 'fallow' && !C.total)
    cropBegin(i); // marked or not: farther ground may be made too, and what may not says why
  else C.sel = -1;
  redraw('crops', 'marks');
  return true;
}
// With a crop held, a press on one of the farm's fields is a stroke that paints those it goes over, as one change; elsewhere the map moves
const cropEdGrab = mapGrab;
mapGrab = (sx, sy) => {
  if (!ui.crops || !u2Live()) return cropEdGrab(sx, sy);
  const C = ui.crops,
    P = C.brush && !C.total && Sim.cropPlan(st, playedHouse().f.id),
    under = (x, y) => loc(...toWorld(x, y), [0, 0]),
    from = under(sx, sy);
  if (!P || !P.fields.some((q) => q.tile === from)) return null;
  const done = new Set(),
    before = C.past.length;
  return (x, y, first) => {
    if (first === true || first === 'cancel') return;
    for (const i of [from, under(x, y)]) {
      if (done.has(i)) continue;
      done.add(i);
      cropPaint(i);
      C.past.length = Math.min(C.past.length, before + 1); // one stroke, one undo: the crops as they were before it
    }
    C.sel = -1;
    renderHud();
  };
};
// ---- the paper below ----
const cropLine = (name, cells, sum, cls = '') =>
  `<div class="u2-croprow ${cls}"><span>${name}</span>${cells.map((c) => `<span>${c}</span>`).join('')}<span class="on">${sum}</span></div>`;
const addUp = (list) => list.reduce((a, b) => a + b, 0);
// The dung of field n in year y: a button that leaves it out of the ploughing, or puts it back; nothing to
// press on a fallow or once it is sown
function cropDung(N, n, y, r) {
  const q = N.P.fields[n],
    bare = q.bare[y % N.P.years];
  if (r.over || r.crop === 'fallow' || (q.taken && y === q.from)) return '–';
  return (
    `<button type="button" class="u2-cropdung" data-hud="cropdung" data-k="${y}" aria-pressed="${!bare}" ` +
    `aria-label="Dung, ${yearName(y).toLowerCase()}">${bare ? 'off' : r.dung || (r.rich ? 'rich' : 0)}</button>`
  );
}
// The season new field n is cleared in, where that is in year y: a button that puts it a season on; in another year, one that brings it there
function cropClear(N, n, y) {
  const { clear } = N.P.fields[n],
    here = y === (clear ? clear.year : N.first);
  return (
    `<button type="button" class="u2-cropdung" data-hud="cropclear" data-k="${y}" aria-pressed="${here}" ` +
    `aria-label="Cleared ${here ? cropWhenSay(clear) : `in ${yearName(y).toLowerCase()} instead`}">${here ? cropWhenIcon(clear) : '–'}</button>`
  );
}
function cropFieldCard(N, n) {
  const R = N.L.fields[n].rows.slice(N.first),
    on = R.map((r) => !r.over),
    cell = (g) => R.map((r, i) => (on[i] ? g(r) : '–')),
    sown = (r, v) => (r.crop === 'fallow' ? '–' : v);
  return [
    cropLine(
      N.P.fields[n].making ? 'New field' : 'This field',
      R.map((r) => cropIco(r.crop)),
      'All years',
      'head',
    ),
    N.P.fields[n].making && !N.P.fields[n].begun
      ? cropLine(
          'Clear',
          R.map((_, i) => cropClear(N, n, N.first + i)),
          '',
        )
      : '',
    cropLine(
      'Harvest',
      cell((r) => sown(r, r.got)),
      addUp(R.map((r) => r.got)),
    ),
    cropLine(
      'Seed',
      cell((r) => sown(r, minus(r.seed))),
      minus(addUp(R.map((r) => r.seed))),
    ),
    cropLine(
      'Food',
      cell((r) => `<b>${r.food}</b>`),
      `<b>${addUp(R.map((r) => r.food))}</b>`,
    ),
    cropLine(
      'Dung',
      R.map((r, i) => cropDung(N, n, N.first + i, r)),
      addUp(R.map((r) => r.dung)),
    ),
    cropLine(
      'Soil',
      cell((r) => `×${r.soil.toFixed(2)}`),
      '',
    ),
    cropLine(
      'Same crop',
      cell((r) => (r.again ? `−${Math.round(Sim.SOIL.again * 100)}%` : '–')),
      '',
    ),
  ].join('');
}
function cropTotal(N) {
  const years = [];
  for (let y = N.first; y <= N.last; y++) years.push(y);
  const by = (g) => years.map((y) => addUp(N.L.fields.map((q) => g(q.rows[y])))),
    got = by((r) => r.got),
    seed = by((r) => r.seed),
    food = by((r) => r.food),
    left = food.map((v) => v - N.L.need),
    net = (v) => `<b class="${v < 0 ? 'bad' : 'good'}">${v < 0 ? minus(v) : v}</b>`;
  return [
    cropLine(
      'Whole farm',
      years.map((y) => y + 1),
      'All years',
      'head',
    ),
    cropLine('Harvest', got, addUp(got)),
    cropLine('Seed', seed.map(minus), minus(addUp(seed))),
    cropLine(
      'Food',
      food.map((v) => `<b>${v}</b>`),
      `<b>${addUp(food)}</b>`,
    ),
    cropLine(
      'Eaten',
      years.map(() => minus(N.L.need)),
      minus(N.L.need * years.length),
    ),
    cropLine('Left over', left.map(net), net(addUp(left))),
  ].join('');
}
// Whether new ground cleared at once in an autumn whose year is over, or in the winter before the year chosen, or that may be, has a row of
// its own there
const cropMay = () => !!ui.crops.brush && ui.crops.brush !== 'fallow',
  cropNowRow = (N) => !!N.L.now && ui.crops.year === N.first && (cropMay() || N.L.now.jobs.length > 0),
  cropWinterRow = (N) => ui.crops.year >= cropWinter() && (cropMay() || N.L.work[ui.crops.year][3].jobs.length > 0);
// How the paper makes room for more rows than it is tall for: with field n picked (-1: none) its clearing's, else those of winter and now
function cropRoom(N, n) {
  if (n >= 0) return N.P.fields[n].making && !N.P.fields[n].begun ? ' tight' : '';
  if (ui.crops.total) return '';
  return ['', ' tight', ' tight tall'][+cropNowRow(N) + +cropWinterRow(N)];
}
// The name of a season's row; with a crop held, a button that has new fields cleared then
const cropWhenRow = (name, s, may, pick) =>
  may
    ? `<button type="button" class="u2-cropwhen" data-hud="cropseason" data-k="${s}" aria-pressed="${pick === s}"` +
      `${may.some((x) => x.s === s) ? '' : ' disabled'}>${name}</button>`
    : `<b>${name}</b>`;
const CROP_JOBS = { clear: 'Clear', sow: 'Plough and sow', plough: 'Plough', reap: 'Reap' };
// The jobs of a season, an icon a field; two kinds in one row are counted instead, so that both fit
function cropJobs(jobs) {
  const kinds = Object.keys(CROP_JOBS).filter((what) => jobs.some((j) => j.what === what)),
    many = kinds.length > 1;
  return kinds
    .map((what) => {
      const crops = jobs.filter((j) => j.what === what).map((j) => j.crop),
        icons = many
          ? [...new Set(crops)].map((k) => `${cropIco(k)}×${crops.filter((x) => x === k).length}`).join(' ')
          : crops.map(cropIco).join('');
      return `<em>${CROP_JOBS[what]} ${many && what === 'clear' ? crops.length : icons}</em>`;
    })
    .join('');
}
function cropWork(N, y) {
  const { hands, heap, dung, work } = N.L,
    may = ui.crops.brush && ui.crops.brush !== 'fallow' ? cropSeasons(N, y) : null, // a crop held: the seasons new ground may be cleared in
    pick = may && cropSeason(N).s,
    rows = CROP_SEASONS.map((name, i) => ({ name, s: i, ...work[y][i] }));
  const winter = rows.pop();
  if (cropWinterRow(N)) rows.unshift(winter);
  const head = may ? 'New fields are cleared in' : `Field work for your ${plural(hands, 'worker')}`;
  if (cropNowRow(N)) rows.unshift({ name: 'Now', s: -1, ...N.L.now });
  return (
    `<p>${head}${heap[y] ? `<span>Dung ${dung[y]} of ${heap[y]} loads</span>` : ''}</p>` +
    rows
      .map(({ name, s, jobs, hours, need, days }) => {
        const share = hours ? (hands ? need / days : 9) : 0,
          cls = share > 1 ? 'bad' : share > 0.85 ? 'mid' : '',
          by = cropJobs(jobs),
          none = s === 3 && !days ? 'frozen ground' : '–';
        return (
          `<div class="u2-cropwork">${cropWhenRow(name, s, may, pick)}<span${by.includes('</em><em>') ? ' class="two"' : ''}>${by || none}</span>` +
          `<b class="${share > 1 ? 'bad' : ''}">${hours && hands ? `${halfDays(need)} of ${halfDays(days)} days` : ''}</b>` +
          `<u><i class="${cls}" style="width:${Math.min(100, share * 100).toFixed(0)}%"></i></u></div>`
        );
      })
      .join('')
  );
}
// The paper of a farm with no field yet: with a crop held, the season its first are cleared in
function cropFirst() {
  if (!ui.crops.brush || ui.crops.brush === 'fallow')
    return '<p>No field yet. Hold a crop and tap the ground for one.</p>';
  const may = cropSeasons(null, 0),
    pick = cropSeason(null).s;
  return (
    '<p>No field yet. Tap the ground for one, cleared in</p><div class="u2-cropfirst">' +
    [3, 0, 1, 2].map((s) => cropWhenRow(CROP_SEASONS[s], s, may, pick)).join('') +
    '</div>' +
    (may.some((x) => x.s === 3) || cropWinter() > 0 ? '' : '<p>The ground is frozen until spring.</p>')
  );
}
// The crops the household has a field's seed of, and rest: {k, left: fields its seed still sows beyond those laid out to be sown next}
function cropsHeld(N) {
  const { hh } = playedHouse(),
    { CROPS } = VB['sim/crops'];
  return Object.keys(CROPS)
    .map((k) => {
      if (CROPS[k].fallow) return { k, left: null };
      const due = N
        ? N.L.fields.filter((q, i) => {
            const p = N.P.fields[i],
              y = p.taken ? p.from + 1 : p.from,
              r = q.rows[y];
            return r && r.crop === k;
          }).length
        : 0;
      return { k, has: hh.grain[k] || 0, left: Math.floor((hh.grain[k] || 0) / CROPS[k].seed) - due };
    })
    .filter((x) => x.left === null || x.has >= CROPS[x.k].seed);
}
function cropTools(N) {
  const C = ui.crops,
    look = !C.brush && !C.open,
    corner = (hud, label, icon, more = '') =>
      `<button type="button" class="u2-corner" data-hud="${hud}" aria-label="${label}" title="${label}"${more}>${icon}</button>`,
    picks = C.open
      ? `<div class="u2-croppicks" role="group" aria-label="The crop to paint">${cropsHeld(N)
          .map(
            ({ k, left }) =>
              `<button type="button" data-hud="cropbrush" data-k="${k}" aria-pressed="${C.brush === k}" style="--c:${CROP_HUE[k]}">` +
              `${cropIco(k)}${cropName(k)}${left === null ? '' : `<s class="${left < 0 ? 'bad' : ''}">${left < 0 ? minus(left) : left}</s>`}</button>`,
          )
          .join('')}</div>`
      : '';
  return (
    `<div class="u2-croptools">${C.say ? `<p role="status">${esc(C.say.text)}</p>` : ''}${picks}` +
    (C.past.length ? corner('cropundo', 'Undo', ICON.undo, ' data-key="undo"') : '') +
    '<span></span>' +
    (C.sel >= 0
      ? corner('cropbin', 'Take this field out', ICON.trash, ` data-key="bin" ${C.sure ? 'aria-pressed="true"' : ''}`)
      : '') +
    corner('croplook', 'Look around', ICON.eye, ` data-key="look" aria-pressed="${look}"`) +
    corner(
      'cropbrushes',
      'Paint crops',
      cropIco(C.brush || 'barley'),
      ` data-key="paint" aria-expanded="${C.open}" aria-pressed="${!!C.brush}"${C.brush ? ` style="--c:${CROP_HUE[C.brush]}"` : ''}`,
    ) +
    '</div>'
  );
}
function cropTabs(N) {
  const C = ui.crops,
    many = N.P.years > 3,
    V = Sim.projectsView(st, played()),
    need = Math.round(Math.max(0, V.roles.fields.need - V.roles.fields.other)),
    // the year the alerts speak of may be red, a later one short is gold: the one colour rule (sim/projectroles needsOf)
    first = V.roles.fields.next ? 1 : 0,
    tone = (y, v) => (v >= need ? '' : y <= first && V.needs.fields === 'red' ? 'bad' : 'mid');
  let out = '';
  for (let y = N.first; y <= N.last; y++) {
    const on = !C.total && y === C.year,
      part = N.L.fields.some((q) => q.rows[y].over),
      v = N.L.food[y];
    out +=
      `<span><button type="button" data-hud="cropyear" data-k="${y}" aria-pressed="${on}">${yearName(y, many)}` +
      `<b class="${part ? 'part' : tone(y, v)}">${v}${!part && N.P.years < 3 ? ` of ${need}` : ''}</b></button>` +
      (on && y === N.last && N.P.years > 1
        ? '<button type="button" class="u2-cropdel" data-hud="cropyears" data-by="-1" aria-label="Remove this year">×</button>'
        : '') +
      '</span>';
  }
  if (N.P.years < Sim.PLAN_YEARS)
    out +=
      '<button type="button" class="u2-cropadd" data-hud="cropyears" data-by="1" aria-label="Add a year">+</button>';
  return (
    `<div class="u2-croptabs" style="grid-template-columns:repeat(${N.P.years},minmax(0,1fr)) ${N.P.years < Sim.PLAN_YEARS ? '38px ' : ''}84px">${out}` +
    `<button type="button" data-hud="cropyear" data-k="total" aria-pressed="${C.total}">Farm total` +
    `<b>${addUp(N.L.food)}</b></button></div>`
  );
}
// Each frame in play (renderHud): the paper and the map's tools while the mode is on
function renderCrops() {
  const on = cropsOn();
  u2.crops.hidden = !on;
  if (!on) return;
  const C = ui.crops;
  if (C.say && performance.now() > C.say.until) {
    C.say = null;
    redraw('crops');
  }
  if (!needsRead('crops')) return;
  const N = cropsNow();
  if (N) cropYearIn(N);
  const n = N ? N.P.fields.findIndex((q) => q.tile === C.sel) : -1;
  if (n < 0) C.sel = -1;
  patchHTML(
    u2.crops,
    cropTools(N) +
      '<div class="u2-croppaper">' +
      (N
        ? `${cropTabs(N)}<div class="u2-cropbody${cropRoom(N, n)}" style="--n:${N.P.years}">` +
          `${n >= 0 ? cropFieldCard(N, n) : C.total ? cropTotal(N) : cropWork(N, C.year)}</div>`
        : `<div class="u2-cropbody">${cropFirst()}</div>`) +
      '</div>',
  );
}
