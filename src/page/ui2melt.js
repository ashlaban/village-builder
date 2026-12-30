// @sys page/ui2melt: the forge's panel turned to melting down (VB-2445): the pieces to spare, how many go, and the metal they give back
// ======== melting down: spare pieces worked back into metal at the household's own smithy (sim/melting) ========
// Kim, 30 Dec 2026: goods nobody ordered can be melted down. A chip on the forge's panel (page/ui2forge) turns it from making
// to melting and back. The pieces to spare stand there with their number in store; the count goes by fives; the poorest pieces go first.
// ui.forge.melt, page state only: true while the panel melts; its what, n and who are the forge's.
const MELT_STEP = 5;
const meltTasks = () => (planNow() || { tasks: [] }).tasks.filter((t) => t.kind === 'melting');
// The chip at the end of the count's row that turns the panel to melting, where there is anything to melt, or back to making
function forgeTurn(hh) {
  const melt = !!ui.forge.melt;
  if (!melt && !Sim.meltingView(st, hh.id)?.length) return '';
  const say = melt ? 'Make something instead' : 'Melt down spare pieces instead';
  return (
    `<button type="button" class="u2-chip" data-hud="forgemode" data-melt="${melt ? 0 : 1}" aria-label="${say}">` +
    `${actIcon(melt ? 'anvil' : 'furnace')}${melt ? 'Make' : 'Melt'}</button>`
  );
}
// The ware picked, else the first there is to spare
const meltPick = (list) => list.find((x) => x.what === ui.forge.what) || list[0];
// The count after a step of d: by fives from one, no more than is spare
function meltStep(n, d) {
  const { hh } = playedHouse(),
    x = meltPick(Sim.meltingView(st, hh.id) || []),
    most = Math.min(VB['sim/melting'].MELT.most, x ? x.spare : 1),
    now = Math.min(n, most);
  return Math.max(
    1,
    Math.min(most, now === 1 && d > 0 ? d : now % MELT_STEP && d < 0 ? now - (now % MELT_STEP) : now + d),
  );
}
const meltPicks = (list, x) =>
  list
    .map((y) => {
      const t = meltTasks().find((q) => q.what === y.what),
        name = forgeName(y),
        on = y === x;
      return (
        `<button type="button" class="u2-chip${on ? ' on' : ''}" data-hud="forgepick" data-what="${y.what}" aria-pressed="${on}" ` +
        `aria-label="${esc(name + (t ? `, in the plan: ${t.got} of ${t.n} melted` : `, ${y.spare} to spare`))}">` +
        `${goodIcon(y.good)}<b>${t ? `${t.got}/${t.n}` : y.spare}</b></button>`
      );
    })
    .join('');
// What melting n pieces of x gives and takes
function meltFacts(x, n, V) {
  const need = n * x.fuel,
    hours = Math.max(1, Math.round(n * x.hours)),
    metal = x.metal === 'metal/copper' ? 'copper' : 'iron',
    back = sellNeed(n * x.back);
  return [
    {
      k: 'metal',
      icon: goodIcon(x.metal),
      n: `+${back}`,
      label: `${cap(metal)} this gives back`,
      why: `The poorest pieces go first. They give back ${back} ${metal}; the rest is lost in the fire.`,
    },
    {
      k: 'charcoal',
      icon: goodIcon('charcoal'),
      n: `${sellNeed(need)}/${sellNeed(V.charcoal)}`,
      cls: need > V.charcoal + 1e-9 ? 'v2' : '',
      label: 'Charcoal: what this takes, of what is free',
      why: `This takes ${sellNeed(need)} charcoal, and ${sellNeed(V.charcoal)} is free to use.`,
    },
    {
      k: 'hours',
      icon: actIcon('clock'),
      n: `${hours}h`,
      label: 'Hours at the forge',
      why: `${plural(hours, 'hour')} at the forge, which count as practice at smithing.`,
    },
  ];
}
// The house's panel while it melts: {name, body, facts}, or null with no smithy
function meltView(hh) {
  const V = Sim.forgingView(st, hh.id),
    list = Sim.meltingView(st, hh.id);
  if (!V || !list) return null;
  const x = meltPick(list);
  if (!x)
    return {
      name: 'Melt down',
      body: `<div class="u2-forge"><div>Nothing to spare ${forgeTurn(hh)}</div></div>`,
      facts: [],
    };
  const n = Math.min(ui.forge.n, x.spare),
    t = meltTasks().find((q) => q.what === x.what),
    most = Math.min(VB['sim/melting'].MELT.most, x.spare),
    plan = t
      ? `<span class="u2-fact" title="In the plan: ${t.got} of ${t.n} melted">${actIcon('queue')}<b>${t.got}/${t.n}</b></span>`
      : `${forgeStep(-MELT_STEP, n <= 1)}<b>${n}</b>${forgeStep(MELT_STEP, n >= most)}` +
        `<button type="button" class="u2-chip go" data-hud="meltplan">${actIcon('plus')}Plan</button>`;
  return {
    name: `Melt down ${forgeName(x).toLowerCase()}`,
    body:
      `<div class="u2-forge"><div role="group" aria-label="What to melt down">${meltPicks(list, x)}</div>` +
      `${t ? '' : forgeCrew(hh, V)}<div>${plan}${forgeTurn(hh)}</div></div>`,
    facts: meltFacts(x, t ? t.n - t.got : n, V),
  };
}
// The pieces chosen as a task of the plan, given to the one chosen (only the head names another)
function meltPlan() {
  const { hh, f } = playedHouse(),
    V = Sim.forgingView(st, hh.id),
    x = meltPick(Sim.meltingView(st, hh.id) || []);
  if (!V || !x) return;
  const n = Math.min(ui.forge.n, x.spare),
    hand = hh.holder === st.player.pawn && V.hands.length ? { hand: forgeWho(V.hands) } : {};
  sayResult(
    playerPlan('add', { melting: f.house, what: x.what, n, ...hand }),
    `Added to the plan: ${plural(n, 'piece')} to melt down.`,
  );
}
Object.assign(UI_CLICKS, {
  forgemode: (d) => {
    const melt = d.melt === '1';
    ui.forge = { ...ui.forge, melt, n: melt ? 10 : 3 };
  },
  meltplan: () => meltPlan(),
});
