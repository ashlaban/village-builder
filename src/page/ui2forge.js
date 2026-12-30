// @sys page/ui2forge: the Forge act on the house's ring (VB-2414): what the household's own smithy makes for its store, and who works at it
// ======== the forge: the head chooses what is made there, and how many, whether or not anyone has asked for it ========
// Kim, 28 Dec 2026: "The player should be able to just make the smithing goods if they want." Forge stands on the ring of a house with a
// smithy of its own. Its tap turns the house's panel into the forge's, laid out as the Trade tab is (page/ui2sell; Kim, 30 Dec 2026:
// "the same style as the rest of the game"): a thin row a thing, with how many are in store or its count in the plan; a tap unfolds it, the
// other rows folded away meanwhile so that the panel stays clear of the top of a phone, to how many to make (the number pulled up and
// down, page/ui2place), who works there with their skill, and the metal, the charcoal and the hours it takes, red where the household has
// less. "Plan" adds the task forging (sim/forging). The bar at its foot has two tabs,
// Make and Melt down (page/ui2melt), whose rows and unfold are the same.
// ui.forge, page state only: {what: the row unfolded or null, n: how many, who: the pawn that works, or null for the best smith, melt}.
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
// The faces of those who may work there, each with its skill in hundredths; only the head gives the work to another
function forgeCrew(hh, V) {
  if (hh.holder !== st.player.pawn || !V.hands.length) return '';
  const who = forgeWho(V.hands),
    faces = V.hands.map(({ id, skill }) => {
      const n = Math.round(100 * skill),
        say = esc(`${st.pawns[id].given} works at the forge, skill ${n} of 100`);
      return (
        `<button type="button" data-hud="forgewho" data-pawn="${id}" aria-pressed="${id === who}" aria-label="${say}" title="${say}">` +
        `<i class="u2-aface">${faceImg(id, 'face')}</i><b>${n}</b></button>`
      );
    });
  return `<div class="u2-sellgoers" role="group" aria-label="Who works at the forge">${faces.join('')}</div>`;
}
const forgeHours = (n) => {
  const hours = Math.max(1, Math.round(n));
  return {
    k: 'hours',
    icon: actIcon('clock'),
    n: `${hours}h`,
    label: 'Hours at the forge',
    why: `${plural(hours, 'hour')} at the forge, which count as practice at smithing.`,
  };
};
// What the work takes of a stuff, of what is free; red where that is less
const forgeTakes = (k, good, name, need, have) => ({
  k,
  icon: goodIcon(good),
  n: `${sellNeed(need)}/${sellNeed(have)}`,
  cls: need > have + 1e-9 ? 'v2' : '',
  label: `${name}: what this takes, of what is free`,
  why:
    `This takes ${sellNeed(need)} ${name.toLowerCase()}, and ${sellNeed(have)} is free to use.` +
    (need > have + 1e-9 ? ' The work waits for the rest.' : ''),
});
// The chips of what `n` pieces of ware W take, of what is free
function forgeFacts(V, W, n) {
  const copper = W.metal === 'metal/copper';
  return [
    forgeTakes('metal', W.metal, copper ? 'Copper' : 'Iron', n * W.takes, copper ? V.copper : V.iron),
    forgeTakes('charcoal', 'charcoal', 'Charcoal', n * W.fuel, V.charcoal),
    forgeHours(n * W.hours),
  ];
}
// A thing's row, and its unfold where it is the open one. X: {what, good, have: its pieces at home (to spare, when melting), done: "made"
// or "melted", t: its task in the plan if any, most: the most one task takes, facts(n): what n pieces take, plan: the act that plans it}
function forgeRow(hh, V, X) {
  const { what, t } = X,
    open = ui.forge.what === what,
    name = forgeName(X),
    n = Math.min(ui.forge.n, X.most),
    planned = t ? `, in the plan: ${t.got} of ${t.n} ${X.done}` : '',
    say = `${name}: ${X.have} ${ui.forge.melt ? 'to spare' : 'in store'}${planned}`,
    row =
      `<li class="u2-sellrow u2-forgerow"><button type="button" data-hud="forgepick" data-what="${what}" aria-expanded="${open}" ` +
      `aria-label="${esc(say)}">` +
      `<span class="u2-aico">${goodIcon(X.good)}</span><span>${esc(name)}</span>` +
      `<small>${t ? `${goodIcon('plan')}${t.got}/${t.n}` : ''}</small><b>${X.have}</b></button></li>`;
  if (!open) return row;
  const facts = X.facts(t ? t.n - t.got : n),
    chips = `<div class="u2-forgetakes"><div class="u2-facts">${factChips(facts, 'cinfo')}</div></div>`;
  return (
    `${row}<li class="u2-forging">` +
    (t ? '' : pullNumber({ tile: 0, of: 'forge', n, max: X.most, label: name })) +
    `<div>${t ? '' : forgeCrew(hh, V)}${chips}</div>${factWords(facts, 'cinfo')}</li>` +
    `<li class="u2-sellacts">${sellAct(`data-hud="forgepick" data-what="${what}" aria-label="Back to the list"`, actIcon('back'), '')}` +
    `${t ? '' : sellAct(`data-hud="${X.plan}"`, goodIcon('plan'), 'Plan', ' go')}</li>`
  );
}
// The bar at the panel's foot: what is made there, or melted down
const forgeTabs = () =>
  [
    { k: 'make', icon: actIcon('anvil'), n: 'Make', label: 'Make for the store' },
    { k: 'melt', icon: actIcon('furnace'), n: 'Melt down', label: 'Melt down spare pieces' },
  ].map((x) => ({ ...x, hud: 'forgemode', on: (x.k === 'melt') === !!ui.forge.melt }));
// The house's panel as the forge's while it is open: {name, body, facts}, or null.
function forgeView(hh) {
  const V = ui.forge && Sim.forgingView(st, hh.id);
  if (!V) return null;
  const melt = !!ui.forge.melt,
    all = melt ? meltRows(hh, V) : makeRows(hh, V),
    rows = all.some((X) => X.what === ui.forge.what) ? all.filter((X) => X.what === ui.forge.what) : all;
  return {
    name: 'Forge',
    body:
      `<div class="u2-atab u2-forge"><section class="u2-aseg">` +
      sellHead(actIcon('barn'), melt ? 'To spare' : 'In store') +
      (rows.length
        ? `<ul class="u2-alist u2-sell">${rows.map((X) => forgeRow(hh, V, X)).join('')}</ul>`
        : '<p class="u2-anone">Nothing to spare</p>') +
      '</section></div>',
    facts: forgeTabs(),
  };
}
const makeRows = (hh, V) =>
  forgeWares(V).map((W) => ({
    ...W,
    have: Math.floor(VB['sim/stores'].heldOf(hh, W.good) + 1e-9),
    done: 'made',
    t: forgeTasks().find((x) => x.what === W.what),
    most: VB['sim/forging'].FORGING_MAX,
    facts: (n) => forgeFacts(V, W, n),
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
    ui.forge = ui.forge ? null : { what: null, n: 3, who: null }; // the house's panel turns into the forge's, or back
    ui.cinfo = ui.cull = null;
  },
  forgepick: (d) => {
    ui.forge.what = ui.forge.what === d.what ? null : d.what; // one row open, alone; a tap on it brings the others back
    ui.cinfo = null;
  },
  forgewho: (d) => (ui.forge.who = +d.pawn),
  forgemode: (d) => {
    const melt = d.k === 'melt';
    if (melt === !!ui.forge.melt) return;
    ui.forge = { ...ui.forge, what: null, melt, n: melt ? 10 : 3 };
    ui.cinfo = null;
  },
  forgeplan: () => ui.forge?.what && forgeAdd('forging', ui.forge.what, ui.forge.n, 'forge'),
});
