// The page as its tests and tools load it (VB-449): built from src/ at each call (node build.js --stdout, under half a second), never
// read from an index.html on disk, so a run tests the sources as they are and no built file has to be kept beside them.
const { execFileSync } = require('child_process'),
  path = require('path');
// The new interface (page/ui2) is what the page's tests and tools drive (the old one's last tests moved or went, Kim 11 Dec 2026).
const built = () =>
  execFileSync('node', [path.join(__dirname, '..', '..', 'build.js'), '--stdout'], {
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  });
const builtPage = () => built();
// The new interface's pace (page/ui2): the button of pace v is pressed only when the game is not at it already (Pause pressed while
// paused goes on). Pressed in the page, as its tests pressed the old bar's: the corner shows only while a game is played.
// The pressed state is drawn by the game's frame (page/ui2 u2Frame; a test may cap its rate at 12 a second), so it is read a quarter
// second on, as a player would see it.
const setPace = (page, v) =>
  page.evaluate(async (v) => {
    const b = document.querySelector(`#u2Paces [data-u2speed="${v}"]`);
    if (!b) throw new Error(`no pace ${v}`);
    await new Promise((r) => setTimeout(r, 250));
    if (b.getAttribute('aria-pressed') !== 'true') b.click();
  }, v);
const pause = (page) => setPace(page, 0);
// The line's life-event cards (page/ui2life) lie over the whole page and pause the game until dismissed, as a player would; a test that
// reaches past them dismisses each first (Extended checks, 10 Dec: a card born of the run covered the menu in browser-saves).
const dismissLife = (page) =>
  page.evaluate(() => {
    for (let i = 0; i < 20; i++) {
      const el = document.getElementById('u2Life'),
        b = el && !el.hidden && el.querySelector('[data-life-dismiss]');
      if (!b) return i;
      b.click();
    }
    return 20;
  });
const mainMenu = async (page) => {
  await dismissLife(page);
  return page.click('#u2Menu');
};
// The page's own files (the title picture, the logo) as a browser on the served site would load them: the tests serve the page from
// https://village.test/, where nothing else exists, so each file under assets/ is read from the repository (Extended checks red since
// 15 Dec: the start screen's title-over.png failed to load and every test that counts page errors failed).
const fs = require('fs');
// version.json, which the page asks for its newest build (page/update), says nothing new, unless a test routes its own after this.
const routeAssets = async (page) => {
  await page.route('https://village.test/version.json*', (r) => r.fulfill({ json: {} }));
  return page.route('https://village.test/assets/**', (r) => {
    const rel = decodeURIComponent(new URL(r.request().url()).pathname).slice(1),
      file = path.join(__dirname, '..', '..', rel);
    if (!rel.startsWith('assets/') || rel.includes('..') || !fs.existsSync(file))
      return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ path: file });
  });
};
// The map dragged, as a player would, until the panel `sel` stands clear of the bars, its foot first: no panel moves the map itself (Kim,
// 30 Dec 2026). `pan(dx, dy)` moves the map by px of the screen, in the page.
const PAN = '(dx, dy) => { stopIntro(); vel.x = vel.y = 0; cam.x -= dx / cam.z; cam.y -= dy / cam.z; }';
const dragTo = async (page, sel, pan) => {
  await page.waitForSelector(sel);
  await page.waitForTimeout(400); // unfolded, and the plan strip aside if it must
  const [dx, dy] = await page.evaluate((s) => {
    const b = document.querySelector(s).getBoundingClientRect(),
      strip = document.getElementById('u2Ahead'),
      foot = (strip.hidden ? innerHeight - 70 : strip.getBoundingClientRect().top) - 12,
      up = Math.max(0, 77 - b.top);
    return [
      b.left < 8 ? 8 - b.left : Math.min(0, innerWidth - 8 - b.right),
      b.bottom + up > foot ? foot - b.bottom : up,
    ];
  }, sel);
  await pan(dx, dy);
  await page.waitForTimeout(200);
};
module.exports = { builtPage, setPace, pause, mainMenu, dismissLife, routeAssets, dragTo, PAN };
