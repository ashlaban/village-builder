// @suite fast
// Each field's own crops, year by year (Kim, 30 Dec 2026: each field may have its own sequence of crops, over one to five years; sim/courses
// layCrops, the verb cropPlan). On a tiny farm at seed 7, constructed states: what the plan reads before and after, its checks (the head
// alone, every field, as many years on each, known crops, what stands stays), a year's walk of a field through its courses, the plan
// kept against the village's usual rotation, a new field and a rotation taken; the seed held back; a save.
const assert = require('assert'),
  VB = require('../src/load.js');
const { DAY, SEASON_DAYS, YEAR_DAYS, cal } = VB['sim/rules'],
  { CROPS, farmCourses } = VB['sim/crops'];
const F = VB['sim/fields'],
  Courses = VB['sim/courses'],
  Rotations = VB['sim/rotations'],
  Plans = VB['sim/plans'],
  { seedNeed } = VB['sim/hunger'],
  { issue } = VB['sim/commands'];
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState, setForesight } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const ok = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants: ${what}`);
const at = (season, sday, year = 1) => ((year - 1) * YEAR_DAYS + season * SEASON_DAYS + sday) * DAY + 8; // 08:00 of that day
function farm(t, usual = 'every') {
  const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
    f = st.farmsteads[0],
    hh = st.households[f.household];
  setForesight(st, hh.holder, 0.55); // an ordinary head: the village's usual rotation
  while (f.fields.length > 3) f.fields.pop();
  st.villages[f.village].rotation = usual;
  hh.grain = { barley: 400, rye: 100, peas: 100 };
  setClock(st, t);
  const s = { st, f, hh, tiles: f.fields.map((fd) => fd.tile) };
  s.lay = (lists, actor = hh.holder) =>
    issue(st, {
      actor,
      verb: 'cropPlan',
      target: hh.id,
      args: { fields: lists.map((courses, i) => ({ tile: s.tiles[i], courses })) },
      source: 'player',
    });
  s.plan = () => Courses.cropPlan(st, f.id);
  return s;
}
const lists = (s) => s.plan().fields.map((q) => q.courses.join());
// A crop in: as sim/fields ends one
const harvest = (s, fd) => {
  fd.stage = 'ripe';
  F.reaped(s.st, fd, cal(s.st.t));
  F.carried(fd, 1e9);
};

{
  // laid out in spring: every field its own; read back as laid
  const s = farm(at(0, 2)),
    [a, b, c] = s.f.fields;
  assert.deepStrictEqual(lists(s), ['barley', 'barley', 'barley'], 'barley every year, one year long');
  assert.strictEqual(
    s.lay([
      ['barley', 'fallow', 'rye'],
      ['fallow', 'rye', 'barley'],
      ['peas', 'barley', 'barley'],
    ]),
    true,
  );
  assert.deepStrictEqual(lists(s), ['barley,fallow,rye', 'fallow,rye,barley', 'peas,barley,barley']);
  assert.deepStrictEqual([a.crop, b.crop, c.crop], ['barley', 'fallow', 'peas']);
  assert.strictEqual(s.f.rotationBy, s.hh.id, 'kept by its head');
  assert.strictEqual(Rotations.fieldView(s.st, a.tile).courses.join(), 'barley,fallow,rye');
  ok(s.st, 'laid out');
  // the seed held back: this year's fields', and a field's of every other crop laid out
  assert(seedNeed(s.st, s.hh, 'rye') === CROPS.rye.seed && seedNeed(s.st, s.hh, 'peas') === CROPS.peas.seed);
  // the rule leaves it alone, whatever the village does
  s.st.villages[s.f.village].rotation = 'three';
  setClock(s.st, at(0, 3));
  Plans.reviewed(s.st, Plans.planOf(s.st, 'household', s.hh.id), cal(s.st.t));
  assert.deepStrictEqual(lists(s), ['barley,fallow,rye', 'fallow,rye,barley', 'peas,barley,barley'], 'after a review');
  // what stands stays in its year; another field may change all the same
  F.sown(a, cal(s.st.t));
  const rest = [
    ['fallow', 'rye', 'barley'],
    ['peas', 'barley', 'barley'],
  ];
  assert(/under barley until its harvest/.test(s.lay([['peas', 'fallow', 'rye'], ...rest])));
  assert.strictEqual(s.lay([['barley', 'peas', 'barley'], ...rest]), true, 'its later years are free');
  // its harvest in, the field goes on: in autumn the year's crop is over, the next year's comes
  setClock(s.st, at(2, 1));
  harvest(s, a);
  assert(a.crop === 'peas' && s.plan().fields[0].from === 1 && lists(s)[0] === 'barley,peas,barley', lists(s)[0]);
  // the page's year turns in winter II: peas is this year's now, and after the three years the first comes again
  setClock(s.st, at(3, 5));
  assert(s.plan().fields[0].from === 0 && lists(s)[0] === 'peas,barley,barley', lists(s)[0]);
  ok(s.st, 'a year on');
}
{
  // rye is sown the autumn before its year: laid out in spring for next year, it is sown this autumn
  const s = farm(at(0, 2)),
    a = s.f.fields[0];
  assert(
    /too late for rye this year/.test(
      s.lay([
        ['fallow', 'rye'],
        ['barley', 'barley'],
        ['rye', 'barley'],
      ]),
    ),
  );
  assert.strictEqual(
    s.lay([
      ['fallow', 'rye'],
      ['barley', 'barley'],
      ['barley', 'rye'],
    ]),
    true,
  );
  setClock(s.st, at(1, 0));
  F.fieldsDay(s.st, cal(s.st.t));
  assert(
    /lies fallow this year/.test(
      s.lay([
        ['barley', 'rye'],
        ['barley', 'barley'],
        ['barley', 'barley'],
      ]),
    ),
  );
  setClock(s.st, at(2, 0));
  F.fieldsDay(s.st, cal(s.st.t));
  assert(a.crop === 'rye' && s.plan().fields[0].from === 1 && lists(s)[0] === 'fallow,rye', JSON.stringify(s.plan()));
  F.sown(a, cal(s.st.t));
  assert(s.plan().fields[0].taken && lists(s)[0] === 'fallow,rye', 'sown, it still stands in next year');
  setClock(s.st, at(1, 3, 2));
  assert(s.plan().fields[0].from === 0 && lists(s)[0] === 'rye,fallow', 'and in the year after in this one');
}
{
  // not sown in time, the crop waits for the next spring, and the years after it with it
  const s = farm(at(0, 2)),
    a = s.f.fields[0],
    L = ['barley', 'fallow', 'peas'];
  assert.strictEqual(s.lay([L, L, L]), true);
  for (let d = 3; d < SEASON_DAYS + 2; d++) {
    setClock(s.st, at(0, d));
    F.fieldsDay(s.st, cal(s.st.t));
  }
  assert(a.crop === 'barley' && s.plan().fields[0].from === 1 && lists(s)[0] === 'peas,barley,fallow', lists(s)[0]);
  ok(s.st, 'missed');
}
{
  // the checks; a refusal changes nothing
  const s = farm(at(0, 2)),
    three = (k) => [k, k, k],
    before = JSON.stringify(s.f);
  const other = s.hh.members.find((id) => id !== s.hh.holder);
  if (other !== undefined) assert(/only its head/.test(s.lay(three(['barley']), other)));
  assert(/every field/.test(s.lay([['barley']])));
  assert(/1 to 5 years/.test(s.lay(three([]))) && /1 to 5 years/.test(s.lay(three(Array(6).fill('barley')))));
  assert(/as many years/.test(s.lay([['barley'], ['barley', 'peas'], ['barley']])));
  assert(/no crop millet/.test(s.lay(three(['millet']))) && /no crop toString/.test(s.lay(three(['toString']))));
  assert.strictEqual(JSON.stringify(s.f), before);
}
{
  // out of turn it stands in its year and the plan goes on; a new field bears barley as many years; a rotation taken ends it all
  const s = farm(at(0, 2)),
    [a, , c] = s.f.fields;
  s.f.fields.pop();
  s.tiles.pop();
  assert.strictEqual(
    s.lay([
      ['barley', 'peas'],
      ['peas', 'barley'],
    ]),
    true,
  );
  s.f.fields.push(c);
  Courses.placeField(s.st, s.f, s.hh, c);
  assert.strictEqual(c.courses.join(), 'barley,barley');
  s.tiles.push(c.tile);
  ok(s.st, 'a new field');
  const head = (verb, args) => issue(s.st, { actor: s.hh.holder, verb, target: s.hh.id, args, source: 'player' });
  assert.strictEqual(head('sowOutOfTurn', { tile: a.tile, crop: 'fallow' }), true);
  assert.strictEqual(lists(s)[0], 'fallow,peas');
  ok(s.st, 'out of turn');
  const back = VB.sim.load(w, JSON.parse(JSON.stringify(VB.sim.save(s.st))));
  assert.deepStrictEqual(Courses.cropPlan(back, s.f.id), s.plan(), 'a save keeps it');
  assert.strictEqual(head('rotation', { rotation: 'every' }), true);
  assert(s.f.fields.every((fd) => fd.courses === undefined && fd.step === 0));
  ok(s.st, 'a rotation taken');
  // the years without dung: kept, turned with the crops, carried by a save, and gone with a rotation taken
  const plain = s.plan().fields.map((q) => ({ tile: q.tile, courses: ['barley', 'peas'], bare: [false, true] }));
  assert.strictEqual(head('cropPlan', { fields: plain }), true);
  assert(s.plan().fields.every((q) => q.bare.join() === 'false,true'));
  assert.deepStrictEqual(
    Courses.cropPlan(VB.sim.load(w, JSON.parse(JSON.stringify(VB.sim.save(s.st)))), s.f.id),
    s.plan(),
  );
  assert.notStrictEqual(head('cropPlan', { fields: plain.map((q) => ({ ...q, bare: [true] })) }), true);
  ok(s.st, 'without dung');
  assert.strictEqual(head('rotation', { rotation: 'every' }), true);
  assert(s.f.fields.every((fd) => fd.bare === undefined));
  // every field at rest: nothing breaks in the head's reckoning of its fields
  assert.strictEqual(s.lay([['fallow'], ['fallow'], ['fallow']]), true);
  assert(farmCourses(s.f.fields).every((k) => k === 'fallow') && VB['sim/fieldplans'].fieldsWanted(s.st, s.hh) > 0);
  Plans.reviewed(s.st, Plans.planOf(s.st, 'household', s.hh.id), cal(s.st.t));
  ok(s.st, 'all at rest');
}
{
  // new fields cleared in a season of their own (Kim, 30 Dec 2026: "clear 3 fields in the spring, and three in summer"): none is worked before,
  // each is reckoned to bear from its clearing on, and a household planned by hand clears and sows it in its season
  const s = farm(at(0, 2)),
    head = (verb, args) => issue(s.st, { actor: s.hh.holder, verb, target: s.hh.id, args, source: 'player' }),
    { projectsOf } = VB['sim/projects'],
    Sim = VB.sim,
    tiles = [];
  Sim.inhabit(s.st, s.hh.holder);
  Sim.setAuto(s.st, s.hh.holder, false);
  for (let i = 0; i < 2; i++) {
    const tile = VB['sim/fieldplans'].pickField(s.st, s.f, s.hh);
    assert.strictEqual(head('project', { what: 'field', tile }), true);
    tiles.push(tile);
  }
  const [a, b] = tiles,
    fields = (clear, extra = {}) =>
      s.plan().fields.map((q) => ({
        tile: q.tile,
        courses: q.courses,
        ...(q.tile in clear ? { clear: clear[q.tile] } : {}),
        ...extra,
      }));
  const summer = { year: 0, season: 1 },
    spring = { year: 1, season: 0 };
  assert.strictEqual(head('cropPlan', { fields: fields({ [a]: summer, [b]: spring }) }), true);
  const of = (tile) => s.plan().fields.find((q) => q.tile === tile),
    plan = (tile) => projectsOf(s.st, 'household', s.hh.id).find((p) => p.steps[0].place === tile);
  assert.deepStrictEqual([of(a).clear, of(b).clear], [summer, spring]);
  assert.deepStrictEqual([of(a).from, of(b).from], [1, 1], 'cleared in summer: barley the spring after');
  assert.strictEqual(plan(a).opens, SEASON_DAYS * DAY);
  assert.strictEqual(plan(b).opens, YEAR_DAYS * DAY);
  // laid out again without a word of it, it keeps its season; null: at once
  assert.strictEqual(head('cropPlan', { fields: fields({}) }), true);
  assert.deepStrictEqual(of(a).clear, summer);
  assert.strictEqual(head('cropPlan', { fields: fields({ [a]: null }) }), true);
  assert(of(a).clear === null && plan(a).opens === undefined);
  assert.strictEqual(head('cropPlan', { fields: fields({ [a]: summer }) }), true);
  // a winter is the one before its year's spring
  assert.strictEqual(head('cropPlan', { fields: fields({ [a]: { year: 1, season: 3 } }) }), true);
  assert.strictEqual(plan(a).opens, 3 * SEASON_DAYS * DAY);
  assert.deepStrictEqual([of(a).clear, of(a).from], [{ year: 1, season: 3 }, 1]);
  assert.strictEqual(head('cropPlan', { fields: fields({ [a]: summer }) }), true);
  const no = (clear) => String(head('cropPlan', { fields: fields(clear) }));
  assert(/made already/.test(no({ [s.tiles[0]]: summer })));
  assert(
    /2 years ahead/.test(no({ [a]: { year: 3, season: 0 } })) &&
      /one of the seasons/.test(no({ [a]: { year: 1, season: 4 } })),
  );
  ok(s.st, 'fields that wait');
  assert.deepStrictEqual(
    Courses.cropPlan(Sim.load(w, JSON.parse(JSON.stringify(Sim.save(s.st)))), s.f.id),
    s.plan(),
    'a save keeps their seasons',
  );
  // in Projects each season's fields stand from its first day
  for (const x of tiles) assert.strictEqual(Sim.plan(s.st, s.hh.holder, 'add', { plant: x, inTime: true }), true);
  const ground = Sim.projectsView(s.st, s.hh.holder).projects.filter((p) => p.kind === 'ground');
  assert.deepStrictEqual(
    ground.map((p) => [p.steps[0].start, p.tiles.join()]),
    [[SEASON_DAYS * DAY, String(a)]],
  );
  // played: untouched in spring, cleared in summer, not sown before the next spring
  const field = (tile) => s.f.fields.find((fd) => fd.tile === tile),
    job = (tile) =>
      [...s.st.jobs.values()].some((j) => j.site === tile && ['fell', 'grub', 'clear', 'break'].includes(j.kind));
  while (cal(s.st.t).season === 0) {
    assert(!job(a) && !job(b) && plan(a).open === 0, 'no work before its season');
    Sim.advance(s.st, DAY / 2);
  }
  Sim.advance(s.st, 11 * DAY);
  assert(
    field(a) && field(a).stage === 'stubble' && field(a).sown === null,
    'cleared in summer, not sown before its window',
  );
  assert(!job(b) && plan(b).open === 0, 'the other waits still');
  ok(s.st, 'one cleared');
  // no ground is cleared while it is frozen (Kim, 30 Dec 2026: "winter and autumn should also be possible, but not frozen ground")
  const { frozenAt, digsFrom } = VB['sim/climate'];
  while (!(cal(s.st.t).season === 3 && frozenAt(s.st, b))) Sim.advance(s.st, DAY / 2);
  assert.strictEqual(head('cropPlan', { fields: fields({ [b]: null }) }), true);
  assert(digsFrom(s.st, b, s.st.t) > s.st.t);
  while (frozenAt(s.st, b)) {
    assert(!job(b) && plan(b).steps.every((x) => !x.done), 'frozen: it waits');
    Sim.advance(s.st, DAY / 4);
  }
  Sim.advance(s.st, DAY);
  assert(job(b) || !plan(b) || plan(b).open > 0, 'thawed: it is worked');
}
console.log("cropplan: ok (each field's own crops, year by year)");
