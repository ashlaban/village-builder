// The season's rite on a village's own days measured (VB-1404, owed to VB-775; design.md, Where pawns meet: The season's rite): one run of a
// scenario on the small map with the practice riteDays set (own or common) and RITE.spread set, printing one JSON line:
// - attendable: of the rites held on a green and the other villages within RITE.reach walking hours of it, the share whose own rite falls on
//   another day (or that hold none), so their adults can come without missing their own; read on the villages' drawn days at the end
// - rites a village-year, those asked to them and the share asked from another village (sim/occasions call, wrapped)
// - the hours they cost: of those asked, the rite's RITE.hours and the walk there and back, a pawn-hours sum a year, and per living adult
// - marriages: across villages against within one, by each spouse's village the day before the wedding
// node tools/rites.js --scenario populous --seed 7 --years 30 --days own|common [--spread N]
// It reads the run each game day and writes nothing to it but the practice and RITE.spread.
require('./help.js')(__filename);
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i < 0 ? d : process.argv[i + 1];
};
const scenario = arg('scenario', 'populous'),
  seed = +arg('seed', 7),
  years = +arg('years', 30),
  days = arg('days', 'own');
const asked = { n: 0, far: 0, hours: 0, rites: 0 };
let RITE_HOURS = 0;
const VB = require('../tests/lib/load.js').loadModules({
    wrap: {
      'sim/occasions': {
        call:
          (f) =>
          (st, kind, day, place, ids, hours, ...rest) => {
            if (kind === 'rite') {
              asked.rites++;
              asked.n += ids.length;
              for (const h of hours) {
                if (h > 0) asked.far++;
                asked.hours += RITE_HOURS + 2 * h;
              }
            }
            return f(st, kind, day, place, ids, hours, ...rest);
          },
      },
    },
  }),
  Sim = VB.sim,
  G = VB.gen;
const { RITE, DAY, YEAR_DAYS } = VB['sim/rules'];
if (arg('spread')) RITE.spread = +arg('spread');
RITE_HOURS = RITE.hours;
const { hoursBetween } = VB['sim/villagehours'];
const it = G.generate(seed, { cols: 180, rows: 130 });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, seed, scenario, null, {});
for (const c of st.cenv.cultures) c.practices.riteDays = days;
const villageOf = (id) => {
  const p = st.pawns[id];
  if (!p || p.household === null) return null;
  const hh = st.households[p.household];
  return hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village;
};
let was = new Map(), // pawn id -> its village yesterday
  seen = st.unions.length,
  across = 0,
  within = 0,
  adultYears = 0;
for (let d = 0; d < YEAR_DAYS * years; d++) {
  Sim.advance(st, DAY);
  for (; seen < st.unions.length; seen++) {
    const u = st.unions[seen];
    if (u.kind !== 'marriage') continue;
    const a = was.get(u.a),
      b = was.get(u.b);
    if (a === undefined || b === undefined || a === null || b === null) continue;
    if (a === b) within++;
    else across++;
  }
  was = new Map();
  let adults = 0;
  for (const p of st.pawns)
    if (p.alive) {
      was.set(p.id, villageOf(p.id));
      if (VB['sim/records'].age(st, p) >= 15) adults++;
    }
  adultYears += adults / YEAR_DAYS;
}
// the drawn days: each green's rite, season by season, against the other villages within reach
let pairs = 0,
  free = 0;
const own = days === 'own';
for (const v of st.villages) {
  if (!v.green) continue;
  for (const u of st.villages) {
    if (u.id === v.id || !(hoursBetween(st, v.id, u.id) <= RITE.reach)) continue;
    for (let i = 0; i < RITE.days.length; i++) {
      pairs++;
      if (!own) continue; // the same day everywhere: a neighbour with a green holds its own then; one with none goes to the nearest only
      if (!u.green || !u.riteDays || !v.riteDays || u.riteDays[i] !== v.riteDays[i]) free++;
    }
  }
}
const r2 = (x) => Math.round(x * 1000) / 1000;
const greens = st.villages.filter((v) => v.green).length;
console.log(
  JSON.stringify({
    scenario,
    seed,
    years,
    days,
    spread: RITE.spread,
    greens,
    attendable: pairs ? r2(free / pairs) : null,
    ritesAVillageYear: greens ? r2(asked.rites / greens / years) : null,
    askedARite: asked.rites ? r2(asked.n / asked.rites) : null,
    farShare: asked.n ? r2(asked.far / asked.n) : null,
    pawnHoursAYear: Math.round(asked.hours / years),
    hoursAnAdultYear: r2(asked.hours / adultYears),
    marriagesAcross: across,
    marriagesWithin: within,
    acrossShare: across + within ? r2(across / (across + within)) : null,
    living: st.pawns.filter((p) => p.alive).length,
  }),
);
