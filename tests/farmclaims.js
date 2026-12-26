// @suite fast
// Claims on empty farms (VB-033, sim/farmclaims) on a tiny world: the hours to restore a farm by its condition; the old family's birthright
// when a farm empties, and its lapse; who may claim an empty farm, and in what order, under each option of the "Claims on empty farms" custom.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  FC = VB['sim/farmclaims'],
  CL = VB['sim/claims'],
  H = VB['sim/heirs'];
const { CROPS } = VB['sim/crops'];
const { setClock, moveClock } = require('./lib/clock.js');
const { CLAIMS, YEAR, TRAVEL } = VB['sim/rules'],
  { setPractice, tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('FARMCLAIMS FAIL:', m);
  }
};
// Fixtures jump time and call low-level acts directly; finish the coordinator's role refresh before checking a completed state.
const ok = (st, label) => {
  Sim.refreshRoles(st);
  const bad = checkState(st);
  check(!bad.length, `${label}: invariants: ${bad.slice(0, 2).join('; ')}`);
};
const out = [];

// ---- restoration hours: straight lines through 0 h at 100%, 20 h at 40%, 60 h at 15% and 120 h at 0% (Kim, 30 Oct) ----
{
  const want = [
    [1, 0],
    [0.9, 10 / 3],
    [0.4, 20],
    [0.3, 36],
    [0.15, 60],
    [0, 120],
  ];
  for (const [c, h] of want)
    check(Math.abs(FC.restoreHours(c) - h) < 1e-9, `restoreHours(${c}) = ${FC.restoreHours(c)}, wanted ${h}`);
  out.push('restoration 3.3 h at 90%, 36 h at 30%');
}

// A row of three villages: A (3 farms) and B (2 farms) 11 steps apart, C (1 farm) 33 steps from A, across a sound, out of walking reach
// (VB-290: claims reach CLAIMS.farmHours walking hours). B's second farm (household 4) empties.
// Its last holder's grown children are the old family: Gunhild 19 (married to Jöns 20 of B's other farm), Olof 21, and Brita 23, gone to
// serve in A. B's other villagers: Kerstin 23 and Cecilia 26. Gunnar of A, 30; Per of C, 22, out of reach.
function scene(rule) {
  const map = Array.from({ length: 10 }, () => '.'.repeat(30) + '~' + '.'.repeat(13));
  const st = tinyState(
    tinyWorld(map),
    [
      { at: [5, 5], farms: 3, sizes: [8, 8, 8] },
      { at: [16, 5], farms: 2, sizes: [8, 8] },
      { at: [38, 5], farms: 1, sizes: [8] },
    ],
    { seed: 3 },
  ); // seed 3 draws the cast (VB-1951 moved the draws)
  // the cast, by their place in the households the tiny world draws, renamed and given the ages of the scene: unmarried grown or
  // growing children of B's two farms, of A's first and of C's
  const kids = (hid, sex) =>
    st.households[hid].members
      .map((id) => st.pawns[id])
      .filter(
        (q) =>
          q.alive &&
          q.sex === sex &&
          q.id !== st.households[hid].holder &&
          Sim.spouseOf(st, q.id) === null &&
          (q.father === st.households[hid].holder || q.mother === st.households[hid].holder),
      );
  const hhOf = (v, k) => st.farmsteads[st.villages[v].farmsteads[k]].household;
  const cast = (q, given, age, days = 0) => {
    if (!q) throw new Error(`no one to play ${given}: draw the tiny world with another seed`);
    q.given = given;
    q.born = st.t - age * YEAR - days * VB['sim/rules'].DAY;
    q.age = age;
    return q.id;
  };
  const [d1, d2] = kids(4, 'f'),
    [s1] = kids(4, 'm'),
    [b1] = kids(hhOf(1, 0), 'm'),
    [c1, c2] = kids(hhOf(1, 0), 'f');
  const who = {
    gunhild: cast(d1, 'Gunhild', 19),
    olof: cast(s1, 'Olof', 21),
    brita: cast(d2, 'Brita', 23, 30),
    jons: cast(b1, 'Jöns', 20),
    kerstin: cast(c1, 'Kerstin', 23),
    cecilia: cast(c2, 'Cecilia', 26),
    gunnar: cast(kids(hhOf(0, 0), 'm')[0], 'Gunnar', 30),
    per: cast(kids(hhOf(2, 0), 'm')[0], 'Per', 22),
  };
  const empty = st.households[4],
    f = st.farmsteads[empty.farmstead],
    last = empty.holder;
  H.extinct(st, empty);
  const B0 = st.farmsteads[st.villages[1].farmsteads[0]].household,
    A0 = st.farmsteads[st.villages[0].farmsteads[0]].household;
  for (const id of [who.gunhild, who.olof]) if (st.pawns[id].household !== B0) H.moveTo(st, id, B0);
  H.moveTo(st, who.brita, A0);
  st.unions.push({ id: st.unions.length, a: who.jons, b: who.gunhild, start: st.t, end: null, kind: 'marriage' });
  VB['sim/graph'].wed(st, who.jons, who.gunhild); // and its spouse edges (VB-043)
  if (rule) setPractice(st, 1, { claims: rule });
  st.demand = Object.values(who).concat(st.households[B0].holder); // a holder among them, who may not claim
  return { st, f, last, who };
}
const names = (st, ids) => ids.map((id) => st.pawns[id].given).join(', ');

// ---- the birthright: the last holder's family holds a realised claim on the house for 20 years ----
{
  const { st, f, last } = scene('kin');
  const c = FC.birthrightOn(st, f);
  check(
    c &&
      c.state === 'realised' &&
      c.by.type === 'pawn' &&
      c.by.id === last &&
      c.until === st.t + CLAIMS.birthrightYears * YEAR,
    `a birthright by the last holder until 20 years on: ${JSON.stringify(c)}`,
  );
  check(f.state === 'derelict' && FC.claimable(st, f), 'the empty farm may be claimed');
  ok(st, 'birthright');
  moveClock(st, CLAIMS.birthrightYears * YEAR - 1);
  CL.lapseClaims(st);
  check(FC.birthrightOn(st, f), 'still standing just before 20 years');
  moveClock(st, 1);
  CL.lapseClaims(st);
  check(!FC.birthrightOn(st, f), 'lapsed after 20 years');
  f.state = 'ruin';
  check(!FC.claimable(st, f), 'a ruin is left out of claims until the full rebuild');
  out.push('a birthright for 20 years');
}

// ---- the order under each custom ----
const orders = {};
for (const rule of ['kin', 'villagers', 'anyone', 'assembly']) {
  const { st, f, who } = scene(rule);
  if (rule === 'assembly')
    for (const p of Sim.membersOf(st, 1)) {
      p.ties.clear();
      if (p.id !== who.olof) p.ties.set(who.olof, 1);
    }
  const list = FC.claimants(st, f);
  orders[rule] = names(st, list);
  const w = who,
    want = {
      // kin of the old family first (Brita from A too), the married one first; then B's villagers, oldest first; not Gunnar or Per
      kin: [w.gunhild, w.brita, w.olof, w.cecilia, w.kerstin],
      // B's villagers (the couple first, as Jöns, the older), then those of a village within reach (Brita in A, Gunnar of A), oldest first
      villagers: [w.jons, w.cecilia, w.kerstin, w.olof, w.gunnar, w.brita],
      // anyone within reach: the couple, then by age (Brita a few months older than Kerstin)
      anyone: [w.jons, w.gunnar, w.cecilia, w.brita, w.kerstin, w.olof],
      // the meeting: its own villagers, Olof with its voices behind him first
      assembly: [w.olof, w.jons, w.cecilia, w.kerstin],
    }[rule];
  check(names(st, list) === names(st, want), `${rule}: ${names(st, list)}; wanted ${names(st, want)}`);
  ok(st, rule);
}
// once the birthright lapses, `kin` puts no family first: the farm is open to the villagers
{
  const { st, f, who } = scene('kin');
  moveClock(st, CLAIMS.birthrightYears * YEAR);
  CL.lapseClaims(st);
  const list = FC.claimants(st, f);
  check(
    names(st, list) === names(st, [who.jons, who.cecilia, who.kerstin, who.olof]),
    `kin, lapsed: ${names(st, list)}`,
  );
}
// the reach is walking hours (VB-290): C within CLAIMS.farmHours of B by the table brings Per in; an hour more leaves him out, and A as
// far leaves Gunnar and Brita out, though A's centre lies 11 hex steps from B's
{
  const { st, f, who } = scene('anyone');
  const set = (a, b, h) => {
    st.villageHours[a][b] = h;
    st.villageHours[b][a] = h;
  };
  set(1, 2, CLAIMS.farmHours);
  check(FC.claimants(st, f).includes(who.per), `anyone, C ${CLAIMS.farmHours} h away: Per may claim`);
  set(1, 2, CLAIMS.farmHours + 1);
  set(0, 1, CLAIMS.farmHours + 1);
  const list = FC.claimants(st, f);
  check(
    names(st, list) === names(st, [who.jons, who.cecilia, who.kerstin, who.olof]),
    `anyone, A and C beyond ${CLAIMS.farmHours} h: ${names(st, list)}`,
  );
  out.push(`by hours: Per within ${CLAIMS.farmHours} h, none of A beyond`);
}
out.push(
  `orders: ${Object.entries(orders)
    .map(([k, v]) => `${k} ${v}`)
    .join('; ')}`,
);

// ---- the ask (VB-697): the farm named is the one with most fields, then the best kept; a no names the custom's line; a plot is asked of
// another village's alderman ----
{
  const { st, f, who } = scene('anyone');
  setPractice(st, 0, { claims: 'anyone' });
  const A2 = st.farmsteads[st.villages[0].farmsteads[2]];
  H.extinct(st, st.households[A2.household]);
  check(FC.claimable(st, A2) && FC.claimable(st, f), 'the scene: two farms stand empty');
  const fieldsOf = (g) => g.fields.length;
  const rich = fieldsOf(f) >= fieldsOf(A2) ? f : A2,
    poor = rich === f ? A2 : f;
  if (fieldsOf(rich) === fieldsOf(poor)) poor.fields.pop();
  check(FC.claimableFarm(st, who.jons) === rich, 'asked for: the farm with most fields');
  poor.fields.length = rich.fields.length;
  rich.condition = 0.3;
  poor.condition = 0.6;
  check(FC.claimableFarm(st, who.jons) === poor, `asked for: with as many fields, the better kept`);
}
{
  const { st, f, who } = scene('kin');
  const first = FC.claimants(st, f)[0],
    second = FC.claimants(st, f)[1];
  check(first === who.gunhild && second === who.brita, 'the scene: Gunhild stands before Brita');
  st.pawns[second].wish = null;
  const o = FC.askLand(st, second, f.village, { farm: f.id }, st.t);
  const told = Sim.villageLog(st, Infinity).filter((e) => /is refused the empty farm/.test(e.text));
  check(
    told.length === 1 && /claims custom of .*\(kin\), .* stands before/.test(told[0].text),
    `a no names the custom's line: ${told.map((e) => e.text)}`,
  );
  check(!st.pawns[second].ask && FC.claimOn(st, f) === null, 'the refused asker holds no offer and no claim');
  void o;
}
const refusals = (st) => Sim.villageLog(st, Infinity).filter((e) => / is refused /.test(e.text));
{
  // one of a couple stands for both: the younger asks first, and is not refused in favour of its own spouse
  const { st, f, who } = scene('anyone');
  st.demand = [who.jons, who.gunhild];
  st.pawns[who.jons].born = st.pawns[who.gunhild].born - 1;
  check(FC.claimants(st, f)[0] === who.jons, 'the scene: Jöns, the older, stands for the couple');
  FC.askLand(st, who.gunhild, f.village, { farm: f.id }, st.t);
  check(FC.claimOn(st, f)?.by === who.gunhild, `the farm goes to the couple: ${refusals(st).map((e) => e.text)}`);
}
{
  // a no is told by its own reason: the one asked, the custom, or the wood
  const { WOOD } = VB['sim/rules'],
    { hearths } = WOOD;
  const refuse = (wants, before = () => {}, yes = false) => {
    const { st, f, who } = scene('anyone');
    st.pawns[who.gunnar].wish = null;
    st.demand = [who.gunnar];
    const w = wants(f);
    FC.askLand(st, who.gunnar, f.village, w, st.t + VB['sim/rules'].DAY);
    const o = st.offers.find((x) => x.from === who.gunnar);
    if (!o) throw new Error('the ask is not open');
    const speaker = Sim.fullName(st.pawns[o.to]);
    before(st, st.villages[f.village]);
    if (yes) VB['sim/offers'].conclude(st, o);
    else VB['sim/offers'].answer(st, o.to, o.id, false);
    return {
      txt: refusals(st)
        .map((e) => e.text)
        .join('; '),
      speaker,
    };
  };
  for (const [what, wants] of [
    ['farm', (f) => ({ farm: f.id })],
    ['plot', (f) => ({ plot: f.village })],
  ]) {
    const { txt, speaker } = refuse(wants);
    check(txt.endsWith(`: ${speaker} said no.`), `a ${what} refused by the one asked: ${txt}`);
  }
  const wood = refuse(
    (f) => ({ farm: f.id }),
    (st, v) => {
      WOOD.hearths = true;
      v.hearths = 0;
    },
    true,
  );
  WOOD.hearths = hearths;
  check(/wood can warm no more households/.test(wood.txt), `a farm refused for the wood: ${wood.txt}`);
}
{
  const { st, who } = scene('anyone');
  const B = st.villages[1],
    al = B.farmsteads
      .map((id) => st.farmsteads[id].household)
      .filter((h) => h !== null)
      .map((h) => st.households[h].holder)
      .find((h) => h !== null);
  B.alderman = al;
  VB['sim/graph'].single(st, 'alderman', B.id, al); // and its edge (VB-043)
  H.refreshRoles(st);
  const n = st.offers.length;
  st.pawns[who.gunnar].wish = null;
  FC.askLand(st, who.gunnar, B.id, { plot: B.id }, st.t + VB['sim/rules'].DAY);
  const o = st.offers.find((x) => x.basis === 'land' && x.from === who.gunnar);
  check(
    o && o.to === al && o.wants.plot === B.id,
    `a plot is asked of the alderman of the village it is in (${o && o.to} for ${al})`,
  );
  check(st.offers.length === n + 1 && st.pawns[who.gunnar].ask === o.id, 'the ask is held until it is answered');
  VB['sim/offers'].conclude(st, o);
  check(
    VB['sim/allotment'].hasPlot(st, who.gunnar) &&
      st.villages[1].plots.length + VB['sim/expansion'].livePlots(st, B).length > 0,
    'the alderman answers a plot: begun for the asker in his village',
  );
  ok(st, 'a plot asked of a small village');
}

// ---- the claim: the first claimant asks for the farm, is given it, mends it and moves in ----
const claims = (st, f) => FC.askLand(st, FC.claimants(st, f)[0], f.village, { farm: f.id }, st.t); // answered at once
const J = VB['sim/jobs'],
  X = VB['sim/expansion'],
  { KINDS } = VB['sim/kinds'],
  { cal, SEASON_DAYS, DAY } = VB['sim/rules'];
const P = (id) => ({ type: 'pawn', id });
{
  const { st, f, who } = scene('kin');
  const holder = st.demand[st.demand.length - 1];
  check(
    FC.claimableFarm(st, who.gunhild) === f &&
      FC.claimableFarm(st, holder) === null &&
      FC.claimableFarm(st, who.per) === null,
    'claimableFarm: the farm for a claimant, none for a holder or for one out of reach',
  );
  f.condition = 0.3;
  f.fields[0].stage = 'fallow';
  f.fields[1].stage = 'scrub';
  const n = Sim.villageLog(st, Infinity).length;
  claims(st, f);
  const c = CL.claimOf(st, f.house, P(who.gunhild));
  check(
    FC.claimOn(st, f) &&
      FC.claimOn(st, f).by === who.gunhild &&
      Math.abs(FC.claimOn(st, f).hours - 36) < 1e-9 &&
      c &&
      c.why === 'farm' &&
      c.state === 'unrealised',
    `Gunhild claims the farm, 36 hours to mend at 30% (${JSON.stringify(FC.claimOn(st, f) && FC.claimOn(st, f).plan.steps)})`,
  );
  check(
    !st.demand.includes(who.gunhild) && !st.demand.includes(who.jons),
    'the claimant and her husband no longer wait for land',
  );
  check(
    Sim.villageLog(st, Infinity)
      .slice(0, Sim.villageLog(st, Infinity).length - n)
      .some((e) => /claims the empty farm .* birthright/.test(e.text)),
    'the log tells the claim, by birthright',
  );
  check(
    FC.claimableFarm(st, who.olof) === null && !VB['sim/heirs'].wantsOut(st, st.pawns[who.gunhild]),
    'a claimed farm is claimable no more',
  );
  ok(st, 'claimed');
  // the restoration job: the claimant's household's, at 9 for the couple and 5 for grown housemates
  moveClock(st, 10);
  J.refreshJobs(st, cal(st.t));
  const hid = st.pawns[who.gunhild].household,
    job = st.jobs.get(`restore:f${f.id}.h${hid}`);
  check(
    job && job.owner.type === 'household' && job.owner.id === hid && job.hours === FC.claimOn(st, f).hours,
    "a restoration job owned by the claimant's household",
  );
  const FCp = (id) => FC.claimPrio(st, st.pawns[id], job);
  check(
    FCp(who.gunhild) === CLAIMS.claimantPrio &&
      FCp(who.jons) === CLAIMS.claimantPrio &&
      FCp(who.kerstin) === CLAIMS.helperPrio,
    `priorities: claimant ${FCp(who.gunhild)}, spouse ${FCp(who.jons)}, housemate ${FCp(who.kerstin)}`,
  );
  // progress is kept: worked 20 hours, then the claimant moves house; the job goes on from there under the new household
  job.done = 20;
  moveClock(st, 1);
  J.refreshJobs(st, cal(st.t));
  check(FC.claimOn(st, f).done === 20, 'hours done are kept on the claim');
  const A0 = st.farmsteads[st.villages[0].farmsteads[1]].household;
  for (const id of [who.gunhild, who.jons]) H.moveTo(st, id, A0);
  moveClock(st, 1);
  J.refreshJobs(st, cal(st.t));
  const job2 = st.jobs.get(`restore:f${f.id}.h${A0}`);
  check(
    job2 && job2.done === 20 && !st.jobs.has(`restore:f${f.id}.h${hid}`),
    'moved house: the job goes on at 20 hours, the old one is gone',
  );
  moveClock(st, YEAR);
  VB['sim/lying'].decay(st, 48);
  KINDS.restore.worked(st, job2); // the frost the year passed (a dead household's estate lies, VB-1175)
  check(CL.strength(st, CL.claimOf(st, f.house, P(who.gunhild))) === 1, 'work on the farm renews the claim');
  // the roof mended: they move in, their old household able to spare their start
  st.households[A0].grain = { barley: 2000 };
  st.households[A0].goods.wood = 40; // and its first wood (VB-328)
  const before = st.households.length;
  // the estate of the household that died out there still lies at the house (Kim, 20 Dec 2026: only its food spoils, by the weather):
  // the new household takes it up with the farm
  const est = (st.lying || []).find((l) => l.kind === 'estate' && l.tile === f.house),
    estOf = (g) => (est && est.of.goods && typeof est.of.goods[g] === 'number' ? est.of.goods[g] : 0),
    estMeals = estOf('meals'),
    estWood = estOf('wood');
  KINDS.restore.done(st, job2);
  const hh = st.households[f.household];
  check(
    st.households.length === before + 1 &&
      hh &&
      hh.holder === who.gunhild &&
      hh.members.includes(who.jons) &&
      f.state === 'occupied' &&
      !FC.claimOn(st, f),
    `moved in: a new household (${hh && hh.members})`,
  );
  check(
    [f.house, ...f.fields.map((fd) => fd.tile)].every((t) => st.owner[t] === hh.id + 1) &&
      !CL.claimsOn(st, f.house).length,
    'house and fields are theirs; the claim and the birthright are spent',
  );
  const need = Math.ceil(CLAIMS.farmFood * 2 * st.ECON.ration.adult) + f.fields.length * CROPS.barley.seed;
  // VB-675: nothing is in the new store before someone brought it: the grain lies at the old home as theirs, and one of them fetches it;
  // the wood lies there in whole trips, for its hands
  const trips = Math.floor(st.ECON.startWood / st.ECON.woodPerTrip),
    A0h = st.farmsteads[st.households[A0].farmstead].house;
  const stops = st.away.filter((j) => j.why === 'fetch' && j.gift && j.gift.to === hh.id).flatMap((j) => j.gift.stops);
  const lies = stops.reduce((s, x) => s + x.left, 0);
  check(
    Sim.grainOf(hh) === 0 &&
      stops.length &&
      Math.abs(lies - need) < 1e-6 &&
      stops.every((x) => x.at === A0h && x.start),
    `the grain lies at the old home: ${Sim.grainOf(hh)} in store, ${lies} of ${need} to fetch`,
  );
  const wood = (st.lying || []).filter((l) => l.kind === 'leftTimber' && l.owner.id === hh.id && l.tile === A0h);
  // VB-1175 (from VB-675): no cooked food from nothing either (only the estate's); the household eats what is fetched
  check(
    Math.abs(hh.goods.meals - estMeals) < 1e-6 &&
      Math.abs(hh.goods.wood - estWood) < 1e-6 &&
      wood.length === 1 &&
      wood[0].n === trips * TRAVEL.load &&
      st.households[A0].goods.wood === 40 - trips * st.ECON.woodPerTrip,
    `stores: ${hh.goods.meals} meals, ${hh.goods.wood} wood; ${wood.length} loads of wood lying at the old home`,
  );
  // the fields gone to grass and scrub are cleared again by the new household
  J.refreshJobs(st, cal(st.t));
  const r0 = st.jobs.get(`reclaim:f${f.id}.${f.fields[0].id}`),
    r1 = st.jobs.get(`reclaim:f${f.id}.${f.fields[1].id}`);
  check(
    r0 && r0.hours === 10 && r1 && r1.hours === 20 && r0.owner.id === hh.id,
    'clearing jobs: 10 hours for grass, 20 for scrub',
  );
  KINDS.reclaim.done(st, r0);
  check(f.fields[0].stage === 'stubble', 'a cleared field is in stubble again');
  ok(st, 'moved in');
  out.push(`claimed and mended: ${lies} rations to start, fetched from the old home`);
}
// ---- a claim ends: the claimant dies; or nobody works it for 3 years ----
{
  const { st, f, who } = scene('kin');
  claims(st, f);
  VB['sim/lifecycle'].killPawn(st, who.gunhild, 'illness');
  moveClock(st, 10);
  J.refreshJobs(st, cal(st.t));
  check(
    !FC.claimOn(st, f) && !CL.claimsOn(st, f.house).some((c) => c.why === 'farm') && FC.claimable(st, f),
    'the claim dies with the claimant; the farm is claimable again',
  );
  ok(st, 'died');
  claims(st, f);
  check(
    FC.claimOn(st, f) && FC.claimOn(st, f).by === who.brita,
    `the next claimant takes it (${FC.claimOn(st, f) && st.pawns[FC.claimOn(st, f).by].given})`,
  );
  moveClock(st, CLAIMS.years * YEAR);
  VB['sim/lying'].decay(st, 48);
  const lapsed = CL.lapseClaims(st);
  VB['sim/stakes'].lapsedStakes(st, lapsed);
  FC.lapsedFarmClaims(st, lapsed); // as the day's end does
  check(!FC.claimOn(st, f) && FC.claimable(st, f), 'a claim unworked for 3 years lapses');
  ok(st, 'lapsed');
}
// ---- the last holder, landless again, claims the farm: their birthright becomes their claim ----
{
  const { st, f, last } = scene('kin');
  st.demand = [last];
  claims(st, f);
  const c = CL.claimOf(st, f.house, P(last));
  check(
    FC.claimOn(st, f) &&
      FC.claimOn(st, f).by === last &&
      c &&
      c.why === 'farm' &&
      c.state === 'unrealised' &&
      c.until === null,
    `the last holder's birthright becomes their claim (${JSON.stringify(c)})`,
  );
  ok(st, 'own birthright');
}
// ---- no plot for those who may claim a farm ----
{
  // each wishes for a plot before all else; with the farm a ruin it asks for one, with the farm to claim it does not
  for (const ruin of [true, false])
    for (const k of ['olof', 'cecilia']) {
      const { st, f, who } = scene('kin'),
        id = who[k];
      if (ruin) f.state = 'ruin';
      VB['sim/controller'].attach(st, id);
      VB['sim/wishes'].setWish(st, id, 'rank', ['plot', 'farm', 'match', 'party', 'service', 'stay', 'heir']);
      VB['sim/asking'].askFor(st, id);
      const asked = st.offers.find((o) => o.basis === 'land' && o.from === id)?.wants;
      check(
        ruin ? asked?.plot === 1 : asked?.farm === f.id,
        `nobody who may claim an empty farm asks for a plot: ${k}, ${ruin ? 'a ruin' : 'a farm'}: ${JSON.stringify(asked)}`,
      );
    }
}
// ---- in play: a claimant asks for the farm on its asking day (Kim, 9 Dec 2026: land is asked when asked), is answered within days,
// mends it and moves in, all within a season ----
{
  const { st, f } = scene('kin');
  f.condition = 0.5;
  setClock(st, Math.floor(st.t / YEAR) * YEAR + (2 * SEASON_DAYS + 10) * DAY + 11); // the hour before the moving round
  for (const hh of st.households) if (!hh.dissolved) hh.grain = { barley: 2000 }; // a winter's food to spare for the move (sim/moving)
  const n = Sim.villageLog(st, Infinity).length;
  for (let d = 0; d < SEASON_DAYS + 8 && f.household === null; d++) Sim.advance(st, DAY);
  const lines = Sim.villageLog(st, Infinity)
    .slice(0, Sim.villageLog(st, Infinity).length - n)
    .map((e) => e.text);
  check(
    f.household !== null &&
      lines.some((t) => /claims the empty farm/.test(t)) &&
      lines.some((t) => /moves into/.test(t)),
    `claimed and moved in within a season: ${lines.filter((t) => /claim|moves into/.test(t)).join(' | ')}`,
  );
  ok(st, 'in play');
}
// ---- the Decision "Move to the farm" (sim/moving; Kim, 8 Dec 2026): the mended farm waits for a winter's food, and for the player ----
{
  const { st, f } = scene('kin');
  f.condition = 0.5;
  setClock(st, Math.floor(st.t / YEAR) * YEAR + (2 * SEASON_DAYS + 10) * DAY + 11);
  for (const hh of st.households) if (!hh.dissolved) hh.grain = {}; // nothing to spare
  for (let d = 0; d < SEASON_DAYS + 8 && !(FC.claimOn(st, f) && FC.mended(FC.claimOn(st, f))); d++)
    Sim.advance(st, DAY);
  const c = FC.claimOn(st, f),
    row = c && VB['sim/decisions'].decisionsOf(st, c.by).find((x) => x.key === 'move'),
    food = row && row.prereqs.find((x) => x.k === "a winter's food");
  check(
    f.household === null && c && FC.mended(c) && row && row.title === `Move to ${f.name}` && food && !food.met,
    `mended, it waits for a winter's food (${row && JSON.stringify(row.prereqs)})`,
  );
  const by = c.by;
  VB['sim/controller'].attach(st, by).auto = false; // the player takes the claimant
  for (const hh of st.households) if (!hh.dissolved) hh.grain = { barley: 2000 };
  Sim.advance(st, DAY);
  check(f.household === null, 'a played claimant is not moved by the day: it waits for the player');
  const r = VB['sim/commands'].issue(st, {
    actor: by,
    verb: 'choose',
    args: { key: 'move', args: { way: 'farm', farm: f.id } },
    source: 'player',
  });
  check(r === true && f.household !== null && st.households[f.household].holder === by, `the player moves in (${r})`);
  ok(st, 'move decision');
}
if (failed) process.exit(1);
console.log(`farmclaims ok: ${out.join('; ')}`);
