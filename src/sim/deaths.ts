// @sys sim/deaths [social]: causes of death, the death.hazard rule and its daily roll, and the course of an illness, which kills (VB-1118) or passes (VB-1246)
import type { State, Pawn } from '../types.ts';
import { YEAR, YEAR_DAYS, DAY, ILLNESS, HEALTH } from './rules.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import { next as rnd } from './rng.ts';
import * as Crowding from './crowding.ts';
import * as Homeset from './homeset.ts';
import * as Water from './water.ts';
import { CROWD } from './crowding.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    fellIll: { pawn: number };
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    ill?: any;
  }
}

// Whether the sicknesses that spread are on (sim/disease, a later module): then they deal their own deaths, which the hazard by age holds
// already (ILLNESS.spread of it), and crowding, which stands in for them, adds nothing.
// @reads st.disease: sim/disease brings its sicknesses through fallIll here, so this module cannot ask it
const spreading = (st: State) => st.disease !== undefined;
Rules.declare({
  id: 'death.hazard',
  owner: 'sim/deaths',
  combine: 'product',
  // the hazard by age is illness's: good water at the farm spares a part of it (sim/water illness; Kim, 26 Dec 2026)
  base: (st: State, p: Pawn) =>
    ((hazard((st.t - p.born) / YEAR) * Water.illness(st, p) * Homeset.illness(st, p)) / YEAR_DAYS) *
    (spreading(st) ? 1 - ILLNESS.spread : 1),
  baseCause: (st: State, p: Pawn) => baseCause((st.t - p.born) / YEAR),
  order: ['hunger', 'frailty', 'crowding'],
}); // the terms are contributed by sim/hunger, and crowding here
Rules.contribute({
  rule: 'death.hazard',
  source: 'sim/crowding',
  key: 'crowding',
  label: 'Crowding',
  cause: 'illness', // stands in for disease while it is off
  range: [1, CROWD.max],
  tunables: ['CROWD.free', 'CROWD.per', 'CROWD.max'],
  value: (st: State, p: Pawn) => (spreading(st) ? 1 : Crowding.factor(st, p)),
  note: Crowding.note,
});
// What scales pawn p's chance to fall ill of an illness that passes (ILLNESS.incidence): sim/crockery's clean ware, and good water here
Rules.declare({ id: 'illness.incidence', owner: 'sim/deaths', combine: 'product', base: () => 1 });
// Good water at the farm (Kim, 26 Dec 2026): fewer illnesses, those that pass here and those that kill in death.hazard's base alike
Rules.contribute({
  rule: 'illness.incidence',
  source: 'sim/water',
  key: 'water',
  label: 'Good water at the farm',
  range: [1 - Water.WATER.ill, 1],
  tunables: ['WATER.ill', 'WATER.far'],
  value: Water.illness,
});
// Ironware at home (Kim, 28 Dec 2026): a dry warm house, alike in both
Rules.contribute({
  rule: 'illness.incidence',
  source: 'sim/homeset',
  key: 'ironware',
  label: 'Ironware at home',
  range: [1 - Homeset.HOMESET.ill, 1],
  tunables: ['HOMESET.ill'],
  value: Homeset.illness,
});
// Annual death hazard at age a (years, may be fractional): Gompertz-Makeham for adults plus a juvenile term that falls with age (Siler 1979),
// so that about 20% die before age 1 and a third before 15.
const hazard = (a: number) => 0.006 + 0.0007 * Math.exp(0.07 * a) + 0.381 * Math.exp(-1.265 * a);

// Cause keys: the base hazard by age (infancy, childhood, illness, oldAge), the share added by hunger, and the causes set elsewhere.
// `event` is the text of the pawn's life event, `log` the text of the village log ("<name> of <farm> <log>, aged <n>").
const CAUSES: Record<string, { event: string; log: string }> = {
  infancy: { event: 'Died in infancy', log: 'died in infancy' },
  childhood: { event: 'Died of a childhood illness', log: 'died of a childhood illness' },
  illness: { event: 'Died of illness', log: 'died of illness' },
  oldAge: { event: 'Died of old age', log: 'died of old age' },
  influenza: { event: 'Died of influenza', log: 'died of influenza' },
  dysentery: { event: 'Died of dysentery', log: 'died of dysentery' },
  smallpox: { event: 'Died of smallpox', log: 'died of smallpox' },
  hunger: { event: 'Died of hunger', log: 'died of hunger' },
  cold: { event: 'Died of cold', log: 'froze to death' },
  starvation: { event: 'Died of starvation', log: 'starved to death' },
  childbirth: { event: 'Died in childbirth', log: 'died in childbirth' },
  killed: { event: 'Killed', log: 'was killed' },
};
// A death in a cold house (VB-327: its household's hh.cold above 0) is told with this after the cause's words; no cause of its own.
const COLD = ' in a cold house';
const baseCause = (a: number) => (a < 1 ? 'infancy' : a < 15 ? 'childhood' : a < 60 ? 'illness' : 'oldAge');
// One pawn's death roll for the day: null or a cause key, read from the rule's contributions (Rules.draw). One random draw, `u`.
function deathRoll(st: State, p: Pawn, u = rnd(st.rng.deaths)): string | null {
  if (p.health <= 0) return gaveOut(st, p);
  return Rules.draw(st, 'death.hazard', p, u);
}
// The health a day the illness pawn p has takes: ILLNESS.fall over its days (ILLNESS.passing of it for one that passes); 0 for one not ill.
const illDrain = (p: Pawn) =>
  p.ill === undefined ? 0 : ((p.ill.passes ? ILLNESS.passing : 1) * ILLNESS.fall * DAY) / (p.ill.until - p.ill.from);
// The cause of a death at health 0 (VB-1541, VB-2030): the largest of the drains the household's days kept put on it (hh.cold,
// the mean of the days kept, at HEALTH.cold a day, against hunger's drain now) and its illness's: cold (a house
// without wood, with grain in the barn: the pawn froze, not starved), the illness, or starvation, which is also the cause when none stands out.
// @reads pawn.soaked: a wader's chill (sim/hunger), read beside the house's cold as hh.cold is; sim/hunger's exports are full (VB-1737)
function gaveOut(st: State, p: Pawn) {
  const hh = p.household == null || !st.households ? null : st.households[p.household];
  const hungry = HEALTH.drain * p.hunger * p.hunger,
    chill = (hh && hh.cold > 0 ? HEALTH.cold * hh.cold : 0) + (p.soaked ? HEALTH.cold * HEALTH.soak * p.soaked : 0); // a wader not warmed
  if (illDrain(p) > Math.max(hungry, chill)) return p.ill.cause;
  return chill > hungry ? 'cold' : 'starvation';
}
// @state pawn.ill: absent, or {cause (a key of ILLNESS.days, or a sickness of sim/disease),
//   from, until (game hours), passes (absent, or true: a course that passes,
//   VB-1246)}: an illness running its course (VB-1118). A death the roll draws of a cause with a course is not dealt at once: the pawn
//   falls ill, ails for the cause's days (its health falls, sim/hunger) and dies when the course is run; while it runs no other roll is
//   drawn. A pawn also falls ill at an incidence of its own (ILLNESS.incidence, by the cause its age gives) above the roll's deaths: that
//   course passes, its health falling by ILLNESS.passing of the fall, and the pawn recovers at its end unless its health gives out
//   first; the day's roll still runs while it ails, and a death drawn then turns the course to one that kills, so the deaths the roll
//   draws are as before. Plain data, saved with the pawn.
// The day's death of pawn p (sim/lifecycle): a cause to kill it with now, or null; a draw of a cause with a course starts the illness.
function dayOfDeath(st: State, p: Pawn) {
  const I = p.ill;
  if (I !== undefined && !I.passes) {
    const cause = p.health <= 0 ? gaveOut(st, p) : st.t >= I.until ? I.cause : null;
    if (cause !== null) p.ill = undefined; // the course is run
    return cause;
  }
  const u = rnd(st.rng.deaths),
    cause = deathRoll(st, p, u),
    days = cause === null ? undefined : ILLNESS.days[cause];
  if (I !== undefined) {
    if (p.health <= 0) {
      p.ill = undefined;
      return cause; // its health gave out: of the largest drain on it (gaveOut)
    }
    if (days !== undefined) {
      p.ill = { cause, from: I.from, until: Math.max(I.until, st.t + days * DAY) }; // the course turns to one that kills
      return null;
    }
    if (cause === null && st.t >= I.until) p.ill = undefined; // recovered
    return cause;
  }
  if (days !== undefined) {
    p.ill = { cause, from: st.t, until: st.t + days * DAY };
    emit(st, 'fellIll', { pawn: p.id }); // it keeps from work (sim/fit allotted), its tasks to the pool (sim/day; VB-1758)
    return null;
  }
  if (cause !== null) return cause;
  const base = baseCause((st.t - p.born) / YEAR);
  if (u < (ILLNESS.incidence[base] * Rules.value(st, 'illness.incidence', p)) / YEAR_DAYS) {
    p.ill = { cause: base, from: st.t, until: st.t + ILLNESS.days[base] * DAY, passes: true };
    emit(st, 'fellIll', { pawn: p.id });
  }
  return null;
}
// A sickness that spreads lays pawn p in bed until the game hour `until`, and kills it then if `dies` (sim/disease). One ill already keeps
// its course, unless the sickness kills.
function fallIll(st: State, p: Pawn, cause: string, until: number, dies: boolean) {
  const I = p.ill;
  if (I === undefined) {
    p.ill = { cause, from: st.t, until, ...(dies ? {} : { passes: true }) };
    emit(st, 'fellIll', { pawn: p.id });
  } else if (dies && I.passes) p.ill = { cause, from: I.from, until: Math.max(I.until, until) };
}
// Whether pawn id is ill now.
const illNow = (st: State, id: number) => st.pawns[id].ill !== undefined;
export { illNow, fallIll, hazard, CAUSES, COLD, deathRoll, dayOfDeath };
