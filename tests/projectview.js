// @suite integration
// The Projects plan mode's view (sim/projectview; Kim, 18 Dec 2026, thread "Review and improve the plan panel"): one project per crop
// with its fields folded in, the haymaking, and the plan's other work of a day's hand-hours or more; each step inside the year shown,
// its hours in hand-hours, each hand's load a day under them; the household's daily round is never a project; a step reckoned here
// that meets another on a hand over its free hours is flagged a clash; a step past its window's close is flagged late.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY } = VB['sim/rules'];
const PV = VB['sim/projectview'];
const { tinyWorld } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
let crops = 0,
  hay = 0,
  met = 0;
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
console.log(`projectview: ok (${crops} crop and ${hay} hay project views)`);
