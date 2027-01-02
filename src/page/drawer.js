// @sys page/drawer: the old interface's drawer: Debug
// ======== the debug drawer ========
let drawerTab = null,
  skipping = false;
const drawer = $('drawer');
const DRAWER = {
  debug: { title: 'Debug' }, // the new interface's debug corner (page/ui2)
};
function openDrawer(tab) {
  openPanel(activePanel === tab ? null : tab);
  $('drawerTitle').textContent = DRAWER[tab].title;
  $('drawerClose').setAttribute('aria-label', `Close ${DRAWER[tab].title.toLowerCase()}`);
  if (drawerTab === 'debug') buildDebug();
  renderDrawer();
}
$('drawerClose').addEventListener('click', () => openPanel(null));
const optLabel = (d, j) => Customs.DIMS[d].opts[j][1];
const nextMeeting = () => {
  const c = Sim.cal(st.t),
    target = 2 * Sim.SEASON_DAYS + 9;
  let days = target - c.doy;
  if (days < 0 || (days === 0 && c.hour >= 12)) days += Sim.YEAR_DAYS;
  return days;
};
function renderDrawer() {
  if (!drawerTab || !st || drawer.classList.contains('collapsed')) return;
  updateDebug();
}
function buildDebug() {
  const dims = Customs.DIMS.map((d, k) => `<option value="${k}">${esc(d.label)}</option>`).join('');
  $('drawerBody').innerHTML = `<p class="dm" id="dbgWhen"></p>
      <h3 class="dh3">Performance</h3>
      <p class="dm" id="dbgPerf"></p>
      <p class="dm" id="dbgMem"></p>
      <div class="dbg-row"><button type="button" data-act="perf">Copy for Claude</button>${
        lastCrash() ? '<button type="button" data-act="crash">Copy the last crash</button>' : ''
      }</div>
      <textarea id="dbgReport" aria-label="Performance report" readonly hidden></textarea>
      <div class="dbg-row"><button type="button" data-act="skip1">Skip a year</button><button type="button" data-act="skip10">Skip ten years</button></div>
      <div class="dbg-row"><button type="button" data-act="meet">Hold the meetings now</button><button
        type="button" data-act="move">Everyone asks now</button></div>
      <p class="dm">Drift speed of attitudes</p>
      <div class="dbg-row" role="group" aria-label="Drift speed">${[1, 10, 100]
        .map((m) => `<button type="button" data-drift="${m}" aria-pressed="${st.driftMul === m}">×${m}</button>`)
        .join('')}</div>
      <label class="dchk"><input type="checkbox" id="dbgDeaths" ${st.naturalDeaths ? 'checked' : ''}> Natural deaths</label>
      <label class="dchk"><input type="checkbox" id="dbgSick" ${st.disease ? 'checked' : ''}> Sicknesses that spread</label>
      <h3 class="dh3">Selected person</h3>
      <p class="dm" id="dbgSel"></p>
      <div class="dbg-row"><button type="button" data-act="kill">Kill</button><button type="button" data-act="retire">Retire and hand over</button></div>
      <div class="dbg-row"><button type="button" data-act="play">Play as them</button><button type="button" data-act="unplay">Stop playing</button></div>
      <div class="dbg-row"><select id="advDim" aria-label="Custom">${dims}</select><select id="advOpt" aria-label="Option"></select></div>
      <div class="dbg-row"><button type="button" data-act="advP">Make them argue for it</button><button
        type="button" data-act="advV">Rally a fifth of the village</button></div>
      <h3 class="dh3">Selected tile</h3><p class="dm" id="dbgTile"></p>
      <label class="dchk"><input type="checkbox" id="dbgEngine" ${ui.engine ? 'checked' : ''}> Engine data on tiles</label>
      <label class="dchk"><input type="checkbox" id="dbgAuto"> Automatic planning</label>
      <h3 class="dh3">Wants to move out</h3><p class="dm" id="dbgOut"></p>
      <p class="dm" id="dbgMsg" aria-live="polite"></p>`;
  const fillOpts = () => {
    const k = +$('advDim').value;
    $('advOpt').innerHTML = Customs.DIMS[k].opts.map((o, j) => `<option value="${j}">${esc(o[1])}</option>`).join('');
  };
  $('advDim').addEventListener('change', fillOpts);
  fillOpts();
  $('dbgDeaths').addEventListener('change', (e) => {
    st.naturalDeaths = e.target.checked;
  });
  $('dbgSick').addEventListener('change', (e) => {
    const yes = /** @type {HTMLInputElement} */ (e.target).checked;
    Sim.command(st, { verb: 'sicknesses', args: { on: yes }, source: 'debug' });
  });
  // a bug in a tile's bar that unfolds the engine's data of the tile (page/ui2place engineFact; Kim, 15 Dec)
  $('dbgEngine').addEventListener('change', (e) => {
    ui.engine = /** @type {HTMLInputElement} */ (e.target).checked;
    ui.cinfo = ui.engine ? 'engine' : ui.cinfo === 'engine' ? null : ui.cinfo;
    redraw('all');
  });
  // the played pawn's automatic planning (Kim, 27 Dec 2026: a debugging aid, so here alone); off, its day begins as a first morning's
  $('dbgAuto').addEventListener('change', (e) => {
    autoRun = /** @type {HTMLInputElement} */ (e.target).checked ? st : null; // kept past the played pawn's death (page/play byHand)
    if (autoRun) Sim.setAuto(st, played(), true);
    else planBegin();
    redraw('all');
    updateDebug();
  });
  updateDebug();
}
const selected = () => (selPawn >= 0 ? selPawn : treeSel >= 0 ? treeSel : -1);
function updateDebug() {
  if (!$('dbgWhen')) return;
  const c = Sim.cal(st.t),
    days = nextMeeting();
  $('dbgWhen').textContent = skipping
    ? $('dbgWhen').textContent
    : `Year ${Sim.shownYearOf(c.year, c.doy)}, ${Sim.SEASONS[c.season]} day ${c.sday + 1}. Next meetings in ${days} ${days === 1 ? 'day' : 'days'}.`;
  $('dbgPerf').textContent = perfLine();
  $('dbgMem').textContent = memLine();
  const auto = /** @type {HTMLInputElement} */ ($('dbgAuto')),
    me = played();
  auto.disabled = me < 0;
  auto.checked = me >= 0 && st.pawns[me].control?.auto !== false;
  const id = selected(),
    p = id >= 0 ? st.pawns[id] : null;
  $('dbgSel').textContent = p
    ? `${Sim.fullName(p)}${p.died !== null ? ' (dead)' : `, ${p.age}, ${roleLine(p)}`}${
        p.advocate ? `; argues for “${optLabel(p.advocate.dim, p.advocate.opt).toLowerCase()}”` : ''
      }`
    : 'Select someone on the map, in the People panel or in the family records.';
  $('dbgTile').textContent = sel >= 0 && tileWhere ? tileWhere : 'Select a tile on the map.';
  const out = st.demand.filter((q) => st.pawns[q].alive);
  $('dbgOut').textContent = out.length
    ? out
        .map(
          (q) =>
            `${Sim.fullName(st.pawns[q])} (${st.pawns[q].age}, ${st.villages[Sim.settlementIdOf(st, st.pawns[q])].name})`,
        )
        .join(', ')
    : 'Nobody right now.';
}
// A report (page/perf, page/crash) on the clipboard, or in the box under the buttons
const copyFrom = (act, text) =>
  copyReport(text, /** @type {HTMLTextAreaElement} */ ($('dbgReport')), drawer.querySelector(`[data-act="${act}"]`));
const dmsg = (t) => {
  const m = $('dbgMsg');
  if (m) m.textContent = t;
};
async function skipYears(n) {
  if (skipping) return;
  skipping = true;
  const days = n * Sim.YEAR_DAYS;
  for (let d = 0; d < days; d++) {
    Sim.command(st, { actor: null, verb: 'skip', args: { hours: Sim.DAY }, source: 'debug' });
    if (d % 4 === 3) {
      $('dbgWhen').textContent = `Skipping: day ${d + 1} of ${days}…`;
      await frame();
    }
  }
  skipping = false;
  st.visualDirty = true;
  dmsg(`Skipped ${n} ${n === 1 ? 'year' : 'years'}.`);
  updateDebug();
}
drawer.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !st || skipping) return;
  const id = selected(),
    p = id >= 0 ? st.pawns[id] : null;
  if (b.dataset.drift) {
    st.driftMul = +b.dataset.drift;
    drawer
      .querySelectorAll('[data-drift]')
      .forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.drift === st.driftMul)));
    return;
  }
  switch (b.dataset.act) {
    case 'perf':
      copyFrom('perf', perfReport());
      break;
    case 'crash':
      copyFrom('crash', lastCrash());
      break;
    case 'skip1':
      skipYears(1);
      break;
    case 'skip10':
      skipYears(10);
      break;
    case 'meet':
      Sim.holdMeetings(st);
      dmsg(st.meetingLog[0] ? st.meetingLog[0].text : '');
      break;
    case 'move':
      Sim.askAll(st);
      dmsg(`Everyone asked; ${st.demand.length} want to move out.`);
      break;
    case 'play': {
      if (!p) {
        dmsg('Select a living person first.');
        break;
      }
      const res = playAs(id);
      if (res === true) flyToFarmOf(id);
      else dmsg(`Not done: ${res}.`);
      break;
    }
    case 'unplay': {
      const res = Sim.uninhabit(st);
      followPlayed = false;
      dmsg(res === true ? 'No pawn is played.' : `Not done: ${res}.`);
      break;
    }
    case 'kill': {
      if (!p) {
        dmsg('Select a living person first.');
        break;
      }
      const res = Sim.command(st, { actor: id, verb: 'kill', source: 'debug' });
      if (res !== true) {
        dmsg(`Not done: ${res}.`);
        break;
      }
      dmsg(`${Sim.fullName(p)} has died.`);
      if (selPawn === id) selPawn = -1;
      break;
    }
    case 'retire': {
      if (!p) {
        dmsg('Select someone who holds a farm and has an heir.');
        break;
      }
      const hh = Sim.holdingOf(st, id),
        res = Sim.command(st, { actor: id, verb: 'retire', source: 'debug' });
      dmsg(res === true ? `${Sim.fullName(p)} hands over ${st.farmsteads[hh.farmstead].name}.` : `Not done: ${res}.`);
      break;
    }
    case 'advP':
    case 'advV': {
      if (!p || p.died !== null) {
        dmsg('Select a living person first.');
        break;
      }
      const dim = +$('advDim').value,
        opt = +$('advOpt').value,
        args = { dim, option: opt };
      if (b.dataset.act === 'advP') {
        const res = Sim.command(st, { actor: id, verb: 'argue', args, source: 'debug' });
        dmsg(
          res === true
            ? `${Sim.fullName(p)} now argues for “${optLabel(dim, opt).toLowerCase()}”.`
            : `Not done: ${res}.`,
        );
      } else {
        const s = st.cenv.settlements[Sim.settlementIdOf(st, p)],
          res = Sim.command(st, { actor: { settlement: s.id }, verb: 'rally', args, source: 'debug' });
        const voiced = Sim.membersOf(st, s.id).filter((q) => Sim.voiceOf(st, q, s) > 0);
        const n = voiced.filter((q) => q.advocate && q.advocate.dim === dim && q.advocate.opt === opt).length;
        dmsg(
          res === true
            ? `${n} of ${voiced.length} voices in ${s.name} now argue for “${optLabel(dim, opt).toLowerCase()}”.`
            : `Not done: ${res}.`,
        );
      }
      break;
    }
  }
  updateDebug();
});
