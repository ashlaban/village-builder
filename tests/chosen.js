// @suite fast
// Green says only that something is good (Kim, 2 Jan 2027): what is chosen, pressed or the main act is ink (--accent, src/styles/panels.css).
// No rule of the stylesheets gives a pressed, selected or checked thing, or a main act, a green ground, line or word.
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const src = path.join(__dirname, '..', 'src'),
  files = ['ui2.css', ...fs.readdirSync(path.join(src, 'styles')).map((f) => 'styles/' + f)];
const CHOSEN = /\[aria-(pressed|selected|checked)='true'\]|:checked|\.primary|\.sel\b|\.u2-(tgo|dgo|oyes|lifeok)\b/;
// A green by eye: its green well over its red and its blue
function green(hex) {
  const h = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex,
    [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return g - r > 12 && g - b > 10;
}
const isGreen = (words) =>
  /var\(--(pine|good)\)/.test(words) || [...words.matchAll(/#([0-9a-f]{3,8})\b/gi)].some((m) => green(m[1]));
assert(isGreen('background: var(--pine)') && isGreen('#8bb277') && isGreen('#dcebd9'), 'greens are known');
assert(!isGreen('#1f2a26') && !isGreen('#f7f0df') && !isGreen('#c08a1e'), 'ink, paper and gold are not green');
const bad = [];
for (const f of files) {
  const css = fs.readFileSync(path.join(src, f), 'utf8').replace(/\/\*[^]*?\*\//g, '');
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (sel.split(',').some((s) => CHOSEN.test(s)) && isGreen(body))
      bad.push(`${f}: ${sel.trim().replace(/\s+/g, ' ')}`);
}
assert.deepStrictEqual(bad, [], 'chosen or the main act, and green');
// An open chip with a verdict is ink too, its colour kept in its words alone (Kim, 2 Jan 2027)
const ui2 = fs.readFileSync(path.join(src, 'ui2.css'), 'utf8');
assert(!/\.u2-fact\[aria-pressed='true'\]:not\([^)]*\.v\d/.test(ui2), 'no open chip is left out of the ink');
assert.match(
  ui2,
  /> \.u2-fact\[aria-pressed='true'\] \{\s*background: var\(--ink2\);/,
  'the open chip of a bar is ink',
);
const panels = fs.readFileSync(path.join(src, 'styles/panels.css'), 'utf8');
assert.match(panels, /--accent: var\(--ink2\);/, 'the accent is ink');
console.log('chosen: ink, never green');
