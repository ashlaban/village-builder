// @sys page/ui2projrole: what the head has to look after, in the Projects panel, before any of it is planned: a group for each of the
// head's roles (Kim, 28 Dec 2026), a row for each thing it wants, and how it stands
// Kim, 28 Dec 2026: "This is the initial view for the project plan. There should be several 'aspects'... The farmer aspect could suggest
// that fields are missing, plough one and make sure they're in enough hay and firewood for winter." A row says what is missing and when it
// can be done, never does it: the player chooses the place (page/ui2projadd). Everything said is the head's own reckoning.
const ROLE_WIN = { fields: ['barley', 'Sow'], hay: [null, 'Mow'] };
// The days fields are sown, and hay is mown, next: {open, close}
function roleWindow(k) {
  const W = VB['sim/windows'],
    { f } = playedHouse(),
    [crop] = ROLE_WIN[k],
    x = W.hoursOf(st, crop ? W.sowSpan(crop, w, f.house) : W.HAYING);
  return { open: x.opens, close: x.close };
}
// The farmer's: {k, name, icon, chip [tone, words], why, add (what the row offers to add), show}
function roleFarmer(v) {
  const { hh, f } = playedHouse(),
    want = Sim.fieldsWanted(st, hh),
    have = f.fields.length,
    O = Sim.supplyOutlook(st, hh.id),
    hay = O && O.hay,
    win = roleWindow('fields'),
    mow = roleWindow('hay'),
    out = [
      {
        k: 'fields',
        name: 'Fields',
        icon: actIcon('hoe'),
        chip: have >= want ? ['', `${have} of ${want}`] : [have ? 'tight' : 'red', `${have} of ${want}`],
        win,
        why:
          have >= want
            ? `Your ${plural(have, 'field')} can feed the ${hh.members.length} of you.`
            : `The ${hh.members.length} of you need <b>${plural(want, 'field')}</b> to live on, and you have ${have || 'none'}. ` +
              `Barley is sown from ${esc(laneDate(win.open))} to ${esc(laneDate(win.close - 1))}, and the ground must be ploughed first.`,
        add: have >= want ? null : ['field', 'Choose a place'],
      },
    ];
  if (hay && hay.state !== 'none') {
    const safe = hay.state === 'safe',
      need = hay.parts.need.reduce((a, b) => a + b, 0);
    out.push({
      k: 'hay',
      name: 'Hay',
      icon: goodIcon('hay'),
      chip: safe ? ['', 'enough'] : [hay.state === 'bad' ? 'red' : 'tight', `${Math.round(100 * hay.parts.share)}%`],
      win: mow,
      why:
        `The animals eat ${Math.round(need)} loads before they are out on grass, and ${Math.round(hay.parts.store)} are at home. ` +
        `Hay for the next winter is mown from ${esc(laneDate(mow.open))} to ${esc(laneDate(mow.close - 1))}.`,
      add: null,
    });
  }
  return out;
}
function roleRow(v, x) {
  const open = ui.proj.sel === `role:${x.k}`,
    at = `data-hud="projsel" data-k="role:${x.k}"`,
    a = Math.max(0, projT(v, x.win.open)),
    b = projT(v, x.win.close);
  return (
    `<div class="u2-jrow role${open ? ' open' : ''}"><button type="button" class="u2-jname" ${at} aria-expanded="${open}"><i>${x.icon}</i>` +
    `<span><b>${x.name}</b><span class="u2-jchip ${x.chip[0]}">${x.chip[1]}</span></span></button><div class="u2-jtrk" ${at}>` +
    `<i class="u2-jcan" style="left:${projPx(a)};width:${projPx(b - a)}"><b>${ROLE_WIN[x.k][1]}</b></i>${projNow(v)}</div></div>` +
    (open
      ? `<div class="u2-jmore"><p>${x.why}</p>` +
        (x.add
          ? `<div class="u2-jacts"><button type="button" class="u2-jshow" data-hud="projadd" data-k="${x.add[0]}">${ICON.minimap}${x.add[1]}</button></div>`
          : '') +
        '</div>'
      : '')
  );
}
const roleHead = (icon, name, chip) => `<div class="u2-jrole"><span>${icon}<b>${name}</b>${chip}</span></div>`;
function projRoles(v, fuel, timber) {
  if (!v.byHand) return fuel + timber;
  const rows = roleFarmer(v),
    n = rows.filter((x) => x.chip[0]).length + (v.goods.fuel.out === null ? 0 : 1);
  return (
    roleHead(
      actIcon('hoe'),
      'Farmer',
      n ? `<span class="u2-jchip tight">${n} to see to</span>` : '<span class="u2-jchip">all well</span>',
    ) +
    rows.map((x) => roleRow(v, x)).join('') +
    fuel +
    roleHead(actIcon('build'), 'Builder', '') +
    timber
  );
}
