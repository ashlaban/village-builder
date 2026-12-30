// @sys page/ui2herd: Plan's animal mode (Kim, 30 Dec 2026): the herd beside the hay it eats next winter, and the meadows mown for it
// ======== the animals planned by their winter's hay ========
// Kim, 30 Dec 2026 (thread "Design the husbandry planning mode"), on the mock: "This seems a good starting point". One question is
// answered: which animals the farm can feed through the winter. The panel lays the herd and the hay on one scale: each animal is as wide
// as the hay it eats in the winter to come (in the byre: in what is left of this one), over a bar of the hay the farm holds, the hay it
// lies mown, the grain it can spare for them, and the hay of each meadow the plan is to mow. What stands past the end of the hay is red.
// The animals stand as the autumn count keeps them, the least valuable last (sim/byre countOrder), then the reserve the count asks for
// beyond their need, and behind it, with a joint of meat and no share of the hay, those the count sends off whatever the hay (the old, the
// males not needed). In the byre no meadow is mown before the herd is out again, so the hay planned is left off this winter's bar and
// told beside the work. On the map each meadow wears the hay it gives, and a tap plans its mowing or takes it back; a dashed hex can be
// made a new meadow. The mode is the tab 'animals' (page/ui2modes).
const herdOn = () => ui.tab === 'animals' && played() >= 0;
const HERD_NEAR = 8; // steps from the house a new meadow is offered within, as the Projects panel's places

// ---- the reckoning ----
// The tasks of the plan that make hay: Map tile -> its task
const herdMown = () =>
  new Map((planNow() || { tasks: [] }).tasks.filter((t) => t.kind === 'hay').map((t) => [t.site, t]));
// The hay the household's goal at tile i brings (sim/meadows' goal `hay`): a meadow's with its grass standing, a new meadow's once it is
// cleared, or the wild grass's as it grows; 0 once it is mown (what lies mown is held already)
function herdHayAt(hh, i) {
  const M = VB['sim/meadows'],
    at = VB['sim/kinds'].GOALS.hay.at(st, hh.id, i);
  if (at && at.m) return at.m.stage === 'grass' ? M.HAY * at.m.inherent : 0;
  return at && at.wild ? VB['sim/grazing'].grassCap(w, i) : M.HAY * M.meadowFert(w, i);
}
// The tiles offered: {tile, hay, own (a meadow of the farm), on (the plan mows it)}, those that can be planned now and those that are
function herdPlaces(hh, f) {
  const mown = herdMown(),
    own = new Set(f.meadows.map((m) => m.tile)),
    why = VB['sim/kinds'].goalWhy,
    out = [];
  const put = (tile) =>
    out.push({ tile, hay: Math.round(herdHayAt(hh, tile)), own: own.has(tile), on: mown.has(tile) });
  for (const i of new Set([...own, ...mown.keys()]))
    if (herdHayAt(hh, i) >= 0.5 && (mown.has(i) || why(st, played(), 'hay', i) === null)) put(i);
  const most = VB['sim/meadows'].MEADOW_MAX;
  if (out.filter((p) => !p.own).length + own.size < most) for (const i of herdNew(hh, f, own, mown)) put(i);
  return out;
}
// The tiles that can be made a new meadow, looked for once a game day and at each change of the farm's meadows and of the plan's
let herdNewAt = { st: null, key: '', tiles: [] };
function herdNew(hh, f, own, mown) {
  const key = `${played()}|${Math.floor(st.t / 24)}|${[...own]}|${[...mown.keys()]}`;
  if (herdNewAt.st === st && herdNewAt.key === key) return herdNewAt.tiles;
  const fresh = VB['sim/meadows'].meadowWhys(st, f, hh),
    tiles = [];
  for (const [i] of VB['sim/hex'].bfs(w, f.house, HERD_NEAR, () => true).dist)
    if (!own.has(i) && !mown.has(i) && fresh(i) === null && VB['sim/kinds'].goalWhy(st, played(), 'hay', i) === null)
      tiles.push(i);
  herdNewAt = { st, key, tiles };
  return tiles;
}
// The herd and the hay: {days (in the byre, to come), herd: [{k, name, age, old, n, hay (what they eat), one (what one eats), meat}] in the order kept,
// goes (sent off by the count whatever the hay),
// need (of those that stay), spare (what the count wants beyond it), store, lying, grain (as hay), mown: [hay a planned meadow], soon (it is
// mown before the winter reckoned), hours (of the mowing and the carting planned)}
function herdView(hh, places) {
  const R = VB['sim/rules'],
    c = Sim.cal(st.t),
    days = R.stallAhead(c),
    before = !R.stalled(c) && c.doy <= R.HERD.countDay,
    F = VB['sim/fodder'],
    H = VB['sim/herds'],
    store = VB['sim/stores'].heldOf(hh, 'hay'),
    held = H.hayHeld(st, hh),
    goal = VB['sim/kinds'].GOALS.hay,
    herd = VB['sim/byre'].countOrder(st, hh).map((a) => {
      const k = a.head ? a.head.kind : a.sheep,
        label = CULL_KINDS[k][1];
      return {
        k,
        goes: a.goes && before,
        name: a.head ? a.head.name : label,
        old: !!a.head && !!R.HERD.old[k] && H.years(st, a.head) >= R.HERD.old[k],
        age: a.head ? Math.floor(H.years(st, a.head)) : null,
        n: a.n,
        hay: a.hay * a.n * days,
        one: a.hay * days,
        meat: R.HERD.meat[k],
      };
    }),
    need = herd.reduce((s, a) => s + (a.goes ? 0 : a.hay), 0),
    on = places.filter((p) => p.on);
  let hours = 0;
  for (const p of on) {
    const at = goal.at(st, hh.id, p.tile);
    for (const s of at ? goal.steps(st, hh.id, at) : []) hours += s.hours * s.n;
  }
  return {
    days,
    herd,
    need,
    spare: before ? Math.max(0, need * (VB['sim/byre'].countMargin(st, hh) - 1)) : 0,
    store,
    lying: held - store,
    grain: Math.max(0, F.fodderHeld(st, hh) - held),
    mown: on.map((p) => p.hay),
    soon: !R.stalled(c) && !VB['sim/windows'].hayOver(c),
    hours,
  };
}

// ---- the panel ----
// It is drawn as the Projects panel (page/ui2proj; its `u2-j` pieces): a head with what matters, then a row a kind of animal, its name
// and how many of it are fed to the left, its hay as a bar on the track to the right. The bars stand one after another on one scale of
// hay, so a line down the track, where the hay ends, parts the fed from the unfed (Kim, 30 Dec 2026, of the first panel, whose numbers
// had no names: "the style is wrong and the information is unclear").
const HERD_ONE = {
  bull: 'Bull',
  ox: 'Ox',
  cow: 'Cow',
  heifer: 'Heifer',
  steer: 'Steer',
  calf: 'Calf',
  ewe: 'Ewe',
  ram: 'Ram',
  lamb: 'Lamb',
};
// The animals of one kind that stand together, in the order kept: {k, goes, n, hay, all: the entries}
function herdRows(herd) {
  const rows = [];
  for (const a of herd) {
    const last = rows[rows.length - 1],
      key = `${a.k}${a.goes ? ' goes' : ''}`;
    if (last && last.key === key) ((last.n += a.n), (last.hay += a.hay), last.all.push(a));
    else rows.push({ key, k: a.k, goes: a.goes, n: a.n, hay: a.hay, all: [a] });
  }
  return rows;
}
function herdHTML(V) {
  const round = (n) => String(Math.round(n)),
    parts = [
      ['', goodIcon('hay'), V.store, 'In the barn'],
      ['', goodIcon('hay'), V.lying, 'Mown, lying out'],
      ['corn', goodIcon('grain'), V.grain, 'Grain to spare, as hay'],
      ['plan', actIcon(KIND_ICON.mow), V.soon ? V.mown.reduce((s, n) => s + n, 0) : 0, 'To be mown'],
    ].filter((p) => p[2] >= 0.5),
    hay = parts.reduce((s, p) => s + p[2], 0),
    need = V.need + V.spare,
    short = need - hay,
    lacks = short >= 0.5,
    span = Math.max(need, hay, 1) * 1.04,
    width = Math.min(innerWidth - 16, 560) - 132,
    px = (n) => (n / span) * width,
    at = (from, n) => `left:${((from / span) * 100).toFixed(2)}%;width:${((n / span) * 100).toFixed(2)}%`,
    line = `<span class="u2-hend${lacks ? ' late' : ''}" style="left:${((hay / span) * 100).toFixed(2)}%"></span>`,
    row = (cls, key, icon, n, name, tone, chip, trk, more = '') => {
      const open = ui.herd === key,
        tap = `data-hud="herdone" data-k="${key}"`;
      return (
        `<div class="u2-jrow herd${cls}${open ? ' open' : ''}" data-key="${key}">` +
        `<button type="button" class="u2-jname" ${tap} aria-expanded="${open}"><i>${icon}${n > 1 ? `<s>×${n}</s>` : ''}</i>` +
        `<span><b>${name}</b><span class="u2-jchip${tone}">${chip}</span></span></button><div class="u2-jtrk" ${tap}>${trk}${line}</div></div>` +
        (open && more ? `<div class="u2-hmore" data-key="${key}more"><dl class="u2-jfacts">${more}</dl></div>` : '')
      );
    },
    fact = (name, what) => `<dt>${name}</dt><dd>${what}</dd>`;
  let y = 0;
  const bar = parts
      .map(([cls, icon, n]) => {
        const from = y;
        y += n;
        return `<span class="u2-jbar hay ${cls}" style="${at(from, n)}">${px(n) >= 48 ? icon : ''}${px(n) >= 24 ? `<b>${round(n)}</b>` : ''}</span>`;
      })
      .join(''),
    rows = [
      row(
        '',
        'hay',
        goodIcon('hay'),
        0,
        'Hay',
        lacks ? ' red' : '',
        `${round(hay)} of ${round(need)}`,
        bar,
        parts.map(([, icon, n, name]) => fact(name, `${icon}<b>${round(n)}</b>`)).join('') +
          (V.hours ? fact('Work to mow and cart it', `<b>${fmtWork(V.hours)}</b>`) : '') +
          (V.mown.length && !V.soon
            ? fact(
                'Planned for the winter after',
                `${goodIcon('hay')}<b>${round(V.mown.reduce((s, n) => s + n, 0))}</b>`,
              )
            : ''),
      ),
    ];
  let x = 0;
  const goes = [];
  for (const r of herdRows(V.herd)) {
    const [icon, many] = CULL_KINDS[r.k],
      one = r.all[0],
      name = r.n > 1 ? many : HERD_ONE[r.k],
      facts =
        fact('Hay one eats', `${goodIcon('hay')}<b>${Math.round(one.one * 10) / 10}</b>`) +
        fact('Meat of one', `${goodIcon('meat')}<b>${plural(one.meat, 'meal')}</b>`) +
        r.all
          .filter((a) => a.age !== null)
          .map((a) => fact(esc(a.name), a.age ? plural(a.age, 'year') : 'born this year'))
          .join('');
    if (r.goes) {
      const why = r.all.every((a) => a.old) ? 'too old' : 'not needed';
      goes.push(
        row(
          ' goes',
          r.key,
          goodIcon(icon),
          r.n,
          name,
          ' no',
          why,
          '<span class="u2-hgoes">Slaughter in autumn</span>',
          facts,
        ),
      );
      continue;
    }
    const lack = Math.max(0, Math.min(r.hay, x + r.hay - hay)),
      fed = lack < 0.05 ? r.n : Math.max(0, Math.floor((r.n * (r.hay - lack)) / r.hay + 0.01)),
      chip = fed === r.n ? ['', 'fed'] : fed ? [' tight', `${fed} of ${r.n} fed`] : [' red', 'not fed'];
    rows.push(
      row(
        '',
        r.key,
        goodIcon(icon),
        r.n,
        name,
        ...chip,
        `<span class="u2-jbar${lack > r.hay - 0.05 ? ' clash' : ''}" style="${at(x, r.hay)}">` +
          `${lack >= 0.05 ? `<u style="right:0;width:${((lack / r.hay) * 100).toFixed(1)}%"></u>` : ''}<b>${round(r.hay)}</b></span>`,
        facts,
      ),
    );
    x += r.hay;
  }
  if (V.spare >= 0.5)
    rows.push(
      row(
        '',
        'spare',
        goodIcon('cold'),
        0,
        'Reserve',
        hay >= need - 0.5 ? '' : ' tight',
        hay >= need - 0.5 ? 'kept' : 'short',
        `<span class="u2-jbar spare" style="${at(x, V.spare)}"><b>${round(V.spare)}</b></span>`,
        fact('Kept back at the autumn count', `${goodIcon('hay')}<b>${round(V.spare)}</b>`),
      ),
    );
  const end = (hay / span) * 100, // the flag stands on the side of its line with room for it
    flag = end > 50 ? `right:${(100 - end).toFixed(2)}%` : `left:${end.toFixed(2)}%`;
  return (
    `<div class="u2-jhead">${goodIcon('beast')}<b>Animals</b>` +
    `<span class="u2-jchip${lacks ? ' red' : ''} u2-hsum">${lacks ? `${round(short)} hay short` : 'enough hay'}</span>` +
    `<button type="button" class="u2-jclose" data-hud="herdoff" aria-label="Close the animals"><i>${actIcon('no')}</i></button></div>` +
    `<div class="u2-jscroll"><div class="u2-jrow haxis"><b>${seasonIcon(3)}Winter, ${V.days}d</b><div class="u2-jtrk">` +
    `<em class="${lacks ? 'late' : ''}" style="${flag}">Hay ends</em></div></div>` +
    `${rows.concat(goes).join('')}${V.herd.length ? '' : '<p class="u2-anone">No animals</p>'}</div>`
  );
}
function renderHerd() {
  const on = herdOn();
  u2.dock.classList.toggle('herd', on);
  u2.herd.hidden = !on;
  // the alerts' column ends above the panel, drawn again as the panel's height changes
  const tall = () => needsDraw('herdtall', on ? String(u2.herd.offsetHeight) : '') && redraw('year');
  if (!on) {
    tall();
    return herdMark([]);
  }
  if (!needsRead('herd')) return herdMark(ui.herdAt || []);
  const { hh, f } = playedHouse(),
    places = herdPlaces(hh, f);
  ui.herdAt = places;
  patchHTML(u2.herd, herdHTML(herdView(hh, places)));
  tall();
  herdMark(places);
}
UI_CLICKS.herdone = (d) => {
  ui.herd = ui.herd === d.k ? null : d.k; // a row's own numbers unfold under it
  redraw('herd');
};
UI_CLICKS.herdoff = () => {
  ui.tab = null;
  redraw('herd', 'marks', 'plan');
};

// ---- the map ----
const herdG = new PIXI.Graphics();
L.hover.addChild(herdG);
function herdMark(places) {
  if (
    !needsDraw(
      'herdmark',
      places.length ? `${places.map((p) => p.tile + (p.on ? '+' : '')).join()}|${cam.z.toFixed(3)}` : '',
    )
  )
    return;
  herdG.clear();
  if (!places.length) return;
  const lay = (ps) => ps.forEach((p) => herdG.poly(hexPoly(p.tile, 0.86)));
  const on = places.filter((p) => p.on),
    own = places.filter((p) => p.own && !p.on);
  if (on.length) {
    lay(on);
    herdG.fill({ color: 0xf2c14e, alpha: 0.5 });
    lay(on);
    herdG.stroke({ width: 4 / cam.z, color: 0x2c201c });
  }
  if (own.length) {
    lay(own);
    herdG.fill({ color: 0xfff7e4, alpha: 0.16 });
    lay(own);
    herdG.stroke({ width: 3.5 / cam.z, color: 0xfff7e4 });
  }
  // a hex that can be made a meadow: its corners alone, so that it reads as not there yet
  for (const p of places)
    if (!p.own && !p.on)
      for (let d = 0; d < 6; d++) {
        const c = hexPoly(p.tile, 0.86),
          [x0, y0, x1, y1] = [c[d * 2], c[d * 2 + 1], c[(d * 2 + 2) % 12], c[(d * 2 + 3) % 12]],
          a = 0.24;
        herdG.moveTo(x0, y0).lineTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a);
        herdG.moveTo(x1, y1).lineTo(x1 + (x0 - x1) * a, y1 + (y0 - y1) * a);
      }
  if (places.some((p) => !p.own && !p.on)) herdG.stroke({ width: 3 / cam.z, color: 0xfff7e4 });
}
// The hay each hex gives, on it (page/ui2land landMarks)
const herdMarks = () =>
  herdOn()
    ? (ui.herdAt || []).map((p) => ({
        id: `hay${p.tile}`,
        tile: p.tile,
        cls: `u2-round u2-hlab${p.on ? ' on' : ''}${p.own ? '' : ' new'}`,
        html: `${p.on ? actIcon(KIND_ICON.mow) : goodIcon('hay')}<b>${p.own || p.on ? '' : '+'}${p.hay}</b>`,
      }))
    : [];
// A tap on a marked hex, true when it was one: its haymaking joins the plan, on the days its hands are free (page/ui2projadd projLand),
// or leaves it
function herdTap(i) {
  const p = herdOn() && (ui.herdAt || []).find((x) => x.tile === i);
  if (!p) return false;
  const r = playerPlan('lay', { tasks: [{ task: { hay: i }, ...(p.on ? { out: true } : {}) }] });
  if (r === true && !p.on) projLand('hay', i);
  sayResult(r, p.on ? 'The haymaking here is off the plan.' : 'Added to the plan: the haymaking here.');
  redraw('herd', 'marks', 'plan', 'proj');
  return true;
}
