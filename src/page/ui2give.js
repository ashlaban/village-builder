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
  const adds = Math.round(1000 * Sim.giftAdds(st, id, VB['sim/exchange'].goodsWorth('grain', n))) / 10; // in the portrait's hundredths
  facts.push({
    k: 'status',
    icon: goodIcon('standing'),
    n: `+${adds}`,
    label: `Standing +${adds}`,
    why: `A gift of ${plural(n, 'ration')} adds ${adds} to your standing. The more you have given lately, the less one more adds.`,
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
// Borrow on the ring at another farm's house: the walk to fetch it and the sacks asked, on the slider in sacks; a tap adds it to the plan,
// an ordinary task (sim/borrowplan): the holder asks at once from where it stands, as a head's loan is asked (sim/loans). The lender
// lends no more than the household lacks to reach the harvest, so Borrow is offered only when it lacks a sack or more.
const BORROW_STOPS = [10, 20, 30, 40, 50, 60, 80, 100];
// The loan of `good` (any, when null) in the plan at tile i: Borrow's (kind 'borrow') or Lend's
const borrowTask = (i, kind = 'borrow', good = 'grain') =>
  (planNow() || { tasks: [] }).tasks.find(
    (t) => t.kind === kind && t.site === i && (good === null || (t.what || 'grain') === good),
  ) || null;
// Whole units of a good, one to `most`, at most ten stops
function unitStops(most) {
  const out = [];
  for (let k = 1; k <= most; k += Math.max(1, Math.floor(most / 10))) out.push(k);
  if (out[out.length - 1] !== most) out.push(most);
  return out;
}
// Borrow or Lend of a good on the ring at another farm's house (Kim, 14 Dec 2026: any good is borrowed or lent; a line of the Obligations
// tab's list brings its act here): `most`, what the list found the lender spares and the borrower lacks, on the slider in whole units
// (sacks of grain); a tap adds the task to the plan (sim/borrowplan borrow, lend), and the holder asks or offers at once from where it
// stands; the borrower's household fetches what is lent.
function goodLoanView(side, i, name, id, facts, other, good, most) {
  const borrow = side === 'borrow',
    t = borrowTask(i, side, good),
    icon = actIcon(borrow ? 'purse' : 'give'),
    unit = good === 'grain' ? Sim.LOAN.sack : 1;
  if (t) {
    facts.push({
      k: side,
      icon: icon + actIcon('queue'),
      n: String(t.n),
      label: borrow ? 'A loan is in the plan' : 'A loan offered is in the plan',
      why: `${borrow ? 'Asking' : 'Offering'} ${name} a loan of ${t.n} ${t.what || 'grain'} is in the plan.`,
    });
    return null;
  }
  const why = VB['sim/kinds'].goalWhy(st, id, side, i);
  if (why || !(most >= unit)) {
    facts.push({
      k: side,
      icon: actIcon('no') + icon,
      n: '',
      label: 'No loan',
      why: why
        ? `${cap(plainWords(why))}.`
        : borrow
          ? `${name} spares nothing your household lacks.`
          : `${name} lacks nothing your household spares.`,
    });
    return null;
  }
  const stops = unit > 1 ? BORROW_STOPS.filter((x) => x <= most) : unitStops(Math.floor(most)),
    max = stops[stops.length - 1],
    at = borrow ? ui.borrowAt : ui.lendAt,
    n = Math.max(unit, Math.min(max, at && at.tile === i ? at.n : max)),
    back = Math.round(n * (1 + Sim.LOAN.adds.quarter) * 10) / 10;
  facts.push({
    k: `${side}how`,
    chip: false,
    icon,
    why: borrow
      ? `Ask ${name} for a loan of ${good}: you ask at once, from where you stand, and ${other} answers. One of ` +
        `yours then fetches what is lent. Repaid at the harvest with what custom adds, about ${back}; ` +
        `what you lack of it then is paid in grain at a premium. Hold Borrow to choose how much.`
      : `Offer ${name} a loan of ${good}: you offer at once, from where you stand, and ${other} says yes only if ` +
        `short of it, taking what it lacks. One of theirs then fetches it. Repaid at the harvest with what custom adds, ` +
        `about ${back}. Hold Lend to choose how much.`,
  });
  const walk = walkHours(playedHouse().f.house, i);
  return act({ hud: side, tile: i, n, good }, icon, `${borrow ? 'Borrow' : 'Lend'} ${n}`, {
    group: 'home',
    say: `${borrow ? 'Ask' : 'Offer'} ${name} ${borrow ? 'for ' : ''}a loan of ${n} ${good}`,
    go: true,
    plan: true,
    recipe: {
      needs: borrow ? [{ icon: actIcon('walk'), n: '' }] : [{ icon: goodIcon(good), n: String(n) }],
      gives: borrow ? [{ icon: goodIcon(good), n }] : [{ icon: actIcon('back') + goodIcon(good), n: back }],
      hours: 0,
      ...(borrow && walk !== undefined ? { walk } : {}), // to fetch it; what is lent, the other household fetches
    },
    slider: { tile: i, max, stops, of: side },
  });
}
// Lend on the ring at another farm's house: the good the Obligations tab's line chose there, or what that household lacks most of
// that yours spares (sim/loans loanChances); else why none.
function lendView(i, name, id, hh, facts, other) {
  if (!planNow()) return null;
  const pick = ui.loanPick && ui.loanPick.side === 'lend' && ui.loanPick.tile === i ? ui.loanPick : null,
    rows = Sim.loanChances(st, hh, 'lend', 100).filter((x) => x.tile === i),
    row = (pick && rows.find((x) => x.good === pick.good)) || rows[0] || null;
  if (!row && !borrowTask(i, 'lend', null)) return null; // nothing to lend there: no act, no fact
  return goodLoanView('lend', i, name, id, facts, other, row ? row.good : 'grain', row ? row.n : 0);
}
function borrowView(i, name, id, hh, facts, lender) {
  if (!planNow()) return null;
  const pick = ui.loanPick && ui.loanPick.side === 'borrow' && ui.loanPick.tile === i ? ui.loanPick : null;
  if (pick && pick.good !== 'grain') return goodLoanView('borrow', i, name, id, facts, lender, pick.good, pick.n);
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
      `Ask ${name} for a loan of grain: you ask at once, from where you stand, and ${lender} answers. One of yours then ` +
      `fetches what is lent. Repaid at the harvest with what custom adds. Your household lacks ` +
      `${plural(lack, 'ration')} to reach the harvest. Hold Borrow to choose how much.`,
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
