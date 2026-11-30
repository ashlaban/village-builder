// @sys page/ui2kit: the new interface's shared formatters: counts with their unit, game days and spans of work (as words or as the theme's icon), capitals
// ======== the new interface's kit: formatters every surface shares ========
// One place for how the interface says a number and its unit, so that every surface says it the same way. Pure functions of their
// arguments (and Sim's constants): no page state, no DOM. Typed with JSDoc so that the file can become a TypeScript module as it is.
// Units (Kim, 27 Nov): always say which day is meant; in the game a day is a game day. A unit is either a word ('words') or the theme's
// small grey icon after the number ('icon', Kim, 29 Nov: units are icons, not words).

/** @typedef {'words' | 'icon'} UnitStyle How a unit is said: a word after the number, or the theme's icon. */
/** @typedef {'words' | 'icon' | 'number'} SpanStyle As UnitStyle, or the number alone (a chip whose icon already says what it counts). */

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
 * A number of game days: gameDays(3) is "3 game days", gameDays(3, 'icon') is "3" and the day icon.
 * @param {number} n
 * @param {UnitStyle} [as]
 * @returns {string} text for 'words', HTML for 'icon'
 */
function gameDays(n, as = 'words') {
  return as === 'icon' ? `${n}${unitIcon('day', n === 1 ? 'game day' : 'game days')}` : plural(n, 'game day');
}

/**
 * A half as the chips write it: 1.5 is "1½", 0.5 "½", 2 "2".
 * @param {number} d a multiple of a half
 * @returns {string}
 */
const halves = (d) => (Number.isInteger(d) ? String(d) : d > 1 ? `${Math.floor(d)}½` : '½');

/**
 * A span of working hours: hours while it is less than most of a day's work, else game days of work to the half.
 * workSpan(5) is "5 hours", workSpan(15) "1½ game days"; 'number' gives "5h" and "1½"; 'icon' gives the number and the clock or day icon.
 * A span that is not finite is "?".
 * @param {number} h working hours
 * @param {SpanStyle} [as]
 * @returns {string}
 */
function workSpan(h, as = 'words') {
  if (!Number.isFinite(h)) return '?';
  const L = Sim.WORK[1] - Sim.WORK[0]; // the hours of a day's work
  if (h < L * 0.75) {
    const n = Math.max(1, Math.round(h));
    return as === 'number' ? `${n}h` : as === 'icon' ? `${n}${unitIcon('clock', 'hours of work')}` : plural(n, 'hour');
  }
  const d = Math.round((h / L) * 2) / 2,
    n = halves(d);
  return as === 'number'
    ? n
    : as === 'icon'
      ? `${n}${unitIcon('day', 'game days of work')}`
      : `${n} ${d === 1 ? 'game day' : 'game days'}`;
}
