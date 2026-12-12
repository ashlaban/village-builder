// The icon registry: writes docs/icons.html, every icon the interface draws, from the page's own icon files (src/page/icons.js,
// kindicons.js, goodicons.js, cardicons.js), each in both sets side by side: the line drawing (the Glass theme) and the stencil (Mural).
// Under an act's icon, the job kinds that show it (KIND_ICON, sim/kinds); a drawing made ahead of its system is marked planned; one with
// no stencil is marked, as Mural shows its line drawing. Linked from the main menu. The Pages workflow runs it before its Jekyll step; the
// page is derived and never committed (as the roadmap is not).
// Usage: node tools/icons-page.js [--out FILE] [--json]
//   --out FILE  the page to write (default docs/icons.html)
//   --json      print the registry the page is drawn from (names, families, kinds, marks), and write nothing
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path'),
  vm = require('vm');
const root = path.join(__dirname, '..');

// The icons drawn ahead of the systems that will show them (the icon review, 12 Dec 2026): the mine, the smith, the merchant, the
// skipper, seals, the church, towns, the estate, the Decisions to come, the beasts beyond the herd, the crafts, the weather. A name leaves
// this list when the game first shows it.
const PLANNED = new Set(
  (
    'church manor townhouses marketcross guild jetty charcoal pick tongs scales sled net anchor ' +
    'broom horseshoe seal oil tithe rent lease torp wedmove endow refuse pig goat horse ox hen rain storm ice skuta rowboat'
  ).split(' '),
);

// (a tile is .cell: .c is the stencil's cut)
// The page's icon files, run as the page runs them (one closure, in src/page.json's order), less the lines that touch the document.
function read(dir = root) {
  const src = (f) =>
    fs
      .readFileSync(path.join(dir, 'src/page', f), 'utf8')
      .split('\n')
      .slice(1)
      .join('\n');
  const code =
    ['icons.js', 'kindicons.js', 'goodicons.js', 'cardicons.js']
      .map(src)
      .join('\n')
      .replace(/^for \(const b of document[^\n]*\n/gm, '') +
    '\n;this.out = { ICON, ACT_PATHS, GOOD_PATHS, TRAIT_PATHS, BOND_PATHS, STATE_PATHS, KIND_ICON, actIcon, goodIcon, traitIcon, ' +
    'bondIcon, stateIcon, seasonIcon };';
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.out;
}

// The registry: families of icons, each a list of {name, svg, stencil, planned, kinds}.
function registry(I, kinds = {}) {
  const byIcon = {};
  for (const k of Object.keys(kinds)) {
    const icon = I.KIND_ICON[k] || 'hoe';
    (byIcon[icon] = byIcon[icon] || []).push(kinds[k] || k);
  }
  // a kind is listed under the icon it shows: an act's, or a good's where the acts draw none (actIcon)
  const entry = (name, svg, kind) => ({
    name,
    svg,
    stencil: svg.includes('data-set="stencil"'),
    planned: PLANNED.has(name),
    kinds: kind === 'act' || (kind === 'good' && !I.ACT_PATHS[name]) ? byIcon[name] || [] : [],
  });
  const seasons = ['spring', 'summer', 'autumn', 'winter'];
  return [
    {
      title: 'Interface',
      note: 'the top bar, the corners, the lenses, the panels',
      icons: Object.keys(I.ICON).map((k) => entry(k, I.ICON[k])),
    },
    {
      title: 'Acts, tools and places',
      note: 'the act ring, the plan strip and the job kinds; under each, the kinds that show it',
      icons: Object.keys(I.ACT_PATHS).map((k) => entry(k, I.actIcon(k), 'act')),
    },
    {
      title: 'Goods, measures and marks',
      note: 'the stores, the alerts, the chips; a job that gives a good shows the good',
      icons: Object.keys(I.GOOD_PATHS).map((k) => entry(k, I.goodIcon(k), 'good')),
    },
    {
      title: 'Traits',
      note: 'on the cards and the pawn panel',
      icons: Object.keys(I.TRAIT_PATHS).map((k) => entry(k, I.traitIcon(k))),
    },
    {
      title: 'Bonds, family states and seasons',
      note: 'what one person is to another; a life in its family; the year',
      icons: [
        ...Object.keys(I.BOND_PATHS).map((k) => entry(k, I.bondIcon(k))),
        ...Object.keys(I.STATE_PATHS).map((k) => entry(k, I.stateIcon(k))),
        ...seasons.map((k, i) => entry(k, I.seasonIcon(i))),
      ],
    },
  ];
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CSS = `body{font:14px system-ui,sans-serif;background:#f4efe4;color:#2b2722;margin:0 auto;padding:16px;max-width:1100px}
h1{font-size:22px;margin:0 0 4px}p.lead{margin:0 0 12px;color:#665;line-height:1.4}h2{font-size:16px;margin:18px 0 6px;border-bottom:1px solid #cbbf9f}
h2 small{font-weight:400;color:#776}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:6px}
.cell{background:#fffaf0;border:1px solid #e2d8c0;border-radius:6px;padding:6px 3px;text-align:center}
.cell.planned{border-style:dashed;border-color:#8a9}.pair{display:flex;justify-content:center;gap:5px}
.pair span{display:inline-flex;width:36px;height:36px;align-items:center;justify-content:center;border-radius:5px}
.ln{background:#fff;color:#28323a;border:1px solid #dde}.st{background:#e9dcc0;color:#8a3b1e;--ico-bg:#e9dcc0}
.ico{width:28px;height:28px}.ln [data-set=stencil]{display:none}.st .ico:has(>[data-set=stencil])>[data-set=line]{display:none}
[data-set=stencil]>*{fill:currentColor;stroke:var(--ico-bg);stroke-width:.7;stroke-linejoin:round}
[data-set=stencil]>.l{fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round}
[data-set=stencil]>.c{fill:none;stroke:var(--ico-bg);stroke-width:1.5;stroke-linecap:round}
b{display:block;font-size:12px;margin-top:3px;word-break:break-word}i{display:block;font-size:10.5px;color:#776;font-style:normal;line-height:1.2}
i.tag{color:#2e7d5b}i.ns{color:#a04000}.filter{margin:0 0 8px;padding:6px 8px;width:100%;max-width:320px;font:inherit;box-sizing:border-box}`;

function render(fams, made) {
  const n = fams.reduce((a, f) => a + f.icons.length, 0),
    planned = fams.reduce((a, f) => a + f.icons.filter((x) => x.planned).length, 0);
  const cell = (x) =>
    `<div class="cell${x.planned ? ' planned' : ''}" data-q="${esc([x.name, ...x.kinds].join(' ').toLowerCase())}">` +
    `<div class="pair"><span class="ln">${x.svg}</span><span class="st">${x.svg}</span></div><b>${esc(x.name)}</b>` +
    (x.planned ? '<i class="tag">planned</i>' : '') +
    (x.stencil ? '' : '<i class="ns">no stencil</i>') +
    (x.kinds.length
      ? `<i title="${esc(x.kinds.join(', '))}">${esc(x.kinds.slice(0, 3).join(', '))}${x.kinds.length > 3 ? ` +${x.kinds.length - 3}` : ''}</i>`
      : '') +
    '</div>';
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>Skärgård: icons</title><style>${CSS}</style></head><body><h1>Icons</h1>` +
    `<p class="lead">Every icon the interface draws: ${n}, of which ${planned} are drawn ahead for systems still to come (dashed). ` +
    'Each tile shows the line drawing (the Glass theme) and the stencil (Mural). Under an act or a good, the job kinds that show it. ' +
    `Made ${esc(made)} from src/page by tools/icons-page.js.</p>` +
    '<input class="filter" type="search" placeholder="Find an icon or a job kind" aria-label="Find an icon or a job kind">' +
    fams
      .map(
        (f) =>
          `<h2>${esc(f.title)} <small>${esc(f.note)}</small></h2><div class="g">${f.icons.map(cell).join('')}</div>`,
      )
      .join('') +
    '<script>document.querySelector(".filter").addEventListener("input",(e)=>{const q=e.target.value.trim().toLowerCase();' +
    'for(const c of document.querySelectorAll(".cell"))c.hidden=!!q&&!c.dataset.q.includes(q);});</script></body></html>'
  );
}

module.exports = { read, registry, render, PLANNED };
if (require.main === module) {
  const args = process.argv.slice(2),
    opt = (k, d) => {
      const i = args.indexOf('--' + k);
      return i >= 0 ? args[i + 1] : d;
    };
  const K = require(path.join(root, 'src/load.js')).sim.KINDS,
    kinds = Object.fromEntries(Object.keys(K).map((k) => [k, K[k].name || k]));
  const fams = registry(read(), kinds);
  if (args.includes('--json'))
    console.log(
      JSON.stringify(
        fams.map((f) => ({ ...f, icons: f.icons.map(({ svg, ...x }) => x) })),
        null,
        1,
      ),
    );
  else {
    const out = opt('out', path.join(root, 'docs/icons.html'));
    fs.writeFileSync(out, render(fams, new Date().toISOString().slice(0, 10)));
    console.log(`icons-page: ${out}`);
  }
}
