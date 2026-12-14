// @sys page/ui2give: the player's gift in the new interface (Kim, 6 Dec 2026): Give on the ring at another farm's house, the amount on Fell's slider
// ======== the gift: grain to another farm, a task of the plan ========
// A tap on another farm's house names the farm (its holder, its people), and its ring offers Give: a first tap unfolds the walk there
// and the grain taken, with the slider of rations beside it, as Fell's (Kim: reuse the felling's parts); a second tap adds the gift to the
// plan, an ordinary task (sim/giftplan): its pawn carries it there, a back-load at most, and the holder's offer goes as every gift does.
// Only the holder gives; the floor's warning is a chip of the panel, its words a tap away.
const GIVE_STOPS = [1, 2, 3, 5, 10, 15, 20, 30];
// The farm whose house stands at tile i, other than the played household's, with a household living there; or null.
function otherFarm(i, f) {
  const g = st.farmsteads.find((x) => x.house === i);
  return g && g !== f && g.household !== null && !st.households[g.household].dissolved ? g : null;
}
// The farm's name at a house tile, for the words of the plan.
const giveName = (i) => {
  const g = st.farmsteads.find((x) => x.house === i);
  return g ? g.name : 'the farm';
};
// The gift task already in the plan to tile i, or null.
const giveTask = (i) => (planNow() || { tasks: [] }).tasks.find((t) => t.kind === 'give' && t.site === i) || null;
// The house of farm g, another's (page/ui2land placeView): its facts (its holder, its people) and the act Give, or no act and why not.
function giveView(i, g, id, hh, facts) {
  const to = st.households[g.household],
    holder = to.holder !== null ? st.pawns[to.holder] : null,
    alive = to.members.filter((k) => st.pawns[k].died === null);
  if (holder)
    facts.push({
      k: 'holder',
      icon: faceImg(holder.id, 'u2-aface'),
      n: '',
      label: Sim.fullName(holder),
      why: Sim.fullName(holder),
    });
  facts.push({
    k: 'people',
    icon: goodIcon('people'),
    n: String(alive.length),
    label: `${alive.length} living here`,
    why: `${plural(alive.length, 'person', 'people')} of ${g.name} living here.`,
  });
  if (!planNow()) return null;
  const t = giveTask(i);
  if (t) {
    facts.push({
      k: 'give',
      icon: actIcon('gift') + actIcon('queue'),
      n: String(t.n),
      label: 'A gift is in the plan',
      why: `A gift of ${plural(t.n, 'ration')} of grain to ${g.name} is in the plan.`,
    });
    return null;
  }
  const why = VB['sim/kinds'].goalWhy(st, id, 'give', i);
  if (why) {
    facts.push({
      k: 'give',
      icon: actIcon('no') + actIcon('gift'),
      n: '',
      label: 'No gift',
      why: `${cap(plainWords(why))}.`,
    });
    return null;
  }
  const above = Math.max(0, Math.floor(Sim.grainOf(hh) - Sim.seedReserve(st, hh))),
    max = Math.max(1, Math.min(Sim.TRAVEL.load, above)),
    n = Math.max(1, Math.min(max, ui.giveAt && ui.giveAt.tile === i ? ui.giveAt.n : 10)),
    warn = Sim.giftWarning(st, hh, n);
  if (warn)
    facts.push({
      k: 'floor',
      icon: actIcon('gift') + goodIcon('grain'),
      n: `−${Math.ceil(warn.below)}`,
      cls: 'v2',
      label: 'Below the floor',
      why:
        `This leaves your household ${Math.ceil(warn.below)} rations short of its floor. If food runs short, the last to be served ` +
        `${warn.hungry.length === 1 ? 'is' : 'are'} ${warn.hungry.map((k) => st.pawns[k].given).join(', ')}.`,
    });
  facts.push({
    k: 'givehow',
    chip: false,
    icon: actIcon('gift'),
    why: `Give grain to ${g.name}: one of yours carries it there, ${Sim.TRAVEL.load} rations at most, and ${
      holder ? holder.given : 'they'
    } answer${holder ? 's' : ''} it. One task of the plan. Hold Give to choose how much.`,
  });
  const walk = walkHours(playedHouse().f.house, i);
  return act({ hud: 'give', tile: i, n }, actIcon('gift'), `Give ${n}`, {
    group: 'home',
    say: `Give ${plural(n, 'ration')} of grain to ${g.name}`,
    go: true,
    plan: true,
    recipe: {
      needs: [{ icon: goodIcon('grain'), n }],
      gives: [{ icon: holder ? faceImg(holder.id, 'u2-aface') : actIcon('home') }],
      hours: 0,
      ...(walk === undefined ? {} : { walk }),
    },
    slider: { tile: i, max, stops: GIVE_STOPS, of: 'give' },
  });
}
// ======== borrowing: a loan of grain asked of another farm, or of the village store at its green (Kim, 14 Dec 2026) ========
// Borrow on the ring at another farm's house: the walk there and the sacks asked, on the slider in sacks; a tap adds it to the plan, an
// ordinary task (sim/borrowplan): a pawn walks there and the holder asks, as a head's loan is asked (sim/loans). The lender lends no more
// than the household lacks to reach the harvest, so Borrow is offered only when it lacks a sack or more.
const BORROW_STOPS = [10, 20, 30, 40, 50, 60, 80, 100];
const borrowTask = (i) => (planNow() || { tasks: [] }).tasks.find((t) => t.kind === 'borrow' && t.site === i) || null;
function borrowView(i, name, id, hh, facts, lender) {
  if (!planNow()) return null;
  const sack = Sim.LOAN.sack,
    t = borrowTask(i);
  if (t) {
    facts.push({
      k: 'borrow',
      icon: actIcon('purse') + actIcon('queue'),
      n: String(t.n),
      label: 'A loan is in the plan',
      why: `Asking ${name} for a loan of ${plural(t.n, 'ration')} of grain is in the plan.`,
    });
    return null;
  }
  const why = VB['sim/kinds'].goalWhy(st, id, 'borrow', i),
    lack = Math.floor(Sim.loanLack(st, hh) / sack) * sack;
  if (why || lack < sack) {
    facts.push({
      k: 'borrow',
      icon: actIcon('no') + actIcon('purse'),
      n: '',
      label: 'No loan',
      why: why
        ? `${cap(plainWords(why))}.`
        : 'Your household has enough grain to reach the harvest: nobody lends beyond that.',
    });
    return null;
  }
  const stops = BORROW_STOPS.filter((x) => x <= lack),
    max = stops[stops.length - 1],
    n = Math.max(sack, Math.min(max, ui.borrowAt && ui.borrowAt.tile === i ? ui.borrowAt.n : max));
  facts.push({
    k: 'borrowhow',
    chip: false,
    icon: actIcon('purse'),
    why:
      `Ask ${name} for a loan of grain: one of yours walks there to ask, and ${lender} answers. Repaid at the harvest with what ` +
      `custom adds. Your household lacks ${plural(lack, 'ration')} to reach the harvest. Hold Borrow to choose how much.`,
  });
  const walk = walkHours(playedHouse().f.house, i);
  return act({ hud: 'borrow', tile: i, n }, actIcon('purse'), `Borrow ${n}`, {
    group: 'home',
    say: `Ask ${name} for a loan of ${plural(n, 'ration')} of grain`,
    go: true,
    plan: true,
    recipe: {
      needs: [{ icon: actIcon('walk'), n: '' }],
      gives: [{ icon: goodIcon('grain'), n }],
      hours: 0,
      ...(walk === undefined ? {} : { walk }),
    },
    slider: { tile: i, max, stops, of: 'borrow' },
  });
}
// The lender's name at tile i: a farm's, or a village's store at its green.
const borrowName = (i) => {
  const v = st.villages.find((x) => x.green && x.center === i);
  return v ? `${v.name}'s store` : giveName(i);
};
