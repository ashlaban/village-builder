// @sys page/gathering: a gathering while it is on (VB-1032): its words and the scale of its mark, for the new interface's pin and panel
//   (page/ui2occ), and the loads set out on the green
// ======== gatherings ========
const OCC_WORDS = {
  meeting: 'The village meeting',
  rite: 'The rite',
  evening: 'The village evening',
  wedding: 'A wedding',
  funeral: 'A funeral ale',
  harvest: 'A harvest home',
  ale: 'An ale evening',
  call: 'A call at a farm',
  gathering: 'The gathering',
};
// How far over the spot a gathering's mark floats, in map units: over the heads, at a church over its roof
const occLift = (o) => (o.church ? 48 : 30);
const occOn = () => (st ? st.occasions.filter((o) => st.t >= o.start && st.t < o.end) : []);
const occScale = () => 1 / Math.max(cam.z, 0.35); // the same size on screen down to a far view, then smaller with the map
// Each frame (page/animate): the loads on the green of each occasion that is on. Its mark is the new interface's pin (page/ui2occ); the old
// interface's drawn mark and card went with it (8 Dec 2026).
function drawGatherings(show) {
  drawGreenLoads(show ? occOn() : []);
}
// The loads set out on the host's green for a gathering's days (VB-303; design.md, The gathering, What the player sees): the load of each
// dealer there (sim/fair's pawn.load), set down in a ring about the spot where its people stand, a lump for each good it holds (a sack of
// grain, a barrel, a bundle of hides or of fish, a bloom of iron). One Graphics, kept across a new world as the selection ring
// is (page/settlement's buildFarms), redrawn only when what is set out changes; the key is read from st.fair.loads, the dealers, not from
// every agent.
// Animals led to the fair are drawn when the fair leads them (VB-1478).
const greenG = new PIXI.Graphics(),
  LUMP_INK = { width: 0.7, color: 0x2c201c, join: 'round' },
  LUMP_FILL = { sack: 0xd9c79c, barrel: 0x8a5a36, hide: 0x9a6a46, lot: 0xb8a27a, bloom: 0x55504c };
let greenKey = '';
function drawGreenLoads(on) {
  const loads = st.fair ? st.fair.loads : [],
    here = (o, id) => {
      const a = st.agents[id];
      return a && a.occasion === o.id && !a.path && st.pawns[id].alive && st.pawns[id].load;
    };
  let key = '';
  for (const o of on)
    if (o.kind === 'gathering')
      for (const id of loads)
        if (here(o, id)) {
          key += `${o.id}:${id}`;
          for (const x of st.pawns[id].load.lots) if (x.n > 0) key += x.good[0] + x.good.length;
          key += ';';
        }
  if (key === greenKey) return;
  const Goods = VB['sim/goods'],
    sets = [];
  for (const o of on) {
    if (o.kind !== 'gathering') continue;
    const ids = loads.filter((id) => here(o, id));
    if (ids.length) sets.push({ o, ids });
  }
  const goodsOf = (id) => [...new Set(st.pawns[id].load.lots.filter((x) => x.n > 0).map((x) => x.good))];
  greenKey = key;
  greenG.clear();
  let low = 0;
  for (const { o, ids } of sets)
    ids.forEach((id, k) => {
      const ring = 22 + 9 * Math.floor(k / 12),
        a = ((k % 12) / 12) * Math.PI * 2 + Math.floor(k / 12) * 0.26,
        x = o.x + Math.cos(a) * ring,
        y = o.y + Math.sin(a) * ring * 0.55;
      low = Math.max(low, y);
      goodsOf(id)
        .slice(0, 3)
        .forEach((g, j) => {
          const lump = Goods.goodOf(g).lump,
            lx = x - 4 + j * 4,
            ly = y - j * 0.6,
            fill = LUMP_FILL[lump] || LUMP_FILL.lot;
          if (lump === 'sack')
            greenG
              .ellipse(lx, ly - 2.6, 2.6, 3)
              .fill(fill)
              .stroke(LUMP_INK);
          else if (lump === 'barrel')
            greenG
              .roundRect(lx - 2.2, ly - 5, 4.4, 5, 1)
              .fill(fill)
              .stroke(LUMP_INK);
          else
            greenG
              .roundRect(lx - 3, ly - 2.4, 6, 2.4, 0.8)
              .fill(fill)
              .stroke(LUMP_INK);
        });
    });
  greenG.zIndex = low + 1;
}
