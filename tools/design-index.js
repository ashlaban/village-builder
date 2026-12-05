// The design's index for the site (Kim, 4 Dec 2026: the design pages decorated): docs/design/index.json, read by docs/design-page.js to
// turn references in the text ("section 7, The day's work", a principle's name) into links. Made by the Pages build, not committed:
// node tools/design-index.js [OUT]. Each part of the design (design.md, docs/design/NN-*.md) gives its page, its section's number and
// title, its headings, and the names its tables' rows start with; the principles are the bold names of section 1's list.
const fs = require('fs'),
  path = require('path');
const root = path.join(__dirname, '..'),
  dir = path.join(root, 'docs', 'design');
const out = process.argv[2] || path.join(dir, 'index.json');
// A heading or a row's name as a reference cites it: no leading number, no note in brackets at its end.
const bare = (t) =>
  t
    .replace(/[`*_]/g, '')
    .replace(/^\d+(\.\d+)*\.?\s+/, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
function part(file, page) {
  const lines = fs.readFileSync(file, 'utf8').split('\n'),
    heads = [],
    rows = [];
  let n = null,
    title = null,
    fence = false;
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (fence) continue;
    const h = l.match(/^(#{2,4}) (.+?)\s*$/);
    if (h) {
      const m = h[2].match(/^(\d+)\. (.+)$/);
      if (h[1] === '##' && m && n === null) [n, title] = [+m[1], m[2]];
      heads.push(bare(h[2]));
      continue;
    }
    const r = l.match(/^\|\s*([^|]+?)\s*\|/);
    if (r && !/^[-: ]+$/.test(r[1]) && !/^(Aspect|Label|v0\.3|Old)$/.test(r[1])) rows.push(bare(r[1]));
  }
  return { page, n, title, heads: [...new Set(heads)], rows: [...new Set(rows)] };
}
const files = fs
  .readdirSync(dir)
  .filter((f) => /^\d\d-.*\.md$/.test(f))
  .sort();
const parts = [part(path.join(root, 'design.md'), 'design.html')].concat(
  files.map((f) => part(path.join(dir, f), 'docs/design/' + f.replace(/\.md$/, '.html'))),
);
// section 1's own number is the core's; the core holds section 1 among its headings
parts[0].n = 1;
parts[0].title = 'Vision and scope';
const core = fs.readFileSync(path.join(root, 'design.md'), 'utf8'),
  list = core.split('### Principles for decisions')[1].split('\n## ')[0];
const principles = [...list.matchAll(/^- \*\*(.+?)\*\*/gm)]
  .map((m) => m[1].replace(/\.$/, ''))
  .filter((p) => p !== 'References');
fs.writeFileSync(out, JSON.stringify({ parts, principles }) + '\n');
console.log(`design index: ${parts.length} parts, ${principles.length} principles -> ${path.relative(root, out)}`);
