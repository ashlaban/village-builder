// Task values beside today's urgencies (sim/value; Kim, 4 Dec: design.md, Task values): what an hour of cooking, sowing, wood and
// fishing is worth in days of survival, and the urgency each kind's rule gives it now.
// node tools/sim.js --scenario founders --seed 7 --map small --years 3 --report values [--village N] [--json]
// After the run's years, the run goes on a year more; at noon on the sixth day of each season, each household of the village (default
// 0) is read: each kind's days, hours and days an hour (sim/value values), and its urgency (the kind's rule, as sim/fit reads it: cook
// in the evening, sow in its window, the wood trip's, fishing's). Read only: the values change nothing.
require('./help.js')(__filename);
function report(VB, st, { village = 0 } = {}) {
  const Sim = VB.sim,
    V = VB['sim/value'],
    { SEASON_DAYS, DAY, cal } = VB['sim/rules'],
    { MATCH } = VB['sim/roles'],
    wood = VB['sim/wood'].KINDS,
    chores = VB['sim/chores'].KINDS,
    drying = VB['sim/drying'].KINDS;
  const U = MATCH.urgency,
    v = st.villages[village];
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
      const j = { farm: f },
        val = V.values(st, hh);
      const urg = {
        cook: chores.cook.urgency(st, j, { ...c, hour: U.cookEveningHour }, U),
        sow: U.field + c.sday / U.fieldPerDay,
        wood: wood.wood.urgency(st, j, c, U),
        fish: drying.fish.urgency(st, j, c, U),
      };
      for (const kind of Object.keys(val))
        rows.push({
          season: c.season,
          hh: hh.id,
          farm: f.name,
          kind,
          days: val[kind].days,
          hours: val[kind].hours,
          perHour: val[kind].perHour,
          urgency: urg[kind],
        });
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
