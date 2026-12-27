// @suite integration
// VB-705: standing is the sum of a pawn's public deeds. Every member of a village starts at DEED.base; a farm held adds DEED.held, and after
// the holding ends it fades with a half-life of DEED.heldHalf years; a holder's spouse has no term of its own position (the house's term is
// the household's); a gift of food given adds its worth to a sum that halves in DEED.giftHalf years, read as DEED.gift x (1 - exp(-sum /
// giftScale)). Nothing decays by a pass: each term is read in closed form from its value and the hour it was set.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { setClock } = require('./lib/clock.js');
const { YEAR } = VB['sim/rules'],
  S = VB['sim/society'],
  { DEED } = S,
  { emit } = VB['sim/events'];
const { spouseOf, isHolder } = VB['sim/records'];
const rows = Array.from({ length: 12 }, () => '................');
const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3, sizes: [5, 5, 5] }], { seed: 4 });
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} against ${b}`);
const part = (p, label) => (S.standingParts(st, p).find((x) => x[0] === label) || [null, 0])[1];
const sum = (p) => S.standingParts(st, p).reduce((s, x) => s + x[1], 0);

const hh = st.households[0],
  holder = st.pawns[hh.holder],
  sp = spouseOf(st, holder.id);
assert.ok(sp !== null, 'the scene: a holder with a spouse');
S.refreshStanding(st);
// the base for every member, the holding for the holder only
for (const id of st.living) near(part(st.pawns[id], 'A member of the village'), DEED.base, `pawn ${id}'s base`);
near(part(holder, 'Holds a farm'), DEED.held, "the holder's farm");
assert.strictEqual(
  part(st.pawns[sp], 'Holds a farm') + part(st.pawns[sp], 'Held a farm'),
  0,
  'the spouse holds nothing of its own',
);
assert.ok(!S.standingParts(st, st.pawns[sp]).some((x) => /spouse/i.test(x[0])), 'no base by status for the spouse');
near(holder.standing, sum(holder), 'standing is the sum of its parts');
// as the portrait tells it: the rows add up to the standing, each within its most, and the rank counts those above
{
  const s = S.statusOf(st, holder.id),
    above = st.living.filter((id) => st.pawns[id].standing > holder.standing + 1e-9);
  near(s.total, holder.standing, 'the portrait shows the standing');
  near(
    s.from.reduce((n, r) => n + r.v, 0),
    s.total,
    'its rows add up',
  );
  assert.ok(s.village && s.all && s.village[0] <= s.village[1] && s.village[0] <= s.all[0], JSON.stringify(s));
  assert.ok(s.all[0] <= above.length + 1, `its place among all, ${s.all[0]}, no lower than those above it say`);
}

// the best craft alone, by its level's name (Kim, 25 Dec): a little from able, then rising a lot, each trade by its own weight; a name once made
// outlives the level, fading as a farm once held does
{
  const { wordOf, SKILLS } = VB['sim/skills'],
    p = st.pawns[sp],
    craft = () => S.statusOf(st, sp).from.find((r) => r.k === 'craft').v,
    worth = SKILLS.words.map(([, w]) => S.CRAFT_STANDING[w]);
  assert.deepStrictEqual(
    worth,
    [...worth].sort((a, b) => a - b),
    'no level gives less than the one under it',
  );
  for (const [at, word] of SKILLS.words) {
    p.skills = { pottery: { level: at + 0.01, at: st.t }, weaving: { level: at / 2, at: st.t } };
    assert.strictEqual(wordOf(at + 0.01), word);
    near(craft(), S.CRAFT_STANDING[word], `${word}: its own worth, the lesser craft adding nothing`);
  }
  p.skills = { spinning: { level: 0.7, at: st.t } };
  near(craft(), S.CRAFT_STANDING.expert * S.CRAFT_WEIGHT.spinning, 'a trade of every home counts by its weight');
  p.skills.pottery = { level: 0.55, at: st.t };
  near(craft(), 0.2, 'the craft that gives most, not the one best known');
  p.skills = { pottery: { level: 0.55, at: st.t } };
  S.refreshStanding(st);
  near(part(p, 'A skilled hand at pottery'), 0.2, 'a skilled hand, by name');
  p.skills = { pottery: { level: 0.4, at: st.t } };
  S.refreshStanding(st);
  near(craft(), 0.2, 'the name outlives the level');
  p.deeds.craft[1] = st.t - DEED.heldHalf * YEAR;
  near(craft(), 0.1, 'and halves in heldHalf years');
  p.deeds.craft[1] = st.t - 4 * DEED.heldHalf * YEAR;
  near(craft(), 0.1, 'until what it can do now is worth more');
  delete p.skills;
  delete p.deeds.craft;
  S.refreshStanding(st);
  near(craft(), 0, 'no craft, no term');
}

// a gift of 50 rations: its term, and the sum halving in giftHalf years
const giver = st.pawns[st.households[1].holder];
const before = giver.standing,
  told = S.giftAdds(st, giver.id, 50);
emit(st, 'gift', { giver: giver.id, worth: 50 });
const term = DEED.gift * (1 - Math.exp(-50 / DEED.giftScale));
near(part(giver, 'Gifts given'), term, 'a gift of 50 rations');
near(giver.standing - before, term, 'the giver gains at once');
near(told, term, 'as Give told it before');
assert.ok(S.giftAdds(st, giver.id, 50) < told, 'and the next one adds less');
assert.ok(term > 0.1 && term < 0.15, `50 rations give about 0.12 (${term})`);
emit(st, 'gift', { giver: giver.id, worth: 50 });
near(part(giver, 'Gifts given'), DEED.gift * (1 - Math.exp(-100 / DEED.giftScale)), 'two gifts sum their worth');

// renown (RISE): a season's turn adds a share of the standing earned, never of what every head has, and spends none; a child begins with a share
// of its better known parent's; a stone raised to that parent passes on more of it, one raised to a stranger none
{
  const { RISE } = S,
    child = st.pawns.find((p) => p.alive && p.father === holder.id),
    was = { born: child.born, age: child.age },
    kept = Math.pow(0.5, 1 / (4 * RISE.half)), // over a season
    earned = (p) =>
      S.standingParts(st, p)
        .filter((x) => !['farm', 'office'].includes(x[2]))
        .reduce((n, x) => n + x[1], 0);
  // in office, whose own standing gives no renown (and so no start in the vote: Kim, 25 Dec)
  const village = st.villages[st.farmsteads[st.households[1].farmstead].village],
    alderman = village.alderman;
  village.alderman = giver.id;
  assert.ok(part(giver, 'Alderman') > 0, 'the scene: a giver in office');
  assert.ok(earned(giver) > 0.1, 'the scene: a giver known for its gifts');
  const stood = sum(giver);
  S.reckonRenown(st);
  near(giver.renown, RISE.gain * earned(giver), 'a season adds its share of what was earned');
  near(sum(giver), stood, 'and standing is not spent');
  assert.strictEqual(child.renown, undefined, 'a child has none of its own yet');
  const first = giver.renown;
  S.reckonRenown(st);
  near(giver.renown, first * kept + RISE.gain * earned(giver), 'the next season adds to what is kept');
  near(S.statusOf(st, giver.id).renown.now, giver.renown, 'as the portrait tells it');
  near(S.statusOf(st, giver.id).renown.gain, RISE.gain * earned(giver), 'and what a season adds');
  // read beside standing, by each task's own weight
  const { RENOWN, regard } = VB['sim/regard'];
  for (const task of Object.keys(RENOWN))
    near(regard(giver, task), giver.standing + RENOWN[task] * giver.renown, `the regard for ${task}`);
  near(regard(child, 'meeting'), child.standing, "a child's is its standing");
  holder.renown = 0.8;
  st.pawns[sp].renown = 0.2;
  Object.assign(child, { born: st.t - 20 * YEAR, age: 20 });
  const own = RISE.gain * earned(child),
    father = 0.8 * kept + RISE.gain * earned(holder);
  S.reckonRenown(st);
  near(holder.renown, father, "the father's");
  const begun = child.renown;
  near(
    begun,
    RISE.child * (child.id > holder.id ? father : 0.8) + own,
    'the child begins with a share of the better parent’s',
  );
  S.reckonRenown(st);
  near(child.renown, begun * kept + own, 'once, not every season');
  const had = child.renown,
    farm = st.farmsteads[hh.farmstead],
    stone = (dead) => {
      farm.memorials = [{ kind: 'granite', grade: 1, made: st.t, heir: child.id, dead }];
      emit(st, 'memorial', { heir: child.id, farm: farm.id });
    };
  near(S.stoneRenown(st, child.id, holder.id), RISE.stone * holder.renown, 'as the act tells it before');
  stone(giver.id);
  near(child.renown, had, 'a stone to one who was no parent and no spouse passes on no renown');
  stone(holder.id);
  near(child.renown, had + RISE.stone * holder.renown, "a stone to a parent passes on more of the parent's renown");
  near(child.standing, sum(child), 'and its standing counts at once');
  // a spouse once dead is no spouse now, but was wed: the stone counts for it as for a parent
  const union = st.unions.find((u) => u.end === null && (u.a === holder.id || u.b === holder.id));
  union.end = st.t;
  near(S.stoneRenown(st, sp, holder.id), RISE.stone * holder.renown, 'a stone to a dead spouse passes on its renown');
  union.end = null;
  holder.died = st.t - RISE.half * YEAR;
  near(S.renownOf(st, holder), holder.renown / 2, "a dead one's is read faded, by half in RISE.half years");
  holder.died = null;
  // what was changed by hand, put back
  village.alderman = alderman;
  farm.memorials = undefined;
  Object.assign(child, was);
  for (const p of st.pawns) delete p.renown;
  S.refreshStanding(st);
}

// a holder who retires: held, faded by half in heldHalf years (the clock moved by hand; nothing else runs)
assert.ok(Sim.retireHolder(st, hh.id), 'the holder retires to its heir');
assert.ok(!isHolder(st, holder.id));
near(part(holder, 'Held a farm'), DEED.held, 'at once the old holder keeps the term');
setClock(st, st.t + DEED.heldHalf * YEAR);
near(part(holder, 'Held a farm'), DEED.held / 2, 'after heldHalf years, half');
near(
  part(giver, 'Gifts given'),
  DEED.gift * (1 - Math.exp(-(100 * Math.pow(0.5, DEED.heldHalf / DEED.giftHalf)) / DEED.giftScale)),
  'the gifts fade with giftHalf',
);
// long after, the term is dropped from the record at the next refresh
setClock(st, st.t + 20 * DEED.heldHalf * YEAR);
S.refreshStanding(st);
assert.ok(!holder.deeds || !holder.deeds.held, 'a faded term is dropped');
assert.ok(!giver.deeds || !giver.deeds.gift, 'a faded gift is dropped');
assert.deepStrictEqual(
  checkState(st).filter((x) => /deed/.test(x)),
  [],
  'the deeds are well formed',
);
// the debug retirement gives a minor heir a guardian, as every handover does
{
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
  const s = tinyState(tinyWorld(Array(14).fill('.'.repeat(20))), [{ at: [9, 7], farms: 1, sizes: [5] }], { seed: 3 }),
    home = s.households[0];
  for (const m of home.members)
    if (s.pawns[m].father === home.holder) Object.assign(s.pawns[m], { born: s.t - 9 * Sim.YEAR, age: 9 });
  assert.ok(Sim.retireHolder(s, home.id), 'handed to the heir');
  assert.strictEqual(s.pawns[home.holder].age, 9, 'the scene: a minor heir');
  assert.ok(home.ward === home.holder && Number.isInteger(home.guardian), 'with a guardian');
}
console.log('deeds: base, a farm held and held before, gifts given and their fading');
