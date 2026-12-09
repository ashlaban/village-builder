// The archipelago statistics page: one self-contained HTML page describing a set of runs (one run a seed), with a painted map of each
// archipelago, distributions across the seeds and timelines over the years. Reads only saves and run logs; nothing is simulated here.
// usage: node tools/stats.js --runs DIR [--out FILE] [--title TEXT] [--width PX]
//   DIR holds, per seed N: seed-N-yK.json.gz saves (tools/sim.js --save; any years, the latest is the run's end), and optionally
//   seed-N-years.json ([{year, pop, msPerDay}]) or seed-N*.log / seed-N*.txt holding tools/sim.js's per-year lines (year pop ... ms/day).
//   Writes FILE (default DIR/stats.html). The maps are painted by the game's own painter (draw/bake, level 1: a third of full size),
//   with the end save's fields, meadows, farmsteads and village names drawn over them; --width sets the map's width in the page (900).
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path'),
  zlib = require('zlib');
const root = path.join(__dirname, '..');
const VB = require(path.join(root, 'src', 'load.js'));
const { createCanvas } = require(path.join(root, 'node_modules', '@napi-rs', 'canvas'));
const { drawing } = require(path.join(root, 'tools', 'samepixels.js'));

const opt = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i < 0 ? d : process.argv[i + 1];
};
const DIR = path.resolve(opt('runs', '.')),
  OUT = path.resolve(opt('out', path.join(DIR, 'stats.html'))),
  MAPW = +opt('width', 900);
const YEAR = 1152; // sim/rules YEAR: 48 game days of 24 hours
const yearOfT = (t) => Math.floor(t / YEAR) + 1; // as tools/sim.js counts years

// ---------- reading a run set ----------
function readRuns() {
  const files = fs.readdirSync(DIR),
    seeds = new Map();
  for (const f of files) {
    const m = /^seed-(\d+)-y(\d+)\.json\.gz$/.exec(f);
    if (!m) continue;
    const s = +m[1];
    if (!seeds.has(s)) seeds.set(s, { seed: s, saves: [] });
    seeds.get(s).saves.push({ year: +m[2], file: path.join(DIR, f) });
  }
  const runs = [...seeds.values()].sort((a, b) => a.seed - b.seed);
  for (const r of runs) {
    r.saves.sort((a, b) => a.year - b.year);
    r.lines = readLines(r.seed, files);
  }
  return runs;
}
// The per-year line: from seed-N-years.json, else parsed from the logs.
function readLines(seed, files) {
  const j = files.find((f) => f === `seed-${seed}-years.json`);
  if (j)
    return JSON.parse(fs.readFileSync(path.join(DIR, j), 'utf8')).map((x) => ({
      year: x.year,
      pop: x.pop,
      ms: x.msPerDay,
    }));
  const out = new Map();
  for (const f of files.filter((f) => f.startsWith(`seed-${seed}`) && /\.(log|txt)$/.test(f)))
    for (const l of fs.readFileSync(path.join(DIR, f), 'utf8').split('\n')) {
      const m = /^\s*(\d+)\s+(\d+)\s+\d+\s.*\s([\d.]+)\s*$/.exec(l);
      if (m) out.set(+m[1], { year: +m[1], pop: +m[2], ms: +m[3] });
    }
  return [...out.values()].sort((a, b) => a.year - b.year);
}
const load = (file) => JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));

// ---------- measures of one run ----------
const FOOD = {
  grain: 'grain',
  pulses: 'grain',
  flour: 'grain',
  bread: 'grain',
  porridge: 'grain',
  milk: 'milk & butter',
  butter: 'milk & butter',
  cheese: 'milk & butter',
  meat: 'meat',
  'salt meat': 'meat',
  'smoked meat': 'meat',
  fish: 'fish',
  'dried fish': 'fish',
  'salt fish': 'fish',
  herring: 'fish',
  'salt herring': 'fish',
  gathered: 'gathered',
};
const EATEN = new Set(['cooking', 'meal', 'raw', 'seedMeal']);
const foodOf = (g) => FOOD[g] || (/fish|herring/.test(g) ? 'fish' : /meat/.test(g) ? 'meat' : 'other');

function measure(run) {
  const last = load(run.saves[run.saves.length - 1].file),
    st = last.state;
  run.scenario = last.scenario;
  run.cols = last.cols;
  run.rows = last.rows;
  run.lat = last.lat;
  run.endT = st.t;
  // the run's years as tools/sim.js counts them (the save's name); the save is taken a little into the next year's clock, and what
  // falls there counts in the last year
  run.endYear = run.saves[run.saves.length - 1].year;
  const yearOf = (t) => Math.min(run.endYear, yearOfT(t));
  const P = st.pawns,
    alive = P.filter((p) => p.alive);
  // timelines from the end save: births, deaths, marriages a year
  const Y = run.endYear,
    births = Array(Y + 1).fill(0),
    deaths = Array(Y + 1).fill(0),
    marriages = Array(Y + 1).fill(0);
  for (const p of P) {
    if (p.born >= 0 && yearOf(p.born) <= Y) births[yearOf(p.born)]++;
    if (p.died != null && yearOf(p.died) <= Y) deaths[yearOf(p.died)]++;
  }
  for (const u of st.unions)
    if (u.kind === 'marriage' && u.start >= 0 && yearOf(u.start) <= Y) marriages[yearOf(u.start)]++;
  run.births = births;
  run.deaths = deaths;
  run.marriages = marriages;
  // deaths by cause, and age at death
  run.causes = {};
  run.deathAges = [];
  const byId = new Map(P.map((p) => [p.id, p]));
  for (const e of st.record)
    if (e && e.kind === 'died') {
      const c = e.cause || e.text || 'unknown';
      run.causes[c] = (run.causes[c] || 0) + 1;
      const p = byId.get(e.pawn);
      if (p) run.deathAges.push((e.t - p.born) / YEAR);
    }
  // the people at the end: ages by sex, household sizes
  run.ages = alive.map((p) => ({ age: (st.t - p.born) / YEAR, sex: p.sex }));
  const hh = st.households.filter((h) => !h.dissolved && h.members.length);
  run.hhSizes = hh.map((h) => h.members.length);
  run.farmsPerVillage = st.villages.map((v) => v.farmsteads.length);
  run.fieldsPerFarm = st.farmsteads.filter((f) => f.household != null).map((f) => (f.fields || []).length);
  run.end = {
    pop: alive.length,
    households: hh.length,
    farms: st.farmsteads.filter((f) => f.household != null).length,
    villages: st.villages.length,
    born: births.reduce((a, b) => a + b, 0),
    died: deaths.reduce((a, b) => a + b, 0),
  };
  // snapshots over the saves: households, farms, villages, and what was eaten a year (households' yearly totals)
  run.snaps = [];
  run.food = new Map(); // year -> {group: rations}
  for (const s of run.saves) {
    const S = s === run.saves[run.saves.length - 1] ? st : load(s.file).state;
    run.snaps.push({
      year: s.year,
      households: S.households.filter((h) => !h.dissolved && h.members.length).length,
      farms: S.farmsteads.filter((f) => f.household != null).length,
      villages: S.villages.length,
    });
    for (const h of S.households)
      for (const r of h.totals || [])
        // what went into the pot or was eaten as it was: the cooked pot ('meals') itself is not a source
        if (EATEN.has(r.kind) && r.good !== 'meals' && r.n < 0 && r.year <= run.endYear) {
          const y = r.year;
          if (!run.food.has(y)) run.food.set(y, {});
          const g = foodOf(r.good),
            o = run.food.get(y);
          o[g] = (o[g] || 0) - r.n;
        }
  }
  // the end's map marks
  run.marks = {
    fields: st.farmsteads.flatMap((f) => (f.household != null ? (f.fields || []).map((x) => x.tile) : [])),
    meadows: st.farmsteads.flatMap((f) => (f.household != null ? (f.meadows || []).map((x) => x.tile) : [])),
    houses: st.farmsteads.filter((f) => f.household != null).map((f) => f.house),
    villages: st.villages.map((v) => ({ name: v.name, tile: v.center, farms: v.farmsteads.length })),
  };
  return run;
}

// ---------- the painted map ----------
function paint(run) {
  const D = drawing(VB);
  const it = D.generate(run.seed, { cols: run.cols, rows: run.rows, ...(run.lat != null ? { lat: run.lat } : {}) });
  let r;
  while (!(r = it.next()).done);
  const w = r.value,
    TEX = D.TEX,
    L = 1,
    lv = D.LV[L],
    k = TEX / lv.size; // texels a world unit at this level
  const full = createCanvas(Math.ceil(w.W * k), Math.ceil(w.H * k)),
    g = full.getContext('2d');
  const sea = createCanvas(w.CW, w.CH);
  D.water(w, sea.getContext('2d'));
  g.imageSmoothingEnabled = true;
  g.drawImage(sea, 0, 0, full.width, full.height);
  const Pt = D.paintOf(w);
  for (let cy = 0; cy * lv.size < w.H; cy++)
    for (let cx = 0; cx * lv.size < w.W; cx++) {
      const c = createCanvas(TEX, TEX),
        cg = c.getContext('2d'),
        img = cg.createImageData(TEX, TEX),
        job = VB['draw/bake'].bakeChunk(w, Pt, L, cx, cy, img);
      while (!job.next().done);
      cg.putImageData(img, 0, 0);
      g.drawImage(c, cx * TEX, cy * TEX);
    }
  // scale to the page's width, then draw the marks
  const s = MAPW / full.width,
    out = createCanvas(MAPW, Math.round(full.height * s)),
    o = out.getContext('2d');
  o.imageSmoothingEnabled = true;
  o.drawImage(full, 0, 0, out.width, out.height);
  const X = (t) => w.hx[t] * k * s,
    Yp = (t) => w.hy[t] * k * s,
    rad = Math.max(1.5, w.R * k * s * 0.9);
  const dot = (t, rr, fill) => {
    o.beginPath();
    o.arc(X(t), Yp(t), rr, 0, Math.PI * 2);
    o.fillStyle = fill;
    o.fill();
  };
  for (const t of run.marks.meadows) dot(t, rad, 'rgba(170,200,90,0.75)');
  for (const t of run.marks.fields) dot(t, rad, 'rgba(230,180,60,0.9)');
  for (const t of run.marks.houses) {
    dot(t, rad * 1.1 + 1.5, '#fff');
    dot(t, rad * 1.1, '#8a2b1c');
  }
  o.font = 'bold 15px sans-serif';
  o.textAlign = 'center';
  o.lineWidth = 4;
  o.strokeStyle = 'rgba(255,255,255,0.9)';
  o.fillStyle = '#222';
  for (const v of run.marks.villages) {
    const x = X(v.tile),
      y = Yp(v.tile) - rad * 3;
    o.strokeText(v.name, x, y);
    o.fillText(v.name, x, y);
  }
  return out.toBuffer('image/jpeg', 82).toString('base64');
}

// ---------- small SVG charts ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const median = (a) => {
  const b = a.filter((x) => x != null && !isNaN(x)).sort((x, y) => x - y);
  if (!b.length) return null;
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const fmt = (v) => (v == null ? '–' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en') : +v.toFixed(1) + '');
const niceMax = (m) => {
  if (m <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(m))),
    f = m / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const W = 340,
  H = 170,
  M = { l: 38, r: 10, t: 10, b: 24 };

// Lines: one gray line a seed, the median over the seeds in blue. series: [{seed, pts:[[x,y]]}]
function lines(series, { xmax, xlabel = 'year' } = {}) {
  const xs = series.flatMap((s) => s.pts.map((p) => p[0])),
    ys = series.flatMap((s) => s.pts.map((p) => p[1]));
  if (!xs.length) return '<p class="none">no data</p>';
  const x0 = Math.min(...xs, 1),
    x1 = xmax || Math.max(...xs),
    y1 = niceMax(Math.max(...ys));
  const X = (x) => M.l + ((x - x0) / Math.max(1, x1 - x0)) * (W - M.l - M.r),
    Y = (y) => H - M.b - (y / y1) * (H - M.t - M.b);
  const byX = new Map();
  for (const s of series) for (const [x, y] of s.pts) (byX.get(x) || byX.set(x, []).get(x)).push(y);
  const med = [...byX.entries()].sort((a, b) => a[0] - b[0]).map(([x, v]) => [x, median(v)]);
  const d = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
  let g = axes(x0, x1, y1, X, Y, xlabel);
  for (const s of series)
    g += `<path class="seed" data-seed="${s.seed}" d="${d(s.pts)}"><title>seed ${s.seed}</title></path>`;
  g += `<path class="med" d="${d(med)}"/>`;
  // hover data: the median and each seed's value at each x
  const hov = med.map(([x, m]) => ({
    x,
    X: +X(x).toFixed(1),
    m,
    s: series.map((s) => [s.seed, (s.pts.find((p) => p[0] === x) || [])[1]]),
  }));
  return `<svg viewBox="0 0 ${W} ${H}" class="chart lines" data-hover='${esc(JSON.stringify(hov))}'>${g}<line class="cross" y1="${M.t}" y2="${H - M.b}" x1="-9" x2="-9"/><rect class="hit" x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${H - M.t - M.b}"/></svg>`;
}
function axes(x0, x1, y1, X, Y, xlabel) {
  let g = '';
  for (const f of [0, 0.5, 1]) {
    const y = y1 * f;
    g += `<line class="grid" x1="${M.l}" x2="${W - M.r}" y1="${Y(y)}" y2="${Y(y)}"/><text class="ax" x="${M.l - 4}" y="${Y(y) + 3}" text-anchor="end">${fmt(y)}</text>`;
  }
  const step = Math.max(1, Math.ceil((x1 - x0) / 6));
  for (let x = x0; x <= x1; x += step)
    g += `<text class="ax" x="${X(x)}" y="${H - 8}" text-anchor="middle">${x}</text>`;
  g += `<text class="ax" x="${W - M.r}" y="${H - 8}" text-anchor="end">${xlabel}</text>`;
  return g;
}
// Bars: [{label, v, dots:[per-seed values]}]; horizontal, sorted as given
function hbars(rows, { unit = '' } = {}) {
  const max = niceMax(Math.max(...rows.map((r) => Math.max(r.v, ...(r.dots || [0])))));
  const rh = 22,
    h = rows.length * rh + 8,
    lw = 110,
    X = (v) => lw + (v / max) * (W - lw - 40);
  let g = '';
  rows.forEach((r, i) => {
    const y = 4 + i * rh;
    g += `<text class="lab" x="${lw - 6}" y="${y + 14}" text-anchor="end">${esc(r.label)}</text>`;
    g += `<rect class="bar" x="${lw}" y="${y + 4}" width="${Math.max(1, X(r.v) - lw)}" height="${rh - 8}" rx="3"><title>${esc(r.label)}: ${fmt(r.v)}${unit}</title></rect>`;
    for (const d of r.dots || []) g += `<circle class="dot" cx="${X(d)}" cy="${y + rh / 2}" r="2.2"/>`;
    g += `<text class="val" x="${X(Math.max(r.v, ...(r.dots || [0]))) + 5}" y="${y + 14}">${fmt(r.v)}${unit}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${h}" class="chart">${g}</svg>`;
}
// Histogram of values in bins of width bw from 0
function hist(vals, bw, { xlabel = '', max } = {}) {
  if (!vals.length) return '<p class="none">no data</p>';
  const top = max != null ? max : Math.max(...vals),
    n = Math.floor(top / bw) + 1,
    c = Array(n).fill(0);
  for (const v of vals) c[Math.min(n - 1, Math.floor(v / bw))]++;
  const y1 = niceMax(Math.max(...c)),
    X = (i) => M.l + (i / n) * (W - M.l - M.r),
    Y = (y) => H - M.b - (y / y1) * (H - M.t - M.b);
  let g = axes(0, 0, y1, X, Y, '');
  g = g.replace(/<text class="ax" x="[^"]*" y="[^"]*" text-anchor="middle">0<\/text>/, '');
  const bwPx = (W - M.l - M.r) / n;
  c.forEach((v, i) => {
    g += `<rect class="bar" x="${X(i) + 1}" y="${Y(v)}" width="${Math.max(1, bwPx - 2)}" height="${H - M.b - Y(v)}" rx="2"><title>${i * bw}–${(i + 1) * bw}: ${v}</title></rect>`;
  });
  const step = Math.ceil(n / 6);
  for (let i = 0; i <= n; i += step)
    g += `<text class="ax" x="${X(i)}" y="${H - 8}" text-anchor="middle">${i * bw}</text>`;
  g += `<text class="ax" x="${W - M.r}" y="${H - 8}" text-anchor="end">${esc(xlabel)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${g}</svg>`;
}
// Age pyramid: men left, women right, 5-year bands, all seeds pooled (per seed: divided by the number of seeds)
function pyramid(people, nSeeds) {
  const B = 5,
    n = 16,
    m = Array(n).fill(0),
    f = Array(n).fill(0);
  for (const p of people) (p.sex === 'm' ? m : f)[Math.min(n - 1, Math.floor(p.age / B))] += 1 / nSeeds;
  const mx = niceMax(Math.max(...m, ...f)),
    rh = 12,
    h = n * rh + 26,
    cx = W / 2,
    half = W / 2 - 34,
    X = (v) => (v / mx) * half;
  let g = '';
  for (let i = 0; i < n; i++) {
    const y = h - 22 - (i + 1) * rh;
    g += `<rect class="bar m" x="${cx - 14 - X(m[i])}" y="${y + 1}" width="${X(m[i])}" height="${rh - 2}" rx="2"><title>men ${i * B}–${i * B + B - 1}: ${fmt(m[i])}</title></rect>`;
    g += `<rect class="bar f" x="${cx + 14}" y="${y + 1}" width="${X(f[i])}" height="${rh - 2}" rx="2"><title>women ${i * B}–${i * B + B - 1}: ${fmt(f[i])}</title></rect>`;
    if (i % 2 === 0) g += `<text class="ax" x="${cx}" y="${y + rh - 2}" text-anchor="middle">${i * B}</text>`;
  }
  g += `<text class="ax" x="${cx - 14}" y="${h - 6}" text-anchor="end">♂ men</text><text class="ax" x="${cx + 14}" y="${h - 6}">women ♀</text>`;
  g += `<text class="ax" x="${cx - 14 - half}" y="${h - 6}">${fmt(mx)}</text><text class="ax" x="${cx + 14 + half}" y="${h - 6}" text-anchor="end">${fmt(mx)}</text>`;
  return `<svg viewBox="0 0 ${W} ${h}" class="chart">${g}</svg>`;
}
// Stacked 100% bars, one a year: [{year, parts:{group: v}}], groups in a fixed order
const FOODS = ['grain', 'milk & butter', 'meat', 'fish', 'gathered', 'other'];
function stacks(rows) {
  if (!rows.length) return '<p class="none">no data</p>';
  const rh = 22,
    lw = 44,
    h = rows.length * rh + 30;
  let g = '';
  rows.forEach((r, i) => {
    const tot = FOODS.reduce((a, k) => a + (r.parts[k] || 0), 0) || 1,
      y = 4 + i * rh;
    let x = lw;
    g += `<text class="lab" x="${lw - 6}" y="${y + 14}" text-anchor="end">y${r.year}</text>`;
    FOODS.forEach((k, j) => {
      const v = r.parts[k] || 0,
        wv = (v / tot) * (W - lw - 10);
      if (wv > 0.5)
        g += `<rect class="s${j}" x="${x}" y="${y + 3}" width="${Math.max(0.5, wv - 2)}" height="${rh - 6}" rx="2"><title>${k}: ${Math.round((100 * v) / tot)}%</title></rect>`;
      if (wv > 34)
        g += `<text class="in" x="${x + wv / 2 - 1}" y="${y + 15}" text-anchor="middle">${Math.round((100 * v) / tot)}%</text>`;
      x += wv;
    });
  });
  const key = FOODS.map((k, j) => `<span><i class="k s${j}"></i>${k}</span>`).join('');
  return `<svg viewBox="0 0 ${W} ${h - 24}" class="chart">${g}</svg><p class="legend foods">${key}</p>`;
}

// ---------- the page ----------
function page(runs, title) {
  const n = runs.length,
    r0 = runs[0];
  const endMed = (k) => median(runs.map((r) => r.end[k]));
  const range = (k) => [Math.min(...runs.map((r) => r.end[k])), Math.max(...runs.map((r) => r.end[k]))];
  const msAll = runs.map((r) => median(r.lines.map((l) => l.ms)));
  const tile = (icon, label, k) => {
    const [a, b] = range(k);
    return `<div class="tile"><div class="ic">${icon}</div><div class="big">${fmt(endMed(k))}</div><div class="lab">${label}</div><div class="rng">${a === b ? '' : fmt(a) + '–' + fmt(b)}</div></div>`;
  };
  const tiles =
    tile('👥', 'people', 'pop') +
    tile('🏠', 'households', 'households') +
    tile('🌾', 'farms', 'farms') +
    tile('🏘️', 'villages', 'villages') +
    tile('👶', 'born', 'born') +
    tile('✝️', 'died', 'died') +
    `<div class="tile"><div class="ic">⏱️</div><div class="big">${fmt(median(msAll))}</div><div class="lab">ms / day</div><div class="rng">${msAll.some((x) => x != null) ? fmt(Math.min(...msAll.filter((x) => x != null))) + '–' + fmt(Math.max(...msAll.filter((x) => x != null))) : ''}</div></div>`;
  const maps = runs
    .map(
      (r) =>
        `<figure class="map" id="seed-${r.seed}"><img loading="lazy" src="data:image/jpeg;base64,${r.img}" alt="seed ${r.seed}"><figcaption><b>seed ${r.seed}</b><span>👥 ${r.end.pop}</span><span>🌾 ${r.end.farms}</span><span>🏘️ ${r.end.villages}</span><span>✝️ ${r.end.died}</span></figcaption></figure>`,
    )
    .join('');
  const tl = (f) => runs.map((r) => ({ seed: r.seed, pts: f(r) }));
  const perYear = (k) => tl((r) => r[k].map((v, y) => [y, v]).filter((p) => p[0] >= 1));
  const snap = (k) => tl((r) => r.snaps.map((s) => [s.year, s[k]]));
  const causes = {};
  for (const r of runs) for (const [c, v] of Object.entries(r.causes)) (causes[c] = causes[c] || []).push(v);
  const causeRows = Object.entries(causes)
    .map(([c, v]) => ({ label: c, v: v.reduce((a, b) => a + b, 0) / n, dots: runs.map((r) => r.causes[c] || 0) }))
    .sort((a, b) => b.v - a.v);
  const foodYears = [...new Set(runs.flatMap((r) => [...r.food.keys()]))].sort((a, b) => a - b);
  const foodRows = foodYears.map((y) => {
    const parts = {};
    for (const r of runs) for (const [k, v] of Object.entries(r.food.get(y) || {})) parts[k] = (parts[k] || 0) + v;
    return { year: y, parts };
  });
  const card = (icon, title, svg, why) =>
    `<section class="card"><h3><span class="ic">${icon}</span>${title}</h3>${svg}${why ? `<details><summary>what is this?</summary><p>${why}</p></details>` : ''}</section>`;
  const all = (k) => runs.flatMap((r) => r[k]);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="claude:search" content="Statistics of generated island archipelagos from a village-building simulation: a painted map of each seed, summary tiles, timelines of people, births, deaths and weddings over the years, and distributions of ages, household sizes, causes of death and food eaten. A data report page that reads on a phone."><style>${CSS}</style></head><body><main class="viz-root">
<header><h1>${esc(title)}</h1><p class="sub">${esc(r0.scenario)} · ${r0.cols}×${r0.rows} map · ${n} seeds · ${r0.endYear} years</p></header>
<div class="tiles">${tiles}</div>
<p class="note">Big number: the middle seed at the end. Small: lowest–highest seed.</p>
<h2>🗺️ The archipelagos</h2>
<p class="legend"><i class="k f"></i>field <i class="k m"></i>meadow <i class="k h"></i>farmstead</p>
<div class="maps">${maps}</div>
<h2>📈 Over the years</h2>
<p class="note">Gray: one line a seed. <b class="medk">Blue</b>: the middle seed. Touch a chart to read a year.</p>
<div class="grid">
${card('👥', 'People', lines(tl((r) => r.lines.map((l) => [l.year, l.pop]))), 'Living people at the end of each year, from the run log.')}
${card('👶', 'Born a year', lines(perYear('births')), 'Children born in the archipelago in each year (arrivals from outside not counted).')}
${card('✝️', 'Died a year', lines(perYear('deaths')))}
${card('💍', 'Weddings a year', lines(perYear('marriages')))}
${card('🏠', 'Households', lines(snap('households')), 'Counted at each save only, so the line joins a few points.')}
${card('⏱️', 'Speed: ms a game day', lines(tl((r) => r.lines.map((l) => [l.year, l.ms]))), 'Milliseconds of computer time to play one game day, each year. The budget is 200.')}
</div>
<h2>📊 How it is spread</h2>
<div class="grid">
${card('🧓', 'Ages at the end', pyramid(all('ages'), n), 'People alive at the end, in 5-year age bands, averaged over the seeds.')}
${card('🏠', 'Household size', hist(all('hhSizes'), 1, { xlabel: 'people', max: 14 }), 'How many people live in each household at the end, all seeds together.')}
${card('✝️', 'Deaths by cause', hbars(causeRows), 'Bar: deaths a seed over the whole run (mean). Dots: each seed.')}
${card('⚰️', 'Age at death', hist(all('deathAges'), 5, { xlabel: 'years', max: 80 }), 'Everyone who died during the runs, by age.')}
${card('🥣', 'What was eaten', stacks(foodRows), 'Share of the food eaten by source (what went into the pot, and what was eaten as it was), all households of all seeds, for the years the saves keep (about three before each save).')}
${card('🌾', 'Fields a farm', hist(all('fieldsPerFarm'), 1, { xlabel: 'fields' }), 'Fields held by each farm at the end.')}
${card('🏘️', 'Farms a village', hist(all('farmsPerVillage'), 2, { xlabel: 'farms' }), 'Farmsteads in each village at the end.')}
</div>
<footer>Made by tools/stats.js from the runs' saves and logs.</footer>
</main><div id="tip"></div><script>${JS}</script></body></html>`;
}
const CSS = `
.viz-root{color-scheme:light;--surface-1:#fff;--bg:#f6f3ec;--text-primary:#191919;--text-secondary:#666;--grid:#e6e2d8;--med:#257de0;--seed:#b9b4aa;--bar:#257de0;--m:#257de0;--f:#f47230;
--s0:#f2a600;--s1:#00b894;--s2:#ec4647;--s3:#257de0;--s4:#008a17;--s5:#9c9c9c}
body{margin:0;background:#f6f3ec;font:15px/1.4 system-ui,sans-serif;color:#191919}
main{max-width:1100px;margin:0 auto;padding:12px}
h1{font-size:22px;margin:4px 0}h2{font-size:18px;margin:22px 0 6px}.sub,.note,.legend{color:var(--text-secondary);font-size:13px;margin:2px 0 8px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}
.tile{background:#fff;border-radius:12px;padding:8px;text-align:center;box-shadow:0 1px 2px #0001}
.tile .ic{font-size:22px}.tile .big{font-size:22px;font-weight:700}.tile .lab{font-size:12px;color:#666}.tile .rng{font-size:11px;color:#999;min-height:14px}
.maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.map{margin:0;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px #0001}
.map img{width:100%;display:block;cursor:zoom-in}.map.big{position:fixed;inset:0;z-index:9;overflow:auto;border-radius:0;background:#000d}.map.big img{width:auto;max-width:none;height:auto;min-width:100%}
figcaption{display:flex;gap:10px;padding:6px 10px;font-size:14px;flex-wrap:wrap;background:#fff}
.legend .k{display:inline-block;width:10px;height:10px;border-radius:5px;margin:0 3px 0 8px;vertical-align:-1px}.foods span{white-space:nowrap;margin-right:4px}.k.s0{background:var(--s0)}.k.s1{background:var(--s1)}.k.s2{background:var(--s2)}.k.s3{background:var(--s3)}.k.s4{background:var(--s4)}.k.s5{background:var(--s5)}.k.f{background:#e6b43c}.k.m{background:#aac85a}.k.h{background:#8a2b1c}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
.card{background:#fff;border-radius:12px;padding:8px 10px;box-shadow:0 1px 2px #0001}
.card h3{font-size:15px;margin:2px 0 4px}.card h3 .ic{margin-right:6px}
details{font-size:13px;color:#555}summary{cursor:pointer;color:#888}
.chart{width:100%;height:auto;display:block;font-size:10px}
.chart .grid{stroke:var(--grid);stroke-width:1}.chart .ax{fill:#777}.chart .lab{fill:#333;font-size:11px}.chart .val{fill:#333;font-size:11px}.chart .in{fill:#fff;font-size:10px;font-weight:600}
.chart .seed{fill:none;stroke:var(--seed);stroke-width:1.2}.chart .seed.on{stroke:#333;stroke-width:2}.chart .med{fill:none;stroke:var(--med);stroke-width:2.5}
.chart .bar{fill:var(--bar)}.chart .bar.f{fill:var(--f)}.chart .dot{fill:#191919;stroke:#fff;stroke-width:1}
.chart .cross{stroke:#999;stroke-dasharray:2 2}.chart .hit{fill:transparent}
.s0{fill:var(--s0)}.s1{fill:var(--s1)}.s2{fill:var(--s2)}.s3{fill:var(--s3)}.s4{fill:var(--s4)}.s5{fill:var(--s5)}
.medk{color:var(--med)}.none{color:#999}
#tip{position:fixed;pointer-events:none;background:#222e;color:#fff;font-size:12px;padding:5px 7px;border-radius:6px;display:none;z-index:10;white-space:pre}
footer{color:#999;font-size:12px;margin:20px 0}`;
const JS = `
const tip=document.getElementById('tip');
document.querySelectorAll('svg.lines').forEach(svg=>{
  const H=JSON.parse(svg.dataset.hover),cross=svg.querySelector('.cross');
  const show=ev=>{const pt=svg.createSVGPoint();const e=ev.touches?ev.touches[0]:ev;pt.x=e.clientX;pt.y=e.clientY;
    const p=pt.matrixTransform(svg.getScreenCTM().inverse());let b=H[0];for(const h of H)if(Math.abs(h.X-p.x)<Math.abs(b.X-p.x))b=h;
    cross.setAttribute('x1',b.X);cross.setAttribute('x2',b.X);
    const f=v=>v==null?'–':(Math.abs(v)>=100?Math.round(v):Math.round(v*10)/10);
    tip.textContent='year '+b.x+'   middle '+f(b.m)+'\\n'+b.s.map(s=>'seed '+s[0]+': '+f(s[1])).join('\\n');
    tip.style.display='block';tip.style.left=Math.min(innerWidth-150,e.clientX+12)+'px';tip.style.top=Math.max(4,e.clientY-40)+'px';};
  svg.addEventListener('mousemove',show);svg.addEventListener('touchstart',show,{passive:true});svg.addEventListener('touchmove',show,{passive:true});
  svg.addEventListener('mouseleave',()=>{tip.style.display='none';cross.setAttribute('x1',-9);cross.setAttribute('x2',-9);});
});
document.addEventListener('touchstart',e=>{if(!e.target.closest('svg.lines'))tip.style.display='none'},{passive:true});
document.querySelectorAll('.map img').forEach(i=>i.addEventListener('click',()=>i.parentNode.classList.toggle('big')));`;

// ---------- main ----------
const runs = readRuns();
if (!runs.length) {
  console.error(`no seed-N-yK.json.gz saves in ${DIR}`);
  process.exit(1);
}
for (const r of runs) {
  measure(r);
  r.img = paint(r);
  console.log(`seed ${r.seed}: ${r.saves.length} saves, to year ${r.endYear}, ${r.end.pop} people`);
}
const title = opt('title', 'Archipelago statistics');
fs.writeFileSync(OUT, page(runs, title));
console.log(`wrote ${OUT} (${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB)`);
