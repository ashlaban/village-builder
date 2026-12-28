// @sys page/loadart: the loads people carry, drawn as parts of the pawns' atlas (page/rigs): sacks, game and the goods bought at a door
// Kim's picks, 24 Dec 2026. Each is painted in its own colours at the size of a part, and contoured as the tools and other loads are.
const LP = {
  line: 'rgb(70,50,38)',
  rope: 'rgb(134,96,56)',
  linen: ['rgb(222,200,154)', 'rgb(182,154,108)'], // a cloth and its folds
  salt: ['rgb(244,242,234)', 'rgb(186,190,196)'],
  fleece: ['rgb(246,240,222)', 'rgb(190,176,146)'],
  copper: ['rgb(214,124,74)', 'rgb(244,176,124)'], // a metal and its shine
  iron: ['rgb(92,92,100)', 'rgb(150,152,162)'],
  wood: ['rgb(206,150,84)', 'rgb(150,100,56)'],
  stave: 'rgb(176,120,66)',
  hoop: 'rgb(96,66,42)',
  tar: 'rgb(36,28,26)',
  coal: ['rgb(74,66,60)', 'rgb(40,36,34)'], // a charcoal sack, black with dust
  fur: ['rgb(196,122,66)', 'rgb(240,218,180)'], // a roe deer's coat and its pale parts
};
// A closed shape in colour c, edged when lw is given; `path` traces it.
function loadShape(g, c, path, lw = 0) {
  g.beginPath();
  path(g);
  g.closePath();
  g.fillStyle = c;
  g.fill();
  if (!lw) return;
  g.strokeStyle = LP.line;
  g.lineWidth = lw;
  g.stroke();
}
const loadRound = (g, c, x, y, rx, ry = rx, turn = 0, lw = 0) =>
  loadShape(g, c, (q) => q.ellipse(x, y, rx, ry, turn, 0, 7), lw);
// A line from the first point through the others; a point of four numbers is a curve's control point and its end.
function loadLine(g, c, w, [from, ...rest]) {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...from);
  for (const p of rest) p.length === 4 ? g.quadraticCurveTo(...p) : g.lineTo(...p);
  g.stroke();
}
// A full sack standing on the back, its neck tied.
const sackLoad = (cloth, fold) => (g) => {
  loadShape(g, cloth, (q) => {
    q.moveTo(8, 6);
    q.quadraticCurveTo(1, 11, 1.5, 20);
    q.quadraticCurveTo(2, 27, 11, 27);
    q.quadraticCurveTo(20, 27, 20.5, 20);
    q.quadraticCurveTo(21, 11, 14, 6);
  });
  loadShape(g, cloth, (q) => {
    q.moveTo(8.5, 6);
    q.lineTo(6, 1);
    q.lineTo(11, 2.4);
    q.lineTo(16, 1);
    q.lineTo(13.5, 6);
  });
  loadLine(g, LP.rope, 1.8, [
    [7.6, 6],
    [14.4, 6],
  ]);
  loadLine(g, fold, 0.9, [
    [9, 9],
    [6, 13, 6.5, 19],
  ]);
  loadLine(g, fold, 0.9, [
    [13, 9],
    [16, 14, 15, 21],
  ]);
  loadLine(g, fold, 0.8, [
    [5, 24.5],
    [11, 26, 17, 24.5],
  ]);
};
// A roe deer over the shoulders, its head hanging forward.
function gameLoad(g) {
  const [coat, pale] = LP.fur;
  for (const [x, foot, y] of [
    [10, 9, 23],
    [13, 13, 23],
    [27, 27, 22],
    [30, 31, 22],
  ]) {
    loadLine(g, coat, 2, [
      [x, 10],
      [foot, y],
    ]);
    loadLine(g, LP.line, 2, [
      [foot, y - 1.5],
      [foot, y],
    ]);
  }
  loadRound(g, coat, 20, 8.5, 13.5, 5.6);
  loadRound(g, pale, 20, 12, 9, 1.8);
  loadRound(g, pale, 7.5, 8, 2.2, 3);
  loadLine(g, coat, 5, [
    [31, 9],
    [35, 12],
  ]);
  loadRound(g, coat, 35.5, 15.5, 2.7, 4.6, -0.25);
  loadRound(g, LP.line, 36.4, 19.4, 1.2);
  loadRound(g, LP.line, 36, 14.4, 0.7);
  loadLine(g, coat, 2, [
    [33.6, 11.5],
    [31.4, 14.5],
  ]);
  loadLine(g, pale, 1.2, [
    [36.5, 11],
    [38.6, 6.4],
  ]);
  loadLine(g, pale, 1, [
    [37.6, 8.6],
    [39.4, 8],
  ]);
}
// Blooms of iron in a pack basket.
function ironLoad(g) {
  const [metal, shine] = LP.iron,
    [weave, dark] = LP.wood;
  for (const [x, y, r] of [
    [8, 7, 5],
    [17, 6.4, 5.4],
    [12.6, 5, 4.4],
  ]) {
    loadRound(g, metal, x, y, r, r * 0.8, 0, 0.8);
    loadRound(g, shine, x - 1, y - 1.6, r * 0.45, r * 0.25);
  }
  loadShape(g, weave, (q) => {
    q.moveTo(2, 9);
    q.lineTo(24, 9);
    q.lineTo(21, 25);
    q.lineTo(5, 25);
  });
  const across = (y, x, w) =>
    loadLine(g, dark, w, [
      [x, y],
      [26 - x, y],
    ]);
  for (const y of [12.5, 16.5, 20.5]) across(y, 3.4, 0.9);
  for (const x of [7, 11, 15, 19])
    loadLine(g, dark, 0.8, [
      [x, 10],
      [x, 24],
    ]);
  across(9.4, 2, 1.8);
}
// A barrel of tar, some of it run down from the lid.
function tarLoad(g) {
  loadShape(g, LP.stave, (q) => {
    q.moveTo(3, 1);
    q.lineTo(17, 1);
    q.quadraticCurveTo(21, 12.5, 17, 24);
    q.lineTo(3, 24);
    q.quadraticCurveTo(-1, 12.5, 3, 1);
  });
  for (const x of [6.6, 10, 13.4])
    loadLine(g, LP.wood[1], 0.7, [
      [x, 1.4],
      [x, 23.6],
    ]);
  for (const y of [4.3, 20.7])
    loadLine(g, LP.hoop, 1.7, [
      [1.6, y],
      [18.4, y],
    ]);
  loadShape(g, LP.tar, (q) => {
    q.moveTo(6, 1);
    q.lineTo(13, 1);
    q.lineTo(12, 9);
    q.quadraticCurveTo(11, 11, 10.4, 8);
    q.lineTo(9.6, 5);
    q.quadraticCurveTo(8, 9, 7, 4);
  });
}
// A great bundle of fleeces, corded.
function woolLoad(g) {
  const [wool, curl] = LP.fleece;
  for (const [x, y, r] of [
    [8, 9, 6.6],
    [16, 7.4, 6.6],
    [24, 9.4, 6.4],
    [7.4, 18, 6.4],
    [24.6, 18.4, 6.4],
    [16, 20.6, 6.6],
    [16, 14, 8],
  ])
    loadRound(g, wool, x, y, r);
  g.strokeStyle = curl;
  g.lineWidth = 0.9;
  for (const [x, y] of [
    [8, 9],
    [16, 6],
    [24, 10],
    [8, 19],
    [24, 19],
    [12, 23],
    [20, 14],
    [12.6, 14.4],
  ]) {
    g.beginPath();
    g.arc(x, y, 1.8, 0.4, 4.6);
    g.stroke();
  }
  loadLine(g, LP.rope, 1.4, [
    [16, 1],
    [15, 14, 16, 27],
  ]);
  loadLine(g, LP.rope, 1.4, [
    [1.4, 14],
    [16, 16, 30.6, 14],
  ]);
}
// A vessel hanging by its bail: a kettle, or a pot on three legs.
const vesselLoad = (metal, shine, legs) => (g) => {
  loadLine(g, LP.line, 1.4, [
    [4, 9],
    [4, 1, 12, 1],
    [20, 1, 20, 9],
  ]);
  if (legs)
    for (const x of [6.4, 12, 17.6])
      loadLine(g, metal, 2.2, [
        [x, 19],
        [x + (x - 12) * 0.2, 24.4],
      ]);
  loadShape(g, metal, (q) => {
    q.moveTo(3, 9);
    q.quadraticCurveTo(0, 22, 12, 22);
    q.quadraticCurveTo(24, 22, 21, 9);
  });
  loadLine(g, shine, 2, [
    [2.4, 9],
    [21.6, 9],
  ]);
  loadLine(g, shine, 1.6, [
    [5.6, 12.4],
    [5.4, 17, 8.4, 19],
  ]);
};
// Worn tools for the smith, tied in a bundle: a spade and an axe by their hafts, a scythe's blade over them
function toolLoad(g) {
  const [haft, dark] = LP.wood,
    [iron, shine] = LP.iron;
  for (const [from, to] of [
    [
      [7, 27],
      [12, 5],
    ],
    [
      [15, 27],
      [16, 4],
    ],
    [
      [21, 26],
      [20, 7],
    ],
  ]) {
    loadLine(g, dark, 2.6, [from, to]);
    loadLine(g, haft, 1.6, [from, to]);
  }
  loadShape(g, iron, (q) => {
    q.moveTo(8.4, 8);
    q.lineTo(9.6, 1);
    q.lineTo(15.4, 2.2);
    q.lineTo(14.6, 9);
  });
  loadShape(g, iron, (q) => {
    q.moveTo(18.6, 6);
    q.quadraticCurveTo(25, 4, 27, 8);
    q.quadraticCurveTo(26, 13, 19.4, 11);
  });
  loadShape(g, iron, (q) => {
    q.moveTo(17, 5);
    q.quadraticCurveTo(6, 6, 1, 16);
    q.quadraticCurveTo(7, 10, 16.4, 8.4);
  });
  loadLine(g, shine, 1, [
    [2.4, 14],
    [8, 7.4, 16, 6.2],
  ]);
  loadLine(g, LP.rope, 2, [
    [6.6, 19],
    [21, 18],
  ]);
}
// Each load by its look: its canvas' size and drawing, and `on`, where a pawn has it (page/rigs pose): the back, the neck (over both
// shoulders, held by the hands) or the hand.
const LOADS = {
  sack: { w: 22, h: 28, draw: sackLoad(LP.linen[0], LP.linen[1]), on: 'back' },
  game: { w: 40, h: 24, draw: gameLoad, on: 'neck' },
  iron: { w: 26, h: 26, draw: ironLoad, on: 'back' },
  tar: { w: 20, h: 25, draw: tarLoad, on: 'back' },
  salt: { w: 22, h: 28, draw: sackLoad(LP.salt[0], LP.salt[1]), on: 'back' },
  charcoal: { w: 22, h: 28, draw: sackLoad(LP.coal[0], LP.coal[1]), on: 'back' },
  wool: { w: 32, h: 28, draw: woolLoad, on: 'back' },
  kettle: { w: 24, h: 25, draw: vesselLoad(LP.copper[0], LP.copper[1], false), on: 'hand' },
  tools: { w: 28, h: 28, draw: toolLoad, on: 'back' },
  pot: { w: 24, h: 26, draw: vesselLoad(LP.iron[0], LP.iron[1], true), on: 'hand' },
};
// The look of each good a household buys at a door (sim/woodsale BUY.goods); timber and firewood are logs, sheep walk (page/animate).
const BOUGHT_LOOK = {
  tar: 'tar',
  charcoal: 'charcoal',
  'metal/iron': 'iron',
  salt: 'salt',
  wool: 'wool',
  kettle: 'kettle',
  'cookpot/iron': 'pot',
  ironware: 'iron',
  sheep: null,
};
// What agent a's household is buying, while a brings it home (the job `buy`), else null.
function buying(a) {
  if (!a.hand || !a.job || a.job.kind !== 'buy') return null;
  const plan = st.plans.households.get(st.pawns[a.id].household);
  return (plan && plan.buy) || null;
}
// Whether agent a is on its way with its household's tools: there with the worn ones, or home with the mended (sim/mending)
function bearsTools(a) {
  const j = a.away === undefined ? null : VB['sim/pose'].stayOf(st, a.id),
    m = j && j.smith && st.households[j.smith.household].mending;
  return !!m && m.lies === null;
}
// The look of agent a's load: its own (sim/hand), or the bought good's; none for a cart led home empty (the job `leftCart`).
function carryLook(a) {
  if (a.hand && a.job && a.job.kind === 'leftCart') return null;
  if (!a.hand && bearsTools(a)) return 'tools';
  const b = buying(a);
  return b && b.good in BOUGHT_LOOK ? BOUGHT_LOOK[b.good] : a.hand ? a.hand.look : null;
}
// The loads' canvases by look, k texels a part unit (page/rigs buildAtlas).
function loadCanvases(k) {
  const out = {};
  for (const [look, L1] of Object.entries(LOADS)) {
    const c = makeCanvas(L1.w * k, L1.h * k),
      g = c.getContext('2d');
    g.scale(k, k);
    L1.draw(g);
    out[look] = contoured(c, 0.8 * k);
  }
  return out;
}
