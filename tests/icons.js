// @suite fast
// The icons (the icon review, 12 Dec 2026) and their registry, tools/icons-page.js: every job kind shows its own icon, none falling back to
// the hoe but the hoeing; every icon has a stencil, so the Mural theme never shows a line drawing; a good of the simulation, by its own
// name (a subtype, a larder kind), draws an icon of its own, not the blank tile; the trait icons are drawn once; the registry page renders
// every family, marks the icons drawn ahead and names the kinds under their icon.
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { read, registry, render, PLANNED } = require('../tools/icons-page.js');
const VB = require('../src/load.js');
const I = read();
const K = VB.sim.KINDS;

const onHoe = Object.keys(K).filter((k) => {
  const icon = I.KIND_ICON[k];
  return !icon || !(I.ACT_PATHS[icon] || I.GOOD_PATHS[icon]);
});
assert.deepStrictEqual(onHoe, [], `job kinds with no icon of their own (the hoe shows): ${onHoe.join(' ')}`);

const kinds = Object.fromEntries(Object.keys(K).map((k) => [k, K[k].name || k]));
const fams = registry(I, kinds);
const noStencil = fams.flatMap((f) => f.icons.filter((x) => !x.stencil).map((x) => `${f.title}:${x.name}`));
assert.deepStrictEqual(noStencil, [], `icons with no stencil: ${noStencil.join(' ')}`);

const tile = I.goodIcon('tile');
const blank = [...VB['sim/goods'].GOODS.keys()].filter((g) => I.goodIcon(g) === tile);
assert.deepStrictEqual(blank, [], `goods drawn as the blank tile: ${blank.join(' ')}`);
for (const k of ['salt herring', 'dried fish', 'salt meat', 'smoked meat'])
  assert.notStrictEqual(I.goodIcon(k), tile, k);

// a thing the kinds need or give (the guide, the recipes) draws an icon, and one that is a good draws that good's
const { THINGS } = VB['sim/kinds'];
const bare = Object.keys(THINGS).filter((t) => I.thingIcon(t) === tile);
assert.deepStrictEqual(bare, [], `things drawn as the blank tile: ${bare.join(', ')}`);
const other = Object.keys(THINGS).filter((t) => THINGS[t].good && I.thingIcon(t) !== I.goodIcon(THINGS[t].good));
assert.deepStrictEqual(other, [], `things drawn as another good than their own: ${other.join(', ')}`);

// an act's name the acts do not draw shows the good's icon
assert.strictEqual(I.actIcon('timber'), I.goodIcon('timber'));
assert.strictEqual(I.actIcon('no such icon'), I.actIcon('hoe'));

// the pawn panel draws no traits of its own
assert.ok(!/FACE_GLYPH|faceGlyph/.test(fs.readFileSync(path.join(__dirname, '../src/page/ui2pawn.js'), 'utf8')));

// a planned icon is one no job kind shows yet, and is drawn
const all = fams.flatMap((f) => f.icons);
for (const n of PLANNED) {
  const x = all.find((i) => i.name === n);
  assert.ok(x, `planned icon ${n} is drawn`);
  assert.deepStrictEqual(x.kinds, [], `planned icon ${n} is shown by ${x.kinds.join(', ')}: take it off the list`);
}
const html = render(fams, '2026-12-12');
for (const f of fams) assert.ok(html.includes(f.title.replace(/&/g, '&amp;')), f.title);
assert.ok(html.includes('class="cell planned"') && html.includes('Go hunting'));
console.log(
  `icons: ${all.length} icons, ${PLANNED.size} planned, every job kind and good drawn, every icon with its stencil`,
);
