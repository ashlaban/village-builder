// Between villages, measured (VB-325, arch `between`): from a fixture, a year (or --years N) on, a game hour at a time, read-only.
// node tools/between.js [--fixture medium-ref | --file SAVE.gz] [--years 1] [--json]
// Prints, for the years run:
//   - marriages by the walking hours between the villages the two spouses lived in the hour before (sim/villagehours, by land: same
//     village, up to 6 h, 6 to 12, 12 to 24, 24 to 48, over 48, no way by land: over the sea or out of reach), as VB-281's survey tables
//   - journeys (st.away's stays with a journey's `why`): a year's count by kind (a move by its reason: spouse, servant, guardian,
//     claimant, settlers, other; a gift carried, fetched or hauled; a suitor's visit), its days on the road (mean, most), and those who
//     died on the road or went hungry on it (hunger above 0.3 at any hour)
//   - kin gifts (carry, fetch, haul) by the walking hours between the giver's village and the receiver's
//   - the suitors' visits: a year's count, their days away, and the share whose visitor married within a year of setting out
//   - the round's and the visits' work counters a year (roundPairs, roundWalk, visitWalk, guestWalk, visits)
// A move's reason is the kind of the pawn's last event on the record before its `setOut`, at the same hour (wed: spouse; service:
// servant; and so on, mapped in REASON). Nothing is written to the state.
require('./help.js')(__filename);
const { loadFixture } = require('../tests/lib/fixtures.js');
const VB = require('../src/load.js');
const { hoursBetween } = VB['sim/villagehours'];
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? d : process.argv[i + 1];
};
const name = arg('--fixture', 'medium-ref'),
  years = +arg('--years', 1),
  json = process.argv.includes('--json');
const file = arg('--file', null); // a fixture's .gz save of another key (an older build's, of this save format)
const fx = file ? { st: fromFile(file) } : loadFixture(name, { make: false, notice: () => {} });
function fromFile(f) {
  const data = JSON.parse(require('zlib').gunzipSync(require('fs').readFileSync(f)).toString('utf8'));
  const it = VB.gen.generate(data.seed, { cols: data.cols, rows: data.rows });
  let r;
  while (!(r = it.next()).done);
  return VB.sim.load(r.value, data);
}
if (!fx) {
  console.error(`between: fixture ${name} is missing (node tools/fixtures.js make ${name})`);
  process.exit(1);
}
const st = fx.st,
  Sim = VB.sim,
  { DAY, YEAR_DAYS } = VB['sim/rules'];
const BINS = ['same', '<=6', '6-12', '12-24', '24-48', '>48', 'none by land'];
const bin = (a, b) => {
  if (a === null || b === null) return null;
  if (a === b) return 'same';
  const h = hoursBetween(st, a, b, 'land');
  if (!Number.isFinite(h)) return 'none by land';
  return h <= 6 ? '<=6' : h <= 12 ? '6-12' : h <= 24 ? '12-24' : h <= 48 ? '24-48' : '>48';
};
const villageOfHousehold = (hid) => {
  const hh = hid === null || hid === undefined ? null : st.households[hid];
  if (!hh || hh.farmstead === null) return null;
  return st.farmsteads[hh.farmstead].village;
};
const villageOfPawn = (p) => villageOfHousehold(p.household);
// a move's reason: the event kind before its setOut, at its hour (the kinds that change a pawn's home)
const REASON = {
  married: 'spouse',
  wed: 'spouse',
  service: 'servant',
  enteredService: 'servant',
  guardian: 'guardian',
  fostered: 'guardian',
  claimed: 'claimant',
  claim: 'claimant',
  settled: 'settlers',
  founded: 'settlers',
};
const reasons = {};
function reasonOf(p) {
  const ev = p.events;
  for (let i = ev.length - 1; i >= 0; i--) {
    const e = st.record[ev[i]];
    if (!e || e.kind === 'setOut') continue;
    if (e.t !== undefined && e.t < st.t - 1) break;
    reasons[e.kind] = (reasons[e.kind] || 0) + 1;
    return REASON[e.kind] || `other:${e.kind}`;
  }
  return 'other';
}
const COUNTERS = ['roundPairs', 'roundWalk', 'visitWalk', 'guestWalk', 'visits', 'visitWeighed'];
const c0 = Object.fromEntries(COUNTERS.map((k) => [k, VB.count[k] || 0]));
const t0 = st.t,
  hours = Math.round(years * YEAR_DAYS * 24);
const unions0 = st.unions.length;
let villageBefore = new Map(st.pawns.filter((p) => p.alive).map((p) => [p.id, villageOfPawn(p)]));
const open = new Map(); // stay id -> {why, kind, pawn, t, hungry, gift bin}
const done = [];
const marriages = Object.fromEntries(BINS.map((b) => [b, 0]));
const married = new Map(); // pawn id -> t of its marriage in the run
let seen = unions0;
for (let h = 0; h < hours; h++) {
  Sim.advance(st, 1);
  // new unions: by the villages the two lived in the hour before
  for (let i = seen; i < st.unions.length; i++) {
    const u = st.unions[i];
    const b = bin(villageBefore.get(u.a) ?? null, villageBefore.get(u.b) ?? null);
    if (b) marriages[b]++;
    married.set(u.a, st.t);
    married.set(u.b, st.t);
  }
  seen = st.unions.length;
  // stays: opened and closed
  const now = new Set();
  for (const s of st.away || []) {
    if (!s || !['move', 'carry', 'fetch', 'haul', 'visit'].includes(s.why)) continue;
    now.add(s.id);
    let o = open.get(s.id);
    if (!o) {
      const p = st.pawns[s.pawn];
      o = { why: s.why, pawn: s.pawn, t: st.t, hungry: false, kind: s.why };
      if (s.why === 'move') o.kind = reasonOf(p);
      if (s.gift && s.from !== null && s.from !== undefined)
        o.gift = bin(st.farmsteads[s.from].village, villageOfHousehold(s.gift.to));
      open.set(s.id, o);
    }
    if (st.pawns[s.pawn].hunger > 0.3) o.hungry = true;
  }
  for (const [id, o] of open)
    if (!now.has(id)) {
      o.days = (st.t - o.t) / DAY;
      o.died = !st.pawns[o.pawn].alive;
      done.push(o);
      open.delete(id);
    }
  villageBefore = new Map(st.pawns.filter((p) => p.alive).map((p) => [p.id, villageOfPawn(p)]));
}
const all = [...done, ...[...open.values()].map((o) => ({ ...o, days: (st.t - o.t) / DAY, open: true }))];
const byKind = {};
for (const o of all) {
  const k = (byKind[o.kind] = byKind[o.kind] || { n: 0, days: 0, most: 0, died: 0, hungry: 0, open: 0 });
  k.n++;
  k.days += o.days;
  k.most = Math.max(k.most, o.days);
  if (o.died) k.died++;
  if (o.hungry) k.hungry++;
  if (o.open) k.open++;
}
const gifts = Object.fromEntries(BINS.map((b) => [b, 0]));
for (const o of all) if (o.gift) gifts[o.gift]++;
const visits = all.filter((o) => o.why === 'visit'),
  wedAfter = visits.filter((o) => married.has(o.pawn) && married.get(o.pawn) >= o.t).length;
const counters = Object.fromEntries(COUNTERS.map((k) => [k, ((VB.count[k] || 0) - c0[k]) / years]));
const out = {
  fixture: file || name,
  years,
  living: st.pawns.filter((p) => p.alive).length,
  villages: st.villages.filter((v) => !v.gone).length,
  marriages,
  journeys: Object.fromEntries(
    Object.entries(byKind).map(([k, v]) => [
      k,
      {
        perYear: v.n / years,
        meanDays: +(v.days / v.n).toFixed(1),
        mostDays: +v.most.toFixed(1),
        died: v.died,
        hungry: v.hungry,
        open: v.open,
      },
    ]),
  ),
  journeysPerYear: all.length / years,
  kinGifts: gifts,
  visits: {
    perYear: visits.length / years,
    meanDays: visits.length ? +(visits.reduce((s, o) => s + o.days, 0) / visits.length).toFixed(1) : 0,
    marriedAfter: visits.length ? +(wedAfter / visits.length).toFixed(2) : 0,
  },
  counters,
  moveReasons: reasons,
  hours: (st.t - t0) / 1,
};
if (json) console.log(JSON.stringify(out));
else console.log(JSON.stringify(out, null, 2));
