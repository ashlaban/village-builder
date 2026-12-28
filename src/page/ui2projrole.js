// @sys page/ui2projrole: the head's roles in the Projects panel (sim/projectroles): under each, a row for what it looks after, how it stands, when it
// can be done, and why it matters once tapped
// Kim, 28 Dec 2026 ("Bonde and Timmerman should be the two first roles"): the panel's start view, empty until then, tells a new head what the farm lacks. A row leads to the choice of a place
// (page/ui2projadd), never past it. The timmerman's row is the timber; the firewood is the bonde's (page/ui2projgoods draws both).
const roleGap = (F) => F.want - F.have - F.planned;
// The bonde's fields: {k, name, icon, tone, chip, when, does, why, add (the work of PROJ_ADD it offers, or null)}
function roleFields(F) {
  const gap = roleGap(F),
    people = F.mouths === 1 ? 'You need' : `The ${F.mouths} of you need`,
    plan = F.planned ? `, ${F.planned} in the plan` : '',
    has = `You have ${F.have || 'none'}${plan}. `,
    sown = `Barley is sown from ${esc(laneDate(F.when.open))} to ${esc(laneDate(F.when.close))}`;
  return {
    k: 'fields',
    name: 'Fields',
    icon: actIcon('hoe'),
    tone: gap <= 0 ? '' : F.have + F.planned ? ' tight' : ' red',
    chip: `${F.have + F.planned} of ${F.want}`,
    when: F.when,
    does: 'Sow',
    why:
      gap > 0
        ? `${people} <b>${plural(F.want, 'field')}</b> to live on. ${has}${sown}, once the ground is ploughed.`
        : `${people} ${plural(F.want, 'field')} to live on. ${has}${sown}.`,
    add: gap > 0 ? 'field' : null,
  };
}
function roleHay(H) {
  const all = `The animals eat ${plural(Math.round(H.need), 'load')} before they are out on spring grass, and ${Math.round(H.store)} ${
    Math.round(H.store) === 1 ? 'is' : 'are'
  } at home. `;
  return {
    k: 'hay',
    name: 'Hay',
    icon: goodIcon('hay'),
    tone: H.safe ? '' : H.share >= 0.5 ? ' tight' : ' red',
    chip: H.safe ? 'enough' : `${Math.floor(100 * H.share)}% of need`,
    when: H.when,
    does: 'Mow',
    why:
      all +
      (H.safe ? '' : '<b>That is too little.</b> ') +
      `Hay is mown from ${esc(laneDate(H.when.open))} to ${esc(laneDate(H.when.close))}${H.over ? ', and can be planned from spring day 1' : ''}.`,
    add: H.safe || H.over ? null : 'hay',
  };
}
function roleRow(v, x) {
  const open = ui.proj.sel === `role:${x.k}`,
    at = `data-hud="projsel" data-k="role:${x.k}"`,
    a = Math.max(0, projT(v, x.when.open)),
    b = projT(v, x.when.close);
  return (
    `<div class="u2-jrow role${open ? ' open' : ''}" data-role="${x.k}">` +
    `<button type="button" class="u2-jname" ${at} aria-expanded="${open}"><i>${x.icon}</i>` +
    `<span><b>${x.name}</b><span class="u2-jchip${x.tone}">${x.chip}</span></span></button><div class="u2-jtrk" ${at}>` +
    `<i class="u2-jcan" style="left:${projPx(a)};width:${projPx(b - a)}"><b>${x.does}</b></i>${projNow(v)}</div></div>` +
    (open ? roleMore(x.why, x.add) : '')
  );
}
const roleMore = (why, add) =>
  `<div class="u2-jmore"><p>${why}</p>` +
  (add
    ? `<div class="u2-jacts"><button type="button" class="u2-jshow" data-hud="projadd" data-k="${add}">` +
      `${ICON.minimap}Choose a place</button></div>`
    : '') +
  '</div>';
// The firewood's row unfolded while no cutting is planned (a cutting's own row says it all, page/ui2projgoods)
function roleFuel(v) {
  if (ui.proj.sel !== 'role:fuel') return '';
  const { out, short } = v.goods.fuel;
  return roleMore(
    out === null
      ? 'The firewood at home lasts all year.'
      : `The firewood at home lasts to <${short ? 'b' : 'strong'}>${esc(laneDate(out))}</${short ? 'b' : 'strong'}>. ` +
          (short ? 'That is before the winter is over. ' : '') +
          'Trees are felled at any time of the year, and each gives 3 firewood once it is cut.',
    out === null ? null : 'fire',
  );
}
// The timmerman's buildings: what can be built now, by name, as the build menu has it (page/ui2tray); its button opens that menu
function roleBuild(v) {
  const open = ui.proj.sel === 'role:build',
    can = open // read only while it is unfolded: ten times the work of the rest of the panel
      ? TRAY_PARTS.flatMap((p) => trayPart(playedHouse().f, p.k))
          .flatMap((S) => S.items)
          .filter((x) => x.s === 'can')
      : [],
    at = 'data-hud="projsel" data-k="role:build"';
  return (
    `<div class="u2-jrow role${open ? ' open' : ''}" data-role="build">` +
    `<button type="button" class="u2-jname" ${at} aria-expanded="${open}"><i>${actIcon('build')}</i>` +
    `<span><b>Buildings</b><span class="u2-jchip no">see what</span></span></button>` +
    `<div class="u2-jtrk" ${at}>${projNow(v)}</div></div>` +
    (open
      ? `<div class="u2-jmore"><p>${can.length ? 'What you can build now:' : 'Nothing can be built yet. The build menu says what each waits for.'}</p>` +
        `<div class="u2-jcans">${can.map((x) => `<span>${x.icon()}${esc(x.name)}</span>`).join('')}</div>` +
        `<div class="u2-jacts"><button type="button" class="u2-jshow" data-hud="projadd" data-k="build">${actIcon('build')}Open the build menu</button></div></div>`
      : '')
  );
}
const roleHead = (icon, name, n) =>
  `<div class="u2-jrole">${icon}<b>${name}</b>${n ? `<span class="u2-jchip tight">${n} to see to</span>` : ''}</div>`;
// The roles' rows, the goods' `fuel` and `timber` under those who look after them; the goods alone where the head plans by itself
function projRoles(v, fuel, timber) {
  if (!v.byHand) return fuel + timber;
  const rows = [roleFields(v.roles.fields), ...(v.roles.hay ? [roleHay(v.roles.hay)] : [])],
    n = rows.filter((x) => x.tone).length + (v.goods.fuel.out === null ? 0 : 1);
  return (
    roleHead(actIcon('hoe'), 'Bonde', n) +
    rows.map((x) => roleRow(v, x)).join('') +
    fuel +
    roleFuel(v) +
    roleHead(actIcon('build'), 'Timmerman', 0) +
    roleBuild(v) +
    timber
  );
}
