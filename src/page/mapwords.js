// @sys page/mapwords: the overlays' numbers as letters: one picture of the letters, and one mesh of them for all an overlay's labels
// The graphics card cannot draw text, only pieces of pictures. Each letter is painted once, twice over on one sheet: its dark edge and its
// white face, and each icon once. A label is a quad for each, its edges first and its faces over them, so that no letter's edge lies on the
// face beside it. A new number costs no new picture (Kim, 1 Jan 2027: a picture a number was hundreds of them, painted as the map moved).
const WORDS = {
  size: 22, // the letters' size in a label's own units
  k: 2, // the sheet's pixels to a unit
  edge: 4, // the dark edge's width, half of it inside the letter
  font: '"Inter", system-ui, sans-serif',
  sheet: 512, // the sheet's width, and its height at first, in pixels
  cell: 72, // the height of a row of letters on it, in pixels
  keep: 4000, // the labels' layouts kept
};
const wordSheet = {
  canvas: null,
  g: null,
  texture: null,
  spots: new Map(), // by letter or icon: {face, edge: where on the sheet, [x, y] in pixels; w: their width; adv: a letter's step}
  pairs: new Map(), // what two letters beside each other stand closer
  laid: new Map(), // by a label's parts: its layout
  x: 0,
  y: 0,
  age: 0, // counts the sheets, for the labels laid from an older one
  fresh: false, // letters painted since the card last had it
};
function wordsAnew() {
  const S = wordSheet;
  if (!S.canvas) {
    S.canvas = makeCanvas(WORDS.sheet, WORDS.sheet);
    S.texture = texFrom(S.canvas);
    // a letter painted before its font had come is painted again in it
    document.fonts.addEventListener('loadingdone', wordsAnew);
  }
  S.g = S.canvas.getContext('2d');
  S.g.clearRect(0, 0, S.canvas.width, S.canvas.height);
  for (const m of [S.spots, S.pairs, S.laid]) m.clear();
  S.x = S.y = 0;
  S.age++;
  S.fresh = true;
}
// room for a picture `wide` pixels wide on the sheet: its [x, y]; a sheet that is full begins again, and every label is laid anew
function wordRoom(wide) {
  const S = wordSheet;
  if (S.x + wide > WORDS.sheet) ((S.x = 0), (S.y += WORDS.cell));
  if (S.y + WORDS.cell > WORDS.sheet) wordsAnew();
  const at = [S.x, S.y];
  S.x += Math.ceil(wide) + 2;
  S.fresh = true;
  return at;
}
const wordFont = () => (wordSheet.g.font = `700 ${WORDS.size * WORDS.k}px ${WORDS.font}`);
function letterSpot(c) {
  const S = wordSheet,
    { k, edge, cell } = WORDS;
  let s = S.spots.get(c);
  if (s) return s;
  wordFont();
  const adv = S.g.measureText(c).width,
    w = Math.ceil(adv + 2 * edge * k), // room for the edge, and for a letter that leans out of its step
    at = wordRoom(2 * w), // one room for the two, so that the sheet cannot begin again between them
    spot = { face: at, edge: [at[0] + w, at[1]], w, adv: adv / k };
  const g = S.g;
  wordFont();
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = edge * k;
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#10283c';
  const base = cell * 0.7;
  g.fillText(c, spot.face[0] + edge * k, spot.face[1] + base);
  g.strokeText(c, spot.edge[0] + edge * k, spot.edge[1] + base);
  S.spots.set(c, (s = spot));
  return s;
}
function iconSpot(part) {
  const S = wordSheet,
    k = `\u0000${part.good || part.season}`;
  let s = S.spots.get(k);
  if (s) return s;
  const c = labelIcon(part),
    at = wordRoom(c.width);
  S.g.drawImage(c, ...at);
  S.spots.set(k, (s = { face: at, edge: null, w: c.width, adv: 0 }));
  return s;
}
const pairOf = (a, b) => {
  const S = wordSheet;
  let d = S.pairs.get(a + b);
  if (d === undefined) {
    wordFont();
    d = (S.g.measureText(a + b).width - S.g.measureText(a).width - S.g.measureText(b).width) / WORDS.k;
    S.pairs.set(a + b, d);
  }
  return d;
};
// The layout of a label's parts (page/edmaps: strings, '\n', icons), centred on 0, 0: {wide, high, text, quads: [x, y, width, height, sheet x,
// sheet y, sheet width, sheet height], the edges first}
function wordsLay(parts) {
  const S = wordSheet,
    text = parts.map((x) => (typeof x === 'string' ? x : `\u0000${x.good || x.season}`)).join('\u0001');
  if (!S.canvas || S.laid.size > WORDS.keep) wordsAnew();
  const had = S.laid.get(text);
  if (had) return had;
  const { size, k, edge, cell } = WORDS,
    high = size * 1.15,
    props = PIXI.CanvasTextMetrics.measureFont(`700 ${size}px ${WORDS.font}`),
    base = (props.ascent - props.descent) / 2,
    lay = () => {
      const rows = [{ x: 0, at: [] }];
      for (const part of parts) {
        const row = rows[rows.length - 1];
        if (part === '\n') rows.push({ x: 0, at: [] });
        else if (typeof part === 'string') {
          let was = '';
          row.x += edge / 2;
          for (const c of part) {
            const s = letterSpot(c);
            if (was) row.x += pairOf(was, c);
            row.at.push({ s, x: row.x - edge, y: base - (cell * 0.7) / k, w: s.w / k, h: cell / k, ph: cell });
            row.x += s.adv;
            was = c;
          }
          row.x += edge / 2;
        } else {
          const s = iconSpot(part);
          row.at.push({ s, x: row.x, y: -high / 2, w: high, h: high, ph: s.w });
          row.x += high + 2;
        }
      }
      return rows;
    };
  let age = S.age,
    rows = lay();
  if (S.age !== age) rows = lay(); // the sheet began again under it
  const quads = [];
  for (const side of ['edge', 'face'])
    rows.forEach((row, n) => {
      const down = (n - (rows.length - 1) / 2) * high;
      for (const { s, x, y, w, h, ph } of row.at)
        if (s[side]) quads.push([x - row.x / 2, y + down, w, h, ...s[side], s.w, ph]);
    });
  const out = { wide: Math.max(...rows.map((r) => r.x)), high: rows.length * high, text, quads };
  S.laid.set(text, out);
  return out;
}
// What the labels in a container say and where, icons as '#' (tests/browser-groups.js).
const wordsIn = new WeakMap();
const mapWordsOf = (box) =>
  (wordsIn.get(box) || []).map(({ x, y, s }) => ({
    x,
    y,
    s: s
      .split('\u0001')
      .filter((t) => t !== '\n')
      .map((t) => (t[0] === '\u0000' ? '#' : t))
      .join(''),
  }));
// One overlay's labels, as one mesh in `box`: begin(), put(a layout, x, y, its scale) for each, end().
/** @param {{addChild: (c: any) => any}} box */
function mapWords(box) {
  if (!wordSheet.canvas) wordsAnew();
  let room = 256,
    n = 0,
    drawn = 0,
    at = new Float32Array(8 * room),
    uv = new Float32Array(8 * room);
  const order = (m) => {
      const tri = new Uint32Array(6 * m);
      for (let q = 0; q < m; q++) tri.set([4 * q, 4 * q + 1, 4 * q + 2, 4 * q, 4 * q + 2, 4 * q + 3], 6 * q);
      return tri;
    },
    shape = () => new PIXI.MeshGeometry({ positions: at, uvs: uv, indices: order(room) }),
    mesh = new PIXI.Mesh({ geometry: shape(), texture: wordSheet.texture }),
    said = []; // what stands where, for the tests
  let grown = false;
  box.addChild(mesh);
  wordsIn.set(box, said);
  return {
    begin() {
      n = said.length = 0;
    },
    put(l, x, y, z) {
      if (n + l.quads.length > room) {
        while (n + l.quads.length > room) room *= 2;
        const more = (a) => {
          const b = new Float32Array(8 * room);
          b.set(a);
          return b;
        };
        at = more(at);
        uv = more(uv);
        grown = true;
      }
      const S = WORDS.sheet;
      for (const [qx, qy, qw, qh, sx, sy, sw, sh] of l.quads) {
        const x0 = x + qx * z,
          y0 = y + qy * z,
          x1 = x0 + qw * z,
          y1 = y0 + qh * z,
          u0 = sx / S,
          v0 = sy / S,
          u1 = (sx + sw) / S,
          v1 = (sy + sh) / S,
          o = 8 * n++;
        ((at[o] = x0), (at[o + 1] = y0), (at[o + 2] = x1), (at[o + 3] = y0));
        ((at[o + 4] = x1), (at[o + 5] = y1), (at[o + 6] = x0), (at[o + 7] = y1));
        ((uv[o] = u0), (uv[o + 1] = v0), (uv[o + 2] = u1), (uv[o + 3] = v0));
        ((uv[o + 4] = u1), (uv[o + 5] = v1), (uv[o + 6] = u0), (uv[o + 7] = v1));
      }
      said.push({ x, y, s: l.text });
    },
    end() {
      // the quads left over from a longer laying are folded to a point
      if (n < drawn) at.fill(0, 8 * n, 8 * drawn);
      drawn = n;
      if (grown) {
        const was = mesh.geometry;
        mesh.geometry = shape();
        was.destroy(true);
        grown = false;
      } else {
        mesh.geometry.getBuffer('aPosition').update();
        mesh.geometry.getBuffer('aUV').update();
      }
      mesh.visible = n > 0;
      if (wordSheet.fresh) ((wordSheet.fresh = false), wordSheet.texture.source.update());
    },
  };
}
