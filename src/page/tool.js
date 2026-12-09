// @sys page/tool: the map tool: an act of the plan panel's (page/plan) waiting for a tile, its banner and its marks
// ======== the tool ========
// The page's own state, never saved: the tool in hand (tool, below) and the banner's last html.
let tool = null,
  toolKey = '',
  bannerHTML = '';
const tapWord = coarse ? 'tap' : 'click'; // what a press on the map is called, by the pointer
const toolG = new PIXI.Graphics();
L.hover.addChild(toolG);
// tool: {kind ('plan': a tile of the plan panel's, page/plan), icon, title, needs (what to tap), keep (true: it stays in hand until
// Done), what (the plan's field or meadow), sites (the tiles marked as taking it), msg (the last tap's answer), facts (what the tile
// pointed at is, page/plan's planPoint)}. The banner names it; the next click on the map (page/tileinfo asks first) is toolTap's.
function startTool(t) {
  tool = { sites: [], msg: null, ...t };
  if (activePanel) openPanel(null);
}
function endTool() {
  if (!tool) return;
  tool = null;
  paintBanner();
}
function toolTap(pw, named, i) {
  if (played() < 0) {
    endTool();
    return;
  }
  tool.msg = null;
  if (tool.kind === 'plan') planTap(i); // the plan panel's tile (page/plan)
  renderActions();
}
// The guide's row for the work in hand (VB-1124): the plan tool's field or meadow (break, meadow).
function guideLink(t) {
  const k = t.kind === 'plan' ? (t.what === 'field' ? 'break' : 'meadow') : null;
  return k && Sim.KINDS[k]
    ? `<a href="#" class="guide-link" data-guide="work:${esc(k)}">What ${esc(Sim.KINDS[k].name.toLowerCase())} needs and gives</a>`
    : '';
}
// The banner under the top bar while the tool is in hand: the act, what to tap, the last tap's answer, and Done (or Cancel).
function paintBanner() {
  const el = $('actBanner');
  let h = '';
  if (tool) {
    h =
      `${actIcon(tool.icon)}<div class="txt"><b>${esc(tool.title)}</b>: ${tapWord} ${esc(tool.needs)}${
        tool.facts ? `<span data-facts>${esc(tool.facts)}</span>` : ''
      }${guideLink(tool)}${tool.msg ? `<span class="${tool.msg.bad ? 'bad' : ''}">${esc(tool.msg.text)}</span>` : ''}` +
      `</div><button type="button" data-tool="end"${tool.keep ? ' class="primary"' : ''}>${tool.keep ? 'Done' : 'Cancel'}</button>`;
  }
  el.hidden = !h;
  document.body.classList.toggle('tool-on', !!h);
  if (h !== bannerHTML) {
    bannerHTML = h;
    el.innerHTML = h;
  }
}
$('actBanner').addEventListener('click', (e) => {
  if (!(e.target instanceof Element && e.target.closest('button[data-tool]'))) return;
  endTool();
  if (st) renderActions();
});
// The marks: a white hexagon, as the selection's, on each tile that takes the act, the same width on screen at any zoom; redrawn when
// they or the zoom change. Called each frame (page/animate).
function drawToolMarks() {
  const sites = tool && !document.body.classList.contains('ui-hidden') ? tool.sites : [];
  const key = sites.length ? `${sites.join(',')}|${cam.z.toFixed(3)}` : '';
  if (key === toolKey) return;
  toolKey = key;
  toolG.clear();
  for (const i of sites)
    toolG
      .poly(hexPoly(i, 0.9))
      .fill({ color: 0xffffff, alpha: 0.2 })
      .stroke({ width: 3 / cam.z, color: 0xffffff, alpha: 0.95 });
}
