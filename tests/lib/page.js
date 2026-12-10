// The page as its tests and tools load it (VB-449): built from src/ at each call (node build.js --stdout, under half a second), never
// read from an index.html on disk, so a run tests the sources as they are and no built file has to be kept beside them.
const { execFileSync } = require('child_process'),
  path = require('path');
// The new interface (page/ui2) is what the page's tests and tools drive; `{ ui2: false }` asks for the old one while it is still built.
const built = () =>
  execFileSync('node', [path.join(__dirname, '..', '..', 'build.js'), '--stdout'], {
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  });
const builtPage = ({ ui2 = true } = {}) =>
  ui2 ? built() : built().replace('<script>', '<script>window.VB_CLASSIC = true;</script>\n<script>');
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
// The old interface, for the tests and tools not yet moved to the new one (removing the old interface, step 1): each calls this, so
// `grep -rn classicPage tests tools` lists what is left to move.
const classicPage = () => builtPage({ ui2: false });
module.exports = { builtPage, classicPage, setPace, pause, mainMenu, dismissLife };
