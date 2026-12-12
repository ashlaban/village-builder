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
