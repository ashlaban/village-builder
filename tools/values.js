// Task values beside today's urgencies (sim/value; Kim, 4 Dec: design.md, Task values): what an hour of cooking, sowing, wood and
// fishing is worth in days of survival, and the urgency each kind takes from it.
// node tools/sim.js --scenario founders --seed 7 --map small --years 3 --report values [--village N] [--json]
// After the run's years, the run goes on a year more; at noon on the sixth day of each season, each household of the village (default
// 0) is read: each kind's days, hours and days an hour (its record's worth, sim/value), and the urgency its kind takes from it (the
// hoeing of its first sown field; a trip to its fishing place).
require('./help.js')(__filename);
function report(VB, st, { village = 0 } = {}) {
  const Sim = VB.sim,
    { SEASON_DAYS, DAY, cal } = VB['sim/rules'],
    { KINDS } = VB['sim/kinds'],
    { fishingPlace } = VB['sim/drying'],
    { MATCH } = VB['sim/roles'];
  const v = st.villages[village];
  if (!v) throw new Error('no such village ' + village);
  const rows = [];
  for (let k = 0; k < 4; k++) {
    // on to noon of the sixth day of the next season
    const c0 = cal(st.t),
      day0 = c0.day - c0.sday + SEASON_DAYS + 5;
    Sim.advance(st, day0 * DAY + DAY / 2 - st.t);
    const c = cal(st.t);
    for (const fid of v.farmsteads) {
      const f = st.farmsteads[fid],
        hh = f.household === null ? null : st.households[f.household];
      if (!hh || hh.dissolved) continue;
      // a job of each kind as the household would post it: its first sown field's, the fishing place's
      const fd = f.fields.find((x) => !VB['sim/crops'].CROPS[x.crop].fallow);
      const place = fishingPlace(st, hh, f);
      const jobs = {
        cook: { kind: 'cook', farm: f },
        sow: fd ? { kind: 'plow', farm: f, field: fd, owner: { type: 'household', id: hh.id } } : null,
        wood: { kind: 'wood', farm: f },
        fish: place ? { kind: 'fish', farm: f, water: place.water, boat: place.boat, leaky: place.leaky } : null,
      };
      for (const [kind, j] of Object.entries(jobs)) {
        if (!j) continue;
        const K = KINDS[j.kind],
          w = K.worth(st, j, c);
        rows.push({
          season: c.season,
          hh: hh.id,
          farm: f.name,
          kind,
          days: w.days,
          hours: w.hours,
          perHour: w.perHour,
          urgency: K.urgency(st, j, c, MATCH.urgency),
        });
      }
    }
  }
  return rows;
}
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
// The mean by season and kind, and each season's order of the kinds by value and by urgency.
function print(rows) {
  const by = new Map();
  for (const r of rows) {
    const key = r.season + ':' + r.kind;
    const a = by.get(key) || { n: 0, perHour: 0, days: 0, urgency: 0 };
    a.n++;
    a.perHour += r.perHour;
    a.days += r.days;
    a.urgency += r.urgency;
    by.set(key, a);
  }
  console.log('season   kind  days/task  hours  days/hour  urgency   (means over households)');
  for (let s = 0; s < 4; s++) {
    const kinds = [];
    for (const [key, a] of by) {
      const [ss, kind] = key.split(':');
      if (+ss !== s) continue;
      kinds.push({ kind, days: a.days / a.n, perHour: a.perHour / a.n, urgency: a.urgency / a.n });
    }
    for (const k of kinds) {
      const hours = rows.find((r) => r.season === s && r.kind === k.kind).hours;
      console.log(
        `${SEASONS[s].padEnd(8)} ${k.kind.padEnd(5)} ${f2(k.days).padStart(9)}  ${String(hours).padStart(5)}  ${f2(k.perHour).padStart(9)}  ${f2(k.urgency).padStart(7)}`,
      );
    }
    const byValue = [...kinds].sort((a, b) => b.perHour - a.perHour).map((k) => k.kind),
      byUrgency = [...kinds].sort((a, b) => b.urgency - a.urgency).map((k) => k.kind);
    console.log(`         by value: ${byValue.join(' > ')}; by urgency: ${byUrgency.join(' > ')}`);
  }
}
module.exports = { report, print };
