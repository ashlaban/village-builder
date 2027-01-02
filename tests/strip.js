// @suite fast
// The strip (VB-1764; design.md section 7, Plans at four scales: The page): every body's plan at four zooms through Sim.strip, and
// the cases of the two views it replaced, the timetable (VB-477) and the agenda (VB-1644), each in its own block.

// ---- the timetable (VB-477) ----
// The timetable and the head's verbs on the day (VB-477; design.md section 7, The timetable): a household's day as a view, each member's
// list laid end to end with its walks, each task a range by the viewer's estimate, worked out when asked and writing nothing; the head
// reorders a member's list, gives a task to another member and calls a member off, each checked, the change standing until the day is
// next allotted. On the small constructed state of tests/day.js: three farms on open ground, spring day 0.
const { setAutoOff } = require('./lib/byhand.js')(require('../src/load.js'));
require('./lib/tilling.js')(require('../src/load.js'));
// the strip's cases are laid on the work standing before a review: the plan's edits wait for the review hour (sim/jobs waitEdits)
require('../src/load.js')['sim/jobs'].waitEdits(true);
{
  const assert = require('assert');
  const VB = require('../src/load.js'),
    Sim = VB.sim,
    { issue } = VB['sim/commands'];
  const { tinyWorld, tinyState, wantsField } = require('./lib/tiny.js'),
    { canon } = require('./lib/canon.js'),
    { checkState } = require('./lib/invariants.js');
  const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
  const st = wantsField(tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 }));
  st.makeFields = false;
  Sim.advance(st, 4.5);
  const dayOf = (id) => st.plans.households.get(id).day;
  // a household with two grown members with tasks, and its head
  const hh = st.households.find(
    (h) =>
      !h.dissolved && h.holder !== null && h.members.filter((m) => (dayOf(h.id).lists[m] || []).length > 1).length >= 2,
  );
  assert.ok(hh, 'a household with two members at work');
  const head = hh.holder,
    [m1, m2] = hh.members.filter((m) => dayOf(hh.id).lists[m].length > 1);

  // the household's day as `looker` reckons it, and a row's list
  const today = (looker) => Sim.strip(st, { type: 'household', id: hh.id }, 'today', looker);

  // 1. The view: one row a living member; entries end to end, each walk then its range; lo <= mid <= hi; progress exact; nothing written.
  {
    const before = canon(st);
    const T = today(null);
    assert.strictEqual(canon(st), before, 'the timetable writes nothing');
    assert.strictEqual(T.reckoner, st.plans.households.get(hh.id).head.pawn, 'by default the head reckons it');
    assert.strictEqual(T.edited, null, 'no change by the head yet');
    assert.deepStrictEqual(
      T.rows.map((r) => r.id).sort(),
      hh.members.filter((m) => st.pawns[m].died === null).sort(),
      'a row a living member',
    );
    for (const { id, list: r } of T.rows) {
      let end = { lo: 0, mid: 0, hi: 0 };
      for (const e of r.entries) {
        assert.ok(e.lo <= e.mid + 1e-9 && e.mid <= e.hi + 1e-9, `${e.key}: lo <= mid <= hi`);
        assert.ok(e.walk >= 0 && e.done >= 0 && e.done <= 1, `${e.key}: a walk and its share done`);
        for (const k of ['lo', 'mid', 'hi']) {
          assert.ok(
            Math.abs(e.start[k] - (end[k] + e.walk)) < 1e-9,
            `${e.key}: begins after the last, and its walk (${k})`,
          );
          assert.ok(Math.abs(e.end[k] - (e.start[k] + e[k])) < 1e-9, `${e.key}: ends after its hours (${k})`);
        }
        end = e.end;
      }
      const keys = r.entries.map((e) => e.key).concat(r.rest);
      assert.ok(
        keys.every((k) => dayOf(hh.id).lists[id].includes(k)),
        `pawn ${id}: every entry is of its list`,
      );
    }
    // another pawn's estimate: the same tasks, by its own judgement
    const other = hh.members.find((m) => m !== head && st.pawns[m].died === null);
    const O = today(other);
    assert.strictEqual(O.reckoner, other);
    assert.deepStrictEqual(
      O.rows.map((r) => r.list.entries.map((e) => e.key)),
      T.rows.map((r) => r.list.entries.map((e) => e.key)),
      'the same lists',
    );
  }

  // 1a. A task longer than the hours a member is given: its walk out, its part of the work and of the walks home are those hours, no more.
  {
    const c = structuredClone(st),
      day = c.plans.households.get(hh.id).day,
      { listOf } = VB['sim/daylist'],
      { crow } = VB['sim/routes'],
      E = VB['sim/estimate'],
      at = VB['sim/pose'].tileHere(c, c.agents[m1]),
      far = [...c.jobs.values()].filter(
        (j) => j.owner.id === hh.id && ['plow', 'wood'].includes(j.kind) && crow(c, at, j.site) > 0,
      );
    for (const kind of ['plow', 'wood']) {
      const j = far.find((x) => x.kind === kind);
      assert.ok(j, `a ${kind} task a walk away`);
      Object.assign(day, { lists: { [m1]: [j.key] }, fits: { [m1]: [1] }, hours: { [m1]: [4] } });
      j.hours = 60; // lint-allow: owner a task of more than a day
      const [e] = listOf(c, day, head, head, m1).entries,
        whole = (way) => E.estimate(c, head, j, [m1]).mid + E.legsHours(E.homeLeg(c, j, way));
      assert.ok(
        e.part && (kind === 'plow' || whole() > E.estimate(c, head, j, [m1]).mid),
        `${kind}: a part, and its loads`,
      );
      const share = e.mid / whole(VB['sim/daylist'].walkHours);
      assert.ok(
        Math.abs(crow(c, at, j.site) + share * whole() - 4) < 1e-9,
        `${kind}: 4 hours given, ${crow(c, at, j.site) + share * whole()} laid, its walk counted once`,
      );
    }
  }

  // 1a'. A part ends with the working day, however many hours the morning gave; in the evening it is among the rest, unless in hand.
  {
    const c = structuredClone(st),
      day = c.plans.households.get(hh.id).day,
      { DAY, WORK } = VB['sim/rules'],
      j = [...c.jobs.values()].find((x) => x.owner.id === hh.id && x.kind === 'plow'),
      a = c.agents[m1],
      look = (h, inHand) => {
        c.t = Math.floor(c.t / DAY) * DAY + h;
        a.job = inHand ? j : null;
        return VB['sim/daylist'].listOf(c, day, head, head, m1);
      };
    Object.assign(day, { lists: { [m1]: [j.key] }, fits: { [m1]: [1] }, hours: { [m1]: [10] } });
    j.hours = 60; // lint-allow: owner a task of more than a day
    const ends = (h) => h + look(h, true).entries[0].end.mid;
    assert.ok(ends(WORK[0]) < WORK[1] - 1, `begun in the morning, its ten hours: to ${ends(WORK[0])}`);
    for (const h of [11, 14, 17]) assert.ok(Math.abs(ends(h) - WORK[1]) < 0.5, `at ${h}, to ${ends(h)}`);
    const eve = look(WORK[1] + 1, false);
    assert.deepStrictEqual([eve.entries.length, eve.rest], [0, [j.key]], 'the evening: none of it is laid');
    assert.strictEqual(look(WORK[1] + 1, true).entries.length, 1, 'but the one in hand');
  }

  // 1b. The view writes no saved state (review F1): the route cache stays as it was, and the save is the same, after the timetable and the
  // costs are read for every member of every household.
  {
    const before = JSON.stringify(Sim.save(st)),
      keys = [...st.pathCache.keys()].join();
    for (const h of st.households)
      if (!h.dissolved) {
        Sim.strip(st, { type: 'household', id: h.id }, 'today');
        for (const m of h.members) if (st.pawns[m].died === null) Sim.callCost(st, m);
      }
    assert.strictEqual([...st.pathCache.keys()].join(), keys, 'the route cache is not written by a view');
    assert.strictEqual(JSON.stringify(Sim.save(st)), before, 'the save is the same after the view');
  }

  // 2. The verbs: only the head changes the day; each refuses with its reason and changes nothing.
  {
    const before = canon(dayOf(hh.id));
    const notHead = hh.members.find((m) => m !== head && st.pawns[m].died === null);
    assert.match(
      String(
        issue(st, {
          actor: notHead,
          verb: 'dayOrder',
          target: hh.id,
          args: { member: m1, from: 0, to: 1 },
          source: 'player',
        }),
      ),
      /not the head/,
    );
    assert.match(
      String(
        issue(st, {
          actor: head,
          verb: 'dayOrder',
          target: hh.id,
          args: { member: m1, from: 0, to: 99 },
          source: 'player',
        }),
      ),
      /no place/,
    );
    assert.match(
      String(
        issue(st, {
          actor: head,
          verb: 'assign',
          target: hh.id,
          args: { key: 'nothing', from: m1, to: m2 },
          source: 'player',
        }),
      ),
      /not in pawn/,
    );
    assert.match(
      String(issue(st, { actor: head, verb: 'call', target: hh.id, args: { member: 999 }, source: 'player' })),
      /not a living member/,
    );
    assert.strictEqual(canon(dayOf(hh.id)), before, 'a refused change changes nothing');
  }

  // 3. dayOrder: the entry moves with its fit and hours; the day says the head changed it.
  {
    const d = dayOf(hh.id),
      l = d.lists[m1].slice(),
      f = d.fits[m1].slice(),
      h = d.hours[m1].slice();
    assert.strictEqual(
      issue(st, {
        actor: head,
        verb: 'dayOrder',
        target: hh.id,
        args: { member: m1, from: 0, to: 1 },
        source: 'player',
      }),
      true,
    );
    assert.deepStrictEqual(d.lists[m1], [l[1], l[0], ...l.slice(2)], 'the first two swapped');
    assert.deepStrictEqual(d.fits[m1], [f[1], f[0], ...f.slice(2)], 'their fits with them');
    assert.deepStrictEqual(d.hours[m1], [h[1], h[0], ...h.slice(2)], 'their hours with them');
    assert.deepStrictEqual(d.edited, { t: st.t, by: head }, 'the day says the head changed it');
    assert.deepStrictEqual(
      today(null).edited,
      { ...d.edited, who: 'the head' },
      'and the timetable says so, in words (VB-1756)',
    );
  }

  // 3b. A pawn's own day's order (VB-1756): the op dayOrder on its own plan (the verb plan, target the pawn) reorders its own list, for a
  // member that is not the head; never another's list, nor a list it does not have; it stands as the head's change does.
  {
    const d = dayOf(hh.id),
      own = (actor, id, args) =>
        issue(st, {
          actor,
          verb: 'plan',
          target: { type: 'pawn', id },
          args: { op: 'dayOrder', ...args },
          source: 'pawn',
        });
    const mem = hh.members.find((m) => m !== head && st.pawns[m].died === null && d.lists[m] && d.lists[m].length >= 2);
    if (mem !== undefined) {
      const l = d.lists[mem].slice(),
        f = d.fits[mem].slice(),
        h = d.hours[mem].slice(),
        other = hh.members.find((m) => m !== mem && st.pawns[m].died === null);
      assert.match(String(own(mem, other, { from: 0, to: 1 })), /its own plan only/, "not another's list");
      assert.match(String(own(mem, mem, { from: 0, to: 99 })), /no place/);
      assert.strictEqual(own(mem, mem, { from: 0, to: 1 }), true, 'a member reorders its own list');
      assert.deepStrictEqual(
        [d.lists[mem], d.fits[mem], d.hours[mem]],
        [
          [l[1], l[0], ...l.slice(2)],
          [f[1], f[0], ...f.slice(2)],
          [h[1], h[0], ...h.slice(2)],
        ],
        'its entries with their fits and hours',
      );
      assert.deepStrictEqual(d.edited, { t: st.t, by: mem }, 'the day says the member changed it');
      assert.strictEqual(
        today(null).edited.who,
        Sim.fullName(st.pawns[mem]),
        'the card names the member, not the head (review F1)',
      );
      assert.strictEqual(own(mem, mem, { from: 1, to: 0 }), true, 'and back');
    } else assert.fail('a member besides the head has two tasks in its list');
    const loner = st.pawns.find((p) => p.died === null && p.household === null);
    if (loner) assert.match(String(own(loner.id, loner.id, { from: 0, to: 1 })), /no household/);
  }

  // 4. assign: a task of m1's list that m2 does not hold goes to m2, with its hours; the free hours follow.
  {
    const d = dayOf(hh.id),
      given = (id, k) => {
        const i = d.lists[id].indexOf(k);
        return i >= 0 && (d.fits[id][i] === null || d.fits[id][i] > 0);
      };
    let a = null,
      b = null,
      j = null;
    for (const x of hh.members)
      for (const y of hh.members)
        for (const k of d.lists[x] || [])
          if (
            !j &&
            x !== y &&
            d.lists[y] &&
            d.lists[y].length &&
            given(x, k) &&
            !given(y, k) &&
            st.jobs.get(k) &&
            VB['sim/eligibility'].eligible(st, st.jobs.get(k), st.pawns[y])
          )
            [a, b, j] = [x, y, k];
    assert.ok(j, 'a task another member may take');
    {
      const i = d.lists[a].indexOf(j),
        h = d.hours[a][i],
        f1 = d.free[a],
        f2 = d.free[b];
      assert.strictEqual(
        issue(st, { actor: head, verb: 'assign', target: hh.id, args: { key: j, from: a, to: b }, source: 'player' }),
        true,
      );
      assert.ok(!d.lists[a].includes(j) && given(b, j), 'the task moved, given to the taker');
      assert.strictEqual(d.lists[b].filter((k) => k === j).length, 1, 'once in its list');
      assert.strictEqual(d.lists[b].length, d.fits[b].length);
      assert.strictEqual(d.hours[b].length, d.lists[b].length, 'lists, fits and hours stay beside each other');
      if (a in d.free) assert.ok(Math.abs(d.free[a] - (f1 + h)) < 1e-9, 'the giver gets its hours back');
      if (b in d.free) assert.ok(Math.abs(d.free[b] - Math.max(0, f2 - h)) < 1e-9, 'the taker gives them');
      assert.match(
        String(
          issue(st, { actor: head, verb: 'assign', target: hh.id, args: { key: j, from: b, to: b }, source: 'player' }),
        ),
        /another member/,
      );
      assert.match(
        String(
          issue(st, { actor: head, verb: 'assign', target: hh.id, args: { key: j, from: a, to: b }, source: 'player' }),
        ),
        /not in pawn/,
      );
    }
  }

  // 5. The cost of a call, then the call: its walk home and the load it leaves, named first; then the list is empty and it goes home.
  {
    Sim.advance(st, 2);
    const d0 = dayOf(hh.id);
    const m = hh.members.find((id) => st.agents[id].job && !st.agents[id].inside && d0.lists[id]);
    assert.ok(m !== undefined, 'a member out at its task');
    const cost = Sim.callCost(st, m);
    assert.ok(cost && cost.walk >= 0 && cost.load >= 0, 'a walk home and a load');
    if (st.agents[m].job) assert.strictEqual(cost.task, st.agents[m].job.key, 'the task it leaves');
    assert.strictEqual(
      issue(st, { actor: head, verb: 'call', target: hh.id, args: { member: m }, source: 'player' }),
      true,
    );
    const d = dayOf(hh.id);
    assert.deepStrictEqual([d.lists[m], d.fits[m], d.hours[m]], [[], [], []], 'its list is emptied');
    assert.strictEqual(st.agents[m].job, null, 'it lets its task go');
    assert.ok(st.agents[m].inside || st.agents[m].path, 'it is home, or on its way');
    checkState(st);
    // a task posted now is not slotted to the member called off (review F2), and it takes none of its old ones
    const anyKey = Object.values(d.lists)
      .flat()
      .find((k) => st.jobs.get(k));
    if (anyKey) VB['sim/day'].slotIn(st, hh, st.jobs.get(anyKey), Sim.cal(st.t));
    assert.deepStrictEqual(d.lists[m], [], 'nothing slotted to one called off');
    assert.ok(d.off.includes(m), 'it is off until the day is next allotted');
    // the call stands until the day is next allotted: the member takes no task from it meanwhile
    Sim.advance(st, 0.5);
    if (dayOf(hh.id).edited)
      assert.deepStrictEqual(dayOf(hh.id).lists[m], [], 'no task given back before the next allotment');
    VB['sim/day'].allot(st, hh, Sim.cal(st.t));
    assert.strictEqual(dayOf(hh.id).edited, undefined, 'the next allotment writes the day whole');
  }
  // 6. The played head reaches the verbs through Sim.head.
  {
    Sim.inhabit(st, head);
    assert.strictEqual(Sim.head(st, st.player.pawn, 'dayOrder', { member: m1, from: 0, to: 0 }), true);
  }
  // 7. Until my task ends: the cursor is the page's, its stops read only; it stops at the end or cut of the played pawn's task or leg, or at
  // what concerns its household.
  {
    const who = hh.members.find((m) => st.pawns[m].died === null && st.agents[m].job) ?? head;
    Sim.inhabit(st, who);
    const c = Sim.taskFrom(st);
    assert.strictEqual(c.pawn, who);
    let stop = null,
      steps = 0;
    while (!stop && steps < 480) {
      Sim.advance(st, 0.1);
      steps++;
      const before = canon(st);
      stop = Sim.taskStop(st, c);
      assert.strictEqual(canon(st), before, 'taskStop writes nothing to st');
    }
    assert.ok(stop, 'a stop within two days');
    assert.ok(
      ['task', 'leg', 'day', 'help', 'store', 'household'].includes(stop.why),
      `a stop of its own: ${stop.why}`,
    );
    assert.ok(typeof stop.text === 'string' && stop.text.length > 0);
    Sim.uninhabit(st);
    assert.strictEqual(Sim.taskFrom(st), null, 'no pawn played, no cursor');
  }
  console.log(
    'timetable ok: the view laid end to end and read only; dayOrder, assign, call checked and standing until the next allotment; until my task ends stops and writes nothing',
  );
}

// ---- the agenda (VB-1644) ----
// VB-1644: the agenda, the played pawn's queue and open work against their deadlines, a view the page reads. On a small constructed state:
// two queued jobs lie end to end at the pawn's own estimate; a sowing that cannot end within its window is late; open work not queued is
// listed with its deadline; a field project's step carries the steps after it to the sowing; the view writes nothing and no simulation
// module names it.
{
  const assert = require('assert'),
    { isDeepStrictEqual } = require('util');
  const VB = require('../src/load.js'),
    Sim = VB.sim;
  const { state } = require('./lib/probe.js');
  const { DAY, WORK } = VB['sim/rules'];
  const { estimate, handsFor } = VB['sim/estimate'];
  const { after } = VB['sim/ahead'];
  const { build } = require('../tools/writes.js');

  // working hours laid end to end: the closed form against the hour-by-hour walk
  for (const [t, h] of [
    [32, 5],
    [32, 10],
    [32, 11],
    [40, 30],
    [3, 2],
    [20, 12],
    [17.5, 2.3],
    [6, 0],
  ]) {
    let at = t,
      left = h;
    while (left > 1e-9) {
      const hr = at % DAY;
      if (hr < WORK[0]) at += WORK[0] - hr;
      else if (hr >= WORK[1]) at += DAY - hr + WORK[0];
      else {
        const d = Math.min(left, WORK[1] - hr);
        at += d;
        left -= d;
      }
    }
    if (h === 0 && (at % DAY < WORK[0] || at % DAY >= WORK[1]))
      at = Math.floor(at / DAY + (at % DAY >= WORK[1] ? 1 : 0)) * DAY + WORK[0];
    assert(Math.abs(after(t, h) - at) < 1e-9, `after(${t}, ${h}) = ${after(t, h)}, not ${at}`);
  }

  const st = state();
  // the second spring morning as work begins: the barley's sowing window, the jobs posted (later, the morning's allotment had the
  // ploughing done; Kim, 4 Dec: the reviews before it)
  for (const f of st.farmsteads) for (const fd of f.fields) fd.nutrients = Math.max(fd.nutrients, 1.15); // no field waits for its dung, the first step of its ploughing (30 Dec 2026)
  Sim.advance(st, DAY + (WORK[0] - (st.t % DAY)));
  // a member of a household with a field project under way and fields to hoe
  // (the first such household with two fields to hoe for its member: VB-312's new custom moved the seeded run)
  // its field work in the barley's window: hoeing or sowing (with hoeing of 40 hours, Kim, 8 Dec, a household of six has hoed two fields
  // by the second morning), and its project's step open to it
  const plows = (m) =>
    Sim.opportunities(st, m).filter(
      (o) =>
        o.verb === 'work' && o.kind === 'plow' && st.jobs.has(o.target) && st.agents[m].job !== st.jobs.get(o.target),
    );
  const stepOpen = (m) =>
    Sim.opportunities(st, m).some((o) => o.verb === 'work' && /^(clear|break|fell|grub)/.test(o.kind) && !o.why);
  let hh = null,
    id;
  for (const h of st.households) {
    const own = h.dissolved || h.farmstead === null ? null : VB['sim/projects'].ownOf(st, h.id);
    if (!own || own.what !== 'field') continue; // a field project (VB-1951: the probe's first with a project of its own may make a meadow)
    const m = h.members.find((k) => Sim.age(st, st.pawns[k]) >= 16 && plows(k).length >= 2 && stepOpen(k));
    if (m !== undefined && plows(m).length >= 2) {
      hh = h;
      id = m;
      break;
    }
  }
  // the view, checked to change nothing in st; a village's memo of whether it fishes (sim/drying villageFishes), which the asking of the
  // kinds fills when first read (Sim.opportunities as well), is filled first
  function view(who = st.player ? st.player.pawn : -1) {
    Sim.opportunities(st, id);
    const before = structuredClone(st),
      r = Sim.agenda(st, who);
    assert(isDeepStrictEqual(before, st), 'the agenda wrote to st');
    return r;
  }
  assert.strictEqual(view(), null, 'no agenda with no played pawn');
  const work = Sim.opportunities(st, id).filter(
    (o) => o.verb === 'work' && st.jobs.has(o.target) && st.agents[id].job !== st.jobs.get(o.target),
  );
  const hoes = work.filter((o) => o.kind === 'plow');
  assert(hoes.length >= 2, `two fields to hoe or sow, not ${hoes.length}`);
  Sim.inhabit(st, id);
  for (const o of hoes.slice(0, 2))
    assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: id, verb: 'work', target: o.target }), true);
  assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: id, verb: 'goHome' }), true);

  const ag = view(),
    [a, b, home] = ag.queue;
  // two queued jobs end to end, each at the pawn's own estimate with the hands its household's day gives the job (VB-1764: sim/estimate's
  // team-aware reckoning, the timetable's, in place of the agenda's own hands)
  for (const e of [a, b]) {
    const est = estimate(st, id, st.jobs.get(e.key), handsFor(st, st.jobs.get(e.key), id));
    assert.deepStrictEqual(e.hours, { lo: est.lo, mid: est.mid, hi: est.hi }, `${e.key}: the pawn's own estimate`);
    assert.strictEqual(e.verb, 'work');
    assert(e.site >= 0 && e.walk >= 0);
  }
  assert.strictEqual(a.starts, st.t, 'the first begins now');
  assert.strictEqual(a.ends, after(a.starts, a.walk + a.hours.mid));
  assert.strictEqual(b.starts, a.ends, 'the second begins where the first ends');
  assert.strictEqual(home.starts, b.ends);
  assert(home.hours === null && home.ends === after(home.starts, home.walk), 'going home by its walk alone');
  assert(
    a.deadline && /barley sowing/.test(a.deadline.what) && a.verdict === 'in time',
    `${a.verdict}: ${JSON.stringify(a.deadline)}`,
  );
  assert.strictEqual(ag.day.left, WORK[1] - (st.t % DAY));
  assert(
    Math.abs(ag.day.queued - (a.hours.mid + a.walk + b.hours.mid + b.walk + home.walk)) < 1e-9,
    'the hours queued',
  );

  // open work not queued, with its deadline: the other fields to hoe, by the barley's window; and its cause
  const queued = new Set([a.key, b.key]);
  assert(
    ag.open.every((e) => !queued.has(e.key)),
    'nothing queued is open',
  );
  assert.strictEqual(Sim.unqueue(st, st.player.pawn, 1), true); // the second hoeing taken off the queue is open work again
  const other = view().open.find((e) => e.key === b.key);
  assert(
    other && other.deadline && other.deadline.t === a.deadline.t && other.verdict === 'in time',
    'an open hoeing and its window',
  );
  assert.deepStrictEqual(other.hours, b.hours, 'begun now, its hours as queued');
  assert.strictEqual(Sim.queue(st, st.player.pawn, { actor: id, verb: 'work', target: b.key }), true);
  assert(ag.open.every((e) => 'why' in e && 'barred' in e && e.starts === st.t));

  // a field project's step: the steps after it to the sowing, the later ones at the crop's hours (rough), and the verdict of the chain
  const step = ag.open.find((e) => e.kind === 'clear' || e.kind === 'break' || e.kind === 'fell' || e.kind === 'grub');
  assert(step && step.then, 'a field project step carries then');
  const T = step.then,
    kinds = T.steps.map((s) => s.kind);
  assert.deepStrictEqual(kinds.slice(-2), ['break', 'plow'], `the chain ends in hoeing and sowing: ${kinds}`);
  assert(T.steps.slice(-1).every((s) => s.rough) && T.steps.slice(0, -1).every((s) => !s.rough));
  assert(
    T.deadline && ['in time', 'tight'].includes(T.verdict) && T.ends > step.ends && T.ends <= T.deadline.t,
    JSON.stringify(T),
  );

  // a sowing that cannot end within its window: the field's sowing queued an hour before the end of its window's last day
  const f = st.farmsteads[hh.farmstead],
    fd = f.fields[0],
    key = `plow:f${f.id}.${fd.id}`;
  const keep = { t: st.t, queue: Sim.controlOf(st, st.player.pawn).queue, had: st.jobs.get(key) };
  // a fresh sowing, none of it done (the field's own may be under way already: sowing takes its worth, sim/value)
  const sow = {
    key,
    kind: 'plow',
    site: fd.tile,
    field: fd,
    farm: f,
    owner: { type: 'household', id: hh.id },
    claims: [],
    done: 0,
    hours: 4, // more than the hour left, whatever the field's size
  };
  st.jobs.set(key, sow);
  Sim.controlOf(st, st.player.pawn).queue = [];
  Sim.queue(st, st.player.pawn, { actor: id, verb: 'work', target: key });
  st.t = a.deadline.t - 1;
  const late = view().queue[0];
  assert(
    late.deadline.t === a.deadline.t && late.ends > late.deadline.t && late.verdict === 'late',
    JSON.stringify(late),
  );
  // a tight one: its middle within the hour left, the top of its range past it
  const per = late.hours.mid / (sow.hours ?? VB['sim/kinds'].KINDS.plow.hours),
    was = sow.hours;
  sow.hours = (0.95 * (1 - late.walk)) / per;
  const tight = view().queue[0];
  assert(tight.ends <= tight.deadline.t && tight.verdict === 'tight', JSON.stringify(tight));
  if (was === undefined) delete sow.hours;
  else sow.hours = was;
  Object.assign(st, { t: keep.t });
  Sim.controlOf(st, st.player.pawn).queue = keep.queue;
  if (keep.had) st.jobs.set(key, keep.had);
  else st.jobs.delete(key);

  // no simulation module names the view: only the Sim facade reads it
  const r = build();
  const readers = r.deps
    .filter((d) => d.imports.includes('sim/ahead') || d.lookups.some((l) => l.key === 'sim/ahead'))
    .map((d) => d.mod);
  // the facade joins what a module gives the page (VB-1944): sim/strip names the agenda in its PAGE list, a facade over the strip, and no
  // module but the strip and the map's view of the plan (sim/whogoes, a view too) names sim/ahead, their engine (VB-1764)
  assert.deepStrictEqual(
    readers.filter((m) => m !== 'sim'),
    ['sim/strip', 'sim/whogoes'],
    `only sim, the strip and sim/whogoes read sim/ahead, not ${readers.join(', ')}`,
  );
  assert(VB['sim/strip'].PAGE.includes('agenda'), 'sim/strip gives the page its agenda');

  // VB-1647: the plan laid into days. On the tiny village of tests/plan.js with the played farmer alone (the others' hands would end its
  // tasks sooner than its own estimate says, which the view does not reckon): a routine, sleeping hours and two tasks.
  const { tinyWorld, tinyState, wantsField } = require('./lib/tiny.js');
  const { AWAKE } = VB['sim/sleep'];
  const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
  const alone = () => {
    const s = wantsField(tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 }));
    s.naturalDeaths = false;
    Sim.advance(s, 3);
    for (const p of s.pawns) if (p.id !== 0 && p.alive) VB['sim/lifecycle'].killPawn(s, p.id);
    Sim.advance(s, 0.1);
    Sim.inhabit(s, 0);
    setAutoOff(s, s.player.pawn);
    s.jobs.get('clear:f0').hours = 10; // more than what is left of the first day (VB-1951: with 8 it ended by 22)
    // the plow's work left fixed (VB-1758): what the others did of it in the first hours depends on when their days were allotted, and
    // the estimate's error grows with the work left
    const plow = s.jobs.get('plow:f0.1');
    plow.hours = VB['sim/work'].doneOf(s, plow) + 15;
    // and the trip to the woods begun afresh: a trip near its end is laid as its last minutes, while the routine goes on to the next
    const trip = s.jobs.get('wood:h0');
    if (trip) trip.done = 0;
    return s;
  };
  // (the kinds asked first, as by view above: a rule's route test fills the route cache when first asked, sim/routes hasRoute)
  const laid = (s) => {
    Sim.opportunities(s, s.player.pawn);
    const before = structuredClone(s),
      r = Sim.agenda(s, s.player.pawn);
    assert(isDeepStrictEqual(before, s), 'the agenda wrote to st');
    return r;
  };
  const segAt = (r, t) => r.days.flat().find((g) => t >= g.from && t < g.to);
  const P = alone();
  // a hand of middling skill (VB-2248): a head reckons every hand as middling, so a slower one would run past the hours laid
  const { SKILL } = VB['sim/skills'];
  P.pawns[0].skill = SKILL.types.map(() => 0.5);
  for (const k of SKILL.trait) P.pawns[0].traits[VB['sim/traits'].IDX[k]] = 0.5;
  assert.strictEqual(Sim.plan(P, P.player.pawn, 'routine', { kinds: ['grind', 'wood'] }), true);
  assert.strictEqual(Sim.plan(P, P.player.pawn, 'sleep', { from: 22, until: 6 }), true);
  P.jobs.get('clear:f0').hours = 8; // more than the hours the routine leaves of a day, less than those of two
  for (const key of ['clear:f0', 'plow:f0.1']) assert.strictEqual(Sim.plan(P, P.player.pawn, 'add', { key }), true);
  const L = laid(P),
    d0 = Math.floor(P.t / DAY);
  // three days, each its segments in order and end to end, from now to the third midnight
  assert.strictEqual(L.days.length, 3);
  L.days.forEach((list, d) => {
    assert.strictEqual(list[0].from, d ? (d0 + d) * DAY : P.t, `day ${d} begins at its start`);
    assert(Math.abs(list[list.length - 1].to - (d0 + d + 1) * DAY) < 1e-9, `day ${d} ends at midnight`);
    list.forEach((g, i) => {
      assert(g.to > g.from && ['sleep', 'routine', 'task', 'queue', 'free'].includes(g.what), JSON.stringify(g));
      assert(
        ['from', 'to', 'what', 'kind', 'key', 'site'].every((k) => k in g),
        JSON.stringify(g),
      );
      if (i) assert(Math.abs(list[i - 1].to - g.from) < 1e-9, `day ${d}: end to end`);
    });
  });
  // the sleeping hours slept, the routine once a day in order, then the tasks in order
  for (let d = 1; d < 3; d++) {
    const list = L.days[d];
    assert.deepStrictEqual([list[0].what, list[0].to - list[0].from], ['sleep', 6], `day ${d}: asleep until 6`);
    assert.deepStrictEqual(
      list.filter((g) => g.what === 'routine').map((g) => g.kind),
      ['grind', 'wood'],
      `day ${d}: the routine`,
    );
    assert.strictEqual(list[list.length - 1].what, 'sleep');
  }
  const tasks = L.days
    .flat()
    .filter((g) => g.what === 'task')
    .map((g) => g.key);
  assert.deepStrictEqual([...new Set(tasks)], ['clear:f0', 'plow:f0.1'], 'the tasks in order');
  // each task where the layout puts it: the first begins after the day's routine, broken off at the work day's end, 18 (Kim, 30 Dec 2026), and taken up the next day
  const [T1, T2] = L.plan;
  assert(
    T1.starts > P.t && T1.ends > (d0 + 1) * DAY && T2.starts === T1.ends && T2.ends > T2.starts,
    JSON.stringify(L.plan),
  );
  assert(T1.hours.mid > 0 && T2.deadline && T2.verdict === 'in time', JSON.stringify(T2));
  const work1 = L.days.flat().filter((g) => g.key === 'clear:f0');
  assert(work1.length >= 2 && Math.abs((work1[0].to % DAY) - 18) < 1e-9, 'the clearing broken off at 18');
  assert(
    L.days
      .flat()
      .every((g) => !['task', 'routine'].includes(g.what) || (g.from % DAY >= 6 && (g.to % DAY || DAY) <= 18 + 1e-9)),
    'nothing of the plan before 6 or after 18',
  );
  // the routine's hours a day, each kind from home; the hours owed at each day's end, by VB-1643's rule
  assert.deepStrictEqual(
    L.routine.map((r) => r.kind),
    ['grind', 'wood'],
  );
  assert(
    L.routine.every((r) => r.hours > 0),
    JSON.stringify(L.routine),
  );
  assert.strictEqual(L.owed.length, 3);
  const abed = (g) => g.what === 'sleep' || (g.what === 'free' && g.from % DAY >= 18), // an evening free is slept at home
    awake0 = L.days[0].filter((g) => !abed(g)).reduce((n, g) => n + g.to - g.from, 0),
    slept0 = L.days[0].filter(abed).reduce((n, g) => n + g.to - g.from, 0);
  assert(
    Math.abs(L.owed[0] - Math.max(0, P.pawns[P.player.pawn].sleep.owed + awake0 * AWAKE - slept0)) < 1e-6,
    `owed on day 0: ${L.owed}`,
  );

  // with no sleeping hours the work stops at 18 all the same, and is taken up at 6 (Kim, 30 Dec 2026)
  const N = alone();
  Sim.plan(N, N.player.pawn, 'add', { key: 'clear:f0' });
  N.jobs.get('clear:f0').hours = 40;
  const LN = laid(N);
  assert.deepStrictEqual(
    LN.days[1].map((g) => [g.what, g.from % DAY, g.to % DAY || DAY]),
    [
      ['free', 0, 6],
      ['task', 6, 18],
      ['free', 18, 24],
    ],
    'the evening and the night its own',
  );
  // the hours of work past(t, h) lays and worked(a, b) counts are each other's inverse, whatever the sleeping hours
  const { past, worked } = VB['sim/ahead'];
  for (const s of [
    null,
    { from: 21, until: 6 },
    { from: 17, until: 8 },
    { from: 9, until: 8 },
    { from: 11, until: 13 },
    { from: 2, until: 9 },
  ])
    for (const t of [6, 11.5, 12, 18, 20, 25])
      for (const h of [0.5, 9, 12, 13, 40]) {
        const to = past(t, h, s);
        assert(Math.abs(worked(t, to, s) - h) < 1e-6, `${JSON.stringify([s, t, h, to])}`);
        assert(Math.abs(past(t, h + 1e-6, s) - to) < 1e-3 || worked(to, to + 0.5, s) < 0.5, 'no later than it need be');
      }
  assert.strictEqual(past(6, 5, { from: 6, until: 18 }), Infinity, 'asleep all the working day: never done');
  // a command queued by hand goes first; with automatic behaviour on, the plan is not followed
  assert.strictEqual(Sim.queue(N, N.player.pawn, { actor: 0, verb: 'walkTo', target: N.villages[0].center }), true);
  assert.strictEqual(laid(N).days[0][0].what, 'queue');
  Sim.setAuto(N, N.player.pawn, true);
  assert(
    laid(N)
      .days.flat()
      .every((g) => g.what === 'queue' || g.what === 'free'),
    'not followed: queue and free',
  );

  // VB-1649: a plant task laid step by step: on the project's tile its clearing (posted), then its breaking, hoeing and sowing (not posted:
  // rough, at the step's and the crop's hours), the hoeing and the sowing not before the window opens; its entry the hours of all steps
  // left, ending at the sowing's end, the barley window its deadline and the chain's verdict; on a broken field the hoeing and the sowing
  const G = alone(),
    gsite = G.jobs.get('clear:f0').site,
    gfield = G.farmsteads[0].fields[0];
  assert.strictEqual(Sim.plan(G, G.player.pawn, 'add', { plant: gsite }), true);
  assert.strictEqual(Sim.plan(G, G.player.pawn, 'add', { plant: gfield.tile }), true);
  const LG = laid(G),
    [PA, PB] = LG.plan,
    CB = VB['sim/crops'].CROPS.barley.sow;
  assert.deepStrictEqual(
    PA.steps.map((x) => [x.kind, x.rough]),
    [
      ['clear', false],
      ['break', true],
      ['plow', true],
    ],
  );
  assert.deepStrictEqual(
    [PA.kind, PA.site, PA.step, PA.stands, PA.rough, PA.key],
    ['plant', gsite, 'clear', true, true, 'clear:f0'],
  );
  assert(Math.abs(PA.hours.mid - PA.steps.reduce((n, x) => n + x.hours.mid, 0)) < 1e-9, 'the hours of all steps left');
  assert.strictEqual(
    PA.deadline.t,
    (CB[0] * VB['sim/rules'].SEASON_DAYS + CB[2]) * DAY + WORK[1],
    'the barley window its deadline',
  );
  assert(
    /barley sowing/.test(PA.deadline.what) &&
      PA.verdict === 'in time' &&
      PA.starts === G.t &&
      PA.ends > PA.starts + PA.hours.mid,
    JSON.stringify(PA),
  );
  assert.deepStrictEqual(
    PB.steps.map((x) => [x.kind, x.rough]),
    [['plow', false]],
    'a broken field: its hoeing and sowing',
  );
  assert(
    Math.abs(PB.starts - PA.ends) < 1e-9 && PB.ends > PB.starts && PB.deadline.t === PA.deadline.t,
    JSON.stringify(PB),
  );
  const gseq = LG.days
    .flat()
    .filter((g) => g.what === 'task')
    .map((g) => `${g.site}:${g.kind}`);
  assert.deepStrictEqual(
    [...new Set(gseq)],
    [`${gsite}:clear`, `${gsite}:break`, `${gsite}:plow`, `${gfield.tile}:plow`].slice(0, new Set(gseq).size),
    `step by step: ${[...new Set(gseq)]}`,
  );
  assert(
    LG.days.flat().some((g) => g.kind === 'break' && g.key === null),
    'a step not posted is laid with no key',
  );
  // a plain task by key that is a step of the project is as it was: its own job, and `then` to the sowing
  const H = alone();
  Sim.plan(H, H.player.pawn, 'add', { key: 'clear:f0' });
  const PH = laid(H).plan[0];
  assert(
    PH.key === 'clear:f0' &&
      PH.kind === 'clear' &&
      !('steps' in PH) &&
      PH.then &&
      PH.then.steps.map((x) => x.kind).join() === 'break,plow',
    JSON.stringify(PH),
  );

  // VB-1650: a hay task and a harvest task laid as the plant task is: in spring, the hay's mowing and carrying not posted (rough), laid
  // no earlier than the haymaking opens, its deadline the haymaking's end; a field near ripe (a constructed state) its reaping from the
  // day it is expected ripe and its carrying after, its deadline the frost the head expects. Sim.planGaps lists the harvest that presses
  // with no task, and not once planned; it writes nothing.
  {
    const K = wantsField(tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4, herds: true }));
    K.naturalDeaths = false;
    Sim.advance(K, 3);
    for (const p of K.pawns) if (p.id !== 0 && p.alive) VB['sim/lifecycle'].killPawn(K, p.id);
    Sim.advance(K, 0.1);
    Sim.inhabit(K, 0);
    setAutoOff(K, K.player.pawn);
    const { SEASON_DAYS } = VB['sim/rules'],
      { MOW_LAST } = VB['sim/windows'],
      m = K.farmsteads[0].meadows[0],
      fd = K.farmsteads[0].fields[1];
    const today = Math.floor(K.t / DAY);
    fd.stage = 'growing';
    // ripe in two days: the latest sowing its tile's degree-days ripen by then (sim/weather ripeExpected)
    for (fd.sown = today; fd.sown > today - 48 && VB['sim/weather'].ripeExpected(K.w, fd) > today + 2;) fd.sown--;
    const gaps = () => {
      const before = structuredClone(K),
        r = Sim.planGaps(K, K.player.pawn);
      assert(isDeepStrictEqual(before, K), 'planGaps wrote to st');
      return r;
    };
    const g = gaps().find((x) => x.tile === fd.tile);
    assert(g && g.goal === 'harvest' && g.deadline.what === 'the frost' && g.days > 2, JSON.stringify(g));
    assert.strictEqual(Sim.plan(K, K.player.pawn, 'add', { hay: m.tile }), true);
    assert.strictEqual(Sim.plan(K, K.player.pawn, 'add', { harvest: fd.tile }), true);
    assert(!gaps().some((x) => x.tile === fd.tile), 'gone once planned');
    const LK = laid(K),
      [HA, HR] = LK.plan,
      open = SEASON_DAYS * DAY + WORK[0];
    assert.deepStrictEqual(
      HA.steps.map((x) => [x.kind, x.rough]),
      [
        ['mow', true],
        ['hay', true],
      ],
      JSON.stringify(HA.steps),
    );
    assert.deepStrictEqual([HA.kind, HA.site, HA.step, HA.stands, HA.rough], ['hay', m.tile, 'mow', false, true]);
    assert(
      HA.deadline.t === (2 * SEASON_DAYS + MOW_LAST) * DAY + WORK[1] && HA.deadline.what === 'the end of haymaking',
      JSON.stringify(HA.deadline),
    );
    assert(HA.starts >= open && HA.ends > HA.starts && HA.verdict === 'in time', JSON.stringify(HA));
    assert(
      Math.abs(HA.hours.mid - HA.steps.reduce((n, x) => n + x.hours.mid, 0)) < 1e-9,
      'the hours of all steps left',
    );
    assert.deepStrictEqual(
      HR.steps.map((x) => [x.kind, x.rough]),
      [
        ['reap', true],
        ['haul', true],
      ],
    );
    assert(
      HR.step === 'reap' && !HR.stands && HR.deadline.what === 'the frost' && HR.deadline.t === g.deadline.t,
      JSON.stringify(HR),
    );
    assert(
      HR.starts >= (fd.sown + VB['sim/crops'].CROPS[fd.crop].ripe) * DAY + WORK[0] && HR.ends > HR.starts && HR.verdict,
      JSON.stringify(HR),
    );
    const seq = LK.days
      .flat()
      .filter((x) => x.what === 'task')
      .map((x) => x.kind);
    assert(
      seq.length && seq.every((k) => k === 'reap' || k === 'haul') && seq[0] === 'reap',
      `the reaping laid first in the three days, the mowing not before summer: ${seq}`,
    );
  }

  // VB-1746: an unplayed pawn's agenda, gaps and build menu, through the keyed calls, as the played pawn's: twin states, the farmer played
  // in one and not in the other (no st.player there), the same plan; then a command queued for it by hand goes first in both.
  {
    const twin = (play) => {
      const s = wantsField(tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 }));
      s.naturalDeaths = false;
      Sim.advance(s, 3);
      for (const p of s.pawns) if (p.id !== 0 && p.alive) VB['sim/lifecycle'].killPawn(s, p.id);
      Sim.advance(s, 0.1);
      if (play) Sim.inhabit(s, 0);
      assert.strictEqual(setAutoOff(s, 0), true);
      assert.strictEqual(Sim.plan(s, 0, 'routine', { kinds: ['grind', 'wood'] }), true);
      assert.strictEqual(Sim.plan(s, 0, 'sleep', { from: 22, until: 6 }), true);
      for (const key of ['clear:f0', 'plow:f0.1']) assert.strictEqual(Sim.plan(s, 0, 'add', { key }), true);
      return s;
    };
    const U = twin(false),
      Y = twin(true),
      keyed = (s) => {
        Sim.opportunities(s, 0); // (the route cache filled first, as laid above)
        const before = structuredClone(s),
          r = { agenda: Sim.agenda(s, 0), gaps: Sim.planGaps(s, 0), menu: Sim.buildMenu(s, 0) };
        assert(isDeepStrictEqual(before, s), 'the keyed views wrote to st');
        return r;
      };
    assert(
      !U.player && VB['sim/steps'].taskPlan(U, 0).tasks.length === 2,
      'the unplayed pawn holds its plan, with no player',
    );
    const u = keyed(U),
      y = keyed(Y);
    assert(u.agenda && u.agenda.days.length === 3 && u.agenda.plan.length === 2, 'its plan laid into days');
    assert.deepStrictEqual(u, y, "the same agenda, gaps and menu as the played pawn's");
    for (const s of [U, Y])
      assert.strictEqual(Sim.queue(s, 0, { actor: 0, verb: 'walkTo', target: s.villages[0].center }), true);
    assert.strictEqual(Sim.agenda(U, 0).days[0][0].what, 'queue', 'its hand command first');
    assert.deepStrictEqual(Sim.agenda(U, 0), Sim.agenda(Y, 0), "and the same as the played pawn's");
  }

  // the layout and the feeder agree: what the pawn did, hour by hour over the three days (sampled each tenth), against what `days` said
  // at the start: the same act (sleep, routine of a kind, a task by its key, free), but within the estimate's error of a join
  const TOL = 3,
    joins = L.days
      .flat()
      .slice(1)
      .map((g) => g.from);
  let n = 0,
    same = 0,
    worst = 0;
  while (P.t < (d0 + 3) * DAY - 0.05) {
    Sim.advance(P, 0.1);
    const q = Sim.controlOf(P, P.player.pawn).queue[0],
      mark = q && q.plan,
      did = mark ? `${mark.from}:${mark.from === 'task' ? mark.key : (mark.kind ?? '')}` : q ? 'queue:' : 'free:',
      g = segAt(L, P.t - 0.05),
      said = `${g.what}:${g.what === 'task' ? g.key : (g.kind ?? '')}`;
    n++;
    if (did === said) {
      same++;
      continue;
    }
    const off = Math.min(...joins.map((j) => Math.abs(j - P.t)));
    worst = Math.max(worst, off);
    assert(
      off <= TOL,
      `at ${P.t.toFixed(1)} the pawn was on ${did}, the agenda said ${said}, ${off.toFixed(1)} h from a join`,
    );
  }
  // (0.84 since the head plans its warmth, sim/ways, 17 Dec 2026: the wood as it stands after the first days moved the agreement by a point;
  // 0.78 since the work stops at 18, Kim, 30 Dec 2026: three days hold fewer hours of the one clearing, and as many joins)
  assert(same / n > 0.78, `the layout and the feeder agree on ${((100 * same) / n).toFixed(0)}% of the hours`);
  console.log(
    `agenda ok: ${ag.queue.length} queued, ${ag.open.length} open, a project step leads to ${kinds.join(', ')}; ` +
      `the plan laid into days agrees with the feeder on ${((100 * same) / n).toFixed(0)}% of the hours, ${worst.toFixed(1)} h at most from a join`,
  );
}
// ---- the strip (VB-1764): every body's plan at four zooms through one function, read only, by the looker's estimate, through the actor
// view; the agenda is a facade over it. On the small constructed state of the timetable's cases. ----
{
  const assert = require('assert');
  const VB = require('../src/load.js'),
    Sim = VB.sim;
  const { tinyWorld, tinyState, wantsField } = require('./lib/tiny.js'),
    { canon } = require('./lib/canon.js');
  const { PARTS } = VB['sim/levies'],
    { DAY } = VB['sim/rules'];
  const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
  const st = wantsField(tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 }));
  st.makeFields = false;
  const rows0 = VB.count.stripRow;
  Sim.advance(st, 4.5);
  // cost: none in an unplayed run, a run in which nobody looks
  assert.strictEqual(VB.count.stripRow, rows0, 'a run nobody looks at works out no strip');
  const live = st.households.filter((h) => !h.dissolved && h.holder !== null && h.members.length >= 2);
  const hh = live[0],
    other = st.households.find((h) => !h.dissolved && h.id !== hh.id && h.members.length);
  assert.ok(hh && other, 'two households');
  const vid = st.farmsteads[hh.farmstead].village,
    head = hh.holder;
  const member = hh.members.find((m) => m !== head && st.pawns[m].died === null);
  const living = (h) => h.members.filter((m) => st.pawns[m].died === null);
  // 1. read only, at every zoom, of every kind of body: neither the state nor the save changes
  {
    const before = canon(st),
      save = JSON.stringify(Sim.save(st));
    for (const zoom of Sim.ZOOMS || VB['sim/strip'].ZOOMS)
      for (const body of [
        { type: 'pawn', id: member },
        { type: 'household', id: hh.id },
        { type: 'village', id: vid },
      ])
        assert.ok(Sim.strip(st, body, zoom), `${body.type} at ${zoom}`);
    assert.strictEqual(canon(st), before, 'the strip writes nothing');
    assert.strictEqual(JSON.stringify(Sim.save(st)), save, 'the save is the same after the strip');
  }
  // 2. today: a row a living member, its hours by the six parts and its list by the looker's estimate
  {
    const S = Sim.strip(st, { type: 'household', id: hh.id }, 'today', member);
    assert.deepStrictEqual(
      S.rows.map((r) => r.id),
      living(hh),
      'a row a living member',
    );
    assert.strictEqual(S.reckoner, member, "the looker's estimate");
    for (const r of S.rows) {
      assert.ok(r.hours && r.hours.state === 'today', `pawn ${r.id}: today's hours`);
      for (const k of PARTS) assert.ok(r.hours[k] >= 0, `pawn ${r.id}: ${k}`);
      assert.ok(Array.isArray(r.owed), 'owed today, with its levier');
    }
    assert.strictEqual(
      Sim.strip(st, { type: 'household', id: hh.id }, 'today').reckoner,
      st.plans.households.get(hh.id).head.pawn,
      'none looking: the head reckons',
    );
    const P = Sim.strip(st, { type: 'pawn', id: member }, 'today', member);
    assert.strictEqual(P.rows.length, 1);
    assert.deepStrictEqual(P.rows[0].agenda, Sim.agenda(st, member), 'the agenda is the pawn’s own strip of today');
    assert.deepStrictEqual(
      P.rows[0].list,
      S.rows.find((r) => r.id === member).list,
      'its row of the day as the household’s',
    );
  }
  // 3. the days ahead: six ahead by the levy in force, the days behind exact, named days and dated steps in range
  {
    const S = Sim.strip(st, { type: 'household', id: hh.id }, 'ahead');
    const d0 = Math.floor(st.t / DAY);
    for (const r of S.rows) {
      assert.deepStrictEqual(
        r.ahead.map((d) => d.day),
        [1, 2, 3, 4, 5, 6].map((i) => d0 + i),
        'six days ahead',
      );
      assert.ok(
        r.ahead.every((d) => d.state === 'ahead' && d.owed === undefined),
        'ahead: only the levy in force',
      );
      assert.ok(r.behind.length <= 6 && r.behind.every((d) => d.state === 'past'), 'behind: past days, exact');
      assert.ok(
        r.named.every((n) => n.day > d0 && n.day <= d0 + 6),
        'named days within the six',
      );
      assert.ok(Array.isArray(r.duties) && Array.isArray(r.steps));
    }
  }
  // 4. the season: the targets with their hours left, summed, against the labour budget; 5. the year: each member's levy by season
  {
    const S = Sim.strip(st, { type: 'household', id: hh.id }, 'season');
    assert.ok(S.targets.length > 0 && S.targets.every((t) => t.store), 'the season’s targets');
    const mid = S.targets.reduce((n, t) => n + (t.left ? t.left.mid : 0), 0);
    assert.ok(Math.abs(S.left.mid - mid) < 1e-9, 'their hours left, summed');
    assert.ok(
      'budget' in S && S.levies && Array.isArray(S.levies.bears),
      'the budget and the outer levies beside them',
    );
    const Y = Sim.strip(st, { type: 'household', id: hh.id }, 'year');
    for (const r of Y.rows)
      assert.ok(r.levy.length === 4 && r.levy.every((h) => h >= 0), `pawn ${r.id}: its levy by season`);
    const V = Sim.strip(st, { type: 'village', id: vid }, 'year');
    assert.ok(
      V.rows.length >= 1 && V.rows.every((r) => r.type === 'household' && r.seasons.length === 4),
      'a row a household, a column a season',
    );
    assert.ok(
      V.rows.every((r) => r.list === undefined && r.agenda === undefined),
      'the alderman is not shown the households’ loads',
    );
    assert.ok(Array.isArray(V.routines) && Array.isArray(V.levies), "the village's routines and the levies it lays");
  }
  // 6. the actor view: a pawn reads its own, its household's and its village's strip, the head its members'; not another household's
  {
    const stranger = living(other)[0];
    assert.ok(Sim.strip(st, { type: 'household', id: hh.id }, 'today', member), 'a member reads its household');
    assert.ok(Sim.strip(st, { type: 'village', id: vid }, 'year', member), 'and its village');
    assert.ok(Sim.strip(st, { type: 'pawn', id: member }, 'ahead', head), 'the head reads its member');
    const sib = living(hh).find((m) => m !== member && m !== head);
    if (sib !== undefined)
      assert.strictEqual(Sim.strip(st, { type: 'pawn', id: sib }, 'today', member), null, 'not a fellow member');
    assert.strictEqual(
      Sim.strip(st, { type: 'household', id: hh.id }, 'today', stranger),
      null,
      'not a household that does not levy it',
    );
    assert.strictEqual(Sim.strip(st, { type: 'household', id: hh.id }, 'week'), null, 'no such zoom');
  }
  // 6b. one reckoning (review F4, F6): a task is reckoned with the hands the day gives it and the pawn's own; the season's
  // hours left say whose estimate they are (F5)
  {
    const { handsFor } = VB['sim/estimate'];
    const S = Sim.strip(st, { type: 'household', id: hh.id }, 'today', head);
    for (const r of S.rows)
      if (st.agents[r.id].job)
        assert.ok(handsFor(st, st.agents[r.id].job, r.id).includes(r.id), 'the pawn among the hands');
    const key = (S.rows.find((r) => r.list && r.list.entries.length) || {}).list?.entries[0].key,
      j = key && st.jobs.get(key);
    if (j) for (const m of living(hh)) assert.ok(handsFor(st, j, m).includes(m), `pawn ${m}: its own hands counted`);
    assert.strictEqual(
      Sim.strip(st, { type: 'household', id: hh.id }, 'season', member).leftBy,
      st.plans.households.get(hh.id).head.pawn,
      "the head's estimate, named",
    );
  }
  // 7. cost: for the body looked at only: a row a member, a row a household for the village (none for its members)
  {
    let n = VB.count.stripRow;
    Sim.strip(st, { type: 'household', id: hh.id }, 'season');
    assert.strictEqual(VB.count.stripRow - n, living(hh).length, 'a row a living member');
    n = VB.count.stripRow;
    const V = Sim.strip(st, { type: 'village', id: vid }, 'today');
    assert.strictEqual(VB.count.stripRow - n, V.rows.length, 'a row a household, no member’s');
  }
  console.log(
    'strip ok: four zooms of a pawn, a household and a village, read only; the agenda its facade; the actor view',
  );
}
