// @sys page/update: the notice of a new version: the page asks the site which build is out, and a tap saves the game and loads that build
// ======== a new version (Kim, 1 Jan 2027) ========
// A game opened from a phone's home screen has no reload button, and goes on in the build it was opened with. The site keeps the build it
// serves in version.json beside the page (build.js); the page reads it a moment after it opens, each time it is come back to, and now and
// then while it is looked at. Main is published many times a day, so the notice, once closed, is quiet for hours, whatever comes out.
// A tap fetches the new page past the browser's own copy (the site lets it keep one for ten minutes), saves the game to the auto slot,
// and loads the page anew, which goes on in that game, paused (page/saves reopen). Nothing is left before the game is saved.
const UPDATE_FIRST = 4000, // ms after the page opens
  UPDATE_EVERY = 15 * 60e3, // ms between two looks while the page is in front
  UPDATE_QUIET = 4 * 3600e3, // ms without a notice after it was closed
  UPDATE_WAIT = 90e3; // ms the new page may take to come
let updateQuiet = 0, // Date.now() until which nothing is said
  updating = false;
const sayUpdate = (title, words) => {
  $('updateTitle').textContent = title;
  $('updateWords').textContent = words;
  $('updateWords').hidden = !words;
};
// Work an update would lose: a land in the editor, or a game on one painted by hand, neither of which can be saved yet
const losesWork = () => !$('editor').hidden || !!edLeft || (unsaved && !demo);
const playing = () => !!st && !demo;
// In the game the notice stands over the dock and the buttons at the foot, however tall they are: at the foot of the free middle (page/ui2)
let updateSeat = null;
function seatUpdate() {
  const r = u2 && u2.mid.getBoundingClientRect();
  $('updateNote').style.bottom = r && r.width ? `${Math.round(stageBox().height - r.bottom + 6)}px` : '';
}
async function lookForUpdate() {
  if (updating || document.visibilityState === 'hidden' || Date.now() < updateQuiet || losesWork()) return;
  let out;
  try {
    const r = await fetch(`version.json?${Date.now()}`, { cache: 'no-store' });
    out = r.ok ? await r.json() : null;
  } catch (e) {
    return; // no network: another time
  }
  if (!out || !out.build || out.build === BUILD || updating) return;
  const kept = !Array.isArray(out.reads) || out.reads.includes(VB['sim/saves'].FORMAT);
  sayUpdate('New version, tap to update', kept || !playing() ? '' : 'The game open now cannot go on in it.');
  $('updateNote').hidden = false;
  if (!updateSeat && u2 && typeof ResizeObserver === 'function')
    (updateSeat = new ResizeObserver(seatUpdate)).observe(u2.mid);
  seatUpdate();
}
async function update() {
  if (updating) return;
  if (building || skipping) return sayUpdate('New version, tap to update', 'Wait until the game is ready.');
  if (losesWork())
    return sayUpdate('New version, tap to update', 'What is open now cannot be saved and would be lost.');
  updating = true;
  sayUpdate('Updating…', '');
  const pace = speed;
  let failed = 'The new version could not be fetched. Tap to try again.';
  try {
    const here = location.pathname + location.search,
      r = await fetch(here, { cache: 'reload', signal: AbortSignal.timeout(UPDATE_WAIT) }),
      page = r.ok ? await r.text() : '';
    if (!page.includes("const BUILD = '") || page.includes(`const BUILD = '${BUILD}'`)) throw new Error('not out yet');
    failed = 'The game could not be saved, so nothing was changed. Tap to try again.';
    if (building || skipping || losesWork()) throw new Error('the game changed meanwhile');
    if (playing()) {
      setSpeed(0);
      settleStep();
      await autoRound; // a save under way, of a moment before
      autoOf = st;
      autoAt = st.t;
      touched = false;
      if (!(await storeSave('auto'))) throw new Error('no save was made');
    }
    leaveFor(playing());
    history.replaceState(null, '', here); // a #hash would raise its own game
    location.reload();
  } catch (e) {
    console.warn('The update failed', e);
    autoAt = -1;
    if (playing() && pace !== speed) setSpeed(pace);
    sayUpdate('New version, tap to update', failed);
    updating = false;
  }
}
$('updateGo').addEventListener('click', update);
$('updateClose').addEventListener('click', () => {
  if (updating) return;
  updateQuiet = Date.now() + UPDATE_QUIET;
  $('updateNote').hidden = true;
});
if (/^http/.test(location.protocol)) {
  setTimeout(lookForUpdate, UPDATE_FIRST);
  setInterval(lookForUpdate, UPDATE_EVERY);
  document.addEventListener('visibilitychange', lookForUpdate);
}
