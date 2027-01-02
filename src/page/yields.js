// @sys page/yields: the Yield overlay (Kim, 2 Dec): each tile shaded by what can be taken from it now, grass for hay and grazing (sim/grazing)
// and a field's crop (sim/fields standing), with a small label per tile near the played farm: "N <icon> (N <icon>)", now and, greyed, at
// the end of the season
// ---- the Yield overlay ----
// Grass (sim/grazing grassOf): standing now, in cow-days (the hay unit); grassEnd: what will stand at the end of the growing days left
// alone. A tile's shade is its grass now against HERD.herding.grassFull (open meadow's cap), on a ramp from pale to deep green. A field's
// crop (sim/fields standing, in rations): nothing to take until it is ripe (Kim: for grain one wants the seed), then all of it; its shade
// goes from pale to deep gold as it grows, full when ripe. The grass is read at most twice a second and drawn again only when the hour
// has turned.
const YIELD_GRASS = [0xeef5d6, 0xb9dd8b, 0x6dbb5a, 0x2e8b3e, 0x14532d], // little to a full stand
  YIELD_CROP = 0xd9a520;
let yieldG = null,
  yieldOn = false,
  yieldAt = -1,
  yieldHour = null,
  yieldLand = { fields: new Map(), meadows: new Set() }, // the farms' fields by tile and their meadows' tiles, as last drawn
  yieldLabels = null;
// What tile i yields now and at the end of the season: {now, end, icon} (now null: not to be taken yet, a crop not ripe), or null.
function yieldOfTile(i) {
  const fd = fieldAt(i);
  if (fd) {
    if (!['sown', 'growing', 'ripe'].includes(fd.stage)) return null;
    const n = VB['sim/fields'].ordinary(st, fd);
    return {
      now: fd.stage === 'ripe' ? n : null,
      end: n,
      icon: GOOD_PATHS[fd.crop] ? fd.crop : 'grain',
      crop: fd.stage,
      soil: soilAfter(fd),
    };
  }
  if (!VB['sim/grazing'].groundGrass(w, i) || w.water[i] || w.river[i]) return null;
  if (st.used.has(i) && !meadowAt(i)) return null; // a house, a yard, the green: no grass to take
  const G = VB['sim/grazing'];
  return { now: G.grassOf(st, i), end: G.grassEnd(st, i), icon: 'hay' };
}
// What the crop standing on field fd does to its soil when it is reaped (sim/soil wearSoil, on a copy), as the rations it adds to or takes
// from the next crop of its rotation on this field (sim/fields standing, this year's seasons, no strays or deer): {n, crop}, n 0 when
// the soil keeps (Kim, 11 Dec: show the soil's side of a crop on the overlay, in rations, not per cent).
function soilAfter(fd) {
  const after = { crop: fd.crop, nutrients: fd.nutrients };
  VB['sim/soil'].wearSoil(after);
  const C = VB['sim/crops'],
    R = C.ROTATIONS[fd.rotation] ? C.coursesOf(fd) : [fd.crop];
  let k = fd.crop;
  for (let i = 1; i <= R.length; i++) {
    const c = R[(fd.step + i) % R.length];
    if (!C.CROPS[c].fallow) {
      k = c;
      break;
    }
  }
  const next = (soil) =>
    VB['sim/fields'].standing(st, { ...fd, crop: k, nutrients: soil, stage: 'growing', trampled: 0, browsed: 0 });
  return { n: after.nutrients === fd.nutrients ? 0 : next(after.nutrients) - next(fd.nutrients), crop: k };
}
// ---- the ditch hint (Kim, 12 Dec): a warning on a wet field of the played farm where a ditch would pay, by the head's own reckoning
// (sim/drain drainScore over its bar, the test a head ditches by), and a tap on it unfolds the reckoning. The crop is the field's own
// (barley on a fallow field, as the head reckons): its yield now (sim/fields standing, this year's seasons), what the wet takes of it,
// and what a new ditch wins back a year.
function ditchHint(f, fd) {
  const C = VB['sim/crops'],
    S = VB['sim/soil'],
    D = VB['sim/drain'],
    loss = C.wetLoss(w, fd.tile);
  if (!(loss > 0) || S.ditchOf(st, fd) >= D.DRAIN.again) return null;
  const k = VB['sim/fieldplans'].siteTerms();
  if (!(D.drainScore(st, f, fd, k) > D.drainBar(k))) return null;
  const crop = C.CROPS[fd.crop].fallow ? 'barley' : fd.crop,
    lf = (x) => C.landFactor(crop, fd.inherent, x),
    now = S.wetNow(st, fd),
    after = loss * (1 - S.DITCH.share),
    base = VB['sim/fields'].standing(st, { ...fd, crop, stage: 'growing', trampled: 0, browsed: 0 });
  if (!(lf(now) > 0) || !(base > 0)) return null;
  return {
    crop,
    base,
    lost: (base * lf(0)) / lf(now) - base,
    gain: base * (lf(after) / lf(now) - 1),
    hours: D.ditchHours(st, fd),
    loss,
    wet: C.CROPS[crop].wet ?? 1,
    share: S.DITCH.share,
    years: S.DITCH.years,
  };
}
// The hint's marks: a warning's "!" beside the field's label (the alerts' own pin, page/ui2alerts fixPins) and, while ui.dinfo is its
// tile, its reckoning in the standard anchored panel above it (page/ui2anchor panelHTML, the reckoning's lines and Σ as the stores').
function ditchMarks(i, d) {
  const open = ui.dinfo === String(i),
    crop = goodIcon(GOOD_PATHS[d.crop] ? d.crop : 'grain'),
    r = (n) => String(Math.round(n)),
    pin = {
      id: `d${i}`,
      tile: i,
      cls: 'u2-ditch',
      off: [22, -14],
      html:
        `<button type="button" class="u2-round u2-fixpin a1" data-hud="pinfo" data-slot="dinfo" data-k="${i}" aria-pressed="${open}" ` +
        `aria-label="A ditch would help">${roundIcon('<i class="u2-fixbang">!</i>')}</button>`,
    };
  if (!open) return [pin];
  const u = (icon) => `<i class="u2-unit">${icon}</i>`,
    lines = [
      [crop, 'Now', `${r(d.base)}${u(crop)}`],
      [goodIcon('water'), `${d.loss.toFixed(2)} \u00d7 ${d.wet}`, `\u2212${r(d.lost)}${u(crop)}`],
      ['<i class="u2-sigma">\u03a3</i>', `\u00d7 ${d.share}`, `+${r(d.gain)}${u(crop)}`, 'sum'],
      [actIcon('hoe'), '', fmtWork(d.hours, 'icon')],
    ],
    words =
      '<p class="u2-pinfo">Wet ground takes part of this crop. A ditch wins most of it back, ' +
      `a little less each year as it silts up over ${d.years} years.</p>`,
    body =
      words +
      '<div class="u2-arecs">' +
      lines
        .map(([icon, label, v, cls = '']) => `<div class="${cls}"><span>${icon}${label}</span><b>${v}</b></div>`)
        .join('') +
      '</div>';
  return [
    pin,
    {
      id: `panel-ditch-${i}`,
      tile: i,
      cls: 'u2-anch ditch',
      anchor: { over: pin.id, down: false },
      html: panelHTML({ title: 'A ditch would help', body, words: '' }),
    },
  ];
}
// ---- the cold mark (Kim, 19 Dec 2026: the Yield overlay shows "won't ripen here"): on a field of the played farm whose crop would not
// ripen before the frost (sim/weather ripensOn), a warning's "!" whose tap unfolds the reckoning: the crop's degree-days needed against
// those its tile gives from its sowing's opening to the frost (sim/weather ripenReckoning). Shares the ditch's open slot (ui.dinfo: 'r'
// and the tile).
function ripenMarks(i, crop, R, late = false) {
  const key = `r${i}`,
    open = ui.dinfo === key,
    icon = goodIcon(GOOD_PATHS[crop] ? crop : 'grain'),
    pin = {
      id: key,
      tile: i,
      cls: 'u2-ditch',
      off: [-22, -14],
      html:
        `<button type="button" class="u2-round u2-fixpin a1" data-hud="pinfo" data-slot="dinfo" data-k="${key}" aria-pressed="${open}" ` +
        `aria-label="${late ? 'Sown too late' : "Won't ripen here"}">${roundIcon('<i class="u2-fixbang">!</i>')}</button>`,
    };
  if (!open) return [pin];
  const dd = (n) => `${Math.round(n / 10) * 10}\u00a0°C·d`,
    lines = [
      [icon, 'Needs', dd(R.need)],
      [ICON.temp, 'Gets', dd(R.got)],
    ],
    body =
      `<p class="u2-pinfo">${late ? 'Sown late' : 'Too cold here'}: the ${crop} would not ripen before the frost.</p>` +
      '<div class="u2-arecs">' +
      lines.map(([ic, label, v]) => `<div><span>${ic}${label}</span><b>${v}</b></div>`).join('') +
      '</div>';
  return [
    pin,
    {
      id: `panel-ripen-${i}`,
      tile: i,
      cls: 'u2-anch ditch',
      anchor: { over: pin.id, down: false },
      html: panelHTML({ title: late ? 'Sown too late' : "Won't ripen here", body, words: '' }),
    },
  ];
}
// The field or the meadow of any farm on tile i, or null.
function fieldAt(i) {
  for (const f of st.farmsteads) for (const fd of f.fields) if (fd.tile === i) return fd;
  return null;
}
function meadowAt(i) {
  for (const f of st.farmsteads) for (const m of f.meadows) if (m.tile === i) return m;
  return null;
}
function yieldColour(t) {
  const n = YIELD_GRASS.length - 1,
    k = Math.max(0, Math.min(n, Math.round(t * n)));
  return YIELD_GRASS[k];
}
function drawYield() {
  if (!w || !st) return;
  yieldAt = time;
  const hour = Math.floor(st.t);
  if (yieldHour === hour && yieldG) return;
  yieldHour = hour;
  if (!yieldG) {
    yieldG = hexShade(
      [...YIELD_GRASS, YIELD_CROP, YIELD_CROP, YIELD_CROP],
      [...YIELD_GRASS.map(() => 0.55), 0.25, 0.45, 0.75],
    );
    L.yields.addChild(yieldG.mesh);
  }
  const full = VB['sim/rules'].HERD.herding.grassFull,
    fields = new Map(),
    meadows = new Set();
  for (const f of st.farmsteads) {
    for (const fd of f.fields) fields.set(fd.tile, fd);
    for (const m of f.meadows) meadows.add(m.tile);
  }
  yieldLand = { fields, meadows };
  const band = new Uint8Array(w.N).fill(255); // a grass's colour, then a crop's three stages
  const G = VB['sim/grazing'];
  for (let i = 0; i < w.N; i++) {
    const fd = fields.get(i);
    if (fd) {
      const k = { sown: 0, growing: 1, ripe: 2 }[fd.stage];
      if (k !== undefined) band[i] = YIELD_GRASS.length + k;
      continue;
    }
    if (!G.groundGrass(w, i) || w.water[i] || w.river[i]) continue;
    if (st.used.has(i) && !meadows.has(i)) continue; // a house, a yard, the green: no grass to take, as its label has it
    const n = G.grassOf(st, i);
    if (n < 0.5) continue;
    band[i] = YIELD_GRASS.indexOf(yieldColour(n / full));
  }
  yieldG.lay(band);
}
function yieldKey() {
  const sw = (c, a) => `<i class="rock" style="background:${hex6(c)};opacity:${a}"></i>`;
  $('yieldKey').innerHTML =
    '<h2 class="menu-label">Yield</h2><ul>' +
    `<li data-word="little grass">${sw(YIELD_GRASS[0], 0.55)} little grass</li>` +
    `<li data-word="full stand">${sw(YIELD_GRASS[4], 0.55)} a full stand of grass</li>` +
    `<li data-word="crop sown">${sw(YIELD_CROP, 0.25)} a crop, sown</li>` +
    `<li data-word="crop ripe">${sw(YIELD_CROP, 0.75)} a crop, ripe</li></ul>`;
}
function setYield(on) {
  if (on) yieldKey();
  yieldOn = on;
  L.yields.visible = on;
  yieldHour = null;
  if (on) drawYield();
}
// Zoomed out, what each group of tiles yields together, over the whole land (Kim, 23 Dec 2026): its grass, and its crops in rations, each
// now and, in brackets, at the end of the season; a crop not ripe has nothing now. Far out, a label for YIELD_FAR or more, only now, so that the
// numbers are large enough to read (1 Jan 2027). As yieldOfTile, from the tables kept by drawYield.
const YIELD_FAR = 2; // the level of groups (49 tiles) from which a label leaves out the season's end
const YIELD_GROUP = {
  value(i) {
    const fd = yieldLand.fields.get(i);
    if (fd) {
      if (!['sown', 'growing', 'ripe'].includes(fd.stage)) return null;
      const n = VB['sim/fields'].ordinary(st, fd);
      return { grass: 0, grassEnd: 0, corn: fd.stage === 'ripe' ? n : 0, cornEnd: n };
    }
    const G = VB['sim/grazing'];
    if (!G.groundGrass(w, i) || w.water[i] || w.river[i] || (st.used.has(i) && !yieldLand.meadows.has(i))) return null;
    return { grass: G.grassOf(st, i), grassEnd: G.grassEnd(st, i), corn: 0, cornEnd: 0 };
  },
  join: (vs) =>
    Object.fromEntries(['grass', 'grassEnd', 'corn', 'cornEnd'].map((k) => [k, sumOf(vs.map((v) => v[k]))])),
  label(v, level) {
    const row = (now, end, good) =>
        level >= YIELD_FAR
          ? now < 0.5
            ? []
            : [String(Math.round(now)), { good }]
          : end < 0.5
            ? []
            : [...(now < 0.5 ? [] : [String(Math.round(now))]), { good }, ` (${Math.round(end)})`],
      rows = [row(v.grass, v.grassEnd, 'hay'), row(v.corn, v.cornEnd, 'grain')].filter((x) => x.length);
    return rows.flatMap((x, k) => (k ? ['\n', ...x] : x));
  },
  least: 0,
};
function refreshYield() {
  if (!yieldOn) return;
  if (time - yieldAt >= 0.5) drawYield();
  if (groupLevel()) (yieldLabels ||= tileLabels(L.yields)).lay(YIELD_GROUP, `y${yieldHour}`);
  else if (yieldLabels) yieldLabels.clear();
}
function resetYield() {
  yieldHour = null;
  if (yieldG) yieldG.clear();
  if (yieldLabels) yieldLabels.clear();
  if (yieldOn) drawYield();
}
// ---- the labels: the tiles within YIELD_STEPS steps of the played farm's house, as marks on the land (page/ui2land landMarks) ----
const YIELD_STEPS = 8;
let yieldNear = { house: -1, tiles: [] };
// A field's third line: what its crop does to the soil, as the rations it adds to or takes from the next crop, whole, with the soil's
// icon and the next crop's; none when it comes to under a half (a field's soil at the start already, under peas) or for a meadow.
function soilLine(d) {
  const n = Math.round(d?.n || 0);
  return n
    ? `<span class="soil ${n > 0 ? 'up' : 'down'}">${goodIcon('soil')}${n > 0 ? '+' : '\u2212'}${Math.abs(n)}` +
        `${goodIcon(GOOD_PATHS[d.crop] ? d.crop : 'grain')}</span>`
    : '';
}
// A number as the label gives it: whole, at least 1, or nothing under a half.
const yieldNumber = (n) => (n < 0.5 ? '0' : String(Math.round(n)));
function yieldMarks(f) {
  if (!yieldOn || !f) return [];
  if (yieldNear.house !== f.house) {
    const dist = VB['sim/hex'].bfs(w, f.house, YIELD_STEPS, () => true).dist;
    yieldNear = { house: f.house, tiles: [...dist.keys()] };
  }
  const out = [];
  for (const i of yieldNear.tiles) {
    const y = yieldOfTile(i);
    if (!y || !(y.end >= 0.5)) continue;
    const icon = goodIcon(y.icon),
      now = y.now === null ? '' : `${yieldNumber(y.now)}${icon}`;
    out.push({
      id: `y${i}`,
      tile: i,
      cls: 'u2-ylab',
      html:
        (now ? `<span>${now}</span>` : '') +
        `<span class="dull">(${yieldNumber(y.end)}${icon})</span>` + // two lines (Kim)
        soilLine(y.soil),
    });
  }
  for (const fd of f.fields) {
    if (!yieldNear.tiles.includes(fd.tile)) continue;
    const d = ditchHint(f, fd);
    if (d) out.push(...ditchMarks(fd.tile, d));
    const W = VB['sim/weather'];
    const sown = (fd.stage === 'sown' || fd.stage === 'growing') && fd.sown !== null;
    if (sown && W.sownLate(w, fd.tile, fd.crop, fd.sown))
      // sown late by the player (Kim, 19 Dec 2026): what it gets from its sowing to the frost
      out.push(...ripenMarks(fd.tile, fd.crop, W.ripenReckoning(w, fd.tile, fd.crop, fd.sown % Sim.YEAR_DAYS), true));
    else if (!sown && !W.ripensOn(w, fd.tile, fd.crop))
      out.push(...ripenMarks(fd.tile, fd.crop, W.ripenReckoning(w, fd.tile, fd.crop)));
  }
  return out;
}
registerOverlay({
  id: 'yields',
  name: 'Yield',
  icon: 'grazing',
  group: 'nature',
  set: setYield,
  refresh: refreshYield,
  reset: resetYield,
  layer: L.yields,
  keyEl: $('yieldKey'),
});
