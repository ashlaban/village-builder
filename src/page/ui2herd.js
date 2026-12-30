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
const HERD_CHIP = 34; // the width in pixels a number needs under its icon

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
// The herd and the hay: {days (in the byre, to come), herd: [{id, icon, name, age, n, hay (what they eat), meat}] in the order kept,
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
        [icon, label] = CULL_KINDS[k];
      return {
        id: a.head ? `${a.herd.id}.${a.head.id}` : `${a.herd.id}.${k}${a.value}${a.goes ? 'g' : ''}`,
        goes: a.goes && before,
        icon,
        name: a.head ? a.head.name : label,
        kind: a.head ? label : '',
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
function herdHTML(V) {
  const parts = [
      ['', 'hay', V.store, 'in the barn'],
      ['lie', 'hay', V.lying, 'mown and lying out'],
      ['corn', 'grain', V.grain, 'as grain to spare'],
      ...(V.soon ? V.mown : []).map((n) => ['plan', 'hay', n, 'from a meadow in the plan']),
    ].filter((p) => p[2] >= 0.5),
    hay = parts.reduce((s, p) => s + p[2], 0),
    need = V.need + V.spare,
    short = need - hay,
    span = Math.max(V.herd.reduce((s, a) => s + a.hay, V.spare) * 1.05, 1),
    width = Math.min(innerWidth - 16, 560) - 26,
    px = (n) => (n / span) * width,
    box = (from, n) => `left:${((from / span) * 100).toFixed(2)}%;width:calc(${((n / span) * 100).toFixed(2)}% - 2px)`,
    round = (n) => String(Math.round(n));
  let x = 0;
  const draw = (a) => {
    const lack = a.goes ? 0 : Math.max(0, Math.min(a.hay, x + a.hay - hay)),
      all = lack > a.hay - 0.05,
      wide = px(a.hay),
      many = a.n > 1 ? `<small>×${a.n}</small>` : '',
      eats = a.goes ? actIcon(KIND_ICON.slaughter) : `<b>${round(a.hay)}</b>`,
      fate = a.goes ? 'to slaughter at the autumn count' : `${round(a.hay)} hay`,
      want = lack < 0.05 ? '' : all ? ', none for them' : `, ${round(lack)} short`,
      words = `${a.n > 1 ? `${a.n} ` : ''}${a.name}: ${fate}${want}`,
      html =
        `<button type="button" class="u2-hbeast${all ? ' out' : ''}${a.goes ? ' goes' : ''}${ui.herd === a.id ? ' on' : ''}" data-key="${a.id}" ` +
        `data-hud="herdone" data-k="${a.id}" style="${box(x, a.hay)}" aria-label="${esc(words)}" aria-pressed="${ui.herd === a.id}">` +
        (lack >= 0.05 && !all ? `<i style="width:${((lack / a.hay) * 100).toFixed(1)}%"></i>` : '') +
        (wide >= HERD_CHIP + 16
          ? `<span>${goodIcon(a.icon)}${many}</span>${eats}`
          : `<span>${goodIcon(a.icon)}</span>${a.n > 1 ? many : eats}`) +
        '</button>';
    x += a.hay;
    return html;
  };
  const herd = V.herd.filter((a) => !a.goes).map(draw);
  if (V.spare >= 0.5) {
    herd.push(
      `<span class="u2-hspare" data-key="spare" style="${box(x, V.spare)}" ` +
        `title="${round(V.spare)} hay in reserve at the autumn count">+${round(V.spare)}</span>`,
    );
    x += V.spare;
  }
  herd.push(...V.herd.filter((a) => a.goes).map(draw));
  let y = 0;
  const bar = parts.map(([cls, icon, n, words]) => {
    const from = y,
      seen = Math.min(n, Math.max(0, span - from));
    y += n;
    return seen < 0.5
      ? ''
      : `<span class="u2-hhay ${cls}" style="${box(from, seen)}" title="${round(n)} hay ${words}">` +
          `${px(seen) >= HERD_CHIP + 10 ? goodIcon(icon) : ''}${px(seen) >= 20 ? round(n) : ''}</span>`;
  });
  if (short >= 0.5)
    bar.push(
      `<span class="u2-hhay none" style="${box(hay, short)}">${px(short) >= 30 ? `−${round(short)}` : ''}</span>`,
    );
  const one = V.herd.find((a) => a.id === ui.herd),
    fact = (icon, n, words) =>
      `<span class="u2-fact" title="${words}" aria-label="${words}: ${String(n).replace(/<.*/s, '')}">${icon}<b>${n}</b></span>`,
    foot = one
      ? `<b class="u2-hname">${esc(one.name)}${one.n > 1 ? ` ×${one.n}` : ''}</b>` +
        (one.age === null
          ? ''
          : `<small>${one.kind.replace(/s$/, '').replace('Oxen', 'Ox').replace('Calve', 'Calf').toLowerCase()}, ${plural(one.age, 'year')}</small>`) +
        fact(
          goodIcon('cold') + goodIcon('hay'),
          (Math.round(one.one * 10) / 10).toString(),
          'Hay one eats this winter',
        ) +
        (one.goes ? fact(actIcon(KIND_ICON.slaughter), seasonIcon(2), 'To slaughter at the autumn count') : '') +
        fact(goodIcon('meat'), String(one.meat), 'Meat one gives, in days of food')
      : fact(goodIcon('cold'), `${V.days}d`, 'Days in the byre to come') +
        (V.hours
          ? fact(actIcon(KIND_ICON.mow), fmtWork(V.hours, 'icon'), 'Days of one person’s work, mowing and carting') +
            (V.soon
              ? ''
              : fact(
                  goodIcon('hay'),
                  `+${round(V.mown.reduce((s, n) => s + n, 0))}`,
                  'Hay planned, for the winter after',
                ))
          : '');
  return (
    `<header><b>${goodIcon('cold')}${goodIcon('beast')}</b><b class="u2-hsum ${short >= 0.5 ? 'v2' : 'v0'}" ` +
    `aria-label="${round(hay)} hay of the ${round(need)} wanted for the winter">${goodIcon('hay')}${round(hay)} / ${round(need)}</b></header>` +
    (V.herd.length ? `<div class="u2-hrow">${herd.join('')}</div>` : '<p class="u2-anone">No animals</p>') +
    `<div class="u2-hbar">${bar.join('')}</div><footer>${foot}</footer>`
  );
}
function renderHerd() {
  const on = herdOn();
  u2.dock.classList.toggle('herd', on);
  u2.herd.hidden = !on;
  if (!on) return herdMark([]);
  if (!needsRead('herd')) return herdMark(ui.herdAt || []);
  const { hh, f } = playedHouse(),
    places = herdPlaces(hh, f);
  ui.herdAt = places;
  patchHTML(u2.herd, herdHTML(herdView(hh, places)));
  herdMark(places);
}
UI_CLICKS.herdone = (d) => {
  ui.herd = ui.herd === d.k ? null : d.k; // an animal's own numbers, at the panel's foot
  redraw('herd');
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
