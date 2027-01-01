// @sys page/taps: a finger's taps: a button pressed whose click the browser never told is pressed all the same, and the latest taps for the report
// ======== taps ========
// Kim, 30 Dec 2026, on the iPhone: "i can't interact with the highlighted part of the interface", the buttons in the upper part of the
// screen, while those lower down worked. No cause found in the page, and Chromium taps them all. So two things: a finger that comes down
// on a button and is lifted off it again presses it, whether or not the browser makes a click of it; and what became of the latest taps
// is told in the performance report (page/perf), which says whether the page heard of them at all.
const TAP_WAIT = 350, // ms the browser has to tell the click itself; a phone's takes a few frames
  TAP_LONG = 500, // ms: a longer press is no tap
  TAP_STRAY = 16, // px a finger may slide on a plain button and still press it (10 px on the portrait: no click; Kim's report of 1 Jan 2027)
  TAP_AFTER = 1000, // ms: the browser's own click coming after ours is the same tap
  TAP_LOG = 25;
/**
 * @typedef {{at: number, x: number, y: number, on: string, top: string, view: string, button: HTMLElement | null, far: number,
 *   end: string, up: number, click: string}} Tap
 */
/** @type {Tap[]} */
const taps = [];
/** @type {Tap | null} */
let tapNow = null, // the finger down, or lifted and its click awaited
  tapMade = null; // the last one pressed by us
let tapTimer = 0;
// where the browser has the page: off 0,0 or a zoom of 1, what is drawn and what is tapped may lie apart
const tapView = () => {
  const v = window.visualViewport;
  return `${Math.round(scrollX)},${Math.round(scrollY)}${v ? ` ${Math.round(v.offsetLeft)},${Math.round(v.offsetTop)} x${v.scale.toFixed(2)}` : ''}`;
};
const tapInside = (b, e) => {
  const r = b.getBoundingClientRect();
  return b.isConnected && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
};
window.addEventListener(
  'pointerdown',
  (e) => {
    clearTimeout(tapTimer);
    tapMade = null;
    if (e.pointerType !== 'touch' || !e.isPrimary) return void (tapNow = null);
    const t = e.target instanceof Element ? e.target : null,
      b = t && t.closest('button');
    tapNow = {
      at: performance.now(),
      x: Math.round(e.clientX),
      y: Math.round(e.clientY),
      on: tapName(t),
      top: tapName(document.elementFromPoint(e.clientX, e.clientY)),
      view: tapView(),
      button: b && !t.closest('.u2-pull') ? b : null, // a number pulled up and down has its own tap (page/ui2place)
      far: 0,
      end: '',
      up: 0,
      click: '',
    };
    taps.push(tapNow);
    if (taps.length > TAP_LOG) taps.shift();
  },
  true,
);
window.addEventListener(
  'pointermove',
  (e) => {
    if (tapNow && !tapNow.end && e.isPrimary)
      tapNow.far = Math.max(tapNow.far, Math.hypot(e.clientX - tapNow.x, e.clientY - tapNow.y));
  },
  true,
);
for (const end of ['pointerup', 'pointercancel'])
  window.addEventListener(
    end,
    (e) => {
      const T = tapNow;
      if (!T || T.end || !(/** @type {PointerEvent} */ (e).isPrimary)) return;
      T.end = end === 'pointerup' ? 'lifted' : 'taken by the browser';
      T.up = performance.now();
      if (
        end === 'pointerup' &&
        T.button &&
        T.far < (plainButton(T.button) ? TAP_STRAY : TAP_PX) &&
        T.up - T.at < TAP_LONG &&
        tapInside(T.button, e)
      )
        tapTimer = window.setTimeout(tapMake, TAP_WAIT, T);
    },
    true,
  );
// The browser told its click: now, or to page/speed, which answers it when a long step is done
function tapHeard() {
  if (!tapNow || !tapNow.end) return;
  tapNow.click = `after ${Math.round(performance.now() - tapNow.up)} ms`;
  tapNow = null;
}
// The browser told no click of it: the button is pressed by us
function tapMake(T) {
  if (T !== tapNow || T.click || !T.button.isConnected) return;
  tapNow = null;
  tapMade = T;
  T.click = 'made by the page';
  pressButton(T.button);
}
window.addEventListener(
  'click',
  (e) => {
    if (!e.isTrusted) return;
    const now = performance.now();
    if (tapMade && now - tapMade.up < TAP_WAIT + TAP_AFTER) {
      // the same tap, told late: it has been answered
      tapMade.click += `, the browser's after ${Math.round(now - tapMade.up)} ms`;
      tapMade = null;
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    tapHeard();
  },
  true,
);
// The latest taps, the newest first, as the report's table
function tapsReport() {
  const now = performance.now();
  return table(
    [
      's ago',
      'x, y',
      'on',
      'what lies there',
      'far px',
      'finger',
      'held ms',
      'click',
      'page scrolled, view offset, zoom',
    ],
    [...taps]
      .reverse()
      .map((T) =>
        row(
          ((now - T.at) / 1000).toFixed(1),
          `${T.x}, ${T.y}`,
          T.on.slice(0, 40).replace(/[|\n]/g, '/'),
          T.top === T.on ? 'the same' : T.top.slice(0, 40).replace(/[|\n]/g, '/'),
          Math.round(T.far),
          T.end || 'down',
          T.end ? Math.round(T.up - T.at) : '',
          T.click || 'none',
          T.view,
        ),
      ),
  );
}
