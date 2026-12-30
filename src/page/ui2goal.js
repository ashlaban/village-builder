// @sys page/ui2goal: the household's goal (VB-2403): a building flagged where it cannot be begun yet, or a child on its panel, the act to do next in the alert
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
// A thing of the way: a workshop, a building of the house or yard ('home/' and what the ladder calls it), the land for one, or a good
const goalHome = (k) => (k.startsWith('home/') ? k.slice(5) : null);
// What a child settled (sim/childgoal) and a village mill (sim/millgoal) need, with icon and name; the goal `child/<pawn>` has the child's face
const goalKid = (k) => (/^child\/\d/.test(k) ? +k.slice(6) : null);
const GOAL_OWN = {
  'child/farm': { icon: () => goodIcon('torp'), name: 'a farm' },
  'child/age': { icon: () => actIcon('clock'), name: 'age' },
  'child/match': { icon: () => goodIcon('courting'), name: 'a match' },
  mill: { icon: () => actIcon('mill'), name: 'a mill for the village' },
  'mill/farms': { icon: () => actIcon('home'), name: 'farms in the village' },
  'mill/yes': { icon: () => actIcon('village'), name: 'the village’s yes' },
};
const goalThing = (k) => {
  const what = goalHome(k),
    kid = goalKid(k);
  if (kid !== null) return faceImg(kid, 'face') || actIcon('me');
  if (GOAL_OWN[k]) return GOAL_OWN[k].icon();
  if (what) return what === 'land' ? goodIcon('tile') : ladderOf(what).icon();
  return WORKSHOPS[k] ? WORKSHOPS[k].icon() : goodIcon(k);
};
const goalName = (k) => {
  const what = goalHome(k),
    kid = goalKid(k);
  if (kid !== null) return `a farm for ${st.pawns[kid].given}`;
  if (GOAL_OWN[k]) return GOAL_OWN[k].name;
  if (what) return what === 'land' ? 'land beside the yard' : ladderOf(what).name.toLowerCase();
  return (WORKSHOPS[k] ? WORKSHOPS[k].label : sellName(k)).toLowerCase();
};
// The head's acts for a child: a farm's place chosen in the build menu, its match and its grant on the child's own panel (page/ui2torp)
const goalKidAct = ({ act, id }) =>
  act === 'farm'
    ? { icon: goodIcon('torp'), label: 'Choose a place for the farm', to: `data-hud="torpsite" data-pawn="${id}"` }
    : {
        ...(act === 'match'
          ? { icon: goodIcon('courting'), label: 'Arrange a marriage' }
          : { icon: goodIcon('torp'), label: 'Grant the farm' }),
        to: `data-hud="goalkid" data-k="${act}" data-pawn="${id}"`,
      };
// The acts for the village's mill: one given by the household, on its card in the build menu; a place chosen for one more farm,
// and that farm given to its people
const goalMillAct = ({ act, kind, tile }) =>
  act === 'let'
    ? { icon: goodIcon('torp'), label: 'Choose who gets the farm', to: `data-hud="torpshow" data-tile="${tile}"` }
    : act === 'gift'
      ? { icon: actIcon('mill'), label: 'Give the mill yourself', to: `data-hud="goalbuild" data-k="${kind}"` }
      : { icon: goodIcon('torp'), label: 'Choose a place for a farm', to: 'data-hud="torpsite" data-pawn=""' };
/**
 * An act of the way as the player may do it: its icon and words, and `to`, the attributes of the button that does it; `say`, more words
 * for it, where the label leaves something out; `planned`, it is in the plan already; neither, its work is not given out yet (a burning
 * from the next morning's review on).
 * @returns {{icon: string, label: string, to?: string, say?: string, planned?: boolean}}
 */
function goalAct(a, hh, f) {
  if (a.do === 'child') return goalKidAct(a);
  if (a.do === 'mill') return goalMillAct(a);
  if (a.do === 'project')
    return {
      icon: actIcon('build'),
      label: `Build the ${goalName(a.what)}`,
      to: `data-hud="workshop" data-target="${esc(a.what)}"`,
    };
  // a building of the house or yard, and the land for a great house: their card in the build menu
  if (a.do === 'build')
    return {
      icon: ladderOf(a.what).icon(),
      label: `Build the ${goalName(`home/${a.what}`)}`,
      to: `data-hud="goalbuild" data-k="${esc(a.what)}"`,
    };
  if (a.do === 'land')
    return {
      icon: actIcon('offer'),
      label: 'Buy land beside the yard',
      say: `Buy land beside the yard of ${noticeFarm(a.from).name}, for ${plural(Math.round(a.price), 'ration')}`,
      to: 'data-hud="goalbuild" data-k="hall"',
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
      const n =
          p.sort === 'place' || p.sort === 'social' ? '' : `${sellNeed(Math.min(p.have, p.need))}/${sellNeed(p.need)}`,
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
    `<li class="shut" style="--deep:${deep}"><span>${icon}</span><span>${esc(cap(plainWords(words)))}</span></li>`;
  if (way.act.do === 'decide') {
    const why = way.needs.filter((p) => !p.met).map((p) => p.k);
    return say(ICON.signpost, `Send for it: ${why.join(', ') || 'not yet'}`);
  }
  if (way.act.do === 'buy')
    return say(goodIcon('cart'), way.act.from < 0 ? `${sellN(way.act.n)} ${way.why}` : `Buy it: ${way.why}`);
  if (way.act.do === 'order')
    return say(actIcon('purse'), `${sellN(way.act.n)} ordered of ${noticeFarm(way.act.from).name}: ${way.why}`);
  return way.needs.some((p) => !p.met)
    ? goalRows(way, hh, f, acts, deep)
    : say(actIcon(way.state === 'held' ? 'wait' : 'no'), way.why || 'not yet');
}
const goalWayOf = (hh, s) =>
  s ? `<ul class="u2-alist u2-goalway">${goalRows(s, hh, st.farmsteads[hh.farmstead], Sim.nextActs(s))}</ul>` : '';
const goalWay = (hh, what) => goalWayOf(hh, Sim.goalPath(st, hh.id, what));
// The goal that item x of the build menu would be (page/ui2tray), or null: a workshop or a building of the farm's own that waits for something,
// or the village's mill
const goalKey = (x) => {
  const { hh, f } = playedHouse(),
    { GOALS } = VB['sim/goal'],
    mill = x.k === 'mill' || x.k === 'windmill',
    key = mill ? 'mill' : [x.k, `home/${x.k}`].find((k) => GOALS.has(k));
  // a mill the farm could give may be the goal too: the village may build it instead
  return (x.s === 'no' || (mill && x.s === 'can')) &&
    x.place !== 'torp' &&
    key &&
    holdsRole('household') &&
    !GOALS.get(key)(st, hh, f)
    ? key
    : null;
};
// The flag that makes building `what` the goal, or takes it back: on the card of one that cannot be begun yet (page/ui2tray)
const goalFlag = (hh, what, label = 'Make it the goal') => {
  const on = Sim.goalOf(st, hh) === what;
  return (
    `<button type="button" class="u2-chip u2-goalflag" data-hud="setgoal" data-target="${on ? '' : esc(what)}">` +
    `${actIcon('flag')}<span>${on ? 'Drop the goal' : esc(label)}</span></button>`
  );
};
// The goal's entry: the act to do next as its icon, the first open to the player, else the goal's own with why there is none; and what it
// unfolds, `goal`: its name, the same act, and the way. It is made with the entry, so that the column is drawn again when any of it changes.
const goalNext = (s, hh, f) => {
  // a mill the village is about to agree to is not the player's to give first: the gift stays in its row
  const acts = Sim.nextActs(s)
    .filter((a) => !('spare' in a && a.spare))
    .map((a) => goalAct(a, hh, f));
  // what a child or the village's mill waits for is time or another's yes, and the first of its waits says which
  const wait =
    (s.act.do === 'child' || s.act.do === 'mill') && s.needs.flatMap((p) => p.ways).find((x) => x.why !== null);
  return {
    next: acts.find((x) => x.to),
    why: acts.length
      ? 'What can be done is in the plan'
      : s.state === 'never'
        ? 'It cannot be made by your own work here'
        : s.why && s.needs.every((p) => p.met)
          ? cap(plainWords(s.why))
          : wait
            ? cap(plainWords(wait.why))
            : 'It has to wait',
  };
};
conditionAlert('goal', {
  level: 'info',
  check: () => {
    const { id, hh, f } = playedHouse(),
      what = hh && hh.holder === id ? Sim.goalOf(st, hh) : null,
      s = what === null ? null : Sim.goalPath(st, hh.id, what);
    return s && { what, hh, ...goalNext(s, hh, f) };
  },
  look: ({ what, hh, next, why }) => {
    return {
      icon: (next ? next.icon : goalThing(what)) + `<i class="u2-goalmark">${actIcon('flag')}</i>`,
      n: '',
      line: `Goal: ${goalName(what)}. ${next ? `Next: ${next.label.toLowerCase()}` : why}`,
      panel:
        `<div class="u2-abody u2-ypanel side a0 u2-goal"><header><h2>${goalThing(what)} ${esc(cap(goalName(what)))}</h2></header>` +
        `<div class="u2-goalnext">${next ? goalActHTML(next) : `<p class="u2-ywords">${why}.</p>`}</div>` +
        `${goalWay(hh, what)}${goalFlag(hh, what)}</div>`,
    };
  },
});
// A goal that has come to its end, reached or not: how, until the player puts it away
conditionAlert('goalover', {
  level: 'info',
  check: () => {
    const { id, hh } = playedHouse();
    return hh && hh.holder === id ? Sim.goalOver(st, hh) : null;
  },
  look: ({ what, why }) => {
    const kid = goalKid(what),
      name = kid === null ? goalName(what) : `a farm for ${st.pawns[kid].given}`,
      words = cap(plainWords(why));
    return {
      icon: goalThing(what) + `<i class="u2-goalmark">${actIcon('flag')}</i>`,
      n: '',
      line: `Goal over: ${name}. ${words}`,
      panel:
        `<div class="u2-abody u2-ypanel side a0 u2-goal"><header><h2>${goalThing(what)} ${esc(cap(name))}</h2></header>` +
        `<div class="u2-goalnext"><p class="u2-ywords">${esc(words)}.</p></div>` +
        `<button type="button" class="u2-chip go u2-goalflag" data-hud="setgoal" data-target="">${actIcon('flag')}<span>Done</span></button></div>`,
    };
  },
});
// Iron a neighbour has ordered of the played household: whose, the price, the time left, the act to do next and the way to it
conditionAlert('promise', {
  level: 'info',
  check: () => {
    const { id, hh, f } = playedHouse(),
      c = hh && hh.holder === id ? VB['sim/workshops'].commissionOf(hh) : null;
    if (!c) return null;
    const s = Sim.orderPath(st, hh.id);
    return { hh, c, s, ...(s ? goalNext(s, hh, f) : { next: null, why: 'It is made, and waits to be fetched' }) };
  },
  look: ({ hh, c, s, next, why }) => {
    const who = sellWho(c.to).given,
      left = sellLeft(c.made + VB['sim/commission'].COMMISSION.years * Sim.YEAR - st.t),
      what = `${sellN(c.n)} ${goalName(c.good)}`;
    return {
      icon: (next ? next.icon : goalThing(c.good)) + `<i class="u2-goalmark">${actIcon('purse')}</i>`,
      n: '',
      line: `${who} ordered ${what} of you. ${next ? `Next: ${next.label.toLowerCase()}` : why}`,
      panel:
        `<div class="u2-abody u2-ypanel side a0 u2-goal"><header><h2>${goalThing(c.good)} ${esc(what)}</h2></header>` +
        `<ul class="u2-alist u2-sell"><li class="u2-sellwho">${sellFace(c.to)}<span>${esc(who)} <small>${esc(noticeFarm(c.to).name)}</small></span>` +
        `<small title="Time left">${actIcon('clock')}${left}</small>${sellPay(c.price)}</li></ul>` +
        `<div class="u2-goalnext">${next ? goalActHTML(next) : `<p class="u2-ywords">${why}.</p>`}</div>${goalWayOf(hh, s)}</div>`,
    };
  },
});
Object.assign(UI_CLICKS, {
  // a child's panel with its match or its grant unfolded
  goalkid: (d) => {
    ui.yinfo = null;
    openFace(+d.pawn);
    ui.kidAct = d.k;
    redraw('facep');
  },
  // a building of the way: its card in the build menu, for the farm's own house where it may be a new farm's too
  goalbuild: (d) => {
    ui.yinfo = null;
    buildMode();
    trayOpen(d.k);
    const x = trayNow();
    if (x && x.up !== undefined) {
      ui.site = x.up;
      trayPlace();
    }
    redraw('all');
  },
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
