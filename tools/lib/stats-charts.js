// The statistics page's charts (tools/stats.js): small SVG charts written as strings, with the page's style and its hover script.
// Every chart is 340 units wide and scales to its card; lines carry their hover data in data-hover, read by JS below.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const median = (a) => {
  const b = a.filter((x) => x != null && !isNaN(x)).sort((x, y) => x - y);
  if (!b.length) return null;
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const fmt = (v) => (v == null ? '–' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en') : +v.toFixed(1) + '');
const niceMax = (m) => {
  if (m <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(m))),
    f = m / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const W = 340,
  H = 170,
  M = { l: 38, r: 10, t: 10, b: 24 };

// Lines: one gray line a seed, the median over the seeds in blue. series: [{seed, pts:[[x,y]]}]
function lines(series, { xmax, xlabel = 'year' } = {}) {
  const xs = series.flatMap((s) => s.pts.map((p) => p[0])),
    ys = series.flatMap((s) => s.pts.map((p) => p[1]));
  if (!xs.length) return '<p class="none">no data</p>';
  const x0 = Math.min(...xs, 1),
    x1 = xmax || Math.max(...xs),
    y1 = niceMax(Math.max(...ys));
  const X = (x) => M.l + ((x - x0) / Math.max(1, x1 - x0)) * (W - M.l - M.r),
    Y = (y) => H - M.b - (y / y1) * (H - M.t - M.b);
  const byX = new Map();
  for (const s of series) for (const [x, y] of s.pts) (byX.get(x) || byX.set(x, []).get(x)).push(y);
  const med = [...byX.entries()].sort((a, b) => a[0] - b[0]).map(([x, v]) => [x, median(v)]);
  const d = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
  let g = axes(x0, x1, y1, X, Y, xlabel);
  for (const s of series)
    g += `<path class="seed" data-seed="${s.seed}" d="${d(s.pts)}"><title>seed ${s.seed}</title></path>`;
  g += `<path class="med" d="${d(med)}"/>`;
  // hover data: the median and each seed's value at each x
  const hov = med.map(([x, m]) => ({
    x,
    X: +X(x).toFixed(1),
    m,
    s: series.map((s) => [s.seed, (s.pts.find((p) => p[0] === x) || [])[1]]),
  }));
  return `<svg viewBox="0 0 ${W} ${H}" class="chart lines" data-hover='${esc(JSON.stringify(hov))}'>${g}<line class="cross" y1="${M.t}" y2="${H - M.b}" x1="-9" x2="-9"/><rect class="hit" x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${H - M.t - M.b}"/></svg>`;
}
function axes(x0, x1, y1, X, Y, xlabel) {
  let g = '';
  for (const f of [0, 0.5, 1]) {
    const y = y1 * f;
    g += `<line class="grid" x1="${M.l}" x2="${W - M.r}" y1="${Y(y)}" y2="${Y(y)}"/><text class="ax" x="${M.l - 4}" y="${Y(y) + 3}" text-anchor="end">${fmt(y)}</text>`;
  }
  const step = Math.max(1, Math.ceil((x1 - x0) / 6));
  for (let x = x0; x <= x1; x += step)
    if (X(x) < W - M.r - 30) g += `<text class="ax" x="${X(x)}" y="${H - 8}" text-anchor="middle">${x}</text>`;
  g += `<text class="ax" x="${W - M.r}" y="${H - 8}" text-anchor="end">${xlabel}</text>`;
  return g;
}
// Bars: [{label, v, dots:[per-seed values]}]; horizontal, sorted as given
function hbars(rows, { unit = '' } = {}) {
  const max = niceMax(Math.max(...rows.map((r) => Math.max(r.v, ...(r.dots || [0])))));
  const rh = 22,
    h = rows.length * rh + 8,
    lw = 110,
    X = (v) => lw + (v / max) * (W - lw - 40);
  let g = '';
  rows.forEach((r, i) => {
    const y = 4 + i * rh;
    g += `<text class="lab" x="${lw - 6}" y="${y + 14}" text-anchor="end">${esc(r.label)}</text>`;
    g += `<rect class="bar" x="${lw}" y="${y + 4}" width="${Math.max(1, X(r.v) - lw)}" height="${rh - 8}" rx="3"><title>${esc(r.label)}: ${fmt(r.v)}${unit}</title></rect>`;
    for (const d of r.dots || []) g += `<circle class="dot" cx="${X(d)}" cy="${y + rh / 2}" r="2.2"/>`;
    g += `<text class="val" x="${X(Math.max(r.v, ...(r.dots || [0]))) + 5}" y="${y + 14}">${fmt(r.v)}${unit}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${h}" class="chart">${g}</svg>`;
}
// Histogram of values in bins of width bw from 0; with max, the last bin holds all from it up
function hist(vals, bw, { xlabel = '', max } = {}) {
  if (!vals.length) return '<p class="none">no data</p>';
  const top = max != null ? max : Math.max(...vals),
    n = Math.floor(top / bw) + 1,
    c = Array(n).fill(0);
  for (const v of vals) c[Math.min(n - 1, Math.floor(v / bw))]++;
  const y1 = niceMax(Math.max(...c)),
    X = (i) => M.l + (i / n) * (W - M.l - M.r),
    Y = (y) => H - M.b - (y / y1) * (H - M.t - M.b);
  let g = axes(0, 0, y1, X, Y, '');
  g = g.replace(/<text class="ax" x="[^"]*" y="[^"]*" text-anchor="middle">0<\/text>/, '');
  const bwPx = (W - M.l - M.r) / n;
  c.forEach((v, i) => {
    g += `<rect class="bar" x="${X(i) + 1}" y="${Y(v)}" width="${Math.max(1, bwPx - 2)}" height="${H - M.b - Y(v)}" rx="2"><title>${i * bw}–${(i + 1) * bw}: ${v}</title></rect>`;
  });
  const step = Math.ceil(n / 6);
  for (let i = 0; i <= n; i += step)
    if (X(i) < W - M.r - 40) g += `<text class="ax" x="${X(i)}" y="${H - 8}" text-anchor="middle">${i * bw}</text>`;
  g += `<text class="ax" x="${W - M.r}" y="${H - 8}" text-anchor="end">${esc(xlabel)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${g}</svg>`;
}
// Age pyramid: men left, women right, 5-year bands, all seeds pooled (per seed: divided by the number of seeds)
function pyramid(people, nSeeds) {
  const B = 5,
    n = 16,
    m = Array(n).fill(0),
    f = Array(n).fill(0);
  for (const p of people) (p.sex === 'm' ? m : f)[Math.min(n - 1, Math.floor(p.age / B))] += 1 / nSeeds;
  const mx = niceMax(Math.max(...m, ...f)),
    rh = 12,
    h = n * rh + 26,
    cx = W / 2,
    half = W / 2 - 34,
    X = (v) => (v / mx) * half;
  let g = '';
  for (let i = 0; i < n; i++) {
    const y = h - 22 - (i + 1) * rh;
    g += `<rect class="bar m" x="${cx - 14 - X(m[i])}" y="${y + 1}" width="${X(m[i])}" height="${rh - 2}" rx="2"><title>men ${i * B}–${i * B + B - 1}: ${fmt(m[i])}</title></rect>`;
    g += `<rect class="bar f" x="${cx + 14}" y="${y + 1}" width="${X(f[i])}" height="${rh - 2}" rx="2"><title>women ${i * B}–${i * B + B - 1}: ${fmt(f[i])}</title></rect>`;
    if (i % 2 === 0) g += `<text class="ax" x="${cx}" y="${y + rh - 2}" text-anchor="middle">${i * B}</text>`;
  }
  g += `<text class="ax" x="${cx - 14}" y="${h - 6}" text-anchor="end">♂ men</text><text class="ax" x="${cx + 14}" y="${h - 6}">women ♀</text>`;
  g += `<text class="ax" x="${cx - 14 - half}" y="${h - 6}">${fmt(mx)}</text><text class="ax" x="${cx + 14 + half}" y="${h - 6}" text-anchor="end">${fmt(mx)}</text>`;
  return `<svg viewBox="0 0 ${W} ${h}" class="chart">${g}</svg>`;
}
// Stacked 100% bars, one a row: [{label, parts:{group: v}}], the groups in the fixed order `groups` (colours s0..s6 by that order)
function stacks(rows, groups) {
  if (!rows.length) return '<p class="none">no data</p>';
  const rh = 22,
    lw = 44,
    h = rows.length * rh + 30;
  let g = '';
  rows.forEach((r, i) => {
    const tot = groups.reduce((a, k) => a + (r.parts[k] || 0), 0) || 1,
      y = 4 + i * rh;
    let x = lw;
    g += `<text class="lab" x="${lw - 6}" y="${y + 14}" text-anchor="end">${esc(r.label)}</text>`;
    groups.forEach((k, j) => {
      const v = r.parts[k] || 0,
        wv = (v / tot) * (W - lw - 10);
      if (wv > 0.5)
        g += `<rect class="s${j}" x="${x}" y="${y + 3}" width="${Math.max(0.5, wv - 2)}" height="${rh - 6}" rx="2"><title>${k}: ${Math.round((100 * v) / tot)}%</title></rect>`;
      if (wv > 34)
        g += `<text class="in" x="${x + wv / 2 - 1}" y="${y + 15}" text-anchor="middle">${Math.round((100 * v) / tot)}%</text>`;
      x += wv;
    });
  });
  const key = groups.map((k, j) => `<span><i class="k s${j}"></i>${k}</span>`).join('');
  return `<svg viewBox="0 0 ${W} ${h - 24}" class="chart">${g}</svg><p class="legend foods">${key}</p>`;
}

// Scatter of [x, y, title] with the diagonal y = x: above it grew, below it shrank
function scatter(pts, { xlabel = '', ylabel = '' } = {}) {
  if (!pts.length) return '<p class="none">no data</p>';
  const top = niceMax(Math.max(...pts.flatMap((p) => [p[0], p[1]]))),
    S = H + 60,
    X = (v) => M.l + (v / top) * (W - M.l - M.r),
    Y = (v) => S - M.b - (v / top) * (S - M.t - M.b);
  let g = '';
  for (const f of [0, 0.5, 1])
    g += `<line class="grid" x1="${M.l}" x2="${W - M.r}" y1="${Y(top * f)}" y2="${Y(top * f)}"/><text class="ax" x="${M.l - 4}" y="${Y(top * f) + 3}" text-anchor="end">${fmt(top * f)}</text><text class="ax" x="${X(top * f)}" y="${S - 8}" text-anchor="middle">${f && f < 1 ? fmt(top * f) : ''}</text>`;
  g += `<line class="diag" x1="${X(0)}" y1="${Y(0)}" x2="${X(top)}" y2="${Y(top)}"/>`;
  for (const [x, y, t] of pts)
    g += `<circle class="${y >= x ? 'up' : 'down'}" cx="${X(x).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="3.2"><title>${esc(t)}</title></circle>`;
  g += `<text class="ax" x="${W - M.r}" y="${S - 8}" text-anchor="end">${esc(xlabel)}</text><text class="ax" x="${M.l + 4}" y="${M.t + 8}">${esc(ylabel)}</text>`;
  return `<svg viewBox="0 0 ${W} ${S}" class="chart">${g}</svg>`;
}

const CSS = `
.viz-root{color-scheme:light;--surface-1:#fff;--bg:#f6f3ec;--text-primary:#191919;--text-secondary:#666;--grid:#e6e2d8;--med:#257de0;--seed:#b9b4aa;--bar:#257de0;--m:#257de0;--f:#f47230;
--s0:#f2a600;--s1:#00b894;--s2:#ec4647;--s3:#257de0;--s4:#008a17;--s5:#9c9c9c;--s6:#6a4ce2}
body{margin:0;background:#f6f3ec;font:15px/1.4 system-ui,sans-serif;color:#191919}
main{max-width:1100px;margin:0 auto;padding:12px}
h1{font-size:22px;margin:4px 0}h2{font-size:18px;margin:22px 0 6px}.sub,.note,.legend{color:var(--text-secondary);font-size:13px;margin:2px 0 8px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}
.tile{background:#fff;border-radius:12px;padding:8px;text-align:center;box-shadow:0 1px 2px #0001}
.tile .ic{font-size:22px}.tile .big{font-size:22px;font-weight:700}.tile .lab{font-size:12px;color:#666}.tile .rng{font-size:11px;color:#999;min-height:14px}
.maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.map{margin:0;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px #0001}
.map img{width:100%;display:block;cursor:zoom-in}.map.big{position:fixed;inset:0;z-index:9;overflow:auto;border-radius:0;background:#000d}.map.big img{width:auto;max-width:none;height:auto;min-width:100%}
figcaption .cut{color:#b3261e}figcaption{display:flex;gap:10px;padding:6px 10px;font-size:14px;flex-wrap:wrap;background:#fff}
.legend .k{display:inline-block;width:10px;height:10px;border-radius:5px;margin:0 3px 0 8px;vertical-align:-1px}.foods span{white-space:nowrap;margin-right:4px}.k.s0{background:var(--s0)}.k.s1{background:var(--s1)}.k.s2{background:var(--s2)}.k.s3{background:var(--s3)}.k.s4{background:var(--s4)}.k.s5{background:var(--s5)}.k.f{background:#e6b43c}.k.v{background:none;border:2px solid #fff;box-shadow:0 0 0 1px #999}.k.m{background:#aac85a}.k.h{background:#8a2b1c}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
.card{background:#fff;border-radius:12px;padding:8px 10px;box-shadow:0 1px 2px #0001}
.card h3{font-size:15px;margin:2px 0 4px}.card h3 .ic{margin-right:6px}
details{font-size:13px;color:#555}summary{cursor:pointer;color:#888}
.chart{width:100%;height:auto;display:block;font-size:10px}
.chart .grid{stroke:var(--grid);stroke-width:1}.chart .ax{fill:#777}.chart .lab{fill:#333;font-size:11px}.chart .val{fill:#333;font-size:11px}.chart .in{fill:#fff;font-size:10px;font-weight:600}
.chart .seed{fill:none;stroke:var(--seed);stroke-width:1.2}.chart .seed.on{stroke:#333;stroke-width:2}.chart .med{fill:none;stroke:var(--med);stroke-width:2.5}
.chart .bar{fill:var(--bar)}.chart .bar.f{fill:var(--f)}.chart .dot{fill:#191919;stroke:#fff;stroke-width:1}
.chart .diag{stroke:#999;stroke-dasharray:3 3}.chart .up{fill:#008a17;stroke:#fff}.chart .down{fill:#ec4647;stroke:#fff}.chart .cross{stroke:#999;stroke-dasharray:2 2}.chart .hit{fill:transparent}
.s0{fill:var(--s0)}.s1{fill:var(--s1)}.s2{fill:var(--s2)}.s3{fill:var(--s3)}.s4{fill:var(--s4)}.s5{fill:var(--s5)}.s6{fill:var(--s6)}.k.s6{background:var(--s6)}
.medk{color:var(--med)}.none{color:#999}
#tip{position:fixed;pointer-events:none;background:#222e;color:#fff;font-size:12px;padding:5px 7px;border-radius:6px;display:none;z-index:10;white-space:pre}
nav.jump{display:flex;gap:6px;overflow-x:auto;margin:6px 0 10px;padding-bottom:2px}nav.jump a{flex:none;background:#fff;border-radius:16px;padding:6px 10px;text-decoration:none;color:#191919;font-size:13px;box-shadow:0 1px 2px #0001}h2{scroll-margin-top:8px}
footer{color:#999;font-size:12px;margin:20px 0}`;
const JS = `
const tip=document.getElementById('tip');
document.querySelectorAll('svg.lines').forEach(svg=>{
  const H=JSON.parse(svg.dataset.hover),cross=svg.querySelector('.cross');
  const show=ev=>{const pt=svg.createSVGPoint();const e=ev.touches?ev.touches[0]:ev;pt.x=e.clientX;pt.y=e.clientY;
    const p=pt.matrixTransform(svg.getScreenCTM().inverse());let b=H[0];for(const h of H)if(Math.abs(h.X-p.x)<Math.abs(b.X-p.x))b=h;
    cross.setAttribute('x1',b.X);cross.setAttribute('x2',b.X);
    const f=v=>v==null?'–':(Math.abs(v)>=100?Math.round(v):Math.round(v*10)/10);
    tip.textContent='year '+b.x+'   middle '+f(b.m)+'\\n'+b.s.map(s=>'seed '+s[0]+': '+f(s[1])).join('\\n');
    tip.style.display='block';tip.style.left=Math.min(innerWidth-150,e.clientX+12)+'px';tip.style.top=Math.max(4,e.clientY-40)+'px';};
  svg.addEventListener('mousemove',show);svg.addEventListener('touchstart',show,{passive:true});svg.addEventListener('touchmove',show,{passive:true});
  svg.addEventListener('mouseleave',()=>{tip.style.display='none';cross.setAttribute('x1',-9);cross.setAttribute('x2',-9);});
});
document.addEventListener('touchstart',e=>{if(!e.target.closest('svg.chart'))tip.style.display='none'},{passive:true});
document.querySelectorAll('svg.chart:not(.lines)').forEach(svg=>svg.addEventListener('click',ev=>{const t=ev.target.querySelector&&ev.target.querySelector('title');if(!t){tip.style.display='none';return}tip.textContent=t.textContent;tip.style.display='block';tip.style.left=Math.min(innerWidth-170,ev.clientX+12)+'px';tip.style.top=Math.max(4,ev.clientY-40)+'px';}));
document.querySelectorAll('.map img').forEach(i=>i.addEventListener('click',()=>i.parentNode.classList.toggle('big')));`;

module.exports = { esc, median, fmt, lines, hbars, hist, pyramid, stacks, scatter, CSS, JS };
