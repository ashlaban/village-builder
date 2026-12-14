// @suite fast
// Who a party is (sim/party; Kim, 13 December 2026): a household, a village or a pawn, named by {type, id}; what it stands for now
// (its record, its store, the living pawn who acts for it, whether it has ended); a building is no party.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { party, refOf, toRef, same, key, fromKey } = VB['sim/party'];

const w = tinyWorld(['..........', '..........', '..........', '..........']);
const st = tinyState(w, [{ at: [3, 1], farms: 2 }], { seed: 7 });
const hh = st.households.find((h) => !h.dissolved && h.holder !== null),
  v = st.villages[0];

const H = party(st, refOf(hh));
assert.strictEqual(H.household, hh, 'a household stands for its record');
assert.strictEqual(H.store, hh, 'and keeps its own store');
assert.strictEqual(H.actor, hh.holder, 'its holder acts for it');
assert.strictEqual(H.ended, false);

const V = party(st, refOf(v));
assert.deepStrictEqual(V.ref, { type: 'village', id: v.id });
assert.strictEqual(V.store, v, "a village's store is the village's");
assert.strictEqual(V.actor, v.alderman ?? null, 'its alderman acts for it, or none');

const P = party(st, toRef('pawn', hh.holder));
assert.strictEqual(P.actor, hh.holder, 'a pawn acts for itself');
assert.strictEqual(P.store, null, 'and keeps no store');

st.pawns[hh.holder].alive = false; // lint-allow: owner a constructed state
assert.strictEqual(party(st, refOf(hh)).actor, null, 'a dead holder acts for nobody');
assert.strictEqual(party(st, toRef('pawn', hh.holder)).ended, true, 'a dead pawn has ended');

assert.ok(same(toRef('household', 3), { type: 'household', id: 3 }));
assert.ok(!same(toRef('household', 3), toRef('village', 3)), 'the kind counts');
assert.deepStrictEqual(fromKey(key(toRef('village', 2))), { type: 'village', id: 2 }, 'a key gives back its ref');
assert.throws(() => toRef('farm', 1), /no party/, 'a building is no party');
assert.throws(() => toRef('booth', 1), /no party/);
console.log('party ok');
