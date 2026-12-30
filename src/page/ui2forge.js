// @sys page/ui2forge: the Forge act on the house's ring (VB-2414): what the household's own smithy makes for its store, and who works at it
// ======== the forge: the head chooses what is made there, and how many, whether or not anyone has asked for it ========
// Kim, 28 Dec 2026: "The player should be able to just make the smithing goods if they want." Forge stands on the ring of a house with a
// smithy of its own. Its tap turns the house's panel into the forge's: an icon a thing that can be made, one of them picked; how many to
// make; the faces of those who may work there with their skill, the best smith first; and the metal, the charcoal and the
// hours the choice takes, red where the household has less. "Plan" adds the task forging (sim/forging).
// ui.forge, page state only: {what: the thing picked, n: how many, who: the pawn that works, or null for the best smith}.
const forgeName = (W) => STORE_NAMES[W.good] || cap(W.good.split('/').pop());
const forgeTasks = () => (planNow() || { tasks: [] }).tasks.filter((t) => t.kind === 'forging');
// The icon of a task of the plan that forges, its ware's own, and its name; null for any other
const forgeWare = (t) => (t.kind === 'forging' && t.what ? VB['sim/forging'].WARES[t.what]() : null);
const forgeNoun = (t) => (forgeWare(t) ? `Forging: ${forgeName(forgeWare(t)).toLowerCase()}` : '');
// The Forge act of the house's ring, or null with no smithy of its own.
function forgeAct(hh) {
  if (!planNow() || !Sim.forgingView(st, hh.id)) return null;
  return act({ hud: 'forge' }, actIcon('anvil'), 'Forge', {
    group: 'home',
    say: 'Forge: choose what the smithy makes',
  });
}
// Who works: the one picked, else the best smith
const forgeWho = (hands) => (hands.some((h) => h.id === ui.forge.who) ? ui.forge.who : hands[0].id);
// The things that can be made, an icon each, copper's only where the household has copper; one already in the plan with its count
const forgeWares = (V) => V.wares.filter((W) => W.metal === 'metal/iron' || V.copper > 0);
function forgePicks(V) {
  const planned = forgeTasks();
  return forgeWares(V)
    .map((W) => {
      const t = planned.find((x) => x.what === W.what),
        name = forgeName(W),
        on = W.what === ui.forge.what;
      return (
        `<button type="button" class="u2-chip${on ? ' on' : ''}" data-hud="forgepick" data-what="${W.what}" aria-pressed="${on}" ` +
        `aria-label="${esc(name + (t ? `, in the plan: ${t.got} of ${t.n} made` : ''))}">${goodIcon(W.good)}${t ? `<b>${t.got}/${t.n}</b>` : ''}</button>`
      );
    })
    .join('');
}
// The faces of those who may work there, each with its skill in hundredths; only the head gives the work to another
const forgeFaces = (hands, who) =>
  hands
    .map(({ id, skill }) => {
      const n = Math.round(100 * skill);
      return (
        `<button type="button" class="u2-chip${id === who ? ' on' : ''}" data-hud="forgewho" data-pawn="${id}" aria-pressed="${id === who}" ` +
        `aria-label="${esc(`${st.pawns[id].given} works at the forge, skill ${n} of 100`)}">` +
        `<img class="u2-aface" src="${faceOf(id)}" alt=""><b>${n}</b></button>`
      );
    })
    .join('');
// The chips of what `n` pieces of ware W take, of what is free
function forgeFacts(V, W, n) {
  const takes = (k, icon, name, need, have) => ({
      k,
      icon,
      n: `${sellNeed(need)}/${sellNeed(have)}`,
      cls: need > have + 1e-9 ? 'v2' : '',
      label: `${name}: what this takes, of what is free`,
      why:
        `This takes ${sellNeed(need)} ${name.toLowerCase()}, and ${sellNeed(have)} is free to use.` +
        (need > have + 1e-9 ? ' The work waits for the rest.' : ''),
    }),
    hours = Math.max(1, Math.round(n * W.hours)),
    copper = W.metal === 'metal/copper';
  return [
    takes('metal', goodIcon(W.metal), copper ? 'Copper' : 'Iron', n * W.takes, copper ? V.copper : V.iron),
    takes('charcoal', goodIcon('charcoal'), 'Charcoal', n * W.fuel, V.charcoal),
    {
      k: 'hours',
      icon: actIcon('clock'),
      n: `${hours}h`,
      label: 'Hours at the forge',
      why: `${plural(hours, 'hour')} at the forge, which count as practice at smithing.`,
    },
  ];
}
// The row of those who may work, for the head to pick from; nothing for another member
const forgeCrew = (hh, V) =>
  hh.holder === st.player.pawn && V.hands.length
    ? `<div role="group" aria-label="Who works at the forge">${forgeFaces(V.hands, forgeWho(V.hands))}</div>`
    : '';
// A step of the count, by d pieces
const forgeStep = (d, off) =>
  `<button type="button" class="u2-chip u2-cstep" data-hud="forgestep" data-d="${d}"${off ? ' disabled' : ''} ` +
  `aria-label="${Math.abs(d) === 1 ? 'One' : Math.abs(d)} ${d > 0 ? 'more' : 'fewer'}">${d > 0 ? '+' : '−'}</button>`;
// The house's panel as the forge's while it is open: {name, body, facts}, or null.
function forgeView(hh) {
  if (ui.forge?.melt) return meltView(hh); // the same panel, melting down what is spare (page/ui2melt)
  const V = ui.forge && Sim.forgingView(st, hh.id);
  if (!V) return null;
  const W = forgeWares(V).find((x) => x.what === ui.forge.what) || V.wares[0],
    { n } = ui.forge,
    t = forgeTasks().find((x) => x.what === W.what),
    held = Math.floor(VB['sim/stores'].heldOf(hh, W.good) + 1e-9),
    plan = t
      ? `<span class="u2-fact" title="In the plan: ${t.got} of ${t.n} made">${actIcon('queue')}<b>${t.got}/${t.n}</b></span>`
      : `${forgeStep(-1, n <= 1)}<b>${n}</b>${forgeStep(1, n >= VB['sim/forging'].FORGING_MAX)}` +
        `<button type="button" class="u2-chip go" data-hud="forgeplan">${actIcon('plus')}Plan</button>`;
  return {
    name: `Forge ${forgeName(W).toLowerCase()}`,
    body:
      `<div class="u2-forge"><div role="group" aria-label="What to forge">${forgePicks(V)}</div>` +
      (t ? '' : forgeCrew(hh, V)) +
      `<div>${plan}${forgeTurn(hh)}</div></div>`,
    facts: [
      {
        k: 'store',
        icon: goodIcon(W.good),
        n: String(held),
        label: `${forgeName(W)} in store`,
        why: `${plural(held, 'piece')} in store: to use, to sell or to give.`,
      },
      ...forgeFacts(V, W, t ? t.n - t.got : n),
    ],
  };
}
// The pieces chosen as a task of the plan, given to the one chosen (only the head names another)
function forgePlan() {
  const { hh, f } = playedHouse(),
    V = ui.forge && Sim.forgingView(st, hh.id);
  if (!V) return;
  const { what, n } = ui.forge,
    hand = hh.holder === st.player.pawn && V.hands.length ? { hand: forgeWho(V.hands) } : {};
  sayResult(
    playerPlan('add', { forging: f.house, what, n, ...hand }),
    `Added to the plan: ${plural(n, 'piece')} to forge.`,
  );
}
Object.assign(UI_CLICKS, {
  forge: () => {
    ui.forge = ui.forge ? null : { what: 'axe', n: 3, who: null }; // the house's panel turns into the forge's, or back
    ui.cinfo = ui.cull = null;
  },
  forgepick: (d) => (ui.forge.what = d.what),
  forgestep: (d) =>
    (ui.forge.n = ui.forge.melt
      ? meltStep(ui.forge.n, +d.d)
      : Math.max(1, Math.min(VB['sim/forging'].FORGING_MAX, ui.forge.n + +d.d))),
  forgewho: (d) => (ui.forge.who = +d.pawn),
  forgeplan: () => forgePlan(),
});
