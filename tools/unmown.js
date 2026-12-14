// Why meadows stand unmown on autumn day 8 (VB-2189): populous on the small islands of tests/lib/probe.js, one line a meadow left in
// grass with its reason (no herd, hay enough, never posted, or posted and what the household's members did meanwhile).
// node tools/unmown.js SEED...
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { scenario } = require('../tests/lib/probe.js');
const M = VB['sim/meadows'],
  W = VB['sim/windows'];
const seeds = process.argv.slice(2).map(Number);
const tot = { meadows: 0, mown: 0 },
  reasons = {};
for (const seed of seeds) {
  const st = scenario('populous', seed);
  st.naturalDeaths = false;
  const info = new Map(); // meadow key -> {posted hours, kinds: {}}
  const end = 31 * Sim.DAY + 6;
  while (st.t < end) {
    Sim.advance(st, 1);
    const c = Sim.cal(st.t);
    const doy = c.season * 12 + c.sday;
    if (doy < W.HAYING[0]) continue;
    const hour = st.t % Sim.DAY;
    for (const f of st.farmsteads) {
      if (f.household === null) continue;
      const hh = st.households[f.household];
      if (!hh || (!hh.alive && hh.alive !== undefined)) continue;
      for (const m of f.meadows) {
        const k = `f${f.id}.m${m.id}`;
        let I = info.get(k);
        if (!I) info.set(k, (I = { posted: 0, claimed: 0, kinds: {}, wantedLast: null }));
        const j = st.jobs.get('mow:' + k);
        if (!j || m.stage !== 'grass') continue;
        I.posted++;
        if (j.claims.length) I.claimed++;
        if (hour >= 6 && hour < 20)
          for (const id of hh.members) {
            const a = st.agents[id];
            const kind = a.job ? a.job.kind : a.path ? 'walk' : 'none';
            I.kinds[kind] = (I.kinds[kind] || 0) + 1;
          }
      }
    }
  }
  for (const f of st.farmsteads) {
    if (f.household === null) continue;
    const hh = st.households[f.household];
    for (const m of f.meadows) {
      tot.meadows++;
      if (m.mown !== null) {
        tot.mown++;
        continue;
      }
      const I = info.get(`f${f.id}.m${m.id}`) || { posted: 0, kinds: {} };
      const wanted = M.hayWanted(st, f, hh);
      const need = Sim.winterNeed(st, hh);
      let why;
      if (!I.posted) why = wanted ? 'never posted, hay wanted' : need > 0 ? 'hay enough (never posted)' : 'no herd';
      else {
        const top = Object.entries(I.kinds)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([k, n]) => `${k} ${n}`)
          .join(', ');
        why = `posted ${I.posted}h claimed ${I.claimed}h${wanted ? '' : ' (now enough)'}: ${top}`;
        reasons['posted' + (wanted ? '' : ' now enough')] =
          (reasons['posted' + (wanted ? '' : ' now enough')] || 0) + 1;
      }
      if (!I.posted) reasons[why] = (reasons[why] || 0) + 1;
      console.log(
        `seed ${seed} ${f.name} m${m.id} hh${hh.id} (${hh.members.length} members, hay ${Math.round(hh.goods.hay)}/${Math.round(need)}, fields ${f.fields.length}): ${why}`,
      );
    }
  }
}
console.log(tot, reasons);
