// What a build is called and told by, on the main menu and the loading screen (.build-line; Kim, 1 Jan 2027): its name, the date and time
// of its commit, and the commit. All of it is read from git, so the same commit makes the same page.
// The name is an island of the Swedish archipelago and a number: the island changes every real week, on Monday, along the alphabet, and
// the number counts the week's commits on main. Only a build of main has a name; any other is a "Work build".
const { execFileSync } = require('child_process');

const ISLANDS = (
  'Arholma Blidö Dyrön Ekerö Fårö Gällnö Husarö Ingarö Järflotta Käringön Ljusterö Möja Nåttarö Ornö Runmarö Svartsö Tjörn Utö ' +
  'Vaxön Yxlan Åstol Älgö Öja'
).split(' ');
const ZONE = 'Europe/Stockholm',
  DAY = 86400e3;
// The real week of a moment in Stockholm, counted in Mondays; the week of 28 December 2026 is the first island's.
const weekOf = (ms) =>
  Math.floor((Date.parse(new Date(ms).toLocaleDateString('sv-SE', { timeZone: ZONE })) / DAY + 3) / 7);
const FIRST = weekOf(Date.parse('2026-12-28T12:00Z'));

/** The name of the newest of these commit times (ms, newest first, one a commit of main) */
function nameOf(times) {
  const week = weekOf(times[0]),
    n = ISLANDS.length,
    other = times.findIndex((t) => weekOf(t) !== week);
  return `${ISLANDS[(((week - FIRST) % n) + n) % n]} ${other < 0 ? times.length : other}`;
}
/** A moment as the line gives it, in Stockholm's time: 1 Jan 2027, 02:53 */
const timeOf = (ms) =>
  new Date(ms).toLocaleString('en-GB', {
    timeZone: ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
/** The line for the commit checked out at root, `main` whether it is a build of main; without git only that it is a work build */
function buildLine(root, main) {
  try {
    const log = execFileSync('git', ['log', '--first-parent', '-2000', '--format=%h %ct', '--abbrev=7'], {
      cwd: root,
      encoding: 'utf8',
      stdio: 'pipe',
    })
      .trim()
      .split('\n')
      .map((l) => l.split(' '));
    const times = log.map((l) => l[1] * 1000);
    return [main ? nameOf(times) : 'Work build', timeOf(times[0]), log[0][0]].join(' · ');
  } catch (e) {
    return 'Work build';
  }
}
module.exports = { ISLANDS, nameOf, timeOf, buildLine };
