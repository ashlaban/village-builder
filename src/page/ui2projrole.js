// @sys page/ui2projrole: the head's roles in the Projects panel (sim/projectroles): under each, a row for what it looks after, how it stands,
// when it can be done, and its numbers once tapped
// Kim, 28 Dec 2026 ("Bonde and Timmerman should be the two first roles"): the panel's start view, empty until then, tells a new head what the
// farm lacks. A row leads to the choice of a place (page/ui2projadd), never past it. The timmerman's rows are the buildings and the timber;
// the firewood is the bonde's (page/ui2projgoods draws both goods).
// What a row unfolds: numbers to reason with (Kim, the same day), a line each: [what, how much, of what or when]
const roleN = (n) => String(Math.round(n)),
  roleMeal = () => goodIcon('meals'),
  roleDays = (w) => `${esc(laneDate(w.open).replace(' day', ''))} to ${esc(laneDate(w.close).replace(' day', ''))}`,
  roleFacts = (rows) =>
    `<dl class="u2-jfacts">${rows.map(([what, n, of = '']) => `<dt>${what}</dt><dd><b>${n}</b>${of}</dd>`).join('')}</dl>`;
// The bonde's fields: {k, name, icon, tone, chip, when, does, facts, add (the work of PROJ_ADD it offers, or null)}
const ROLE_TONE = { ok: '', tight: ' tight', red: ' red' }; // of the need's verdict (sim/projectroles needsOf), the alerts' too
function roleFields(F, needed) {
  const need = Math.max(0, F.need - F.other);
  return {
    k: 'fields',
    name: 'Fields',
    icon: actIcon('hoe'),
    tone: ROLE_TONE[needed],
    chip: `${roleN(F.has)} of ${roleN(need)}${roleMeal()}`,
    when: F.when,
    does: 'Sow',
    facts: [
      ['Needed', roleN(F.need), `${roleMeal()}a year for ${F.mouths}`],
      ...(F.other >= 1 ? [['From elsewhere', roleN(F.other), `${roleMeal()}a year`]] : []),
      ['One field', `+${roleN(F.each)}`, `${roleMeal()}in an ordinary year`],
      ['Your fields', String(F.have), F.planned ? `and ${F.planned} planned` : ''],
      [F.next ? 'Next year' : 'This year', roleN(F.has), roleMeal()],
      ['Sown', roleDays(F.when)],
    ],
    add: needed === 'ok' ? null : 'field',
  };
}
function roleHay(H, needed) {
  const load = goodIcon('hay');
  return {
    k: 'hay',
    name: 'Hay',
    icon: load,
    tone: ROLE_TONE[needed],
    chip: H.safe ? 'enough' : `${Math.floor(100 * H.share)}% of need`,
    when: H.when,
    does: 'Mow',
    facts: [
      ['Needed', roleN(H.need), `${load}until the spring grass`],
      ['At home', roleN(H.store), load],
      ['One meadow', `+${roleN(H.each)}`, `${load}a year`],
      ['Mown', roleDays(H.when)],
    ],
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
    (open ? roleMore(x.facts, x.add) : '')
  );
}
const roleMore = (facts, add) =>
  `<div class="u2-jmore">${roleFacts(facts)}` +
  (add
    ? `<div class="u2-jacts"><button type="button" class="u2-jshow" data-hud="projadd" data-k="${add}">` +
      `${ICON.minimap}Choose a place</button></div>`
    : '') +
  '</div>';
// The firewood's row unfolded while no cutting is planned (a cutting's own row says it all, page/ui2projgoods)
function roleFuel(v) {
  if (ui.proj.sel !== 'role:fuel') return '';
  const { out, short } = v.goods.fuel,
    F = v.roles.fuel,
    load = goodIcon('wood');
  return roleMore(
    [
      ['Burnt', roleN(F.year), `${load}a year, ${roleN(F.winter)} in winter`],
      ['At home', roleN(F.store), load],
      ['One tree', `+${F.each}`, load],
      [
        'Empty',
        out === null ? 'not this year' : esc(laneDate(out).replace(' day', '')),
        short ? 'before the winter ends' : '',
      ],
    ],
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
      ? `<div class="u2-jmore">` +
        `<div class="u2-jcans">${can.map((x) => `<span>${x.icon()}${esc(x.name)}</span>`).join('') || 'Nothing yet'}</div>` +
        `<div class="u2-jacts"><button type="button" class="u2-jshow" data-hud="projadd" data-k="build">` +
        `${actIcon('build')}Open the build menu</button></div></div>`
      : '')
  );
}
const roleHead = (icon, name, n) =>
  `<div class="u2-jrole">${icon}<b>${name}</b>${n ? `<span class="u2-jchip tight">${n} to see to</span>` : ''}</div>`;
// The roles' rows, the goods' `fuel` and `timber` under those who look after them; the goods alone where the head plans by itself
function projRoles(v, fuel, timber) {
  if (!v.byHand) return fuel + timber;
  const rows = [
      roleFields(v.roles.fields, v.needs.fields),
      ...(v.roles.hay ? [roleHay(v.roles.hay, v.needs.hay)] : []),
    ],
    n = Object.values(v.needs).filter((x) => x !== 'ok').length;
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
