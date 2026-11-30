// @sys page/ui2place: a tile's place panel and its ring of acts (Kim, 29 Nov 2026)
// ======== a tile's place panel and its ring of acts (Kim, 29 Nov 2026) ========
// A tap on a tile: an info panel attached to the top of the hex, growing upward, in the household panel's style (its name, then its
// state as chips at the bottom; a chip's words unfold above them), and the acts that can be done there as small icons with a label on
// the outline of an invisible larger hexagon around the tile. The panel covers the hexagon's two upper corners, so the acts take the
// other four: the tile's main act on the right, Walk always on the left, the rest on the lower corners; when there are more, the lower
// left corner is a group whose acts unfold on the outline of a hexagon twice as large, near it, as the submodes unfold beside a mode.
// The acts are the callout's own buttons (hudCall), relaid: what they do is unchanged.
const RING_SLOT = [0, 60, 120, 180]; // degrees, y downwards: right, lower right, lower left, left
// The callout's act buttons as ring entries: the button's data-* (what a tap does), its last icon and its label.
function ringActs(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const acts = [...t.content.querySelectorAll('button')]
    .filter((b) => (b.dataset.hud || b.dataset.tab) && b.dataset.hud !== 'pinfo' && b.dataset.hud !== 'uptoggle')
    .map((b) => {
      const svgs = b.querySelectorAll('svg'),
        said = `${b.getAttribute('aria-label') || ''} ${b.title || ''}`;
      return {
        icon: svgs.length ? svgs[svgs.length - 1].outerHTML : '',
        label: (b.textContent || '').trim().replace(/\s+/g, ' ') || b.getAttribute('aria-label') || '',
        attrs: [...b.attributes]
          .filter((a) => a.name.startsWith('data-') || a.name === 'aria-label' || a.name === 'title')
          .map((a) => `${a.name}="${esc(a.value)}"`)
          .join(' '),
        go: b.classList.contains('go'),
        walk: b.dataset.hud === 'walk',
        plan: /plan/i.test(said), // adds a task to the plan: a small + on it
      };
    });
  return acts;
}
const ringAt = (deg, r) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
const ringItem = (a, [dx, dy], cls = '') =>
  `<button type="button" class="u2-ract${a.go ? ' go' : ''}${cls}" ${a.attrs || ''} ` +
  `style="left:calc(var(--R) * ${dx.toFixed(3)});top:calc(var(--R) * ${dy.toFixed(3)})">` +
  `<i>${a.icon}${a.plan ? '<s>+</s>' : ''}</i><span>${esc(a.label)}</span></button>`;
function ringHTML(acts) {
  const walk = acts.filter((a) => a.walk),
    rest = acts.filter((a) => !a.walk).sort((a, b) => b.go - a.go),
    slots = [];
  if (rest[0]) slots.push([0, rest[0]]);
  const more = rest.slice(1);
  if (more.length <= 2) more.forEach((a, k) => slots.push([1 + k, a]));
  else slots.push([1, more[0]], [2, { group: more.slice(1) }]);
  if (walk[0]) slots.push([3, walk[0]]);
  let h = '';
  for (const [s, a] of slots) {
    const deg = RING_SLOT[s];
    if (!a.group) {
      h += ringItem(a, ringAt(deg, 1));
      continue;
    }
    const open = hud.ring === s;
    h += ringItem(
      {
        icon: actIcon('queue'),
        label: `${a.group.length} more`,
        attrs: `data-hud="ringgrp" data-slot="${s}" aria-expanded="${open}"`,
      },
      ringAt(deg, 1),
      ` grp${open ? ' on' : ''}`,
    );
    if (!open) continue;
    // the group's acts on the outline of a hexagon twice as large: its corners (2) and the middles of its sides (2 cos 30°), the
    // nearest to the group's corner first, never up under the panel
    const spots = [0, 30, -30, 60, -60, 90, -90, 120]
      .map((d) => deg + d)
      .map((d) => ringAt(d, ((d % 60) + 60) % 60 === 0 ? 2 : 2 * Math.cos(Math.PI / 6)))
      .filter(([, y]) => y > -0.3);
    a.group.forEach((g, k) => spots[k] && (h += ringItem(g, spots[k], ' sub')));
  }
  return h;
}
// The panel and the ring as two marks: the panel anchored above the hex (page/ui2 u2Place), the ring at the tile's centre.
function placeMarks(P, i) {
  const { f } = hudHouse(),
    field = f ? f.fields.find((x) => x.tile === i) : null;
  const chips = P.facts.some((x) => x.chip !== false)
    ? `<div class="u2-facts">${factChips(P.facts, 'cinfo')}</div>`
    : '';
  const html =
    `<div class="u2-abody"><header><h2>${esc(String(P.title).split(':')[0])}</h2></header>` + // the place's name only; its state is in the chips +
    (field ? '' : hudBand(P.band)) + // a field's pin is said by its own group (Kim, 30 Nov: no i on the field panel)
    P.fire +
    (field ? placeField(field) : '') +
    placeList(i) +
    factWords(P.facts, 'cinfo') +
    // no line after an act (Kim, 30 Nov: remove the green text); a refusal still says why
    (hud.msg && hud.msg.bad && !hud.tab ? `<p class="u2-msg">${esc(hud.msg.text)}</p>` : '') +
    chips +
    '</div>';
  return [
    { id: `place-${i}`, tile: i, cls: 'u2-anch place', anchor: { over: null, down: false }, html },
    { id: `ring-${i}`, tile: i, cls: 'u2-ring', html: ringHTML(ringActs(P.acts)) },
  ];
}
// ---- a field's own group (Kim, 30 Nov): what is sown, how its work stands, when it is ripe, and what it is expected to give ----
// Its rows as the ground's below it; the expected yield a chip whose reckoning unfolds from it (as a store's, page/ui2anchor).
const FIELD_STAGE = {
  stubble: ['hoe', 'To hoe'],
  plowed: ['sow', 'Hoed'],
  sown: ['sow', 'Sown'],
  growing: ['sow', 'Growing'],
  ripe: ['mow', 'Ripe'],
  stooks: ['mow', 'In stooks'],
  fallow: ['weed', 'Overgrown'],
  scrub: ['weed', 'Overgrown'],
};
const placeRow = (icon, name, val) =>
  `<li><span class="u2-aico">${icon}</span><span>${name}</span><span class="u2-anum">${val}</span></li>`;
function placeField(fd) {
  const C = VB['sim/crops'].CROPS[fd.crop],
    crop = C && !C.fallow,
    [icon, word] = FIELD_STAGE[fd.stage] || ['hoe', cap(fd.stage)];
  let rows =
    placeRow(crop ? u2CropIcon(fd.crop) : goodIcon('fallow'), crop ? cap(fd.crop) : 'Fallow', '') +
    placeRow(actIcon(icon), 'Work', word);
  if (crop && (fd.stage === 'sown' || fd.stage === 'growing')) {
    const day = Math.floor(st.t / Sim.DAY),
      n = C.ripe - Math.min(C.ripe, Math.max(0, day - fd.sown));
    rows += placeRow(actIcon('wait'), 'Ripe in', fmtDays(n, 'icon'));
  }
  if (crop && !['fallow', 'scrub', 'stooks'].includes(fd.stage)) {
    const R = fieldReckoning(fd),
      open = hud.cinfo === 'yield';
    rows +=
      `<li><span class="u2-aico">${u2CropIcon(fd.crop)}</span>` +
      `<span>${fd.stage === 'ripe' ? 'Standing' : 'Expected'}</span><span class="u2-adaywrap">` +
      `<button type="button" class="u2-aday" data-hud="pinfo" data-slot="cinfo" data-k="yield" aria-pressed="${open}" ` +
      `aria-label="Expected yield: about ${R.total} rations" title="How it is reckoned"><b>${R.total}</b>${goodIcon('meals')}</button>` +
      (open ? R.html : '') +
      '</span></li>';
  }
  return `<ul class="u2-alist u2-aplace u2-afield">${rows}</ul>`;
}
// What field fd is expected to give, in rations, as the sim reckons the crop standing (sim/fields standing) but for this year's
// weather, which the page may not read (tests/dependencies): its crop's yield, each factor that is not one, and the product. {total, html}.
function fieldReckoning(fd) {
  const E = st.ECON,
    C = VB['sim/crops'].CROPS[fd.crop],
    SO = VB['sim/soil'],
    pct = (x) => `×${x.toFixed(2)}`,
    parts = [
      [actIcon('sow'), 'Fertility', fd.fert],
      [goodIcon('stone'), 'Soil', fd.soil],
      [goodIcon('water'), 'Wetness', SO.wetFactor(st, fd)],
      [actIcon('hoe'), 'Tilth', 1 + SO.tilthOf(st, fd)],
      [actIcon('weed'), 'Weeds', 1 - Math.min(E.weedCutMax, E.weedCut * (fd.weedMiss || 0))],
      [goodIcon('beast'), 'Trampled', (1 - VB['sim/rules'].HERD.stray.loss) ** (fd.trampled || 0)],
      [goodIcon('beast'), 'Browsed', (1 - VB['sim/rules'].DEER.crop.loss) ** (fd.browsed || 0)],
    ].filter(([, , x]) => Number.isFinite(x) && Math.abs(x - 1) > 0.005),
    total = Math.round(parts.reduce((t, [, , x]) => t * x, C.yield)),
    line = (icon, label, v, cls = '') => `<div class="${cls}"><span>${icon}${label}</span><b>${v}</b></div>`,
    u = goodIcon('meals');
  return {
    total,
    html:
      '<div class="u2-abody down u2-arecp"><div class="u2-arecs">' +
      line(u2CropIcon(fd.crop), cap(fd.crop), `${C.yield}${u}`) +
      parts.map(([icon, label, x]) => line(icon, label, pct(x))).join('') +
      line('<i class="u2-sigma">Σ</i>', '', `${total}${u}`, 'sum') +
      '</div></div>',
  };
}
// The tile's ground as a thin list, as the stores are listed (Kim, 30 Nov): an icon, a name, a number. Only the rows the tile has:
// fertility where it can be farmed (open meadow 100), the walk to fresh water one way, the trees standing as a share of full cover,
// and how hard it is grazed now (the Grazing overlay's bands, in short).
const PLACE_GRAZE = ['light', 'kept open', 'thinning', 'crowded', 'overgrazed'];
function placeList(i) {
  const C = VB['sim/crops'],
    row = (icon, name, val) =>
      `<li><span class="u2-aico">${actIcon(icon)}</span><span>${name}</span><span class="u2-anum">${val}</span></li>`;
  let rows = '';
  if (C.farmable(w, i)) rows += row('sow', 'Fertility', fertilityNumber(C.fertility(w, i)));
  const walk = w.freshWalk ? w.freshWalk[i] : Infinity;
  if (walk < VB['sim/water'].WATER.search)
    rows += row('water', 'Water', walk < 1 / 12 ? 'here' : `${Math.max(5, Math.round((walk * 60) / 5) * 5)} min`);
  if (w.treesMax && w.treesMax[i] > 0) rows += row('fell', 'Trees', String(Math.floor(w.trees[i]))); // how many are left (Kim, 30 Nov)
  if (w.graze && w.graze[i] > 0 && st) {
    const g = VB['sim/grazing'].grazeOf(st, i),
      bands = grazingBands();
    let k = -1;
    while (k + 1 < bands.length && g >= bands[k + 1].at) k++;
    if (k >= 0) rows += row('meadow', 'Grazed', PLACE_GRAZE[k]);
  }
  return rows ? `<ul class="u2-alist u2-aplace">${rows}</ul>` : '';
}

// ======== the felling amount: a long tap on Fell unfolds a slider along the hex outline (Kim, 30 Nov) ========
// A plain tap fells the amount last chosen (hud.fellN, 1 at first). Held FELL_HOLD ms, Fell unfolds a slider: a track on the outline of
// the hexagon twice the ring's (as a group of acts unfolds), unfolding from Fell round the lower half, away from the panel above, and a
// thumb with the amount that follows the finger along it. The track is a little logarithmic: it moves in even steps through 1, 2, 3, 5,
// 10, 20, 30, 50, 100, none past the trees left (the trees left its last step). Letting go on the track plans that many (Kim: plan on
// release); letting go away from it cancels.
const FELL_STOPS = [1, 2, 3, 5, 10, 20, 30, 50, 100],
  FELL_HOLD = 450,
  FELL_OFF = 0.5; // how far from the track (in ring radii) a release still counts
// A point on the outline of a hexagon of radius r whose corners lie at 0, 60, ... degrees (y downwards): s counts sides from the corner
// at 0 degrees, clockwise.
function hexOutline(s, r) {
  const k = Math.floor(s),
    f = s - k,
    a = (k * Math.PI) / 3,
    b = ((k + 1) * Math.PI) / 3;
  return [r * (Math.cos(a) + (Math.cos(b) - Math.cos(a)) * f), r * (Math.sin(a) + (Math.sin(b) - Math.sin(a)) * f)];
}
// The steps of the slider for a tile with `max` trees: the stops under it, and the trees left as the last.
const fellSteps = (max) => {
  const st = FELL_STOPS.filter((n) => n < max);
  return [...st, Math.min(max, 100)];
};
let fellHold = null; // {btn, ring, timer, open, svg, pts, steps, pick, start}
// The track's point at u (0 at its first step, 1 at its last), in ring radii (the ring through the acts is radius 1): a straight line
// beyond Fell, turned FELL_TURN from square to Fell's direction, FELL_SPAN tile widths long, its middle where Fell's centre falls on it
// square (Kim, 30 Nov: about 2.5 hexes, turned 30 degrees, Fell's centre projected on the middle of the scale), the amounts growing downwards.
const FELL_SPAN = 2.5,
  FELL_TURN = Math.PI / 6,
  FELL_GAP = 0.62, // the line's distance from Fell's centre, in ring radii: clear of Fell's button and its label
  FELL_LEN = (FELL_SPAN * Math.sqrt(3)) / 1.8; // a tile is sqrt(3)/1.8 ring radii wide
function fellAt(H, u) {
  const t = (u - 0.5) * FELL_LEN;
  return [H.mx + H.tx * t, H.my + H.ty * t];
}
function fellDraw(H) {
  const n = H.steps.length,
    k = H.pick === null ? H.start : H.pick,
    u = n > 1 ? k / (n - 1) : 0,
    pts = (a, b) => {
      const out = [];
      for (let q = 0; q <= 60; q++)
        out.push(
          fellAt(H, a + ((b - a) * q) / 60)
            .map((v) => v.toFixed(3))
            .join(','),
        );
      return out.join(' ');
    },
    [tx, ty] = fellAt(H, u),
    ticks = H.steps
      .map((v, j) => {
        const [x, y] = fellAt(H, n > 1 ? j / (n - 1) : 0),
          [ox, oy] = [x + H.nx * 0.2, y + H.ny * 0.2]; // the step's number just outside the track
        return (
          `<circle cx="${x.toFixed(3)}" cy="${y.toFixed(3)}" r="0.03" class="tick${j <= k ? ' on' : ''}"/>` +
          `<text x="${ox.toFixed(3)}" y="${(oy + 0.04).toFixed(3)}" class="${j === k ? 'on' : ''}">${v}</text>`
        );
      })
      .join('');
  H.svg.innerHTML =
    `<polyline class="track" points="${pts(0, 1)}"/><polyline class="fill" points="${pts(0, u)}"/>${ticks}` +
    `<circle class="thumb" cx="${tx.toFixed(3)}" cy="${ty.toFixed(3)}" r="0.17"/>` +
    `<text class="thumbn" x="${tx.toFixed(3)}" y="${(ty + 0.055).toFixed(3)}">${H.steps[k]}</text>`;
  const label = H.btn.querySelector('span');
  if (label) label.textContent = `Fell ${H.steps[k]}`;
}
function fellOpen(H) {
  const R = parseFloat(getComputedStyle(H.ring).getPropertyValue('--R')) || 30,
    left = parseFloat(H.btn.style.left.replace(/.*\*\s*/, '')) || 0, // the act's place on the ring: calc(var(--R) * dx)
    top = parseFloat(H.btn.style.top.replace(/.*\*\s*/, '')) || 0;
  H.open = true;
  const a = Math.atan2(top, left), // Fell's direction from the tile's centre
    b = a + (left >= 0 ? 1 : -1) * FELL_TURN; // the line's normal: Fell's direction turned, down and away from the panel
  [H.nx, H.ny] = [Math.cos(b), Math.sin(b)];
  [H.tx, H.ty] = [-H.ny, H.nx]; // along the line; turned so that it runs down (the amounts grow away from the panel)
  if (H.ty < 0 || (H.ty === 0 && H.tx * left < 0)) [H.tx, H.ty] = [-H.tx, -H.ty];
  [H.mx, H.my] = [left + H.nx * FELL_GAP, top + H.ny * FELL_GAP]; // the middle: Fell's centre, moved square off the line
  H.steps = fellSteps(+H.btn.dataset.max || 1);
  const n = +H.btn.dataset.n || 1;
  H.start = Math.max(
    0,
    H.steps.findIndex((v) => v >= n),
  );
  H.pick = null;
  H.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  H.svg.setAttribute('class', 'u2-fslider');
  H.svg.setAttribute('viewBox', '-2.6 -2.6 5.2 5.2');
  H.svg.style.cssText = `width:${(5.2 * R).toFixed(1)}px;height:${(5.2 * R).toFixed(1)}px`;
  H.ring.appendChild(H.svg);
  H.btn.classList.add('sliding');
  fellDraw(H);
}
// The finger at (cx, cy) on the screen: the nearest step on the track, or null when it is off the track.
function fellPick(H, cx, cy) {
  const m = H.svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()),
    n = H.steps.length;
  let best = null,
    d = Infinity;
  for (let q = 0; q <= 120; q++) {
    const u = q / 120,
      [x, y] = fellAt(H, u),
      e = Math.hypot(p.x - x, p.y - y);
    if (e < d) ((d = e), (best = u));
  }
  return d > FELL_OFF ? null : Math.round(best * (n - 1));
}
function fellEnd(plan) {
  const H = fellHold;
  fellHold = null;
  if (!H) return;
  clearTimeout(H.timer);
  if (!H.open) return;
  H.svg.remove();
  H.btn.classList.remove('sliding');
  if (plan && H.pick !== null) {
    hud.fellN = H.steps[H.pick];
    hudClick({ dataset: { hud: 'fell', tile: H.btn.dataset.tile, n: String(hud.fellN) }, closest: () => null });
  } else hud.markKey = ''; // the act's label back to the amount last chosen
  renderHud();
  // the click that follows the release presses nothing
  const eat = (e) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', eat, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 400);
}
if (UI2) {
  u2.pins.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.u2-ract[data-hud="fell"]');
    if (!btn) return;
    const H = (fellHold = { btn, ring: btn.closest('.u2-ring'), open: false });
    H.timer = setTimeout(() => {
      if (fellHold !== H) return;
      fellOpen(H);
      if (navigator.vibrate) navigator.vibrate(10);
    }, FELL_HOLD);
  });
  window.addEventListener('pointermove', (e) => {
    const H = fellHold;
    if (!H || !H.open) return;
    const k = fellPick(H, e.clientX, e.clientY);
    H.off = k === null;
    if (k !== null && k !== H.pick) {
      H.pick = k;
      fellDraw(H);
    }
    H.svg.classList.toggle('off', H.off);
  });
  window.addEventListener('pointerup', () => fellEnd(fellHold && !fellHold.off));
  window.addEventListener('pointercancel', () => fellEnd(false));
  u2.pins.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.u2-ract[data-hud="fell"]')) e.preventDefault(); // a long tap is the slider, not the browser's menu
  });
}
