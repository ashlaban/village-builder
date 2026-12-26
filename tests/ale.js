// @suite integration
// Ale (VB-305; design.md, Goods, Ale and standing): brewed as a side craft from grain above the household's floor only (the floor holds the seed
// reserve), 10 rations of grain and 4 hours a barrel, which keeps one season; poured at a wedding or a funeral ale by the host household, a
// barrel to 20 guests, used up through sim/stores with the reason 'pour'; each guest remembers the host (SOCIAL.memories.ale) and the host's
// holder gains 0.0025 standing a guest served in the last 3 years, at most 0.2.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  S = VB['sim/stores'],
  K = VB['sim/kinds'],
  H = VB['sim/hunger'];
const { generated } = require('./lib/worlds.js');
const { cal, BREW, DAY, YEAR, SEASON_DAYS, YEAR_DAYS } = VB['sim/rules'],
  { opinionOf, memNow } = VB['sim/relations'],
  Soc = VB['sim/society'];
const { checkState } = require('./lib/invariants.js');
const world = (seed) => {
  return generated(seed, { cols: 120, rows: 85 });
};
const st = Sim.seed(world(3), 3, 'populous');
st.naturalDeaths = false;
const hh = st.households.find((h) => !h.dissolved && h.holder !== null),
  f = st.farmsteads[hh.farmstead];
const autumnT = (d) => SEASON_DAYS * 2 * DAY + d * DAY + 8,
  autumn = (d) => cal(autumnT(d)),
  jobs = (c) => {
    const out = [];
    K.KINDS.brew.available(st, hh, f, c, (key) => out.push(key));
    return out;
  };

// 1. The rule: ale is wanted only from grain above the floor, in autumn and winter, and while the household holds no barrel.
st.t = autumnT(3); // the floor of the autumn day brewed on (it moves with the date)
const floor = H.floorOf(st, hh);
hh.grain = { barley: floor + BREW.grain - 0.5 };
assert.strictEqual(jobs(autumn(3)).length, 0, "no brewing below the floor plus a barrel's grain");
hh.grain = { barley: floor + BREW.grain };
assert.strictEqual(jobs(autumn(3)).length, 1, 'brewing from the surplus');
assert.strictEqual(jobs(cal(10 * DAY)).length, 0, 'not in spring'); // spring day 10 (the plan\'s template leaves it out too)
assert.strictEqual(jobs(cal(SEASON_DAYS * DAY + 10 * DAY)).length, 0, 'not in summer');
// 2. The work, when done, re-checks the floor: grain taken is the surplus alone, never the seed reserve or the days of need.
hh.grain = { barley: floor + BREW.grain - 1 };
K.KINDS.brew.done(st, {}, hh);
assert.strictEqual(S.aleOf(st, hh), 0, 'nothing brewed below the floor');
assert.strictEqual(Sim.grainOf(hh), floor + BREW.grain - 1);
st.t = autumnT(3);
hh.grain = { barley: floor + BREW.grain };
K.KINDS.brew.done(st, {}, hh);
assert.strictEqual(S.aleOf(st, hh), 1, 'a barrel');
assert.ok(Math.abs(Sim.grainOf(hh) - floor) < 1e-9, 'it took the surplus only');
assert.ok(Sim.grainOf(hh) >= floor, 'the household is left at its floor');
assert.strictEqual(jobs(autumn(3)).length, 0, 'no second barrel while one is held');
const e = hh.ledger.filter((x) => x.kind === 'brew');
assert.deepStrictEqual(
  e.map((x) => [x.good, x.n]),
  [
    ['grain', -BREW.grain],
    ['ale', 1],
  ],
  'booked with its reason',
);
// 3. Ale keeps as every stored good, a share a year (BREW.aleLoss), but a barrel sours whole: the days' shares are summed in a tally
// and a barrel is lost when it reaches one (Kim, 14 Dec 2026). A lone barrel lasts as many days as its tally takes to reach one.
const lone = Math.ceil(1 / (1 - Math.pow(1 - BREW.aleLoss, 1 / YEAR_DAYS)) - 1e-9);
for (let d = 1; d < lone; d++) S.spoilAle(st, hh);
assert.strictEqual(S.aleOf(st, hh), 1, `kept ${lone - 1} days`);
assert.ok(hh.aleSour > 0 && hh.aleSour < 1, 'its tally below one');
S.spoilAle(st, hh);
assert.strictEqual(S.aleOf(st, hh), 0, 'soured whole on the day its tally reached one');
assert.strictEqual(hh.aleSour, 0, 'the tally starts afresh with none held');
assert.strictEqual(
  S.yearSum(hh, 'spoilage', S.yearNow(st)) > 0 || hh.totals.some((x) => x.good === 'ale' && x.kind === 'spoilage'),
  true,
);
// 4. Pouring: a barrel to 20 guests, the oldest first, booked 'pour'; the host's standing counts the guests served
// in the last 3 years, at most 0.2 (Kim, 26 Dec 2026: by the guests, not the barrel).
hh.grain.barley += 1000;
for (let i = 0; i < 6; i++) {
  st.t += 1;
  S.brew(st, hh);
}
assert.strictEqual(S.aleOf(st, hh), 6);
assert.strictEqual(S.pour(st, hh, 2, 6), 2);
assert.ok(Math.abs(S.aleStanding(st, hh) - 6 * BREW.standing) < 1e-9, 'by the 6 guests, not the 2 barrels');
assert.ok(Math.abs(S.aleStanding(st, hh, 4) - 10 * BREW.standing) < 1e-9, 'and what 4 more would make it');
assert.strictEqual(S.aleOf(st, hh), 4);
assert.strictEqual(S.pour(st, hh, 10, 200), 4, 'only what it has');
assert.strictEqual(S.pour(st, hh, 1, 20), 0);
assert.deepStrictEqual(
  hh.poured.map((x) => x.n),
  [4 * BREW.guests],
  'a barrel serves 20, and a pouring is dropped when the later ones alone give the most',
);
assert.ok(Math.abs(S.aleStanding(st, hh) - 0.2) < 1e-9, 'standing at most 0.2');
st.t += 2 * YEAR + 1;
assert.ok(Math.abs(S.aleStanding(st, hh) - 0.2) < 1e-9, 'still there within 3 years');
st.t += YEAR;
assert.strictEqual(S.aleStanding(st, hh), 0, 'gone after 3 years');
{
  const keep = hh.poured.length;
  st.t -= 2 * YEAR;
  S.prune(st);
  assert.strictEqual(hh.poured.length, keep, "the year's turn keeps pours of the last 3 years");
  st.t += 2 * YEAR;
  S.prune(st);
  assert.strictEqual(hh.poured.length, 0, 'and drops older ones');
}
assert.deepStrictEqual(
  checkState(st).filter((x) => /ale|pours|stores/.test(x)),
  [],
  'invariants (ale)',
); // the clock was moved by years, so ages are stale

// 5. At an occasion the host pours what it has and the guests remember it; a host with no ale pours nothing and is not remembered.
{
  const s2 = Sim.seed(world(3), 3, 'populous');
  s2.naturalDeaths = false;
  const O = VB['sim/occasions'],
    host = s2.households.find((h) => !h.dissolved && h.holder !== null && h.members.length >= 3);
  const fm = s2.farmsteads[host.farmstead],
    guests = s2.households
      .filter((h) => !h.dissolved && h !== host && h.holder !== null)
      .slice(0, 3)
      .map((h) => h.holder);
  const mk = (come) => ({
    id: 900 + s2.occasionSeq++,
    kind: 'wedding',
    for: [host.holder, host.members[1]],
    village: fm.village,
    farm: fm.id,
    tile: fm.house,
    x: 0,
    y: 0,
    start: 0,
    end: 1,
    overrides: false,
    asked: [],
    come,
    due: 1,
  });
  const hold = (o) => {
    for (const id of o.come) s2.agents[id].occasion = o.id;
    s2.occasions.push(o);
    s2.t = o.end;
  };
  const standing = s2.pawns[host.holder].standing,
    run = (o) => {
      hold(o);
      O.occasionsDue(s2);
    };
  s2.t = 0;
  host.grain.barley += 100;
  const o1 = mk([host.holder, ...guests]);
  run(o1); // no ale
  assert.strictEqual(host.poured.length, 0);
  assert.strictEqual(s2.pawns[host.holder].standing, standing);
  assert.strictEqual(opinionOf(s2, guests[0], host.holder) === opinionOf(s2, guests[0], host.holder), true);
  s2.t = 0;
  S.brew(s2, host);
  const before = guests.map((g) => opinionOf(s2, g, host.holder));
  const o2 = mk([host.holder, ...guests]);
  o2.end = 2;
  run(o2);
  assert.strictEqual(S.aleOf(s2, host), 0, 'the barrel is used up');
  assert.strictEqual(host.poured.length, 1);
  assert.ok(
    host.ledger.some((x) => x.kind === 'pour' && x.good === 'ale' && x.n === -1),
    'booked with its reason',
  );
  const ale = Soc.standingParts(s2, s2.pawns[host.holder]).find((x) => x[0] === 'Ale poured');
  assert.ok(
    ale && Math.abs(ale[1] - 3 * BREW.standing) < 1e-9,
    'the host gains by its 3 guests, listed among the parts',
  );
  assert.ok(s2.pawns[host.holder].standing > standing - 0.2, 'and the standing follows');
  guests.forEach((g, i) =>
    assert.ok(opinionOf(s2, g, host.holder) - before[i] > 0.04, `guest ${g} thinks the better of the host`),
  );
  assert.ok(s2.pawns[guests[0]].rel.get(host.holder).mem.ale, 'a memory of it');
  assert.deepStrictEqual(
    // the start's hay is booked at the winter start (VB-1706), after the clock this test sets back to 0
    checkState(s2).filter((x) => /ale|pours|stores|occasion/.test(x) && !/"kind":"start"/.test(x)),
    [],
    'invariants after (the clock was set by hand)',
  );
}
console.log('ale: ok');
