// @suite fast
// VB-816: passage on foot (Kim, 29 Nov: fields and meadows are passable to all). A field in crop is marked standing (sim/passage) and is
// crossed by every walker, its holder's too, by the same way and at the same cost standing or bare (Kim, 2 Jan 2027); a herd goes round
// it (sim/walking herdStep), but not along a path or a lane; it is unmarked at its reaping; a meadow in grass is marked where
// the custom `passage` is `ways`, and not where it is `free`. On a small constructed state (tests/lib/tiny.js).
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { findRoute } = VB['sim/routes'],
  { through, passable, herdStep } = VB['sim/walking'],
  { passageDay } = VB['sim/passage'],
  { cal } = VB['sim/rules'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('PASSAGE FAIL:', m);
  }
};
const map = Array.from({ length: 12 }, () => '.'.repeat(16));
const make = (customs = {}) => {
  const w = tinyWorld(map),
    st = tinyState(w, [{ at: [7, 6], farms: 2 }], { seed: 7, customs });
  return { w, st };
};
const sweep = (st) => passageDay(st, cal(st.t));
// Two open tiles on either side of field tile F (neighbours d and d + 3), neither developed, and F a field of farm f.
function across(w, st) {
  for (const f of st.farmsteads)
    for (const fd of f.fields) {
      const F = fd.tile;
      for (let d = 0; d < 3; d++) {
        const a = w.nb[F * 6 + d],
          b = w.nb[F * 6 + d + 3];
        if (a >= 0 && b >= 0 && !w.dev[a] && !w.dev[b] && through(w, a) && through(w, b)) return { f, fd, F, a, b };
      }
    }
  return null;
}

// a sown field is crossed by a walker and gone round by a herd; along a path, or reaped, a herd crosses it too
{
  const { w, st } = make(),
    x = across(w, st);
  check(x, 'a field with open ground on two sides');
  if (x) {
    for (const f of st.farmsteads) for (const fd of f.fields) fd.stage = 'stubble';
    w.worn[x.F] = 0;
    sweep(st);
    const open = findRoute(w, x.a, x.b);
    check(open && open.length === 3 && open[1] === x.F, `in stubble the way crosses the field: ${open}`);
    x.fd.stage = 'sown';
    sweep(st);
    check(w.shut[x.F] === 1, `sown, the field is marked standing: ${w.shut[x.F]}`);
    check(through(w, x.F) && passable(w, x.F), 'a field in crop is crossed and stood on');
    for (const cls of [0, 1, 2])
      check(
        findRoute(w, x.a, x.b, undefined, cls)?.[1] === x.F,
        `sown, a walker of load ${cls} crosses it as in stubble: ${findRoute(w, x.a, x.b, undefined, cls)}`,
      );
    const herd = () => findRoute(w, x.a, x.b, undefined, 0, herdStep),
      round = herd();
    check(round && !round.includes(x.F) && round.length > 3, `sown, a herd goes round it: ${round}`);
    w.worn[x.F] = 2; // a path over it: the way between the strips
    check(herd()?.[1] === x.F, `along a path a herd crosses it in crop: ${herd()}`);
    w.worn[x.F] = 0;
    x.fd.stage = 'stooks';
    sweep(st);
    check(w.shut[x.F] === 0, 'reaped, the field is open');
    const after = findRoute(w, x.a, x.b);
    check(after && after[1] === x.F, `reaped, the way crosses it still: ${after}`);
    check(herd()?.[1] === x.F, `reaped, a herd crosses it too: ${herd()}`);
  }
}

// a field that is a house's only way out is crossed in crop (no field closes a way: Kim, 29 Nov)
{
  const { w, st } = make(),
    f = st.farmsteads[0],
    H = f.house,
    fd = f.fields[0];
  // a neighbour no other farm tills and not the green (where the houses stand is the generator's: sim/carry)
  const others = new Set(st.farmsteads.filter((g) => g !== f).flatMap((g) => g.fields.map((q) => q.tile)));
  let k = -1;
  for (let d = 0; d < 6; d++) {
    const j = w.nb[H * 6 + d];
    if (j >= 0 && k < 0 && !others.has(j) && j !== st.villages[0].center) k = d;
  }
  const F = w.nb[H * 6 + k];
  for (let d = 0; d < 6; d++) {
    const j = w.nb[H * 6 + d];
    if (j >= 0 && j !== F) {
      w.water[j] = 1;
      w.dev[j] = 0;
    }
  }
  fd.tile = F;
  w.dev[F] = 1;
  for (const g of st.farmsteads) for (const q of g.fields) if (q !== fd) q.stage = 'stubble';
  fd.stage = 'sown';
  sweep(st);
  check(w.shut[F] === 1, `the house's only way out is marked standing in crop: ${w.shut[F]}`);
  check(through(w, F), 'and it is crossed');
}

// a meadow in grass: not marked where passage is free, marked standing where it is `ways`
for (const [rule, want] of [
  ['free', 0],
  ['ways', 1],
]) {
  const { w, st } = make({ passage: rule }),
    f = st.farmsteads[0];
  for (const g of st.farmsteads) for (const q of g.fields) q.stage = 'stubble';
  if (!f.meadows.length) {
    // the tiny farms are laid with fields only: a meadow on open ground two steps from the house
    let t = -1;
    for (let d = 0; d < 6 && t < 0; d++) {
      const j = w.nb[f.house * 6 + d],
        k = j >= 0 ? w.nb[j * 6 + d] : -1;
      if (k >= 0 && !w.dev[k] && through(w, k)) t = k;
    }
    w.dev[t] = 1;
    f.meadows.push({ id: 0, tile: t, stage: 'grass', inherent: 1, held: 0, mown: null });
  }
  const m = f.meadows[0];
  m.stage = 'grass';
  sweep(st);
  check(
    (w.shut[m.tile] === 1) === (want === 1),
    `passage ${rule}: a meadow in grass is ${want ? 'marked standing' : 'not marked'}: ${w.shut[m.tile]}`,
  );
  m.stage = 'mown';
  sweep(st);
  check(w.shut[m.tile] === 0, `passage ${rule}: a mown meadow is not marked`);
}

if (failed) {
  console.error(`passage: ${failed} failed`);
  process.exit(1);
}
console.log('passage ok');
