// @sys page/ui2kit: the new interface's shared kit: formatters, the fact chips and their words, verdict colours, the redraw rule, a field's name
// ======== the new interface's kit: formatters every surface shares ========
// One place for how the interface says a number and its unit, so that every surface says it the same way. Pure functions of their
// arguments (and Sim's constants): no page state, no DOM. Typed with JSDoc so that the file can become a TypeScript module as it is.
// Units (Kim): every day the interface speaks of is a game day, so it says "days"; real days matter only in tuning and grounding.
// A unit is said long ("3 days"), short ("3d") or as the theme's small grey icon after the number (Kim: units are icons).

/** @typedef {'long' | 'short' | 'icon'} UnitStyle How a unit is said: long "3 days", "5 hours"; short "3d", "5h"; icon: the number and the theme's icon. */

/**
 * A count and its noun: plural(1, 'load') is "1 load", plural(3, 'load') "3 loads", plural(2, 'person', 'people') "2 people".
 * @param {number | string} n
 * @param {string} one
 * @param {string} [many]
 * @returns {string}
 */
function plural(n, one, many = `${one}s`) {
  return `${n} ${Number(n) === 1 ? one : many}`;
}

/**
 * The first letter a capital: cap('barley') is "Barley".
 * @param {string} t
 * @returns {string}
 */
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/**
 * A unit as the theme's small grey icon after a number, its word for a screen reader.
 * @param {string} icon an actIcon key ('day', 'clock')
 * @param {string} name the unit's word, the icon's title
 * @returns {string} HTML
 */
const unitIcon = (icon, name) => `<i class="u2-unit" title="${name}">${actIcon(icon)}</i>`;

/**
 * A number of days: fmtDays(3) is "3 days", fmtDays(3, 'short') "3d", fmtDays(3, 'icon') "3" and the day icon.
 * @param {number} n
 * @param {UnitStyle} [as]
 * @returns {string} text, or HTML for 'icon'
 */
function fmtDays(n, as = 'long') {
  if (as === 'short') return `${n}d`;
  return as === 'icon' ? `${n}${unitIcon('day', n === 1 ? 'day' : 'days')}` : plural(n, 'day');
}

/**
 * A half as the chips write it: 1.5 is "1½", 0.5 "½", 2 "2".
 * @param {number} d a multiple of a half
 * @returns {string}
 */
const halves = (d) => (Number.isInteger(d) ? String(d) : d > 1 ? `${Math.floor(d)}½` : '½');

/**
 * A span of working hours: hours while it is less than most of a day's work, else days of work to the half.
 * fmtWork(5) is "5 hours", fmtWork(15) "1½ days"; 'short' gives "5h" and "1½d"; 'icon' the number and the clock or day icon.
 * A span that is not finite is "?".
 * @param {number} h working hours
 * @param {UnitStyle} [as]
 * @returns {string}
 */
function fmtWork(h, as = 'long') {
  if (!Number.isFinite(h)) return '?';
  const L = Sim.WORK[1] - Sim.WORK[0]; // the hours of a day's work
  if (h < L * 0.75) {
    const n = Math.max(1, Math.round(h));
    return as === 'short' ? `${n}h` : as === 'icon' ? `${n}${unitIcon('clock', 'hours of work')}` : plural(n, 'hour');
  }
  const d = Math.round((h / L) * 2) / 2,
    n = halves(d);
  return as === 'short'
    ? `${n}d`
    : as === 'icon'
      ? `${n}${unitIcon('day', 'days of work')}`
      : `${n} ${d === 1 ? 'day' : 'days'}`;
}

// A task's progress as a green ring round its icon (Kim, 14 Dec: on the plan's pins on the map, and the same in the plan strip's panel):
// frac the share done, 0..1; '' with nothing done yet.
/** @param {number} frac @returns {string} HTML */
const progRing = (frac) =>
  frac > 0.005
    ? `<i class="u2-prog" style="--p:${(Math.min(1, frac) * 100).toFixed(1)}%" aria-label="${Math.round(Math.min(1, frac) * 100)}% done"></i>`
    : '';
/**
 * The round icon with a small badge: the interface's one display element for a status on the land (a pin) and wherever a round icon
 * carries a count (Kim). The inner HTML of an element of class `u2-round` (its tone a class beside it, toneCls: v1 gold, v2 red,
 * work, plan, next): the icon, the badge at its upper right (a number, or a number and its unit's icon: fmtDays(n, 'icon')), and a
 * square at its upper left (a place in the plan). An empty badge or square is left out.
 * @param {string} icon HTML
 * @param {string | number} [badge]
 * @param {string | number} [square]
 * @returns {string} HTML
 */
const roundIcon = (icon, badge = '', square = '') =>
  `${square === '' ? '' : `<s>${square}</s>`}${icon}${badge === '' ? '' : `<b>${badge}</b>`}`;
// ---- acts as plain data (page/ui2place draws them on a tile's ring, the one place they show) ----
/**
 * An act on a tile's ring: what a tap does (`data`, the button's data-* attributes as page/ui2hud uiClick reads them), its icon and
 * short label, its sentence for a screen reader and a long press (`say`), whether it is the tile's main act (`go`), whether it adds a
 * task to the plan (`plan`: a small + on it), whether it is Walk (`walk`: always on the left), whether it stays on the ring and is
 * never folded into its group (`keep`), its group on the ring (`group`, page/ui2place RING_GROUPS; absent: its job kind's), and any
 * other aria-* (`aria`). One that cannot be done yet is `dim`: drawn faint, and its one tap says why (the sim's refusal).
 * An act with a `recipe` unfolds on its first tap (what it takes, an arrow with its work above, what it gives) and is done on the
 * second; `amount` adds to the unfold a number pulled up and down (Fell, Give, Borrow: up to `max`, by `unit`, 1 unless given).
 * @typedef {{data: Record<string, string | number>, icon: string, label: string, say?: string, go?: boolean, plan?: boolean,
 *   walk?: boolean, days?: string, keep?: boolean, dim?: boolean, group?: string, aria?: Record<string, string>, recipe?: Recipe | null,
 *   amount?: {tile: number, max: number, unit?: number, of?: 'fell' | 'give' | 'borrow' | 'lend' | 'fish' | 'hunt' | 'brew' | 'cut'}}} Act
 */
/**
 * What an act takes and gives, as icons with an amount (n: absent for a place or a thing without a count), its work in hours, and
 * as it has them: the walk to its site from the farmstead (`walk`, hours) and the carrying of what it gives to its target (`carry`,
 * hours; home for now; `haul`: its loads, the walk each way and the way they go, for the reckoning). Every part is optional, and
 * the unfold shows the ones it has in one order: walk, takes, gives, carry.
 * @typedef {{icon: string, n?: string | number}} RecipePart
 * @typedef {{needs: RecipePart[], gives: RecipePart[], hours?: number, walk?: number, carry?: number,
 *   haul?: {loads: number, out: number, back: number, by: string}}} Recipe
 */
/** @type {(data: Record<string, string | number>, icon: string, label: string, more?: Partial<Act>) => Act} */
const act = (data, icon, label, more = {}) => ({ data, icon, label, ...more });
// The sim's words for a player (the playtest of 30 Nov: "the meadow at 7865"): a tile's number said as "here" or "this tile" (the
// refusal is of the tile pressed), a household's number as "the household", a job's, task's, booth's or herd's key as "the job" (and so
// on). A person, a farm or a village named by its number is named by
// its name (VB-1673): the sim's reasons keep their ids for the tests and tools, and this is the one place the page words them. A time
// such as "at 14:00" is left as it is.
const plainWords = (s) => {
  const S = typeof st === 'undefined' ? null : st,
    named = (/** @type {{name?: string} | undefined} */ x, /** @type {string} */ m) => (x && x.name ? x.name : m);
  let out = String(s)
    .replace(/ at (tile )?\d+(?![\d:.])/g, ' here')
    .replace(/\btile \d+\b/g, 'this tile')
    .replace(/\bno (other )?household \d+/g, 'no $1household')
    .replace(/\bhousehold \d+/g, 'the household')
    .replace(/\b(job|task|booth|herd) (?=[\w:.-]*\d)[\w:.-]+/g, 'the $1');
  if (S)
    out = out
      .replace(/\bpawn (\d+)/g, (m, id) => {
        const p = S.pawns[+id];
        return p ? Sim.fullName(p) : m;
      })
      .replace(/\bfarm(?:stead)? (\d+)\b/g, (m, id) => named(S.farmsteads[+id], m))
      .replace(/\bvillage (\d+)\b/g, (m, id) => named(S.villages[+id], m));
  return out;
};
// ---- a store's seasons (the stores panel, page/ui2anchor, and the house's firewood chip, page/ui2wood) ----
// Seasons as the chip says them: to the half, ½ for the half; 4+ for a year or more.
const anchorSeasons = (x) => {
  if (x >= 4) return '4+';
  const h = Math.floor(x * 2) / 2,
    w = Math.floor(h);
  return h - w ? (w ? `${w}½` : '½') : String(w);
};
// A verdict's colour, one scale for every surface (Kim: colour is a verdict): the class v0 green (good), v1 gold (tight, it
// runs short), v2 red (late, badly short); an opinion keeps its own finer scale (o-2 to o2). toneCls(n): the class of verdict n, none
// for 0 where 0 means nothing pressing rather than good (a pin, the season's line).
const toneCls = (n) => (n ? `v${n}` : '');
// A store's verdict, one rule for the gauges on the map and the round chips in the stores panel (Kim: colour is a verdict, and the
// two never disagree): v0 green when the store alone lasts a year, v1 gold when the store and the plan's intakes do, else v2 red.
function anchorTone(s) {
  return s.own >= 4 ? 'v0' : s.with >= 4 ? 'v1' : 'v2';
}
// The share of this season already past at outlook O's day: the stores count their seasons from today.
const anchorGone = (O) => Sim.cal(O.day * Sim.DAY).sday / Sim.SEASON_DAYS;
// Seasons a store s of outlook O lasts from today, on the store alone: 4 for a year or more (the stores' round chip, and the house's
// firewood chip, one number: the playtest of 30 Nov saw "26 nights" beside "1½ seasons").
const anchorAhead = (O, s) => (s.own >= 4 ? 4 : Math.max(0, s.own - anchorGone(O)));
// ---- when a part of the screen is drawn again: one rule for all of them ----
// Each part keys what it shows (a string of everything it reads); needsDraw(part, key) is false while the key is the one last drawn,
// and true, the key kept, when it changed. redraw(...parts) forgets the parts' last keys, so they are drawn on the next frame ('all':
// every part).
const U2_DRAWN = new Map();
function needsDraw(part, key) {
  if (U2_DRAWN.get(part) === key) return false;
  U2_DRAWN.set(part, key);
  return true;
}
function redraw(...parts) {
  if (parts.includes('all')) {
    U2_DRAWN.clear();
    U2_READ.clear();
  }
  for (const p of parts) {
    U2_DRAWN.delete(p);
    U2_READ.delete(p);
  }
}
// ---- when a part reads the game again: one rule for the top bar, the plan strip, the Decisions and the pins (Kim, 12 Dec) ----
// Making a part's key reads the game (the plan, the agenda, the Decisions, the outlook): done every frame it cost about 200 ms of each
// real second, with nothing on screen changed (thread "Review how game systems are registered and called", 12 Dec 2026). The game
// changes only as its time runs or the player acts, so needsRead(part) is true only when the quarter game hour turns, the played pawn
// or the game changes, the player acts anywhere on the page (u2Epoch: a tap, a key, a drag, a field's change or the window resized),
// the tile, tab or building chosen changes, or redraw(part) asked for it ('all': every part); a test's hook that changes the game by
// hand calls alertsStale (page/ui2alerts).
let u2Epoch = 0;
// (the guard: tests run this file alone, with no page, for its words: tests/plainwords.js)
if (typeof document !== 'undefined') {
  for (const ev of ['click', 'pointerup', 'keyup', 'change']) document.addEventListener(ev, () => u2Epoch++, true);
  window.addEventListener('resize', () => u2Epoch++);
}
// At most every U2_READ_MS of the player's own time: at 10x and 30x a quarter game hour passes 20 to 60 times a second, more often than
// anyone reads, and the panels cost more than the simulation (the flame graph of 25 Dec 2026). What the player does shows at once.
const U2_READ_MS = 500,
  U2_READ_SLOW = { plan: 1000 }; // the dearest to make: its now-marker moves on at every frame meanwhile (page/ui2ahead laneNow)
/** @type {Map<string, {st: object, act: string, of: string, quarter: number, at: number}>} */
const U2_READ = new Map();
// The hour turns for every part at once, and read in one drawing they held a phone for up to 300 ms. Once a drawing has worked for
// U2_DRAW_MS, the parts that only time has made old keep what they show and read the game at the next (needsRead, page/ui2alerts
// alertsNow). What the player's own act changed does not wait,
// except in a part that says it may (`waits`).
const U2_DRAW_MS = 4;
let u2DrawAt = 0; // when the drawing under way began (askingOnce)
const drawingHud = () => !!u2Asked;
const readsSpent = () => !!u2Asked && performance.now() - u2DrawAt > U2_DRAW_MS;
// While a finger is on the interface, what lies under it stands still: a phone's browser gives no click when the button pressed was replaced
// or moved from under the finger, and it tells the click some frames after the finger is lifted (Kim, 29 Dec: "some touches are missed").
// What the act itself changes asks for its redraw (redraw) and does not wait.
const PRESS_MOST = 3000, // ms a press holds it at most, and after the finger is lifted
  PRESS_AFTER = 450; // past the wait for the browser's click (page/taps TAP_WAIT)
let u2Press = null; // {at, up}: when the finger came down, and when it was lifted (0: not yet)
const pressHeld = (now = performance.now()) =>
  !!u2Press && (u2Press.up ? now - u2Press.up < PRESS_AFTER : now - u2Press.at < PRESS_MOST);
if (typeof document !== 'undefined') {
  const lift = () => u2Press && (u2Press.up = performance.now());
  window.addEventListener(
    'pointerdown',
    (e) => (u2Press = e.target instanceof Element && e.target.closest('.u2') ? { at: performance.now(), up: 0 } : null),
    true,
  );
  window.addEventListener('pointerup', lift, true);
  for (const ev of ['pointercancel', 'click']) window.addEventListener(ev, () => (u2Press = null), true);
}
function needsRead(part, waits = false) {
  const at = `${played()}|${ui.at}|${ui.tab}|${ui.place}`,
    act = `${at}|${u2Epoch}`,
    quarter = Math.floor(st.t * 4),
    last = U2_READ.get(part),
    now = performance.now(),
    pace = U2_READ_SLOW[part] || U2_READ_MS,
    same = !!last && last.st === st && last.act === act; // no act of the player's since: it may wait
  if (same && (last.quarter === quarter || now - last.at < pace)) return false;
  if (last && last.st === st && last.of === at && pressHeld(now)) return false;
  if ((same || (waits && last?.st === st)) && readsSpent()) return false;
  U2_READ.set(part, { st, act, of: at, quarter, at: now });
  return true;
}
// ---- what several parts ask of the game in one drawing, asked once ----
// While renderHud draws (page/ui2hud) the game stands still, and the alerts, the pins and the plan strip each want the played pawn's plan
// and its agenda: askOnce(key, ask) keeps the first answer until the drawing ends. Outside it every ask is answered anew.
/** @type {Map<string, any> | null} */
let u2Asked = null;
function askOnce(key, ask) {
  if (!u2Asked) return ask();
  if (!u2Asked.has(key)) u2Asked.set(key, ask());
  return u2Asked.get(key);
}
// The played pawn's Decisions: the alerts, the button and its list each want them
const decisionsNow = (id) => askOnce(`dec${id}`, () => Sim.decisions(st, id));
function askingOnce(draw) {
  u2Asked = new Map();
  u2DrawAt = performance.now();
  try {
    return draw();
  } finally {
    u2Asked = null;
  }
}
// ---- a part's HTML written over what it shows, changing only what differs ----
// Written whole, every icon and portrait of a part is made, styled and painted again for one bar grown a pixel. What was there and is not in
// `html` goes, the attributes the page itself set included, as when it is written whole.
function patchHTML(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  patchNodes(el, t.content);
}
// A part drawn by its whole HTML: after an act of the player's written whole, so that what it opened unfolds; when only time has passed,
// patched, so that nothing that stands is made anew.
/** @type {WeakMap<Element, number>} */
const U2_WROTE = new WeakMap();
function writeHTML(el, html) {
  if (U2_WROTE.get(el) === u2Epoch) patchHTML(el, html);
  else el.innerHTML = html;
  U2_WROTE.set(el, u2Epoch);
}
// A child with a data-key is matched by it, not by its place: an entry that comes or goes above it leaves it the same element, so that a
// finger on it still taps it, and what it unfolded does not unfold anew.
const nodeKey = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') : null);
function patchKeyed(old, now) {
  const is = [...now.childNodes],
    keys = new Set(is.map(nodeKey));
  for (const o of [...old.childNodes]) if (nodeKey(o) !== null && !keys.has(nodeKey(o))) old.removeChild(o);
  is.forEach((n, i) => {
    const k = nodeKey(n),
      at = old.childNodes[i];
    if (at ? nodeKey(at) === k : k === null) return; // in its place, or one with no key, which patchNodes adds
    old.insertBefore(
      (k !== null && [...old.childNodes].find((o) => nodeKey(o) === k)) || n.cloneNode(true),
      at || null,
    );
  });
}
function patchNodes(old, now) {
  if ([...now.childNodes].some((n) => nodeKey(n) !== null)) patchKeyed(old, now);
  const was = [...old.childNodes],
    is = [...now.childNodes];
  is.forEach((n, i) => {
    const o = was[i];
    if (!o) old.appendChild(n);
    else if (o.nodeName !== n.nodeName) old.replaceChild(n, o);
    else if (o.nodeType !== 1) {
      if (o.data !== n.data) o.data = n.data;
    } else if (!o.isEqualNode(n)) {
      for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      patchNodes(o, n);
    }
  });
  for (const o of was.slice(is.length)) old.removeChild(o);
}
// ---- the fact: icons first, the words a tap away (Kim: "informational text should be used sparingly, and only after at least one click"),
// the plan card's pattern (page/ui2plan planCard) for every surface ----
// A fact: {k, icon (HTML), n (a number or '' beside it), cls, label (its name to a screen reader), why (its sentence), chip (false: a
// sentence behind "i" with no chip of its own)}. slot: the key of ui that holds which fact's words are open, its k, or 'all' under "i"
// (a slot's facts share one list of keys). open: a tab that stands open while the slot has no other open (page/ui2place placeTabs).
// on, hud: a tab with a tap of its own (page/ui2forge forgeTabs): whether it stands open, and the act its tap is.
// Every chip has its why: missing information on expansion is a bug.
const factNum = (f) => (f.n === '' || f.n === undefined || f.n === null ? '' : `<b>${esc(f.n)}</b>`);
const factOpen = (f, slot) => f.on ?? (ui[slot] === f.k || (!!f.open && !ui[slot]));
const factChip = (f, slot) =>
  `<button type="button" class="u2-fact ${f.cls || ''}" data-hud="${f.hud || 'pinfo'}" data-slot="${slot}" data-k="${esc(f.k)}" ` +
  `aria-pressed="${factOpen(f, slot)}" aria-label="${esc(f.label || f.why)}" title="${esc(f.label || f.why)}">${f.icon}${factNum(f)}</button>`;
const factChips = (facts, slot) =>
  facts
    .filter((f) => f && f.chip !== false)
    .map((f) => factChip(f, slot))
    .join('');
// The "i" that opens every sentence of a slot (k 'all'), or the sentences of one group of it (k its own).
const factI = (slot, k = 'all', label = 'What it means') =>
  `<button type="button" class="u2-i" data-hud="pinfo" data-slot="${slot}" data-k="${esc(k)}" aria-pressed="${ui[slot] === k}" ` +
  `aria-label="${esc(label)}" title="${esc(label)}">i</button>`;
// The words open in a slot: the tapped chip's sentence, or all of them under "i" (all false: not these), or those of `group`.
function factWords(facts, slot, group, all = true) {
  const cur = ui[slot],
    shown = facts.filter((f) => f && ((all && cur === 'all') || cur === f.k || (group && cur === group)));
  return shown.length
    ? `<ul class="u2-pinfo">${shown
        .map(
          (f) =>
            `<li><span class="u2-fact ${f.cls || ''}">${f.icon}${factNum(f)}</span><span>${esc(f.why)}</span></li>`,
        )
        .join('')}</ul>`
    : '';
}
// A field's name: what is planted on it (Kim: "Barley field", not a number); fallow and overgrown say so.
function fieldName(fd) {
  const C = VB['sim/crops'].CROPS[fd.crop];
  if (fd.stage === 'fallow' || fd.stage === 'scrub') return 'Overgrown field';
  if (!C || C.fallow) return 'Fallow field';
  return `${cap(fd.crop)} field`;
}
