// @sys page/editplace: the archipelago editor's Settlement tool: what is placed by hand, laid at once as a run that stands still
// ---- what is placed ----
// Settled by a scenario (the place grid's A scenario and Generate; Kim, 20 Dec 2026), edit.scenario names it and the land is settled at
// once as Play would settle it, on the whole map. Placed by hand (Sim.seed's manual scenario), each place is laid at once by the game's
// own generator. Either way what stands there is that run, which Play begins on a land raised the same. A place added or taken away on a
// scenario's land first turns what the scenario laid into places (edUnscenario), which follow the rules of placing by hand.
const edManual = () => !edit || !edit.scenario;
const edPick = () => /** @type {HTMLSelectElement} */ ($('edSettled'));
let edPlace = null; // the place tool held: 'village', 'farm', 'remove', or null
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
  farm: 'A house cannot stand there, or finds no fields about it.',
  field: 'No field can lie there: the ground must be free and fit to till, within six tiles of a house.',
  meadow: 'No meadow can lie there: it takes free meadow, marsh or heath within six tiles of a house.',
  pawn: 'Press on a house. A child cannot live alone in an empty one, and no one lives in a ruin.',
  green: 'No green can lie there: it takes a free tile near a village that has none.',
  empty: 'A house cannot stand there, or finds no fields about it.',
  ruin: 'A house cannot stand there, or finds no fields about it.',
  way: 'No road can run there.',
  route: 'No way on foot was found between the two.',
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
  if (edit.scenario && first === true) {
    edUnscenario(); // the scenario's land becomes what is placed, to add to or take from
    await edRelay();
  }
  const wd = edit.wd,
    [x, y] = toWorld(sx, sy),
    t = loc(x, y, [0, 0]),
    n = edit.places.length,
    steps = VB['sim/hex'].hexSteps;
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
      edPlace === 'village'
        ? { village: t, farms: Number($('edFarms').value) }
        : edPlace === 'farm'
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
    before = edBuilt(edit.sim);
  edRestore(wd, edit.kept);
  const wood = new Set(),
    kinds = new Map();
  let ok = true;
  try {
    const trial = Sim.seed(wd, edit.p.seed, 'manual', [...edit.places, place]);
    for (const [k, kind] of edBuilt(trial)) if (before.get(k) !== kind) kinds.set(k, kind);
  } catch (e) {
    ok = false;
    if (e.place !== edit.places.length) console.warn('What is placed could not be laid', e);
  }
  edRestore(wd, edit.kept);
  for (const k of kinds.keys()) if (wd.biome[k] === Biomes.B.FOREST || wd.biome[k] === Biomes.B.PINE) wood.add(k);
  edGhost = ok
    ? { place, tiles: new Set(place.way || kinds.keys()), kinds, cleared: wood, way: place.way || null }
    : null;
  if (edGhost && t >= 0) edGhost.tiles.add(t);
  await edRelay();
  edNoRoom(ok ? null : place.way ? 'way' : edPlace);
}
// The tile a place stands on (none for a road), and the place moved to another.
const ED_AT = ['village', 'farm', 'green', 'field', 'meadow'];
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
  edit.places.push(...edLaidPlaces(edGhost));
  edGhost = null;
  await edRelay();
  edCommit();
}
// What a ghost adds to what is placed. A village is kept as what its ghost showed (Kim, 20 Dec 2026: laid things stay put): each of its
// houses a household, nearest the green first, then its green; so nothing placed later, or taken away before it, lays it otherwise,
// as the generator would, laying "a village of n farms about this tile" again with every press. Laid in one step, it goes in one Undo.
function edLaidPlaces(ghost) {
  const p = ghost.place;
  if (p.village === undefined) return [p];
  const wd = edit.wd,
    steps = VB['sim/hex'].hexSteps,
    green = [...ghost.kinds].find(([, k]) => k === 'green'),
    mid = green ? green[0] : p.village,
    houses = [...ghost.kinds]
      .filter(([, k]) => k === 'house')
      .map(([t]) => t)
      .sort((a, b) => steps(wd, a, mid) - steps(wd, b, mid) || a - b);
  return [...houses.map((t) => ({ farm: t, fill: 'full' })), ...(green ? [{ green: green[0] }] : [])];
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
  $('edFarmsRow').hidden = edPlace !== 'village';
  $('edFillRow').hidden = edPlace !== 'farm';
  $('edScenRow').hidden = edPlace !== 'scenario';
  $('edPawnRow').hidden = edPlace !== 'pawn';
  $('edPlaceNote').textContent =
    {
      village: 'Press on the land: the village is laid about that tile, with the farms that find room.',
      farm: 'Press on the land: the house stands on that tile, its fields beside it. A wood is felled and grubbed first.',
      pawn: 'Press on a house: the person joins its household. On an empty farm the first adult founds the household and holds the farm.',
      green: 'Press on a free tile by households you placed: their village takes it as its green, with a well.',
      empty: 'Press on the land: a house and fields with no one, for an heir or a settler to take.',
      ruin: 'Press on the land: a farm long empty, its house fallen in and its fields grown over.',
      field: 'Press on free ground near a house: the field is of the nearest farm.',
      meadow: 'Press on free meadow, marsh or heath near a house: the hay meadow is of the nearest farm.',
      way: 'Drag over the land to draw the road. Where no one walks it, it fades with the years.',
      route:
        edFrom >= 0
          ? 'Now press where the road ends.'
          : 'Press where the road begins, then where it ends: the way is found as people would walk it.',
      remove:
        'Press on a village\u2019s green, or on a house, field, meadow or road you placed. On a house, those added to it go first.',
    }[edPlace] || 'Drag the map to move it. Choose what to place.';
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
// a ruin), a person added to it, and Take away. On a scenario's land the first act turns what it laid into what is placed by hand.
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
// The acts at tile i, as the ring's buttons (page/ui2place ringItem), laid as a tile's ring in play lays them: Add a person on the
// right, Who lives here on the lower right, a group whose choices unfold on a hexagon twice as large near it, Take away on the left.
let edRingOpen = false; // Who lives here unfolded
function edActRing(i) {
  if (!edit || edit.busy || !edit.wd || w !== edit.wd) return '';
  const what = edWhatAt(i);
  if (!what) return '';
  let h = ringItem(
    act({ edact: 'take', tile: i }, actIcon('minus'), 'Take away', { say: 'Take this away' }),
    ringAt(180, 1),
  );
  if (what !== 'house') return h;
  const k = edManual() ? edPlaceOn(i) : -1,
    now = k >= 0 ? edit.places[k].fill || 'full' : null,
    cur = ED_FILLS.find(([f]) => f === now);
  h += ringItem(
    act({ edact: 'pawn', tile: i }, actIcon('me'), 'Add a person', { say: 'Add a person to this house' }),
    ringAt(0, 1),
  );
  h += ringItem(
    act({ edact: 'who', tile: i }, (cur || ED_FILLS[0])[1](), 'Who lives', {
      say: 'Who lives here',
      aria: { expanded: String(edRingOpen) },
    }),
    ringAt(60, 1),
    ` grp${edRingOpen ? ' on' : ''}`,
  );
  if (!edRingOpen) return h;
  // the choices on the outline of a hexagon twice as large, nearest the group first, none up under the panel (as ringHTML's groups)
  const spots = [0, 30, -30, 60, 90]
    .map((d) => 60 + d)
    .map((d) => ringAt(d, ((d % 60) + 60) % 60 === 0 ? 2 : 2 * Math.cos(Math.PI / 6)))
    .filter(([, y]) => y > -0.3);
  ED_FILLS.filter(([f]) => f !== now).forEach(([fill, icon, label], n) => {
    if (spots[n])
      h += ringItem(
        act({ edact: 'fill', fill, tile: i }, icon(), label, { say: `Who lives here: ${label.toLowerCase()}` }),
        spots[n],
        ' sub',
      );
  });
  return h;
}
// An act of the ring done: one step to undo, the land laid anew.
async function edActDo(d) {
  if (!edit || edit.busy) return;
  const i = Number(d.tile);
  if (d.edact === 'who') {
    edRingOpen = !edRingOpen;
    return;
  }
  edRingOpen = false;
  if (d.edact === 'pawn') {
    // the person's tool taken up, its sex, age and place to choose, then a tap on the house
    edInfo = -1;
    selectionPinned = false;
    edOpenTool('settle');
    edPlace = 'pawn';
    edGhostDrop();
    edFold = false;
    edHoldBrush();
    edSettleEcho();
    return;
  }
  if (edit.scenario) {
    edUnscenario(); // the scenario's land becomes what is placed, to change
    await edRelay();
  }
  edBegin();
  const k = edPlaceOn(i);
  if (k >= 0 && d.edact === 'fill') edit.places[k] = { ...edit.places[k], fill: d.fill };
  if (k >= 0 && d.edact === 'take') {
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
