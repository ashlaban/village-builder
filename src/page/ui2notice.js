// @sys page/ui2notice: the notice board on a village green: the farms that pay for work today, and taking a job (Kim, 27 Dec 2026)
// ======== the notice board: paid work for the settler played ========
// A chip of the green's panel (page/ui2anchor anchorGreen). At the green of its own village it lists the paid work the settler played could
// take today wherever its household deals, at another's that village's alone: a row an offer, the work's icon, the farm, the hours of work and of
// walking, the wage for them, and Take. Hired already, it shows where, how far on it is, and Leave. What is offered, and at what wage, is the
// hiring farm's own rule (sim/notices).
const NOTICE_ROWS = 6;
const noticeH = (h) => `${Math.round(h * 10) / 10}h`;
const noticeFarm = (hid) => st.farmsteads[st.households[hid].farmstead];
// The hours worked and walked, each behind its icon
const noticeHours = (n) =>
  `${actIcon('clock')}${noticeH(n.hours)}` + (n.walk > 0 ? ` ${actIcon('walk')}${noticeH(n.walk)}` : '');
function noticeRow(n) {
  const farm = noticeFarm(n.household).name,
    kinds = n.kinds.map((k) => kindName(k).toLowerCase()).join(', '),
    say = `${farm}: ${kinds}. ${noticeH(n.hours)} of work, ${noticeH(n.walk)} of walking, ${plural(n.wage, 'ration')}`;
  return (
    `<li title="${esc(say)}"><span class="u2-aico">${actIcon(KIND_ICON[n.kinds[0]] || 'hoe')}</span>` +
    `<span>${esc(farm)}<small>${noticeHours(n)}</small></span>` +
    `<b>${n.wage}${goodIcon('grain')}</b>` +
    `<button type="button" class="u2-chip go" data-hud="takehire" data-hh="${n.household}" data-work="${n.work}" ` +
    `aria-label="${esc(`Take the work. ${say}`)}">Take</button></li>`
  );
}
// The chip of village v's green for the settler played, or null when it is not one who could hire out at all (a child)
function noticeFact(v) {
  const { id, hh } = playedHouse();
  if (id < 0 || !hh || hh.farmstead === null) return null;
  const fact = { k: 'notices', icon: actIcon('notice') },
    now = Sim.hireOf(st, id);
  if (now) {
    const farm = noticeFarm(now.household).name,
      j = st.agents[id].job; // on its way there, or between two tasks, none yet
    return {
      ...fact,
      n: `${Math.floor(now.worked)}/${now.given}h`,
      cls: 'v0',
      label: `At work for ${farm}`,
      list:
        `<ul class="u2-alist u2-notices"><li><span class="u2-aico">${actIcon((j && KIND_ICON[j.kind]) || 'walk')}</span>` +
        `<span>${esc(farm)}<small>${actIcon('clock')}${Math.floor(now.worked)} of ${now.given}h</small></span>` +
        `<b>${now.wage}${goodIcon('grain')}</b>` +
        `<button type="button" class="u2-chip" data-hud="leavehire">Leave</button></li></ul>`,
    };
  }
  const why = Sim.lookWhy(st, id),
    own = st.farmsteads[hh.farmstead].village === v.id,
    all = Sim.notices(st, id).filter((n) => own || noticeFarm(n.household).village === v.id);
  return {
    ...fact,
    n: String(all.length),
    label: all.length ? `${plural(all.length, 'job')} for pay today` : 'No work for pay now',
    why: why ? `${cap(plainWords(why))}.` : 'No farm in reach pays for hands now. They look for them in the morning.',
    list: all.length
      ? `<ul class="u2-alist u2-notices">${all.slice(0, NOTICE_ROWS).map(noticeRow).join('')}</ul>`
      : undefined,
  };
}
function takeHire(d) {
  const farm = noticeFarm(+d.hh).name;
  sayResult(
    Sim.command(st, { actor: played(), verb: 'takeHire', target: +d.hh, args: { work: d.work }, source: 'player' }),
    `Off to work for ${farm} today.`,
  );
}
function leaveHire() {
  sayResult(
    Sim.command(st, { actor: played(), verb: 'leaveHire', target: null, args: {}, source: 'player' }),
    'Going home, paid for the hours worked.',
  );
}
