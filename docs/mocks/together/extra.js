// More art for mock.js, spliced after the town, mining, church and harbour art: the sea ways drawn at a width of their own, and the
// big labels shown only in the overview shot (window.__big).
function togetherExtra(P) {
  const w = st.w, at = (c, r, dx = 0, dy = 0) => { const i = r * w.COLS + c; return [w.hx[i] + dx, w.hy[i] + dy]; };
  const big = new PIXI.Container(); big.zIndex = 1e9; world.addChild(big); window.__big = big;
  for (const rt of P.routes || []) {
    const g = new PIXI.Graphics(), p = rt.pts.map((q) => at(...q));
    for (let k = 0; k + 1 < p.length; k++) {
      const [x0, y0] = p[k], [x1, y1] = p[k + 1], n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / (4 * rt.w)));
      for (let j = 0; j < n; j += 2) g.moveTo(x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n).lineTo(x0 + ((x1 - x0) * (j + 1)) / n, y0 + ((y1 - y0) * (j + 1)) / n);
    }
    g.stroke({ width: rt.w, color: 0xfdf6e3, alpha: 0.9 }); g.zIndex = 1e6; L.labels.addChild(g);
  }
  for (const n of P.big || []) {
    const t = new PIXI.Text({ text: n.text, style: { fontFamily: 'serif', fontSize: n.size, fontStyle: 'italic', fontWeight: 'bold', fill: 0xfdf6e3, stroke: { color: 0x2c201c, width: n.size / 6 } } });
    t.anchor.set(0.5); t.position.set(...at(...n.at)); big.addChild(t);
  }
}
// The seal hunt (Kim, 12 Dec): seals hauled out on a skerry, the try-pot where blubber is boiled to train oil, sealskins stretched
// on frames to dry, and casks of oil for the skipper.
function sealCanvas(v) {
  const K = artKit(30, 16, 811 + v), { g, ink } = K;
  const c = v ? [112, 108, 100] : [138, 134, 126];
  K.shadow(15, 13, 12, 2.2);
  g.beginPath(); g.ellipse(14, 10, v ? 10 : 12, 4, -0.08, 0, 7); ink(c, 0.7);
  g.beginPath(); g.ellipse(v ? 24 : 26, 7.5, 3.4, 2.8, 0, 0, 7); ink(c, 0.7);
  g.beginPath(); g.moveTo(3, 10); g.lineTo(0.5, 8); g.lineTo(0.8, 12.5); g.closePath(); ink(c, 0.5);
  for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(7 + k * 2.6, 8.5 + (k % 2) * 2, 0.9, 0.6, 0, 0, 7); ink([84, 80, 74], 0); }
  return K.c;
}
function trypotCanvas() {
  const K = artKit(30, 30, 821), { g, ink } = K;
  K.shadow(15, 26, 12, 3);
  for (const [x, y] of [[6, 24], [11, 26], [19, 26], [24, 24], [15, 22]]) { g.beginPath(); g.ellipse(x, y, 3, 2, 0, 0, 7); ink([150, 146, 138], 0.5); }
  g.beginPath(); g.ellipse(15, 23, 5, 2, 0, 0, 7); ink([214, 120, 40], 0);
  g.beginPath(); g.moveTo(6, 12); g.quadraticCurveTo(6, 22, 15, 22); g.quadraticCurveTo(24, 22, 24, 12); g.closePath(); ink([44, 40, 38], 0.8);
  g.beginPath(); g.ellipse(15, 12, 9, 2.6, 0, 0, 7); ink([70, 56, 30], 0.6);
  return K.c;
}
function skinframeCanvas() {
  const K = artKit(30, 34, 831), { g, ink, pole } = K;
  K.shadow(15, 31, 12, 2.5);
  pole(4, 31, 6, 4, MP.post, 1.6); pole(26, 31, 24, 4, MP.post, 1.6); pole(5, 6, 25, 6, MP.post, 1.2);
  g.beginPath(); g.ellipse(15, 16, 8, 9, 0, 0, 7); ink([176, 160, 132], 0.6);
  for (const [a, b] of [[5, 8], [25, 8], [5, 24], [25, 24]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(15 + (a - 15) * 0.55, 16 + (b - 16) * 0.6); g.strokeStyle = MP.line; g.lineWidth = 0.4; g.stroke(); }
  return K.c;
}
TM_MAKE.seal = (v) => sealCanvas(v);
TM_MAKE.trypot = () => trypotCanvas();
TM_MAKE.skinframe = () => skinframeCanvas();
