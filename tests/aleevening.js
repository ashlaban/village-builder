// @suite integration
// The ale evening and the season's rite (VB-522; design.md, Where pawns meet). On a constructed state (tests/lib/probe.js, two villages
// of two farms, 1.75 walking hours apart (14 tiles at 8 an hour)): no barrel, no evening; a barrel kept for a wedding at the farm is not poured; a second host of
// the village the same day waits; a guest 2 hours away is not asked; the barrel leaves the store once, and only if a guest came; the
// rite's leader is the most devout respected holder present, and only it gains the ties of those who came.
const { moved } = require('./lib/moved.js');
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  S = VB['sim/stores'],
  O = VB['sim/occasions'];
const { TRAITS, ALE_EVENING, DAY, TICKS } = VB['sim/rules'],
  { SOCIAL } = VB['sim/ties'],
  { issue } = VB['sim/commands'];
const stored = (st, a, b) => st.pawns[a].ties.get(b) || 0; // the stored weight, on the pawn's own decaying scale (sim/ties' tieOf)
const { state } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');

const live = (st) => st.households.filter((h) => !h.dissolved && h.holder !== null);
const barrel = (st, hh, n = 1) => VB['sim/stores'].put(st, hh, 'ale', n, 'brew'); // a constructed state's barrel
const callAle = (st, hh) => issue(st, { actor: hh.holder, verb: 'callAle', source: 'player' });
const ales = (st) => st.occasions.filter((o) => o.kind === 'ale');
const pours = (hh) => -moved(hh, 'pour', 'ale');
const PIETY = TRAITS.names.indexOf('piety');
// The occasion o ended now with those of `come` standing at it (arrived: no path left).
function end(st, o, come) {
  for (const id of come) {
    st.agents[id].occasion = o.id;
    st.agents[id].path = null;
    if (!o.come.includes(id)) o.come.push(id);
  }
  o.asked = [];
  o.due = o.end;
  st.occasions.splice(st.occasions.indexOf(o), 1);
  st.occasions.unshift(o);
  st.t = o.end;
  st.tick = Math.round(st.t * TICKS);
  O.occasionsDue(st);
}
const evening = (st) => st.t - (st.t % DAY) + 10;
const at = (st, t) => {
  st.t = t;
  st.tick = Math.round(t * TICKS);
}; // ten in the morning, before the end of work

// 1. No barrel, no evening: the verb says why, and nothing is called.
{
  const st = state(),
    [host] = live(st);
  at(st, evening(st));
  const r = callAle(st, host);
  assert.ok(typeof r === 'string' && /no barrel/.test(r), `refused for want of a barrel: ${r}`);
  assert.strictEqual(ales(st).length, 0, 'no evening called');
}

// 1b. Asked in vain: not asked again that day, but the next (Kim, 26 Dec 2026).
{
  const st = state(),
    [host] = live(st);
  at(st, evening(st));
  st.rng.occasions.fix = 0.999999; // no chance comes up: each asked says no
  barrel(st, host);
  assert.strictEqual(callAle(st, host), true, 'it may ask');
  assert.strictEqual(ales(st).length, 0, 'nobody can come');
  st.rng.occasions.fix = 0; // now all would
  assert.match(String(callAle(st, host)), /nobody could come/, 'one asking a day');
  assert.match(String(Sim.aleView(st, host.holder).why), /nobody could come/, 'and the button says so');
  at(st, evening(st) + DAY);
  assert.strictEqual(callAle(st, host), true, 'the next day it may ask again');
}

// 2. A barrel kept for a wedding called at its farm is not poured: the one barrel is the wedding's.
{
  const st = state(),
    [host] = live(st),
    f = st.farmsteads[host.farmstead];
  at(st, evening(st));
  barrel(st, host);
  st.occasions.push({
    id: st.occasionSeq++,
    kind: 'wedding',
    for: [host.members[0], host.members[1]],
    village: f.village,
    farm: f.id,
    tile: f.house,
    x: 0,
    y: 0,
    start: st.t + DAY,
    end: st.t + DAY + 5,
    overrides: false,
    asked: [{ id: host.members[2], leave: st.t + DAY, hours: 0 }],
    come: [],
    due: st.t + DAY,
  });
  const r = callAle(st, host);
  assert.ok(typeof r === 'string' && /kept for an occasion/.test(r), `the wedding's barrel is kept: ${r}`);
  barrel(st, host);
  assert.strictEqual(VB['sim/venues'].cannotCallAle(st, host.holder), null, 'a second barrel is to spare');
}

// 3. A second host of the same village the same day waits; a host of the other village may call its own.
{
  const st = state(),
    [a, b, c] = live(st);
  at(st, evening(st));
  st.rng.occasions.fix = 0; // every chance comes up: each asked says yes
  for (const hh of [a, b, c]) barrel(st, hh);
  // as the house's act shows it (sim/venues aleView, aleGuests): free to call, what it adds, and once called how many said yes
  const view = Sim.aleView(st, a.holder),
    X = view.expect;
  const B = VB['sim/rules'].BREW;
  assert.strictEqual(view.why, null);
  assert.ok(Math.abs(X.status - X.guests * B.standing) < 1e-9, 'the status by the guests to expect');
  // what to expect of it is told before (Kim, 26 Dec 2026), from the same chances the asking draws on; a look draws nothing
  const may = [b, c, live(st)[3]].flatMap((h) => h.members).filter((m) => VB['sim/ages'].ofAge(st, st.pawns[m])).length;
  assert.strictEqual(X.asked, may, 'each adult within reach may come');
  assert.ok(X.guests > 0 && X.guests < may && X.nobody > 0 && X.nobody < 1, `guests to expect: ${JSON.stringify(X)}`);
  assert.ok(X.goodwill > 0 && X.goodwill < VB['sim/rules'].BREW.grain, "at most the barrel's grain is owed");
  assert.strictEqual(Sim.aleGuests(st, a.farmstead), null, 'none called yet');
  assert.strictEqual(callAle(st, a), true, 'the first host calls');
  const said = ales(st)[0].asked.filter((x) => st.pawns[x.id].household !== a.id).length;
  assert.ok(said > 0 && Sim.aleGuests(st, a.farmstead) === said, `its guests: ${Sim.aleGuests(st, a.farmstead)}`);
  const r = callAle(st, b);
  assert.ok(typeof r === 'string' && /ale evening tonight/.test(r), `the second waits: ${r}`);
  assert.strictEqual(callAle(st, c), true, "the other village's host calls its own");
  assert.strictEqual(ales(st).length, 2, 'two evenings, one a village');
}

// 4. Who is asked: the village and the villages within ALE_EVENING.reach walking hours; one 2 hours away is not.
{
  for (const [hours, far] of [
    [1.1666666666666667, true],
    [2, false],
  ]) {
    const st = state(),
      [host, , other, other2] = live(st);
    st.villageHours[0][1] = st.villageHours[1][0] = hours; // lint-allow: owner the table of walking hours, set for the case
    at(st, evening(st));
    st.rng.occasions.fix = 0;
    barrel(st, host);
    assert.strictEqual(callAle(st, host), true);
    const asked = ales(st)[0].asked.map((g) => g.id),
      away = [...other.members, ...other2.members].filter((id) => VB['sim/ages'].ofAge(st, st.pawns[id]));
    assert.strictEqual(
      away.some((id) => asked.includes(id)),
      far,
      `${hours} hours away: ${far ? '' : 'not '}asked`,
    );
    assert.ok(
      asked.length <= host.members.length + ALE_EVENING.guests,
      'at most a barrel of guests besides the household',
    );
  }
}

// 5. The barrel leaves the store once, and only if a guest of another household came.
{
  const st = state(),
    [host, guest] = live(st);
  at(st, evening(st));
  st.rng.occasions.fix = 0;
  barrel(st, host, 2);
  callAle(st, host);
  end(st, ales(st)[0], [...host.members]);
  assert.strictEqual(S.aleOf(st, host), 2, 'only its own household came: nothing poured');
  at(st, evening(st) + DAY);
  assert.strictEqual(Sim.aleView(st, host.holder).expect.treasures, 0, 'no hanging to be up for them');
  S.put(st, host, 'hanging', 1, { kind: 'plot', grade: 1 });
  const before = Sim.aleView(st, host.holder).expect.treasures;
  callAle(st, host);
  const o = ales(st)[0];
  end(st, o, [...host.members, ...guest.members]);
  assert.strictEqual(S.aleOf(st, host), 1, 'one barrel poured for its guests');
  assert.strictEqual(pours(host), 1, 'poured once');
  const ev = st.record.filter((e) => e && e.kind === 'aleEvening');
  assert.strictEqual(ev.length, 1, 'one evening told');
  assert.strictEqual(ev[0].n, guest.members.length, 'its guests counted');
  // what came of it is on the record for the page to tell (Kim, 26 Dec 2026)
  const G = ev[0].gains,
    owed = VB['sim/relations'].balance(st, host.holder, guest.holder);
  assert.deepStrictEqual(
    [G.barrels, G.guests, G.liked, G.food],
    [1, guest.members.length, guest.members.length, undefined],
  );
  assert.ok(Math.abs(G.goodwill - owed) < 1e-6, `the goodwill told is the goodwill owed: ${G.goodwill}, ${owed}`);
  assert.ok(
    Math.abs(G.status - guest.members.length * VB['sim/rules'].BREW.standing) < 1e-9,
    'and the status it gave, by the guests',
  );
  assert.ok(G.treasures > 0 && G.treasures === before, 'its hanging was up for them, as told before (VB-2288)');
  assert.strictEqual(G.who, undefined, 'their names kept for the played household alone');
  assert.ok(
    VB['sim/relations'].balance(st, host.holder, guest.holder) > 0,
    "the guests' holder owes the ale, as a feast books it",
  );
  delete st.rng.occasions.fix;
  const errs = checkState(st);
  assert.deepStrictEqual(errs, [], errs.join('\n'));
}

// 5b. The played host is at its own evening with its automatic behaviour off (Kim, 26 Dec 2026), and its plan does not call it away; an
// order the player gave by hand goes first.
{
  const night = (order) => {
    const st = state(),
      [host] = live(st),
      id = host.holder;
    assert.strictEqual(Sim.inhabit(st, id), true);
    at(st, evening(st));
    st.rng.occasions.fix = 0;
    barrel(st, host);
    assert.strictEqual(issue(st, { actor: id, verb: 'auto', args: { on: false }, source: 'player' }), true);
    assert.strictEqual(callAle(st, host), true);
    const o = ales(st)[0];
    delete st.rng.occasions.fix;
    if (order) st.pawns[id].control.queue.push({ verb: 'idle', target: null, begun: null, ref: null }); // lint-allow: owner an order in hand
    at(st, o.start);
    O.occasionsDue(st);
    const there = st.agents[id].occasion === o.id;
    VB['sim/controller'].queueStep(st);
    return [there, st.agents[id].occasion === o.id];
  };
  assert.deepStrictEqual(night(false), [true, true], 'the host is there and stays');
  assert.strictEqual(night(true)[0], false, 'not while an order waits');
}

// 5c. The played household's evening names its guests, for its card (Kim, 26 Dec 2026).
{
  const st = state(),
    [host, guest] = live(st);
  assert.strictEqual(Sim.inhabit(st, host.holder), true);
  at(st, evening(st));
  st.rng.occasions.fix = 0;
  barrel(st, host);
  callAle(st, host);
  end(st, ales(st)[0], [...host.members, ...guest.members]);
  assert.deepStrictEqual(st.record.filter((e) => e && e.kind === 'aleEvening')[0].gains.who, guest.members);
}

// 6. The rite: the leader is the holder present highest in piety × standing; only it gains the ties of those who came.
{
  const st = state(),
    [h0, h1] = live(st),
    v = st.villages[0];
  at(st, evening(st));
  const come = [...h0.members, ...h1.members],
    set = (id, piety, standing) => {
      st.pawns[id].traits[PIETY] = piety; // lint-allow: owner a constructed state's trait
      st.pawns[id].standing = standing; // lint-allow: owner a constructed state's standing
    };
  for (const id of come) set(id, 0.9, 1); // devout, but not holders
  set(h0.holder, 0.5, 1.8); // 0.9
  set(h1.holder, 0.8, 1.5); // 1.2: the leader
  const o = {
    id: st.occasionSeq++,
    kind: 'rite',
    for: [],
    village: v.id,
    farm: null,
    tile: v.center,
    x: 0,
    y: 0,
    start: st.t,
    end: st.t + 2,
    overrides: false,
    asked: [],
    come: [],
    due: st.t + 2,
  };
  st.occasions.push(o);
  const before = come.map((id) => come.map((j) => stored(st, id, j)));
  end(st, o, come);
  const ev = st.record.filter((e) => e && e.kind === 'rite');
  assert.strictEqual(ev.length, 1, 'the rite told');
  assert.strictEqual(ev[0].pawn, h1.holder, 'led by the most devout respected holder');
  assert.strictEqual(ev[0].n, come.length);
  come.forEach((id, i) =>
    come.forEach((j, k) => {
      if (id === j) return;
      const grew = stored(st, id, j) - before[i][k];
      if (j === h1.holder) assert.ok(grew > 0, `${id} gained a tie to the leader`);
      else assert.ok(Math.abs(grew) < 1e-12, `${id}'s tie to ${j} unchanged`);
    }),
  );
  assert.ok(SOCIAL.ties.rite === 0.25);
}

// 7. The rites are called on a rite's day, on each green, by the calendar.
{
  const st = state();
  assert.ok(VB['sim/venues'].riteDay(Sim.cal(0)), 'spring day 1 is a rite day');
  for (const c of Object.values(st.cenv.cultures)) c.practices = { ...(c.practices || {}), riteDays: 'common' }; // lint-allow: owner a constructed state
  st.rng.occasions.fix = 0;
  VB['sim/venues'].callRites(st);
  const rites = st.occasions.filter((o) => o.kind === 'rite');
  assert.strictEqual(rites.length, 2, 'a rite on each green');
  assert.ok(
    rites.every((o) => o.start % DAY === 12 && o.asked.length > 0),
    'at noon, its adults asked',
  );
}
console.log('ale evening and rite ok');

// 8. Rites on a village's own days (VB-775): two greens 1.75 hours apart with different days; a devout adult attends both villages' rites
// (the other's by the walk); under 'common' days it attends its own only; a village 3 hours away sends nobody.
{
  const { RITE, SEASON_DAYS } = VB['sim/rules'],
    V = VB['sim/venues'];
  // every day a village's own rite may be drawn on lies inside its season (VB-1404): a RITE.spread or RITE.days tuned past it would lose
  // that season's rite silently
  for (const [season, day] of RITE.days)
    assert.ok(
      day + RITE.spread < SEASON_DAYS,
      `season ${season}'s rite days ${day} to ${day + RITE.spread} past its ${SEASON_DAYS} days`,
    );
  const setup = (mode) => {
    const st = state();
    for (const c of Object.values(st.cenv.cultures)) c.practices = { ...(c.practices || {}), riteDays: mode }; // lint-allow: owner a constructed state
    st.villages[0].riteDays = [0, 5, 6]; // lint-allow: owner a constructed state
    st.villages[1].riteDays = [2, 7, 9]; // lint-allow: owner a constructed state
    st.rng.occasions.fix = 0;
    return st;
  };
  const rites = (st) => st.occasions.filter((o) => o.kind === 'rite');
  const adultsOf = (st, vid) =>
    live(st)
      .filter((h) => st.farmsteads[h.farmstead].village === vid)
      .flatMap((h) => h.members)
      .filter((m) => st.pawns[m].alive && VB['sim/ages'].ofAge(st, st.pawns[m]));
  const day = (st, season, sday) =>
    at(st, (season * 100 + sday) * 0 + Sim.cal.length * 0 + (season * VB['sim/rules'].SEASON_DAYS + sday) * DAY);
  {
    const st = setup('own');
    day(st, 0, 0);
    V.callRites(st);
    const r = rites(st);
    assert.strictEqual(r.length, 1, 'only village 0 keeps spring day 1');
    assert.strictEqual(r[0].village, 0);
    const guests = adultsOf(st, 1);
    assert.ok(
      guests.length && guests.every((m) => r[0].asked.some((a) => a.id === m)),
      "the other village's adults are asked, by the walk",
    );
    const between = VB['sim/villagehours'].hoursBetween(st, 1, 0); // about 1.8 (by the ways between, as the villages are laid out)
    assert.ok(
      r[0].asked.every((a) => a.hours === 0 || Math.abs(a.hours - between) < 0.1),
      `those who walk, walk the hours between the greens (${between})`,
    );
    day(st, 0, 2);
    st.occasions.length = 0;
    V.callRites(st);
    assert.strictEqual(rites(st).length, 1, "and village 1's rite is on its own day");
    assert.strictEqual(rites(st)[0].village, 1);
    delete st.rng.occasions.fix;
    assert.deepStrictEqual(checkState(st), [], 'invariants hold');
  }
  {
    const st = setup('common');
    day(st, 0, 0);
    V.callRites(st);
    assert.ok(
      rites(st).length === 2 && rites(st).every((o) => o.asked.every((a) => a.hours === 0)),
      'under common days both hold it, each its own',
    );
  }
  {
    const st = setup('own');
    st.villageHours[0][1] = st.villageHours[1][0] = RITE.reach + 1; // lint-allow: owner a constructed state
    day(st, 0, 0);
    V.callRites(st);
    const r = rites(st);
    assert.ok(
      r.length === 1 &&
        r[0].asked.every(
          (a) =>
            st.pawns[a.id].household === null ||
            st.farmsteads[st.households[st.pawns[a.id].household].farmstead].village === 0,
        ),
      'a village beyond the reach sends nobody',
    );
  }
}

// 9. The evening on the green (Kim, 27 Dec 2026): on the last day of every game week each green holds one after work; with every draw
// won each adult is asked to its own village's, with every draw lost none is called (the most reserved come at half of EVENING.come); it is led as the rite is and told on the record.
{
  const V = VB['sim/venues'],
    { EVENING, WEEK_DAYS, SEASON_DAYS } = VB['sim/rules'],
    evenings = (st) => st.occasions.filter((o) => o.kind === 'evening');
  for (let d = 0; d < SEASON_DAYS; d++)
    assert.strictEqual(
      V.eveningDay(Sim.cal(d * DAY)),
      d % WEEK_DAYS === WEEK_DAYS - 1,
      `the last day of a game week: day ${d}`,
    );
  {
    const st = state(),
      SOC = TRAITS.names.indexOf('sociability');
    for (const p of st.pawns) p.traits[SOC] = 0; // lint-allow: owner a constructed state's trait
    st.rng.occasions.fix = EVENING.come * 0.5; // the chance of the most reserved, so its draw is lost
    V.callEvenings(st);
    assert.strictEqual(evenings(st).length, 0, 'nobody comes, no evening');
  }
  const st = state();
  st.rng.occasions.fix = 0;
  V.callEvenings(st);
  const ev = evenings(st);
  assert.strictEqual(ev.length, 2, 'an evening on each green');
  for (const o of ev) {
    assert.ok(o.start % DAY === EVENING.hour && o.end - o.start === EVENING.hours, 'after work, for its hours');
    assert.ok(o.farm === null && !o.overrides && !o.for.length, 'on the green, for nobody, and work is not stopped');
    const adults = st.pawns.filter(
      (p) =>
        p.alive &&
        VB['sim/ages'].ofAge(st, p) &&
        p.household !== null &&
        st.farmsteads[st.households[p.household].farmstead].village === o.village,
    );
    assert.deepStrictEqual(
      o.asked.map((g) => g.id).sort((a, b) => a - b),
      adults.map((p) => p.id),
      "its own village's adults, and no others",
    );
    assert.ok(
      o.asked.every((g) => g.hours === 0),
      'each at home',
    );
  }
  checkState(st);
  const [o] = ev,
    come = o.asked.map((g) => g.id),
    holders = live(st)
      .map((h) => h.holder)
      .filter((id) => come.includes(id));
  for (const id of come) {
    st.pawns[id].traits[PIETY] = 0.5; // lint-allow: owner a constructed state's trait
    st.pawns[id].standing = 1; // lint-allow: owner a constructed state's standing
  }
  st.pawns[holders[1]].traits[PIETY] = 0.9; // lint-allow: owner a constructed state's trait
  const before = come.map((id) => stored(st, id, holders[1]));
  end(st, o, come);
  const told = st.record.filter((e) => e && e.kind === 'greenEvening');
  assert.strictEqual(told.length, 1, 'the evening told');
  assert.strictEqual(told[0].pawn, holders[1], 'led by the most devout respected holder there');
  assert.strictEqual(told[0].n, come.length);
  come.forEach((id, i) => {
    if (id !== holders[1]) assert.ok(stored(st, id, holders[1]) > before[i], `${id} gained a tie to the leader`);
  });
}
console.log('evening on the green ok');
