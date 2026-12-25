// @sys page/editplace: the archipelago editor's Settlement tool: what is placed by hand, laid at once as a run that stands still
// ---- what is placed ----
// Settled by a scenario (the place grid's A scenario and Generate; Kim, 20 Dec 2026), edit.scenario names it and the land is settled at
// once as Play would settle it, on the whole map. Placed by hand (Sim.seed's manual scenario), each place is laid at once by the game's
// own generator. Either way what stands there is that run, which Play begins on a land raised the same. A place added or taken away on a
// scenario's land first turns what the scenario laid into places (edUnscenario), which follow the rules of placing by hand.
const edManual = () => !edit || !edit.scenario;
const edPick = () => /** @type {HTMLSelectElement} */ ($('edSettled'));
let edPlace = null; // the place tool held: 'village', 'farm', 'remove', or null
const edNum = (id) => Number(/** @type {HTMLInputElement} */ ($(id)).value); // a setting of the panel, as a number
const edStale = new Set(); // tiles whose look a run taken away or laid has changed, to paint again
const edMark = (wd, sim) => {
  if (sim) for (const t of sim.used) edStale.add(t);
  if (wd.worn) for (let i = 0; i < wd.N; i++) if (wd.worn[i]) edStale.add(i);
};
// The world put back as kept, with no run: its paint is built anew (page/chunks), as the run's changes of cover are taken back whole.
function edRestore(wd, kept) {
  VB['gen/cover'].restore(wd, kept);
  dropPaint(wd);
}
// The run of the places on a world as kept, or null with none. A place that finds no room is taken out of the list, and the rest laid.
function edLay(wd, kept, seed) {
  const lived = () => edit.places.some((p) => p.village !== undefined || p.farm !== undefined);
  if (edit.scenario) {
    try {
      return Sim.seed(wd, seed, edit.scenario);
    } catch (e) {
      edRestore(wd, kept);
      console.warn('The scenario could not be laid', e);
      return null;
    }
  }
  if (!lived()) edit.places = edit.places.filter((p) => p.way); // with no farm left, its fields and meadows go; roads wait for a run
  while (lived()) {
    try {
      return Sim.seed(wd, seed, 'manual', edit.places);
    } catch (e) {
      edRestore(wd, kept);
      if (e.place === undefined) {
        console.warn('What is placed could not be laid', e);
        return null;
      }
      edit.places.splice(e.place, 1);
    }
  }
  return null;
}
// The run taken off the editor's world, which is as kept again.
function edUnseat() {
  edMark(edit.wd, edit.sim);
  edRestore(edit.wd, edit.kept);
  edit.sim = null;
  buildSettlement(edit.wd, null);
}
// What a scenario laid (sim), as places: each house a household (a couple where two or fewer live, empty or a ruin where none), each
// village's green, and the fields and meadows hand placing does not lay of itself. A place that finds no room is left out (edLay).
function edScenarioPlaces(wd, kept, seed, sim) {
  const homes = [],
    rest = [];
  for (const v of sim.villages) if (v.green) homes.push({ green: v.center });
  for (const f of sim.farmsteads) {
    const n = f.household === null ? 0 : sim.pawns.filter((q) => q.alive && q.household === f.household).length;
    homes.push({ farm: f.house, fill: n ? (n <= 2 ? 'couple' : 'full') : f.state === 'ruin' ? 'ruin' : 'empty' });
    for (const fd of f.fields) rest.push({ field: fd.tile });
    for (const m of f.meadows) rest.push({ meadow: m.tile });
  }
  homes.sort((a, b) => (a.green === undefined ? 0 : 1) - (b.green === undefined ? 0 : 1)); // the houses first, then the greens
  edit.places = homes;
  const laid = edLay(wd, kept, seed),
    have = new Set();
  if (laid) for (const f of laid.farmsteads) for (const x of [...f.fields, ...f.meadows]) have.add(x.tile);
  edRestore(wd, kept);
  edit.places = [...edit.places, ...rest.filter((p) => !have.has(p.field ?? p.meadow))];
}
// A scenario's land turned into what is placed by hand, as one step to undo, before a place tool changes it.
function edUnscenario() {
  if (!edit || !edit.scenario || !edit.sim) return;
  edBegin();
  const sim = edit.sim;
  edMark(edit.wd, sim);
  edRestore(edit.wd, edit.kept);
  edit.scenario = null;
  edScenarioPlaces(edit.wd, edit.kept, edit.p.seed, sim);
  edit.sim = edLay(edit.wd, edit.kept, edit.p.seed);
  edCommit();
}
// Generate: the scenario chosen settles the whole land at once, in place of what was placed (one step to undo).
async function edScenarioLay() {
  if (!edit || !edit.wd || edit.busy || w !== edit.wd) return;
  edBegin();
  edGhost = null;
  edit.scenario = edPick().value;
  edit.places = [];
  await edRelay();
  edCommit();
}
// The places laid anew on the world as kept, and shown.
async function edRelay() {
  if (!edit || !edit.wd || w !== edit.wd) return;
  const wd = edit.wd;
  edMark(wd, edit.sim);
  edRestore(wd, edit.kept);
  edit.sim = edLay(wd, edit.kept, edit.p.seed);
  if (!edit.sim) edWalk(wd);
  edMark(wd, edit.sim);
  const tiles = [...edStale];
  edStale.clear();
  await buildSettlement(wd, edit.sim);
  still = true;
  repaintTiles(tiles, tiles);
  edWays();
  edGhostDraw();
  edSettleEcho();
}
// page/input's mapBrush, for a place tool. A press on the map places a village about the tile, or a household, a field or a meadow on
// it, or takes away the place nearest the tile; a road is drawn by a drag over its tiles, or found by the walkers' own route search
// between two presses. A place that finds no room is not kept, and the panel says so.
const ED_NO_ROOM = {
  village: 'A village finds no room there.',
  ring: 'No ring finds room there: its middle takes a free tile for the green, and each farm ground to till behind it.',
  row: 'No farm finds room along that line: each takes a free tile beside it and ground to till behind.',
  farm: 'A house cannot stand there: it takes land with nothing on it, off the water.',
  field: 'No field can lie there: it takes land with nothing on it, off the water, and a house to belong to.',
  meadow:
    'No meadow can lie there: it takes land with nothing on it, off the water, and a lived-in house to belong to.',
  pawn: 'Press on a house. A child cannot live alone in an empty one, and no one lives in a ruin.',
  green: 'No green can lie there: it takes land with nothing on it, off the water.',
  empty: 'A house cannot stand there: it takes land with nothing on it, off the water.',
  ruin: 'A house cannot stand there: it takes land with nothing on it, off the water.',
  way: 'No road can run there.',
  route: 'No way on foot was found between the two.',
  move: 'It cannot stand there: it takes land with nothing on it, off the water.',
};
const edTintG = new PIXI.Graphics(); // the farms' tints (edFarmTints), under the roads
L.hover.addChild(edTintG);
const edWayG = new PIXI.Graphics();
L.hover.addChild(edWayG);
let edWay = null,
  edFrom = -1; // a road being drawn (its tiles in order); the first press of a road to be found
const edAnchors = (p) =>
  p.way ? p.way : [[p.farm, p.field, p.meadow, p.village, p.pawn, p.green].find((t) => t !== undefined)];
// The roads that the land does not show: one being drawn, the start of one to be found, and all of them while no run stands to wear them.
function edWays() {
  edWayG.clear();
  edTintG.clear();
  if (!edit || !edit.wd || w !== edit.wd || !editorOpen()) return;
  const wd = edit.wd,
    line = (tiles, alpha) => {
      if (tiles.length < 2) return;
      edWayG.moveTo(wd.hx[tiles[0]], wd.hy[tiles[0]]);
      for (let k = 1; k < tiles.length; k++) edWayG.lineTo(wd.hx[tiles[k]], wd.hy[tiles[k]]);
      edWayG.stroke({ width: wd.R * 0.5, color: 0x8a6a3c, alpha, cap: 'round', join: 'round' });
    };
  edFarmTints();
  if (!edit.sim && edManual()) for (const p of edit.places) if (p.way) line(p.way, 0.75); // a scenario's land has no places
  if (edWay) line(edWay, 0.9);
  if (edRow) line(edRow.tiles, 0.9);
  if (edFrom >= 0)
    edWayG
      .circle(wd.hx[edFrom], wd.hy[edFrom], wd.R * 0.5)
      .fill({ color: 0x8a6a3c, alpha: 0.9 })
      .stroke({ width: 2, color: 0xfff4e2 });
}
// Whose land is whose (Kim, 20 Dec 2026: see what was made): while Settlement is open, each farm's house, fields and meadows are washed
// in a colour of the farm's own and ringed in it, so the farms of a village, and which field is of which farm, can be told apart. The
// colours step round the hue circle by the golden angle, so farms laid one after another, which lie side by side, differ most.
function edFarmHue(k) {
  const h = (k * 137.508) % 360,
    s = 0.62,
    l = 0.55,
    a = s * Math.min(l, 1 - l),
    f = (n) => {
      const m = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(m - 3, 9 - m, 1))));
    };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}
function edFarmTints() {
  const sim = edit && edit.sim;
  if (!sim || edTool !== 'settle') return;
  sim.farmsteads.forEach((f, k) => {
    const c = edFarmHue(k);
    for (const x of [...f.fields, ...f.meadows]) {
      edTintG.poly(hexPoly(x.tile, 0.9)).fill({ color: c, alpha: 0.3 });
      edTintG.poly(hexPoly(x.tile, 0.9)).stroke({ width: 2.5, color: c, alpha: 0.9 });
    }
    edTintG.poly(hexPoly(f.house, 0.94)).stroke({ width: 5, color: c, alpha: 0.95 });
  });
}
async function edPlaceAt(sx, sy, first) {
  if (!edit || !edit.wd || edit.busy || w !== edit.wd || !edPlace || edPlace === 'scenario') return;
  if (edPlace === 'village') return edVillageAt(sx, sy, first); // a tap: a cluster about the tile; a drag: a row along it (edRow below)
  if (edit.scenario && first === true) {
    edUnscenario(); // the scenario's land becomes what is placed, to add to or take from
    await edRelay();
  }
  const wd = edit.wd,
    [x, y] = toWorld(sx, sy),
    t = loc(x, y, [0, 0]),
    n = edit.places.length,
    steps = VB['sim/hex'].hexSteps;
  if (edPaintKind()) return edPaintAt(t, first); // fields or meadows painted for one farm (edPaint below)
  if (edDragGhost(x, y, t, first)) return;
  if (first === true) edBegin(); // a person placed or a place taken away is one step to undo (page/editor); a ghost's is edGhostLay's
  if (edPlace === 'way') {
    // drawn: the tiles the drag passes, each a neighbour of the last
    if (first === true) edWay = [];
    if (!edWay) return;
    const last = edWay.length ? edWay[edWay.length - 1] : -1;
    if (first !== null && t >= 0 && t !== last && !wd.water[t]) {
      const gap = last >= 0 && steps(wd, last, t) > 1 ? VB['sim/routes'].findRoute(wd, last, t, 1e9) : null;
      edWay.push(...(gap ? gap.slice(1) : [t]));
    }
    edWays();
    if (first !== null) return;
    const way = edWay;
    edWay = null;
    edWays();
    if (way.length >= 2) await edPropose({ way, stage: 3 }, -1);
    else if (edGhost && edGhost.tiles.has(way[0])) await edGhostLay(); // a tap on the road's ghost places it
    return;
  } else if (first !== true || t < 0) return;
  else if (edPlace === 'route') {
    // found: from the first press to the second; a first press on the road's ghost places it
    if (edFrom < 0 && edGhost && edGhost.tiles.has(t)) return edGhostLay();
    if (edFrom < 0 || edFrom === t) {
      edFrom = wd.water[t] ? -1 : t;
      edWays();
      edSettleEcho();
      return;
    }
    const way = wd.water[t] ? null : VB['sim/routes'].findRoute(wd, edFrom, t, 1e9);
    edFrom = -1;
    edWays();
    if (way && way.length > 1) await edPropose({ way, stage: 3 }, -1);
    else edNoRoom('route');
    return;
  } else if (edPlace === 'remove') {
    let k = -1,
      kd = 2; // the nearest; of those on one tile, the last placed (a person before the house)
    edit.places.forEach((p, j) => {
      for (const a of edAnchors(p)) {
        const d = steps(wd, t, a);
        if (d <= kd) {
          kd = d;
          k = j;
        }
      }
    });
    if (k < 0) return;
    edit.places.splice(k, 1);
  } else if (edPlace === 'pawn') {
    // a person, of the house pressed on or beside
    const f = edit.sim ? edit.sim.farmsteads.find((g) => steps(wd, g.house, t) <= 1) : null,
      age = clamp(Math.round(Number($('edPawnAge').value) || 0), 0, 80);
    edit.places.push({
      pawn: f ? f.house : t,
      sex: $('edPawnSex').value,
      age,
      servant: $('edPawnRole').value === 'servant',
    });
  } else {
    // a press elsewhere than on the ghost moves it there (a press on it is a tap or a drag: edDragGhost)
    return edPropose(
      edPlace === 'farm'
        ? { farm: t, fill: $('edFill').value }
        : edPlace === 'empty' || edPlace === 'ruin'
          ? { farm: t, fill: edPlace }
          : {
              [edPlace]: t,
            },
      t,
    );
  }
  const was = edPlace;
  await edRelay();
  edCommit();
  edNoRoom(was !== 'remove' && edit.places.length <= n ? was : null);
}
// The panel's line for what found no room (a place tool's key), or none.
function edNoRoom(what) {
  const msg = what ? ED_NO_ROOM[what] : '';
  $('edPlaceMsg').hidden = !msg;
  $('edPlaceMsg').textContent = msg;
}
// ---- ghosts: what a place tool would lay, shown before it is laid (Kim, 16 Dec) ----
// A press with a place tool lays nothing at once: the game's own generator lays what is placed so far and the new place together, on the
// world as kept, and what the new place adds (houses, fields, meadows, a green, a road) is read off that run, the world put back, and
// drawn pale over the map, the wooded tiles it would clear marked. Place, or a tap on the ghost, adds it to what is placed, as one
// step; a drag of it, or a press elsewhere, moves it; another tool, or Cancel, drops it. edGhost: { place, tiles: Set, kinds: Map tile -> kind, cleared:
// Set, way: tiles of a road } or null.
let edGhost = null;
const edGhostG = new PIXI.Graphics();
L.hover.addChild(edGhostG);
// The tiles a run built on, by kind: each farm's house, fields and meadows, each village's green.
function edBuilt(sim) {
  const out = new Map();
  if (!sim) return out;
  for (const v of sim.villages) if (v.green) out.set(v.center, 'green');
  for (const f of sim.farmsteads) {
    for (const m of f.meadows) out.set(m.tile, 'meadow');
    for (const fd of f.fields) out.set(fd.tile, 'field');
    out.set(f.house, 'house');
  }
  return out;
}
// The ghost of `place`, pressed at tile t (-1 for a road): laid with what is placed, read, and the world laid again without it.
async function edPropose(place, t) {
  if (!edit || !edit.wd || edit.busy) return;
  const wd = edit.wd,
    before = edBuilt(edit.sim),
    form = place.row ? 'row' : place.ring !== undefined ? 'ring' : null,
    asked = form ? edFormPlaces(place) : [place];
  let laid = asked; // what is kept once it is placed
  if (!asked.length) {
    edGhostDrop();
    return edNoRoom(form);
  }
  edRestore(wd, edit.kept);
  const wood = new Set(),
    kinds = new Map();
  let ok = true;
  try {
    const trial = Sim.seed(wd, edit.p.seed, 'manual', [...edit.places, ...asked]);
    if (place.village !== undefined) laid = edClusterPlaces(place, trial);
    for (const [k, kind] of edBuilt(trial)) if (before.get(k) !== kind) kinds.set(k, kind);
  } catch (e) {
    ok = false;
    if (!(e.place >= edit.places.length)) console.warn('What is placed could not be laid', e);
  }
  edRestore(wd, edit.kept);
  for (const k of kinds.keys()) if (wd.biome[k] === Biomes.B.FOREST || wd.biome[k] === Biomes.B.PINE) wood.add(k);
  edGhost = ok
    ? { place, tiles: new Set(place.way || kinds.keys()), kinds, cleared: wood, way: place.way || null, laid }
    : null;
  if (edGhost && t >= 0) edGhost.tiles.add(t);
  await edRelay();
  edNoRoom(ok ? null : place.way ? 'way' : form || edPlace);
}
// The tile a place stands on (none for a road), and the place moved to another.
const ED_AT = ['village', 'ring', 'farm', 'green', 'field', 'meadow'];
const edAnchor = (p) => {
  const k = ED_AT.find((key) => p[key] !== undefined);
  return k ? p[k] : -1;
};
const edMoved = (p, t) => {
  const k = ED_AT.find((key) => p[key] !== undefined);
  return k ? { ...p, [k]: t } : p;
};
// A press on the ghost (Kim, 16 Dec): a drag moves it, drawn following the pointer and laid anew where it is let go; a tap places it.
// edDrag: { from: [x, y] of the press, moved } while one is held. True when the press is the ghost's.
let edDrag = null;
function edDragGhost(x, y, t, first) {
  if (first === true) {
    if (!edGhost || !edGhost.tiles.has(t)) return false;
    edDrag = { from: [x, y], moved: false };
    return true;
  }
  if (!edDrag) return false;
  const dx = x - edDrag.from[0],
    dy = y - edDrag.from[1];
  if (Math.hypot(dx, dy) > edit.wd.HW * 0.6) edDrag.moved = true;
  if (first === false) {
    if (edDrag.moved) edGhostG.position.set(dx, dy);
    return true;
  }
  const drag = edDrag;
  edDrag = null;
  edGhostG.position.set(0, 0);
  if (!drag.moved) {
    edGhostLay();
    return true;
  }
  if (edGhost.place.row) {
    // a row is moved whole, by its line; what of it comes to lie on water is left out
    const wd = edit.wd,
      row = edGhost.place.row
        .map((k) => loc(wd.hx[k] + dx, wd.hy[k] + dy, [0, 0]))
        .filter((k) => k >= 0 && !wd.water[k]);
    if (row.length >= ED_ROW_MIN) edPropose({ row: [...new Set(row)], gap: edGhost.place.gap }, -1);
    else edGhostDraw();
    return true;
  }
  const at = edAnchor(edGhost.place),
    to = at >= 0 ? loc(edit.wd.hx[at] + dx, edit.wd.hy[at] + dy, [0, 0]) : -1;
  if (to >= 0 && to !== at) edPropose(edMoved(edGhost.place, to), to);
  else edGhostDraw();
  return true;
}
// The ghost added to what is placed: one step, its clearing and building together.
async function edGhostLay() {
  if (!edGhost || !edit || edit.busy) return;
  edBegin(); // the ghost laid, its clearing and building together, is one step to undo (page/editor)
  edit.places.push(...edGhost.laid);
  edGhost = null;
  await edRelay();
  edCommit();
}
// A village's places, read off the run `trial` its ghost was laid in, as it is kept as what the ghost showed (Kim, 20 Dec 2026: laid
// things stay put): each of its houses a household, nearest the green first, its green, and each farm's fields, named its own (Kim, 21 Dec:
// a cluster has its fields, as a row does); so nothing placed later, or taken away before it, lays it otherwise, as the generator
// would, laying "a village of n farms about this tile" again with every press. Laid in one step, it goes in one Undo.
function edClusterPlaces(p, trial) {
  const v = trial.villages.find((u) => u.green && u.center === p.village);
  if (!v) return [];
  return edVillagePlaces(
    v.farmsteads
      .map((id) => trial.farmsteads[id])
      .map((f) => ({ house: f.house, fields: f.fields.map((x) => x.tile) })),
    v.center,
  );
}
// The places of a village's farms ({ house, fields }): its houses, nearest the green first, its green (-1: none), and their fields.
function edVillagePlaces(farms, green) {
  const steps = VB['sim/hex'].hexSteps;
  if (green >= 0)
    farms.sort((a, b) => steps(edit.wd, a.house, green) - steps(edit.wd, b.house, green) || a.house - b.house);
  return [
    ...farms.map((f) => ({ farm: f.house, fill: 'full' })),
    ...(green >= 0 ? [{ green }] : []),
    ...farms.flatMap((f) => f.fields.map((k) => ({ field: k, of: f.house }))),
  ];
}
// The ghost dropped, nothing laid: true if there was one (for page/input's Esc).
function edGhostDrop() {
  if (!edGhost) return false;
  edGhost = null;
  edDrag = null;
  edGhostG.position.set(0, 0);
  edGhostDraw();
  edSettleEcho();
  return true;
}
const ED_GHOST = { house: 0xfff4e2, field: 0xf0d890, meadow: 0xc8e6a0, green: 0xa8dc90 };
function edGhostDraw() {
  edGhostG.clear();
  $('edGhostRow').hidden = !edGhost;
  if (!edGhost || !edit || !edit.wd || w !== edit.wd || !editorOpen()) return;
  const wd = edit.wd,
    g = edGhostG;
  for (const [k, kind] of edGhost.kinds)
    g.poly(hexPoly(k, kind === 'house' ? 0.8 : 0.92)).fill({
      color: ED_GHOST[kind],
      alpha: kind === 'house' ? 0.75 : 0.5,
    });
  for (const k of edGhost.kinds.keys()) g.poly(hexPoly(k, 0.92)).stroke({ width: 2, color: 0xfff4e2, alpha: 0.9 });
  // a wood cleared first: a felled tree's stump on the tile
  for (const k of edGhost.cleared)
    g.circle(wd.hx[k] + wd.R * 0.35, wd.hy[k] + wd.R * 0.3, wd.R * 0.16)
      .fill({ color: 0x7a5530, alpha: 0.95 })
      .stroke({ width: 1.5, color: 0xfff4e2 });
  if (edGhost.way) {
    const way = edGhost.way;
    g.moveTo(wd.hx[way[0]], wd.hy[way[0]]);
    for (let k = 1; k < way.length; k++) g.lineTo(wd.hx[way[k]], wd.hy[way[k]]);
    g.stroke({ width: wd.R * 0.5, color: 0xfff4e2, alpha: 0.55, cap: 'round', join: 'round' });
  }
}
// The Settlement and Scenario panels as things stand, and whether Play can begin: placed by hand, only once something is placed.
function edSettleEcho() {
  const manual = edManual(),
    sim = edit && edit.sim,
    words = START_WORDS[edPick().value];
  $('edSettledNote').textContent =
    `${words.line} Generate settles the whole land so, in place of what is placed; a place added or taken away after turns it into what is placed by hand.`;
  for (const b of $('edPlaces').querySelectorAll('button')) {
    const on = (b.dataset.place === 'none' ? null : b.dataset.place) === edPlace;
    b.setAttribute('aria-pressed', String(on));
    if (on) $('edPlaceName').textContent = b.textContent.trim(); // the grid shows icons; the chosen one's name stands in the head
  }
  $('edFarmsOut').textContent = $('edFarms').value;
  $('edFarmsRow').hidden = $('edFormRow').hidden = $('edGapRow').hidden = edPlace !== 'village';
  $('edFillRow').hidden = edPlace !== 'farm';
  $('edScenRow').hidden = edPlace !== 'scenario';
  $('edPawnRow').hidden = edPlace !== 'pawn';
  $('edPlaceNote').textContent =
    {
      village:
        'Tap the land for a village about that tile: a cluster, or a ring of farms round an open green. Drag a line for a row ' +
        'along it, its farms on alternating sides. Spacing sets how far apart the farms of a row or a ring stand.',
      farm: 'Press on the land: the house stands on that tile, its fields beside it. A wood is felled and grubbed first.',
      pawn: 'Press on a house: the person joins its household. On an empty farm the first adult founds the household and holds the farm.',
      green:
        'Press on a free tile by households you placed: their village takes it as its green, with a well. Far from any, it starts a village.',
      empty: 'Press on the land: a house and fields with no one, for an heir or a settler to take.',
      ruin: 'Press on the land: a farm long empty, its house fallen in and its fields grown over.',
      field: 'Press on free land: the field is of the nearest farm.',
      meadow: 'Press on free land, best meadow, marsh or heath: the hay meadow is of the nearest farm.',
      way: 'Drag over the land to draw the road. Where no one walks it, it fades with the years.',
      route:
        edFrom >= 0
          ? 'Now press where the road ends.'
          : 'Press where the road begins, then where it ends: the way is found as people would walk it.',
      remove:
        'Press on a village\u2019s green, or on a house, field, meadow or road you placed. On a house, those added to it go first.',
    }[edPlace] || 'Drag the map to move it. Choose what to place.';
  if (edPaintKind()) {
    const f = edFarmOn(edPaintOf),
      what = edPaintKind() === 'field' ? 'Fields' : 'Meadows';
    $('edPlaceName').textContent = `${what} of ${f ? f.name : 'the farm'}`;
    $('edPlaceNote').textContent =
      `Drag over the land to give the farm ${what.toLowerCase()}; a drag begun on one of its own takes them away.`;
  }
  if (edGhost) {
    const n = edGhost.cleared.size,
      wood = n ? `, ${n} wooded ${n === 1 ? 'tile' : 'tiles'} cleared first` : '';
    $('edPlaceNote').textContent =
      `Shown pale: what would be laid${wood}. Tap it or Place to lay it; drag it to move it.`;
  }
  const farms = sim ? sim.households.length : 0,
    vs = sim ? sim.villages.length : 0,
    people = sim ? sim.pawns.length : 0;
  const bare = sim ? sim.farmsteads.filter((f) => f.household === null).length : 0;
  const roads = edit ? edit.places.filter((p) => p.way).length : 0,
    lived = !!sim && sim.households.length > 0; // someone to play
  $('edPlaced').textContent =
    (!manual ? `Settled as ${START_WORDS[edit.scenario].name}: ` : '') +
    (sim && farms
      ? `${farms} ${farms === 1 ? 'household' : 'households'} in ${vs} ${vs === 1 ? 'village' : 'villages'}, ${people} people`
      : roads || bare
        ? 'No one lives here yet'
        : 'Nothing yet') +
    (bare ? `, ${bare} empty ${bare === 1 ? 'farm' : 'farms'}` : '') +
    (roads ? `, ${roads} ${roads === 1 ? 'road' : 'roads'}.` : '.') +
    (lived ? '' : ' Play begins once someone lives here.');
  $('edUnplace').disabled = !edit || edit.busy || (!edit.places.length && manual);
  $('edScenGo').disabled = !edit || edit.busy || !edit.wd;
  $('edPlay').disabled = !edit || edit.busy || !edit.wd || (manual && !lived);
}
$('edSettled').innerHTML = START_ORDER.map((k) => `<option value="${k}">${START_WORDS[k].name}</option>`).join('');
$('edSettled').value = 'founders';
$('edSettled').addEventListener('input', edSettleEcho);
$('edScenGo').addEventListener('click', () => edScenarioLay());
$('edPlaces').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  edPlace = b.dataset.place === 'none' ? null : b.dataset.place;
  edFrom = -1;
  edWay = null;
  edGhostDrop();
  $('edPlaceMsg').hidden = true;
  edFold = !!edPlace && edPlace !== 'scenario'; // the scenario's Generate stands in the panel: it does not fold
  edHoldBrush();
  edWays();
  edSettleEcho();
});
for (const b of $('edPlaces').querySelectorAll('[data-ico]'))
  b.insertAdjacentHTML('afterbegin', actIcon(b.dataset.ico));
// the place grid shows icons only: each button's name is its label and its tooltip
for (const b of $('edPlaces').querySelectorAll('button')) {
  b.setAttribute('aria-label', b.textContent.trim());
  b.title = b.textContent.trim();
}
$('edFarms').addEventListener('input', edSettleEcho);
// a setting of the village tool changed: the village shown, if one is, laid anew by it
for (const id of ['edFarms', 'edForm', 'edGap'])
  $(id).addEventListener('change', () => {
    if (!edGhost || edPlace !== 'village') return;
    const { row } = edGhost.place,
      at = edAnchor(edGhost.place);
    edPropose(row ? { row, gap: edNum('edGap') } : edTapVillage(at), row ? -1 : at);
  });
$('edUnplace').addEventListener('click', () => {
  if (edit && !edit.busy && (edit.places.length || edit.scenario)) {
    edBegin();
    edit.places = [];
    edit.scenario = null;
    edGhost = null;
    edRelay().then(edCommit);
  }
});
$('edGhostPlace').addEventListener('click', () => edGhostLay());
$('edGhostCancel').addEventListener('click', () => edGhostDrop());
edSettleEcho();
// ---- a tapped tile's acts (Kim, 20 Dec 2026: select what is placed through the game's act ring) ----
// With no tool held, a tap on a house, a field, a meadow, a green or a road placed opens the tile's panel above it (page/editor
// edInfoMarks) and these acts on the ring round it, as a tile's acts in play: who lives in a house (a family, a young couple, no one,
// a ruin), a person added to it, and Remove. On a scenario's land the first act turns what it laid into what is placed by hand.
// What stands at tile i on the land shown: 'house', 'field', 'meadow', 'green', 'way' or null.
function edWhatAt(i) {
  const sim = edit && edit.sim;
  if (sim) {
    for (const f of sim.farmsteads) {
      if (f.house === i) return 'house';
      if (f.fields.some((x) => x.tile === i)) return 'field';
      if (f.meadows.some((x) => x.tile === i)) return 'meadow';
    }
    if (sim.villages.some((v) => v.green && v.center === i)) return 'green';
  }
  return edit && edit.places.some((p) => p.way && p.way.includes(i)) ? 'way' : null;
}
// The place standing at tile i (its index in what is placed), or -1.
const edPlaceOn = (i) =>
  edit.places.findIndex((p) => (p.way ? p.way.includes(i) : p.pawn === undefined && edAnchors(p)[0] === i));
// who lives in a house: its fill, icon and label (a family: a house lived in, with its door; a couple: two people)
/** @type {[string, () => string, string][]} */
const ED_FILLS = [
  ['full', () => actIcon('home'), 'A family'],
  ['couple', () => ICON.people, 'A couple'],
  ['empty', () => actIcon('emptyfarm'), 'No one'],
  ['ruin', () => actIcon('ruin'), 'A ruin'],
];
// The ring at tile i (page/ui2place ringItem): Remove, on the left as Walk's place in play. Who lives in a house is set in its panel
// (Kim, 20 Dec 2026: the entire household editable, in the household's panel: edHouseBody).
function edActRing(i) {
  if (!edit || edit.busy || !edit.wd || w !== edit.wd || !edWhatAt(i)) return '';
  return ringItem(act({ edact: 'take', tile: i }, actIcon('minus'), 'Remove', { say: 'Remove this' }), ringAt(180, 1));
}
// ---- the household, in the house's panel (Kim, 20 Dec 2026) ----
// A house's panel holds its household: four ways to people it at once (a drawn family, a young couple, no one, a ruin), and each of
// its people as a row to change (name, sex, age, kin or servant) or remove, and Add a person. The first change to one person sets
// the household out person by person (the place's `people`, sim/people listedHousehold), as it stands, kin and names kept.
// The household standing on farm f of the land shown, as a list to place: elders first, servants last; kin by their indices.
function edHouseList(f) {
  const sim = edit.sim,
    hh = f.household === null ? null : sim.households[f.household];
  if (!hh) return [];
  const ids = [...hh.members].sort(
    (a, b) => +sim.pawns[a].servant - +sim.pawns[b].servant || sim.pawns[a].born - sim.pawns[b].born || a - b,
  );
  const at = new Map(ids.map((id, k) => [id, k])),
    spouse = new Map();
  for (const u of sim.unions || [])
    if (u.end === null && at.has(u.a) && at.has(u.b)) spouse.set(u.a, u.b).set(u.b, u.a);
  return ids.map((id) => {
    const q = sim.pawns[id],
      o = { sex: q.sex, age: Math.max(0, Math.floor(q.age)), given: q.given, fatherName: q.fatherName };
    if (q.servant) o.servant = true;
    if (spouse.has(id)) o.spouse = at.get(spouse.get(id));
    if (at.has(q.father)) o.father = at.get(q.father);
    if (at.has(q.mother)) o.mother = at.get(q.mother);
    return o;
  });
}
const edFarmOn = (i) => (edit && edit.sim ? edit.sim.farmsteads.find((f) => f.house === i) : null);
// The household section of house i's panel, or '' where no house stands.
function edHouseBody(i) {
  const f = edFarmOn(i);
  if (!f) return '';
  const k = edManual() ? edPlaceOn(i) : -1,
    p = k >= 0 ? edit.places[k] : null,
    now = p && p.people ? 'listed' : p ? p.fill || 'full' : null,
    list = edHouseList(f);
  const presets = ED_FILLS.map(
    ([fill, icon, label]) =>
      `<button type="button" class="ed-hfill" data-edhh="fill" data-fill="${fill}" data-tile="${i}" aria-pressed="${fill === now}"` +
      ` aria-label="${esc(label)}" title="${esc(label)}">${icon()}</button>`,
  ).join('');
  const rows = list
    .map(
      (q, j) =>
        `<li class="ed-hp" data-tile="${i}" data-j="${j}">` +
        `<input class="ed-hname" data-edhh="given" value="${esc(q.given || '')}" aria-label="Name" maxlength="20">` +
        `<select data-edhh="sex" aria-label="Sex"><option value="f"${q.sex === 'f' ? ' selected' : ''}>F</option>` +
        `<option value="m"${q.sex === 'm' ? ' selected' : ''}>M</option></select>` +
        `<input class="ed-hage" data-edhh="age" type="number" min="0" max="80" value="${q.age}" aria-label="Age">` +
        `<button type="button" class="ed-hrole" data-edhh="servant" aria-pressed="${!!q.servant}" aria-label="Servant"` +
        ` title="${q.servant ? 'A servant' : 'Of the family'}">${q.servant ? actIcon('build') : actIcon('home')}</button>` +
        `<button type="button" data-edhh="drop" aria-label="Remove ${esc(q.given || 'this person')}" title="Remove">${actIcon('minus')}</button></li>`,
    )
    .join('');
  return (
    `<section class="u2-aseg ed-house" data-seg="household"><h3>${ICON.people}<span>Household</span></h3>` +
    `<div class="ed-hfills">${presets}</div><ul class="ed-hlist">${rows}</ul>` +
    `<button type="button" class="ed-hadd" data-edhh="add" data-tile="${i}">${actIcon('me')}<span>Add a person</span></button>` +
    `<h3>${goodIcon('field')}<span>Land</span></h3><div class="ed-hpaint">` +
    `<button type="button" data-edhh="paint" data-kind="field" data-tile="${i}">${goodIcon('field')}<span>Paint fields</span></button>` +
    `<button type="button" data-edhh="paint" data-kind="meadow" data-tile="${i}">${actIcon('hay')}<span>Paint meadows</span></button>` +
    `</div></section>`
  );
}
// A change to house i's household (op: the list, changed in place, or a fill), as one step to undo.
async function edHouseDo(i, op) {
  if (!edit || edit.busy) return;
  if (edit.scenario) {
    edUnscenario();
    await edRelay();
  }
  const k = edPlaceOn(i),
    f = edFarmOn(i);
  if (k < 0 || !f) return;
  edBegin();
  const p = edit.places[k];
  if (typeof op === 'string') edit.places[k] = { farm: p.farm, fill: op };
  else {
    const list = p.people ? p.people.map((q) => ({ ...q })) : edHouseList(f);
    op(list);
    edit.places[k] = { farm: p.farm, people: list };
  }
  await edRelay();
  // the names drawn for those added, kept: the household's people stand in the list's order (sim/people listedHousehold)
  const q = edit.places[k],
    g = edFarmOn(i);
  if (q.people && g && g.household !== null) {
    const ids = [...edit.sim.households[g.household].members].sort((a, b) => a - b);
    q.people.forEach((r, j) => {
      const pw = edit.sim.pawns[ids[j]];
      if (pw && !r.given) Object.assign(r, { given: pw.given, fatherName: pw.fatherName });
    });
  }
  edCommit();
}
// person j of a list taken out, the kin indices after it moved down
function edDropPerson(list, j) {
  list.splice(j, 1);
  for (const q of list)
    for (const key of ['spouse', 'father', 'mother'])
      if (q[key] === j) delete q[key];
      else if (q[key] > j) q[key]--;
}
document.addEventListener('click', (e) => {
  const b = e.target instanceof Element ? e.target.closest('button[data-edhh]') : null;
  if (!(b instanceof HTMLElement) || !editorOpen()) return;
  e.stopPropagation();
  const row = b.closest('.ed-hp'),
    i = Number(row instanceof HTMLElement ? row.dataset.tile : b.dataset.tile),
    j = row instanceof HTMLElement ? Number(row.dataset.j) : -1,
    d = b.dataset.edhh;
  if (d === 'paint') return edPaintFor(i, b.dataset.kind === 'meadow' ? 'meadow' : 'field');
  const op =
    d === 'fill'
      ? b.dataset.fill
      : d === 'add'
        ? (list) => list.push({ sex: 'f', age: 25 })
        : d === 'drop'
          ? (list) => edDropPerson(list, j)
          : d === 'servant'
            ? (list) => (list[j].servant ? delete list[j].servant : (list[j].servant = true))
            : null;
  if (op) edHouseDo(i, op).then(() => u2Marks(edInfoMarks()));
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || !el.dataset.edhh || !editorOpen()) return;
  const row = el.closest('.ed-hp');
  if (!(row instanceof HTMLElement)) return;
  const i = Number(row.dataset.tile),
    j = Number(row.dataset.j),
    d = el.dataset.edhh,
    v = el.value;
  edHouseDo(i, (list) => {
    if (d === 'given') list[j].given = v.trim() || list[j].given;
    else if (d === 'sex') list[j].sex = v === 'm' ? 'm' : 'f';
    else if (d === 'age') list[j].age = clamp(Math.round(Number(v) || 0), 0, 80);
  }).then(() => u2Marks(edInfoMarks()));
});
// An act of the ring done: one step to undo, the land laid anew.
async function edActDo(d) {
  if (!edit || edit.busy) return;
  const i = Number(d.tile);
  if (d.edact !== 'take') return;
  if (edit.scenario) {
    edUnscenario(); // the scenario's land becomes what is placed, to change
    await edRelay();
  }
  edBegin();
  const k = edPlaceOn(i);
  if (k >= 0) {
    // a house goes with the people placed in it
    edit.places = edit.places.filter((p, j) => j !== k && !(edit.places[k].farm !== undefined && p.pawn === i));
    edInfo = -1;
    selectionPinned = false;
  }
  await edRelay();
  edCommit();
  edNoRoom(null);
}
// on the document: the shell (page/ui2's u2) is made after this file
document.addEventListener('click', (e) => {
  const b = e.target instanceof Element ? e.target.closest('button[data-edact]') : null;
  if (!(b instanceof HTMLElement) || !editorOpen()) return;
  e.stopPropagation();
  edActDo(b.dataset).then(() => u2Marks(edInfoMarks()));
});

// ---- fields and meadows painted for one farm (Kim, 20 Dec 2026: B step 3) ----
// Paint fields, or Paint meadows, in a house's panel takes up a brush for that farm: a drag over the land gives it a field (or a hay
// meadow) on each tile passed that is land and free, however far from the house; a drag begun on one of its own takes them away.
// The stroke is drawn as it goes and laid when the pointer lifts, as one step to undo. The farms' colours show whose land is whose.
let edPaintOf = -1; // the house of the farm painted for
function edPaintKind() {
  return edPlace === 'paintfield' ? 'field' : edPlace === 'paintmeadow' ? 'meadow' : null;
}
let edPaintStroke = null; // { erase, tiles: Set } while a drag is under way
const edPaintG = new PIXI.Graphics();
L.hover.addChild(edPaintG);
function edPaintFor(i, kind) {
  edInfo = -1;
  selectionPinned = false;
  edPaintOf = i;
  edOpenTool('settle');
  edPlace = kind === 'meadow' ? 'paintmeadow' : 'paintfield';
  edGhostDrop();
  edFold = true; // the panel folds to its head, the map free to paint on
  edHoldBrush();
  edSettleEcho();
}
// The place painted on tile t for the farm, if any (its index in what is placed).
const edPaintedAt = (t, kind) =>
  edit.places.findIndex((p) => p[kind] === t && (p.of === edPaintOf || p.of === undefined));
async function edPaintAt(t, first) {
  const kind = edPaintKind(),
    wd = edit.wd;
  if (first === true) {
    const f = edFarmOn(edPaintOf),
      own = f && f[kind === 'field' ? 'fields' : 'meadows'].some((x) => x.tile === t);
    edPaintStroke = { erase: !!own, tiles: new Set() };
  }
  if (!edPaintStroke) return;
  const sim = edit.sim;
  if (t >= 0 && first !== null && !wd.water[t] && !wd.river[t]) {
    // a tile taken (a house, another's field or meadow, a green) is left as it is: one thing to a tile
    const taken = sim && sim.used.has(t),
      mine = (() => {
        const f = edFarmOn(edPaintOf);
        return !!f && f[kind === 'field' ? 'fields' : 'meadows'].some((x) => x.tile === t);
      })();
    if (edPaintStroke.erase ? mine : !taken) edPaintStroke.tiles.add(t);
  }
  edPaintG.clear();
  for (const k of edPaintStroke.tiles)
    edPaintG
      .poly(hexPoly(k, 0.9))
      .fill({ color: edPaintStroke.erase ? 0x6a4a3a : kind === 'field' ? 0xf0d890 : 0xc8e6a0, alpha: 0.6 })
      .stroke({ width: 2, color: 0xfff4e2, alpha: 0.9 });
  if (first !== null) return;
  const stroke = edPaintStroke;
  edPaintStroke = null;
  edPaintG.clear();
  if (!stroke.tiles.size) return;
  edBegin();
  if (stroke.erase)
    edit.places = edit.places.filter((p) => !(stroke.tiles.has(p[kind]) && edPaintedAt(p[kind], kind) >= 0));
  else for (const k of stroke.tiles) if (edPaintedAt(k, kind) < 0) edit.places.push({ [kind]: k, of: edPaintOf });
  await edRelay();
  edCommit();
}

// ---- a house, a field, a meadow or a green moved (Kim, 21 Dec 2026: B step 4, "just drag the feature") ----
// With no tool held, a press on a house, a field, a meadow or a green and a drag lifts it: the hex under the pointer is marked as it
// goes, and where the pointer lifts it is laid, as one step to undo. A press that does not move is a tap, and opens the tile's panel; a
// drag begun anywhere else moves the map. Only the hard rules hold a move back (Kim): not on water, one thing to a tile. A house moved
// leaves its fields and meadows where they lie (Kim: "in place"), still its own, and its people go with it. A field or meadow moved
// stays its farm's, however far it is carried. What finds no room is put back as it was, and the panel says so.
let edMoveFrom = -1; // the tile lifted, while a drag of it is under way
const edMoveG = new PIXI.Graphics();
L.hover.addChild(edMoveG);
// page/input's mapGrab: the editor's drag for what stands under the pointer, or null where nothing there can be moved
mapGrab = (sx, sy) => {
  if (!editorOpen() || mapBrush || !edit || edit.busy || !edit.wd || w !== edit.wd) return null;
  const t = loc(...toWorld(sx, sy), [0, 0]),
    what = t >= 0 ? edWhatAt(t) : null;
  if (!what || what === 'way') return null;
  edMoveFrom = t;
  return edMoveDrag;
};
// Whether what is lifted may go to tile t by the hard rules: land, and nothing standing there.
const edMoveFree = (t) =>
  t >= 0 && t !== edMoveFrom && !edit.wd.water[t] && !(edit.sim && edit.sim.used.has(t)) && !edWhatAt(t);
// the tile lifted, ringed, and the tile under the pointer: pale where it may go, dark where it may not
function edMoveDraw(t) {
  edMoveG.clear();
  if (edMoveFrom < 0) return;
  edMoveG.poly(hexPoly(edMoveFrom, 0.94)).stroke({ width: 4, color: 0xfff4e2, alpha: 0.95 });
  if (t >= 0 && t !== edMoveFrom)
    edMoveG
      .poly(hexPoly(t, 0.9))
      .fill({ color: edMoveFree(t) ? 0xfff4e2 : 0x6a4a3a, alpha: 0.55 })
      .stroke({ width: 2.5, color: 0xfff4e2, alpha: 0.9 });
}
// The drag (first: true at the press, false as it moves, null where it lifts, 'cancel' for a tap or a second finger).
async function edMoveDrag(sx, sy, first) {
  const t = loc(...toWorld(sx, sy), [0, 0]),
    from = edMoveFrom;
  if (first === 'cancel') {
    edMoveFrom = -1;
    return edMoveDraw(-1);
  }
  edMoveDraw(first === true ? -1 : t);
  if (first !== null) return;
  edMoveFrom = -1;
  edMoveDraw(-1);
  if (t === from || t < 0) return;
  edMoveFrom = from; // for the rule's check
  const free = edMoveFree(t);
  edMoveFrom = -1;
  if (!free) return edNoRoom('move');
  const open = edInfo === from;
  if ((await edMoveTo(from, t)) && open)
    edInfo = t; // a panel open on what moved goes with it
  else if (edInfo === from) edInfo = -1;
  u2Marks(edInfoMarks());
}
// The place standing on tile a moved to tile b, as one step to undo; false if it found no room there (and nothing changed).
async function edMoveTo(a, b) {
  if (edit.scenario) {
    edUnscenario(); // the scenario's land becomes what is placed, to change
    await edRelay();
  }
  const k = edPlaceOn(a),
    what = edWhatAt(a);
  if (k < 0 || !what || what === 'way') return false;
  edBegin();
  const was = structuredClone(edit.places),
    p = edit.places[k],
    sim = edit.sim;
  if (what === 'house') {
    const f = edFarmOn(a),
      mine = new Set(f ? [...f.fields, ...f.meadows].map((x) => x.tile) : []);
    for (const q of edit.places) {
      // its fields and meadows kept its own where they lie, and its people with it
      if ((q.field !== undefined && mine.has(q.field)) || (q.meadow !== undefined && mine.has(q.meadow))) q.of = b;
      else if (q.of === a) q.of = b;
      if (q.pawn === a) q.pawn = b;
    }
    p.farm = b;
  } else if (what === 'green') p.green = b;
  else {
    // a field or a meadow: its farm named, so it stays that farm's wherever it lies
    const f = sim
      ? sim.farmsteads.find((g) => g[what === 'field' ? 'fields' : 'meadows'].some((x) => x.tile === a))
      : null;
    if (p.of === undefined && f) p.of = f.house;
    p[what] = b;
  }
  const n = edit.places.length;
  await edRelay();
  if (edit.places.length < n || edWhatAt(b) !== what) {
    edit.places = was; // it found no room: all put back as it was
    await edRelay();
    edBefore = null;
    edNoRoom('move');
    return false;
  }
  edCommit();
  edNoRoom(null);
  return true;
}

// ---- the rules bent, as warnings (Kim, 20 Dec 2026: B step 5) ----
// Placing by hand refuses only water and a tile already taken; every other rule of where things go bends, and what bent it is marked
// on its tile with the game's warning pin, and said in words at the top of the tile's panel (sim/byhand handWarnings).
const ED_WARN = {
  ground: 'No farm would stand on this ground: sand, bare rock and the tundra take no fields.',
  barren: 'Nothing grows on this ground: the field gives no grain.',
  far: 'Far from its house: the walk there and back takes from the work.',
  grass: 'Little or no hay grows on this ground.',
  alone: 'No farm belongs to this green\u2019s village yet.',
};
let edWarnMemo = { sim: null, at: new Map() };
// the warnings of the land shown, by tile; none on a scenario's land, which keeps every rule
function edWarnings() {
  const sim = edit && edManual() ? edit.sim : null;
  if (edWarnMemo.sim !== sim) edWarnMemo = { sim, at: sim ? VB['sim/scenarios'].handWarnings(sim) : new Map() };
  return edWarnMemo.at;
}
function edWarnPins() {
  if (!edit || !edit.wd || w !== edit.wd) return [];
  return [...edWarnings()].map(([tile, ks]) => ({
    id: `edwarn-${tile}`,
    tile,
    cls: 'u2-round u2-fixpin a1 ed-warn',
    off: [-24, -4],
    html: `<span title="${esc(ks.map((k) => ED_WARN[k]).join(' '))}">${roundIcon('<i class="u2-fixbang">!</i>')}</span>`,
  }));
}
// the warnings of tile i, as the first section of its panel, or ''
function edWarnBody(i) {
  const ks = edit && edit.wd && w === edit.wd ? edWarnings().get(i) : null;
  if (!ks) return '';
  return (
    `<section class="u2-aseg ed-warns" data-seg="warnings"><h3><b class="u2-afix a1" aria-hidden="true">!</b><span>Rules bent</span></h3>` +
    ks.map((k) => `<p>${esc(ED_WARN[k])}</p>`).join('') +
    `</section>`
  );
}

// ---- a row village and a ring village (Kim, 21 Dec 2026: village forms, in the editor alone) ----
// With A village held, a tap lays the generator's cluster about the tile, or by Form a ring (sim/byhand ringOf), and a drag draws the line
// of a row: a lane, a shore, a ridge. Its farms stand along the line on alternating sides, every edGap tiles, each with its fields in a
// strip behind the house, and its green on the line (sim/byhand rowOf). The row is shown as a ghost first, as a cluster is, and kept as its
// houses, fields and green.
const ED_ROW_MIN = 4; // tiles of a line from which a drag is a row; a shorter one is a tap that slipped
let edRow = null; // the line under way: { tiles: land passed, in order, from: the tile pressed, at: [x, y] last } or null
async function edVillageAt(sx, sy, first) {
  const [x, y] = toWorld(sx, sy),
    t = loc(x, y, [0, 0]);
  if (edDragGhost(x, y, t, first)) return;
  if (first === true) edRow = { tiles: [], from: t, at: [x, y] };
  if (!edRow) return;
  if (first !== null) {
    // every tile between the pointer's last place and this one, as a quick drag passes several at once
    const [ax, ay] = edRow.at,
      n = Math.max(1, Math.ceil(Math.hypot(x - ax, y - ay) / (edit.wd.HW * 0.4)));
    for (let k = 1; k <= n; k++) {
      const j = loc(ax + ((x - ax) * k) / n, ay + ((y - ay) * k) / n, [0, 0]);
      if (j >= 0 && !edit.wd.water[j]) edRowPass(edRow.tiles, j);
    }
    edRow.at = [x, y];
    edWays();
    return;
  }
  const { tiles, from } = edRow;
  edRow = null;
  edWays();
  if (edit.scenario) {
    edUnscenario(); // as in edPlaceAt, but once the line is drawn, as laying the land anew would lose the drag's moves
    await edRelay();
  }
  if (tiles.length >= ED_ROW_MIN) await edPropose({ row: tiles, gap: edNum('edGap') }, -1);
  else if (from >= 0) await edPropose(edTapVillage(from), from);
}
// The village a tap on tile t asks for, by the panel's Form: the generator's cluster, or a ring of farms round a green there.
function edTapVillage(t) {
  const farms = edNum('edFarms'),
    form = /** @type {HTMLSelectElement} */ ($('edForm')).value;
  return form === 'ring' ? { ring: t, farms, gap: edNum('edGap') } : { village: t, farms, fields: true };
}
// Tile j passed by the line: put at its end, unless it is on it. A tile the line can do without (its neighbours on the line touch) goes,
// so that a hand's wobble leaves no spikes in the row.
function edRowPass(tiles, j) {
  if (tiles.includes(j)) return;
  while (tiles.length > 1 && VB['sim/hex'].hexSteps(edit.wd, tiles[tiles.length - 2], j) === 1) tiles.pop();
  tiles.push(j);
}
// The places of a row or a ring: its houses, nearest the green first (edVillagePlaces), its green, and each farm's fields, named its own.
function edFormPlaces({ row, ring, farms, gap }) {
  const wd = edit.wd,
    sim = edit.sim,
    { rowOf, ringOf } = VB['sim/byhand'],
    taken = sim ? sim.used : new Set(),
    greens = sim ? sim.villages.filter((v) => v.green).map((v) => v.center) : [],
    laid = row ? rowOf(wd, row, gap, taken, greens) : ringOf(wd, ring, farms, gap, taken);
  return edVillagePlaces(laid.farms, laid.green);
}
