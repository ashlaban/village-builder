// @suite integration
// The Projects plan mode's view (sim/projectview; Kim, 18 Dec 2026, thread "Review and improve the plan panel"): one project per crop
// with its fields folded in, the haymaking, and the plan's other work of a day's hand-hours or more; each step inside the year shown,
// its hours in hand-hours, each hand's load a day under them; the household's daily round is never a project; a step reckoned here
// that meets another on a hand over its free hours is flagged a clash; a step past its window's close is flagged late.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY, WEEK_DAYS, SEASON_DAYS } = VB['sim/rules'];
const PV = VB['sim/projectview'];
const { tinyWorld } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
let crops = 0,
  hay = 0,
  met = 0,
  weeks = 0;
for (let d = 0; d < 60; d += 4) {
  Sim.advance(st, 4 * DAY);
  for (const hh of st.households) {
    if (!hh || hh.dissolved || hh.farmstead === null) continue;
    const v = PV.projectsView(st, hh.members[0]);
    if (!v) continue;
    assert.equal(v.yEnd - v.y0, PV.PROJECT.days * DAY, 'a year shown');
    assert.ok(v.y0 <= st.t && st.t < v.y0 + 12 * DAY, 'the year shown starts at the season it is now');
    assert.ok(v.free > 0 && v.free <= 12, `free hours a day ${v.free}`);
    for (const m of v.hands) assert.equal(v.load[m].length, PV.PROJECT.days);
    // the hands of each game week (Kim, 29 Dec 2026): every hand's load is in its work; its days are those its hands have left, none
    // in a week gone by, and all of them in a later season's, of which nothing is owed yet
    const gone = Math.floor((st.t - v.y0) / DAY / WEEK_DAYS);
    assert.equal(v.weeks.length, PV.PROJECT.days / WEEK_DAYS, 'a game week each');
    v.weeks.forEach((w, k) => {
      const load = v.hands.reduce(
        (n, m) => n + v.load[m].slice(k * WEEK_DAYS, (k + 1) * WEEK_DAYS).reduce((a, b) => a + b, 0),
        0,
      );
      assert.ok(
        w.taken >= load / v.free - 1e-6,
        `game week ${k}: the steps' ${load} h are in its ${w.taken} days of work`,
      );
      assert.ok(w.free >= 0 && w.free <= v.hands.length * WEEK_DAYS + 1e-6, `game week ${k}: ${w.free} days`);
      if (k < gone) assert.equal(w.free, 0, `game week ${k} is gone by`);
      if (k >= SEASON_DAYS / WEEK_DAYS)
        assert.equal(w.free, v.hands.length * WEEK_DAYS, `game week ${k}: a day a hand`);
    });
    weeks += v.weeks.length;
    const keys = new Set();
    for (const P of v.projects) {
      assert.ok(!keys.has(P.key), `one project per key: ${P.key}`);
      keys.add(P.key);
      for (const i of P.tiles) assert.ok(i >= 0 && i < st.w.N, `${P.key}: its tile ${i} is on the map`);
      if (P.fields.length)
        assert.deepEqual(
          P.tiles,
          P.fields.map((x) => x.tile),
          `${P.key}: its fields' tiles`,
        );
      if (P.kind === 'crop') crops++;
      if (P.kind === 'hay') hay++;
      assert.ok(!['fodder', 'herd', 'spin'].includes(P.name), `a chore is no project: ${P.name}`);
      if (P.kind === 'work' || P.kind === 'wood' || P.kind === 'build')
        assert.ok(P.steps.reduce((n, s) => n + s.hours, 0) >= PV.PROJECT.min, `${P.key} under a day's hand-hours`);
      for (const s of P.steps) {
        assert.ok(
          s.end >= s.start && s.hours >= 0 && (s.crew.length || P.kind === 'torp'),
          `${P.key} ${s.label}: a step has a span and a crew`,
        );
        if (s.win) assert.equal(s.late, s.end > s.win.close + 1e-6, `${P.key} ${s.label}: late is past its window`);
        // each step it meets is on the same hands in hours both have, and meets it in turn; a clash is a step met
        assert.equal(s.clash, s.meets.length > 0, `${P.key} ${s.label}: a clash is a step met`);
        for (const m of s.meets) {
          const o = v.projects.find((x) => x.key === m.key).steps.filter((x) => x.label === m.label);
          assert.ok(m.to > m.from && m.from >= s.start && m.to <= s.end && m.who.every((h) => s.crew.includes(h)));
          assert.ok(
            o.some((x) => x.meets.some((y) => y.key === P.key && y.label === s.label && y.from === m.from)),
            `${P.key} ${s.label} and ${m.key} ${m.label} meet each other`,
          );
          met++;
        }
        // a clash is a day a hand of the step runs over its free hours
        if (s.clash) {
          const d0 = Math.max(0, Math.floor((s.start - v.y0) / DAY)),
            d1 = Math.min(PV.PROJECT.days, Math.ceil((s.end - v.y0) / DAY));
          let over = false;
          for (let d = d0; d < d1; d++) for (const m of s.crew) if (v.load[m] && v.load[m][d] > v.free) over = true;
          assert.ok(over, `${P.key} ${s.label}: a clash with no hand over its free hours`);
        }
      }
    }
  }
}
assert.ok(crops > 0, 'a crop project seen');
assert.ok(hay > 0, 'the haymaking seen');
assert.ok(met > 0, 'two steps on the same hands seen');
// the work already done on a posted job is off the project's hours: its hours come off in proportion, whatever
// the pace (a field ploughed with oxen takes a fifth of the hours one hoed by hand does)
{
  const job = [...st.jobs.values()].find(
      (j) => j.owner?.type === 'household' && j.field && ['plow', 'reap'].includes(j.kind) && !j.done,
    ),
    hoursOf = () =>
      PV.projectsView(st, st.households[job.owner.id].members[0])
        .projects.find((P) => P.crop === job.field.crop)
        .steps.reduce((n, s) => n + s.hours, 0);
  assert.ok(job, 'a field job posted');
  const whole = job.hours ?? VB['sim/kinds'].KINDS[job.kind].hours,
    leftAt = (done) => {
      job.done = done; // lint-allow: owner the job worked
      return hoursOf();
    },
    before = leftAt(0),
    all = before - leftAt(whole),
    off = before - leftAt(whole - 1);
  assert.ok(all > 1, `the ${job.kind} job whole takes ${all} h off its crop's project`);
  assert.ok(
    Math.abs(off / all - (whole - 1) / whole) < 0.02,
    `${whole - 1} of ${whole} h done on the ${job.kind} job take ${off} of its ${all} h off its crop's project`,
  );
}
// a crop partly sown: its harvest opens when the field already sown ripens, not when the first of those still to sow does
{
  const { tinyState } = require('./lib/tiny.js'),
    s = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 1 }], { seed: 4 }),
    f = s.farmsteads[0],
    [first] = f.fields;
  s.t = 8 * DAY + 8; // lint-allow: owner the barley sowing
  for (const fd of f.fields) Object.assign(fd, { crop: 'barley', stage: 'stubble', sown: null });
  Object.assign(first, { stage: 'growing', sown: 2 });
  const steps = PV.projectsView(s, s.households[f.household].members[0]).projects.find(
      (P) => P.crop === 'barley',
    ).steps,
    [sow, reap] = ['sow', 'reap'].map((k) => steps.find((x) => x.kind === k)),
    ripe = VB['sim/weather'].ripeExpected(s.w, first);
  assert.ok(f.fields.length > 1 && sow, 'fields still to sow');
  assert.equal(Math.floor(reap.win.open / DAY), ripe, "the harvest opens on the sown field's ripe day");
  assert.ok(reap.end > sow.end + (ripe - 8) * DAY, 'and ends after the last sown is ripe');
}
// the hands of a game week count the plan's small work too: a task no step stands for (a hunt, the grinding) is in the weeks' work with
// the hours its agenda gives it
{
  const { tinyState } = require('./lib/tiny.js'),
    s = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 1 }], { seed: 4 }),
    id = s.households[s.farmsteads[0].household].members[0];
  s.t = 8 * DAY + 8; // lint-allow: owner a morning in spring
  assert.equal(Sim.plan(s, id, 'add', { hunting: 22, n: 1 }), true, 'a hunt planned');
  const v = PV.projectsView(s, id),
    inStep = new Set(v.projects.flatMap((P) => P.steps.flatMap((x) => x.tasks.map((t) => t.i)))),
    tasks = Sim.planView(s, id).tasks,
    laid = VB['sim/strip'].agenda(s, id).plan,
    other = tasks
      .map((t, i) => ({
        i,
        e: laid.find((e) => (t.key != null ? e.key === t.key : e.kind === t.kind && e.site === t.site)),
      }))
      .filter((x) => !inStep.has(x.i) && x.e && x.e.hours && x.e.ends !== null && x.e.ends <= v.yEnd),
    steps = v.hands.reduce((n, m) => n + v.load[m].reduce((a, b) => a + b, 0), 0),
    small = other.reduce((n, x) => n + x.e.hours.mid, 0),
    all = v.weeks.reduce((n, w) => n + w.taken, 0) * v.free,
    worked = (w) =>
      w.weeks.reduce((n, x) => n + x.taken, 0) * w.free -
      w.hands.reduce((n, m) => n + w.load[m].reduce((a, b) => a + b, 0), 0);
  assert.ok(
    other.some((x) => tasks[x.i].kind === 'hunting'),
    'the hunt is no step of a project',
  );
  assert.ok(
    small > 1 && Math.abs(all - steps - small) < 1e-6,
    `the weeks hold ${all} h: the steps' ${steps} and ${small} of small work`,
  );
  // given to two hands it is the work of both: each works the task's hours (the agenda lays them on each one's row)
  {
    const fell = other.find((x) => tasks[x.i].kind === 'wood'),
      two = v.hands.slice(0, 2);
    assert.ok(fell && two.length === 2 && 2 * fell.e.hours.mid < 9, 'a small felling, and two hands');
    assert.equal(Sim.plan(s, id, 'hand', { i: fell.i, hand: two }), true, 'the felling given to two hands');
    const w = PV.projectsView(s, id),
      stood = new Set(w.projects.flatMap((P) => P.steps.flatMap((x) => x.tasks.map((t) => t.i)))),
      plan = VB['sim/strip'].agenda(s, id).plan,
      hours = tasks
        .map((t, i) => ({
          i,
          e: plan.find((e) => (t.key != null ? e.key === t.key : e.kind === t.kind && e.site === t.site)),
        }))
        .filter((x) => !stood.has(x.i) && x.e && x.e.hours && x.e.ends !== null && x.e.ends <= w.yEnd)
        .reduce((n, x) => n + x.e.hours.mid * (x.i === fell.i ? 2 : 1), 0);
    assert.ok(!stood.has(fell.i), 'still no step of a project');
    assert.ok(
      Math.abs(worked(w) - hours) < 1e-6,
      `two hands' hours of the felling are in the weeks: ${worked(w)} h of small work, of ${hours}`,
    );
  }
  // a holy day takes the hours still to come of it: all of them in the morning, none once they are gone by, so the days left of the
  // week are those of a day with no rite
  {
    const H = VB['sim/holytime'],
      hh = s.households[s.farmsteads[0].household],
      vid = s.farmsteads[0].village,
      day = Math.floor(s.t / DAY),
      k = Math.floor((s.t - v.y0) / DAY / WEEK_DAYS),
      at = (h) => ((s.t = day * DAY + h), PV.projectsView(s, id).weeks[k]), // lint-allow: owner the hour of the day
      plain = [8, 13, 22].map((h) => at(h).free);
    // a rite at noon two hours' walk away: from 10 to 16
    H.plan(s, vid, VB['sim/grants'].seasonKey(Sim.cal(s.t)), [{ day, kind: 'rite', seat: vid, hours: 6 }]);
    const [morning, mid, night] = [8, 13, 22].map(at),
      all =
        H.claims(s, hh, VB['sim/grants'].seasonKey(Sim.cal(s.t)), day, (p) => VB['sim/grants'].handsOf(s, p))[0][1] /
        v.free;
    assert.ok(
      all > 0.1 && Math.abs(morning.holy - all) < 1e-9 && Math.abs(plain[0] - morning.free - all) < 1e-9,
      'in the morning all its hours',
    );
    assert.ok(
      Math.abs(mid.holy - all / 2) < 1e-9 && Math.abs(plain[1] - mid.free - all / 2) < 1e-9,
      'half of them at its middle',
    );
    assert.ok(
      night.holy === 0 && Math.abs(plain[2] - night.free) < 1e-9,
      `none once they are gone by: ${night.free} of ${plain[2]} days left`,
    );
    delete s.villages[vid].holy;
    s.t = day * DAY + 8; // lint-allow: owner back to the morning
  }
  // a day of today's work gone is a day less of its week: at noon half of today is left
  const day = Math.floor(s.t / DAY),
    k = Math.floor((s.t - v.y0) / DAY / WEEK_DAYS),
    at = (h) => ((s.t = day * DAY + h), PV.projectsView(s, id).weeks[k].free); // lint-allow: owner the hour of the day
  assert.ok(Math.abs(at(6) - at(12) - v.hands.length / 2) < 1e-6, 'half a day a hand less at noon');
}
console.log(`projectview: ok (${crops} crop and ${hay} hay project views, ${weeks} game weeks)`);
