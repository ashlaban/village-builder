// Esker demo (19 Dec 2026, thread "Explore natural landmarks with bonuses"): a generated world with an esker (rullstensås) laid into it
// right after the generator, before the founders settle, then played some years; screenshots and the wear on the esker against the same
// seed without it. Demo only: no game code changes; the esker is an open sandy ridge (soil sand, vegetation grass) raised ~15 m.
//   node docs/mocks/landmarks/esker.js [--seed 7] [--size t] [--years 8] [--out /tmp/esker] [--none]
const root = require('path').join(__dirname, '../../..'),
  fs = require('fs'),
  path = require('path'),
  os = require('os');
const { chromium } = require(root + '/node_modules/playwright');
const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf('--' + k);
    return i >= 0 ? args[i + 1] : d;
  };
const seed = opt('seed', '7'),
  size = opt('size', 't'),
  years = +opt('years', 8),
  none = args.includes('--none'),
  ridge = args.includes('--ridge'), // v2: the ridge raised in the coarse relief (w.elev) the map is shaded from, laid as pine heath
  tag = opt('tag', none ? 'plain' : 'esker'),
  outDir = path.resolve(opt('out', '/tmp/esker'));
const pixi = fs.readFileSync(root + '/node_modules/pixi.js/dist/pixi.min.js');
let html = require(root + '/tests/lib/page').builtPage();
const hook = (from, to) => {
  if (!html.includes(from)) throw new Error('hook not found: ' + from.slice(0, 60));
  html = html.replace(from, to);
};
hook(
  'let st = null,\n  speed = 1,\n  selPawn = -1;',
  'let st = null,\n  speed = 1,\n  selPawn = -1; window.__vb = { get st() { return st; }, get speed() { return speed; }, Sim: () => Sim, ' +
    'overlay: (id) => chooseOverlay(id), view(x, y, z) { stopIntro(); cam.x = x; cam.y = y; cam.z = z; zt = z; vel.x = vel.y = 0; } };',
);
hook(
  'const wd = await drive(G.generate(seed, opt), (p) => setLoad(null, p * 0.5));',
  'const wd = await drive(G.generate(seed, opt), (p) => setLoad(null, p * 0.5)); if (window.__esker) window.__esker(wd);',
);
fs.mkdirSync(outDir, { recursive: true });
const page_ = path.join(os.tmpdir(), `vb-esker-${process.pid}.html`);
fs.writeFileSync(page_, html);

// Laid into world w in the page: the line of tiles a sinuous ridge follows from NNW to SSE (the ice's flow over Sweden), the longest
// run of land among candidate lines, at most `most` tiles; each raised, laid with sand and grass, its trees gone. Returns the tiles.
function layEsker(w, most, ridge) {
  const T = VB['world/terrain'],
    Bi = VB['world/biomes'];
  const N = w.he.length,
    step = Math.hypot(w.hx[1] - w.hx[0], w.hy[1] - w.hy[0]) || 1;
  // a coarse bucket grid for the nearest tile to a point
  const cell = step * 2,
    buckets = new Map(),
    key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  for (let i = 0; i < N; i++) {
    const k = key(w.hx[i], w.hy[i]);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(i);
  }
  const nearest = (x, y) => {
    let best = -1,
      bd = Infinity;
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const i of buckets.get(cx + a + ',' + (cy + b)) || []) {
          const d = (w.hx[i] - x) ** 2 + (w.hy[i] - y) ** 2;
          if (d < bd) (bd = d), (best = i);
        }
    return best;
  };
  const W = Math.max(...w.hx),
    H = Math.max(...w.hy),
    ang = (-20 * Math.PI) / 180, // the axis: NNW to SSE
    dx = Math.sin(-ang),
    dy = Math.cos(ang);
  let best = [];
  for (let x0 = W * 0.1; x0 < W * 0.9; x0 += step * 0.7)
    for (const ph of [0, 2.1, 4.2]) {
      const line = [];
      for (let s = 0; s < H / dy; s += step * 0.5) {
        const wob = Math.sin(s / (step * 7) + ph) * step * 1.4 + Math.sin(s / (step * 2.9) + ph * 2) * step * 0.5;
        const x = x0 + dx * s + dy * wob,
          y = dy * s - dx * wob;
        if (x < 0 || x > W || y < 0 || y > H) continue;
        const i = nearest(x, y);
        if (line[line.length - 1] !== i) line.push(i);
      }
      // the longest run of land (a river crossed is a gap the ridge keeps across; the sea or a lake ends it)
      let run = [];
      for (const i of line) {
        if (w.water[i]) {
          if (run.length > best.length) best = run;
          run = [];
        } else run.push(i);
      }
      if (run.length > best.length) best = run;
    }
  const tiles = best.slice(0, most).filter((i) => !w.river[i]);
  if (ridge) return layRidge(w, best.slice(0, most), T, Bi);
  for (const i of tiles) {
    w.he[i] += 0.12; // ~15 m (he 1 = 120 m)
    w.soil[i] = T.SOIL.SAND;
    w.veg[i] = T.VEG.GRASS;
    if (w.trees) w.trees[i] = w.treesMax[i] = 0;
    Bi.setBiome(w, i, T.biomeOf(w, i));
  }
  return tiles;
}

// v2: the ridge as relief. The centre line through the tiles, smoothed; every coarse land cell near it raised by a smooth bump
// (cos^2 across, ~1.1 tile radii to each side; beads along: 16 to 26 m), so the hillshade and the height overlay show a ridge; the
// tiles' heights read again from the relief as the generator does; tiles on the crest laid as pine heath (leached sand, dwarf shrub).
function layRidge(w, line, T, Bi) {
  const R = w.R,
    pts = line.map((i) => [w.hx[i], w.hy[i]]),
    sm = pts.map((_, k) => {
      let x = 0, y = 0, n = 0;
      for (let j = Math.max(0, k - 2); j <= Math.min(pts.length - 1, k + 2); j++) (x += pts[j][0]), (y += pts[j][1]), n++;
      return [x / n, y / n];
    });
  const len = [0];
  for (let k = 1; k < sm.length; k++) len.push(len[k - 1] + Math.hypot(sm[k][0] - sm[k - 1][0], sm[k][1] - sm[k - 1][1]));
  const total = len[len.length - 1];
  // the distance from (x, y) to the line and how far along it that nearest point lies
  const near = (x, y) => {
    let bd = Infinity, at = 0;
    for (let k = 1; k < sm.length; k++) {
      const [ax, ay] = sm[k - 1], [bx, by] = sm[k], vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2)), d = Math.hypot(x - ax - t * vx, y - ay - t * vy);
      if (d < bd) (bd = d), (at = len[k - 1] + t * Math.sqrt(L2));
    }
    return [bd, at];
  };
  const half = 1.1 * R,
    metres = w.metres || 120;
  const xs = sm.map((p) => p[0]), ys = sm.map((p) => p[1]);
  const x0 = Math.min(...xs) - 2 * R, x1 = Math.max(...xs) + 2 * R, y0 = Math.min(...ys) - 2 * R, y1 = Math.max(...ys) + 2 * R;
  for (let cy = Math.max(0, Math.floor(y0 / w.STEP)); cy <= Math.min(w.CH - 1, Math.ceil(y1 / w.STEP)); cy++)
    for (let cx = Math.max(0, Math.floor(x0 / w.STEP)); cx <= Math.min(w.CW - 1, Math.ceil(x1 / w.STEP)); cx++) {
      const k = cy * w.CW + cx;
      if (!(w.elev[k] > 0)) continue;
      const [d, at] = near(cx * w.STEP, cy * w.STEP);
      if (d >= half) continue;
      const ends = Math.min(1, at / (3 * R), (total - at) / (3 * R)), // tapers out at both ends
        bead = 21 + 5 * Math.sin(at / (4.5 * R)),
        across = Math.cos((d / half) * (Math.PI / 2)) ** 2;
      w.elev[k] += (bead / metres) * across * Math.max(0.25, ends);
    }
  const cs = (x, y) => VB['world/grid'].csample(w, w.elev, x, y);
  const crest = [];
  for (let i = 0; i < w.he.length; i++) {
    if (w.water[i] || w.hx[i] < x0 || w.hx[i] > x1 || w.hy[i] < y0 || w.hy[i] > y1) continue;
    let s = 2 * cs(w.hx[i], w.hy[i]);
    for (let d = 0, a = Math.PI / 6; d < 6; d++, a += Math.PI / 3) s += cs(w.hx[i] + Math.cos(a) * R * 0.6, w.hy[i] + Math.sin(a) * R * 0.6);
    w.he[i] = s / 8;
    if (near(w.hx[i], w.hy[i])[0] < 0.75 * R && !w.river[i]) crest.push(i);
  }
  for (const i of crest) {
    w.soil[i] = T.SOIL.LEACHED;
    w.veg[i] = T.VEG.SHRUB;
    if (w.trees) w.trees[i] = w.treesMax[i] = 0;
    Bi.setBiome(w, i, T.biomeOf(w, i));
  }
  return crest;
}

(async () => {
  const browser = await chromium.launch(),
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await page.goto('file://' + page_);
  await page.waitForFunction(() => !document.getElementById('landing').hidden, null, { timeout: 60000 });
  // the esker's line is worked out on the same seed in both runs; --none keeps the world as generated and only remembers the line
  await page.evaluate(
    ([src, none, ridge]) => {
      const lay = eval('(' + src[0] + ')'), layRidge = eval('(' + src[1] + ')'); // eslint-disable-line no-unused-vars
      window.__esker = (w) => {
        if (none) {
          const keep = { he: w.he.slice(), soil: w.soil.slice(), veg: w.veg.slice(), biome: w.biome.slice() };
          const trees = w.trees && [w.trees.slice(), w.treesMax.slice()];
          window.__line = lay(w, 40, false);
          w.he.set(keep.he), w.soil.set(keep.soil), w.veg.set(keep.veg), w.biome.set(keep.biome);
          if (trees) w.trees.set(trees[0]), w.treesMax.set(trees[1]);
        } else window.__line = lay(w, 40, ridge);
      };
    },
    [[layEsker.toString(), layRidge.toString()], none, ridge],
  );
  await page.evaluate(
    ([sz, sd]) => {
      document.getElementById('genScenario').value = 'populous';
      document.getElementById('genSize').value = sz;
      document.getElementById('genSeed').value = sd;
      document.getElementById('genForm').dispatchEvent(new Event('submit', { cancelable: true }));
    },
    [size, seed],
  );
  await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 180000 });
  await page.evaluate(() => {
    const w = document.getElementById('chooseWatch');
    if (w) w.click();
    if (window.__vb.speed) document.querySelector('#u2Paces [data-u2speed="0"]').click();
  });
  await page.addStyleTag({ content: '#u2Top, #u2Bottom, #u2Dock, #u2Pins { visibility: hidden !important; }' });
  const t0 = Date.now();
  await page.evaluate(async (n) => {
    const st = window.__vb.st,
      Sim = window.__vb.Sim();
    window.__steps = new Float64Array(st.w.he.length);
    for (let d = 0; d < n * Sim.YEAR_DAYS; d++) {
      Sim.advance(st, Sim.DAY);
      for (let i = 0; i < st.w.worn.length; i++) if (st.w.worn[i]) window.__steps[i] += st.w.worn[i];
      if (d % 12 === 11) await new Promise((r) => setTimeout(r, 0));
    }
    // to high summer for the look
    for (let h = 0; h < 600; h += Sim.DAY) {
      Sim.advance(st, Sim.DAY);
      await new Promise((r) => setTimeout(r, 0));
    }
    st.visualDirty = true;
  }, years);
  console.error(`${tag}: ${years} years in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  const info = await page.evaluate(() => {
    const st = window.__vb.st,
      w = st.w,
      line = window.__line,
      on = new Set(line);
    const near = new Set();
    for (const i of line) for (let d = 0; d < 6; d++) if (w.nb[i * 6 + d] >= 0) near.add(w.nb[i * 6 + d]);
    for (const i of line) near.delete(i);
    const stat = (set) => {
      let worn = 0,
        lane = 0,
        days = 0,
        cross = 0;
      for (const i of set) {
        if (w.worn[i]) worn++;
        if (w.worn[i] >= 2) lane++;
        days += window.__steps[i];
        cross += w.wear[i];
      }
      return { tiles: set.size, wornNow: worn, pathOrLaneNow: lane, wearDays: Math.round(days), crossingsPerTile: +(cross / set.size).toFixed(1) };
    };
    const xs = line.map((i) => w.hx[i]),
      ys = line.map((i) => w.hy[i]);
    return {
      W: w.W,
      H: w.H,
      pop: st.pawns.filter((p) => p.alive).length,
      farms: st.farmsteads.length,
      villages: st.villages.map((v) => ({ name: v.name, x: w.hx[v.center], y: w.hy[v.center], farms: v.farmsteads.length })),
      box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      esker: stat(on),
      beside: stat(near),
      farmsOnOrBeside: st.farmsteads.filter((f) => on.has(f.house) || near.has(f.house)).length,
    };
  });
  fs.writeFileSync(path.join(outDir, `${tag}-info.json`), JSON.stringify(info, null, 1));
  // the coarse relief round the esker, for a finer height map (docs/mocks/landmarks/esker-height.js)
  const relief = await page.evaluate((box) => {
    const w = window.__vb.st.w,
      pad = 6 * w.R,
      c0 = Math.max(0, Math.floor((box[0] - pad) / w.STEP)),
      c1 = Math.min(w.CW - 1, Math.ceil((box[2] + pad) / w.STEP)),
      r0 = Math.max(0, Math.floor((box[1] - pad) / w.STEP)),
      r1 = Math.min(w.CH - 1, Math.ceil((box[3] + pad) / w.STEP));
    const elev = [];
    for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) elev.push(+w.elev[cy * w.CW + cx].toFixed(5));
    return { STEP: w.STEP, R: w.R, metres: w.metres, c0, r0, cols: c1 - c0 + 1, rows: r1 - r0 + 1, elev,
      line: window.__line.map((i) => [w.hx[i], w.hy[i]]) };
  }, info.box);
  fs.writeFileSync(path.join(outDir, `${tag}-relief.json`), JSON.stringify(relief));
  const shoot = async (name, x, y, z) => {
    await page.evaluate(([x, y, z]) => window.__vb.view(x, y, z), [x, y, z]);
    await page.waitForTimeout(2500);
    await page.waitForFunction(() => document.getElementById('lod').hidden, null, { timeout: 90000 }).catch(() => {});
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(outDir, name), type: 'png' });
    console.error('shot', path.join(outDir, name));
  };
  const [x0, y0, x1, y1] = info.box,
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  await shoot(`${tag}-island.png`, info.W / 2, info.H / 2, Math.min(1440 / info.W, 900 / info.H));
  await shoot(`${tag}-whole.png`, cx, cy, Math.min(1440 / (x1 - x0 + 600), 900 / (y1 - y0 + 300)));
  await shoot(`${tag}-close.png`, cx, cy, 1.2);
  await page.evaluate(() => window.__vb.overlay('edheight'));
  await shoot(`${tag}-height.png`, cx, cy, Math.min(1440 / (x1 - x0 + 600), 900 / (y1 - y0 + 300)));
  await shoot(`${tag}-height-close.png`, cx, cy, 1.2);
  await page.evaluate(() => window.__vb.overlay('wear'));
  await shoot(`${tag}-wear.png`, cx, cy, Math.min(1440 / (x1 - x0 + 600), 900 / (y1 - y0 + 300)));
  await browser.close();
  fs.unlinkSync(page_);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
