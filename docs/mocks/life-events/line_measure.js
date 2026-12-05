// Measures, in a populous run's record, the life events that a played line would see (item 7, 5 Dec 2026).
// Input: a JSON dump of the record and pawns (the 30-year run). Each holder at the start is taken as a played pawn; at its death the line goes to
// the next holder of its farm from its blood (the record's `inherited`), else its eldest living child, else it ends.
// Counted for the played pawn's own family (its spouse, its children): births, deaths, marriages, moves out, the succession.
// usage: node line_measure.js line-7.json [chronicle-out.json]
const d = require(require('path').resolve(process.argv[2])), Y = d.YEAR, T0 = d.t0, Tend = T0 + d.years * Y;
const P = d.pawns, rec = d.rec.filter((e) => e.t >= T0);
const kidsOf = new Map();
for (const p of P) for (const q of [p.father, p.mother]) if (q !== null) (kidsOf.get(q) || kidsOf.set(q, []).get(q)).push(p.id);
const spousesOf = new Map();
for (const e of d.rec) if (e.kind === 'married' && e.other !== undefined) for (const [a, b] of [[e.pawn, e.other], [e.other, e.pawn]]) (spousesOf.get(a) || spousesOf.set(a, []).get(a)).push(b);
const desc = (id, n = 6) => (n ? (kidsOf.get(id) || []).flatMap((k) => [k, ...desc(k, n - 1)]) : []);
const yr = (t) => Math.floor((t - T0) / Y);
function follow(h0) {
  let cur = h0, from = T0; const ev = [], heads = [{ id: h0, from: T0 }];
  while (true) {
    const p = P[cur], end = p.died === null || p.died >= Tend ? Tend : p.died;
    const fam = new Set([...(spousesOf.get(cur) || []), ...(kidsOf.get(cur) || [])]);
    for (const e of rec) {
      if (e.t < from || e.t >= end) continue;
      const who = e.pawn;
      if (e.kind === 'born' && (P[who].father === cur || P[who].mother === cur)) ev.push([e.t, 'birth', who]);
      else if (e.kind === 'died' && fam.has(who)) ev.push([e.t, P[who].father === cur || P[who].mother === cur ? (e.t - P[who].born < 15 * Y ? 'child_death' : 'grown_child_death') : 'spouse_death', who]);
      else if (e.kind === 'married' && e.other === undefined) continue;
      else if (e.kind === 'married' && (who === cur || e.other === cur)) ev.push([e.t, 'own_marriage', who]);
      else if (e.kind === 'married' && (fam.has(who) || fam.has(e.other))) ev.push([e.t, 'child_marriage', who]);
      else if ((e.kind === 'joined' && e.fromFarm !== undefined && e.reason !== 'marriage' || e.kind === 'left') && fam.has(who) && (P[who].father === cur || P[who].mother === cur))
        ev.push([e.t, e.kind === 'left' || e.reason === 'found' || e.reason === 'settle' ? 'child_moves_out' : e.reason === 'service' ? 'child_leaves_service' : 'child_other_move', who]);
    }
    if (end >= Tend) return { ev, heads, years: (Tend - T0) / Y, ended: false };
    ev.push([end, 'succession', cur]);
    const blood = new Set(desc(cur));
    const inh = rec.find((e) => e.kind === 'inherited' && e.t >= end - 1 && e.t <= end + Y && blood.has(e.pawn));
    const kids = (kidsOf.get(cur) || []).filter((k) => P[k].born <= end && (P[k].died === null || P[k].died > end)).sort((a, b) => P[a].born - P[b].born);
    const next = inh ? inh.pawn : kids[0];
    if (next === undefined) { ev.push([end, 'line_ended', cur]); return { ev, heads, years: (end - T0) / Y, ended: true }; }
    if (end - P[next].born < 15 * Y) ev.push([end, 'heir_minor', next]);
    heads.push({ id: next, from: end }); cur = next; from = end;
  }
}
const starts = d.rec.filter((e) => e.kind === 'holds' && e.t === T0).map((e) => e.pawn);
const tot = {}, lines = starts.map(follow); let years = 0, ended = 0, busy = 0;
for (const L of lines) {
  years += L.years; ended += L.ended;
  const yrs = new Set();
  for (const [t, k] of L.ev) { tot[k] = (tot[k] || 0) + 1; if (k !== 'heir_minor') yrs.add(yr(t)); }
  busy += yrs.size;
}
console.log(`seed ${d.seed}: ${lines.length} lines (the holders at the start) over ${d.years} years; ${years.toFixed(0)} line-years`);
console.log(`lines ended: ${ended} (${(100 * ended / lines.length).toFixed(0)}%); successions ${tot.succession || 0}`);
console.log('events per 10 years played:');
for (const [k, n] of Object.entries(tot).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(22)} ${(10 * n / years).toFixed(2)}`);
console.log(`years with at least one line event: ${(100 * busy / years).toFixed(0)}%`);
// the chronicle of the line with the most heads (or events), for the mock
if (process.argv[3]) {
  const L = [...lines].sort((a, b) => b.heads.length - a.heads.length || b.ev.length - a.ev.length)[0];
  const sy = (t) => Math.floor((t - T0) / Y) + 1; // the shown year: 1 at the start
  const name = (id) => P[id].name;
  const h0 = L.heads[0].id, anc = [];
  for (let a = P[h0].father ?? P[h0].mother, n = 0; a !== null && a !== undefined && n < 3; a = P[a].father ?? P[a].mother, n++) anc.unshift(a);
  const gens = [...anc.map((a) => ({ id: a, held: null })), ...L.heads.map((h) => ({ id: h.id, held: h.from }))].map((g, i, all) => {
    const p = P[g.id], mine = L.ev.filter((e) => e[0] >= (g.held ?? Infinity) && (i + 1 >= all.length || e[0] < (all[i + 1].held ?? Infinity)));
    const kids = (kidsOf.get(g.id) || []);
    const c = (k) => mine.filter((e) => e[1] === k).length;
    return {
      name: p.name, from: sy(p.born), to: p.died === null || p.died >= Tend ? null : sy(p.died), age: p.died !== null && p.died < Tend ? Math.floor((p.died - p.born) / Y) : null,
      spouse: (spousesOf.get(g.id) || []).length > 0, held: g.held === null ? 0 : 1,
      kids: g.held === null ? kids.length : c('birth') || kids.length, young: g.held === null ? kids.filter((k) => P[k].died !== null && P[k].died - P[k].born < 15 * Y).length : c('child_death'),
      wed: c('child_marriage'), moved: c('child_moves_out') + c('child_leaves_service'),
      keep: i === 0 ? 'stone' : null,
    };
  });
  const lanes = L.heads.map((h, i) => {
    const p = P[h.id], nxt = L.heads[i + 1];
    return { from: sy(p.born), to: p.died === null || p.died >= Tend ? null : sy(p.died), heldFrom: sy(h.from), heldTo: nxt ? sy(nxt.from) : null,
      ev: L.ev.filter((e) => e[0] >= h.from && (!nxt || e[0] < nxt.from) && e[1] !== 'heir_minor' && e[1] !== 'succession').map((e) => ({ y: sy(e[0]) + ((e[0] - T0) % Y) / Y,
        k: { birth: 'child', child_death: 'grieving', grown_child_death: 'grieving', spouse_death: 'grieving', own_marriage: 'married', child_marriage: 'married', child_moves_out: 'moved', child_leaves_service: 'moved', child_other_move: 'moved', line_ended: 'grieving' }[e[1]], big: e[1] === 'own_marriage', kind: e[1], who: name(e[2]) })) };
  });
  const firstHold = L.heads[1];
  const out = { seed: d.seed, farm: (rec.find((e) => e.kind === 'holds' && e.pawn === h0) || {}).farm, t0: Math.min(...lanes.map((l) => l.from)), now: d.years + 1, gens, lanes,
    world: [], heads: L.heads.map((h) => name(h.id)), entryOf: firstHold ? { heir: name(firstHold.id), dead: name(L.heads[0].id), y: sy(firstHold.from) } : null };
  require('fs').writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
  console.log('chronicle of', L.heads.map((h) => name(h.id)).join(' -> '));
}
