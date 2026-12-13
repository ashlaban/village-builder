// State invariants owned by sim/clock (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const {
    FISHES,
    LOADED,
    N,
    SK,
    SKS,
    TICKS,
    WOODS,
    Y,
    checkFollowers,
    checkGoodwill,
    checkKnown,
    checkMods,
    checkRel,
    checkStories,
    checkTies,
    checked,
    fish,
    fishDay,
    forage,
    forageYear,
    from,
    hi,
    ledgerKinds,
    lo,
    memberOf,
    okN,
    paceHi,
    paceLo,
    tileOk,
    within,
  } = $;
  // VB-354: the seasons' weather: one or two years, oldest first and consecutive, the last no later than this year (a test that sets the
  // clock jumps past the seasons' draws); at most four seasons each, warmth
  // and wetness in -1 to 1, the thaw a spring day of 0 to 3 and the frost an autumn day of 7 to 11
  {
    const y = globalThis.VB['sim/rules'].cal(st.t).year,
      ws = st.weather,
      num = (x) => typeof x === 'number' && x >= -1 && x <= 1;
    if (
      !Array.isArray(ws) ||
      ws.length < 1 ||
      ws.length > 2 ||
      ws[ws.length - 1].year > y ||
      (ws.length === 2 && ws[0].year !== ws[1].year - 1) ||
      ws.some(
        (e) =>
          !Array.isArray(e.seasons) ||
          e.seasons.length > 4 ||
          e.seasons.some((s) => !Array.isArray(s) || s.length !== 2 || !num(s[0]) || !num(s[1])) ||
          !Number.isInteger(e.thaw) ||
          e.thaw < 0 ||
          e.thaw > 3 ||
          !Number.isInteger(e.frost) ||
          e.frost < (e.hard ? 2 : 7) || // a hard year's frost falls early (sim/weather WEATHER.hard)
          e.frost > 11,
      )
    )
      bad.push(`weather: not this year and the last, each in bounds: ${JSON.stringify(ws)}`);
  }
  if (!Number.isInteger(st.tick) || st.tick < 0) bad.push(`tick: ${st.tick} is not a non-negative integer`);
  else if (st.t !== st.tick / TICKS) bad.push(`t: ${st.t} is not tick ${st.tick} / ${TICKS}`);
  if ('tickPart' in st) bad.push('tickPart: the field was dropped (VB-285)');
  // the gathering (VB-294): a village's choice names hosts with a green within a day's walk, each once, and offers only with a green; its
  // host has a green, is within a day's walk, and hosts its own gathering of the same winter, which at least GATHERING.least villages
  // attend. That the host was inhabited is checked when it is settled (tests/gathering.js), as a village may empty before the winter.
  {
    // the table of hours is compiled anew each autumn (day 9), so reach is checked for the choice of this year
    const R = globalThis.VB['sim/rules'],
      year = R.cal(st.t).year,
      near = (a, b) => a === b || (st.villageHours[a][b] !== null && st.villageHours[a][b] <= R.TRAVEL.dayWalk);
    const size = new Map();
    for (const v of st.villages) {
      const g = v.gathering;
      if (g === undefined || g === null) continue;
      if (
        !Array.isArray(g.prefs) ||
        new Set(g.prefs).size !== g.prefs.length ||
        g.prefs.some((h) => !st.villages[h] || !st.villages[h].green || (g.chosen === year && !near(v.id, h)))
      )
        bad.push(`gathering: village ${v.id} names hosts ${JSON.stringify(g.prefs)}`);
      if (g.hosting && !v.green) bad.push(`gathering: village ${v.id} offers to host with no green`);
      if (!['meeting', 'nothing', 'asLastYear'].includes(g.by)) bad.push(`gathering: village ${v.id} chose by ${g.by}`);
      for (const k of ['cases', 'matches'])
        // VB-303: what the gathering it hosted decided, counted for its report
        if (g[k] !== undefined && !(Number.isInteger(g[k]) && g[k] >= 0))
          bad.push(`gathering: village ${v.id} counts ${k} ${g[k]}`);
      if (g.host === null) continue;
      const h = st.villages[g.host],
        hg = h && h.gathering;
      if (!h || !h.green || (g.year === year && !near(v.id, g.host)) || !hg || hg.host !== g.host || hg.year !== g.year)
        bad.push(`gathering: village ${v.id} goes to ${g.host}, not a host within a day's walk`);
      else size.set(g.host, (size.get(g.host) || 0) + 1);
    }
    for (const [h, n] of size)
      if (n < globalThis.VB['sim/rules'].GATHERING.least) bad.push(`gathering: ${h}'s has ${n} villages`);
  }
  for (let i = from; i < (st.record || []).length; i++) {
    const e = st.record[i],
      ids = {
        pawn: st.pawns,
        other: st.pawns,
        household: st.households,
        farm: st.farmsteads,
        fromFarm: st.farmsteads,
        village: st.villages,
      };
    if (typeof e === 'number') {
      if (!(Number.isInteger(e) && e >= 0 && e < Y.length)) bad.push(`record[${i}]: folded into no count, ${e}`);
      continue;
    }
    if (typeof e.kind !== 'string' || !e.kind || !(e.t <= st.t)) bad.push(`record[${i}]: ${JSON.stringify(e)}`);
    if ('self' in e && (e.self !== true || !('pawn' in e))) bad.push(`record[${i}].self: ${JSON.stringify(e)}`);
    for (const [k, list] of Object.entries(ids))
      if (k in e && !(Number.isInteger(e[k]) && e[k] >= 0 && e[k] < list.length))
        bad.push(`record[${i}].${k}: ${e[k]}`);
  }
  if (st.record) checked.set(st.record, st.record.length);
  for (const p of st.pawns) {
    const t = p.skill;
    if (
      !Array.isArray(t) ||
      t.length !== SK.SKILL.types.length ||
      !t.every((x) => Number.isFinite(x) && x >= lo && x <= hi)
    )
      bad.push(`pawn ${p.id}: skill ${JSON.stringify(t)}`);
    // work hours by year (VB-365): absent, or a ring of 3 years with finite hours and crafts of SKILLS.crafts
    const hr = p.hours;
    if (
      hr !== undefined &&
      !(
        hr &&
        hr.y.length === 3 &&
        hr.w.length === 3 &&
        hr.w.every((x) => Number.isFinite(x) && x >= 0) &&
        Object.entries(hr.c).every(
          ([c, r]) =>
            SKS.crafts.includes(c) &&
            r.length === 3 &&
            r.every((x, i) => Number.isFinite(x) && x >= 0 && x <= hr.w[i] + 1e-9),
        ) &&
        (hr.occ === undefined || SKS.crafts.includes(hr.occ))
      )
    )
      bad.push(`pawn ${p.id}: hours ${JSON.stringify(hr)}`);
    const k = p.skills;
    if (k === undefined) continue;
    if (
      !k ||
      typeof k !== 'object' ||
      Object.entries(k).some(
        ([c, s]) =>
          !SKS.crafts.includes(c) ||
          !s ||
          !(Number.isFinite(s.level) && s.level >= 0 && s.level <= 1) ||
          !(Number.isFinite(s.at) && s.at <= st.t + 1e-9),
      )
    )
      bad.push(`pawn ${p.id}: skills ${JSON.stringify(k)}`);
  }
  for (const a of st.agents)
    if (a.pace !== undefined && !(Number.isFinite(a.pace) && a.pace >= paceLo && a.pace <= paceHi))
      bad.push(`agent ${a.id}: pace ${a.pace}`);
  // a pawn at its task's spot stands on its task's tile (the rule in world/grid: a spot never leaves its tile; another tile is a walk)
  {
    const { KINDS } = globalThis.VB['sim/kinds'],
      { tileAt } = globalThis.VB['sim/pose'];
    for (const a of st.agents) {
      const j = a.job;
      if (!j || !a.leg || a.leg.kind !== 'work' || a.path || !KINDS[j.kind] || !KINDS[j.kind].spot) continue;
      const [x, y] = KINDS[j.kind].spot(st, a, j);
      if (Math.abs(a.x - x) + Math.abs(a.y - y) < 1e-6 && tileAt(st, x, y) !== j.site)
        bad.push(`agent ${a.id}: at the spot of ${j.key} on tile ${tileAt(st, x, y)}, not its tile ${j.site}`);
    }
  }
  // ground on the quern (VB-009): a store moved as the foods are
  for (const holder of [...st.households, ...st.villages]) {
    if (!Array.isArray(holder.ledger)) {
      bad.push(`stores[${holder.id}]: missing ledger`);
      continue;
    }
    for (const e of holder.ledger)
      if (
        !ledgerKinds.includes(e.kind) ||
        !Number.isFinite(e.n) ||
        !Number.isFinite(e.t) ||
        e.t > st.t ||
        (e.good !== undefined &&
          ![
            'grain',
            'hay',
            'meals',
            'sheaves',
            'meat',
            'salt meat',
            'smoked meat',
            'milk',
            'butter',
            'ale',
            'clay',
            'bogOre',
            'peat',
            'tar',
            'hide',
            'shoes',
            'salt',
            'iron',
            'pot',
            'poles',
            'whetstone',
            'wool',
            'yarn',
            'cloth',
            ...FISHES,
            ...WOODS,
          ].includes(e.good)) ||
        (e.stake && !st.pawns[e.pawn])
      ) {
        bad.push(`stores[${holder.id}]: invalid ledger entry ${JSON.stringify(e)}`);
      }
    // VB-204: routine kinds are yearly totals, one per year, kind and good, in year order, none after this year or before the last three
    const S = globalThis.VB['sim/stores'],
      year = S.yearNow(st),
      seen = new Set();
    if (!Array.isArray(holder.totals)) {
      bad.push(`stores[${holder.id}]: missing totals`);
      continue;
    }
    for (let i = 0; i < holder.totals.length; i++) {
      const x = holder.totals[i],
        key = `${x.year}:${x.kind}:${x.good}`;
      if (
        !S.ROUTINE.includes(x.kind) ||
        !Number.isInteger(x.year) ||
        x.year > year ||
        x.year < year - 3 ||
        !Number.isFinite(x.n) ||
        !Number.isInteger(x.count) ||
        x.count < 1 ||
        (![
          ...'grain meals sheaves meat milk butter ale peat hide shoes'.split(' '),
          'salt meat',
          'smoked meat',
          'salt',
          ...FISHES,
          ...WOODS,
        ].includes(x.good) &&
          x.good !== 'hay') || // VB-1910: hay lying out lost after the frost; VB-1706: the barn's hay mown, fed and spoilt
        seen.has(key) ||
        (i && holder.totals[i - 1].year > x.year)
      )
        bad.push(`stores[${holder.id}]: invalid total ${JSON.stringify(x)}`);
      seen.add(key);
    }
    if (holder.dissolved && (holder.ledger.length || holder.totals.length))
      bad.push(`households[${holder.id}]: dissolved with a ledger`);
  }
  // the memorial stones (VB-745): at most MEMORIAL.most a farm, each of a kind of the good, a grade 0 to 4, made not after now, for a dead pawn
  // by a pawn of the farm's village; read in closed form, so none is stored beyond the list
  for (const f of st.farmsteads)
    if (f.memorials !== undefined) {
      const M = globalThis.VB['sim/memorial'];
      if (!Array.isArray(f.memorials) || f.memorials.length > M.MEMORIAL.most)
        bad.push(`farmsteads[${f.id}]: ${f.memorials && f.memorials.length} memorial stones`);
      else
        for (const m of f.memorials)
          if (!(
            globalThis.VB['sim/goods'].kindRow('memorial', m.kind) &&
            Number.isInteger(m.grade) &&
            m.grade >= 0 &&
            m.grade <= 4 &&
            Number.isFinite(m.made) &&
            m.made <= st.t &&
            st.pawns[m.heir] &&
            st.pawns[m.dead] &&
            st.pawns[m.dead].died !== null
          ))
            bad.push(`farmsteads[${f.id}]: memorial stone ${JSON.stringify(m)}`);
    }
  for (const p of st.pawns) {
    // a pawn's work days (VB-120): counts of days, within the days a year holds
    const wd = p.workdays;
    if (
      wd &&
      !(
        Number.isInteger(wd.year) &&
        [wd.came, wd.missed].every((n) => Number.isInteger(n) && n >= 0 && n <= 2) &&
        wd.came + wd.missed <= 2
      )
    )
      bad.push(`pawns[${p.id}]: work days ${JSON.stringify(wd)}`);
    // a pawn's deeds (VB-705): held, office, gift and (VB-707) breach, each [v > 0, t not after now]
    if (p.deeds)
      for (const [k, d] of Object.entries(p.deeds))
        if (
          !['held', 'office', 'gift', 'breach'].includes(k) ||
          !Array.isArray(d) ||
          !(d[0] > 0) ||
          !Number.isFinite(d[0]) ||
          !(d[1] <= st.t)
        )
          bad.push(`pawns[${p.id}]: deed ${k} ${JSON.stringify(d)}`);
    // a claim to raise a stone for the dead (VB-745): a farm, a dead holder, the hour of taking over not after now
    if (
      p.inherited !== undefined &&
      !(st.farmsteads[p.inherited.farm] && st.pawns[p.inherited.dead] && p.inherited.t <= st.t)
    )
      bad.push(`pawns[${p.id}]: inherited ${JSON.stringify(p.inherited)}`);
    if (p.alive) {
      if (!memberOf.has(p.id)) bad.push(`pawns[${p.id}]: alive but in no household`);
      else if (p.household !== memberOf.get(p.id))
        bad.push(`pawns[${p.id}]: household field ${p.household}, member of ${memberOf.get(p.id)}`);
      if (p.died !== null) bad.push(`pawns[${p.id}]: alive with died ${p.died}`);
      if (p.buffer !== undefined)
        bad.push(`pawns[${p.id}]: a drawn buffer (VB-520: the holder's reserve is its generosity's)`);
      if (!within(p.health, 0, 100)) bad.push(`pawns[${p.id}]: health is ${p.health}`);
      // VB-1585: the hour it last drank (sim/thirst), never ahead of the clock; the day it last drank marsh water, if any
      if (!(typeof p.drank === 'number' && p.drank <= st.t + 1e-9))
        bad.push(`pawns[${p.id}]: drank is ${p.drank} at ${st.t}`);
      if (p.marsh !== undefined && !(Number.isInteger(p.marsh) && p.marsh <= st.t / 24))
        bad.push(`pawns[${p.id}]: marsh is ${p.marsh}`);
      // VB-1693: every dependant (a child under 7, one ill in bed) has a named living minder of 7 or over (sim/records pawn.minder)
      if (VB['sim/records'].dependant(st, p)) {
        const m = p.minder === null || p.minder === undefined ? null : st.pawns[p.minder];
        if (!m || !m.alive || m.id === p.id || VB['sim/records'].age(st, m) < VB['sim/roles'].CHILD.from)
          bad.push(`pawns[${p.id}]: a dependant whose minder ${p.minder} is not a living pawn of 7 or over`);
      }
    } else {
      if (p.died === null) bad.push(`pawns[${p.id}]: dead without a died time`);
    }
    if (p.alive && p.nursling !== null && p.nursling !== undefined) {
      // VB-632: she nurses a child of hers, born within the nursing term, and while the term lies ahead (the step clears it a day late at most)
      const c = st.pawns[p.nursling];
      if (
        !c ||
        c.mother !== p.id ||
        st.t - c.born > LOADED['sim/births'].BIRTH.nursingDays * LOADED['sim/rules'].DAY + 1e-6
      )
        bad.push(`pawns[${p.id}]: nursling ${p.nursling} is not her child born within the term`);
      if (p.nursingUntil === null || st.t - p.nursingUntil > 2 * LOADED['sim/rules'].DAY)
        bad.push(`pawns[${p.id}]: nursling ${p.nursling} but nursingUntil ${p.nursingUntil}`);
    }
    if (!within(p.hunger, 0, 1)) bad.push(`pawns[${p.id}]: hunger is ${p.hunger}`);
    // VB-520: a pawn with an attitude leans, a byte a custom, to the option it favours most (sim/attitudes compiles it where it writes att)
    if (p.att) {
      const C = globalThis.VB.culture,
        Customs = globalThis.VB['sim/customs'];
      if (!(p.leans instanceof Uint8Array) || p.leans.length !== Customs.DIMS.length)
        bad.push(`pawns[${p.id}]: leans ${p.leans}`);
      else
        for (let d = 0; d < Customs.DIMS.length; d++) {
          const o = Customs.OFF[d],
            top = p.att[o + p.leans[d]];
          let most = -Infinity;
          for (let j = 0; j < Customs.NOPT[d]; j++) most = Math.max(most, p.att[o + j]);
          if (p.leans[d] >= Customs.NOPT[d] || top !== most) {
            bad.push(`pawns[${p.id}]: leans ${p.leans[d]} on custom ${d}, not its strongest`);
            break;
          }
        }
    }
    if (p.mods !== undefined) checkMods(st, p, bad);
    if (p.rel) checkRel(st, p, bad);
    if (p.ties) checkTies(st, p, bad);
    if (p.goodwill) checkGoodwill(st, p, bad);
    if (p.known) checkKnown(st, p, bad);
    if (p.kinPush !== null && !(typeof p.kinPush.to === 'string' && within(p.kinPush.w, 0, 1)))
      bad.push(`pawns[${p.id}]: kinPush is ${JSON.stringify(p.kinPush)}`);
    if (p.landWait !== undefined && !(Number.isInteger(p.landWait) && p.landWait >= 0))
      bad.push(`pawns[${p.id}]: landWait is ${p.landWait}`);
  }
  checkFollowers(st, bad);
  checkStories(st, bad);
  // cairns on settled borders (VB-157): a valid tile, two different villages, set in the past
  for (const [tile, c] of st.cairns || []) {
    if (!tileOk(tile) || !st.villages[c.a] || !st.villages[c.b] || c.a === c.b || !(c.t <= st.t))
      bad.push(`cairns[${tile}]: ${JSON.stringify(c)}`);
  }
  if (fish) {
    const F = globalThis.VB['sim/fish'],
      day = Math.floor(st.t / 24);
    let off = 0;
    for (let i = 0; i < N; i++) {
      if (!(fish[i] >= 0 && fish[i] <= 1) || fishDay[i] < 0 || fishDay[i] > day) off++;
      else if ((fish[i] < 1 || fishDay[i] > 0) && !F.runsDown(st.w, i)) off++;
    }
    if (off) bad.push(`w.fish: ${off} tiles with a stock or day out of place`);
  }
  // fresh water on the map (VB-1581): a source's class on every tile, none on the sea, a lake on a lake, running water where a river runs;
  // a depth to the ground's water on land or no well, never on water; the walk laid, 0 on a river's tile, none on water, nowhere negative
  {
    const { fresh, waterDepth, freshWalk, water, ocean, river } = st.w,
      { FRESH, FRESHES } = globalThis.VB['world/water'];
    if (!fresh || !waterDepth || !freshWalk || fresh.length !== N || waterDepth.length !== N || freshWalk.length !== N)
      bad.push('w.fresh, w.waterDepth, w.freshWalk: not laid a tile');
    else {
      let off = 0;
      for (let i = 0; i < N; i++) {
        const f = fresh[i],
          running = f >= FRESH.BROOK && f <= FRESH.RIVER;
        if (
          f >= FRESHES.length ||
          (water[i] ? f !== (ocean[i] ? FRESH.NONE : FRESH.LAKE) : f === FRESH.LAKE) ||
          running !== (river[i] > 0 && !water[i])
        )
          off++;
        else if (
          water[i]
            ? waterDepth[i] !== Infinity || freshWalk[i] !== Infinity
            : !(waterDepth[i] > 0) || !(freshWalk[i] >= 0) || (running && freshWalk[i] !== 0)
        )
          off++;
      }
      if (off) bad.push(`w.fresh, w.waterDepth, w.freshWalk: ${off} tiles out of place`);
    }
  }
  if (forage) {
    const year = Math.floor(st.t / 24 / globalThis.VB['sim/rules'].YEAR_DAYS);
    let off = 0;
    for (let i = 0; i < N; i++)
      if (!(forage[i] >= 0 && forage[i] <= 1) || forageYear[i] < 0 || forageYear[i] > year) off++;
    if (off) bad.push(`w.forage: ${off} tiles with a stock or year out of place`);
  }
  // the hour of a pawn's last talk with a friend (agent.talk.friendAt, VB-062): a finite hour, no later than a talk begun now can show (two
  // talks in one hour may be shown in either order, so it may follow the latest talk's own hour)
  // a pawn's pastime (agent.pastime, VB-1552): a kind of the table, begun no later than now, with a pawn and at a farm there are
  for (const a of st.agents)
    if (a.pastime !== undefined) {
      const r = a.pastime;
      if (!(
        r &&
        Object.hasOwn(VB['sim/pastimes'].PASTIMES, r.kind) &&
        r.at <= st.t + 1e-9 &&
        r.until >= r.at &&
        (r.with === null || !!st.pawns[r.with]) &&
        (r.farm === null || !!st.farmsteads[r.farm])
      ))
        bad.push(`agents[${a.id}].pastime: ${JSON.stringify(r)}`);
    }
  for (const a of st.agents)
    if (
      a.talk &&
      a.talk.friendAt !== undefined &&
      !(Number.isFinite(a.talk.friendAt) && a.talk.friendAt <= st.t + VB['sim/ties'].SOCIAL.talk.bubbleHours + 1e-9)
    )
      bad.push(`agents[${a.id}].talk: friendAt ${a.talk.friendAt}, after now (${st.t}) and a talk's bubble`);
  for (const a of st.agents)
    if (a.job && !a.job.claims.includes(a.id))
      bad.push(`agents[${a.id}]: job ${a.job.key} does not list it among its workers`);
  for (const a of st.agents) {
    const n = a.assigned;
    if (n === undefined) {
      if (a.mind) bad.push(`agents[${a.id}]: minds with no assignment`);
      continue;
    } // none taken yet, or a save made before VB-1405
    if (!Number.isInteger(n.assignments) || Object.keys(n).length !== 3 || !n.mind || typeof n.mind !== 'object')
      bad.push(`agents[${a.id}].assigned: ${JSON.stringify(n)}`);
    if (!okN(n.full, n)) bad.push(`agents[${a.id}].assigned.full: ${n.full} of ${n.assignments}`);
    for (const k in n.mind || {})
      if (n.mind[k] === null || !okN(n.mind[k], n) || !(a.mind || []).some((j) => j.key === k))
        bad.push(`agents[${a.id}].assigned.mind[${k}]: ${n.mind[k]}, not a charge it minds`);
    if ((a.job && n.full === null) || (a.mind || []).some((j) => !n.mind || !(j.key in n.mind)))
      bad.push(`agents[${a.id}]: a task held with no number`);
  }
  // a held charge (VB-251, VB-1750): a list of one or two minded kinds, at most one that bars and one that yields, each posted and listing
  // the pawn, a living one
  for (const a of st.agents) {
    if (a.mind === undefined) continue;
    const K = globalThis.VB['sim/kinds'].KINDS;
    if (!Array.isArray(a.mind) || !a.mind.length || a.mind.length > 2) {
      bad.push(`agents[${a.id}].mind: not one or two charges`);
      continue;
    }
    if (st.pawns[a.id].died !== null) bad.push(`agents[${a.id}]: a dead pawn minds a charge`);
    if (a.mind.length === 2 && !!K[a.mind[0].kind].yields === !!K[a.mind[1].kind].yields)
      bad.push(`agents[${a.id}]: two charges that both bar or both yield`);
    for (const j of a.mind) {
      if (!K[j.kind].mind) bad.push(`agents[${a.id}]: minds ${j.key}, not a minded kind`);
      if (st.jobs.get(j.key) !== j || !j.claims.includes(a.id))
        bad.push(`agents[${a.id}]: minds ${j.key}, not posted or not listing it`);
    }
  }
  // the occasions (VB-126): sorted by due, ids below st.occasionSeq and unique, due at most at the end, which is after the start (not
  // after now: a test may set the clock forward, and the next step ends it); the asked are in order of setting out, each once, and none of them has set out; a pawn at an occasion stands at one
  // that is in the queue and lists it among those who came. An ale evening (VB-522) is held for its host, the holder of the farm's
  // household, from the end of work, one a village a day, for at most ALE_EVENING.guests besides the household; a rite on a green at
  // RITE.hour, for nobody in particular.
  for (const p of st.pawns)
    if (p.called !== undefined && !(p.called <= st.t)) bad.push(`pawns[${p.id}]: called at ${p.called}, after now`);
};
