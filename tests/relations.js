// @suite integration
// Relationships (sim/relations): compatibility, opinion derived from the bond, affinity (compatibility shown as a tie grows) and timed
// memories within their caps (VB-240), close friend and enemy bands told once and checked again each season, memories that fade and are
// forgotten (once a season), and death ending relationships.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  R = VB['sim/relations'],
  Ties = VB['sim/ties'],
  { YEAR_DAYS, SEASON_DAYS, DAY } = VB['sim/rules'],
  { SOCIAL } = VB['sim/ties'];
const { generated } = require('./lib/worlds.js');
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('RELATIONS FAIL:', m);
  }
};
const island = generated(7, { cols: 120, rows: 85 });
const st = Sim.seed(island, 7, 'heirs');
st.naturalDeaths = false;

// compatibility: symmetric, fixed, within -1..1, about 0 on average
const ids = st.pawns.filter((p) => p.alive).map((p) => p.id);
let sum = 0,
  n = 0;
for (const a of ids)
  for (const b of ids)
    if (a < b) {
      const c = R.compat(st, a, b);
      sum += c;
      n++;
      check(c >= -1 && c <= 1, `compat(${a}, ${b}) = ${c}`);
      check(c === R.compat(st, b, a) && c === R.compat(st, a, b), `compat(${a}, ${b}) not symmetric or not fixed`);
    }
check(Math.abs(sum / n) < 0.25, `mean compatibility ${(sum / n).toFixed(2)} over ${n} pairs`);

// two adults of different households with no kin between them
const adults = st.pawns.filter((p) => p.alive && p.age >= 18);
let a = null,
  b = null;
for (const x of adults)
  for (const y of adults)
    if (!a && x.household !== y.household && R.bond(st, x.id, y.id) === null) {
      a = x;
      b = y;
    }
check(a && b, 'two unrelated adults of different households');
check(R.opinionOf(st, a.id, b.id) === 0 && !a.rel.has(b.id), 'strangers start at opinion 0 with no record');

// affinity: the pair's compatibility, shown in full once a's tie to b reaches SOCIAL.affinity.known (VB-240)
const K = SOCIAL.memories,
  AF = SOCIAL.affinity,
  told = (p, kind) => Sim.recordOf(st, { pawn: p.id, life: true }).filter((e) => e.kind === kind).length;
const cab = R.compat(st, a.id, b.id);
Ties.addTie(st, a.id, b.id, AF.known / 2);
check(
  Math.abs(R.opinionOf(st, a.id, b.id) - (AF.weight * cab) / 2) < 1e-9,
  `half known: ${R.opinionOf(st, a.id, b.id)}, compat ${cab}`,
);
Ties.addTie(st, a.id, b.id, AF.known);
check(
  Math.abs(R.opinionOf(st, a.id, b.id) - AF.weight * cab) < 1e-9,
  `known well, the whole affinity: ${R.opinionOf(st, a.id, b.id)}`,
);
check(
  R.opinionOf(st, b.id, a.id) === 0 && !a.rel.has(b.id),
  'opinion has a direction: b does not know a; a tie makes no record',
);
// a compatible stranger met at work: close friends once known well enough, told once
const unrelated = (x) =>
  x.alive && x !== a && x !== b && x.household !== a.household && R.bond(st, a.id, x.id) === null;
const cf = adults.find((x) => unrelated(x) && R.compat(st, a.id, x.id) > SOCIAL.closeFriend / AF.weight + 0.02);
check(cf, 'a stranger compatible enough to be a close friend');
for (let k = 0; k < (2 * AF.known) / SOCIAL.ties.work; k++) R.workedTogether(st, [a.id, cf.id]);
check(
  told(a, 'closeFriend') === 1 && a.bands.get(cf.id) === 1,
  `became close friends told ${told(a, 'closeFriend')} times`,
);
check(
  R.opinionWord(R.opinionOf(st, a.id, cf.id)) === 'close friend',
  `word ${R.opinionWord(R.opinionOf(st, a.id, cf.id))}`,
);
// with nothing touching the pair, the tie fades; the season's pass checks the band again, and leaving it is no news
a.tieT -= 3 * YEAR_DAYS * DAY;
R.fadeRelations(st);
check(!a.bands.has(cf.id) && told(a, 'closeFriend') === 1, `left close friendship at ${R.opinionOf(st, a.id, cf.id)}`);
a.tieT += 3 * YEAR_DAYS * DAY;
// memories of things that happened, each within its cap; enough of them make an enemy, told once
const c = adults.find((x) => unrelated(x) && x !== cf);
a.traits[VB['sim/traits'].IDX.honour] = 0.5; // a breach felt as at 0.5 (VB-520: 0.5 to 1.5 times by honour; tests/traitacts.js)
for (let k = 0; k < 5; k++) {
  R.remember(st, a.id, c.id, 'claim');
  R.remember(st, a.id, c.id, 'refusedMatch');
}
check(
  Math.abs(a.rel.get(c.id).mem.claim.v - K.claim.cap) < 1e-9,
  `claims capped at ${K.claim.cap}: ${a.rel.get(c.id).mem.claim.v}`,
);
const o = R.opinionOf(st, a.id, c.id),
  aff = AF.weight * R.compat(st, a.id, c.id) * Math.min(1, Ties.tieOf(st, a.id, c.id) / AF.known);
check(
  Math.abs(o - Math.max(-1, K.claim.cap + K.refusedMatch.cap + aff)) < 1e-9,
  `opinion ${o}, wanted the sum of both caps and affinity ${aff}`,
);
check(
  told(a, 'enemy') === 1 && a.bands.get(c.id) === -1,
  `became the enemy told ${told(a, 'enemy')} times, band ${a.bands.get(c.id)}`,
);
check(R.opinionWord(o) === 'enemy', `word ${R.opinionWord(o)}`);
check(
  R.reasonsOf(st, a.id, c.id)
    .slice(0, 2)
    .map((x) => x.label)
    .join() === 'Took our claim,Refused the match I made',
  'reasons, largest first',
);

// the bond: kin and housemates start above 0
const hh = st.households.find((h) => !h.dissolved && h.members.length >= 3),
  [h0, h1] = hh.members;
check(R.opinionOf(st, h0, h1) > 0 && R.bond(st, h0, h1) !== null, `housemates ${h0}, ${h1}: ${R.bond(st, h0, h1)}`);

// the reasons add up to the opinion, but for its clamp: a child's nature is not held against it, and an heir kept waiting says so
{
  const sums = (x, y, what) => {
    const s = R.reasonsOf(st, x, y).reduce((t, r) => t + r.value, 0),
      seen = R.opinionOf(st, x, y);
    check(Math.abs(Math.max(-1, Math.min(1, s)) - seen) < 0.006, `${what}: reasons ${s}, opinion ${seen}`);
  };
  const young = st.pawns.filter((p) => p.alive && p.age < 10),
    child = young.find((p) => adults.some((q) => R.compat(st, q.id, p.id) < -0.3)),
    adult = adults.find((q) => R.compat(st, q.id, child.id) < -0.3);
  adult.ties.set(child.id, 10); // lint-allow: owner a constructed state
  sums(adult.id, child.id, 'a child it does not get on with');
  adult.ties.delete(child.id); // lint-allow: owner a constructed state
  const kept = st.households.find((h) => !h.dissolved && h.holder !== null && h.members.length > 1),
    heir = kept.members.find((id) => id !== kept.holder),
    was = kept.expected;
  kept.expected = { heir, since: st.t - 6 * YEAR_DAYS * DAY }; // lint-allow: owner a constructed state
  sums(heir, kept.holder, 'an heir kept waiting');
  check(
    R.reasonsOf(st, heir, kept.holder).some((r) => r.label === 'Has not handed on the farm' && r.value < 0),
    'the grudge has a row of its own',
  );
  kept.expected = was; // lint-allow: owner a constructed state
}

// memories fade linearly and are forgotten once gone
const half = R.memNow(st, 'claim', { v: -0.4, t: st.t - (K.claim.days * DAY) / 2 });
check(Math.abs(half + 0.2) < 1e-9, `half-way through, a memory is at half: ${half}`);
R.remember(st, a.id, b.id, 'bull');
Sim.advance(st, (K.bull.days + 1) * DAY);
R.fadeRelations(st);
check(
  !a.rel.has(b.id) || !a.rel.get(b.id).mem.bull,
  `a record with no memories left is dropped: ${JSON.stringify(a.rel.get(b.id))}`,
);
check(checkState(st).length === 0, 'invariants: ' + checkState(st).slice(0, 3).join('; '));

// death ends the relationships of others with the dead
R.remember(st, a.id, b.id, 'bull');
R.remember(st, b.id, a.id, 'bull');
b.bands.set(a.id, 1);
a.bands.set(b.id, 1);
Sim.killPawn(st, b.id, 'killed');
check(!a.rel.has(b.id) && b.rel.size === 0 && !a.bands.has(b.id) && b.bands.size === 0, 'death ends relationships');
check(checkState(st).length === 0, 'invariants after a death: ' + checkState(st).slice(0, 3).join('; '));
// talk (VB-061): two pawns standing together outdoors in waking hours talk, and their tie grows by SOCIAL.ties.talk; it leaves no memory
const S = VB['sim/encounters'],
  T = SOCIAL.talk,
  TIES = SOCIAL.ties,
  free = adults.filter((x) => x.alive && x !== b && x !== c && st.agents[x.id].away === undefined), // not away on a road (sim/journeys)
  // two with no memories of each other, so that a memory after the talk is the talk's (VB-446, VB-312: the first two came to have one)
  pair = (() => {
    for (const x of free) for (const y of free) if (x !== y && !x.rel.has(y.id) && !y.rel.has(x.id)) return [x, y];
    return free.slice(0, 2);
  })(),
  [ta, tb] = pair.map((x) => st.agents[x.id]);
const stand = () => {
  for (const [g, dx] of [
    [ta, 0],
    [tb, 4],
  ]) {
    VB['sim/agents'].release(st, g);
    VB['sim/agents'].standStill(st, g);
    g.inside = false;
    g.carry = null;
    g.x = 5000 + dx;
    g.y = 5000;
  }
};
const tie0 = Ties.tieOf(st, pair[0].id, pair[1].id),
  talks0 = st.talks;
for (const ag of st.agents) if (ag !== ta && ag !== tb) ag.inside = true; // nobody else outdoors
let hours = 0;
ta.talk = null;
while (!(ta.talk && ta.talk.with === pair[1].id) && hours < 40) {
  stand();
  R.talkHour(st, 10, S.outdoors(st, VB['sim/pose'].placeOf));
  hours++;
}
check(st.talks > talks0 && ta.talk, `no talk in ${hours} hours together`);
// a talk leaves no memory (VB-240), but cross words may turn to a quarrel both remember (VB-520)
const memsOf = (x, y) => Object.keys(x.rel.has(y.id) ? x.rel.get(y.id).mem : {});
check(
  [memsOf(pair[0], pair[1]), memsOf(pair[1], pair[0])].every(
    (m) => m.length === 0 || (ta.talk.kind === 'crossWords' && m.join() === 'quarrel'),
  ),
  `a talk (${ta.talk && ta.talk.kind}) leaves no memory but a quarrel: ${memsOf(pair[0], pair[1])} (VB-240, VB-520)`,
);
check(
  ['chat', 'goodTalk', 'crossWords'].includes(ta.talk.kind) && ta.talk.kind === tb.talk.kind,
  `the bubble's kind: ${ta.talk.kind}`,
);
const grew = (Ties.tieOf(st, pair[0].id, pair[1].id) - tie0) / TIES.talk; // housemates indoors talk too, so count the pair's talks by its tie
check(grew >= 1 - 1e-9 && Math.abs(grew - Math.round(grew)) < 1e-9, `the tie grew by ${grew} talks' worth`);
check(
  ta.talk && ta.talk.with === pair[1].id && tb.talk.with === pair[0].id && ta.talk.until - ta.talk.at === T.bubbleHours,
  'the bubble names the other',
);
const before = st.talks;
stand();
R.talkHour(st, 23, S.outdoors(st, VB['sim/pose'].placeOf));
stand();
R.talkHour(st, 3, S.outdoors(st, VB['sim/pose'].placeOf));
check(st.talks === before, 'no talk at night');
// in a busy hour each pawn is in one talk at most
// one away from home (sim/journeys) is left on its road: standing it still here would break its stay
for (const ag of st.agents) {
  ag.talk = null;
  if (st.pawns[ag.id].alive && ag.away === undefined) {
    VB['sim/agents'].release(st, ag);
    VB['sim/agents'].standStill(st, ag);
    ag.inside = false;
    ag.carry = null;
    ag.x = 6000 + (ag.id % 5) * 6;
    ag.y = 6000;
  }
}
const t1 = st.talks;
R.talkHour(st, 10, S.outdoors(st, VB['sim/pose'].placeOf));
const talking = st.agents.filter((ag) => ag.talk).length;
check(st.talks > t1 && talking === 2 * (st.talks - t1), `${st.talks - t1} talks, ${talking} pawns talking`);
check(checkState(st).length === 0, 'invariants after talk: ' + checkState(st).slice(0, 3).join('; '));

// company: an idle pawn joins someone it likes who idles in its village, never someone it dislikes
const A = VB['sim/agents'],
  seek0 = SOCIAL.seek,
  vill = (p) => Sim.settlementIdOf(st, p);
SOCIAL.seek = 4; // past the sociability trait's 0.25 to 0.75 (VB-520): it always seeks, whatever the run before drew
const [x, fr, foe] = (() => {
  const home = (q) => q.alive && st.agents[q.id].away === undefined; // not away on a road (sim/journeys)
  for (const p of adults) {
    if (!home(p)) continue;
    const same = adults.filter((q) => home(q) && q !== p && vill(q) === vill(p) && R.bond(st, p.id, q.id) === null);
    const liked = same.find((q) => R.compat(st, p.id, q.id) > 0.2),
      other = same.find((q) => q !== liked);
    if (liked && other) return [p, liked, other];
  }
  return [];
})();
check(x && fr && foe, 'three unrelated adults of one village');
Ties.addTie(st, x.id, fr.id, AF.known);
for (let k = 0; k < 5; k++) {
  R.remember(st, x.id, foe.id, 'claim');
  R.remember(st, x.id, foe.id, 'refusedMatch');
}
const home = st.farmsteads[st.households[x.household].farmstead].house,
  hx = st.w.hx[home],
  hy = st.w.hy[home];
for (const ag of st.agents) {
  ag.inside = true;
  ag.talk = null;
}
const idleAt = (p, dx) => {
  const g = st.agents[p.id];
  VB['sim/agents'].release(st, g);
  VB['sim/agents'].standStill(st, g);
  g.inside = false;
  g.x = hx + dx;
  g.y = hy;
};
idleAt(fr, 40);
st.idlers = null; // the hour's idlers are a cache (sim/relations): the test placed them by hand
const ax = st.agents[x.id];
VB['sim/pastimes'].ownTime(st, ax); // the planner's idle choice (VB-168; company, VB-1552)
const end = ax.path[ax.path.length - 1];
check(
  Math.abs(end[0] - (hx + 40)) <= 8 && Math.abs(end[1] - hy) <= 4,
  `walks to the friend: ends at ${end.slice(0, 2).map(Math.round)}, friend at ${hx + 40},${hy}`,
);
st.agents[fr.id].inside = true;
idleAt(foe, 40);
st.idlers = null;
check(R.companyFor(st, ax) === null, 'never joins someone it dislikes');
SOCIAL.seek = seek0;

// familiarity (VB-127): stored on the pawn's own decay scale, read as halving every year; put back on today's scale without change
const TS = SOCIAL.ties,
  YEAR = YEAR_DAYS * DAY,
  [f0, f1] = adults.filter((p) => p.alive && p.id !== x.id).map((p) => p.id);
const fp = st.pawns[f0],
  tieT0 = fp.tieT;
fp.ties.delete(f1);
Ties.raiseTie(st, f0, f1, 3);
check(Math.abs(Ties.tieOf(st, f0, f1) - 3) < 1e-9, `a raised tie reads 3: ${Ties.tieOf(st, f0, f1)}`);
fp.tieT -= YEAR; // as if the scale had started a year earlier: the same stored weight is a year older
check(Math.abs(Ties.tieOf(st, f0, f1) - 1.5) < 1e-9, `a year on, it reads half: ${Ties.tieOf(st, f0, f1)}`);
Ties.addTie(st, f0, f1, TS.talk);
check(
  Math.abs(Ties.tieOf(st, f0, f1) - 1.5 - TS.talk) < 1e-9,
  `a talk adds ${TS.talk} as of now: ${Ties.tieOf(st, f0, f1)}`,
);
const atDay = [...fp.ties.keys()].map((j) => [j, Ties.tieOf(st, f0, j)]);
Ties.renormalise(st, fp);
check(fp.tieT === st.t && tieT0 <= st.t, `renormalised: tieT ${fp.tieT}, now ${st.t}`);
check(
  atDay.every(([j, v]) =>
    fp.ties.has(j) ? Math.abs(Ties.tieOf(st, f0, j) - v) < 1e-9 * Math.max(1, v) : v < TS.forget || !st.pawns[j].alive,
  ),
  'renormalising keeps every tie as it was, and drops those under TIES.forget and those to the dead',
);
R.dailyTies(st);
// the kin floor, once a season: raised with a season's fading to spare, kin are still at the floor at the pawn's next turn
const kin0 = VB['sim/records'].kinNear(st, f0).filter((q) => st.pawns[q].alive);
check(kin0.length > 0, 'a pawn with living near kin');
for (const q of kin0) {
  fp.ties.delete(q);
  Ties.floorKin(st, f0, q);
}
fp.tieT -= SEASON_DAYS * DAY - 1e-6; // a season on, less a moment
for (const q of kin0)
  check(Ties.tieOf(st, f0, q) >= TS.kin - 1e-9, `kin ${q} at ${Ties.tieOf(st, f0, q)} a season after the floor`);
fp.tieT += SEASON_DAYS * DAY - 1e-6;
// waking hours at home: two housemates both inside for every talk hour grow by TIES.home over the day
const hm = st.households.find(
  (h) => !h.dissolved && h.members.length >= 2 && h.members.every((m) => st.pawns[m].alive),
);
const [m0, m1] = hm.members,
  home0 = Ties.tieOf(st, m0, m1);
for (const id of st.living) st.pawns[id].homeHours = 0;
for (const ag of st.agents) {
  ag.inside = st.pawns[ag.id].household === hm.id;
  ag.talk = null;
}
const hf = st.farmsteads[hm.farmstead].house;
for (const m of hm.members) {
  st.agents[m].x = st.w.hx[hf] - 12;
  st.agents[m].y = st.w.hy[hf] + 14;
} // by the door of their own house (VB-561)
const talks1 = st.talks;
for (let h = 0; h < DAY; h++) {
  for (const ag of st.agents) ag.inside = st.pawns[ag.id].household === hm.id;
  R.talkHour(st, h, S.outdoors(st, VB['sim/pose'].placeOf));
}
check(st.pawns[m0].homeHours === T.to - T.from, `the talk hours counted at home: ${st.pawns[m0].homeHours}`);
const talked = Ties.tieOf(st, m0, m1) - home0;
R.dailyTies(st);
const homeGain = Ties.tieOf(st, m0, m1) - home0 - talked;
check(Math.abs(homeGain - (TS.home * (T.to - T.from)) / DAY) < 1e-6, `a day at home adds ${homeGain}`);
check(st.pawns[m0].homeHours === 0, 'the hours start again at midnight');
check(st.talks >= talks1, 'housemates talk at home');
// a job finished together
const job0 = Ties.tieOf(st, m0, m1);
R.workedTogether(st, [m0, m1]);
check(
  Math.abs(Ties.tieOf(st, m0, m1) - job0 - TS.work) < 1e-9 && Ties.tieOf(st, m1, m0) > 0,
  'a job finished together adds TIES.work',
);
// the cap: at most TIES.cap ties; a new tie stronger than the weakest replaces it, a weaker one is not kept, kin always are
const cp = st.pawns[f0],
  others = st.pawns.filter((p) => p.alive && p.id !== f0 && !VB['sim/records'].kinNear(st, f0).includes(p.id));
const fake = [];
for (const [j, w] of cp.ties) cp.ties.set(j, w + 2); // all real ties above the fakes
for (let k = 0; cp.ties.size < TS.cap; k++) {
  const id = 100000 + k;
  fake.push(id);
  cp.ties.set(id, 1 + k * 1e-3);
} // ids beyond the pawns, removed below
const weakest = fake.length ? fake[0] : null,
  newcomer = others.find((p) => !cp.ties.has(p.id));
if (weakest !== null && newcomer) {
  Ties.addTie(st, f0, newcomer.id, 0.1);
  check(!cp.ties.has(newcomer.id) && cp.ties.size === TS.cap, 'a tie weaker than the weakest is not kept at the cap');
  Ties.addTie(st, f0, newcomer.id, 5);
  check(
    cp.ties.has(newcomer.id) && !cp.ties.has(weakest) && cp.ties.size === TS.cap,
    'a stronger tie replaces the weakest at the cap',
  );
}
for (const id of fake) cp.ties.delete(id);
// the cap, case by case (VB-238), on a cap set to the ties each case holds
{
  const cap0 = TS.cap,
    kinNear = VB['sim/records'].kinNear,
    owner = st.pawns.find((p) => p.alive && kinNear(st, p.id).length >= 3);
  const kin = kinNear(st, owner.id),
    oldTies = owner.ties,
    scale = Math.pow(2, (owner.tieT - st.t) / VB['sim/rules'].YEAR);
  const [s0, s1, s2] = st.pawns.filter((p) => p.alive && p.id !== owner.id && !kin.includes(p.id)).map((p) => p.id);
  const run = (setup, who, w) => {
    // the ties as listed (id, weight), the cap their number; `who` arrives at weight w; the ties after
    owner.ties = new Map(setup);
    TS.cap = owner.ties.size;
    Ties.addTie(st, owner.id, who, w * scale);
    return owner.ties;
  };
  try {
    let t = run(
      [
        [kin[0], 1],
        [kin[1], 2],
      ],
      s0,
      9,
    );
    check(!t.has(s0) && t.size === 2, 'all kin at the cap: a stranger is not kept, however strong');
    t = run(
      [
        [kin[0], 1],
        [kin[1], 2],
      ],
      kin[2],
      0.1,
    );
    check(t.has(kin[2]) && t.size === 3, 'all kin at the cap and kin arrives: kept, over the cap');
    t = run(
      [
        [s0, 3],
        [s1, 1],
      ],
      s2,
      0.5,
    );
    check(!t.has(s2) && t.has(s1) && t.size === 2, 'a stranger weaker than the weakest is not kept');
    t = run(
      [
        [s0, 3],
        [s1, 1],
      ],
      s2,
      1,
    );
    check(!t.has(s2) && t.size === 2, 'a stranger no stronger than the weakest is not kept');
    t = run(
      [
        [s0, 3],
        [s1, 1],
      ],
      s2,
      2,
    );
    check(t.has(s2) && !t.has(s1) && t.has(s0), 'a stronger stranger takes the weakest place');
    t = run(
      [
        [kin[0], 0.1],
        [s1, 4],
      ],
      s2,
      5,
    );
    check(
      t.has(s2) && t.has(kin[0]) && !t.has(s1),
      'kin against strangers: the weakest that may be dropped is the stranger, though kin is weaker',
    );
    t = run(
      [
        [kin[0], 5],
        [s1, 4],
      ],
      kin[1],
      0.1,
    );
    check(
      t.has(kin[1]) && t.has(kin[0]) && !t.has(s1),
      'kin arriving at the cap takes the weakest stranger, even if weaker',
    );
  } finally {
    TS.cap = cap0;
    owner.ties = oldTies;
  }
}
check(checkState(st).length === 0, 'invariants after familiarity: ' + checkState(st).slice(0, 3).join('; '));
// VB-1125: the age gap takes nothing off a parent and child; it still does between two unrelated pawns
{
  const kid = st.pawns.find(
    (p) => p.father !== null && st.pawns[p.father].born < p.born - 30 * VB['sim/rules'].YEAR_DAYS * VB['sim/rules'].DAY,
  );
  if (kid) {
    const par = st.pawns[kid.father],
      c1 = R.compat(st, kid.id, par.id),
      b0 = kid.born;
    kid.born = par.born;
    const c0 = R.compat(st, kid.id, par.id);
    kid.born = b0;
    check(c1 === c0, `parent and child: the gap changed compat ${c0} to ${c1}`);
  } else check(false, 'a child more than 30 years younger than its father');
  const x = st.pawns[a.id],
    y = st.pawns[b.id],
    yb = y.born;
  y.born = x.born - 40 * VB['sim/rules'].YEAR;
  const far = R.compat(st, x.id, y.id);
  y.born = yb;
  y.born = x.born;
  const same = R.compat(st, x.id, y.id);
  y.born = yb;
  check(far < same || same === -1 || far === -1, 'unrelated pawns 40 years apart lose to the age gap');
}
if (failed) process.exitCode = 1;
else
  console.log(
    `relations ok: ${n} pairs, mean compatibility ${(sum / n).toFixed(2)}; ${st.talks - t1} talks in one crowded hour`,
  );
