// @sys page/animate: animating the settlement each frame: oxen at the plough, herds by the farm or out with their herder, the clock and the pawns
// What runs every frame makes nothing anew for each pawn, house or herd where it can: 60 times a second over some 800 pawns it was most of
// the memory the page threw away. A function made inside a loop that reads the loop's own variable is made for every one of them, used or
// not, so the few it is for are handled in a function of their own.
// ---- oxen at the plough (VB-138): the team walks ahead of its driver along the furrow, the ard's beam between them ----
const teamsNow = new Set(); // the drivers whose team is drawn this frame
function drawTeams(show) {
  teamsNow.clear();
  teamOut.clear();
  for (const a of st.agents)
    if (!a.inside && a.job && a.leg && a.leg.kind === 'work' && Sim.withOxen(st, a)) drawTeam(a, show);
  for (const [id, e] of teamDraw)
    if (!teamsNow.has(id)) {
      for (const sp of e.oxen) sp.visible = false;
      e.g.clear();
    }
}
function drawTeam(a, show) {
  const oxen = Sim.team(st, st.households[st.pawns[a.id].household]);
  if (!oxen || !oxen.length) return;
  for (const h of oxen) teamOut.add(h.id);
  if (!show) return;
  teamsNow.add(a.id);
  const ax = drawX[a.id],
    ay = drawY[a.id]; // where its driver is drawn (VB-244)
  let e = teamDraw.get(a.id);
  if (!e) {
    e = {
      oxen: [0, 1].map(() => {
        const sp = new PIXI.Sprite(art.cow[0][1]);
        sp.anchor.set(0.5, 0.92);
        L.objects.addChild(sp);
        return sp;
      }),
      g: new PIXI.Graphics(),
    };
    L.objects.addChild(e.g);
    teamDraw.set(a.id, e);
  }
  const dir = drawFacing[a.id],
    sway = Math.sin(time * 3 + a.id) * 0.6;
  oxen.forEach((h, k) => {
    const sp = e.oxen[k],
      tex = art.cow[(hash(h.id * 7 + 3) * COATS.length) | 0][1];
    if (sp.texture !== tex) sp.texture = tex;
    sp.visible = true;
    sp.scale.set(dir * COW_SCALE.ox, COW_SCALE.ox);
    sp.position.set(ax + dir * (21 + k * 2), ay - 3 + k * 5 + sway);
    sp.zIndex = ay - 3 + k * 5;
  });
  e.g
    .clear()
    .moveTo(ax + dir * 2, ay - 8)
    .lineTo(ax + dir * 12, ay - 6)
    .stroke({ width: 1.1, color: 0x5a4128 });
  e.g.zIndex = ay + 0.1;
}
// The led animals (VB-429): a pawn on the way home with beasts has them on a halter, beside and a little behind it (ledBeasts); a dealer
// leading beasts to or from the fair (VB-1478) has them the same way, on the road and on the host's green beside the goods it set out
// (VB-1726). Up to three go one behind the other, more two abreast; sheep follow the first of them, which is on the halter. A pool by
// pawn and place in its string, refilled each frame.
const ledNow = new Set(); // the places in the strings drawn this frame, by pawn
function drawLed(show) {
  ledNow.clear();
  ledOut.clear();
  for (const a of st.agents) if (!a.inside && mayLead(a)) drawString(a, show);
  for (const [key, e] of ledDraw)
    if (!ledNow.has(key)) {
      e.sp.visible = false;
      e.g.clear();
    }
}
// Whether agent a can have beasts with it (ledBeasts): it has something in hand at a task, or a dealer's load.
const mayLead = (a) => (a.hand && a.job) || st.pawns[a.id].load;
function drawString(a, show) {
  const beasts = ledBeasts(a); // asked first: what is led is not drawn in its herd, its leader in view or not
  if (!show || !rigSeen(a.id)) return;
  const abreast = beasts.length > 3 ? 2 : 1;
  beasts.forEach((b, k) => {
    const key = a.id + ':' + k;
    ledNow.add(key);
    let e = ledDraw.get(key);
    if (!e) {
      const sp = new PIXI.Sprite(art.cow[0][1]);
      sp.anchor.set(0.5, 0.92);
      L.objects.addChild(sp);
      e = { sp, g: new PIXI.Graphics() };
      L.objects.addChild(e.g);
      ledDraw.set(key, e);
    }
    const sheep = b.cow === undefined,
      dir = drawFacing[a.id],
      x = drawX[a.id],
      y = drawY[a.id],
      row = Math.floor(k / abreast),
      side = (k % abreast) * 5 + (abreast > 1 ? 0 : k), // the second beside the first, or a little below it
      back = 13 + (sheep ? 10 : 15) * row + (k % abreast) * 3, // the next row a length further behind
      sway = Math.sin(time * 3 + a.id + k) * 0.5,
      tex = sheep ? art.sheep[0] : art.cow[b.cow][1];
    if (e.sp.texture !== tex) e.sp.texture = tex;
    e.sp.tint = b.tint ?? 0xffffff;
    e.sp.visible = true;
    e.sp.scale.set(dir * b.sc, b.sc);
    e.sp.position.set(x - dir * back, y + 2 + side + sway);
    e.sp.zIndex = y + 2 + side;
    e.g.clear();
    if (sheep && k) return;
    e.g
      .moveTo(x + dir * 1, y - 6)
      .lineTo(x - dir * (back - (sheep ? 3.5 : 5)), y - (sheep ? 0.5 : 3) + side)
      .stroke({ width: 1, color: 0x5a4128 });
    e.g.zIndex = y + 2.1 + side;
  });
}
// The beasts agent `a` leads, each as a herd's are drawn ({cow: its coat, or none for a sheep, sc, tint}; page/settlement herdAnimals):
// the herd fetched home by the job `drove`, the ewes bought (`buy`), the cow of the job `lead` (VB-429), or a dealer's beasts in its load
// (VB-1478). Those still in a herd's record until the leader is home are marked in ledOut, not drawn there too.
function ledBeasts(a) {
  const out = (list) => {
    for (const b of list) ledOut.add(b.id);
    return list;
  };
  const coat = (kind, k) => ({ cow: (hash(a.id * 7 + 3 + k) * COATS.length) | 0, sc: COW_SCALE[kind] });
  const b = buying(a);
  if (b && b.good === 'sheep') {
    const from = st.households[b.from],
      flock = from && VB['sim/herds'].herdOf(st, from, 'sheep');
    return flock ? out(herdAnimals(flock).slice(0, Math.min(b.n, VB['sim/woodsale'].BUY.quanta.sheep))) : [];
  }
  if (a.hand && a.hand.look === 'cow' && a.job) {
    if (a.job.kind === 'drove') return st.herds[a.job.herd] ? out(herdAnimals(st.herds[a.job.herd])) : [];
    return [coat(wantLed(a), 0)];
  }
  const load = st.pawns[a.id].load;
  if (!load || !load.lots) return [];
  return load.lots.filter((x) => x.head && x.n > 0 && COW_SCALE[x.head.kind]).map((x, k) => coat(x.head.kind, k));
}
// The kind of the animal agent `a` fetches from its giver (the job `lead`), marked in ledOut: the first of its kind in the giver's herd,
// as sim/herds' giveAnimal takes it.
function wantLed(a) {
  const plan = st.plans.households.get(st.pawns[a.id].household),
    kind = plan && plan.want && plan.want.kind ? plan.want.kind : 'cow';
  const giver = plan && plan.want && plan.want.from !== null ? st.households[plan.want.from] : null;
  if (giver)
    for (const hd of Sim.herdsOf(st, giver)) {
      const an = hd.head && hd.head.find((h) => h.kind === kind && !ledOut.has(h.id));
      if (an) {
        ledOut.add(an.id);
        break;
      }
    }
  return kind;
}
// The carts (VB-410): a cart at home stands in the farm's yard, as many as the household has; one out is drawn with its pawn, behind it,
// with the load it carries and, for the ox cart, the team before it (the team leaves the byre meanwhile, as at the plough). Which is out
// is read as sim/carts reads it. A cart below the condition it is mended at is drawn worn. A pool of sprites, refilled each frame.
function cartSprite(n) {
  while (cartDraw.length <= n) {
    const sp = new PIXI.Sprite(art.cart.hand.none[0]);
    sp.anchor.set(0.5, 0.85);
    sp.visible = false;
    L.objects.addChild(sp);
    const oxen = [0, 1].map(() => {
      const o = new PIXI.Sprite(art.cow[0][1]);
      o.anchor.set(0.5, 0.92);
      o.visible = false;
      L.objects.addChild(o);
      return o;
    });
    cartDraw.push({ sp, oxen });
  }
  return cartDraw[n];
}
// `near`: zoomed in enough to see the pawns; farther out a cart on the road is hidden with its pawn, one at home still stands there.
function drawCarts(show, near) {
  let n = 0;
  for (const h of houseInfo) {
    const hh = st.households[h.f.household];
    if (!hh || !hh.carts.length) continue;
    const hx = w.hx[h.f.house],
      hy = w.hy[h.f.house];
    let home = 0;
    for (const c of hh.carts) {
      const a = c.by === null ? null : st.agents[c.by],
        away = a && !a.inside && Carts.out(st, c) && st.pawns[a.id].died === null,
        e = cartSprite(n++),
        worn = c.cond < Carts.CART.mendAt ? 1 : 0;
      for (const o of e.oxen) o.visible = false;
      if (!show) {
        e.sp.visible = false;
        continue;
      }
      e.sp.visible = true;
      if (!away && c.at) {
        // left standing where it was unhitched (sim/carts: a load left lying, or the move's cart at the landing, VB-1667)
        e.sp.texture = art.cart[c.kind].none[worn];
        e.sp.scale.set(CART_S);
        e.sp.position.set(c.at.x, c.at.y);
        e.sp.zIndex = c.at.y;
        continue;
      }
      if (!away) {
        const k = home++;
        e.sp.texture = art.cart[c.kind].none[worn];
        e.sp.scale.set(CART_S);
        e.sp.position.set(hx + yardAt(h.f, 'cart')[0] - (k % 2) * 2, hy + yardAt(h.f, 'cart')[1] + k * 4);
        e.sp.zIndex = e.sp.y;
        continue;
      }
      if (!near) {
        e.sp.visible = false;
        if (c.kind === 'ox') for (const q of Sim.team(st, hh) || []) teamOut.add(q.id);
        continue;
      }
      const dir = drawFacing[a.id],
        x = drawX[a.id],
        y = drawY[a.id],
        ox = c.kind === 'ox',
        look = carryLook(a),
        load = art.cart[c.kind][look] ? look : 'none';
      e.sp.texture = art.cart[c.kind][load][worn];
      e.sp.scale.set(dir * CART_S, CART_S);
      // the cart's far end (the shafts, or the yoke) is where the pawn's hand, or the team, is: the cart trails behind
      e.sp.position.set(x - dir * (ox ? 4 : 8), y + 1.5);
      e.sp.zIndex = y - 0.2;
      if (ox) {
        // the team walks ahead of the cart, the pawn at its flank
        const oxen = Sim.team(st, hh) || [], // none: one was sold at the fair the cart is out at
          sway = Math.sin(time * 3 + a.id) * 0.6;
        oxen.forEach((q, k) => {
          for (const t of [q.id]) teamOut.add(t);
          const o = e.oxen[k],
            tex = art.cow[(hash(q.id * 7 + 3) * COATS.length) | 0][1];
          if (o.texture !== tex) o.texture = tex;
          o.visible = true;
          o.scale.set(dir * COW_SCALE.ox, COW_SCALE.ox);
          o.position.set(x + dir * (11 + k * 2), y - 4 + k * 5 + sway);
          o.zIndex = y - 4 + k * 5;
        });
      }
    }
  }
  for (let k = n; k < cartDraw.length; k++) {
    cartDraw[k].sp.visible = false;
    for (const o of cartDraw[k].oxen) o.visible = false;
  }
}
// Whether herd hd is the one its sprites were made for: the same beasts in the same order, or as many sheep of each kind.
function sameHerd(e, hd, gone) {
  if (e.gone !== gone) return false;
  if (gone) return true;
  if (!hd.head) return !e.head && e.ewes === hd.ewes && e.rams === hd.rams && e.lambs === hd.lambs;
  if (!e.head || e.head.length !== 2 * hd.head.length) return false;
  for (let k = 0; k < hd.head.length; k++)
    if (e.head[2 * k] !== hd.head[k].id || e.head[2 * k + 1] !== hd.head[k].kind) return false;
  return true;
}
function drawHerds(c, show) {
  const out = Sim.stalled(c) || c.hour < 6 || c.hour >= 20,
    [x0, y0, x1, y1] = viewRect(60);
  for (const hd of st.herds) {
    let e = herdSprites.get(hd.id);
    const gone = hd.household === null && hd.at === undefined; // emptied (a herd left with nobody stands at its farm; VB-674)
    if (!e || !sameHerd(e, hd, gone)) {
      if (e) for (const a of e.list) a.s.destroy();
      const head = !gone && hd.head ? hd.head.flatMap((h) => [h.id, h.kind]) : null;
      e = { gone, head, ewes: hd.ewes, rams: hd.rams, lambs: hd.lambs, list: [] };
      for (const an of gone ? [] : herdAnimals(hd)) {
        const s = new PIXI.Sprite(an.cow !== undefined ? art.cow[an.cow][0] : art.sheep[0]);
        s.anchor.set(0.5, 0.92);
        s.scale.set(an.sc);
        if (an.tint !== undefined) s.tint = an.tint;
        const r = 4 + hash(an.key) * 10,
          a = hash(an.key + 11) * 6.283;
        e.list.push({
          s,
          id: an.id,
          ox: Math.cos(a) * r,
          oy: Math.sin(a) * r * 0.6,
          ph: hash(an.key + 5) * 6.283,
          sc: an.sc,
          cow: an.cow,
        });
        L.objects.addChild(s);
      }
      herdSprites.set(hd.id, e);
    }
    // out with a herder (VB-136): at its heels on the way, on the pasture while it herds them there, else by the farm
    const hr = hd.herder !== null && st.agents[hd.herder] && !st.agents[hd.herder].inside ? st.agents[hd.herder] : null;
    const at = hr && !hr.path && hr.job && hr.job.kind === 'herd' ? hr.job.site : -1;
    // a herd left at the landing of a farm placed elsewhere stands there (herd.tile, VB-1667) until it is driven home
    // one out on its household's pasture stands there day and night (sim/grazing, Kim 30 Dec 2026)
    const field = hd.afield && hd.household !== null ? st.households[hd.household].pasture : null;
    const stand = hd.tile !== undefined ? hd.tile : field ? field.tile : hd.home,
      cx = at >= 0 ? w.hx[at] : hr ? drawX[hr.id] - drawFacing[hr.id] * 16 : w.hx[stand],
      cy = at >= 0 ? w.hy[at] : hr ? drawY[hr.id] + 3 : w.hy[stand];
    const on = show && !out && cx > x0 && cx < x1 && cy > y0 && cy < y1;
    for (const a of e.list) {
      a.s.visible = on && !teamOut.has(a.id) && !ledOut.has(a.id);
      if (!a.s.visible) continue; // oxen at the plough are drawn with their driver
      const u = time * 0.06 + a.ph,
        x = cx + a.ox + Math.sin(u) * 4,
        y = cy + a.oy + Math.cos(u * 0.7) * 1.6;
      const look = Math.sin(time * 0.25 + a.ph * 3) > 0.75 ? 1 : 0,
        tex = a.cow !== undefined ? art.cow[a.cow][look] : art.sheep[look];
      if (a.s.texture !== tex) a.s.texture = tex;
      a.s.position.set(x, y);
      a.s.zIndex = y;
      a.s.scale.set(Math.cos(u) >= 0 ? a.sc : -a.sc, a.sc);
    }
  }
}
// ---- where each pawn is drawn this frame (VB-244): between its place before the last step (page/speed) and its own, by the share of
// the next step the frames have asked for; a pawn that went indoors, came out or was placed (moved more than a step's walk at the
// fastest, on a lane) is drawn where it is. A pawn at work on a field walks its rows (VB-472): the simulation has it stand at the start of
// its first row, and the page walks it row by row from the tick its work began, at the drawn time. Page state only: nothing of it is
// written to st. ----
let drawX = new Float64Array(0),
  drawY = new Float64Array(0),
  drawStride = new Float64Array(0),
  drawFacing = new Float64Array(0);
const ROW_PACE = 3.2; // map units an hour along a field row, unless the kind sets its own pace
// The place on its rows of a pawn working a field at drawn tick `at`, [x, y, face, distance walked], or null: from the start of its row
// (where its work leg began, a.leg), along rows 26 units long and 6 apart, five across the tile, turning at each end; sowing or reaping,
// along the edge of the part done (page/fieldpart edgeRow), which it walks to first, the hands spread along it.
function rowPlace(a, at) {
  const j = a.job,
    K = j && a.leg && a.leg.kind === 'work' && !a.inside && a.leg ? Sim.KINDS[j.kind] : null;
  if (!K || !K.field) return null;
  const th = VB['sim/fieldwork'].rowAngle(j),
    cx = w.hx[j.site],
    cy = w.hy[j.site],
    c = Math.cos(th),
    sn = Math.sin(th);
  const row0 = Math.round((-sn * (a.leg.x - cx) + c * (a.leg.y - cy) + 12) / 6),
    d = ((K.pace || ROW_PACE) * Math.max(0, at - a.leg.t)) / VB['sim/rules'].TICKS,
    edge = edgeRow(j);
  if (edge !== null) {
    const row = Math.min(22, edge + 2.5 * (row0 % 3)), // the second and third a little ahead, on ground not worked yet
      half = Math.min(13, (28 - Math.abs(row)) * 1.4), // the rows are shorter in the tile's corners
      s = (d + (row0 * 52) / 5) % 52, // out and back again
      along = ((s < 26 ? s - 13 : 39 - s) * half) / 13,
      near = Math.min(1, d / 8); // from where the simulation has it stand, over its first steps
    return [
      a.leg.x + (cx + c * along - sn * row - a.leg.x) * near,
      a.leg.y + (cy + sn * along + c * row - a.leg.y) * near,
      Math.abs(c) > 0.05 ? Math.sign(c * (s < 26 ? 1 : -1)) : a.face,
      d,
    ];
  }
  const k = Math.floor(d / 26),
    u = d - 26 * k,
    dir = k % 2 ? -1 : 1,
    along = dir > 0 ? -13 + u : 13 - u,
    row = -12 + 6 * ((((row0 + k) % 5) + 5) % 5);
  return [cx + c * along - sn * row, cy + sn * along + c * row, Math.abs(c) > 0.05 ? Math.sign(c * dir) : a.face, d];
}
const Carts = VB['sim/carts'],
  CART_S = ART_S * 1.3; // a cart is drawn a little over the scale of the farm art, to read at the zoom the yard is seen from
const posed = [0, 0, 0, 0]; // one pawn's place, face and stride, asked of the simulation into the same list for all
function placePawns() {
  const n = st.agents.length;
  if (drawX.length < n) {
    const cap = Math.max(64, n * 2);
    drawX = new Float64Array(cap);
    drawY = new Float64Array(cap);
    drawStride = new Float64Array(cap);
    drawFacing = new Float64Array(cap);
  }
  const taken = new Map(); // page/workart standPlace
  const at = st.tick + stepShare; // drawn along each walker's leg, ahead of the simulation by less than a step (VB-474)
  for (let i = 0; i < n; i++) {
    const a = st.agents[i],
      pose = Sim.poseOf(st, a, at, posed); // a walker's place from its leg (VB-473)
    const rows = rowPlace(a, at) || standPlace(a, taken);
    if (rows) {
      drawX[i] = rows[0];
      drawY[i] = rows[1];
      drawFacing[i] = rows[2];
      drawStride[i] = pose[3] + rows[3] / 3.4;
      continue;
    }
    drawX[i] = pose[0];
    drawY[i] = pose[1];
    drawFacing[i] = pose[2];
    drawStride[i] = pose[3];
  }
}
let tAcc = 0;
// The daylight over the map follows the time the simulation has reached (st.tick), floored to 5 game minutes, redrawn only when that
// value changes (the old top bar's clock, which read the same, went in Dec 2026; the new interface's calendar shows the date).
// At 30x and over a day is a second or two, and the map would only flicker: it stays in full daylight (Kim, 26 Dec 2026), the wash taken
// out of the page, so that the browser lays no sheet over the map.
const NO_NIGHT = 30,
  noNight = () => speed >= NO_NIGHT && !demo;
let uiClock = null,
  uiClockSt = null;
function updateClock() {
  if (noNight()) {
    if (uiClock !== null) setDaylight(0);
    uiClock = null;
    return;
  }
  const step = Math.floor((st.tick * 6) / 5 + 1e-9); // 5-minute steps from the clock's 6-minute ones (st.tick, VB-235)
  if (step === uiClock && st === uiClockSt) return;
  uiClock = step;
  uiClockSt = st;
  const c = Sim.cal(step / 12),
    minutes = (((step * 5) % 1440) + 1440) % 1440;
  setDaylight(0.4 * lightAt(minutes / 60, c));
}
function setDaylight(dark) {
  dayLight.style.opacity = dark.toFixed(3);
  dayLight.style.display = dark > 0 ? '' : 'none';
}
// The charcoal stack at `tile`, drawn if none stands there yet (page/settlement drawStack).
function stackFor(tile) {
  if (!fireInfo.some((q) => q.tile === tile && q.jobs[0] === 'burncharcoal')) drawStack(w, tile);
}
let fencesRead = -1, // the quarter hour the fences' condition was last read
  begunHour = -1,
  begunKey = '';
function updateSettlement(dt) {
  if (!st) {
    if (w) {
      // a world with no run, the archipelago editor's: its overlays still follow the brush and the zoom, its land the start date's look
      refreshOverlays();
      refreshSeason();
    }
    return;
  }
  perfLap('map');
  if (!simulationAway()) advanceSimulation(dt);
  perfLap('simulation');
  if (stepping()) return; // half done, it is not to be read: the picture stays (page/speed)
  updateClock();
  // a staked site whose work has just begun: its ground is drawn cleared (page/settlement), read once a game hour
  const hour = Math.floor(st.t),
    hourly = hour !== begunHour;
  if (hourly) {
    begunHour = hour;
    const key = Sim.stakedBegun(st).join();
    if (key !== begunKey) ((begunKey = key), (st.visualDirty = true));
  }
  const built = st.visualDirty || st.farmDirty.size > 0 || st.villageDirty.size > 0; // a field, a house or a gate may be another
  if (built || st.rigDirty.size || rebuild.size) redrawSettlement(w);
  perfPiece('settlement');
  cullFarms();
  if (st.treeDirty.size || st.biomeDirty.size) refreshTrees();
  roadsRound(hourly || built || st.pathDirty.size > 0);
  perfPiece('roads and woods');
  refreshOverlays();
  for (const o of fieldSprites) {
    showField(o);
    if (hourly && o.ditch) ditchFade(o.ditch, o.fd);
    const on = o.fd.stage === 'stooks';
    if (o.stooks[0].visible !== on) for (const sk of o.stooks) sk.visible = on;
  }
  for (const o of meadowSprites) {
    const s = meadowLook(o.m);
    if (s !== o.stage) {
      o.stage = s;
      o.sp.texture = fieldTex[s];
    }
    for (const b of o.blooms) b.sp.texture = bloomTex(o.m, b.part) || PIXI.Texture.EMPTY;
  }
  perfPiece('overlays, fields');
  seasonRound();
  perfPiece('season');
  // a stretch is drawn again as it crosses into, or out of, broken (VB-2137: its condition is read, no pass marks it); it wears over
  // years, so it is read each quarter of a game hour, not each frame
  const quarter = Math.floor(st.t * 4);
  if (quarter !== fencesRead) {
    fencesRead = quarter;
    for (const f of fences) {
      const broken = VB['sim/belongings'].fenceCondition(st, f.s) < 0.45;
      if (broken !== f.broken) {
        f.broken = broken;
        redrawFence(f.g, sansOpen(f.s), broken);
      }
    }
  }
  const c = Sim.cal(st.t),
    show = cam.z > 0.28,
    showPawns = cam.z >= PAWN_Z,
    winter = c.season === 3;
  placePawns();
  const [vx0, vy0, vx1, vy1] = viewRect(60),
    rigsUntil = performance.now() + RIG_SLICE;
  let held = 0; // rigs
  for (const a of st.agents) {
    const pp = st.pawns[a.id];
    // one outside the view, or too small to read, is neither posed nor drawn
    const seen =
      showPawns &&
      !a.inside &&
      pp.died === null &&
      drawX[a.id] > vx0 &&
      drawX[a.id] < vx1 &&
      drawY[a.id] > vy0 &&
      drawY[a.id] < vy1;
    if (seen && !rigs[a.id] && performance.now() < rigsUntil) pawnRig(pp);
    const R = rigs[a.id];
    if (!R) continue;
    held++;
    R.root.visible = seen;
    if (!seen) continue;
    ageRig(R, pp); // hair greys and a beard comes with the years (VB-1029)
    const k = sizeAt(pp.age);
    // an idle pawn that stands talking faces the other
    const tk = a.talk,
      other = tk && !a.path && !a.job && st.t >= tk.at && st.t < tk.until ? st.agents[tk.with] : null;
    // a pawn fishing faces the water (VB-117)
    const wet =
      !a.path && a.leg && a.leg.kind === 'work' && a.job && a.job.water !== undefined
        ? w.hx[a.job.water] - drawX[a.id]
        : 0;
    const face =
      other && Math.abs(drawX[other.id] - drawX[a.id]) > 0.5
        ? Math.sign(drawX[other.id] - drawX[a.id])
        : Math.abs(wet) > 0.5
          ? Math.sign(wet)
          : drawFacing[a.id];
    const x = drawX[a.id],
      y = drawY[a.id];
    R.root.position.set(x, y);
    R.root.scale.set((face * PAWN_S * k) / PX, (PAWN_S * k) / PX);
    R.root.zIndex = y;
    // a pawn with a cart pushes or draws it: the load is on the cart, and both hands are on the shafts (VB-410)
    const cart = Carts.cartOf(st, st.households[pp.household], a.id);
    pose(R, cart ? { ...a, hand: null } : a, time, winter, drawStride[a.id]);
    if (cart) {
      R.armF.rotation = R.armB.rotation = -0.9;
      R.tool.visible = false; // an old pawn leans on the cart, not on its stick
    }
    // a dealer with its load for the fair (sim/fair's pawn.load) carries it on the road in a basket on its back, while it carries
    // nothing else; on the green it is set out (page/gathering, VB-303)
    else if (pp.load && a.path && !a.hand && !R.back.visible) {
      R.back.texture = atlas.basket;
      R.back.visible = true;
      R.cloak.visible = false;
    }
  }
  if (held > RIGS_KEPT) for (const a of st.agents) if (rigs[a.id] && !rigSeen(a.id)) dropRig(a.id);
  perfPiece('pawns');
  drawTeams(showPawns);
  drawCarts(show, showPawns);
  drawLed(showPawns);
  perfPiece('carts');
  drawHerds(c, show);
  perfPiece('herds');
  drawStill(); // the boats, and the loads left on the ground (page/stillart)
  perfPiece('boats, loads');
  drawDeer(c, show); // roe deer at the forest edges in the twilight (VB-139, page/deer)
  ring.clear();
  if (selPawn >= 0 && rigSeen(selPawn)) {
    const x = drawX[selPawn],
      y = drawY[selPawn];
    ring.ellipse(x, y + 0.5, 6.5, 2.6).stroke({ width: 1.4 / Math.max(cam.z, 0.6), color: 0xffffff, alpha: 0.95 });
    ring.zIndex = y - 0.5;
  }
  drawTalk(show);
  drawLens();
  drawPlayMark();
  drawGatherings(show); // a mark over each gathering that is on (VB-1032, page/gathering)
  perfPiece('deer, marks');
  offerSuccession();
  perfPiece('succession');
  lifeTick(); // the line's life events as cards and an alert (page/ui2life), after the succession is known
  perfPiece('life events');
  // Where there is wood the hearth is lit in the evening until bedtime, the supper on it, round daybreak, and all through the
  // winter; it is banked for the night otherwise. A lit hearth sends smoke out of the smoke hole, and after dark its light shows.
  const fireHours =
    (c.hour >= Sim.WORK[1] - 1 && c.hour < 22) || (c.hour >= Sim.WORK[0] - 1 && c.hour < Sim.WORK[0] + 1);
  const night = noNight() ? 0 : lightAt(c.hour, c),
    ease = Math.min(1, dt * 1.5),
    near = cam.z > 0.3;
  for (const h of houseInfo) {
    const hh = st.households[h.f.household];
    if (!hh) continue;
    const fireLit = VB['sim/stores'].heldOf(hh, 'wood') > 0.5 && (winter || fireHours),
      cooking = fireLit && c.hour >= Sim.WORK[1] - 1 && c.hour < Sim.WORK[1] + 1;
    h.smoke += ((fireLit ? 0.55 + (cooking ? 0.3 : 0) + (winter ? 0.15 : 0) : 0) - h.smoke) * ease;
    h.fire += ((fireLit ? night : 0) - h.fire) * ease;
    const smoking = near && h.smoke > 0.02;
    for (let k = 0; k < h.puffs.length; k++) {
      const p = h.puffs[k];
      p.visible = smoking;
      if (!smoking) continue;
      const ph = (time * 0.16 + k / h.puffs.length + h.f.id * 0.37) % 1;
      p.position.set(h.cx + ph * 9 + Math.sin(ph * 6 + k) * 1.4, h.cy - ph * 20);
      p.scale.set(0.09 + ph * 0.24);
      p.alpha = Math.min(0.95, (1 - ph * ph) * 2.2 * h.smoke * (ph < 0.1 ? ph * 10 : 1));
    }
    const glowing = near && h.fire > 0.02,
      flicker = reduceMotion ? 1 : 0.86 + 0.14 * Math.sin(time * 7 + h.f.id * 1.7) * Math.sin(time * 2.3 + h.f.id);
    if (h.lit) {
      h.lit.visible = glowing;
      h.lit.alpha = h.fire;
    }
    h.glow.visible = glowing;
    h.glow.alpha = h.fire * 0.75 * flicker;
    const pile = VB['sim/stores'].heldOf(hh, 'wood'),
      level = pile <= 0.5 ? 0 : pile < 10 ? 1 : pile < 22 ? 2 : 3;
    if (h.wood.texture !== art.wood[level]) h.wood.texture = art.wood[level];
    if (h.stack) {
      const need = Sim.winterNeed(st, hh),
        barn = VB['sim/stores'].heldOf(hh, 'hay'),
        k = barn <= 0.5 ? 0 : !need || barn >= 0.75 * need ? 3 : barn >= 0.33 * need ? 2 : 1;
      if (h.stack.texture !== art.haystack[k]) h.stack.texture = art.haystack[k];
    }
    if (h.heap) {
      const n = hh.manure || 0,
        k = n < 4 ? 0 : n < 10 ? 1 : 2;
      h.heap.visible = n >= 0.5;
      if (h.heap.texture !== art.manure[k]) h.heap.texture = art.manure[k];
    }
  }
  // a charcoal stack stands where one is burnt (page/settlement drawStack)
  for (const a of st.agents)
    if (a.job && a.job.kind === 'burncharcoal' && a.leg && a.leg.kind === 'work') stackFor(a.job.site);
  // the tar pits (VB-301) and the craft buildings' fires burn and smoke while someone works at them
  if (fireInfo.length) {
    for (const q of fireInfo) q.burns = false;
    for (const a of st.agents)
      if (a.job && a.leg && a.leg.kind === 'work')
        for (const q of fireInfo) if (q.tile === a.job.site && q.jobs.includes(a.job.kind)) q.burns = true;
    for (const q of fireInfo) {
      const burns = q.burns;
      if (q.show && burns !== q.lit) q.show((q.lit = burns));
      q.smoke += ((burns ? 0.9 : 0) - q.smoke) * ease;
      const on = near && q.smoke > 0.02;
      for (let k = 0; k < q.puffs.length; k++) {
        const p = q.puffs[k];
        p.visible = on;
        if (!on) continue;
        const ph = (time * 0.12 + k / q.puffs.length + q.tile * 0.13) % 1;
        p.position.set(q.x + ph * 7 + Math.sin(ph * 5 + k) * 1.6, q.y - ph * 26);
        p.scale.set(0.12 + ph * 0.32);
        p.alpha = Math.min(0.95, (1 - ph * ph) * 2 * q.smoke * (ph < 0.1 ? ph * 10 : 1));
      }
    }
  }
  perfPiece('houses, fires');
  namesShown();
  for (const l of labels) {
    l.t.scale.set(NAME_SCALE / cam.z);
    l.t.position.set(l.x, l.y);
    l.t.alpha = clamp((1.5 - cam.z) / 0.5, 0, 1);
    l.t.visible = !l.hidden && l.t.alpha > 0.01;
  }
  tAcc += dt;
  if (tAcc > 0.25) {
    tAcc = 0;
    if (drawerTab) renderDrawer();
  }
  perfPiece('names, drawer');
}
