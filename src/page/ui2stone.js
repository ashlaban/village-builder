// @sys page/ui2stone: the memorial stone told to the player (Kim, 26 Dec 2026): the offer on the death's card, the act at the house, and
// what came of it
// The rules are sim/memorial's: stoneView says who may be remembered, with which stone, its hours and the terms it may give, or null; the
// standing it adds under the cap it shares with the house is Sim.stoneAdds, and what it passes on of the
// dead's renown Sim.stoneRenown. Icons first: the load of stone, the hours, the crown.
/** The stone the played pawn itself may raise, or null: the standing is the heir's. */
const stoneMine = (id) => {
  const V = id >= 0 ? Sim.stoneView(st, id) : null;
  return V && V.heir === id ? V : null;
};
const stoneCrown = () => goodIcon('standing');
// What the stone of view V adds to the standing of the one who raises it, in the portrait's hundredths: "+2" or, by how the carving may turn
// out, "+2–5"; and to its renown, of the dead's: "+12", '' for none.
function stoneGain(V) {
  const [lo, hi] = V.stone.terms.map((x) => Math.round(100 * Sim.stoneAdds(st, V.heir, x)));
  return lo === hi ? `+${hi}` : `+${lo}–${hi}`;
}
const stoneFame = (heir, dead) => {
  const n = Math.round(100 * Sim.stoneRenown(st, heir, dead));
  return n > 0 ? `+${n}` : '';
};
const stoneName = (kind, boulder) => (boulder ? 'rune stone' : kind);
// Whether the carving is in the plan already: as the stone's own task, or by its job's key as the automatic plan adds it.
const stonePlanned = () => {
  const P = planNow();
  return !!P && P.tasks.some((t) => t.kind === 'raiseStone');
};
const stoneLeft = (V) => {
  const years = V.left / Sim.YEAR;
  return years > 1.05 ? `${plural(Math.round(years), 'year')}` : fmtDays(Math.max(1, Math.ceil(V.left / Sim.DAY)));
};
// What it brings and until when, in words (behind the card's ▸), or none.
function stoneWords(dead) {
  const V = stoneMine(played());
  if (!V || V.dead !== dead) return [];
  return [
    `A stone for ${lifeGiven(V.dead)} may be raised within ${stoneLeft(V)}. Its standing fades over ${VB['sim/memorial'].MEMORIAL.fade} years, ` +
      'and passes to later heads of the farm of the same blood.' +
      (stoneFame(V.heir, V.dead) ? ` It also passes on more of ${lifeGiven(V.dead)}’s renown.` : ''),
  ];
}
const stoneRecipe = (V) => ({
  needs: [{ icon: goodIcon('stone'), n: V.stone.site === V.house ? 1 : '' }],
  gives: [
    { icon: stoneCrown(), n: stoneGain(V) },
    ...(stoneFame(V.heir, V.dead) ? [{ icon: goodIcon('renown'), n: stoneFame(V.heir, V.dead) }] : []),
  ],
  hours: V.stone.hours,
  ...tripLegs(V.stone.site),
});
// The act at the house while a stone may be raised: into the plan; once there, and its work open, Now. With no stone home yet it can be
// planned all the same (the task waits for the load).
/** @returns {Act[]} */
function stoneActs(id) {
  const V = stoneMine(id);
  if (!V) return [];
  const icon = goodIcon('memorial'),
    recipe = V.stone ? stoneRecipe(V) : null,
    planned = stonePlanned();
  if (planNow() && !planned)
    return [
      act({ hud: 'raisestone', tile: V.house }, icon, 'Raise a stone', {
        group: 'home',
        plan: true,
        say: `Raise a stone for ${lifeGiven(V.dead)}: add to the plan`,
        recipe,
      }),
    ];
  if (!st.jobs.has(V.key)) return [];
  return [
    act({ hud: 'job', target: V.key, site: -1, name: 'the memorial stone' }, icon, planned ? 'Now' : 'Raise a stone', {
      group: 'home',
      say: `Carve the stone for ${lifeGiven(V.dead)} now`,
      recipe,
    }),
  ];
}
const stonePlan = (tile) =>
  sayResult(playerPlan('add', { raiseStone: tile }), 'Added to the plan: raising a memorial stone.');
Object.assign(UI_CLICKS, { raisestone: (d) => stonePlan(+d.tile) });
// The offer on the card of a death (page/ui2life): what the stone takes and brings, and the button that puts it into the plan; '' while
// nobody of the household may raise one for the pawn dead.
function stoneOfferHTML(dead) {
  const V = stoneMine(played());
  if (!V || V.dead !== dead) return '';
  const chip = (icon, words) => `<span class="u2-lifechip">${icon}<span>${words}</span></span>`,
    R = V.stone,
    facts = R
      ? chip(goodIcon('stone'), R.site === V.house ? cap(R.kind) : 'A boulder') +
        chip(actIcon('clock'), fmtWork(R.hours, 'short')) +
        chip(stoneCrown(), stoneGain(V)) +
        (stoneFame(V.heir, V.dead) ? chip(goodIcon('renown'), stoneFame(V.heir, V.dead)) : '')
      : chip(goodIcon('stone'), 'None home yet') + chip(actIcon('clock'), `within ${stoneLeft(V)}`);
  return (
    `<div class="u2-lifechips u2-stone">${facts}</div>` +
    (stonePlanned()
      ? `<span class="u2-chip" data-stone="planned">${goodIcon('memorial')} In the plan</span>`
      : planNow()
        ? `<button type="button" class="u2-chip" data-life-stone="${V.house}">${goodIcon('memorial')} Raise a stone</button>`
        : '')
  );
}
// A stone raised by the played household (the record's event 'memorial'): what was made and what it gave.
function stoneRow(ev) {
  const f = st.farmsteads[ev.farm],
    m = Sim.memorialsOf(f).find((x) => x.dead === ev.other && x.made === ev.t);
  if (!m) return null;
  const gave = -Math.round(100 * Sim.stoneAdds(st, m.heir, -Sim.stoneTerm(st, m))),
    fame = stoneFame(m.heir, m.dead),
    grade = VB['sim/workmanship'].WORKMANSHIP.grades[m.grade];
  return {
    kind: 'stone',
    ev,
    outcome: true, // a badge alone, as every act's outcome
    faces: [ev.pawn, ev.other],
    title: `A stone for ${lifeGiven(ev.other)}`,
    chips: [
      `${goodIcon('memorial')}<span>${esc(cap(`${grade} ${stoneName(m.kind, m.boulder !== undefined)}`))}</span>`,
      `${stoneCrown()}<span>+${gave}</span>`,
      ...(fame ? [`${goodIcon('renown')}<span>${fame}</span>`] : []),
    ],
  };
}
// The gain on the task's card in the plan (page/ui2ahead laneTaskFacts), or null.
function stoneFact() {
  const V = stoneMine(played());
  if (!V || !V.stone) return null;
  const n = stoneGain(V);
  return { k: 'stonegain', icon: stoneCrown(), n, label: `Standing ${n}`, why: stoneWords(V.dead)[0] };
}
