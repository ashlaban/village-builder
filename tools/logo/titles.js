// The game's title beside and over the logo (Kim, 4 Dec 2026): "Skärgård" in Grenze Gotisch (the page's heading font), red with a
// thick white border and a thin ink outline, its S larger. Transparent PNGs at twice their CSS size, drawn by Chromium (Playwright).
// usage: node tools/logo/titles.js [--out assets/logo]
//   reads OUT/skargard-1024.png (python3 tools/logo/icons.py); writes OUT/title-side.png (the logo, the title to its right) and
//   OUT/title-over.png (the title over the logo's lower half, its S just inside the hex). Fetches the font from Google Fonts.
require('../help.js')(__filename);
const fs = require('fs'),
  path = require('path');
const root = path.join(__dirname, '..', '..');
const { chromium } = require(path.join(root, 'node_modules', 'playwright'));
const i = process.argv.indexOf('--out'),
  out = path.resolve(i < 0 ? path.join(root, 'assets', 'logo') : process.argv[i + 1]);
const L = 'data:image/png;base64,' + fs.readFileSync(path.join(out, 'skargard-1024.png')).toString('base64');
const INK = '#1f2a26',
  RED = '#a8392b';
const IMG = 260,
  hexLeft = IMG * (0.5 - 0.96 * 0.5 * 0.866); // the hex's left side, as tools/logo/icons.py draws it
// One style for every title: an ink layer under a red one with a white border.
const word = (size, abs) => {
  const txt = '<span style="font-size:1.3em">S</span>kärgård',
    sw = Math.round(size * 0.136),
    base = `font-family:'Grenze Gotisch';font-size:${size}px;line-height:1;white-space:nowrap;paint-order:stroke fill;${abs || ''}`;
  return (
    `<div style="${abs ? 'position:absolute;inset:0' : 'position:relative;display:inline-block'}">` +
    `<div style="${base};color:${INK};-webkit-text-stroke:${sw + 6}px ${INK}">${txt}</div>` +
    `<div style="${base};${abs ? '' : 'position:absolute;left:0;top:0;'}color:${RED};-webkit-text-stroke:${sw}px #fff">${txt}</div></div>`
  );
};
const TITLES = {
  side: `<div style="display:flex;align-items:center;gap:28px"><img src="${L}" style="width:200px">${word(84)}</div>`,
  over: `<div style="position:relative;width:${IMG}px;height:${IMG}px"><img src="${L}" style="width:${IMG}px">${word(
    88,
    `position:absolute;left:${hexLeft + 14}px;top:60%;transform:translateY(-50%)`,
  )}</div>`,
};
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1200, height: 600 }, deviceScaleFactor: 2 });
  const head = `<link href="https://fonts.googleapis.com/css2?family=Grenze+Gotisch:wght@700&display=swap" rel="stylesheet">`;
  for (const [k, h] of Object.entries(TITLES)) {
    await p.setContent(
      `<html><head>${head}</head><body style="margin:0;background:transparent"><div id="w" style="display:inline-block;padding:24px 24px 24px 90px">${h}</div></body></html>`,
    );
    await p.evaluate(() => document.fonts.ready);
    if (!(await p.evaluate(() => document.fonts.check("700 20px 'Grenze Gotisch'"))))
      throw new Error('Grenze Gotisch did not load: the titles need the font from Google Fonts');
    const clip = await p.evaluate(() => {
      let l = 1e9,
        t = 1e9,
        r = 0,
        bt = 0;
      for (const e of document.querySelectorAll('#w *')) {
        const q = e.getBoundingClientRect();
        l = Math.min(l, q.left);
        t = Math.min(t, q.top);
        r = Math.max(r, q.right);
        bt = Math.max(bt, q.bottom);
      }
      return { x: l - 16, y: t - 16, width: r - l + 32, height: bt - t + 32 };
    });
    await p.screenshot({ path: path.join(out, `title-${k}.png`), omitBackground: true, clip });
  }
  await b.close();
  console.log(`title-side.png and title-over.png -> ${out}`);
})();
