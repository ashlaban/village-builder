// The archipelago statistics page: a set of runs (one run a seed) described with a painted map of each archipelago, distributions across
// the seeds and timelines over the years. Reads saves and run logs; the probe years (below) are the only simulation it starts.
// usage: node tools/stats.js --runs DIR [--out OUTDIR] [--title TEXT] [--source TEXT] [--width PX] [--jobs N] [--no-probe]
//   --source: where the runs came from, printed at the page's foot (e.g. the workflow run)
//   --link TEXT=HREF (repeatable): links to the other run sets' pages, shown under the title
//   DIR holds, per seed N: seed-N-yK.json.gz saves (tools/sim.js --save; any years, the latest is the run's end), and optionally
//   seed-N-years.json ([{year, pop, msPerDay}], or {rows: that}) or seed-N*.log / seed-N*.txt holding tools/sim.js's per-year lines (year pop ... ms/day).
//   The probe year: from each save, one more year is run twice, with tools/sim.js --report accounts (the year's food, people and spread,
//   tools/accounts.js) and --report hours --every hour (the pawns' hours by job kind, tools/hours.js); their JSON is kept beside the save
//   as seed-N-yK-accounts.json and seed-N-yK-hours.json and read from there on the next call. N at a time (--jobs, default the cores);
//   --no-probe leaves out what they measure. A populous medium save of year 15 takes about a minute.
//   Writes OUTDIR/index.html and OUTDIR/seed-N.jpg (default OUTDIR: DIR/stats). The maps are painted by the game's own painter
//   (draw/bake level 1, a third of full size, with the rivers and worn paths of the end save), with the end save's fields, meadows,
//   farmsteads, the villages' land (st.owner) and their names drawn over them; --width sets the map's width in pixels (1000).
// The committed page is docs/stats/ (linked from the main menu as Stats), made from the run set its header names.
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path'),
  zlib = require('zlib'),
  os = require('os'),
  { spawn } = require('child_process');
const root = path.join(__dirname, '..');
const VB = require(path.join(root, 'src', 'load.js'));
const { createCanvas } = require(path.join(root, 'node_modules', '@napi-rs', 'canvas'));
const { drawing } = require(path.join(root, 'tools', 'samepixels.js'));
const C = require('./lib/stats-charts.js');
const { esc, median, fmt } = C;

const opt = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i < 0 ? d : process.argv[i + 1];
};
const DIR = path.resolve(opt('runs', '.')),
  OUT = path.resolve(opt('out', path.join(DIR, 'stats'))),
  MAPW = +opt('width', 1000),
  JOBS = +opt('jobs', os.cpus().length),
  PROBE = !process.argv.includes('--no-probe');
const YEAR = VB.sim.YEAR;

const links = () =>
  process.argv
    .map((a, i) => (a === '--link' ? process.argv[i + 1] : null))
    .filter(Boolean)
    .map((l) => ({ text: l.slice(0, l.indexOf('=')), href: l.slice(l.indexOf('=') + 1) }));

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
  if (j) {
    const d = JSON.parse(fs.readFileSync(path.join(DIR, j), 'utf8'));
    return (Array.isArray(d) ? d : d.rows).map((x) => ({
      year: x.year,
      pop: x.pop,
      ms: x.msPerDay,
    }));
  }
  const out = new Map();
  for (const f of files.filter((f) => f.startsWith(`seed-${seed}-`) && /\.(log|txt)$/.test(f)))
    for (const l of fs.readFileSync(path.join(DIR, f), 'utf8').split('\n')) {
      const m = /^\s*(\d+)\s+(\d+)\s+\d+\s.*\s([\d.]+)\s*$/.exec(l);
      if (m) out.set(+m[1], { year: +m[1], pop: +m[2], ms: +m[3] });
    }
  return [...out.values()].sort((a, b) => a.year - b.year);
}
const load = (file) => JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));

// ---------- the probe years ----------
const probeFile = (save, report) => save.file.replace(/\.json\.gz$/, `-${report}.json`);
const PROBES = [
  ['accounts', []],
  ['hours', ['--every', 'hour']],
];
async function probeAll(runs) {
  const todo = [];
  for (const r of runs)
    for (const s of r.saves)
      for (const [report, extra] of PROBES)
        if (!fs.existsSync(probeFile(s, report)))
          todo.push({
            out: probeFile(s, report),
            args: ['--load', s.file, '--years', '1', '--report', report, ...extra, '--json'],
          });
  if (todo.length) console.log(`probe years: ${todo.length} runs, ${JOBS} at a time`);
  const one = ({ out, args }) =>
    new Promise((ok) => {
      const p = spawn(process.execPath, [path.join(__dirname, 'sim.js'), ...args], {
          stdio: ['ignore', 'pipe', 'ignore'],
        }),
        chunks = [];
      p.stdout.on('data', (d) => chunks.push(d));
      p.on('close', (code) => {
        const text = Buffer.concat(chunks).toString();
        if (code === 0) fs.writeFileSync(out, text);
        else console.log(`  failed (${code}): ${path.basename(out)}`);
        ok();
      });
    });
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(JOBS, todo.length) }, async () => {
      while (i < todo.length) await one(todo[i++]);
    }),
  );
}
const readProbe = (save, report) => {
  const f = probeFile(save, report);
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

// ---------- what a run is made of ----------
function measure(run) {
  const lastSave = run.saves[run.saves.length - 1],
    last = load(lastSave.file),
    st = last.state;
  Object.assign(run, { scenario: last.scenario, cols: last.cols, rows: last.rows, lat: last.lat, endT: st.t });
  // the run's years: a year is YEAR hours from the run's start (t0, the save's clock less its years; scenarios start in winter II,
  // part-way into the clock's first year), so year 1 and the last are whole; before the start is year 0, which no timeline shows
  run.endYear = lastSave.year;
  const Y = run.endYear,
    t0 = st.t - Y * YEAR,
    yearOf = (t) => Math.max(0, Math.min(Y, Math.floor((t - t0) / YEAR) + 1)),
    // a folded count is kept by the clock's year (Math.floor(t / YEAR)): it goes to the run's year that holds most of it
    foldedYear = (c) => Math.max(0, Math.min(Y, Math.floor(c - t0 / YEAR + 0.5) + 1)),
    perYear = () => Array(Y + 1).fill(0);
  const P = st.pawns.filter((p) => p && p.id != null),
    alive = P.filter((p) => p.alive);
  run.births = perYear();
  run.deaths = perYear();
  run.marriages = perYear();
  for (const p of P) {
    if (p.born >= t0) run.births[yearOf(p.born)]++;
    if (p.died != null && p.died >= t0) run.deaths[yearOf(p.died)]++;
  }
  for (const u of st.unions) if (u.kind === 'marriage' && u.start >= t0) run.marriages[yearOf(u.start)]++;
  // deaths by cause and age; trade and gifts a year (the record and its folded years)
  run.causes = {};
  run.deathAges = [];
  run.swaps = perYear();
  run.gifts = perYear();
  const byId = new Map(P.map((p) => [p.id, p]));
  for (const e of st.record) {
    if (!e || typeof e !== 'object') continue;
    if (e.kind === 'died') {
      const c = e.cause || e.text || 'unknown';
      run.causes[c] = (run.causes[c] || 0) + 1;
      const p = byId.get(e.pawn);
      if (p) run.deathAges.push((e.t - p.born) / YEAR);
    } else if (e.kind === 'swap' && e.t >= t0) run.swaps[yearOf(e.t)]++;
    else if (e.kind === 'gift' && e.t >= t0) run.gifts[yearOf(e.t)]++;
  }
  for (const r of st.recordYears || []) {
    const y = foldedYear(r.year);
    if (r.kind === 'swap') run.swaps[y] += r.tally;
    else if (r.kind === 'gift') run.gifts[y] += r.tally;
  }
  // the people and households at the end
  run.ages = alive.map((p) => ({ age: (st.t - p.born) / YEAR, sex: p.sex }));
  const hh = st.households.filter((h) => !h.dissolved && h.members.length);
  run.hhSizes = hh.map((h) => h.members.length);
  run.farmsPerVillage = st.villages.map((v) => v.farmsteads.length);
  run.fieldsPerFarm = st.farmsteads.filter((f) => f.household != null).map((f) => (f.fields || []).length);
  run.headsPerHousehold = hh.map((h) => herdOf(st, h.id).all);
  run.grainPerPerson = hh.map((h) => Object.values(h.grain || {}).reduce((a, b) => a + b, 0) / h.members.length);
  run.end = {
    pop: alive.length,
    households: hh.length,
    farms: st.farmsteads.filter((f) => f.household != null).length,
    villages: st.villages.length,
    born: run.births.reduce((a, b) => a + b, 0),
    died: run.deaths.reduce((a, b) => a + b, 0),
  };
  snapshots(run, st);
  run.marks = marks(st);
  return run;
}
// Herd heads of household id (or of all, id null): cattle by their heads, sheep by ewes, rams and lambs
function herdOf(st, id) {
  const o = { cattle: 0, sheep: 0, all: 0 };
  for (const h of st.herds) {
    if (!h || !h.species || (id != null && h.household !== id)) continue;
    const n = h.species === 'cattle' ? (h.head || []).length : (h.ewes || 0) + (h.rams || 0) + (h.lambs || 0);
    o[h.species] = (o[h.species] || 0) + n;
    o.all += n;
  }
  return o;
}
// What each save holds (households, farms, villages, herds, people by village), and its probe year (food, spread, jobs)
function snapshots(run, endSt) {
  run.snaps = [];
  run.villagePeople = new Map(); // village name -> [{year, n}]
  for (const s of run.saves) {
    const S = s === run.saves[run.saves.length - 1] ? endSt : load(s.file).state,
      herds = herdOf(S, null);
    const snap = {
      year: s.year,
      households: S.households.filter((h) => !h.dissolved && h.members.length).length,
      farms: S.farmsteads.filter((f) => f.household != null).length,
      villages: S.villages.length,
      cattle: herds.cattle,
      sheep: herds.sheep,
    };
    const byV = new Map();
    for (const p of S.pawns) {
      if (!p || !p.alive || p.household == null) continue;
      const h = S.households[p.household],
        f = h && h.farmstead != null ? S.farmsteads[h.farmstead] : null,
        v = f && f.village != null ? S.villages[f.village] : null;
      if (v) byV.set(v.name, (byV.get(v.name) || 0) + 1);
    }
    for (const v of S.villages) {
      if (!run.villagePeople.has(v.name)) run.villagePeople.set(v.name, []);
      run.villagePeople.get(v.name).push({ year: s.year, n: byV.get(v.name) || 0 });
    }
    if (PROBE) probeOf(snap, readProbe(s, 'accounts'), readProbe(s, 'hours'));
    run.snaps.push(snap);
  }
}
function probeOf(snap, acc, hours) {
  const y = acc && acc.years && acc.years[acc.years.length - 1];
  if (y) {
    const p = y.food.all.lines.produced,
      grain = Object.values(p.grain || {}).reduce((a, b) => a + b, 0) - (y.food.all.lines.out.seed || 0);
    snap.food = {
      grain: Math.max(0, grain),
      milk: p.milk || 0,
      meat: p.meat || 0,
      fish: p.fish || 0,
      gathered: p.gathered || 0,
    };
    snap.spread = y.spread;
    snap.people = y.people;
    snap.overNeed = y.spread && y.spread.foodOverNeed;
  }
  if (hours && hours.groups) {
    const k = {};
    for (const g of hours.groups) for (const h of g.hours) k[h.kind] = (k[h.kind] || 0) + h.total * g.households;
    snap.jobs = k;
  }
}
function marks(st) {
  const live = st.farmsteads.filter((f) => f.household != null);
  // the villages' land: a tile's user (st.owner: n > 0 household n - 1, n < 0 village -n - 1) taken to its village
  const owner = decode(st.owner),
    land = new Map();
  if (owner)
    for (let t = 0; t < owner.length; t++) {
      const n = owner[t];
      if (!n) continue;
      let v = null;
      if (n < 0) v = -n - 1;
      else {
        const h = st.households[n - 1],
          f = h && h.farmstead != null ? st.farmsteads[h.farmstead] : null;
        v = f ? f.village : null;
      }
      if (v == null) continue;
      if (!land.has(v)) land.set(v, []);
      land.get(v).push(t);
    }
  return {
    fields: live.flatMap((f) => (f.fields || []).map((x) => x.tile)),
    meadows: live.flatMap((f) => (f.meadows || []).map((x) => x.tile)),
    houses: live.map((f) => f.house),
    villages: st.villages.map((v) => ({ id: v.id, name: v.name, tile: v.center })),
    land,
  };
}
// A typed array as tools/sim.js saves it ({$ta, b64}), or a plain array
function decode(a) {
  if (!a) return null;
  if (Array.isArray(a)) return a;
  if (a.$ta && a.b64) {
    const b = Buffer.from(a.b64, 'base64'),
      T = globalThis[a.$ta];
    return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT);
  }
  return null;
}

// ---------- the painted map ----------
function paint(run) {
  const D = drawing(VB);
  const it = D.generate(run.seed, { cols: run.cols, rows: run.rows, ...(run.lat != null ? { lat: run.lat } : {}) });
  let r;
  while (!(r = it.next()).done);
  const w = r.value;
  VB.sim.load(w, load(run.saves[run.saves.length - 1].file)); // the save's world: its worn paths
  const TEX = D.TEX,
    L = 1,
    lv = D.LV[L],
    k = TEX / lv.size; // texels a world unit at this level
  const full = createCanvas(Math.ceil(w.W * k), Math.ceil(w.H * k)),
    g = full.getContext('2d');
  const sea = createCanvas(w.CW, w.CH);
  D.water(w, sea.getContext('2d'));
  g.imageSmoothingEnabled = true;
  g.drawImage(sea, 0, 0, full.width, full.height);
  const Pt = D.paintOf(w),
    rivers = VB['draw/rivers'].drawChunk,
    paths = VB['draw/paths'].drawChunk;
  for (let cy = 0; cy * lv.size < w.H; cy++)
    for (let cx = 0; cx * lv.size < w.W; cx++) {
      const c = createCanvas(TEX, TEX),
        cg = c.getContext('2d'),
        img = cg.createImageData(TEX, TEX),
        job = VB['draw/bake'].bakeChunk(w, Pt, L, cx, cy, img);
      while (!job.next().done);
      cg.putImageData(img, 0, 0);
      rivers(w, cg, lv, cx, cy, false);
      paths(w, cg, lv, cx, cy, L);
      g.drawImage(c, cx * TEX, cy * TEX);
    }
  const s = MAPW / full.width,
    out = createCanvas(MAPW, Math.round(full.height * s)),
    o = out.getContext('2d');
  o.imageSmoothingEnabled = true;
  o.drawImage(full, 0, 0, out.width, out.height);
  drawMarks(
    o,
    run.marks,
    (t) => w.hx[t] * k * s,
    (t) => w.hy[t] * k * s,
    Math.max(1.5, w.R * k * s * 0.95),
    out,
  );
  return out.toBuffer('image/jpeg', 84);
}
function drawMarks(o, M, X, Y, rad, out) {
  const dot = (ctx, t, rr, fill) => {
    ctx.beginPath();
    ctx.arc(X(t), Y(t), rr, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  // each village's land: a light wash and its outline (a wider disc a tile, less the disc itself, leaves the edge of their union)
  for (const [, tiles] of M.land) {
    const c = createCanvas(out.width, out.height),
      cg = c.getContext('2d');
    for (const t of tiles) dot(cg, t, rad * 1.25 + 1.6, 'rgba(255,255,255,0.95)');
    cg.globalCompositeOperation = 'destination-out';
    for (const t of tiles) dot(cg, t, rad * 1.25, '#000');
    cg.globalCompositeOperation = 'source-over';
    for (const t of tiles) dot(cg, t, rad * 1.25, 'rgba(255,250,230,0.16)');
    o.drawImage(c, 0, 0);
  }
  for (const t of M.meadows) dot(o, t, rad * 0.8, 'rgba(170,200,90,0.8)');
  for (const t of M.fields) dot(o, t, rad * 0.8, 'rgba(230,180,60,0.95)');
  for (const t of M.houses) {
    dot(o, t, rad + 1.5, '#fff');
    dot(o, t, rad, '#8a2b1c');
  }
  o.font = 'bold 14px sans-serif';
  o.textAlign = 'center';
  o.lineWidth = 4;
  o.strokeStyle = 'rgba(255,255,255,0.9)';
  o.fillStyle = '#222';
  for (const v of M.villages) {
    const x = X(v.tile),
      y = Y(v.tile) - rad * 3;
    o.strokeText(v.name, x, y);
    o.fillText(v.name, x, y);
  }
}

if (require.main === module) {
  const { page } = require('./lib/stats-page.js');
  (async () => {
    const runs = readRuns();
    if (!runs.length) {
      console.error(`no seed-N-yK.json.gz saves in ${DIR}`);
      process.exit(1);
    }
    if (PROBE) await probeAll(runs);
    fs.mkdirSync(OUT, { recursive: true });
    for (const r of runs) {
      measure(r);
      fs.writeFileSync(path.join(OUT, `seed-${r.seed}.jpg`), paint(r));
      r.img = `seed-${r.seed}.jpg`;
      console.log(`seed ${r.seed}: ${r.saves.length} saves, to year ${r.endYear}, ${r.end.pop} people`);
    }
    const title = opt('title', 'Archipelago statistics');
    fs.writeFileSync(path.join(OUT, 'index.html'), page(runs, title, opt('source', ''), links()));
    console.log(`wrote ${OUT}/index.html`);
  })();
}
