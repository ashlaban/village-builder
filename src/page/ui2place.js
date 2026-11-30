// @sys page/ui2place: a tile's place panel and its ring of acts (Kim, 29 Nov 2026)
// ======== a tile's place panel and its ring of acts (Kim, 29 Nov 2026) ========
// A tap on a tile: an info panel attached to the top of the hex, growing upward, in the household panel's style (its name, then its
// state as chips at the bottom; a chip's words unfold above them), and the acts that can be done there as small icons with a label on
// the outline of an invisible larger hexagon around the tile. The panel covers the hexagon's two upper corners, so the acts take the
// other four: the tile's main act on the right, Walk always on the left, the rest on the lower corners; when there are more, the lower
// left corner is a group whose acts unfold on the outline of a hexagon twice as large, near it, as the submodes unfold beside a mode.
// The acts are the callout's own buttons (hudCall), relaid: what they do is unchanged.
const RING_SLOT = [0, 60, 120, 180]; // degrees, y downwards: right, lower right, lower left, left
// The callout's act buttons as ring entries: the button's data-* (what a tap does), its last icon and its label.
function ringActs(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const acts = [...t.content.querySelectorAll('button')]
    .filter((b) => (b.dataset.hud || b.dataset.tab) && b.dataset.hud !== 'pinfo' && b.dataset.hud !== 'uptoggle')
    .map((b) => {
      const svgs = b.querySelectorAll('svg'),
        said = `${b.getAttribute('aria-label') || ''} ${b.title || ''}`;
      return {
        icon: svgs.length ? svgs[svgs.length - 1].outerHTML : '',
        label: (b.textContent || '').trim().replace(/\s+/g, ' ') || b.getAttribute('aria-label') || '',
        attrs: [...b.attributes]
          .filter((a) => a.name.startsWith('data-') || a.name === 'aria-label' || a.name === 'title')
          .map((a) => `${a.name}="${esc(a.value)}"`)
          .join(' '),
        go: b.classList.contains('go'),
        walk: b.dataset.hud === 'walk',
        plan: /plan/i.test(said), // adds a task to the plan: a small + on it
      };
    });
  // a button that says only a number (Fell 1, then 3 and 6 loads) borrows the verb of the one before it
  acts.forEach((a, k) => /^\d+$/.test(a.label) && k && (a.label = `${acts[k - 1].label.split(' ')[0]} ${a.label}`));
  return acts;
}
const ringAt = (deg, r) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
const ringItem = (a, [dx, dy], cls = '') =>
  `<button type="button" class="u2-ract${a.go ? ' go' : ''}${cls}" ${a.attrs || ''} ` +
  `style="left:calc(var(--R) * ${dx.toFixed(3)});top:calc(var(--R) * ${dy.toFixed(3)})">` +
  `<i>${a.icon}${a.plan ? '<s>+</s>' : ''}</i><span>${esc(a.label)}</span></button>`;
function ringHTML(acts) {
  const walk = acts.filter((a) => a.walk),
    rest = acts.filter((a) => !a.walk).sort((a, b) => b.go - a.go),
    slots = [];
  if (rest[0]) slots.push([0, rest[0]]);
  const more = rest.slice(1);
  if (more.length <= 2) more.forEach((a, k) => slots.push([1 + k, a]));
  else slots.push([1, more[0]], [2, { group: more.slice(1) }]);
  if (walk[0]) slots.push([3, walk[0]]);
  let h = '';
  for (const [s, a] of slots) {
    const deg = RING_SLOT[s];
    if (!a.group) {
      h += ringItem(a, ringAt(deg, 1));
      continue;
    }
    const open = hud.ring === s;
    h += ringItem(
      {
        icon: actIcon('queue'),
        label: `${a.group.length} more`,
        attrs: `data-hud="ringgrp" data-slot="${s}" aria-expanded="${open}"`,
      },
      ringAt(deg, 1),
      ` grp${open ? ' on' : ''}`,
    );
    if (!open) continue;
    // the group's acts on the outline of a hexagon twice as large: its corners (2) and the middles of its sides (2 cos 30°), the
    // nearest to the group's corner first, never up under the panel
    const spots = [0, 30, -30, 60, -60, 90, -90, 120]
      .map((d) => deg + d)
      .map((d) => ringAt(d, ((d % 60) + 60) % 60 === 0 ? 2 : 2 * Math.cos(Math.PI / 6)))
      .filter(([, y]) => y > -0.3);
    a.group.forEach((g, k) => spots[k] && (h += ringItem(g, spots[k], ' sub')));
  }
  return h;
}
// The panel and the ring as two marks: the panel anchored above the hex (page/ui2 u2Place), the ring at the tile's centre.
function placeMarks(P, i) {
  const chips = P.facts.some((x) => x.chip !== false)
    ? `<div class="u2-facts">${factChips(P.facts, 'cinfo')}</div>`
    : '';
  const html =
    `<div class="u2-abody"><header><h2>${esc(String(P.title).split(':')[0])}</h2></header>` + // the place's name only; its state is in the chips +
    hudBand(P.band) +
    P.fire +
    placeList(i) +
    factWords(P.facts, 'cinfo') +
    // no line after an act (Kim, 30 Nov: remove the green text); a refusal still says why
    (hud.msg && hud.msg.bad && !hud.tab ? `<p class="u2-msg">${esc(hud.msg.text)}</p>` : '') +
    chips +
    '</div>';
  return [
    { id: `place-${i}`, tile: i, cls: 'u2-anch place', anchor: { over: null, down: false }, html },
    { id: `ring-${i}`, tile: i, cls: 'u2-ring', html: ringHTML(ringActs(P.acts)) },
  ];
}
// The tile's ground as a thin list, as the stores are listed (Kim, 30 Nov): an icon, a name, a number. Only the rows the tile has:
// fertility where it can be farmed (open meadow 100), the walk to fresh water one way, the trees standing as a share of full cover,
// and how hard it is grazed now (the Grazing overlay's bands, in short).
const PLACE_GRAZE = ['light', 'kept open', 'thinning', 'crowded', 'overgrazed'];
function placeList(i) {
  const C = VB['sim/crops'],
    row = (icon, name, val) =>
      `<li><span class="u2-aico">${actIcon(icon)}</span><span>${name}</span><span class="u2-anum">${val}</span></li>`;
  let rows = '';
  if (C.farmable(w, i)) rows += row('sow', 'Fertility', fertilityNumber(C.fertility(w, i)));
  const walk = w.freshWalk ? w.freshWalk[i] : Infinity;
  if (walk < VB['sim/water'].WATER.search)
    rows += row('water', 'Water', walk < 1 / 12 ? 'here' : `${Math.max(5, Math.round((walk * 60) / 5) * 5)} min`);
  if (w.treesMax && w.treesMax[i] > 0)
    rows += row('fell', 'Trees', `${Math.round((100 * w.trees[i]) / w.treesMax[i])}%`);
  if (w.graze && w.graze[i] > 0 && st) {
    const g = VB['sim/grazing'].grazeOf(st, i),
      bands = grazingBands();
    let k = -1;
    while (k + 1 < bands.length && g >= bands[k + 1].at) k++;
    if (k >= 0) rows += row('meadow', 'Grazed', PLACE_GRAZE[k]);
  }
  return rows ? `<ul class="u2-alist u2-aplace">${rows}</ul>` : '';
}
