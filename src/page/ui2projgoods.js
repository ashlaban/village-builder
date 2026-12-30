// @sys page/ui2projgoods: the goods of the Projects panel: the firewood and the timber at home as rows on the projects' timeline, and the amount of a work
// Kim, 28 Dec 2026 (thread "Make the plan panel intuitive on mobile"): the player reasons about how much firewood to fell, how long it
// takes and by when it is wanted, and about who gets the timber. The store is shown as rows under the work, a level over the days; the
// order of the bars decides who takes the goods; the firewood's deadline is the store running out (sim/projectgoods). The rows stand at the
// foot in sight while they matter: to the work unfolded or held, or because the firewood runs out this winter.
const PROJ_GOODS = {
  fuel: { name: 'Firewood', icon: () => goodIcon('wood') },
  timber: { name: 'Timber', icon: () => goodIcon('timber') },
};
const projN = (n) => String(Math.round(n));

// ---- the words ----
// The trouble the firewood is in: it runs out before the winter is over, and no cutting laid too late says so already
const projCold = (v) =>
  v.byHand && v.goods.fuel.short && !v.projects.some((P) => P.steps.some((s) => s.cuts !== null && s.late));
const projCuts = (P) => P.steps.some((s) => s.cuts !== null);
// The timber the buildings of project P lack as they begin, which their people fell themselves
const projLacks = (P) => P.steps.reduce((n, s) => n + (s.takes ? s.takes.need - s.takes.home : 0), 0);
// What project P takes from the store or brings to it, a line each
function projGoodsWhy(v, P) {
  const out = [],
    F = v.goods.fuel,
    T = goodIcon('timber');
  for (const s of P.steps) {
    if (s.cuts !== null) {
      out.push(`${goodIcon('wood')} Makes <strong>${projN(s.cuts)} firewood</strong>, 3 a tree.`);
      if (s.count) out.push(`${T} ${s.count.n} timber reserved.`);
      if (F.out === null) out.push('The store then lasts all year.');
      else if (!F.short) out.push(`The store then lasts to ${esc(laneDate(F.out))}.`);
      else out.push(`<b>The store is empty on ${esc(laneDate(F.out))}.</b> Fell more trees, and the bar grows.`);
    }
    if (!s.takes) continue;
    const { need, home } = s.takes,
      lack = need - home;
    out.push(
      lack < 0.5
        ? `${T} Takes ${projN(need)} timber as it begins: all of it is at home.`
        : `${T} Needs ${projN(need)} timber and finds ${projN(home)} at home: its people fell the other ${projN(lack)} first. ` +
            'Felling done before it begins, or a place ahead of other work that takes timber, saves them that.',
    );
  }
  if (P.kind === 'wood' && !projCuts(P))
    out.push(`${T} Brings timber home. It is no firewood until it is cut: add Firewood for that.`);
  return out;
}

// ---- the rows ----
const PROJ_LEVEL = 43, // px, a goods row's inside height
  PROJ_FULL = 26; // px, its highest level's height
// The hours a level stands at none: [from, to] each
function projEmpty(v, levels) {
  const { from, step } = v.goods,
    out = [];
  levels.forEach((n, i) => {
    if (n > 0.01) return;
    const t = from + i * step,
      last = out[out.length - 1];
    if (last && t - last[1] < step * 1.5) last[1] = t;
    else out.push([t, t]);
  });
  return out;
}
function projLevel(v, k) {
  const { from, step } = v.goods,
    levels = v.goods[k].levels,
    top = Math.max(1, ...levels),
    x = (i) => projT(v, from + i * step),
    y = (n) => PROJ_LEVEL - (PROJ_FULL * n) / top,
    line = levels.map((n, i) => `L${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join(''),
    wide = v.days * PROJ_DAY,
    each = Math.round((2 * Sim.DAY) / step);
  let h =
    `<svg class="u2-jlevel" viewBox="0 0 ${wide} ${PROJ_LEVEL}" preserveAspectRatio="none" style="width:${wide}px" aria-hidden="true">` +
    `<path d="M${x(0).toFixed(1)} ${PROJ_LEVEL}${line}V${PROJ_LEVEL}Z"/></svg>`;
  for (let i = Math.round(each / 4); i < levels.length; i += each)
    if (levels[i] >= 0.5) h += `<i class="u2-jq" style="left:${projPx(x(i))}">${projN(levels[i])}</i>`;
  if (k === 'fuel')
    for (const [a, b] of projEmpty(v, levels))
      h += `<i class="u2-jout" style="left:${projPx(projT(v, a))};width:${projPx(projT(v, b + step) - projT(v, a))}"><b>empty</b></i>`;
  return h;
}
function projGoodChip(v, k) {
  const { fuel, timber } = v.goods;
  if (k === 'fuel')
    return fuel.out === null
      ? '<span class="u2-jchip">all year</span>'
      : `<span class="u2-jchip${fuel.short ? ' red' : ' tight'}">to ${esc(laneDate(fuel.out).replace(' day', ''))}</span>`;
  const lack = v.projects.reduce((n, P) => n + projLacks(P), 0);
  return lack > 0.5
    ? `<span class="u2-jchip tight">${projN(lack)} to fell</span>`
    : `<span class="u2-jchip no">${projN(timber.left)} left</span>`;
}
// The goods kept in sight at the foot: what the work held or unfolded takes or brings; with none, the firewood that runs short
function projPins(v) {
  const P = v.projects.find(projHolds) || v.projects.find((x) => x.key === ui.proj.sel);
  if (P)
    return Object.keys(PROJ_GOODS).filter((k) =>
      k === 'fuel' ? projCuts(P) : P.kind === 'wood' || P.steps.some((s) => s.takes),
    );
  return projCold(v) && !ui.proj.adding ? ['fuel'] : [];
}
function projGoods(v) {
  const pins = projPins(v),
    keys = Object.keys(PROJ_GOODS);
  const rows = keys.map((k) => {
    const at = pins.indexOf(k),
      pin = at < 0 ? '' : ` style="bottom:${(pins.length - 1 - at) * (PROJ_LEVEL + 1)}px"`,
      bad = k === 'fuel' && v.goods.fuel.short;
    return (
      `<div class="u2-jrow good${at < 0 ? '' : ' pin'}${bad ? ' bad' : ''}" data-good="${k}"${pin}>` +
      `<button type="button" class="u2-jname" data-hud="projgood" data-k="${k}"><i>${PROJ_GOODS[k].icon()}</i>` +
      `<span><b>${PROJ_GOODS[k].name}</b>${projGoodChip(v, k)}</span></button>` +
      `<div class="u2-jtrk" data-hud="projgood" data-k="${k}">${projLevel(v, k)}${projNow(v)}</div></div>`
    );
  });
  return projRoles(v, rows[0], rows[1]);
}
// A goods row tapped: the work that brings it, or what the store lasts to and what can be added while there is none
UI_CLICKS.projgood = (d) => {
  const v = Sim.projectsView(st, played()),
    P = v && v.projects.find((x) => x.kind === 'wood' && (d.k === 'timber' || projCuts(x)));
  if (d.k === 'fuel' && !P && v && v.byHand) {
    Object.assign(ui.proj, { sel: ui.proj.sel === 'role:fuel' ? null : 'role:fuel', adding: false, to: 'row' });
    return;
  }
  Object.assign(ui.proj, { sel: P ? P.key : null, adding: !P, to: 'row' });
};

// ---- the amount ----
const PROJ_UNIT = { wood: 'tree', firewood: 'timber', digging: 'load', brewing: 'barrel' }; // else a trip
// A step's amount, one more or one fewer a tap: the bar, and what it brings, follow
function projAmount(s) {
  if (!s.count) return '';
  const { n, most } = s.count,
    unit = PROJ_UNIT[s.kind] || 'trip',
    one = (by, sign, off) =>
      `<button type="button" data-hud="projn" data-s="${esc(s.id)}" data-n="${n + by}" ` +
      `aria-label="${by < 0 ? 'One fewer' : 'One more'} ${unit}"${off ? ' disabled' : ''}>${sign}</button>`;
  return (
    `<div class="u2-jamt">${one(-1, '−', n <= 1)}<b>${unit === 'timber' ? `${n} timber` : plural(n, unit)}</b>${one(1, '+', n >= most)}` +
    (s.kind === 'wood' ? `<span>${goodIcon('timber')}+${n * Sim.ECON.woodPerTrip}</span>` : '') +
    '</div>'
  );
}
UI_CLICKS.projn = (d) => projMove(d.s, { n: +d.n });
