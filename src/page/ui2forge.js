// @sys page/ui2forge: the Forge act on the house's ring (VB-2414): what the household's own smithy makes for its store, and who works at it
// ======== the forge: the head chooses what is made there, and how many, whether or not anyone has asked for it ========
// Kim, 28 Dec 2026: "The player should be able to just make the smithing goods if they want." Forge stands on the ring of a house with a
// smithy of its own. Its tap turns the house's panel into the forge's, under its plain title and in sections made of the stores' thin
// rows (Kim, 30 Dec 2026): the thing to make, an icon each and the one picked by name with how many are in store; how many, a number
// pulled up and down (page/ui2place); what that needs, of what is free, red where the household has less; and the steps to it: the work
// that brings what is short, then the forging, its hours and its smith, whose face unfolds the others. "Plan" adds the task forging
// (sim/forging). Make and Melt beside the title turn it to melting down (page/ui2melt), in the same sections.
// ui.forge, page state only: {what: the thing picked, n: how many, who: the pawn that works, or null for the best smith, crew: whether
// the others who could work are unfolded, melt}.
const forgeName = (W) => STORE_NAMES[W.good] || cap(W.good.split('/').pop());
const forgeTasks = (kind = 'forging') => (planNow() || { tasks: [] }).tasks.filter((t) => t.kind === kind);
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
// The things that can be made, copper's only where the household has copper
const forgeWares = (V) => V.wares.filter((W) => W.metal === 'metal/iron' || V.copper > 0);
const forgeFace = ({ id, skill }, hud, on) => {
  const n = Math.round(100 * skill),
    say = esc(`${st.pawns[id].given} works at the forge, skill ${n} of 100`);
  return (
    `<button type="button" data-hud="${hud}" data-pawn="${id}" aria-pressed="${on}" aria-label="${say}" title="${say}">` +
    `<i class="u2-aface">${faceImg(id, 'face')}</i>${hud === 'forgewho' ? `<b>${n}</b>` : ''}</button>`
  );
};
// The work of the last step: its hours and who does it, the best smith if none is picked; only the head gives it to another
function forgeStep(hh, V, k, name, hours, t) {
  const h = `${Math.max(1, Math.round(hours))}h`,
    may = !t && hh.holder === st.player.pawn && V.hands.length > 0,
    who = may ? V.hands.find((x) => x.id === forgeWho(V.hands)) : null;
  return (
    placeRow(
      String(k),
      name,
      h + (who ? `<span class="u2-sellgoers">${forgeFace(who, 'forgecrew', true)}</span>` : ''),
      `${h} at the forge, which count as practice at smithing`,
    ) +
    (who && ui.forge.crew
      ? `<li class="u2-sellgoers" role="group" aria-label="Who works at the forge">${V.hands.map((x) => forgeFace(x, 'forgewho', x === who)).join('')}</li>`
      : '')
  );
}
// What the work needs of a stuff: the amount, and what is free of it, small; red where that is less
const forgeNeeds = (x) =>
  placeRow(
    goodIcon(x.good),
    esc(cap(sellStuff(x.good))),
    `<span${x.need > x.have + 1e-9 ? ' class="o-1"' : ''}>${sellNeed(x.need)}</span><small> of ${sellNeed(x.have)}</small>`,
    `Takes ${sellNeed(x.need)} ${sellStuff(x.good)}; ${sellNeed(x.have)} is free to use`,
  );
// A step that brings what is short: its work put in the plan by a tap, or in it already
function forgeBring(hh, k, good) {
  const [kind, name] = LACK_WORK[good],
    key = sellJob(hh, kind);
  return placeRow(
    String(k),
    name,
    !key
      ? '<small>not yet</small>'
      : sellInPlan(key)
        ? `<small>${goodIcon('plan')}</small>`
        : `<button type="button" class="u2-goaldo" data-hud="planadd" data-target="${esc(key)}" ` +
          `aria-label="${esc(`${name}: put in the plan`)}">${actIcon('plus')}</button>`,
    key ? '' : `Nothing at home to ${name.toLowerCase()} with`,
  );
}
// Make and Melt, beside the title
const forgeTabs = () =>
  `<div class="u2-forgebar"><div class="u2-facts">${factChips(
    [
      { k: 'make', icon: '', n: 'Make', label: 'Make things of iron and copper' },
      { k: 'melt', icon: '', n: 'Melt', label: 'Melt down spare pieces' },
    ].map((x) => ({ ...x, hud: 'forgemode', on: (x.k === 'melt') === !!ui.forge.melt })),
    'cinfo',
  )}</div></div>`;
// The house's panel as the forge's while it is open: {name, aside, body, facts}, or null.
function forgeView(hh) {
  const V = ui.forge && Sim.forgingView(st, hh.id);
  if (!V) return null;
  const melt = !!ui.forge.melt,
    all = melt ? meltRows(hh, V) : makeRows(hh, V),
    X = all.find((x) => x.what === ui.forge.what) || all[0];
  return {
    name: 'Forge',
    aside: forgeTabs(),
    body: `<div class="u2-atab u2-forge">${X ? forgeBody(hh, V, all, X, melt) : '<p class="u2-anone">Nothing to spare</p>'}</div>`,
    facts: [],
  };
}
// The sections. X, the thing picked: {what, good, have: its pieces at home (to spare, when melting), t: its task in the plan if any,
// most: the most one task takes, needs(n): what n pieces take, gives(n): the metal they give back, hours: one piece's, work, plan: its act}
function forgeBody(hh, V, all, X, melt) {
  const { t } = X,
    n = Math.min(ui.forge.n, X.most),
    todo = t ? t.n - t.got : n,
    needs = X.needs(todo),
    short = needs.filter((x) => x.need > x.have + 1e-9),
    picks = all.map((x) => ({
      k: x.what,
      icon: goodIcon(x.good),
      n: '',
      label: forgeName(x),
      hud: 'forgepick',
      on: x === X,
    }));
  return (
    `<section class="u2-aseg" data-seg="what">` +
    `<div class="u2-forgebar"><div class="u2-facts">${factChips(picks, 'cinfo')}</div></div><div class="u2-forgen">` +
    `<span><b>${esc(forgeName(X))}</b><small>${X.have} ${melt ? 'to spare' : 'in store'}</small></span>` +
    (t
      ? `<span class="u2-forgeplanned" title="In the plan">${goodIcon('plan')}<b>${t.got}/${t.n}</b></span>`
      : pullNumber({ tile: 0, of: 'forge', n, max: X.most, label: forgeName(X) })) +
    '</div></section>' +
    placeSeg(
      'needs',
      actIcon('barn'),
      melt ? 'Takes and gives' : 'Needs',
      needs.map(forgeNeeds).join('') + (X.gives ? X.gives(todo) : ''),
    ) +
    placeSeg(
      'steps',
      goodIcon('plan'),
      'Steps',
      short.map((x, i) => forgeBring(hh, i + 1, x.good)).join('') +
        forgeStep(hh, V, short.length + 1, X.work, todo * X.hours, t),
    ) +
    (t ? '' : `<div class="u2-sellacts">${sellAct(`data-hud="${X.plan}"`, goodIcon('plan'), 'Plan', ' go')}</div>`)
  );
}
const makeRows = (hh, V) =>
  forgeWares(V).map((W) => ({
    ...W,
    have: Math.floor(VB['sim/stores'].heldOf(hh, W.good) + 1e-9),
    t: forgeTasks().find((x) => x.what === W.what),
    most: VB['sim/forging'].FORGING_MAX,
    needs: (n) => [
      { good: W.metal, need: n * W.takes, have: W.metal === 'metal/copper' ? V.copper : V.iron },
      { good: 'charcoal', need: n * W.fuel, have: V.charcoal },
    ],
    work: 'Forge',
    plan: 'forgeplan',
  }));
// `n` pieces as a task of the plan, given to the one chosen (only the head names another)
function forgeAdd(kind, what, n, said) {
  const { hh, f } = playedHouse(),
    V = Sim.forgingView(st, hh.id),
    hand = V && hh.holder === st.player.pawn && V.hands.length ? { hand: forgeWho(V.hands) } : {};
  if (V)
    sayResult(
      playerPlan('add', { [kind]: f.house, what, n, ...hand }),
      `Added to the plan: ${plural(n, 'piece')} to ${said}.`,
    );
}
Object.assign(UI_CLICKS, {
  forge: () => {
    ui.forge = ui.forge ? null : { what: 'axe', n: 3, who: null }; // the house's panel turns into the forge's, or back
    ui.cinfo = ui.cull = null;
  },
  forgepick: (d) => (ui.forge.what = d.k),
  forgecrew: () => (ui.forge.crew = !ui.forge.crew),
  forgewho: (d) => {
    ui.forge.who = +d.pawn;
    ui.forge.crew = false;
  },
  forgemode: (d) => {
    const melt = d.k === 'melt';
    if (melt !== !!ui.forge.melt) ui.forge = { ...ui.forge, melt, n: melt ? 10 : 3 };
  },
  forgeplan: () => ui.forge && forgeAdd('forging', ui.forge.what, ui.forge.n, 'forge'),
});
