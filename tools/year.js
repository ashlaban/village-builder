// usage: node tools/year.js [--roots DIR,DIR] [--seeds 3,7,11,42] [--years 30] [--scenario populous] [--map small] [--jobs N]
//        [--out FILE] [--load FILE] [--json]
// The household year's wrap-up measure (VB-108; slice 3, arch `year`): runs a scenario at each seed on one or more copies of the game
// (`--roots`: directories holding a src/load.js, default this one; give an older checkout's worktree to compare before and after), one
// child process a run, N at a time (default the cores), and samples outside the simulation (Sim.advance an hour at a time and reads of
// st; nothing written to st). Years from 3 on are counted (the start settled). Printed, a root at a time:
//   - idle share by season: of the working pawns' work hours (7 and over, not a child; tools/idle.js countHour), the share idle
//   - fields sown (sowingWatch, below): sowings a farm-year; on time, the sowings in their crop's window over those and the sowings
//     missed (begun, and not all sown on its window's last day); the outcome of each sowing: reaped, or lost (to the frost, left standing, or
//     given up), as shares of the sowings with an outcome
//   - crops lost to frost: the record's `frost` events a year that name a farm's crops (its fields or stooks), apart from those of a
//     load left lying (sim/lying, 'A load ...'), reported as loads lost a year
//   - hungry household-days: a household-year's days hungry (household.hungryDays), the mean and the worst household-year
//   - wood and hay run out: household-days with an empty woodpile (household.goods.wood <= 0) and, of households that held hay that year,
//     winter household-days with none (household.goods.hay <= 0)
//   - projects taken and finished by kind (what): a household's project plans (st.plans.projects.household) seen opening, and of
//     those, finished (removed while on its last step at the day before) or dropped (removed earlier; registering a planDropped
//     subscriber after load is refused, so a plan dropped on its last step counts as finished); none before slice 3
//   - each of these by the head's skill in thirds (sim/seasonal headSkill at the year's start; tertiles over the run's household-years);
//     one group, "all", where the copy has no head's skill
//   --roots LIST  the copies to run (comma-separated directories; each needs its node_modules); labels are the directories' names
//   --out FILE    writes the runs as JSON; --load FILE prints the report from such a file, running nothing; --json the report as JSON
require('./help.js')(__filename);
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  { fork } = require('child_process');
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const MAPS = { tiny: [120, 85], small: [180, 130], medium: [280, 200], large: [380, 270] };
const FROM_YEAR = 3;

// The fields' sowings (VB-108), watched once a game day from outside (reads only): a sowing is a field's `sown` changing to a day, counted
// in the year it was sown, in its crop's window or not (sim/crops CROPS[crop].sow; before the crops arch, the spring window
// ECON.sowWindow); its outcome the field's `reaped` set after it, or `sown` cleared without it (lost: to the frost, left standing, or given
// up). A field begun (its patches) and not all sown on its crop's window's last day is a sowing missed in part. Read by tests/lib/bands.js as here.
function sowingWatch(VB, st) {
  const Sim = VB.sim,
    DAY = VB['sim/rules'].DAY,
    CROPS = VB['sim/crops'] ? VB['sim/crops'].CROPS : null;
  const win = (fd) => {
    if (CROPS && fd.crop && CROPS[fd.crop] && CROPS[fd.crop].sow) {
      const [s, a, b] = CROPS[fd.crop].sow;
      return { s, a, b };
    }
    const w = (st.ECON && st.ECON.sowWindow) || [0, 9];
    return { s: 0, a: w[0], b: w[1] };
  };
  const seen = new Map(),
    sowings = [],
    missed = [];
  function day(year) {
    const c = Sim.cal(st.t - 1); // the day just ended
    for (const id of st.liveHouseholds) {
      const f = st.farmsteads[st.households[id].farmstead];
      if (!f || !f.fields) continue;
      for (const fd of f.fields) {
        const key = `${f.id}.${fd.id}`,
          was = seen.get(key),
          on = fd.sown !== null && fd.sown !== undefined;
        if (was && was.out === null) {
          if (fd.reaped !== null && fd.reaped !== undefined && fd.reaped >= was.sown) was.out = 'reaped';
          else if (!on || fd.sown !== was.sown) was.out = 'lost';
          if (was.out) was.outYear = year;
        }
        if (on && (!was || was.sown !== fd.sown)) {
          const w = win(fd),
            cs = Sim.cal(fd.sown * DAY);
          const rec = {
            sown: fd.sown,
            out: null,
            hh: id,
            year,
            crop: fd.crop || 'grain',
            inWin: cs.season === w.s && cs.sday >= w.a && cs.sday <= w.b,
          };
          seen.set(key, rec);
          sowings.push(rec);
        } else if (fd.patches && !on) {
          const w = win(fd);
          if (c.season === w.s && c.sday === w.b) missed.push({ hh: id, year, crop: fd.crop || 'grain' });
        }
      }
    }
  }
  // the tallies of year y: sowings made in it (in their window or not) and missed, and the outcomes settled in it
  function tally(y) {
    const t = { sown: 0, inWin: 0, missed: 0, reaped: 0, lost: 0 };
    for (const w of sowings) {
      if (w.year === y) {
        t.sown++;
        if (w.inWin) t.inWin++;
      }
      if (w.out && w.outYear === y) t[w.out]++;
    }
    for (const m of missed) if (m.year === y) t.missed++;
    return t;
  }
  return { day, tally, sowings, missed };
}

// ---- one run, in a child: {root, scenario, map, seed, years} -> rows ----
function run({ root, scenario, map, seed, years }) {
  const VB = require(path.join(root, 'src/load.js')),
    G = VB.gen,
    Sim = VB.sim;
  const rules = VB['sim/rules'],
    DAY = rules.DAY || 24,
    SEASON_DAYS = rules.SEASON_DAYS || 12;
  const CROPS = VB['sim/crops'] ? VB['sim/crops'].CROPS : null,
    headSkill = VB['sim/seasonal'] && VB['sim/seasonal'].headSkill;
  const it = G.generate(seed, { cols: MAPS[map][0], rows: MAPS[map][1] });
  let r;
  while (!(r = it.next()).done);
  const st = Sim.seed(r.value, seed, scenario);
  const watch = sowingWatch(VB, st),
    sowings = watch.sowings;
  const projectsMap = () => (st.plans && st.plans.projects && st.plans.projects.household) || null;
  const idle = { spring: [0, 0], summer: [0, 0], autumn: [0, 0], winter: [0, 0] }; // [idle, all] pawn-hours (only years counted)
  const open = new Map(); // project id -> {what, hh}
  let year = 0,
    hhYear = new Map(),
    loadsFrost = 0,
    frost = 0,
    frostYear = 0,
    rows = [],
    projects = {};
  const bumpP = (what, k) => {
    const p = (projects[what] ||= { taken: 0, finished: 0, dropped: 0 });
    p[k]++;
  };
  const startYear = () => {
    hhYear = new Map();
    for (const id of st.liveHouseholds) {
      const hh = st.households[id];
      hhYear.set(id, {
        start: hh.hungryDays || 0,
        skill: headSkill ? headSkill(st, id) : null,
        noWood: 0,
        noHay: 0,
        hadHay: false,
        taken: 0,
        finished: 0,
      });
    }
    frostYear = 0;
    loadsFrost = 0;
  };
  const daily = (c) => {
    for (const id of st.liveHouseholds) {
      const hh = st.households[id],
        f = st.farmsteads[hh.farmstead],
        H = hhYear.get(id);
      if (H) {
        if (!((hh.goods.wood || 0) > 0)) H.noWood++;
        if ((hh.goods.hay || 0) > 0) H.hadHay = true;
        else if (c.season === 3 && H.hadHay) H.noHay++;
      }
    }
    watch.day(year);
    // projects
    const P = projectsMap();
    if (P) {
      const live = new Set();
      for (const [hid, plans] of P)
        for (const plan of plans) {
          live.add(plan.id);
          const o = open.get(plan.id);
          if (o) o.last = plan.open >= plan.steps.length - 1;
          else {
            open.set(plan.id, { what: plan.what, hh: hid, last: plan.open >= plan.steps.length - 1 });
            if (year >= FROM_YEAR) {
              bumpP(plan.what, 'taken');
              const H = hhYear.get(hid);
              if (H) H.taken++;
            }
          }
        }
      for (const [id, o] of open)
        if (!live.has(id)) {
          if (year >= FROM_YEAR) {
            const k = o.last ? 'finished' : 'dropped';
            bumpP(o.what, k);
            const H = hhYear.get(o.hh);
            if (H && k === 'finished') H.finished++;
          }
          open.delete(id);
        }
    }
  };
  const endYear = () => {
    for (const [id, H] of hhYear) {
      const hh = st.households[id];
      if (!hh || hh.dissolved || !st.liveHouseholds.includes(id)) continue; // lived through the whole year
      rows.push({
        year,
        hh: id,
        hungry: (hh.hungryDays || 0) - H.start,
        skill: H.skill,
        noWood: H.noWood,
        noHay: H.noHay,
        hadHay: H.hadHay,
        taken: H.taken,
        finished: H.finished,
      });
    }
  };
  const [W0, W1] = Sim.WORK || rules.WORK || [6, 18];
  const t0 = Date.now(),
    recLen = () => st.record.length;
  let seenRec = recLen();
  for (year = 1; year <= years; year++) {
    startYear();
    for (let d = 0; d < SEASON_DAYS * 4; d++) {
      for (let h = 0; h < DAY; h++) {
        Sim.advance(st, 1);
        const c = Sim.cal(st.t),
          hr = st.t % DAY;
        if (year >= FROM_YEAR && hr >= W0 && hr < W1) {
          const s = idle[SEASONS[c.season]];
          for (const a of st.agents) {
            const p = st.pawns[a.id];
            if (!p.alive || Sim.age(st, p) < 7 || p.role === 'child') continue;
            s[1]++;
            if (!a.job) s[0]++;
          }
        }
      }
      for (let i = seenRec; i < st.record.length; i++)
        if (st.record[i] && st.record[i].kind === 'frost') {
          if (/^A load/.test(st.record[i].text || '')) loadsFrost++;
          else frostYear++;
        }
      seenRec = recLen();
      daily(Sim.cal(st.t));
    }
    endYear();
    if (year >= FROM_YEAR) frost += frostYear;
    if (process.env.YEAR_PROGRESS)
      console.error(`${path.basename(root)} seed ${seed}: year ${year}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    if (year >= FROM_YEAR)
      rows.push({ year, loads: loadsFrost, frost: frostYear, pop: st.pawns.filter((p) => p.alive).length });
  }
  // each household-year's sowings and their outcomes (a sowing still standing at the run's end has none: counted sown, not reaped or lost)
  const byHy = new Map(rows.filter((r) => r.hh !== undefined).map((r) => [`${r.hh}.${r.year}`, r]));
  for (const r of byHy.values()) Object.assign(r, { sown: 0, inWin: 0, reaped: 0, lost: 0, open: 0, missed: 0 });
  for (const w of watch.missed) {
    const r = byHy.get(`${w.hh}.${w.year}`);
    if (r) r.missed++;
  }
  for (const w of sowings) {
    const r = byHy.get(`${w.hh}.${w.year}`);
    if (!r) continue;
    r.sown++;
    if (w.inWin) r.inWin++;
    if (w.out === 'reaped') r.reaped++;
    else if (w.out === 'lost') r.lost++;
    else r.open++;
  }
  const crops = {};
  for (const w of sowings)
    if (w.year >= FROM_YEAR) {
      const k = (crops[w.crop] ||= { sown: 0, inWin: 0, reaped: 0, lost: 0 });
      k.sown++;
      if (w.inWin) k.inWin++;
      if (w.out) k[w.out]++;
    }
  return {
    root: path.basename(root),
    scenario,
    map,
    seed,
    years,
    idle,
    projects,
    crops,
    rows,
    secs: (Date.now() - t0) / 1000,
  };
}

if (require.main === module) {
  if (process.argv[2] === '--child')
    process.on('message', (job) => {
      process.send(run(job), () => process.exit(0));
    }); // exit once the result is sent
  else main();
}

function main() {
  const arg = (k, d) => {
    const i = process.argv.indexOf(`--${k}`);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const json = process.argv.includes('--json');
  let runs;
  if (arg('load')) runs = JSON.parse(fs.readFileSync(arg('load'), 'utf8'));
  else {
    const roots = arg('roots', path.join(__dirname, '..'))
      .split(',')
      .map((d) => path.resolve(d));
    const seeds = arg('seeds', '3,7,11,42').split(',').map(Number),
      years = +arg('years', 30);
    const scenario = arg('scenario', 'populous'),
      map = arg('map', 'small'),
      N = +arg('jobs', os.cpus().length);
    const jobs = roots.flatMap((root) => seeds.map((seed) => ({ root, scenario, map, seed, years })));
    runs = [];
    let next = 0;
    const one = () =>
      new Promise((done) => {
        if (next >= jobs.length) return done();
        const job = jobs[next++],
          ch = fork(__filename, ['--child'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        ch.on('message', (m) => {
          runs.push(m);
          if (!json) console.error(`${m.root} seed ${m.seed}: ${m.secs.toFixed(0)} s`);
        });
        ch.on('exit', () => one().then(done));
        ch.send(job);
      });
    return Promise.all(Array.from({ length: Math.min(N, jobs.length) }, one)).then(() => {
      if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(runs));
      report(runs, json);
    });
  }
  report(runs, json);
}

// ---- the report ----
function tertiles(rows) {
  const v = rows
    .map((r) => r.skill)
    .filter((s) => s !== null && s !== undefined)
    .sort((a, b) => a - b);
  if (!v.length) return () => 'all';
  const a = v[Math.floor(v.length / 3)],
    b = v[Math.floor((2 * v.length) / 3)];
  return (s) => (s === null || s === undefined ? 'none' : s < a ? 'low' : s < b ? 'mid' : 'high');
}
function measure(run) {
  const hh = run.rows.filter((r) => r.hh !== undefined),
    yr = run.rows.filter((r) => r.frost !== undefined);
  const third = tertiles(hh),
    groups = {};
  const add = (g, r) => {
    const o = (groups[g] ||= {
      missed: 0,
      open: 0,
      n: 0,
      hungry: 0,
      worst: 0,
      sown: 0,
      inWin: 0,
      reaped: 0,
      lost: 0,
      noWood: 0,
      noHay: 0,
      hayHh: 0,
      taken: 0,
      finished: 0,
      farms: 0,
    });
    o.n++;
    o.hungry += r.hungry;
    o.worst = Math.max(o.worst, r.hungry);
    o.sown += r.sown;
    o.inWin += r.inWin;
    o.reaped += r.reaped;
    o.lost += r.lost;
    o.open += r.open;
    o.missed += r.missed;
    o.noWood += r.noWood;
    if (r.hadHay) {
      o.hayHh++;
      o.noHay += r.noHay;
    }
    o.taken += r.taken;
    o.finished += r.finished;
    if (r.sown > 0) o.farms++;
  };
  for (const r of hh) {
    add('all', r);
    const t = third(r.skill);
    if (t !== 'all') add(t, r);
  }
  const idle = Object.fromEntries(SEASONS.map((s) => [s, run.idle[s][1] ? run.idle[s][0] / run.idle[s][1] : 0]));
  return {
    crops: run.crops,
    root: run.root,
    seed: run.seed,
    secs: run.secs,
    idle,
    frostPerYear: yr.reduce((s, r) => s + r.frost, 0) / Math.max(1, yr.length),
    loadsPerYear: yr.reduce((s, r) => s + (r.loads || 0), 0) / Math.max(1, yr.length),
    pop: yr.length ? yr[yr.length - 1].pop : 0,
    groups,
    projects: run.projects,
  };
}
const pc = (x) => `${(100 * x).toFixed(1)}%`,
  f1 = (x) => x.toFixed(2);
function report(runs, json) {
  const ms = runs.map(measure).sort((a, b) => a.root.localeCompare(b.root) || a.seed - b.seed);
  if (json) return console.log(JSON.stringify(ms, null, 1));
  for (const root of [...new Set(ms.map((m) => m.root))]) {
    console.log(`\n== ${root} (years ${FROM_YEAR} to the last)`);
    console.log(
      'seed  pop   idle spr/sum/aut/win            sown/farm-yr  on time    reaped  lost  frost/yr  hungry mean  worst  no-wood/hh-yr  no-hay/hh-yr  loads-lost/yr',
    );
    for (const m of ms.filter((x) => x.root === root)) {
      const g = m.groups.all || {
        missed: 0,
        open: 0,
        n: 1,
        sown: 0,
        farms: 1,
        inWin: 0,
        reaped: 0,
        lost: 0,
        hungry: 0,
        worst: 0,
        noWood: 0,
        noHay: 0,
        hayHh: 1,
      };
      console.log(
        [
          String(m.seed).padEnd(5),
          String(m.pop).padEnd(5),
          SEASONS.map((s) => pc(m.idle[s]))
            .join('/')
            .padEnd(31),
          f1(g.sown / Math.max(1, g.farms)).padEnd(13),
          pc(g.inWin / Math.max(1, g.sown + g.missed)).padEnd(10),
          pc(g.reaped / Math.max(1, g.sown - g.open)).padEnd(7),
          pc(g.lost / Math.max(1, g.sown - g.open)).padEnd(5),
          f1(m.frostPerYear).padEnd(9),
          f1(g.hungry / g.n).padEnd(12),
          String(g.worst).padEnd(6),
          f1(g.noWood / g.n).padEnd(14),
          f1(g.noHay / Math.max(1, g.hayHh)).padEnd(13),
          f1(m.loadsPerYear),
        ].join(' '),
      );
    }
    const thirds = ['low', 'mid', 'high'].filter((t) => ms.some((m) => m.root === root && m.groups[t]));
    if (thirds.length) {
      console.log(
        "by the head's skill in thirds (all seeds): third  hh-yrs  on time    reaped  hungry mean  worst  no-wood  no-hay  projects taken/finished a hh-yr",
      );
      for (const t of thirds) {
        const o = {
          missed: 0,
          open: 0,
          n: 0,
          hungry: 0,
          worst: 0,
          sown: 0,
          inWin: 0,
          reaped: 0,
          noWood: 0,
          noHay: 0,
          hayHh: 0,
          taken: 0,
          finished: 0,
        };
        for (const m of ms.filter((x) => x.root === root && x.groups[t]))
          for (const k of Object.keys(o)) o[k] = k === 'worst' ? Math.max(o[k], m.groups[t][k]) : o[k] + m.groups[t][k];
        console.log(
          `  ${t.padEnd(5)} ${String(o.n).padEnd(7)} ${pc(o.inWin / Math.max(1, o.sown + o.missed)).padEnd(10)} ${pc(
            o.reaped / Math.max(1, o.sown - o.open),
          ).padEnd(
            7,
          )} ${f1(o.hungry / o.n).padEnd(12)} ${String(o.worst).padEnd(6)} ${f1(o.noWood / o.n).padEnd(8)} ${f1(
            o.noHay / Math.max(1, o.hayHh),
          ).padEnd(7)} ${f1(o.taken / o.n)}/${f1(o.finished / o.n)}`,
        );
      }
    }
    const C = {};
    for (const m of ms.filter((x) => x.root === root))
      for (const [k, v] of Object.entries(m.crops || {})) {
        const c = (C[k] ||= { sown: 0, inWin: 0, reaped: 0, lost: 0 });
        for (const q in v) c[q] += v[q];
      }
    console.log(
      'by crop (all seeds) sown, in window, reaped, lost: ' +
        Object.entries(C)
          .sort()
          .map(
            ([k, v]) =>
              `${k} ${v.sown} ${pc(v.inWin / v.sown)} ${pc(v.reaped / Math.max(1, v.reaped + v.lost))} ${pc(v.lost / Math.max(1, v.reaped + v.lost))}`,
          )
          .join('; '),
    );
    const P = {};
    for (const m of ms.filter((x) => x.root === root))
      for (const [k, v] of Object.entries(m.projects)) {
        const p = (P[k] ||= { taken: 0, finished: 0, dropped: 0 });
        for (const q in v) p[q] += v[q];
      }
    console.log(
      'projects (all seeds) taken / finished / dropped: ' +
        (Object.keys(P).length
          ? Object.entries(P)
              .sort()
              .map(([k, v]) => `${k} ${v.taken}/${v.finished}/${v.dropped}`)
              .join(', ')
          : 'none'),
    );
  }
}
module.exports = { run, measure, sowingWatch };
