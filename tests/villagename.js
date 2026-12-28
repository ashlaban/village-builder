// @suite fast
// A village's standing and renown (Kim, 27 Dec 2026; sim/villagename): what gives it and takes from it, its turn into renown as a season
// begins, and the two things it does: a stranger of another village thinks better of its people, and its gathering is chosen sooner.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  N = VB['sim/villagename'],
  { NAME } = N,
  { RISE, CRAFT_STANDING } = VB['sim/society'],
  { emit } = VB['sim/events'],
  Works = VB['sim/works'],
  { WORKS } = Works,
  { issue } = VB['sim/commands'],
  { VILLAGE_NAME } = VB['sim/regard'],
  { booked, goodsWorth } = VB['sim/exchange'],
  { answerOpinion } = VB['sim/offers'],
  Rec = VB['sim/facilityrecords'],
  Gathering = VB['sim/gathering'],
  { GATHERING, YEAR, SEASON_DAYS, YEAR_DAYS } = VB['sim/rules'],
  { SOCIAL } = VB['sim/ties'],
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`);
const rows = Array.from({ length: 16 }, () => '.'.repeat(34));
const world = () =>
  tinyState(
    tinyWorld(rows, { seed: 7 }),
    [
      { at: [8, 8], farms: 3, sizes: [4, 4, 4] },
      { at: [25, 8], farms: 3, sizes: [4, 4, 4] },
    ],
    { seed: 7 },
  );
const head = (st, v, k = 0) => st.households[st.farmsteads[st.villages[v].farmsteads[k]].household].holder;
const parts = (st, v = 0) => N.partsOf(st, st.villages[v]);

// a built thing counts by its size and its walls, for the village it was given to, and less as it decays
{
  const st = world(),
    [v] = st.villages;
  assert.strictEqual(parts(st).church, 0);
  // a chapel the first farm gives, raised at once
  const f = st.farmsteads[v.farmsteads[0]];
  Works.WORKS.beside = 40;
  const tile = [...Array(st.w.N).keys()].find((t) => Works.placeWhy(st, f, 'chapel', t) === null);
  assert.ok(tile !== undefined, `a place for a chapel: ${Works.placeWhy(st, f, 'chapel')}`);
  const args = { what: 'work', kind: 'chapel', tile };
  assert.strictEqual(
    issue(st, { actor: head(st, 0), verb: 'project', target: f.household, args, source: 'pawn' }),
    true,
  );
  assert.strictEqual(parts(st).church, 0, 'half built it gives nothing');
  const fac = Rec.at(st, tile);
  const plan = VB['sim/projects'].projectsOf(st, 'household', f.household).find((p) => p.facility === fac.id);
  while (fac.built === null) Rec.raiseOn(st, plan);
  near(parts(st).church, WORKS.term.chapel, 'a whole chapel');
  assert.strictEqual(parts(st, 1).church, 0, 'its own village alone has it');
  fac.walls = 'stone';
  near(parts(st).church, WORKS.term.chapel * NAME.stone, 'in stone, half as much again');
  fac.condition = 0.5;
  near(parts(st).church, WORKS.term.chapel * NAME.stone * 0.5, 'half decayed, half');
  assert.ok(parts(st).homes > 0, 'its homes');
  // its homes, by the mean of its farms: what each house gives its holder
  const homes = v.farmsteads.map((k) => {
    const p = st.pawns[st.households[st.farmsteads[k].household].holder];
    return VB['sim/society'].standingParts(st, p).reduce((n, x) => n + (x[2] === 'house' ? x[1] : 0), 0);
  });
  near(parts(st).homes, homes.reduce((a, b) => a + b, 0) / homes.length, 'the mean of its homes');
}
// its mill and its bridges
{
  const st = world(),
    [v] = st.villages,
    owner = { type: 'village', id: 0 },
    mill = Rec.make(st, 'mill', 0, owner, st.t);
  near(parts(st).mill, NAME.mill, 'a mill');
  mill.walls = 'stone';
  near(parts(st).mill, NAME.mill * NAME.stone, 'in stone, half as much again');
  mill.condition = 0.5;
  near(parts(st).mill, NAME.mill * NAME.stone * 0.5, 'half decayed, half');
  assert.strictEqual(parts(st, 1).mill, 0);
  const home = { type: 'household', id: st.farmsteads[v.farmsteads[0]].household };
  for (let n = 1; n <= 4; n++) {
    Rec.make(st, 'bridge', n, home, st.t).from = v.farmsteads[0];
    near(parts(st).bridges, Math.min(NAME.bridges, n * WORKS.term.bridge), `${n} bridges`);
  }
}
// a gathering it hosted, by the villages that came and the ale, till the next winter's; not the one ahead
{
  const st = world(),
    [v] = st.villages;
  v.gathering = { ...v.gathering, host: 0, year: 1, ale: 0 };
  st.villages[1].gathering = { ...st.villages[1].gathering, host: 0, year: 1, ale: 0 };
  assert.strictEqual(parts(st).host, 0, 'none held yet');
  emit(st, 'gatheringEnds', { host: 0, present: [head(st, 0), head(st, 1), head(st, 1, 1)], ale: 2 });
  near(parts(st).host, NAME.guest + 2 * NAME.ale, 'a guest village and two barrels');
  assert.strictEqual(parts(st, 1).host, 0, 'a guest hosts nothing');
  checkState(st);
  st.t += NAME.hostYears * YEAR;
  assert.strictEqual(parts(st).host, 0, 'forgotten a year on');
}
// its best-known and its best craftsman; its hungry and its empty farms
{
  const st = world(),
    [v] = st.villages,
    id = head(st, 0, 1);
  st.pawns[id].renown = 0.8;
  near(parts(st).known, NAME.known * 0.8, 'the best known');
  st.pawns[id].skills = { smithing: { level: 1, at: st.t } };
  near(parts(st).craft, NAME.craft * CRAFT_STANDING['grand master'], 'the best craftsman');
  emit(st, 'faithBroken', { by: id, worth: 20 });
  const shame = VB['sim/society'].standingParts(st, st.pawns[id]).find((x) => x[2] === 'shame')[1];
  assert.ok(shame < 0);
  near(parts(st).shame, shame / 3, "a holder's shame, one farm of three");
  const f = st.farmsteads[v.farmsteads[2]],
    hh = st.households[f.household];
  st.pawns[hh.members[0]].hungerLog = Array(12).fill(0.5);
  near(parts(st).hungry, -NAME.hungry / 3, 'a hungry farm of three');
  hh.dissolved = true;
  near(parts(st).empty, -NAME.empty / 3, 'an empty farm of three');
  f.state = 'ruin';
  assert.strictEqual(parts(st).empty, -0, 'a ruin is no farm any more');
}
// food given to a farm of another village, remembered less as the years go; not that given to a neighbour, nor other goods
{
  const st = world(),
    [v] = st.villages,
    of = (v, k = 0) => st.households[st.farmsteads[st.villages[v].farmsteads[k]].household],
    give = (to, good = 'grain') => booked(st, of(0), to, 300 / goodsWorth(good, 1), 'a farm', undefined, good);
  give(of(0, 1));
  give(of(1), 'cloth');
  assert.strictEqual(v.aid, undefined);
  give(of(1));
  near(parts(st).aid, NAME.aid * (1 - Math.exp(-300 / NAME.aidScale)), 'food for another village');
  st.t += NAME.aidHalf * YEAR;
  near(parts(st).aid, NAME.aid * (1 - Math.exp(-150 / NAME.aidScale)), 'half of it, years on');
}
// a season turns a little of it into renown, and it is saved
{
  const st = world(),
    [v] = st.villages;
  N.reckonVillages(st);
  const s = v.standing;
  near(v.renown, RISE.gain * s, 'the first season');
  N.reckonVillages(st);
  near(v.renown, RISE.gain * (s * Math.pow(0.5, SEASON_DAYS / (RISE.half * YEAR_DAYS)) + v.standing), 'the next');
  checkState(st);
  const V = Sim.villageNameOf(st, 0);
  near(
    V.total,
    V.from.reduce((n, x) => n + x.v, 0),
    'the page adds up the same parts',
  );
  st.villages[1].standing = 9; // the place of each by what was last reckoned
  v.standing = 8;
  assert.deepStrictEqual(
    [0, 1].map((k) => Sim.villageNameOf(st, k).place),
    [
      [2, 2],
      [1, 2],
    ],
  );
  const again = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
  assert.strictEqual(again.villages[0].renown, v.renown);
}
// what it does: a stranger of another village thinks better of its people, a neighbour does not; a poor name takes nothing
{
  const st = world(),
    [v] = st.villages,
    near0 = [head(st, 0, 1), head(st, 0)],
    far = [head(st, 1), head(st, 0)],
    think = ([a, b]) => answerOpinion(st, a, b),
    was = [think(near0), think(far)];
  v.standing = 0.6;
  v.renown = 0.4;
  near(think(near0), was[0], 'a neighbour knows the person');
  near(think(far) - was[1], SOCIAL.standing.weight * SOCIAL.standing.far * VILLAGE_NAME.afar, 'a stranger from afar');
  v.standing = -0.5;
  v.renown = 0;
  near(think(far), was[1], 'a poor name takes nothing');
}
// and its gathering is chosen sooner, by an hour for 100 points, up to nameMax
{
  const st = world(),
    [v] = st.villages;
  v.green = true;
  const people = st.pawns.filter((p) => st.farmsteads[st.households[p.household].farmstead].village === 1),
    hours = () => Gathering.rank(st, st.villages[1], people).find((x) => x[1] === 0)[0],
    was = hours();
  v.standing = 1;
  near(was - hours(), GATHERING.name, 'an hour nearer');
  v.standing = 9;
  near(was - hours(), GATHERING.nameMax, 'no more than its most');
}
console.log('villagename ok: its sources, its renown, a stranger better received, its gathering sooner chosen');
