// @sys page/away: a touch that is the phone's, not the game's: a swipe along the foot of the screen, or one under way as the page is left
// ======== away ========
// Kim, 1 Jan 2027, on the iPhone: "stop the interface from taking input when the user is switching app". The swipe to another app begins at
// the foot of the screen, and the page hears its first tenths of a second (two in Kim's report went 113 and 115 px) before the phone takes
// it. So a finger that comes down in that strip, which the phone itself tells the height of, can tap but not drag; and a touch under way as
// the page is left is over, as if the phone had taken it. What a taken touch had begun is put back by what it was on (pointercancel).
/** @type {Map<number, {on: EventTarget, e: PointerEvent, low: boolean}>} */
const touches = new Map(); // the fingers down: what each came down on, its latest event, and whether it began in the strip
const footStrip = () => parseFloat(getComputedStyle(document.documentElement).paddingBottom) || 0; // the safe area (styles/panels)
function touchTaken(id) {
  const T = touches.get(id);
  touches.delete(id);
  if (!T) return;
  const { clientX, clientY, pointerType, isPrimary } = T.e;
  const on = T.on instanceof Element && T.on.isConnected ? T.on : document.body;
  on.dispatchEvent(
    new PointerEvent('pointercancel', { bubbles: true, pointerId: id, pointerType, isPrimary, clientX, clientY }),
  );
}
window.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType !== 'touch') return;
    for (const T of touches.values()) T.low = false; // two fingers are a pinch, wherever they began
    touches.set(e.pointerId, { on: e.target, e, low: !touches.size && e.clientY >= stageBox().bottom - footStrip() });
  },
  true,
);
window.addEventListener(
  'pointermove',
  (e) => {
    const T = touches.get(e.pointerId);
    if (!T) return;
    if (T.low) e.stopImmediatePropagation();
    else T.e = e;
  },
  true,
);
window.addEventListener(
  'pointerup',
  (e) => {
    const T = touches.get(e.pointerId);
    if (T && T.low && Math.hypot(e.clientX - T.e.clientX, e.clientY - T.e.clientY) >= TAP_PX) {
      e.stopImmediatePropagation();
      touchTaken(e.pointerId);
    } else touches.delete(e.pointerId);
  },
  true,
);
window.addEventListener('pointercancel', (e) => touches.delete(e.pointerId), true);
function pageLeft() {
  clearTimeout(tapTimer); // no button is pressed by us behind another app (page/taps)
  for (const id of [...touches.keys()]) touchTaken(id);
}
document.addEventListener('visibilitychange', () => document.hidden && pageLeft());
window.addEventListener('pagehide', pageLeft);
window.addEventListener('blur', pageLeft);
