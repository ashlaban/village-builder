// @sys page/ui2goal: the household's goal (VB-2403): a workshop flagged where it cannot be begun yet, the act to do next in the alert
// column, and the way to it on a tap.
// The way is the game's (Sim.goalPath, sim/goalpath), drawn here and nowhere reckoned: goalFlag and goalWay may stand on any card.
// The work of the acts on the way: its name, by its job kind.
const GOAL_WORK = {
  dig: 'Dig',
  pick: 'Pick',
  quarry: 'Quarry',
  burncharcoal: 'Burn charcoal',
  smelt: 'Smelt iron',
  firewood: 'Cut firewood',
  wood: 'Fell',
};
const goalThing = (k) => (WORKSHOPS[k] ? WORKSHOPS[k].icon() : goodIcon(k));
const goalName = (k) => (WORKSHOPS[k] ? WORKSHOPS[k].label : sellName(k)).toLowerCase();
/**
 * An act of the way as the player may do it: its icon and words, and `to`, the attributes of the button that does it; `say`, more words
 * for it, where the label leaves something out; `planned`, it is in the plan already; neither, its work is not given out yet (a burning
 * from the next morning's review on).
 * @returns {{icon: string, label: string, to?: string, say?: string, planned?: boolean}}
 */
function goalAct(a, hh, f) {
  if (a.do === 'project')
    return {
      icon: actIcon('build'),
      label: `Build the ${goalName(a.what)}`,
      to: `data-hud="workshop" data-target="${esc(a.what)}"`,
    };
  if (a.do === 'decide') {
    const d = Sim.decisions(st, played()).find(
      (x) => x.key === a.key && JSON.stringify(x.args) === JSON.stringify(a.args),
    );
    return {
      icon: ICON.signpost,
      label: 'Send for it',
      ...(d ? { to: `data-hud="openDec" data-id="${esc(decId(d))}"` } : {}),
    };
  }
  if (a.do === 'buy') {
    const label = `Buy ${sellN(a.n)} ${goalName(a.good)}`;
    return {
      icon: goodIcon('cart'),
      label,
      say: `${label} of ${noticeFarm(a.from).name}, for ${plural(Math.round(a.price), 'ration')}`,
      to: `data-hud="buygood" data-hh="${a.from}" data-good="${esc(a.good)}"`,
    };
  }
  if (a.do === 'order') {
    const label = `Order ${sellN(a.n)} ${goalName(a.good)}`,
      first = a.builds ? '. They build a bloomery for it first' : '';
    return {
      icon: actIcon('purse'),
      label,
      say: `${label} of ${noticeFarm(a.from).name}, for ${plural(Math.round(a.price), 'ration')}${first}`,
      to: `data-hud="ordermade" data-hh="${a.from}" data-n="${a.n}"`,
    };
  }
  const icon = actIcon(KIND_ICON[a.kind] || a.kind),
    tasks = (planNow() || { tasks: [] }).tasks,
    n = Math.ceil(a.n - 1e-9);
  const of = a.good === 'stone' ? 'stone' : a.kind;
  if (of === 'dig' || of === 'stone') {
    const loads = Math.min(TRIPS[of].max(), n),
      label = `${GOAL_WORK[a.kind]} ${loads} ${goalName(a.good)}`;
    // an order of stone goes on from place to place, so it does wherever it is now
    return tripTask(of, a.tile) || (of === 'stone' && tasks.some((t) => t.kind === TRIPS.stone.goal))
      ? { icon, label, planned: true }
      : { icon, label, to: `data-hud="trips" data-of="${of}" data-tile="${a.tile}" data-n="${loads}"` };
  }
  const label = GOAL_WORK[a.kind] || cap(a.kind);
  if (a.kind === 'firewood')
    return tasks.some((t) => t.kind === 'firewood')
      ? { icon, label, planned: true }
      : { icon, label, to: 'data-hud="cutwood"' };
  if (a.kind === 'wood') {
    const { tile } = woodNear(f);
    if (tile < 0) return { icon, label };
    return fellTask(tile)
      ? { icon, label, planned: true }
      : { icon, label, to: `data-hud="fell" data-tile="${tile}" data-n="${Math.min(fellMax(tile), n)}"` };
  }
  const key = sellJob(hh, a.kind);
  if (!key) return { icon, label };
  return sellInPlan(key)
    ? { icon, label, planned: true }
    : { icon, label, to: `data-hud="planadd" data-target="${esc(key)}"` };
}
const goalActHTML = (x) =>
  `<button type="button" class="u2-chip go" ${x.to} title="${esc(x.say || x.label)}">${x.icon}<span>${esc(x.label)}</span></button>`;
// The same as a small mark at the end of its row: the act's button, the plan's icon once it is in the plan, an hourglass while it waits
const goalActMark = (x) =>
  x.to
    ? `<button type="button" class="u2-goaldo" ${x.to} aria-label="${esc(x.say || x.label)}" title="${esc(x.say || x.label)}">${x.icon}</button>`
    : `<i class="u2-goaldo off" title="${esc(`${x.label}: ${x.planned ? 'in the plan' : 'not yet'}`)}">${x.planned ? goodIcon('plan') : actIcon('wait')}</i>`;
// An act that is a deal with a neighbour stands on a line of its own, with what it costs before it is made: how much and of which farm, the
// workshop built for it first, the price, and its button
const goalDeal = (a) => a.do === 'buy' || a.do === 'order';
const goalDealHTML = (a, x) =>
  `<span class="u2-aico">${x.icon}</span><span class="u2-goalname">${sellN(a.n)} · ${esc(noticeFarm(a.from).name)}</span>` +
  (a.builds ? `<i title="They build a bloomery for it first">${goalThing('furnace/bloomery')}</i>` : '') +
  `<span class="u2-anum">${sellN(a.price)}${goodIcon('grain')}</span>` +
  `<button type="button" class="u2-chip go" ${x.to} aria-label="${esc(x.say)}" title="${esc(x.say)}">${a.do === 'buy' ? 'Buy' : 'Order'}</button>`;
// The way to step `s` as rows: each thing it needs, how much is held of how much and, short, the act that gives it at the row's end; what
// that act needs in its turn stands under it, a step further in, and why nothing can be done, in words.
// `acts`, the acts of the whole way (Sim.nextActs): one asked in two rows does for both, the most that either asks.
function goalRows(s, hh, f, acts, deep = 0) {
  const row = (cls, html) => `<li class="${cls}" style="--deep:${deep}">${html}</li>`;
  return s.needs
    .map((p) => {
      const n = p.sort === 'place' ? '' : `${sellNeed(Math.min(p.have, p.need))}/${sellNeed(p.need)}`,
        name = `<span class="u2-aico">${goalThing(p.k)}</span><span class="u2-goalname">${esc(cap(goalName(p.k)))}</span>`;
      if (p.met) return row('met', `${name}<span class="u2-anum">${n}</span><i class="u2-goaldo off">✓</i>`);
      const whole = (a) =>
          acts.find((x) => x.do === 'work' && x.kind === a.kind && x.good === a.good && x.tile === a.tile) || a,
        open = p.ways.filter((x) => x.state === 'now'),
        now = open.filter((x) => !goalDeal(x.act)).map((x) => goalActMark(goalAct(whole(x.act), hh, f)));
      return (
        row('short', `${name}<span class="u2-anum">${n}</span>${now.join('')}`) +
        open
          .filter((x) => goalDeal(x.act))
          .map((x) => `<li class="deal" style="--deep:${deep + 1}">${goalDealHTML(x.act, goalAct(x.act, hh, f))}</li>`)
          .join('') +
        p.ways
          .filter((x) => x.state !== 'now')
          .map((x) => goalShut(x, hh, f, acts, deep + 1))
          .join('')
      );
    })
    .join('');
}
// A way not open yet: what it needs, or why it is shut
function goalShut(way, hh, f, acts, deep) {
  const say = (icon, words) =>
    `<li class="shut" style="--deep:${deep}"><span>${icon}</span><span>${esc(cap(words))}</span></li>`;
  if (way.act.do === 'decide') {
    const why = way.needs.filter((p) => !p.met).map((p) => p.k);
    return say(ICON.signpost, `Send for it: ${why.join(', ') || 'not yet'}`);
  }
  if (way.act.do === 'buy')
    return say(goodIcon('cart'), way.act.from < 0 ? `${sellN(way.act.n)} ${way.why}` : `Buy it: ${way.why}`);
  if (way.act.do === 'order')
    return say(actIcon('purse'), `${sellN(way.act.n)} ordered of ${noticeFarm(way.act.from).name}: ${way.why}`);
  return way.needs.length
    ? goalRows(way, hh, f, acts, deep)
    : say(actIcon(way.state === 'held' ? 'wait' : 'no'), way.why || 'not yet');
}
const goalWay = (hh, what) => {
  const s = Sim.goalPath(st, hh.id, what),
    f = st.farmsteads[hh.farmstead];
  return s ? `<ul class="u2-alist u2-goalway">${goalRows(s, hh, f, Sim.nextActs(s))}</ul>` : '';
};
// The flag that makes workshop `what` the goal, or takes it back: on the card of one that cannot be begun yet (page/ui2tray)
const goalFlag = (hh, what) => {
  const on = Sim.goalOf(st, hh) === what;
  return (
    `<button type="button" class="u2-chip u2-goalflag" data-hud="setgoal" data-target="${on ? '' : esc(what)}">` +
    `${actIcon('flag')}<span>${on ? 'Drop the goal' : 'Make it the goal'}</span></button>`
  );
};
// The goal's entry: the act to do next as its icon, the first open to the player, else the goal's own with why there is none; and what it
// unfolds, `goal`: its name, the same act, and the way. It is made with the entry, so that the column is drawn again when any of it changes.
conditionAlert('goal', {
  level: 'info',
  check: () => {
    const { id, hh, f } = playedHouse(),
      what = hh && hh.holder === id ? Sim.goalOf(st, hh) : null,
      s = what === null ? null : Sim.goalPath(st, hh.id, what);
    if (!s) return null;
    const acts = Sim.nextActs(s).map((a) => goalAct(a, hh, f));
    return { what, hh, next: acts.find((x) => x.to), any: acts.length > 0, never: s.state === 'never' };
  },
  look: ({ what, hh, next, any, never }) => {
    const why = any
      ? 'What can be done is in the plan'
      : never
        ? 'It cannot be made by your own work here'
        : 'It has to wait';
    return {
      icon: (next ? next.icon : goalThing(what)) + `<i class="u2-goalmark">${actIcon('flag')}</i>`,
      n: '',
      line: `Goal: ${goalName(what)}. ${next ? `Next: ${next.label.toLowerCase()}` : why}`,
      goal:
        `<div class="u2-abody u2-ypanel side a0 u2-goal"><header><h2>${goalThing(what)} ${esc(cap(goalName(what)))}</h2></header>` +
        `<div class="u2-goalnext">${next ? goalActHTML(next) : `<p class="u2-ywords">${why}.</p>`}</div>` +
        `${goalWay(hh, what)}${goalFlag(hh, what)}</div>`,
    };
  },
});
Object.assign(UI_CLICKS, {
  ordermade: (d, b, id) => {
    const r = Sim.command(st, {
      actor: id,
      verb: 'orderMade',
      target: +d.hh,
      args: { n: +d.n },
      source: 'player',
    });
    sayResult(r, `Ordered of ${noticeFarm(+d.hh).name}, who will be at it for a while.`);
    alertsStale();
    redraw('all');
  },
  setgoal: (d, b, id) => {
    const r = Sim.command(st, { actor: id, verb: 'setGoal', args: { what: d.target || null }, source: 'player' });
    if (r !== true) return sayResult(r);
    if (!d.target) ui.yinfo = null;
    ui.msg = null;
    alertsStale();
    redraw('all');
  },
});
