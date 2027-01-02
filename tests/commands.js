// @suite integration
// Commands (VB-167): a work command is carried out as start was; a refused command changes nothing; outside a verb (the `register(...)` of
// the module that carries it out, VB-228) and the module that defines it, nothing in src/sim calls start (or the other acts the verbs wrap). On the small islands of tests/lib/probe.js (VB-856; the default
// island before): founders on 36 by 26, heirs on 48 by 34.
const assert = require('assert');
const { readSource } = require('../tools/lib/source.js');
const fs = require('fs'),
  path = require('path'),
  { tokenize } = require('../tools/lib/tokenize.js');
const VB = require('../src/load.js'),
  { island, ROOMY } = require('./lib/probe.js'),
  Sim = VB.sim,
  { issue } = VB['sim/commands'],
  { isOpen } = VB['sim/kinds'];
const { canon } = require('./lib/canon.js');

// static: the acts a verb wraps are called only from a verb (inside a `register(` call), or inside the module that defines them (an act
// built of others there)
const WRAPPED = [
    'start',
    'walkTo',
    'goHome',
    'idle',
    'haltForTalk',
    'wed',
    'startClaim',
    'raiseBooth',
    'finishCottage',
    'settleGift',
    'carryGift',
    'setRoutines',
    'setGathering',
    'setGoing',
    'swapLoads',
    'endTrust',
    'holdInTrust',
    'setTarget',
    'nameTile',
    'setOrder',
    'holdProject',
    'beginLand',
    'beginMaking',
    'giveUp',
    'planVisit',
  ],
  calls = [];
const files = fs
  .readdirSync(path.join(__dirname, '../src/sim'))
  .map((x) => 'src/sim/' + x)
  .concat(['src/sim.ts']);
const text = Object.fromEntries(files.map((f) => [f, readSource(f)]));
const definedIn = Object.fromEntries(
  WRAPPED.map((n) => [n, files.find((f) => new RegExp(`function ${n}\\(`).test(text[f]))]),
);
for (const n of WRAPPED) if (!definedIn[n]) throw new Error(`no module defines ${n}`);
for (const f of files) {
  const src = text[f],
    toks = tokenize(src).filter((t) => t.t !== 'com');
  const inVerb = new Set(); // the tokens inside a register(...) call
  toks.forEach((t, i) => {
    if (!(
      t.t === 'word' &&
      t.v === 'register' &&
      toks[i + 1] &&
      toks[i + 1].v === '(' &&
      !(toks[i - 1] && toks[i - 1].v === 'function')
    ))
      return;
    for (let k = i + 1, depth = 0; k < toks.length; k++) {
      if (toks[k].v === '(') depth++;
      else if (toks[k].v === ')' && --depth === 0) break;
      inVerb.add(k);
    }
  });
  toks.forEach((t, i) => {
    const prev = toks[i - 1];
    if (inVerb.has(i)) return;
    // These acts have exactly one entry through a verb, even inside their defining module.
    if (
      t.t === 'word' &&
      ['moveTo', 'carryGift', 'haulGift', 'fetchGift'].includes(t.v) &&
      toks[i + 1] &&
      toks[i + 1].v === '(' &&
      !(prev && prev.v === 'function')
    )
      calls.push(`${f}:${src.slice(0, t.s).split('\n').length} ${t.v}`);
    if (
      t.t === 'word' &&
      WRAPPED.includes(t.v) &&
      definedIn[t.v] !== f &&
      toks[i + 1] &&
      toks[i + 1].v === '(' &&
      !(prev && (prev.v === '.' || prev.v === 'function'))
    ) {
      calls.push(`${f}:${src.slice(0, t.s).split('\n').length} ${t.v}`);
    }
  });
}
assert.deepStrictEqual(calls, [], `acts called outside a verb: ${calls.join(', ')}`);
// VB-678: no project by the calendar. A household's boat, cart, tar pit, barn and farm for its heir are makings (sim/makings), begun only
// through the verb project; the only emitters of projectBegun left are a plot (sim/expansion: an heir's, through the making heirFarm, or
// a village's, VB-673), a claimant's restoration (sim/farmclaims' startClaim, a wrapped act) and a staked booth (sim/building's
// raiseBooth, the verb raiseBooth's act, VB-1172), a trail (sim/trails, the verb blaze's act, VB-447) and a settlers' plot (sim/sites
// beginPlot, the verb stakeSite's act); and the clock begins none.
{
  const emitters = files.filter((f) => /emit\(st, 'projectBegun'/.test(text[f])).sort();
  assert.deepStrictEqual(
    emitters,
    ['src/sim/building.ts', 'src/sim/expansion.ts', 'src/sim/farmclaims.ts', 'src/sim/sites.ts', 'src/sim/trails.ts'],
    "projectBegun is emitted by a verb's act alone",
  );
  const { looks, makingOf } = VB['sim/makings'];
  assert.deepStrictEqual(
    looks().map((M) => M.what),
    ['ard', 'boat', 'cart', 'decoration', 'drain', 'loom', 'rebuild', 'tarpit'],
    'the heads weigh the five small constructions, ditching a wet field, decorating a great house and rebuilding a house near its end (VB-721, VB-362, VB-2137)',
  );
  assert.ok(
    makingOf('barn') && makingOf('heirFarm') && !makingOf('barn').look,
    "the barn and the heir's farm are makings of the menu",
  );
  const notes = VB['sim/clock']
    .calendarRows()
    .map((r) => r.note)
    .join('\n');
  assert.ok(!/begin a boat|has one dug|has one built/.test(notes), 'the calendar begins no boat, tar pit or cart');
}
// VB-1111: every caller of `give` is known and checked (help's near gift is fetched and its far one carried, tests/fetch.js and
// tests/journeys.js; the plan's gift task (the player's, page/ui2give) names its pawn as the carrier,
// tests/giftplan.js; the retired's gift from its keep is fetched, tests/keepgift.js), and settleGift is reached at one place, the last branch of
// `deliver`, after the carried, the hauled and the fetched: a gift within one farmstead (tests/lib/invariants.js holds giftUncarried at 0)
{
  const pages = fs.readdirSync(path.join(__dirname, '../src/page')).map((x) => 'src/page/' + x);
  const givers = files
    .concat(pages)
    .filter((f) => /verb: 'give'/.test(text[f] || readSource(f)))
    .sort();
  assert.deepStrictEqual(
    givers,
    ['src/sim/giftplan.ts', 'src/sim/help.ts', 'src/sim/keep.ts', 'src/sim/keepown.ts'],
    'a new caller of give says how its gift is carried',
  );
  const cmd = text['src/sim/gifts.ts'];
  assert.strictEqual(cmd.split('settleGift(').length - 1, 1, 'settleGift is called once');
  assert.ok(
    /carryGift\([^]*haulGift\([^]*fetchGift\([^]*else settleGift\(/.test(cmd),
    'and only after the carried, hauled and fetched gifts',
  );
}

const st = Sim.seed(island(7), 7, 'founders', null, { spring: true });
Sim.advance(st, 3 * Sim.DAY + 4); // a working morning: jobs posted
const snap = () => {
  const { w, ...rest } = st;
  return canon(rest);
};
// an open job and a living pawn whose job it may be (since lakes stood at their own level, 20 Dec 2026, the first open job was another
// household's quarrying)
const { eligible } = VB['sim/eligibility'];
const living = st.agents.filter((x) => st.pawns[x.id].died === null);
// and one that lies on the villages' land: a household may want the clay of an island it cannot walk to (24 Dec 2026)
const parts = VB['sim/hex'].landComponents(st.w).id,
  onLand = (x) => parts[x.site] === parts[st.villages[0].center];
// a pawn that may do the job and is not on its tile: it has a way to go
const Pose = VB['sim/pose'];
const sentTo = (y, x) =>
  y.job !== x && Pose.tileAt(st, ...Pose.placeOf(st, y)) !== x.site && eligible(st, x, st.pawns[y.id]);
const j = [...st.jobs.values()].find(
  (x) => isOpen(st, x) && x.claims.length === 0 && onLand(x) && living.some((y) => sentTo(y, x)),
);
const a = j && living.find((x) => sentTo(x, j));
assert.ok(j && a, 'an open job and a living pawn');
const had = a.job;
assert.strictEqual(issue(st, { actor: a.id, verb: 'work', target: j.key, source: 'planner' }), true);
assert.strictEqual(a.job, j);
assert.ok(j.claims.includes(a.id));
assert.ok(a.path && !a.hand, 'it walks out for the task');
if (had) assert.ok(!had.claims.includes(a.id), 'the job in hand is left');

// refusals change nothing: a dead actor, an unknown job, an unknown verb, a job with no room
if (!st.pawns.some((p) => p.died !== null))
  Sim.killPawn(st, st.pawns.find((p) => p.died === null && p.id !== a.id).id, 'illness');
const before = snap(),
  dead = st.pawns.find((p) => p.died !== null);
const refusals = [
  [{ actor: 9999, verb: 'work', target: j.key }, /not a living pawn/],
  [{ actor: a.id, verb: 'work', target: 'no-such-job' }, /there is no job/],
  [{ actor: a.id, verb: 'fly', target: j.key }, /there is no verb/],
];
refusals.push([{ actor: dead.id, verb: 'work', target: j.key }, /not a living pawn/]);
const full = [...st.jobs.values()].find((x) => !isOpen(st, x));
assert.ok(full, 'a job with no room');
refusals.push([{ actor: a.id, verb: 'work', target: full.key }, /has no room/]);
for (const [cmd, why] of refusals) {
  const res = issue(st, { source: 'debug', ...cmd });
  assert.ok(typeof res === 'string' && why.test(res), `${JSON.stringify(cmd)}: ${res}`);
}
assert.strictEqual(snap(), before, 'a refused command changes nothing');
// walkTo, goHome, idle (VB-168)
// VB-2093: one away from its house (a walk home from the home tile ends by the door, not on the tile) and with no load in hand (brought in first)
const homeOf = (x) => st.farmsteads[st.households[st.pawns[x.id].household].farmstead].house;
const b = st.agents.find(
    (x) =>
      st.pawns[x.id].died === null &&
      x.id !== a.id &&
      !(x.job && x.hand) &&
      VB['sim/pose'].tileAt(st, x.x, x.y) !== homeOf(x),
  ),
  home = homeOf(b);
const there = st.farmsteads.find((f) => f.house !== home).house;
assert.strictEqual(
  issue(st, {
    actor: b.id,
    verb: 'walkTo',
    target: there,
    args: { x: st.w.hx[there], y: st.w.hy[there] + 3 },
    source: 'debug',
  }),
  true,
);
assert.ok(b.path && b.path.length >= 2, 'walking');
assert.deepStrictEqual(
  b.path[b.path.length - 1].slice(0, 2),
  [st.w.hx[there], st.w.hy[there] + 3],
  'to the spot asked',
);
assert.strictEqual(issue(st, { actor: b.id, verb: 'goHome', source: 'debug' }), true);
assert.strictEqual(b.homeward, true);
assert.strictEqual(b.path[b.path.length - 1][3], home, 'the walk ends on the home tile');
assert.strictEqual(issue(st, { actor: b.id, verb: 'idle', args: { until: st.t + 2 }, source: 'debug' }), true);
assert.strictEqual(b.idleUntil, st.t + 2);
// Talk pauses cannot interrupt work, entering home, or an indoor pawn, and cannot shorten an idle pause (VB-177).
const talking = (until) => issue(st, { actor: b.id, verb: 'haltForTalk', args: { until }, source: 'talk' });
const entering = snap();
assert.strictEqual(talking(st.t + 3), true);
assert.strictEqual(snap(), entering, 'a pawn entering home keeps its walk');
VB['sim/agents'].release(st, b);
b.inside = true;
const indoors = snap();
talking(st.t + 3);
assert.strictEqual(snap(), indoors, 'talk does not halt an indoor pawn');
b.inside = false;
b.job = j;
const working = snap();
talking(st.t + 3);
assert.strictEqual(snap(), working, 'talk does not interrupt a job');
b.job = null;
assert.strictEqual(talking(st.t + 1), true);
assert.strictEqual(b.path, null);
assert.strictEqual(b.idleUntil, st.t + 2, 'talk cannot shorten an existing pause');
talking(st.t + 3);
assert.strictEqual(b.idleUntil, st.t + 3);
const before2 = snap();
for (const [cmd, why] of [
  [{ actor: b.id, verb: 'walkTo', target: -1 }, /there is no tile/],
  [{ actor: b.id, verb: 'walkTo', target: st.w.N }, /there is no tile/],
  [{ actor: dead.id, verb: 'goHome' }, /not a living pawn/],
  [{ actor: b.id, verb: 'idle', args: { until: st.t - 1 } }, /past/],
  [{ actor: b.id, verb: 'idle' }, /past/],
  [{ actor: b.id, verb: 'haltForTalk' }, /past/],
  [{ actor: b.id, verb: 'haltForTalk', args: { until: st.t - 1 } }, /past/],
  [{ actor: dead.id, verb: 'haltForTalk', args: { until: st.t + 1 } }, /not a living pawn/],
]) {
  const res = issue(st, { source: 'debug', ...cmd });
  assert.ok(typeof res === 'string' && why.test(res), `${JSON.stringify(cmd)}: ${res}`);
}
assert.strictEqual(snap(), before2, 'refused walk, home and idle commands change nothing');
// the meeting's decide and the debug verbs (VB-170), on the heirs scenario, which has farms with heirs
const hw = island(7, ROOMY);
const st2 = Sim.seed(hw, 7, 'heirs', null, { spring: true });
Sim.advance(st2, 2 * Sim.DAY);
require('./lib/tiny.js').aldermen(st2); // a meeting decides through its alderman (VB-2130)
const snap2 = () => {
  const { w, ...rest } = st2;
  return canon(rest);
};
const C = VB.culture,
  Customs = VB['sim/customs'],
  s0 = st2.cenv.settlements[0],
  d0 = Customs.IDX.voice,
  now = s0.practice[d0],
  other = (now + 1) % Customs.NOPT[d0];
assert.strictEqual(
  issue(st2, {
    actor: st2.villages[0].alderman,
    verb: 'decide',
    args: { village: 0, dim: d0, option: other },
    source: 'meeting',
  }),
  true,
);
assert.strictEqual(s0.practice[d0], other);
const holder = st2.households.find(
  (h) => !h.dissolved && h.holder !== null && VB['sim/heirranking'].heirRanking(st2, h).length,
);
const hp = holder.holder;
assert.strictEqual(issue(st2, { actor: hp, verb: 'retire', source: 'debug' }), true);
assert.notStrictEqual(holder.holder, hp, 'the farm is handed on');
const arguer = st2.pawns.find((p) => p.died === null && p.age >= 18);
assert.strictEqual(
  issue(st2, { actor: arguer.id, verb: 'argue', args: { dim: d0, option: now }, source: 'debug' }),
  true,
);
assert.deepStrictEqual([arguer.advocate.dim, arguer.advocate.opt], [d0, now]);
assert.strictEqual(
  issue(st2, { actor: { settlement: 0 }, verb: 'rally', args: { dim: d0, option: other }, source: 'debug' }),
  true,
);
const voiced = Sim.membersOf(st2, 0).filter((q) => Sim.voiceOf(st2, q, s0) > 0);
assert.strictEqual(
  voiced.filter((q) => q.advocate && q.advocate.opt === other).length,
  Math.max(1, Math.ceil(voiced.length * 0.2)),
  'a fifth rallied',
);
const t0 = st2.t;
assert.strictEqual(issue(st2, { actor: null, verb: 'skip', args: { hours: 5 }, source: 'debug' }), true);
assert.ok(Math.abs(st2.t - (t0 + 5)) < 1e-6, 'skipped 5 hours');
const landless = st2.pawns.find((p) => p.died === null && !Sim.isHolder(st2, p.id));
const killed = st2.pawns.find((p) => p.died === null && p.id !== arguer.id && p.id !== st2.villages[0].alderman);
assert.strictEqual(issue(st2, { actor: killed.id, verb: 'kill', source: 'debug' }), true);
assert.ok(killed.died !== null);
const before3 = snap2(),
  ald = st2.villages[0].alderman;
for (const [cmd, why] of [
  [{ actor: ald, verb: 'decide', args: { village: 0, dim: d0, option: s0.practice[d0] } }, /already/],
  [{ actor: ald, verb: 'decide', args: { village: 99, dim: d0, option: 0 } }, /no (settlement|village)/],
  [{ actor: ald, verb: 'decide', args: { village: 0, dim: 999, option: 0 } }, /no custom/],
  [
    { actor: arguer.id === ald ? killed.id : arguer.id, verb: 'decide', args: { village: 0, dim: d0, option: 0 } },
    /alderman/,
  ],
  [{ actor: arguer.id, verb: 'argue', args: { dim: d0, option: 99 } }, /has no option/],
  [{ actor: killed.id, verb: 'kill' }, /not a living pawn/],
  [{ actor: killed.id, verb: 'argue', args: { dim: d0, option: 0 } }, /not a living pawn/],
  [{ actor: landless.id, verb: 'retire' }, /holds no farm/],
  [{ actor: null, verb: 'skip', args: { hours: -1 } }, /cannot skip/],
]) {
  const res = issue(st2, { source: 'debug', ...cmd });
  assert.ok(typeof res === 'string' && why.test(res), `${JSON.stringify(cmd)}: ${res}`);
}
assert.strictEqual(snap2(), before3, 'refused meeting and debug commands change nothing');
// the moving round's verbs (VB-171), on a fresh heirs state
const st3 = Sim.seed(island(7, ROOMY), 7, 'heirs', null, { spring: true });
Sim.advance(st3, Sim.DAY);
const snap3 = () => {
  const { w, ...rest } = st3;
  return canon(rest);
};
const single = (sex) =>
  st3.pawns.find(
    (p) =>
      p.died === null && p.age >= 18 && p.sex === sex && Sim.spouseOf(st3, p.id) === null && !Sim.isHolder(st3, p.id),
  );
const groom = single('m'),
  bride = single('f'),
  wedHome = groom.household,
  nUnions = st3.unions.length;
const R3 = [];
assert.strictEqual(
  issue(st3, { actor: groom.id, verb: 'marry', target: bride.id, args: { home: wedHome }, source: 'round' }),
  true,
);
assert.strictEqual(st3.unions.length, nUnions + 1);
assert.strictEqual(bride.household, wedHome);
assert.strictEqual(Sim.spouseOf(st3, groom.id), bride.id);
const hh3 = st3.households.find(
  (h) =>
    !h.dissolved &&
    h.holder !== null &&
    st3.pawns[h.holder].died === null &&
    VB['sim/heirranking'].heirRanking(st3, h).length,
);
const old3 = hh3.holder,
  heir3 = VB['sim/heirranking'].heirRanking(st3, hh3)[0];
assert.strictEqual(
  issue(st3, {
    actor: old3,
    verb: 'handOn',
    target: heir3,
    args: { household: hh3.id, reason: 'retirement' },
    source: 'round',
  }),
  true,
);
assert.strictEqual(hh3.holder, heir3);
const servant = st3.pawns.find(
  (p) => p.died === null && p.age >= 15 && !Sim.isHolder(st3, p.id) && p.id !== groom.id && p.id !== bride.id,
);
const master = st3.households.find((h) => !h.dissolved && h.id !== servant.household);
assert.strictEqual(
  issue(st3, { actor: servant.id, verb: 'move', target: master.id, args: { reason: 'service' }, source: 'round' }),
  true,
);
assert.strictEqual(servant.household, master.id);
assert.strictEqual(servant.servant, true);
const empty = st3.farmsteads.find((f) => VB['sim/farmclaims'].claimable(st3, f));
if (empty) {
  const claimant = st3.pawns.find((p) => p.died === null && p.age >= 18 && p.id !== groom.id && p.id !== bride.id);
  assert.strictEqual(issue(st3, { actor: claimant.id, verb: 'claim', target: empty.id, source: 'round' }), true);
  assert.strictEqual(VB['sim/farmclaims'].claimOn(st3, empty).by, claimant.id);
  R3.push([{ actor: claimant.id, verb: 'claim', target: empty.id }, /cannot be claimed/]);
}
const before4 = snap3();
R3.push(
  [{ actor: groom.id, verb: 'marry', target: groom.id, args: { home: wedHome } }, /oneself/],
  [
    { actor: groom.id, verb: 'marry', target: single('f') ? single('f').id : bride.id, args: { home: wedHome } },
    /married/,
  ],
  [
    { actor: servant.id, verb: 'marry', target: single('f') ? single('f').id : bride.id, args: { home: 999 } },
    /no household|married/,
  ],
  [{ actor: old3, verb: 'handOn', target: heir3, args: { household: hh3.id, reason: 'retirement' } }, /does not hold/],
  [{ actor: servant.id, verb: 'move', target: master.id, args: { reason: 'service' } }, /lives there already/],
  [{ actor: servant.id, verb: 'claim', target: 9999 }, /no farm/],
);
for (const [cmd, why] of R3) {
  const res = issue(st3, { source: 'debug', ...cmd });
  assert.ok(typeof res === 'string' && why.test(res), `${JSON.stringify(cmd)}: ${res}`);
}
assert.strictEqual(snap3(), before4, 'refused round commands change nothing');
// leave: a settler founds a village on a site the round would choose
const S3 = VB['sim/settle'],
  settler = st3.pawns.find(
    (p) => p.died === null && p.age >= 18 && !VB['sim/holding'].landed(st3, p.id) && p.household !== null,
  );
st3.households[settler.household].grain.barley += 2000; // a family that can spare the provisions
assert.ok(S3.provisions(st3, [settler.id]), 'provisions for the settler');
const fromV = st3.villages[Sim.settlementIdOf(st3, settler)],
  use3 = S3.landInUse(st3),
  site3 = S3.newSite(st3, fromV, use3, S3.candidates(st3, fromV, use3, S3.reachOf(st3, fromV)));
if (site3) {
  const nf = st3.farmsteads.length,
    nv = st3.villages.length,
    party = { all: [settler.id], followers: [] };
  assert.strictEqual(
    require('./lib/settled.js')(VB, st3, settler.id, { from: fromV.id, party, house: site3.house, field: site3.field }),
    true,
  );
  assert.strictEqual(st3.farmsteads.length, nf + 1);
  assert.strictEqual(st3.villages.length, nv + 1);
  assert.strictEqual(st3.households[settler.household].farmstead, nf, 'the settler lives on the new farm');
  R3.push(['leave', 1]);
}
// Membership's owner keeps death's historical address, and ordinary moves detach before joining.
const R = VB['sim/records'],
  membership = {
    pawns: [{ household: 0, servant: true }],
    households: [
      { id: 0, members: [0] },
      { id: 1, members: [] },
    ],
  };
R.leaveHousehold(membership, 0, true);
assert.deepStrictEqual(membership.households[0].members, []);
assert.strictEqual(membership.pawns[0].household, 0, 'death preserves the last household');
assert.strictEqual(membership.pawns[0].servant, true, 'death preserves service');
R.leaveHousehold(membership, 0);
assert.strictEqual(membership.pawns[0].household, null);
R.joinHousehold(membership, membership.households[1], 0, false);
assert.deepStrictEqual(membership.households[1].members, [0]);
assert.deepStrictEqual(membership.pawns[0], { household: 1, servant: false, servedSince: null });
R.setServant(membership, 0, true);
assert.strictEqual(membership.pawns[0].servant, true);
const before5 = snap3(),
  lead = st3.pawns.find((p) => p.died === null && p.age >= 18);
for (const [cmd, why] of [
  [{ actor: lead.id, verb: 'foundHousehold', target: 99999, args: { members: [lead.id], grain: 0 } }, /empty farm/],
  [{ actor: null, verb: 'finishCottage', target: 99999, args: { village: 0 } }, /finished cottage/],
  [
    { actor: lead.id, verb: 'stakeSite', args: { from: 999, party: { all: [lead.id] }, house: 0, field: 1 } },
    /no village/,
  ],
  [
    { actor: lead.id, verb: 'stakeSite', args: { from: 0, party: { all: [dead.id] }, house: 0, field: 1 } },
    /led by the actor/,
  ],
  [
    { actor: lead.id, verb: 'stakeSite', args: { from: 0, party: { all: [lead.id] }, house: -5, field: 1 } },
    /must be tiles/,
  ],
]) {
  const res = issue(st3, { source: 'debug', ...cmd });
  assert.ok(typeof res === 'string' && why.test(res), `${JSON.stringify(cmd)}: ${res}`);
  R3.push(['leave refusal', 1]);
}
assert.strictEqual(snap3(), before5, 'refused leave commands change nothing');
// VB-681: a verb's check holds for any pawn; the sources are one list, and the world's verbs are debug's only
{
  const { SOURCES, VERBS } = VB['sim/commands'];
  // every source a command of src carries, written out, is in the list (a computed one is a variable passed on: trust's goBack)
  const used = new Set();
  for (const f of fs
    .readdirSync(path.join(__dirname, '../src/sim'))
    .map((x) => 'src/sim/' + x)
    .concat(fs.readdirSync(path.join(__dirname, '../src/page')).map((x) => 'src/page/' + x))) {
    const src = readSource(f);
    for (const m of src.matchAll(/verb: '[A-Za-z]+'[^}]*?source: '([a-z]+)'/gs)) used.add(m[1]);
    for (const m of src.matchAll(/goBack\(st, [^)]*'([a-z]+)'\)/g)) used.add(m[1]);
  }
  for (const s of used) assert.ok(SOURCES.includes(s), `source ${s} is in SOURCES`);
  assert.ok(used.size >= 10, `the sources found: ${[...used].join(', ')}`);
  const s4 = Sim.seed(island(7, ROOMY), 7, 'heirs', null, { spring: true });
  Sim.advance(s4, Sim.DAY);
  const snap4 = () => {
    const { w, ...rest } = s4;
    return canon(rest);
  };
  const hh = s4.households.find(
    (h) =>
      !h.dissolved &&
      h.holder !== null &&
      s4.plans.households.has(h.id) &&
      h.members.some((m) => m !== h.holder && s4.pawns[m].age >= 18),
  );
  const member = hh.members.find((m) => m !== hh.holder && s4.pawns[m].age >= 18);
  const single = (sex) =>
    s4.pawns.find((p) => p.died === null && p.age >= 18 && p.sex === sex && Sim.spouseOf(s4, p.id) === null);
  const man = single('m'),
    woman = single('f');
  const empty = s4.farmsteads.find((f) => f.household === null);
  const before = snap4();
  const refused = [
    [{ actor: member, verb: 'project', target: hh.id, args: { what: 'barn' }, source: 'pawn' }, /not the head/],
    [
      { actor: member, verb: 'project', target: hh.id, args: { what: 'heirFarm', heir: member }, source: 'player' },
      /not the head/,
    ],
    [{ actor: member, verb: 'plotToVillage', target: hh.id, args: { plan: 0 }, source: 'pawn' }, /not the head/],
    [{ actor: hh.holder, verb: 'plotToVillage', target: hh.id, args: { plan: 0 }, source: 'construction' }, /no actor/],
    [
      { actor: man.id, verb: 'marry', target: woman.id, args: { home: man.household }, source: 'player' },
      /not player's to do: round or debug/,
    ],
    [
      { actor: man.id, verb: 'marry', target: woman.id, args: { home: man.household }, source: 'pawn' },
      /not pawn's to do/,
    ],
    [{ actor: hh.holder, verb: 'kill', source: 'player' }, /debug only/],
    [{ actor: hh.holder, verb: 'retire', source: 'pawn' }, /debug only/],
    [{ actor: null, verb: 'skip', args: { hours: 1 }, source: 'round' }, /debug only/],
    [{ actor: hh.holder, verb: 'goHome', source: 'nobody' }, /no source nobody/],
    [{ actor: hh.holder, verb: 'goHome' }, /no source undefined/],
  ];
  if (empty) {
    refused.push([{ actor: man.id, verb: 'claim', target: empty.id, source: 'pawn' }, /not pawn's to do/]);
    refused.push([
      {
        actor: man.id,
        verb: 'foundHousehold',
        target: empty.id,
        args: { members: [man.id], grain: 0 },
        source: 'restoration',
      },
      /no claim on farm/,
    ]);
  }
  for (const [cmd, why] of refused) {
    const res = issue(s4, cmd);
    assert.ok(typeof res === 'string' && why.test(res), `${JSON.stringify(cmd)}: ${res}`);
  }
  assert.strictEqual(snap4(), before, 'a verb refused for want of the right changes nothing');
  // the player's queue takes no verb that is not the player's
  Sim.inhabit(s4, hh.holder);
  for (const verb of ['skip', 'kill', 'retire'])
    assert.ok(/no verb/.test(Sim.queue(s4, s4.player.pawn, { actor: hh.holder, verb })), `${verb} is not queued`);
  assert.deepStrictEqual(
    Object.keys(VERBS)
      .filter((v) => VERBS[v].sources && VERBS[v].sources.join() === 'debug')
      .sort(),
    ['kill', 'retire', 'skip'],
    'the debug verbs',
  );
  // sleep, the player's only under VB-1643, is open to a pawn's own logic (VB-1645): no verb is the player's alone
  assert.deepStrictEqual(
    Object.keys(VERBS).filter((v) => VERBS[v].sources && VERBS[v].sources.join() === 'player'),
    [],
    "the player's verbs",
  );
  assert.deepStrictEqual(VERBS.sleep.sources, ['player', 'pawn'], 'sleep: the player and the pawn');
  // the facade's direct mutators are debug: none is a verb, and the page calls them only from its drawer
  assert.deepStrictEqual(Sim.DEBUG, [
    'setOwner',
    'killPawn',
    'retireHolder',
    'holdMeetings',
    'askAll',
    'refreshRoles',
    'updateTies',
    'refreshInterests',
    'countDemand',
  ]);
  for (const n of Sim.DEBUG) assert.ok(!VERBS[n] && typeof Sim[n] === 'function', `${n} is debug, no verb`);
  const pages = fs
    .readdirSync(path.join(__dirname, '../src/page'))
    .filter((f) => Sim.DEBUG.some((n) => readSource('src/page/' + f).includes('Sim.' + n + '(')));
  assert.deepStrictEqual(pages, ['drawer.js'], 'only the debug drawer calls the debug mutators');
  console.log(
    `commands ok (VB-681): ${refused.length} acts refused for want of the right; ${used.size} sources, all listed; the debug verbs and mutators kept to debug`,
  );
}
console.log(
  `commands ok: work, walkTo, goHome, idle and haltForTalk carried out, and decide, retire, argue, rally, skip and kill, and marry, handOn, serve${empty ? ', claim' : ''}${site3 ? ' and leave' : ''}; ${refusals.length + 16 + R3.length - (site3 ? 1 : 0)} refusals change nothing; the acts the verbs wrap are called only from sim/commands`,
);
// the player's cause (VB-211): the same advocate slot as a natural cause, so the same pull on the pawn's attitude and its ties'; dropCause ends it
{
  // each on a world of its own: a and b are live together, and a world's fish stocks (w.fish, w.fishDay) belong to one run
  const land = () => island(7, ROOMY);
  const make = () => {
    const s = Sim.seed(land(), 7, 'heirs', null, { spring: true });
    Sim.advance(s, 2 * Sim.DAY);
    return s;
  };
  const a = make(),
    b = make(),
    id = a.pawns.findIndex((p) => p.died === null && p.age >= 18),
    dim = d0,
    opt = (a.cenv.settlements[0].practice[dim] + 1) % Customs.NOPT[dim];
  assert.strictEqual(
    issue(a, { actor: id, verb: 'dropCause', source: 'player' }),
    'the pawn argues no cause',
    'dropCause is refused with no cause',
  );
  Sim.inhabit(a, id);
  assert.strictEqual(Sim.queue(a, a.player.pawn, { actor: id, verb: 'argue', args: { dim, option: opt } }), true);
  Sim.advance(a, 0.2);
  assert.deepStrictEqual([a.pawns[id].advocate.dim, a.pawns[id].advocate.opt], [dim, opt]);
  assert.ok(Math.abs(a.pawns[id].advocate.until - (a.cenv.t + C.P.causeEvery)) < 0.05, 'for five years');
  assert.ok(
    Sim.recordOf(a, { pawn: id, life: true }).some((e) => e.kind === 'cause' && /^Took up the cause/.test(e.text)),
    'a record event',
  );
  assert.ok(Math.abs(a.pawns[id].causeSince - a.cenv.t) < 0.05, 'the year it was taken up');
  Sim.uninhabit(a);
  C.advocate(b.pawns[id], dim, opt, b.cenv.t + C.P.causeEvery, b.cenv.t, true); // as a natural cause, the same slot and the same step
  b.pawns[id].advocate.until = a.pawns[id].advocate.until;
  Sim.advance(a, 5 * Sim.DAY);
  Sim.advance(b, 5 * Sim.DAY + 0.2);
  const o = Customs.OFF[dim] + opt,
    pa = a.pawns[id],
    pb = b.pawns[id];
  assert.ok(Math.abs(pa.att[o] - pb.att[o]) < 0.05, "the player's cause pulls as a natural one does");
  pa.causeSince -= 2 * C.P.causeGrace; // past its first season, so that the drop starts the wait (VB-1103)
  assert.strictEqual(issue(a, { actor: id, verb: 'dropCause', source: 'player' }), true);
  assert.strictEqual(pa.advocate, null);
  assert.ok(Sim.recordOf(a, { pawn: id, life: true }).some((e) => /^Dropped the cause/.test(e.text)));
  assert.ok(typeof issue(a, { actor: id, verb: 'dropCause', source: 'player' }) === 'string', 'refused again');
  // an agenda: laid down at any time, but no new cause for Culture.P.causeEvery years from the last one taken up; taking one up is a step at once
  const args = { dim, option: opt },
    since = pa.causeSince;
  assert.ok(
    /more before a new one/.test(issue(a, { actor: id, verb: 'argue', args, source: 'player' })),
    'no new cause yet',
  );
  assert.ok(
    Sim.opportunities(a, id)
      .filter((x) => x.verb === 'argue')
      .every((x) => /more before a new one/.test(x.why)),
    'and none is offered',
  );
  assert.strictEqual(pa.advocate, null);
  assert.strictEqual(pa.causeSince, since);
  pa.causeSince = a.cenv.t - C.P.causeEvery; // as if the years had passed
  const was = pa.att[o];
  assert.strictEqual(
    issue(a, { actor: id, verb: 'argue', args, source: 'player' }),
    true,
    'after the years, a new cause',
  );
  assert.ok(
    Math.abs(pa.att[o] - (was + C.P.advocacyJump * (1 - was))) < 1e-6 && pa.causeSince === a.cenv.t,
    'its own attitude steps towards it at once',
  );
}

// ---- offer and answer (VB-690): one verb pair for every crossing between households (sim/offers' bases gift, ask and match) ----
{
  const Offers = VB['sim/offers'],
    { opinionOf, balance } = VB['sim/relations'],
    { HELP } = VB['sim/rules'],
    { checkState } = require('./lib/invariants.js');
  const fresh = () => {
    const s = Sim.seed(island(7), 7, 'founders', null, { spring: true });
    const [a, b] = s.households.filter(
      (h) =>
        !h.dissolved &&
        h.holder !== null &&
        h.members.some((id) => id !== h.holder && s.pawns[id].age >= 14 && s.pawns[id].age < 60),
    );
    b.grain = { barley: 5000 };
    return { s, a, b };
  };
  const sound = (s, what) => assert.deepStrictEqual(checkState(s), [], `invariants, ${what}`);
  const offer = (s, actor, target, args, source = 'pawn') => issue(s, { actor, verb: 'offer', target, args, source });
  const gift = (n) => ({ basis: 'gift', gives: { good: 'grain', n } });
  const told = (s, kind, f = () => true) => s.record.some((e) => typeof e === 'object' && e.kind === kind && f(e));
  // (a) a gift between unplayed pawns: the receiver's holder answers yes at once; nothing is kept, the grain moves, goodwill is booked
  {
    const { s, a, b } = fresh(),
      a0 = Sim.grainOf(a),
      b0 = Sim.grainOf(b);
    assert.strictEqual(offer(s, b.holder, a.holder, gift(30)), true);
    assert.deepStrictEqual([s.offers, s.offerSeq], [[], 0], 'answered at once: never kept');
    assert.ok(
      Math.abs(b0 - Sim.grainOf(b) - 30) < 1e-9 && Sim.grainOf(a) <= a0,
      'the gift is set aside where it lies (VB-461)',
    );
    assert.ok(
      s.away.some((j) => j.why === 'fetch' && s.pawns[j.pawn].household === a.id),
      'and a member of the receiving household fetches it',
    );
    for (let k = 0; k < 96 && s.away.length; k++) Sim.advance(s, 0.5);
    assert.ok(
      a.ledger.some((e) => e.kind === 'gift' && Math.abs(e.n - 30) < 1e-9),
      'the gift settles as it comes in',
    );
    assert.ok(balance(s, b.holder, a.holder) > 0, 'the giver is owed its worth: goodwill');
    for (const [args, why] of [
      [{ basis: 'nonesuch' }, /no basis/],
      [{ ...gift(30), wants: { good: 'grain', n: 1 } }, /wants nothing/],
      [{ ...gift(30), due: s.t - 1 }, /cannot be due/],
      [gift(-1), /cannot give/],
    ])
      assert.ok(why.test(offer(s, b.holder, a.holder, args)), `refused: ${JSON.stringify(args)}`);
    assert.ok(
      /no open offer/.test(
        issue(s, { actor: a.holder, verb: 'answer', target: 0, args: { yes: true }, source: 'pawn' }),
      ),
      'no open offer to answer',
    );
    assert.ok(
      /only as an offer settles/.test(
        issue(s, { actor: b.holder, verb: 'deliver', target: a.id, args: { good: 'grain', n: 5 }, source: 'player' }),
      ),
      'goods are delivered only by an offer',
    );
    sound(s, 'a gift');
  }
  // (b) the played pawn is asked: the offer is kept for HELP.answerDays, its pawn's judgement shown as advice; a no is a memory of both
  {
    const { s, a, b } = fresh(),
      a0 = Sim.grainOf(a);
    assert.strictEqual(Sim.inhabit(s, a.holder), true);
    Sim.setAuto(s, a.holder, false); // the player answers for it (VB-1776: on automatic, its pawn's judgement answers at once)
    const ob = opinionOf(s, b.holder, a.holder),
      oa = opinionOf(s, a.holder, b.holder);
    assert.strictEqual(offer(s, b.holder, a.holder, gift(30)), true);
    const o = s.offers[0];
    assert.ok(
      o && o.basis === 'gift' && o.due === o.made + HELP.answerDays * Sim.DAY && o.answers[0].by === a.holder,
      `kept: ${JSON.stringify(s.offers)}`,
    );
    sound(s, 'a gift waits for the player');
    const item = Sim.opportunities(s, a.holder).find((x) => x.verb === 'answer' && x.target === o.id);
    assert.ok(
      item && item.offer.advice === true && item.offer.basis === 'gift' && /a gift of 30 grain/.test(item.offer.text),
      "the advice: the pawn's own yes",
    );
    assert.ok(
      /no answer to give/.test(
        issue(s, { actor: b.holder, verb: 'answer', target: o.id, args: { yes: true }, source: 'pawn' }),
      ),
      'the giver has none to give',
    );
    assert.strictEqual(Sim.answer(s, s.player.pawn, o.id, false), true);
    assert.deepStrictEqual(s.offers, [], 'a no closes it');
    assert.strictEqual(Sim.grainOf(a), a0, 'nothing moves');
    assert.ok(
      opinionOf(s, b.holder, a.holder) < ob && opinionOf(s, a.holder, b.holder) < oa,
      'both remember the refusal',
    );
    assert.ok(
      told(s, 'offerRefused', (e) => e.pawn === a.holder),
      'the refusal is told',
    );
    // silence: at its due time it is answered as the pawn would, yes, and settles
    assert.strictEqual(offer(s, b.holder, a.holder, gift(20)), true);
    assert.strictEqual(s.offers.length, 1);
    Sim.advance(s, 2 * Sim.DAY);
    assert.deepStrictEqual(s.offers, []);
    for (let k = 0; k < 96 && s.away.some((j) => j.why === 'fetch'); k++) Sim.advance(s, 0.5); // fetched (VB-461)
    assert.ok(
      a.ledger.some((e) => e.kind === 'gift' && Math.abs(e.n - 20) < 1e-9),
      'settled at its due time',
    );
  }
  // (c) an ask: a holder asks another for grain; the asked weighs it as the gift it would make, and a yes sets the grain aside, fetched by the asker
  {
    const { s, a, b } = fresh(),
      b0 = Sim.grainOf(b);
    assert.strictEqual(offer(s, a.holder, b.holder, { basis: 'ask', wants: { good: 'grain', n: 20 } }), true);
    const j = s.away.find((x) => x.why === 'fetch');
    assert.ok(
      j && s.pawns[j.pawn].household === a.id && j.gift.stops[0].left === 20,
      `a member of the asking household sets out to fetch: ${JSON.stringify(s.away)}`,
    );
    assert.ok(!s.away.some((x) => x.why === 'carry'), 'no carrier of the asked household takes it up at the start');
    const took = b0 - Sim.grainOf(b); // the grain is set aside where it lies, no more
    assert.ok(Math.abs(took - 20) < 1e-9, `the grain is set aside: ${took}`);
    assert.ok(
      /own household/.test(offer(s, a.holder, a.holder, { basis: 'ask', wants: { good: 'grain', n: 20 } })),
      "not of one's own",
    );
    // beyond what the asked would give (VB-691): it gives what its floor and allowance allow, up to the ask
    const gives = VB['sim/exchange'].assessGift(s, { from: b, to: a, n: 0, source: 'ask' }).allowance,
      b1 = Sim.grainOf(b);
    assert.strictEqual(offer(s, a.holder, b.holder, { basis: 'ask', wants: { good: 'grain', n: 50000 } }), true);
    assert.ok(
      gives > 0 && Math.abs(b1 - Sim.grainOf(b) - gives) < 1e-6,
      `gives its allowance: ${gives}, ${b1 - Sim.grainOf(b)}`,
    );
    // with nothing above its floor to give: no, and an honest cannot is not resented (VB-470's rule for hands)
    const ob = opinionOf(s, a.holder, b.holder),
      floor = VB['sim/hunger'].floorOf(s, b);
    VB['sim/stores'].take(s, b, 'grain', Sim.grainOf(b) - floor, 'spoilage');
    assert.strictEqual(offer(s, a.holder, b.holder, { basis: 'ask', wants: { good: 'grain', n: 20 } }), true);
    assert.strictEqual(opinionOf(s, a.holder, b.holder), ob, 'nothing remembered');
    assert.ok(!told(s, 'offerRefused', (e) => e.pawn === b.holder), 'nor told');
    sound(s, 'an ask');
  }
  // (d) an offer due later is kept and answered once, at its due time, by the unplayed pawn's judgement
  {
    const { s, a, b } = fresh(),
      n0 = VB.count.offerWeighed;
    assert.strictEqual(
      offer(s, a.holder, b.holder, { basis: 'ask', wants: { good: 'grain', n: 20 }, due: s.t + 2 * Sim.DAY }),
      true,
    );
    assert.ok(
      s.offers.length === 1 && s.offers[0].answers[0].yes === null && VB.count.offerWeighed === n0,
      'not weighed before it is due',
    );
    sound(s, 'an ask due later');
    for (const p of s.pawns) p.dutyAsked = Math.floor(s.t / 24); // no member asks for a duty meanwhile (VB-1556)
    Sim.advance(s, 3 * Sim.DAY);
    assert.deepStrictEqual(s.offers, [], 'answered at its due time');
    assert.strictEqual(VB.count.offerWeighed, n0 + 1, 'one evaluation');
    assert.ok(a.ledger.some((e) => e.kind === 'gift') || s.away.some((x) => x.why === 'fetch'), 'and fetched');
  }
  assert.ok(
    ['gift', 'ask', 'match'].every((k) => Offers.BASES[k] && typeof Offers.BASES[k].weigh === 'function'),
    'the table of bases',
  );
}
console.log(
  'commands ok: offer and answer (VB-690): a gift and an ask settle at once between the unplayed, carried; the played pawn is asked, with ' +
    'its advice; a no is a memory of both; an offer due later is weighed once, at its due time',
);

// move (VB-822): the one act for every change of household, with its reason and the minors who follow; each refusal changes nothing
{
  const s = Sim.seed(island(7, ROOMY), 7, 'heirs', null, { spring: true });
  Sim.advance(s, Sim.DAY);
  const snap = () => {
    const { w, ...rest } = s;
    return canon(rest);
  };
  const live = (p) => p.died === null && p.household !== null;
  const parent = s.pawns.find(
    (p) =>
      live(p) &&
      p.age >= 18 &&
      Sim.childrenOf(s, p.id).some(
        (c) => live(s.pawns[c]) && s.pawns[c].age < 18 && s.pawns[c].household === p.household,
      ),
  );
  assert.ok(parent, 'a parent living with a minor child');
  const kid = Sim.childrenOf(s, parent.id).find(
    (c) => live(s.pawns[c]) && s.pawns[c].age < 18 && s.pawns[c].household === parent.household,
  );
  const stranger = s.pawns.find(
    (p) =>
      live(p) &&
      p.age < 18 &&
      !Sim.childrenOf(s, parent.id).includes(p.id) &&
      (Sim.spouseOf(s, parent.id) === null || !Sim.childrenOf(s, Sim.spouseOf(s, parent.id)).includes(p.id)),
  );
  const grown = s.pawns.find((p) => live(p) && p.age >= 18 && p.id !== parent.id);
  const other = s.households.find((h) => !h.dissolved && h.id !== parent.household);
  const go = (actor, target, args) => issue(s, { actor, verb: 'move', target, args, source: 'debug' });
  const before = snap();
  for (const [actor, target, args, why] of [
    [9999, other.id, { reason: 'care' }, /not a living pawn/],
    [parent.id, 9999, { reason: 'care' }, /no household/],
    [parent.id, parent.household, { reason: 'care' }, /lives there already/],
    [parent.id, other.id, { reason: 'whim' }, /no reason whim/],
    [parent.id, other.id, undefined, /no reason/],
    [parent.id, other.id, { reason: 'care', with: kid }, /must be a list/],
    [parent.id, other.id, { reason: 'care', with: [9999] }, /not a living pawn/],
    [parent.id, other.id, { reason: 'care', with: [stranger.id] }, /not a minor whom/],
    [parent.id, other.id, { reason: 'care', with: [grown.id] }, /not a minor whom/],
    [parent.id, other.id, { reason: 'care', with: [parent.id] }, /not a minor whom/],
  ]) {
    const res = go(actor, target, args);
    assert.ok(typeof res === 'string' && why.test(res), `move ${JSON.stringify(args)}: ${res}`);
  }
  assert.strictEqual(snap(), before, 'a refused move changes nothing');
  // the minors who follow: the parent with its child, both in the new household, after it; the record's `joined` carries the reason
  const n = s.record.length;
  assert.strictEqual(go(parent.id, other.id, { reason: 'care', with: [kid] }), true);
  assert.ok(parent.household === other.id && s.pawns[kid].household === other.id, 'the parent and the child moved');
  const tail = (from) => s.record.slice(from).filter((e) => e.kind === 'joined');
  assert.ok(
    tail(n).every((e) => e.reason === 'care'),
    'the joined events carry the reason',
  );
  assert.deepStrictEqual(
    tail(n).map((e) => e.pawn),
    [parent.id, kid],
    'the parent first, the child after it',
  );
  // each reason moves; settlers walk on their stakes; service makes a servant, with its event and its log line
  const homes = s.households.filter((h) => !h.dissolved);
  const movers = s.pawns.filter((p) => live(p) && p.age >= 18 && p.id !== parent.id && !Sim.isHolder(s, p.id));
  const REASONS = ['marriage', 'heir', 'service', 'guardian', 'care', 'home', 'settle', 'found'];
  assert.ok(movers.length >= REASONS.length, 'enough pawns to move');
  REASONS.forEach((reason, k) => {
    const p = movers[k],
      to = homes.find(
        (h) => h.id !== p.household && s.farmsteads[h.farmstead].id !== s.households[p.household].farmstead,
      );
    const m = s.record.length;
    assert.strictEqual(go(p.id, to.id, { reason }), true, reason);
    assert.strictEqual(p.household, to.id, `${reason}: moved`);
    assert.ok(
      tail(m).some((e) => e.pawn === p.id && e.reason === reason),
      `${reason}: the joined event carries it`,
    );
    assert.strictEqual(p.servant === true, reason === 'service', `${reason}: a servant only by service`);
    if (reason === 'service')
      assert.ok(
        s.record.slice(m).some((e) => e.kind === 'service' && e.pawn === p.id),
        'the service event',
      );
  });
}
console.log(
  'commands ok: move (VB-822): each refusal changes nothing; each reason moves, on the record; the minors follow; service makes a servant',
);

// VB-228 (Kim, 18 Nov): a talk cuts a stroll, and a walk let go of, but not a walk on an errand: any pawn's, and so the played pawn's queued walk
{
  const s2 = Sim.seed(island(7), 7, 'founders', null, { spring: true });
  Sim.advance(s2, 3 * Sim.DAY + 4);
  const g = s2.agents.find((x) => s2.pawns[x.id].died === null),
    R = VB['sim/agents'];
  const far = s2.farmsteads.find(
    (f) => f.house !== s2.farmsteads[s2.households[s2.pawns[g.id].household].farmstead].house,
  ).house;
  const walk = (args) => {
    R.release(s2, g);
    g.inside = false;
    g.occasion = null;
    assert.strictEqual(issue(s2, { actor: g.id, verb: 'walkTo', target: far, args, source: 'debug' }), true);
  };
  const talk = () => issue(s2, { actor: g.id, verb: 'haltForTalk', args: { until: s2.t + 1 }, source: 'talk' });
  walk({});
  assert.strictEqual(g.errand, true);
  const walking = JSON.stringify(g.path);
  talk();
  assert.strictEqual(JSON.stringify(g.path), walking, 'a walk on an errand goes on through a talk');
  R.release(s2, g);
  assert.strictEqual(g.errand, undefined, 'let go of, it is an errand no more');
  talk();
  assert.strictEqual(g.path, null, 'and a talk stops it');
  walk({ near: true });
  assert.strictEqual(g.errand, undefined, 'a stroll is no errand');
  talk();
  assert.strictEqual(g.path, null, 'a talk stops a stroll');
  // the played pawn's queued walk outlasts a talk
  walk({});
  R.release(s2, g);
  g.path = null;
  assert.strictEqual(Sim.inhabit(s2, g.id), true);
  assert.strictEqual(Sim.queue(s2, s2.player.pawn, { actor: g.id, verb: 'walkTo', target: far }), true);
  Sim.advance(s2, 0.2);
  assert.ok(
    g.path &&
      Sim.controlOf(s2, s2.player.pawn).queue.length === 1 &&
      Sim.controlOf(s2, s2.player.pawn).queue[0].begun !== null,
    'the queued walk is under way',
  );
  const queued = JSON.stringify(g.path);
  talk();
  assert.strictEqual(JSON.stringify(g.path), queued, 'and a talk does not cut it');
  assert.strictEqual(Sim.controlOf(s2, s2.player.pawn).queue.length, 1);
  Sim.advance(s2, 0.1);
  assert.strictEqual(Sim.controlOf(s2, s2.player.pawn).refused, null);
}
// VB-228: verbs are registered at load, once each, and the table closes with the registries (a state has been seeded above)
{
  const { register, VERBS } = VB['sim/commands'],
    V = { check: () => null, run: () => {} };
  assert.throws(() => register('work', V), /Rules may only be registered at load time/, 'sealed after the first seed');
  assert.ok(
    Object.values(VERBS).every((x) => typeof x.check === 'function' && typeof x.run === 'function'),
    'every verb has a check and a run',
  );
  const fresh = require('child_process').spawnSync(
    process.execPath,
    [
      '-e',
      `
    const { register } = require('./src/load.js')['sim/commands'], V = { check: () => null, run: () => {} };
    let dup = '', bad = '';
    try { register('work', V); } catch (e) { dup = e.message; }
    try { register('noRun', { check: () => null }); } catch (e) { bad = e.message; }
    console.log(dup + '|' + bad);`,
    ],
    { cwd: path.join(__dirname, '..'), encoding: 'utf8' },
  );
  assert.strictEqual(fresh.stdout.trim(), 'Duplicate verb: work|Verb noRun needs a check and a run', fresh.stderr);
}
// VB-673: a village acts only through its alderman, a pawn at home. No command names a village as its actor, and each of the village's
// verbs refuses the village itself, a pawn not its alderman, a vacant office and an alderman away; given by him, they are not refused
// for who acts (only for what there is to do).
{
  const named = files.filter((f) => /actor:\s*\{\s*village/.test(text[f]));
  assert.deepStrictEqual(named, [], 'no command names a village as its actor');
  const s2 = Sim.seed(island(7), 7, 'founders', null, { spring: true }),
    v = s2.villages[0],
    Membership = VB['sim/membership'];
  const holders = v.farmsteads
    .map((f) => s2.farmsteads[f].household)
    .filter((h) => h !== null)
    .map((h) => s2.households[h].holder);
  assert.ok(holders.length >= 2, 'a village of two holders');
  VB['sim/routines'].setRoutines(s2, v.id, ['found', 'workdays', 'commons'], 'meeting');
  const acts = [
    { verb: 'layOut', target: v.id, args: { what: 'found' } },
    { verb: 'layOut', target: v.id, args: { what: 'commons' } },
    { verb: 'layOut', target: v.id, args: { what: 'church', kind: 'chapel' } },
    { verb: 'callWorkday', target: v.id },
    { verb: 'chargeTar', target: v.id, args: { household: s2.pawns[holders[0]].household } },
    { verb: 'fillStore', target: v.id },
    { verb: 'give', target: s2.pawns[holders[0]].household, args: { good: 'grain', n: 1, store: v.id } },
  ];
  const tryAs = (actor) => acts.map((c) => issue(s2, { ...c, actor, source: 'debug' }));
  for (const r of tryAs({ type: 'village', id: v.id })) assert.ok(typeof r === 'string', `the village itself: ${r}`);
  Membership.setAlderman(s2, v, null); // the office vacant (a game begins with it filled, Kim 8 Dec 2026)
  for (const r of tryAs(holders[1])) assert.ok(/has no alderman/.test(r), `a vacant office: ${r}`);
  Membership.setAlderman(s2, v, holders[1]);
  for (const r of tryAs(holders[0])) assert.ok(/is not the alderman/.test(r), `not the alderman: ${r}`);
  s2.agents[holders[1]].away = { why: 'test' };
  for (const r of tryAs(holders[1])) assert.ok(/is away/.test(r), `the alderman away: ${r}`);
  delete s2.agents[holders[1]].away;
  for (const r of tryAs(holders[1]))
    assert.ok(r === true || !/alderman|village gives/.test(r), `the alderman at home: ${r}`);
}

// VB-1744: wish and match are verbs, issued for any pawn under the same check; the played pawn's Sim.wish issues them.
{
  // village 0: household 0 (holder 0, daughters 2 to 5), household 1 (holder 6, children 8 to 10)
  const { tinyWorld: tw, tinyState: ts } = require('./lib/tiny.js');
  const s = ts(
    tw([
      '..............',
      '...FF.........',
      '...FF.........',
      '..............',
      '..........FF..',
      '..............',
      '..............',
    ]),
    [
      { at: [3, 5], farms: 2 },
      { at: [11, 2], farms: 1 },
    ],
    { seed: 7 },
  );
  const act = (actor, verb, target, args, source = 'pawn') => issue(s, { actor, verb, target, args, source });
  const P = s.pawns[0],
    A = 0,
    member = 2,
    mate = s.pawns.find(
      (p) =>
        p.sex === 'm' &&
        p.alive &&
        require('../src/load.js')['sim/records'].spouseOf(s, p.id) === null &&
        p.id !== 0 &&
        p.id !== 6 &&
        p.id !== 11,
    ).id;
  assert.ok(!s.player, 'the pawn is not played');
  assert.strictEqual(act(A, 'wish', 'out', { value: false }), true, 'an unplayed pawn wishes');
  assert.deepStrictEqual(Sim.wishesOf(s, A).out, false, 'and it is on the pawn');
  const before = JSON.stringify(P);
  for (const [t, v] of [
    ['nonsense', true],
    ['out', 7],
    ['claim', 9999],
    ['match', 9999],
    ['rank', ['stay']],
  ])
    assert.strictEqual(typeof act(A, 'wish', t, { value: v }), 'string', `${t} ${v} refused`);
  assert.strictEqual(JSON.stringify(P), before, 'a refused wish changes nothing');
  assert.strictEqual(typeof act(A, 'match', A, { partner: mate }), 'string', 'not for itself');
  assert.strictEqual(typeof act(A, 'match', 11, { partner: 8 }), 'string', 'only for a member it speaks for');
  assert.strictEqual(typeof act(A, 'match', member, { partner: 10 }), 'string', 'only one of the other sex');
  assert.strictEqual(P.proposal, undefined, 'a refused match changes nothing');
  assert.strictEqual(act(A, 'match', member, { partner: mate, terms: null }), true);
  assert.deepStrictEqual(P.proposal, { for: member, partner: mate, terms: null }, 'the proposal is set');
  assert.strictEqual(act(A, 'match', member, { partner: null }), true);
  assert.strictEqual(P.proposal, undefined, 'withdrawn');
  P.alive = false;
  assert.strictEqual(typeof act(A, 'wish', 'out', { value: true }), 'string', 'the dead do not wish');
  P.alive = true;
  // the played pawn's Sim.wish is the same verb, source player
  assert.strictEqual(Sim.inhabit(s, A), true);
  assert.strictEqual(Sim.wish(s, s.player.pawn, 'out', true), true);
  assert.strictEqual(Sim.wish(s, s.player.pawn, 'match', mate, { for: member }), true);
  assert.strictEqual(P.proposal.partner, mate, 'the played pawn: the same proposal');
}

// VB-1689: the player has what its pawn has, no more and no less (design.md, Every act is a pawn's; target-v2 principle 15).
{
  const { VERBS } = VB['sim/commands'];
  const { tinyWorld: tw, tinyState: ts } = require('./lib/tiny.js');
  const s = ts(
    tw([
      '..............',
      '...FF.........',
      '...FF.........',
      '..............',
      '..........FF..',
      '..............',
      '..............',
    ]),
    [
      { at: [3, 5], farms: 2 },
      { at: [11, 2], farms: 1 },
    ],
    { seed: 7 },
  );
  // 1. a verb only the player may carry is allowed by name, with its reason. (None now: `sleep` is the player's and a pawn's own rule's.)
  const PLAYER_ONLY = {};
  const only = Object.keys(VERBS).filter(
    (v) => VERBS[v].sources && VERBS[v].sources.length && VERBS[v].sources.every((x) => x === 'player'),
  );
  for (const v of only)
    assert.ok(
      PLAYER_ONLY[v],
      `verb ${v} is the player's alone: name it in PLAYER_ONLY with its reason (a pawn could have it)`,
    );
  for (const v of Object.keys(PLAYER_ONLY))
    assert.ok(only.includes(v), `PLAYER_ONLY lists ${v}, which is no longer the player's alone`);
  // 2. every verb's check gives the same result for the played and the unplayed pawn, on a grid of commands
  const frame = (pawn) => ({ pawn, left: null, ended: null, last: null, days: [] });
  const outcome = (c) => {
    try {
      return String(VERBS[c.verb].check(s, c));
    } catch (e) {
      return 'threw: ' + e.message;
    }
  };
  const argsets = [
    {},
    { value: true },
    { value: false },
    { until: s.t + 2 },
    { hours: 2 },
    { partner: 8 },
    { on: true },
    { i: 0 },
    { cmd: { verb: 'idle' } },
    { x: 3, y: 3 },
    // VB-1756's verbs: ask (leave, hands) and the pawn's own day's order on its plan
    { basis: 'leave', wants: { from: s.t, with: null } },
    { basis: 'hands', wants: { hands: 1, hours: 4 } },
    { op: 'dayOrder', from: 0, to: 1 },
  ];
  let checked = 0,
    accepted = 0;
  for (const verb of Object.keys(VERBS)) {
    const source = (VERBS[verb].sources || ['pawn'])[0];
    for (const actor of [0, 2, 6, 11])
      for (const target of [null, 0, 2, 6, 8, 'out', 'claim', { type: 'pawn', id: actor }])
        for (const args of argsets) {
          const c = { actor, verb, target, args, source };
          s.player = null;
          const free = outcome(c);
          s.player = frame(actor);
          const played = outcome(c);
          s.player = null;
          assert.strictEqual(
            played,
            free,
            `${verb} ${JSON.stringify(c)}: its check differs for the played pawn (${played}) and the unplayed (${free})`,
          );
          checked++;
          if (free === 'null') accepted++;
        }
  }
  assert.ok(accepted > 0, 'some check passed on the constructed state, so the comparison is not only refusals');
  // 3. each field of st.player and why a pawn could not hold it: it is the frame of the one the player inhabits (the line, not a pawn)
  const PLAYER_FIELDS = {
    pawn: 'names which pawn the page shows: the player is one at a time, no pawn is it',
    left: 'the line outlives its pawn: kept from its death, when the pawn and its ties are erased (VB-213)',
    ended: "the player's line ended with no successor: no pawn's",
    last: "the page's record of the watched line, kept only while watched so that no pawn pays for it (VB-1118)",
    days: "the page's record of the watched line's health, kept only while watched (VB-1118)",
  };
  const inh = require('../src/load.js').sim;
  const p = ts(tw(['..............', '...FF.........']), [{ at: [3, 1], farms: 1 }], { seed: 7 });
  assert.strictEqual(inh.inhabit(p, 0), true);
  assert.deepStrictEqual(
    Object.keys(p.player).sort(),
    Object.keys(PLAYER_FIELDS).sort(),
    'a field of st.player is listed with why no pawn could hold it; one a pawn could hold is a task',
  );
}

// VB-1756: no act reachable only through Sim (design.md section 15, A controller for any pawn; docs/plans/four-scales/README.md, 3.6).
// 1. Each act of the design's list is a verb any pawn may issue where its position allows, or waits in ACTS_LEFT on the task that brings
// it, an open one: the list empties as they land. 2. Every function of the Sim facade is listed by what it does to st: it reads, issues a
// verb, moves the frame, makes or runs the world, or is debug's; a new one is listed, a read that changes the save fails, and one listed
// as issuing a verb that reaches no verb's check fails. Sim.landing reads a world before any state, Culture is the culture model's tables.
{
  const { VERBS } = VB['sim/commands'];
  const ACTS = {
    queue: ['queue', 'unqueue'], // the pawn's controller (VB-1745)
    auto: ['auto'],
    chain: ['plan'], // op add with a chain's tile, on the pawn's own plan; VB-1777 makes it a goal its kind's methods carry
    ownDay: ['plan'], // op dayOrder on the pawn's own plan: its own list of its household's day (tests/timetable.js 3b)
    leave: ['ask'], // basis leave, of its head, answered by its dated grant (tests/voice.js; VB-1763)
    lighter: ['ask'], // basis lighter, of its head, answered by a standing grant (tests/voice.js; VB-1763)
    grant: ['grant'], // the head lowers a member's levy, standing or dated (tests/voice.js; VB-1763)
    hands: ['ask'], // basis hands, of another head of the village (tests/helpers.js)
    levyAhead: ['levy', 'name'], // a levy laid on a household's days with its terms by the levier's agent, its days named by the levied head (tests/levies.js; VB-1767)
    workdayDate: ['callWorkday'], // the alderman calls the work day ahead, for the custom's day (tests/workdays.js; VB-1768)
  };
  const ACTS_LEFT = {
    aim: 'VB-1784', // set aside in docs/ideas/aims/ (25 Nov)
  };
  for (const [act, verbs] of Object.entries(ACTS))
    for (const v of verbs) assert.ok(VERBS[v], `the act ${act} is reached by the verb ${v}`);
  const archive = fs.readFileSync(path.join(__dirname, '../BACKLOG_ARCHIVE.md'), 'utf8');
  for (const [act, id] of Object.entries(ACTS_LEFT))
    assert.ok(
      !archive.includes(`[${id}](`),
      `${id} has landed: the act ${act} is reached now, move it from ACTS_LEFT to ACTS with its verb`,
    );
  // seed 1 (7 until frost hollows and south slopes went into the normal, 21 Dec 2026: there the first field was sown the day it was broken)
  // (seed 2 since practice, 25 Dec 2026: in seed 1 the first field is sown the day it is broken)
  const s = Sim.seed(island(2), 2, 'founders', null, { spring: true });
  // on to a morning when a household has its first field (founders break their ground in their first days)
  const fielded = (h) => !h.dissolved && h.members.length > 1 && s.farmsteads[h.farmstead].fields.length > 0;
  Sim.advance(s, 3 * Sim.DAY + 4);
  while (!s.households.some(fielded)) Sim.advance(s, Sim.DAY);
  const hh = s.households.find(fielded),
    mem = hh.members.find((m) => m !== hh.holder && s.pawns[m].died === null);
  assert.ok(
    !/no plan op/.test(
      String(
        issue(s, {
          actor: mem,
          verb: 'plan',
          target: { type: 'pawn', id: mem },
          args: { op: 'dayOrder', from: 0, to: 99 },
          source: 'pawn',
        }),
      ),
    ),
    "dayOrder is an op of a pawn's own plan",
  );
  // each act reached is accepted for a pawn no one plays (review F4): a chain at a tile, the queue and the switch; the day's order,
  // leave and hands in tests/timetable.js 3b, tests/voice.js and tests/helpers.js
  assert.strictEqual(s.player, null, 'no pawn is played');
  const farm = s.farmsteads[hh.farmstead],
    chained = farm.fields.map((x) => x.tile).find((t) => Sim.plan(s, hh.holder, 'add', { plant: t }) === true);
  assert.ok(
    chained !== undefined,
    'chain: an unplayed head plans the planting of a field of its farm, a task at a tile through several steps',
  );
  assert.strictEqual(
    Sim.queue(s, mem, { verb: 'idle', args: { until: s.t } }),
    true,
    'queue: an unplayed pawn queues a command',
  );
  assert.strictEqual(Sim.unqueue(s, mem, 0), true, 'and takes it off');
  assert.strictEqual(Sim.setAuto(s, mem, true), true, 'auto: an unplayed pawn sets its switch');
  // 2. the facade, function by function
  const ISSUES = ['command', 'head', 'queue', 'unqueue', 'setAuto', 'wish', 'answer', 'orderVisit', 'plan'];
  const FRAME = ['inhabit', 'uninhabit', 'succeed']; // st.player, the frame: which pawn the page shows (design.md section 15)
  const WORLD = ['seed', 'soloSites', 'load', 'advance', 'replay']; // the world made, loaded, its clock run (replay: with the commands recorded, VB-1757): every act within it is a verb
  WORLD.push('advanceWithin', 'finishStep'); // the clock run a stretch of a step at a time (sim/rests)
  const fns = Object.keys(Sim).filter((k) => typeof Sim[k] === 'function');
  const listed = new Set([...ISSUES, ...FRAME, ...WORLD, ...Sim.DEBUG]);
  // a read that fills a cache of saved state its module owns, with the cache
  const CACHES = { waterOf: 'farmstead.water, the source sim/water finds once a year (its find), kept on the farm' };
  for (const k of listed) assert.ok(typeof Sim[k] === 'function', `Sim.${k} is listed and no function of the facade`);
  for (const k of Object.keys(CACHES))
    assert.ok(typeof Sim[k] === 'function' && !listed.has(k), `Sim.${k}: a cache is a read's`);
  // the reads, listed too (review F2): a function of the facade in no list fails, so that a new one is placed by hand, and a read is
  // still called on the state below, a second guard
  const READS = [
    'stepUnderWay', // a step of the clock rests half done (sim/clock)
    'courtLots', // the land a household could buy for its great house (sim/courtsale; page/ui2court)
    'save',
    'saveSteps',
    'villageNameOf', // a village's standing in its parts, its renown and its place among the villages (sim/villagename)
    'dynastyView', // a pawn's dynasty, its legacy and its place among the others (sim/dynasty, VB-2271)
    'fosterOf', // a child living in another house (sim/fosterlings, VB-2259)
    ...['saleTrip', 'buyersOf', 'sellersOf', 'sellWhy', 'salePlanOf', 'saleOutOf'], // a round with ordered goods (sim/selling, VB-2224)
    'saltView', // the trip for salt to a far spring (sim/salttrip)
    'smithView',
    ...['marketRound', 'marketWhen', 'marketWalk'], // the market round a gathering (sim/market, VB-2224)
    'villageMap', // the map of the villages (sim/villagemap, VB-2238)
    ...['setAside', 'claimOf', 'around'], // the hours the faith claims of a household and a pawn (sim/holytime)
    ...['gatheringsAhead', 'holdOf'], // the next evening and rite (sim/venues), what holds a village to its culture (sim/villagemap): VB-2405
    ...['villageWants', 'smithClient', 'wantedGoods'], // who wants a good on the whole map (sim/market)
    'projectsView', // the household's projects over a year, for the Projects plan mode (sim/projectview; Kim, 18 Dec 2026)
    'layStep', // a project's step laid at an hour, as the args of the plan op lay (sim/projectview; Kim, 28 Dec 2026)
    'decisions', // the Decisions open to a pawn, in bands (sim/decisions, VB-1784)
    ...['aleView', 'aleGuests', 'wishView'], // the ale evening's act and its guests (sim/venues), a wish for a match (sim/matching)
    ...['wealthOf', 'wealthPlace'], // what a head's household is worth and its place among the farms (sim/wealth, VB-2267)
    ...['forSale', 'wantedNear'], // the goods on the board a household could buy, and those its neighbours want (sim/trading)
    ...['notices', 'lookWhy', 'hireOf'], // the paid work a pawn could take today, and the one it is at (sim/notices)
    'tradeView', // what is ordered of a maker, what it pays and what the making lacks (sim/selling, VB-2267)
    'hangingOwners', // whose own a household's hangings are (sim/heirlooms, VB-2290)
    'hangingsView', // a household's embroidered hangings, by grade, and the one under way (sim/hangings, VB-2280)
    ...['statusOf', 'giftAdds', 'stoneAdds', 'stoneRenown', 'stoneView', 'stoneTerm'], // a pawn's standing in its parts and its place, and what a gift or a memorial stone (sim/memorial) adds to it (sim/society, VB-2252)
    'debtsOf', // what a household owes and is owed, for the Obligations tab (sim/paying; Kim, 14 Dec 2026)
    'landlordsOf', // whom a household rents land of, for the Obligations tab (sim/debtors; Kim, 25 Dec 2026)
    'landLots', // the fields a household could sell, each with its rent, and the price of one (sim/landsale; Kim, 27 Dec 2026)
    'debtorsOf', // who rents of a household and who owes it, for the Obligations tab (sim/debtors; Kim, 24 Dec 2026)
    'emptyFarms', // the empty farms a household owns and the landless adults it may offer them to (sim/farmoffered; Kim, 25 Dec 2026)
    'loanChances', // the loans to be had or made, for the Obligations tab's Borrow and Lend lists (sim/loans; Kim, 14 Dec 2026)
    'loanLack', // the grain a household lacks to reach the harvest, what a lender lends at most (sim/loans lack)
    'levyOf',
    'levies',
    'hours',
    'recordOf',
    'headView',
    'strip',
    'callCost',
    'taskFrom',
    'taskStop',
    'sheetNotes',
    'controlOf',
    'standing',
    'wishesOf',
    'opportunities',
    'fairSides',
    'swapTable',
    'placingLots',
    'placingAsked',
    'offersTo',
    'bargainTable',
    'askTable',
    'handsFor',
    'comers',
    'placeTable',
    'successor',
    'villageSummary',
    'supplyOutlook',
    'needOrder',
    'siteWater',
    'giftOutlook',
    'standOf',
    'harvestEstimate',
    'villageOutlook',
    'cal',
    'shownYear',
    'shownYearOf',
    'age',
    'birthYear',
    'fullName',
    'spouseOf',
    'childrenOf',
    'siblingsOf',
    'spousesOf',
    'kinship',
    'kinDegree',
    'describe',
    'pastimeOf',
    'villageOf',
    'dark',
    'heirRanking',
    'practice',
    'farmPractice',
    'wantsOut',
    'isHolder',
    'holdingOf',
    'standingParts',
    'moodOf',
    'sleepOf',
    'planView',
    'fireView',
    'waits',
    'moodWord',
    'traitLabels',
    'knownFor',
    'traitAct',
    'settlementIdOf',
    'membersOf',
    'voiceOf',
    'hooks',
    'ownerOf',
    'seedReserve',
    'grainOf',
    'heldGoods',
    'shareOwed',
    'fieldsWanted',
    'fieldView',
    'cropPlan',
    'cropLook',
    'whoGoes', // who goes where over the four weeks to come, for the plan's map view (sim/whogoes; Kim, 30 Dec 2026)
    'whoLay', // and the lay of the plan, with its undo, that a change on that view is
    'whoOffer', // the hours of work a place is asked for on it
    'newGround',
    'winterDays',
    'herdLook',
    'pastureLook',
    'grassClaims',
    'barredTiles',
    'herdLists',
    'newMeadows',
    'plotProgress',
    'placeOf',
    'poseOf',
    'explainIdle',
    'idleLine',
    'reasonOf',
    'reasonLine',
    'why',
    'plans',
    'agenda',
    'planGaps',
    'byRiver',
    'ditchOf',
    'compat',
    'bond',
    'bondWord',
    'opinionOf',
    'opinionWord',
    'relationsOf',
    'heard',
    'reasonsOf',
    'meansOf',
    'marryBar',
    'herdsOf',
    'dailyHay',
    'winterNeed',
    'stalled',
    'years',
    'describeHerds',
    'herdReport',
    'larderFood',
    'quernYears',
    'memorialsOf',
    'houseTarred',
    'boothCondition',
    'stakedBooths',
    'stakedBegun',
    'buildMenu',
    'placeWhy',
    'stoneKind', // how stone is got on a tile, and
    'stoneLies', // the loads it gives (sim/building; the tile's Pick or Quarry, page/ui2wood)
    'meltingView', // the pieces its own smithy can melt down, and what they give back (sim/melting; page/ui2melt)
    'forgingView', // what the household's own smithy can make, and of what (sim/forging; the Forge act, page/ui2forge)
    'greenWhy', // why the played alderman may not lay out the village's green at a tile (sim/routines; the build mode)
    'wellWhy', // why the played alderman may not order the village's well (sim/routines; the build mode)
    'wellCare',
    'wareOrders', // the pots and crockery sets neighbours ordered of the played household (sim/potter; page/ui2cookpot)
    'ardView', // its ard: how much of its years is left, and the team to draw it (sim/ard; page/ui2anchor)
    'toolsView', // the played household's five tools, each with its condition, grade and spares (sim/toolset; page/ui2anchor)
    'goalOf', // the played household's goal (sim/goal; page/ui2goal)
    'goalPath', // the way to it: what it needs and what gives each (sim/goalpath; page/ui2goal)
    'goalOver', // how it ended, until the player puts it away (sim/goal; page/ui2goal)
    'orderPath', // the same to the iron a neighbour ordered (sim/goalpath; page/ui2goal)
    'nextActs', // the acts of that way that may be done now
    'workshopsView', // the workshops the played household may begin, their cost and gain, and what is lacking (sim/workshops; page/ui2smith)
    'crockeryView', // what the played household eats from, and what it may fire or carve (sim/crockery; page/ui2cookpot)
    'kettleView', // the played household's copper kettle: in use, its grade, until when, and what the head reckons one worth (sim/copper)
    'cookpotView', // the played household's well: its silt and the command that keeps it, with why not (sim/routines; page/ui2well)
    'moveCost',
    'farmView',
    'boatUntarred',
    'team',
    'withOxen',
    'inMilk',
    'claimsOn',
    'claimStrength',
    'holdings',
    'goodwillOf',
    'explainAllowance',
    'inScope',
    'storesOf',
    'explainFeast',
    'depositLeftNow',
    'woodOf',
    'giftWarning',
    'giftCarriers',
    'kinHouseholds',
    'notable',
    'eventLine',
    'chronicle',
    'villageLog',
    'skipFrom',
    'skipStop',
    'gatherings',
    'visitState',
    'points',
  ];
  const lists = { ISSUES, FRAME, WORLD, DEBUG: Sim.DEBUG, CACHES: Object.keys(CACHES), READS },
    { misplaced } = require('./lib/facade.js');
  assert.deepStrictEqual(
    misplaced(Sim, lists),
    [],
    'each function of the Sim facade is listed once, in ISSUES (it issues a verb), FRAME, WORLD, DEBUG, CACHES or READS',
  );
  // a mutator planted on the facade, writing only when given a boolean, is seen as new, whatever the calls below would make of it
  assert.deepStrictEqual(
    misplaced(
      {
        ...Sim,
        planted: (st, id, on) => {
          if (on === true) st.t += 0;
        },
      },
      lists,
    ),
    ['planted'],
    'a new function in no list is caught',
  );
  for (const k of READS)
    assert.ok(typeof Sim[k] === 'function', `Sim.${k} is listed as a read and no function of the facade`);
  const reads = READS;
  // the route cache aside: a read may find and keep a route (st.pathCache is saved so that play goes on alike, sim/saves)
  const saved = (st) => {
    const o = Sim.save(st);
    delete o.state.pathCache;
    return JSON.stringify(o);
  };
  const tries = [
    [s],
    [s, mem],
    [s, hh],
    [s, hh.id],
    [s, mem, mem],
    [s, hh, mem],
    [s, mem, 0],
    [s, { type: 'household', id: hh.id }],
  ];
  const changed = [];
  for (const k of reads.filter((x) => !CACHES[x])) {
    const before = saved(s);
    for (const args of tries)
      try {
        Sim[k](...args);
      } catch (e) {
        /* a read given arguments it does not take */
      }
    if (saved(s) !== before) changed.push(k);
  }
  assert.deepStrictEqual(
    changed,
    [],
    "a function of the Sim facade that changes st issues a verb (ISSUES), or is the frame, the world or debug's",
  );
  // each listed as issuing a verb reaches a verb's check
  let reached = 0;
  const kept = {};
  for (const v of Object.keys(VERBS)) {
    const c0 = (kept[v] = VERBS[v].check);
    VERBS[v].check = (st, c) => {
      reached++;
      return c0(st, c);
    };
  }
  const calls = {
    command: () => Sim.command(s, { actor: mem, verb: 'idle', args: { until: s.t }, source: 'player' }),
    head: () => Sim.head(s, hh.holder, 'dayOrder', { member: mem, from: 0, to: 0 }),
    queue: () => Sim.queue(s, mem, { verb: 'idle', args: { until: s.t } }),
    unqueue: () => Sim.unqueue(s, mem, 0),
    setAuto: () => Sim.setAuto(s, mem, true),
    wish: () => Sim.wish(s, mem, 'out', false),
    answer: () => Sim.answer(s, mem, 9999, true),
    orderVisit: () => Sim.orderVisit(s, mem, mem, 0),
    plan: () => Sim.plan(s, mem, 'dayOrder', { from: 0, to: 0 }),
  };
  assert.ok(!s.player, 'no pawn is played for these calls');
  assert.deepStrictEqual(Object.keys(calls).sort(), [...ISSUES].sort());
  try {
    for (const k of ISSUES) {
      const r0 = reached;
      calls[k]();
      assert.ok(reached > r0, `Sim.${k} issues a verb`);
    }
  } finally {
    for (const v of Object.keys(kept)) VERBS[v].check = kept[v];
  }
  Sim.uninhabit(s);
  console.log(
    `commands ok (VB-1756): ${Object.keys(ACTS).length} acts of the design's list reached by verbs, ${Object.keys(ACTS_LEFT).length} left on their tasks; of the facade's ${fns.length} functions ${ISSUES.length} issue verbs, ${reads.length} only read`,
  );
}

// VB-1690: a check draws nothing (design.md, A wait is the thing waited for). Every registered verb's check, asked of a founders game a
// season in with each of a few actors and targets (none, a task, a pawn, a household, a tile), leaves every seeded stream as it was;
// a check that throws on a target it does not take is passed over (its refusal is not this test's).
{
  const { VERBS } = VB['sim/commands'];
  const s = Sim.seed(island(7), 7, 'founders', null, { spring: true });
  Sim.advance(s, Sim.DAY * 12);
  const pawns = s.pawns.filter((p) => p.died === null).slice(0, 4),
    job = [...s.jobs.keys()][0] ?? null,
    hh = s.households.find((h) => !h.dissolved),
    tile = s.farmsteads[0].house,
    targets = [null, job, pawns[1]?.id ?? null, hh ? hh.id : null, tile];
  const streams = () => JSON.stringify(s.rng);
  let asked = 0;
  for (const v of Object.keys(VERBS)) {
    if (typeof VERBS[v].check !== 'function') continue;
    for (const p of pawns)
      for (const target of targets) {
        const before = streams();
        try {
          VERBS[v].check(s, { actor: p.id, verb: v, target, args: {}, source: 'player' });
          asked++;
        } catch {
          continue;
        }
        assert.strictEqual(
          streams(),
          before,
          `the check of ${v} (actor ${p.id}, target ${target}) drew from a seeded stream`,
        );
      }
  }
  assert.ok(asked > 100, `checks asked: ${asked}`);
  console.log(`commands ok (VB-1690): ${asked} checks of ${Object.keys(VERBS).length} verbs drew nothing`);
}
