// @suite soak founders 7
// @suite soak founders 42
// @suite soak heirs 7
// @suite soak heirs 42
// In the soak, beside the night's checks (Kim, 20 Dec 2026: the checks minimal, the long played games apart, never blocking them).
// Shared runs (Kim, 29 Nov: a night run takes 20 to 30 minutes at most, and each long game does as much as it can): one game a scenario
// and seed, on the tiny map (120 by 85), played a day at a time, with every check that only watches a game run on that one game. Each
// argument pair is its own process, so the four run side by side. Folded in here from the files that used to play their own games:
// - tests/invariants.js: the state invariants (tests/lib/invariants.js) after every game day (founders 20 years before, now 30);
// - tests/births.js: the births by decade, deaths by cause and population (reported, not asserted), the birth rules on every pawn born,
//   an agent for every pawn, and the same seed giving the same births (founders seed 7: the first 5 years played again; before, 50);
//   births.js played founders 7 and 42 for 50 years on the medium map, seed 7 twice;
// - tests/hunger.js --extended: founders' hungry days, deaths of hunger and marriages over the first 3 years (reported, not asserted).
// The populous scenario's invariants are watched in the fixtures' run (tools/fixtures.js WATCHED). A check that changes the game it runs
// on (tests/soil.js sets the fields' soil) keeps its own game.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim;
const { checkState } = require('./lib/invariants.js');
const [scenario, seedArg] = process.argv.slice(2),
  seed = Number(seedArg);
const YEARS = { founders: 30, heirs: 20 },
  REPLAY = 5; // years played; years played again for the same births
assert(Object.hasOwn(YEARS, scenario) && Number.isInteger(seed), 'usage: node tests/runs.js founders|heirs SEED');
const world = (sd) => {
  const it = G.generate(sd, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
const tag = `${scenario} seed ${seed}`;
let failed = 0;
const fail = (m) => {
  failed++;
  console.error(`RUNS FAIL: ${tag}: ${m}`);
};

// ---- the observers: each called after each game day (`day`), and at the run's end (`end`) ----
// the state invariants, every day; the first failing day stops the run (what follows it says nothing more)
const invariants = {
  day(st, d) {
    const bad = checkState(st);
    if (bad.length) {
      fail(
        `invariants on day ${d} (year ${Math.floor((d - 1) / Sim.YEAR_DAYS) + 1}):\n  ${bad.slice(0, 8).join('\n  ')}`,
      );
      return 'stop';
    }
  },
};
// births by decade, deaths by cause (reported); the birth rules on every pawn born, at the end
const births = {
  rows: [],
  pawns: 0,
  day(st, d) {
    if (d === 1) this.pawns = st.pawns.length;
    if (d % (10 * Sim.YEAR_DAYS)) return;
    const dec = d / (10 * Sim.YEAR_DAYS),
      since = st.t - 10 * Sim.YEAR,
      by = {};
    const nb = st.pawns.length - this.pawns,
      nd = st.pawns.filter((p) => p.died !== null && p.died > since).length;
    this.pawns = st.pawns.length;
    for (const p of st.pawns)
      if (p.died !== null && p.died > since) {
        const e = Sim.recordOf(st, { pawn: p.id, life: true }).find((x) => x.kind === 'died'),
          c = e ? e.cause : 'unknown';
        by[c] = (by[c] || 0) + 1;
      }
    const causes = Object.entries(by)
      .map(([k, n]) => `${k} ${n}`)
      .join(', ');
    this.rows.push(
      `years ${dec * 10 - 9}-${dec * 10}: ${nb} births, ${nd} deaths${causes ? ` (${causes})` : ''}, ${st.pawns.filter((p) => p.alive).length} alive`,
    );
  },
  end(st) {
    console.log(`${tag}, births:\n  ${this.rows.join('\n  ')}`);
    for (const p of st.pawns) {
      if (p.born < 0) continue; // on record before the start
      const m = st.pawns[p.mother],
        age = Math.floor((p.born - 36 * Sim.DAY - m.born) / Sim.YEAR); // at conception
      if (!(age >= 15 && age < 50)) fail(`conception at age ${age}`);
      // in marriage, or outside it from courting (VB-555): the child is told born outside marriage, with its father, at its birth
      const wed = st.unions.some((u) => u.a === p.father && u.b === p.mother && u.start <= p.born);
      const told = st.record.some(
        (e) => e && e.kind === 'bornOutside' && e.pawn === p.id && e.other === p.mother && e.by === p.father,
      );
      if (!(wed || told)) fail(`birth to an unmarried woman, not told born outside marriage: ${Sim.fullName(m)}`);
      if (p.father === null || p.household === null) fail('a newborn has both parents and a household');
    }
    if (st.agents.length !== st.pawns.length) fail('an agent for every pawn');
  },
};
// the same seed, the same births: the births of the first REPLAY years kept, and played again from a fresh seeding (founders 7 only)
const same = {
  born: null,
  day(st, d) {
    if (d === REPLAY * Sim.YEAR_DAYS) this.born = st.pawns.map((p) => p.born);
  },
  end() {
    if (!this.born) return;
    const again = Sim.seed(world(seed), seed, scenario);
    for (let k = 0; k < REPLAY * Sim.YEAR_DAYS; k++) Sim.advance(again, Sim.DAY); // stepped as the run was
    try {
      assert.deepStrictEqual(
        again.pawns.map((p) => p.born),
        this.born,
      );
    } catch {
      fail(`the same seed played again gave other births in its first ${REPLAY} years`);
    }
  },
};
// founders' first three years: hungry days, deaths (of hunger) and marriages (reported)
const hunger = {
  rows: [],
  at: null,
  mark(st) {
    this.at = {
      d: st.pawns.filter((p) => p.died !== null).length,
      h: st.households.reduce((s, h) => s + h.hungryDays, 0),
      u: st.unions.length,
    };
  },
  day(st, d) {
    if (d % Sim.YEAR_DAYS || d > 3 * Sim.YEAR_DAYS) return;
    const dead = st.pawns.filter((p) => p.died !== null && p.died > st.t - Sim.YEAR);
    const ofHunger = dead.filter((p) =>
      Sim.recordOf(st, { pawn: p.id, life: true }).some((e) => /hunger/.test(e.text || '')),
    );
    this.rows.push(
      `year ${d / Sim.YEAR_DAYS}: ${st.households.reduce((s, h) => s + h.hungryDays, 0) - this.at.h} hungry days, ` +
        `${st.pawns.filter((p) => p.died !== null).length - this.at.d} deaths (${ofHunger.length} of hunger), ${st.unions.length - this.at.u} marriages`,
    );
    this.mark(st);
  },
  end() {
    console.log(`${tag}, hunger:\n  ${this.rows.join('\n  ')}`);
  },
};

const watching = [
  invariants,
  births,
  ...(scenario === 'founders' ? [hunger] : []),
  ...(scenario === 'founders' && seed === 7 ? [same] : []),
];
const st = Sim.seed(world(seed), seed, scenario),
  days = YEARS[scenario] * Sim.YEAR_DAYS;
hunger.mark(st);
let d = 0;
for (d = 1; d <= days; d++) {
  Sim.advance(st, Sim.DAY);
  if (watching.map((o) => o.day && o.day(st, d)).includes('stop')) break;
}
for (const o of watching) if (o.end) o.end(st);
if (failed) process.exit(1);
console.log(
  `runs ok: ${tag}, ${Math.min(d, days) / Sim.YEAR_DAYS} years on the tiny map, watched by ${watching.length} checks`,
);
