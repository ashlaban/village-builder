// @sys page/ui2effects: status effects: what wears on a pawn or does it good now, one mark each, the same in its panel and wherever it shows small
// ======== status effects (Kim, 2 Jan 2027) ========
// One visual element for the state a pawn is in (ill, hungry, worn out, resting): a small round mark, its icon on the colour of its level,
// as the alerts are coloured. In the pawn's panel, under its name and so on every tab, the mark has its word and how much it costs, and a tap
// unfolds why. Seen small (the folded portrait, a person's row in a list), the same mark stands alone, its word its title. A pawn with none
// shows none. To add one: a statusEffect(k, spec) below, and nothing else; it then shows in all of these.
// The family's states (unmarried, expecting, nursing: page/words pawnStates) are no effects, nor are traits: both are told, not marked.
//   spec  icon     its mark's markup, a function
//         check(p) what holds of pawn p now (a reading, never written to), or null when the effect does not hold. Only what the household
//                  can see: no illness carried unseen, never whether an ill pawn will live. Read at every frame for the played pawn: cheap
//         look(x, p) how reading x shows: {level, word (one to three), n? (its cost or its days left, short: '−15%', '2d'), why (the lines a
//                  tap unfolds, as reckonHTML's: [icon, label, value]; labels plain, escaped here)}
/** @typedef {'problem' | 'warning' | 'info' | 'good'} EffectLevel */
/** @typedef {{level: EffectLevel, word: string, n?: string, why: [string, string, string][]}} EffectLook */
/** @typedef {{icon: () => string, check: (p: any) => any, look: (x: any, p: any) => EffectLook}} EffectSpec */
/** @type {EffectLevel[]} the worst first: the order the marks stand in */
const EFFECT_LEVEL = ['problem', 'warning', 'info', 'good'];
/** @type {Record<EffectLevel, string>} a level's colour, by its class: the alerts' three, and the green of what is good */
const EFFECT_TONE = { problem: 'a2', warning: 'a1', info: 'a0', good: 'ag' };
const EFFECT_SMALL = 3; // the marks shown where a pawn is small; of more, the worst
/** @type {Map<string, EffectSpec>} */
const EFFECTS = new Map();
/** @param {string} k @param {EffectSpec} spec */
function statusEffect(k, spec) {
  if (EFFECTS.has(k)) throw new Error(`status effect ${k} declared twice`);
  EFFECTS.set(k, spec);
}
// The effects on living pawn id now, the worst first, in the order declared within a level.
function effectsOf(id) {
  const p = st.pawns[id],
    out = [];
  if (!p || p.died !== null) return out;
  for (const [k, spec] of EFFECTS) {
    const x = spec.check(p);
    if (x !== null && x !== undefined) out.push({ k, icon: spec.icon(), ...spec.look(x, p) });
  }
  return out.length > 1 ? out.sort((a, b) => EFFECT_LEVEL.indexOf(a.level) - EFFECT_LEVEL.indexOf(b.level)) : out;
}
const effectMark = (e, title = '') => `<i class="${EFFECT_TONE[e.level]}"${title}>${e.icon}</i>`;
// The marks alone, for a pawn shown small
function effectMarks(id) {
  const E = effectsOf(id).slice(0, EFFECT_SMALL);
  return E.length
    ? `<span class="u2-effs">${E.map((e) => effectMark(e, ` role="img" aria-label="${esc(e.word)}" title="${esc(e.word)}"`)).join('')}</span>`
    : '';
}
// The marks with their words, for the pawn's panel; the one tapped (ui.finfo) unfolds why
function effectRow(id) {
  const E = effectsOf(id),
    open = E.find((e) => ui.finfo === `eff-${e.k}`);
  if (!E.length) return '';
  return (
    `<div class="u2-effrow">${E.map(
      (e) =>
        `<button type="button" class="u2-eff ${EFFECT_TONE[e.level]}" data-hud="pinfo" data-slot="finfo" data-k="eff-${e.k}" ` +
        `aria-pressed="${e === open}">${effectMark(e)}<span>${esc(e.word)}</span>${e.n ? `<b>${esc(e.n)}</b>` : ''}</button>`,
    ).join('')}</div>` +
    (open
      ? `<div class="u2-arecs u2-effwhy">${open.why
          .map(([icon, label, v]) => `<div><span>${icon}${esc(label)}</span><b>${esc(v)}</b></div>`)
          .join('')}</div>`
      : '')
  );
}
// What a cost of share x reads as: '−15%'
const effectCut = (x) => `−${Math.round(100 * x)}%`;
/** @param {number} v @returns {[string, string, string]} */
const effectMood = (v) => [goodIcon('mood'), 'Mood', `−${Math.abs(Math.round(v))}`];

// ---- the effects ----
// ill, and so in bed (sim/deaths pawn.ill). Its end is not told, nor what it takes of the health: both would tell whether the pawn lives
statusEffect('ill', {
  icon: () => goodIcon('ill'),
  check: (p) => p.ill || null,
  look: (I) => ({
    level: 'problem',
    word: 'Ill',
    why: [
      [actIcon('clock'), 'Ill for', fmtWork(Math.max(1, st.t - I.from), 'short')],
      [actIcon('hoe'), 'Work', 'none, in bed'],
    ],
  }),
});
// hungry (sim/hunger pawn.hunger, the share of its food it went without over the last days): from where its mood feels it; a problem from
// where nobody would marry it
statusEffect('hungry', {
  icon: () => goodIcon('hunger'),
  check: (p) => (p.hunger > VB['sim/mood'].MOOD.hungry.over ? p.hunger : null),
  look: (h) => {
    const { HUNGER } = VB['sim/rules'];
    return {
      level: h >= HUNGER.marryBelow ? 'problem' : 'warning',
      word: 'Hungry',
      n: effectCut(HUNGER.slow * h),
      why: [
        [goodIcon('meals'), `Food missed, last ${HUNGER.days} days`, `${Math.round(100 * h)}%`],
        [actIcon('hoe'), 'Work', effectCut(HUNGER.slow * h)],
        effectMood(VB['sim/mood'].MOOD.hungry.value * h),
      ],
    };
  },
});
// short of sleep (sim/sleep): owing more than a night, from where its mood feels it
statusEffect('tired', {
  icon: () => goodIcon('tired'),
  check: (p) => {
    const owed = VB['sim/sleep'].owedBy(st, p.id);
    return owed > VB['sim/sleep'].SLEEP.mood.over ? owed : null;
  },
  look: (owed) => ({
    level: 'warning',
    word: 'Short of sleep',
    n: `${Math.round(owed)}h`,
    why: [
      [goodIcon('tired'), 'Sleep owed', `${Math.round(owed)}h`],
      effectMood(VB['sim/sleep'].tiredMood(owed)),
      [goodIcon('health'), 'Health a day', `−${VB['sim/sleep'].tiredHealth(owed).toFixed(1)}`],
    ],
  }),
});
// in rags (sim/dress)
statusEffect('rags', {
  icon: () => goodIcon('dress'),
  check: (p) => (VB['sim/dress'].rags(st, p) ? true : null),
  look: () => {
    const { DRESS } = VB['sim/dress'];
    return {
      level: 'warning',
      word: 'In rags',
      why: [
        [goodIcon('chill'), 'Harm from cold', `×${DRESS.cold}`],
        [goodIcon('standing'), 'Standing', `−${Math.round(100 * DRESS.shame)}`],
      ],
    };
  },
});
// worn out by long days (sim/worn): slower the longer they were; a rest planned for it (Who goes where) mends it
statusEffect('worn', {
  icon: () => goodIcon('worn'),
  check: (p) => VB['sim/worn'].wornOf(st, p.id),
  look: (W, p) => {
    const next = VB['sim/worn'].restDays(st, p.id)[0];
    return {
      level: W.level === 2 ? 'problem' : 'warning',
      word: 'Worn out',
      n: effectCut(W.slower),
      why: [
        [actIcon('clock'), 'Hours a day lately', `${W.hours.toFixed(1)}h`],
        [actIcon('clock'), 'Worn out above', `${VB['sim/worn'].WORN.from}h`],
        [actIcon('hoe'), 'Work', effectCut(W.slower)],
        [goodIcon('rest'), 'Next rest', next === undefined ? 'none planned' : whenDay(next * Sim.DAY)],
      ],
    };
  },
});
// resting today, as planned (sim/worn)
statusEffect('resting', {
  icon: () => goodIcon('rest'),
  check: (p) => (VB['sim/worn'].restsToday(st, p.id) ? true : null),
  look: (x, p) => ({
    level: 'good',
    word: 'Resting',
    n: 'today',
    why: [[actIcon('clock'), 'Hours a day lately', `${(p.worn.hours || 0).toFixed(1)}h`]],
  }),
});
