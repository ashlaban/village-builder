// Check the design's pages as Pages built them (docs/design-page.js on _site/design.html and _site/docs/design/*.html): the status bar
// hides rows by their first label, each section lists its subsections, and references become links that find their target.
// node tests/design-page.js [SITE]: SITE defaults to _site (the Pages build); not in a test tier, run by .github/workflows/pages.yml.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const site = process.argv[2] || '_site',
  base = 'https://example.org/vb/';
const script = fs.readFileSync(path.join(site, 'docs', 'design-page.js'), 'utf8'),
  index = fs.readFileSync(path.join(site, 'docs', 'design', 'index.json'), 'utf8');
// A page of the site with the script run as the browser would (its src known, its index fetched, no layout).
async function open(rel, hash = '') {
  const dom = new JSDOM(fs.readFileSync(path.join(site, rel), 'utf8'), {
    url: base + rel + hash,
    runScripts: 'outside-only',
  });
  const w = dom.window;
  w.fetch = async (url) => {
    assert.equal(String(url), base + 'docs/design/index.json');
    return { ok: true, json: async () => JSON.parse(index) };
  };
  w.Element.prototype.scrollIntoView = () => {};
  Object.defineProperty(w.document, 'currentScript', { value: { src: base + 'docs/design-page.js' } });
  w.eval(script);
  await w.designPage;
  return w;
}
const files = fs
  .readdirSync(path.join(site, 'docs', 'design'))
  .filter((f) => /^\d\d-.*\.html$/.test(f))
  .sort();
assert.equal(files.length, 16, 'sixteen section pages');
(async () => {
  for (const f of files)
    assert.match(
      fs.readFileSync(path.join(site, 'docs', 'design', f), 'utf8'),
      /design-page\.js/,
      f + ' loads the script',
    );
  assert.match(
    fs.readFileSync(path.join(site, 'design.html'), 'utf8'),
    /design-page\.js/,
    'design.html loads the script',
  );

  const work = files.find((f) => f.startsWith('07-')),
    w = await open('docs/design/' + work),
    doc = w.document;
  // 1. status at a glance
  const bar = doc.querySelector('.dp-bar');
  assert.ok(bar, 'a status bar');
  assert.ok(doc.querySelector('td .dp-decided'), 'Decided is coloured');
  const rows = [...doc.querySelectorAll('tbody tr[data-status]')];
  assert.ok(
    rows.some((tr) => tr.dataset.status !== 'Decided'),
    'rows of other labels',
  );
  [...bar.querySelectorAll('button')].find((b) => b.textContent === 'Decided only').click();
  assert.ok(
    rows.every((tr) => tr.hidden === (tr.dataset.status !== 'Decided')),
    'Decided only hides the rest',
  );
  [...bar.querySelectorAll('button')].find((b) => b.textContent === 'All').click();
  assert.ok(
    rows.every((tr) => !tr.hidden),
    'All shows every row',
  );
  // 2. contents
  const toc = doc.querySelector('h2 + .dp-toc');
  assert.ok(toc, 'contents under the section heading');
  const targets = [...toc.querySelectorAll('a')].map((a) => a.getAttribute('href').slice(1));
  assert.ok(targets.length >= 2 && targets.every((id) => doc.getElementById(id)), 'contents link to headings');
  // 3. references
  const refs = [...doc.querySelectorAll('a.dp-ref')];
  const levies = refs.find((a) => /09-[^#]*\.html#find=Outer%20levies$/.test(a.href));
  assert.ok(levies, '"section 9, Outer levies" links to section 9');
  const principle = refs.find(
    (a) => a.href === base + 'design.html#find=' + encodeURIComponent("Every act is a pawn's"),
  );
  assert.ok(principle, 'a principle links to the core');
  assert.ok(
    refs.some((a) => a.getAttribute('href').startsWith('#find=')),
    '"(Name, above)" links within the page',
  );
  // #find= finds its target on the page it opens
  const target = await open('docs/design/' + files.find((f) => f.startsWith('09-')), '#find=Outer%20levies');
  const found = target.document.querySelector('.dp-found');
  assert.ok(found && /Outer levies/.test(found.textContent), 'the section 9 page finds Outer levies');
  const core = await open('design.html', '#find=' + encodeURIComponent("Every act is a pawn's"));
  assert.ok(
    /Every act is a pawn/.test(core.document.querySelector('.dp-found')?.textContent || ''),
    'the core finds a principle',
  );
  console.log(
    `design pages: ${files.length + 1} pages, ${rows.length} status rows and ${refs.length} references on ${work}`,
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
