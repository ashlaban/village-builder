// @sys page/rigs: pawns: a jointed rig of tintable parts from one atlas, clothing by sex and age, and poses for each animation
// ======== pawns: a jointed rig of tintable parts from one atlas, so a thousand pawns still batch ========
// Parts are painted in greys (white = full colour) and tinted per pawn. 4 texels per world unit.
const PX = 4;
let atlas = null;
// The parts are drawn as the farm art is (page/farmart): flat colour inside a contour and a few drapery lines. The contour is a dark
// grey inside the part's edge, so that the tint makes it a deep shade of the cloth, as a mural's contour follows its colour.
const RIG_LINE = 'rgb(56,48,46)',
  RIG_LW = 1.7,
  RIG_K = 2; // RIG_K texels per part unit on the map
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
// The outline of the current path, drawn inside it (the parts fill their canvases to the edge).
function ol(g) {
  g.save();
  g.clip();
  g.strokeStyle = RIG_LINE;
  g.lineWidth = RIG_LW * 2;
  g.lineJoin = 'round';
  g.stroke();
  g.restore();
}
// A part painted in its own colours (shoes, tools, loads) with a dark contour laid round whatever is on its canvas.
function contoured(c, o) {
  const m = makeCanvas(c.width, c.height),
    g = m.getContext('2d');
  for (let k = 0; k < 8; k++) g.drawImage(c, Math.cos((k * Math.PI) / 4) * o, Math.sin((k * Math.PI) / 4) * o);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = 'rgb(44,32,28)';
  g.fillRect(0, 0, m.width, m.height);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(c, 0, 0);
  return m;
}
// k texels per part unit: 1 for the map's atlas, more for the panels' portraits (page/portraits), which show the same parts larger.
function partCanvases(k = 1) {
  const P = {};
  const mk = (name, w, h, fn) => {
    const c = makeCanvas(w * k, h * k),
      g = c.getContext('2d');
    if (k !== 1) g.scale(k, k);
    fn(g, w, h);
    P[name] = c;
  };
  mk('shadow', 34, 10, (g) => {
    const gr = g.createRadialGradient(17, 5, 0, 17, 5, 16);
    gr.addColorStop(0, 'rgba(20,28,18,0.42)');
    gr.addColorStop(1, 'rgba(20,28,18,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(17, 5, 16, 4.5, 0, 0, 7);
    g.fill();
  });
  mk('shoe', 12, 6, (g) => {
    g.fillStyle = 'rgb(86,60,40)';
    g.beginPath();
    g.moveTo(1, 5.5);
    g.lineTo(1, 1.5);
    g.quadraticCurveTo(4, 0, 8, 1.2);
    g.quadraticCurveTo(12, 2.5, 11.5, 5.5);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgb(54,38,26)';
    g.fillRect(1, 4.5, 10.5, 1.5);
  });
  mk('tunic', 28, 37, (g, w, h) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(5, 1);
    g.lineTo(23, 1);
    g.quadraticCurveTo(26, 2, 25.5, 6);
    g.lineTo(27.5, 35);
    g.quadraticCurveTo(14, 37.5, 0.5, 35);
    g.lineTo(2.5, 6);
    g.quadraticCurveTo(2, 2, 5, 1);
    g.closePath();
    g.fill();
    ol(g);
    g.strokeStyle = 'rgba(0,0,0,0.34)';
    g.lineWidth = 1;
    for (const x of [9, 15, 20]) {
      g.beginPath();
      g.moveTo(x, 18);
      g.lineTo(x + (x - 14) * 0.25, 31);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(1.6, 31.6);
    g.quadraticCurveTo(14, 34.2, 26.6, 31.6);
    g.stroke(); // the hem's border
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath();
    g.ellipse(17, 2.5, 4, 2, 0, 0, 7);
    g.fill();
  });
  mk('dress', 34, 55, (g, w, h) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(9, 1);
    g.lineTo(25, 1);
    g.quadraticCurveTo(28, 2, 27, 7);
    g.lineTo(33.5, 53);
    g.quadraticCurveTo(17, 56, 0.5, 53);
    g.lineTo(7, 7);
    g.quadraticCurveTo(6, 2, 9, 1);
    g.closePath();
    g.fill();
    ol(g);
    g.strokeStyle = 'rgba(0,0,0,0.34)';
    g.lineWidth = 1.1;
    for (const x of [10, 15, 21, 26]) {
      g.beginPath();
      g.moveTo(x - (x - 17) * 0.2, 20);
      g.lineTo(x + (x - 17) * 0.4, 48.5);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(1.6, 49.2);
    g.quadraticCurveTo(17, 52.2, 32.6, 49.2);
    g.stroke(); // the hem's border
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath();
    g.ellipse(19, 2.5, 4, 2, 0, 0, 7);
    g.fill();
  });
  mk('apron', 12, 34, (g, w, h) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(2, 0);
    g.lineTo(10, 0);
    g.lineTo(11.5, 33);
    g.lineTo(0.5, 33);
    g.closePath();
    g.fill();
    ol(g);
    g.fillStyle = 'rgba(0,0,0,0.1)';
    g.fillRect(5, 4, 1, 28);
  });
  mk('belt', 26, 4, (g) => {
    g.fillStyle = 'rgb(96,66,42)';
    g.fillRect(0, 0.5, 26, 3);
    g.fillStyle = 'rgb(196,170,110)';
    g.fillRect(17, 0, 4, 4);
  });
  mk('sleeve', 8, 21, (g, w, h) => {
    g.fillStyle = '#fff';
    rr(g, 0, 0, 8, 21, 3.6);
    g.fill();
    ol(g);
    g.fillStyle = 'rgba(0,0,0,0.15)';
    g.fillRect(0.5, 18, 7, 1.2);
  });
  mk('hand', 7, 7, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(3.5, 3.5, 3.3, 0, 7);
    g.fill();
    ol(g);
    g.fillStyle = 'rgba(0,0,0,0.14)';
    g.beginPath();
    g.arc(4.6, 4.2, 2, 0, 7);
    g.fill();
  });
  mk('head', 24, 25, (g, w, h) => {
    // one outline round head and nose, a dot for an eye, a red cheek and a small smile
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(11, 12.5, 10, 0.3, Math.PI * 2 - 0.25);
    g.quadraticCurveTo(23.6, 13.2, 20.55, 15.45);
    g.closePath();
    g.fill();
    ol(g);
    g.fillStyle = 'rgba(0,0,0,0.15)';
    g.beginPath();
    g.ellipse(8.5, 13.5, 2.1, 2.9, 0, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(232,84,70,0.4)';
    g.beginPath();
    g.arc(15.2, 16, 2.7, 0, 7);
    g.fill();
    g.fillStyle = 'rgb(44,34,30)';
    g.beginPath();
    g.arc(16.4, 11.4, 1.45, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(140,50,44,0.75)';
    g.lineWidth = 0.9;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(16.4, 18.4);
    g.quadraticCurveTo(18.2, 19.2, 19.4, 17.6);
    g.stroke();
  });
  mk('hair', 24, 22, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(11, 11.5, 10.6, Math.PI * 0.95, Math.PI * 2.08);
    g.lineTo(20, 8);
    g.quadraticCurveTo(13, 6.5, 9, 9);
    g.quadraticCurveTo(7, 15, 4.5, 20);
    g.quadraticCurveTo(0.5, 17, 0.5, 11);
    g.closePath();
    g.fill();
    ol(g);
    g.strokeStyle = 'rgba(0,0,0,0.15)';
    g.lineWidth = 1;
    for (const x of [5, 9, 13]) {
      g.beginPath();
      g.moveTo(x, 3);
      g.quadraticCurveTo(x - 2, 9, x - 3, 15);
      g.stroke();
    }
  });
  mk('beard', 16, 15, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0.4, 0.4);
    g.quadraticCurveTo(0.6, 8, 4.4, 11.6);
    g.quadraticCurveTo(9, 16, 13.4, 12.6);
    g.quadraticCurveTo(15.8, 10, 14, 6.6);
    g.quadraticCurveTo(12, 5, 9.4, 6);
    g.quadraticCurveTo(6.4, 4.4, 5, 0.4);
    g.closePath();
    g.fill();
    ol(g);
    g.fillStyle = 'rgba(0,0,0,0.14)';
    g.fillRect(6, 9, 1, 3.4);
    g.fillRect(10, 9.4, 1, 3.4);
  });
  mk('hood', 32, 36, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0.6, 15);
    g.quadraticCurveTo(1, 8, 7, 6);
    g.lineTo(8, 14);
    g.closePath();
    g.fill();
    ol(g); // the peak hanging behind
    g.beginPath();
    g.moveTo(23, 7.6);
    g.quadraticCurveTo(16, 1.6, 8.5, 5.4);
    g.quadraticCurveTo(2.6, 9.5, 4, 20);
    g.quadraticCurveTo(4.2, 24, 1.4, 28);
    g.quadraticCurveTo(0.4, 33, 4, 35.4);
    g.lineTo(26, 35.4);
    g.quadraticCurveTo(30.5, 32, 28, 27.6);
    g.quadraticCurveTo(23.6, 27.6, 21, 26);
    g.quadraticCurveTo(14.4, 17, 23, 7.6);
    g.closePath();
    g.fill();
    ol(g);
    g.strokeStyle = 'rgba(0,0,0,0.26)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(18.6, 7.4);
    g.quadraticCurveTo(11.5, 17, 17.6, 27);
    g.stroke();
    g.beginPath();
    g.moveTo(5, 25.4);
    g.quadraticCurveTo(12, 29.4, 21, 27.6);
    g.stroke();
  });
  mk('headcloth', 28, 32, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(20.8, 5.4);
    g.quadraticCurveTo(13.5, 0, 6.5, 3.4);
    g.quadraticCurveTo(0.4, 8, 1.4, 19);
    g.quadraticCurveTo(1.6, 26, 4.6, 30.6);
    g.quadraticCurveTo(11, 32.4, 17, 31);
    g.quadraticCurveTo(22.6, 29.4, 21.4, 25.4);
    g.quadraticCurveTo(19.8, 25, 18.6, 23.8);
    g.quadraticCurveTo(12.4, 15, 20.8, 5.4);
    g.closePath();
    g.fill();
    ol(g);
    g.strokeStyle = 'rgba(0,0,0,0.26)';
    g.lineWidth = 1;
    for (const [a, b, c, d, e, h] of [
      [16.6, 5, 8.6, 12, 11, 22],
      [4, 22, 10, 26.4, 18, 25],
      [5.6, 27.4, 11, 29.6, 17.4, 28],
    ]) {
      g.beginPath();
      g.moveTo(a, b);
      g.quadraticCurveTo(c, d, e, h);
      g.stroke();
    }
  });
  mk('braid', 7, 22, (g) => {
    g.fillStyle = '#fff';
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.ellipse(3.5, 3 + k * 4, 3, 2.6, 0.3, 0, 7);
      g.fill();
      ol(g);
    }
    g.fillStyle = 'rgba(0,0,0,0.15)';
    for (let k = 0; k < 5; k++) g.fillRect(1, 4 + k * 4, 5, 0.8);
  });
  mk('band', 22, 4, (g) => {
    g.fillStyle = 'rgb(160,60,48)';
    rr(g, 0, 0.5, 22, 3, 1.5);
    g.fill();
    g.fillStyle = 'rgba(255,220,140,0.7)';
    for (let x = 2; x < 20; x += 4) g.fillRect(x, 1.5, 1.5, 1);
  });
  // tools and loads, drawn in their own colours; the grip is at the top
  const wood = 'rgb(122,92,60)',
    iron = 'rgb(120,124,130)',
    ironHi = 'rgb(186,190,196)';
  mk('hoe', 16, 46, (g) => {
    g.fillStyle = wood;
    g.fillRect(3, 0, 2.4, 42);
    g.fillStyle = iron;
    g.beginPath();
    g.moveTo(3, 40);
    g.lineTo(15, 41);
    g.lineTo(15, 45.5);
    g.lineTo(3, 44);
    g.closePath();
    g.fill();
    g.fillStyle = ironHi;
    g.fillRect(4, 41, 10, 1);
  });
  mk('axe', 16, 36, (g) => {
    g.fillStyle = wood;
    g.fillRect(3, 0, 2.6, 34);
    g.fillStyle = iron;
    g.beginPath();
    g.moveTo(5, 25);
    g.quadraticCurveTo(11, 22, 15, 24);
    g.lineTo(15, 35);
    g.quadraticCurveTo(10, 34, 5, 32);
    g.closePath();
    g.fill();
    g.fillStyle = ironHi;
    g.fillRect(13.5, 24.5, 1.5, 10);
  });
  mk('sickle', 18, 22, (g) => {
    g.fillStyle = wood;
    g.fillRect(2, 0, 3, 9);
    g.strokeStyle = iron;
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(3.5, 9);
    g.quadraticCurveTo(4, 21, 12, 20);
    g.quadraticCurveTo(17.5, 18, 16, 11);
    g.stroke();
    g.strokeStyle = ironHi;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(5, 10);
    g.quadraticCurveTo(5.5, 19, 12, 18.5);
    g.stroke();
  });
  mk('mallet', 16, 32, (g) => {
    g.fillStyle = wood;
    g.fillRect(3, 0, 2.4, 26);
    g.fillStyle = 'rgb(140,108,72)';
    rr(g, 0, 24, 15, 8, 2.5);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.fillRect(0, 29.5, 15, 2.5);
  });
  mk('basket', 16, 12, (g) => {
    g.fillStyle = 'rgb(170,134,80)';
    g.beginPath();
    g.moveTo(0.5, 1);
    g.lineTo(15.5, 1);
    g.quadraticCurveTo(15, 11.5, 8, 11.5);
    g.quadraticCurveTo(1, 11.5, 0.5, 1);
    g.fill();
    g.strokeStyle = 'rgba(80,56,30,0.6)';
    g.lineWidth = 0.8;
    for (let y = 3; y < 11; y += 2.5) {
      g.beginPath();
      g.moveTo(1, y);
      g.lineTo(15, y);
      g.stroke();
    }
    g.fillStyle = 'rgb(214,190,120)';
    g.beginPath();
    g.ellipse(8, 1.5, 7, 1.6, 0, 0, 7);
    g.fill();
  });
  mk('bucket', 10, 12, (g) => {
    g.strokeStyle = 'rgb(60,48,36)';
    g.lineWidth = 0.9;
    g.beginPath();
    g.arc(5, 4, 4.5, Math.PI, 0);
    g.stroke();
    g.fillStyle = 'rgb(140,104,66)';
    g.beginPath();
    g.moveTo(1, 4);
    g.lineTo(9, 4);
    g.lineTo(8.2, 11.5);
    g.lineTo(1.8, 11.5);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgb(70,58,48)';
    g.fillRect(1.3, 6, 7.4, 0.9);
    g.fillRect(1.6, 9.5, 6.8, 0.9);
    g.fillStyle = 'rgb(120,170,190)';
    g.fillRect(1.6, 4, 6.8, 1.2);
  });
  mk('sheaf', 26, 14, (g) => {
    g.strokeStyle = 'rgb(214,178,92)';
    g.lineWidth = 1.4;
    for (let k = 0; k < 14; k++) {
      const y = 3 + k * 0.6;
      g.beginPath();
      g.moveTo(1, y + (k % 3));
      g.quadraticCurveTo(12, y - 1, 25, y + 2 + (k % 4));
      g.stroke();
    }
    g.fillStyle = 'rgb(236,206,120)';
    for (let k = 0; k < 7; k++) {
      g.beginPath();
      g.ellipse(22 + (k % 3), 3 + k * 1.4, 2.2, 1.1, 0.4, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgb(150,112,60)';
    g.fillRect(10, 2, 2.4, 10);
  });
  mk('logs', 24, 14, (g) => {
    const ends = [
      [5, 9],
      [11, 10],
      [17, 9],
      [8, 4.5],
      [14, 4.5],
      [20, 5],
    ];
    g.fillStyle = 'rgb(112,84,56)';
    rr(g, 2, 2, 21, 11, 3);
    g.fill();
    for (const [x, y] of ends) {
      g.fillStyle = 'rgb(206,176,124)';
      g.beginPath();
      g.arc(x, y, 2.9, 0, 7);
      g.fill();
      g.strokeStyle = 'rgba(120,80,48,0.7)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.arc(x, y, 1.6, 0, 7);
      g.stroke();
    }
    g.fillStyle = 'rgb(80,60,40)';
    g.fillRect(12, 1, 1.5, 12);
  });
  mk('scythe', 30, 50, (g) => {
    g.fillStyle = wood;
    g.fillRect(14, 0, 2.2, 46);
    g.fillRect(9, 16, 6, 2);
    g.strokeStyle = iron;
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(15, 46);
    g.quadraticCurveTo(24, 47, 29.5, 42);
    g.stroke();
    g.strokeStyle = ironHi;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(16, 46.5);
    g.quadraticCurveTo(24, 47.5, 29, 43);
    g.stroke();
  });
  mk('hay', 28, 18, (g) => {
    g.fillStyle = 'rgb(196,182,104)';
    g.beginPath();
    g.ellipse(14, 10, 13, 7.5, 0, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(150,136,70,0.9)';
    g.lineWidth = 0.8;
    for (let k = 0; k < 16; k++) {
      const x = 3 + k * 1.5;
      g.beginPath();
      g.moveTo(x, 4 + (k % 3));
      g.quadraticCurveTo(x + 2, 10, x - 1, 16 - (k % 2));
      g.stroke();
    }
    g.strokeStyle = 'rgb(110,86,60)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(5, 6);
    g.lineTo(23, 14);
    g.stroke();
  });
  // fishing (VB-117): a long hazel rod with its line hanging from the tip and a float; the catch, a few fish on a withy
  mk('rod', 60, 50, (g) => {
    g.strokeStyle = wood;
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(15, 2.5);
    g.quadraticCurveTo(34, 12, 48, 27);
    g.stroke();
    g.strokeStyle = 'rgba(230,230,220,0.9)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(48, 27);
    g.lineTo(3, 43.4);
    g.stroke();
    g.fillStyle = 'rgb(200,64,48)';
    g.beginPath();
    g.ellipse(4, 43, 2.6, 1.7, -0.35, 0, 7);
    g.fill();
  });
  mk('catch', 12, 22, (g) => {
    g.strokeStyle = 'rgb(110,86,50)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(6, 0);
    g.lineTo(6, 6);
    g.stroke();
    for (const [x, y, r] of [
      [4, 6, 0.25],
      [8, 7, -0.2],
      [6, 9, 0.05],
    ]) {
      g.save();
      g.translate(x, y);
      g.rotate(r);
      g.fillStyle = 'rgb(150,168,176)';
      g.beginPath();
      g.ellipse(0, 6, 2.4, 6, 0, 0, 7);
      g.fill();
      g.fillStyle = 'rgb(206,216,220)';
      g.beginPath();
      g.ellipse(0.6, 6.5, 1, 4.5, 0, 0, 7);
      g.fill();
      g.fillStyle = 'rgb(120,136,146)';
      g.beginPath();
      g.moveTo(0, 11);
      g.lineTo(-2.4, 14.5);
      g.lineTo(2.4, 14.5);
      g.closePath();
      g.fill();
      g.restore();
    }
  });

  // the body in two at the belt, so that a pawn bends at the waist while its skirt hangs (the portraits use the whole tunic and dress)
  const cut = (name, from, y0, y1) => {
    const src = P[from],
      c = makeCanvas(src.width, (y1 - y0) * k),
      g = c.getContext('2d');
    g.drawImage(src, 0, -y0 * k);
    P[name] = c;
  };
  cut('torsoM', 'tunic', 0, 17);
  cut('skirtM', 'tunic', 14, 37);
  cut('torsoF', 'dress', 0, 14);
  cut('skirtF', 'dress', 10, 55);
  // the leg in two at the knee, with no line across it
  for (const n of ['thigh', 'shin'])
    mk(n, 9, 17, (g) => {
      g.fillStyle = '#fff';
      rr(g, 0.5, 0, 8, 17, 3.8);
      g.fill();
      g.clip();
      g.fillStyle = RIG_LINE;
      const [a, b] = n === 'thigh' ? [0, 16] : [1.5, 17];
      g.fillRect(0.5, a, RIG_LW, b - a);
      g.fillRect(8.5 - RIG_LW, a, RIG_LW, b - a);
    });
  mk('neck', 9, 11, (g) => {
    g.fillStyle = '#fff';
    rr(g, 0, 0, 9, 11, 3);
    g.fill();
    ol(g);
    g.fillStyle = 'rgba(0,0,0,0.16)';
    g.fillRect(1, 1, 7, 4);
  });
  // worn outdoors in winter, open at the front
  mk('cloak', 34, 46, (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(11, 1);
    g.lineTo(26, 1);
    g.quadraticCurveTo(29.4, 4, 27.6, 9);
    g.quadraticCurveTo(21, 13, 20, 24);
    g.quadraticCurveTo(20, 36, 17, 45);
    g.quadraticCurveTo(8, 46, 0.6, 41);
    g.quadraticCurveTo(3, 20, 7, 7);
    g.quadraticCurveTo(8, 2, 11, 1);
    g.closePath();
    g.fill();
    ol(g);
    g.strokeStyle = 'rgba(0,0,0,0.34)';
    g.lineWidth = 1.1;
    for (const x of [8, 13]) {
      g.beginPath();
      g.moveTo(x + 3, 14);
      g.quadraticCurveTo(x + 1, 28, x - 2, 41);
      g.stroke();
    }
  });
  // an old pawn's stick, and the milker's stool
  mk('stick', 10, 33, (g) => {
    g.strokeStyle = wood;
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(7, 3);
    g.quadraticCurveTo(2, 0.8, 3, 7);
    g.lineTo(3.4, 31);
    g.stroke();
  });
  mk('stool', 18, 15, (g) => {
    g.fillStyle = 'rgb(150,70,48)';
    for (const x of [2.5, 12.5]) g.fillRect(x, 4, 3, 10);
    g.fillStyle = 'rgb(222,172,88)';
    g.fillRect(1, 1.5, 16, 4);
  });
  const loads = [
    'shoe',
    'belt',
    'band',
    'hoe',
    'axe',
    'sickle',
    'mallet',
    'basket',
    'bucket',
    'sheaf',
    'logs',
    'scythe',
    'hay',
    'rod',
    'catch',
    'stick',
    'stool',
  ];
  for (const n of loads) P[n] = contoured(P[n], 0.8 * k);
  return P;
}
function buildAtlas() {
  const k = RIG_K,
    P = { ...partCanvases(k), ...loadCanvases(k), ...workCanvases(k) },
    names = Object.keys(P),
    W = 256 * k;
  let x = k,
    y = k,
    rowH = 0;
  const pos = {};
  for (const n of names) {
    const c = P[n];
    if (x + c.width + 1 > W) {
      x = k;
      y += rowH + 2 * k;
      rowH = 0;
    }
    pos[n] = [x, y, c.width, c.height];
    x += c.width + 2 * k;
    rowH = Math.max(rowH, c.height);
  }
  const canvas = makeCanvas(W, y + rowH + 2),
    g = canvas.getContext('2d');
  for (const n of names) g.drawImage(P[n], pos[n][0], pos[n][1]);
  const source = new PIXI.CanvasSource({ resource: canvas, autoGenerateMipmaps: true, resolution: k });
  const tex = {};
  for (const n of names) tex[n] = new PIXI.Texture({ source, frame: new PIXI.Rectangle(...pos[n].map((q) => q / k)) });
  return tex;
}

// A rig's hair and beard as its pawn's age has them: asked each frame the pawn is drawn, and applied when the age's step changes.
function ageRig(R, p) {
  const aged = agedLook(R.look, p.age),
    sig = `${aged.grey}|${aged.beard}`;
  R.age = p.age;
  R.head.scale.set(headAt(p.age));
  if (R.apron) R.apron.visible = p.age >= APRON_AGE;
  if (R.look.aged === sig) return;
  R.look.aged = sig;
  for (const [sprite, f] of R.look.hairy) sprite.tint = hex(aged.hair, f);
  if (R.look.beardSprite) R.look.beardSprite.visible = aged.beard;
}
const APRON_AGE = 10, // a girl wears an apron from this age
  CLOAK_AGE = 6, // a pawn wears a cloak in winter from this age
  STICK_AGE = 65; // a pawn stoops and walks with a stick from this age
// A rig bends at the hip (upper), and above it at the belt (torso; torsoB is what hangs behind the skirt: the far arm and the load on the
// back), and each leg at the knee (low).
function makeRig(p, married) {
  const look = lookOf(p);
  look.hairy = []; // the sprites tinted by the hair's colour, each with its shade: ageRig tints them
  const S = (name, tint, ax = 0.5, ay = 0) => {
    const s = new PIXI.Sprite(atlas[name]);
    s.anchor.set(ax, ay);
    if (tint !== undefined) s.tint = tint;
    return s;
  };
  const fem = p.sex === 'f',
    WAIST = fem ? -13.5 : -10;
  const root = new PIXI.Container();
  root.scale.set(1 / PX);
  const shadow = S('shadow', undefined, 0.5, 0.5);
  root.addChild(shadow);
  const leg = (x, back) => {
    const c = new PIXI.Container();
    c.position.set(x, -27);
    const col = hex(look.hose, back ? 0.78 : 1);
    const low = new PIXI.Container();
    low.position.set(0, 13);
    low.addChild(S('shin', col, 0.5, 0.1));
    const sh = S('shoe', back ? 0xcccccc : undefined, 0.3, 0.5);
    sh.position.set(1, 12.5);
    low.addChild(sh);
    c.addChild(low, S('thigh', col, 0.5, 0.06));
    root.addChild(c);
    return { c, low, shoe: sh };
  };
  const prop = new PIXI.Sprite(); // what its work stands by: a ladder, a rock, a fire (page/buildart)
  prop.anchor.set(0.5, 1);
  root.addChild(prop);
  const stool = S('stool', undefined, 0.5, 1);
  stool.position.set(-3, 0);
  stool.visible = false;
  root.addChild(stool);
  const legB = leg(-2, true),
    legF = leg(2, false);
  const upper = new PIXI.Container();
  upper.position.set(0, -27);
  root.addChild(upper);
  const pivoted = () => {
    const c = new PIXI.Container();
    c.pivot.set(0, WAIST);
    c.position.set(0, WAIST);
    return c;
  };
  const torsoB = pivoted(),
    torso = pivoted(),
    skirt = new PIXI.Container();
  skirt.position.set(0, WAIST);
  upper.addChild(torsoB, skirt, torso);
  const arm = (x, back) => {
    const c = new PIXI.Container();
    c.position.set(x, -24);
    c.addChild(S('sleeve', hex(p.sex === 'f' ? look.cloth : look.cloth, back ? 0.74 : 1)));
    const hand = new PIXI.Container();
    hand.position.set(0, 21);
    c.addChild(hand);
    hand.addChild(S('hand', hex(look.skin, back ? 0.85 : 1), 0.5, 0.5));
    return { c, hand };
  };
  const aB = arm(-3, true);
  torsoB.addChild(aB.c);
  const back = new PIXI.Sprite();
  back.anchor.set(0.5, 0.5);
  back.position.set(-10, -16);
  torsoB.addChild(back); // load on the back
  let apron = null,
    belt = null;
  {
    const X = fem ? 'F' : 'M',
      sk = S('skirt' + X, hex(look.cloth));
    sk.position.set(0, -3.5);
    skirt.addChild(sk);
    if (fem) {
      apron = S('apron', hex(LINEN, 0.97));
      apron.position.set(5.5, 0);
      skirt.addChild(apron);
    }
    const t = S('torso' + X, hex(look.cloth));
    t.position.set(0, -27);
    torso.addChild(t);
    const bt = S('belt', 0xffffff);
    bt.scale.x = fem ? 0.8 : 0.93;
    bt.position.set(fem ? 0.3 : 0, WAIST);
    bt.anchor.set(0.5, 0.5);
    torso.addChild(bt);
    belt = bt;
  }
  const cloak = S('cloak', hex(look.cloth2, 0.92), 0.5, 0);
  cloak.position.set(-2, -27.5);
  cloak.visible = false;
  torso.addChild(cloak);
  const head = new PIXI.Container();
  head.position.set(1.5, -25.5);
  const neck = S('neck', hex(look.skin, 0.94), 0.5, 0);
  neck.position.set(1, -31.5);
  torso.addChild(neck, head);
  if (p.sex === 'f' && !married) {
    const b = S('braid', hex(look.hair, 0.9), 0.5, 0);
    b.position.set(-9, -16);
    head.addChild(b);
    look.hairy.push([b, 0.9]);
  }
  head.addChild(S('head', hex(look.skin), 0.46, 1));
  if (p.sex === 'm') {
    if (look.beard) {
      const bd = S('beard', hex(look.hair, 0.95), 0.5, 0);
      bd.position.set(4.6, -12.2);
      head.addChild(bd);
      look.hairy.push([bd, 0.95]);
      look.beardSprite = bd;
    }
    const hood = S('hood', hex(look.hoodCol), 0.47, 1);
    hood.position.set(0, 7);
    hood.visible = look.hood;
    head.addChild(hood);
    const hair = S('hair', hex(look.hair), 0.46, 1);
    hair.position.set(0, -2.5);
    hair.visible = !look.hood;
    head.addChild(hair);
    look.hairy.push([hair, 1]);
    look.hoodSprite = hood;
    look.hairSprite = hair;
  } else if (married) {
    const hc = S('headcloth', hex(LINEN), 0.46, 1);
    hc.position.set(0, 5);
    head.addChild(hc);
  } else {
    const hair = S('hair', hex(look.hair), 0.46, 1);
    hair.position.set(0, -2.5);
    head.addChild(hair);
    look.hairy.push([hair, 1]);
    const band = S('band', undefined, 0.5, 0.5);
    band.position.set(0, -19);
    band.rotation = -0.15;
    head.addChild(band);
  }
  const shoulder = new PIXI.Sprite();
  shoulder.anchor.set(0.5, 0.75);
  shoulder.position.set(-3, -25);
  torso.addChildAt(shoulder, 0); // load on the shoulder
  const aF = arm(3, false);
  torso.addChild(aF.c);
  const tool = new PIXI.Sprite();
  tool.anchor.set(0.25, 0.05);
  aF.hand.addChild(tool);
  const heldB = new PIXI.Sprite();
  heldB.anchor.set(0.5, 0.1);
  aB.hand.addChild(heldB);
  const heldF = new PIXI.Sprite();
  heldF.anchor.set(0.5, 0.1);
  aF.hand.addChild(heldF);
  const R = {
    root,
    out: false, // on the map to be seen (page/animate)
    legB: legB.c,
    legF: legF.c,
    shinB: legB.low,
    shinF: legF.low,
    shoeB: legB.shoe,
    shoeF: legF.shoe,
    upper,
    armB: aB.c,
    armF: aF.c,
    head,
    tool,
    back,
    shoulder,
    heldB,
    heldF,
    look,
    shadow,
    torso,
    torsoB,
    skirt,
    cloak,
    stool,
    prop,
    apron,
    belt,
    age: p.age,
  };
  ageRig(R, p);
  return R;
}

// Poses: angles in radians. Arm 0 hangs down, negative swings forward and up. Upper body leans forward with positive angles.
const swing = (t, a, b) => a + (b - a) * (0.5 - 0.5 * Math.cos(t));
function strike(t) {
  const u = t % 1;
  return u < 0.7 ? u / 0.7 : 1 - (u - 0.7) / 0.3;
} // slow lift, fast blow
function pose(R, a, t, winter, stride = a.stride) {
  const s = stride * Math.PI,
    walking = !!a.path,
    anim = walking ? 'walk' : a.anim === 'hoe' && Sim.withOxen(st, a) ? 'plough' : a.anim;
  const carry = carryLook(a); // the load drawn (page/loadart)
  let legF = 0,
    legB = 0,
    armF = 0.05,
    armB = 0.05,
    lean = 0,
    bob = 0,
    headR = 0,
    kneeF = 0,
    kneeB = 0,
    sit = false;
  let tool = null,
    toolR = 0,
    back = null,
    shoulder = null,
    heldF = null,
    heldB = null,
    draw = 1, // the length of the far arm, less as it draws a bow
    prop = null, // what the work stands by, and how high above its foot the pawn is
    high = 0;
  if (walking || anim === 'sow' || anim === 'plough') {
    const k = anim === 'sow' && !walking ? 0.35 : 0.5;
    legF = Math.sin(s) * k;
    legB = -Math.sin(s) * k;
    kneeF = Math.max(0, -Math.cos(s)) * (k * 1.3);
    kneeB = Math.max(0, Math.cos(s)) * (k * 1.3);
    armF = -Math.sin(s) * 0.42;
    armB = Math.sin(s) * 0.42;
    lean = 0.05;
  } else {
    bob = Math.sin(t * 2.1 + a.id) * 0.35;
    armF = 0.04 + Math.sin(t * 2.1 + a.id) * 0.03;
    armB = armF;
  }
  const cyc = t * 0.9 + a.id * 0.37;
  if (!walking)
    switch (anim) {
      case 'hoe': {
        const k = strike(cyc);
        lean = 0.3 - k * 0.12;
        armF = -0.55 - k * 2.0;
        armB = armF + 0.25;
        tool = 'hoe';
        toolR = -0.15;
        legB = 0.25;
        legF = -0.45;
        kneeF = 0.4;
        kneeB = 0.15;
        break;
      }
      case 'chop': {
        const k = strike(cyc * 1.1);
        lean = 0.12 + (1 - k) * 0.18;
        armF = -1.0 - k * 2.0;
        armB = armF + 0.2;
        tool = 'axe';
        toolR = -0.1;
        legB = 0.3;
        legF = -0.45;
        kneeF = 0.35;
        kneeB = 0.15;
        break;
      }
      case 'mallet': {
        const k = strike(cyc * 1.2);
        lean = 0.32;
        armF = -0.8 - k * 1.6;
        armB = 0.1;
        tool = 'mallet';
        toolR = -0.05;
        legB = 0.2;
        legF = -0.5;
        kneeF = 0.5;
        kneeB = 0.3;
        break;
      }
      case 'reap': {
        armF = swing(cyc * 4.2, -0.15, -1.25);
        armB = -0.9 + Math.sin(cyc * 4.2) * 0.1;
        tool = 'sickle';
        toolR = 0.3;
        legF = -0.75;
        kneeF = 0.8;
        legB = 0.25;
        kneeB = 0.6;
        lean = 0.8;
        headR = -0.3;
        break;
      }
      case 'mow': {
        const k = swing(cyc * 3.2, 0, 1);
        lean = 0.32;
        armF = -0.5 - k * 1.1;
        armB = armF + 0.35;
        tool = 'scythe';
        toolR = -0.6 + k * 1.0;
        legB = 0.32;
        legF = -0.45;
        kneeF = 0.4;
        kneeB = 0.15;
        break;
      }
      case 'gather':
      case 'forage': {
        const k = 0.5 + 0.5 * Math.sin(cyc * 3);
        armF = -0.4 - k * 0.3;
        armB = -0.3 - k * 0.3;
        lean = 0.45 + k * 0.4;
        headR = -0.25;
        legF = -0.95;
        kneeF = 1.0;
        legB = 0.1;
        kneeB = 1.0;
        break;
      }
      // fishing (VB-117): standing at the bank, the rod held out over the water, its tip bobbing now and then as a fish takes the bait
      case 'fish': {
        const k = Math.max(0, Math.sin(cyc * 0.8)) ** 8;
        lean = 0.08;
        armF = -0.95 + k * 0.35;
        armB = -0.8 + k * 0.3;
        tool = 'rod';
        toolR = -0.35 - k * 0.25;
        legF = -0.1;
        legB = 0.1;
        break;
      }
      case 'draw': {
        lean = 0.1;
        armF = swing(cyc * 4, -1.0, -2.4);
        armB = swing(cyc * 4 + Math.PI, -1.0, -2.4);
        break;
      }
      // behind the ard (VB-138): walking the furrow, both hands on the stilt, leaning into it
      case 'plough': {
        armF = -0.95;
        armB = -0.8;
        lean = 0.42;
        headR = -0.2;
        break;
      }
      // milking (VB-135): crouched on the stool, hands pulling by turns, the pail on the ground beside
      case 'milk': {
        const k = Math.sin(cyc * 9);
        armF = -0.75 + k * 0.2;
        armB = -0.75 - k * 0.2;
        heldB = 'bucket';
        sit = true;
        bob = 0;
        lean = 0.35;
        headR = -0.1;
        legF = -1.45;
        kneeF = 1.4;
        legB = -1.3;
        kneeB = 1.35;
        break;
      }
      default:
        if (WORK_POSE[anim])
          ({
            lean,
            armF,
            armB,
            tool,
            toolR,
            legF,
            legB,
            kneeF = 0,
            kneeB = 0,
            draw = 1,
            prop = null,
            up: high = 0,
          } = WORK_POSE[anim](cyc)); // page/workart
    }
  if (anim === 'forage') heldB = 'basket'; // gathering wild food (VB-118): stooping, the basket on the arm
  if (carry === 'basket') {
    heldF = 'basket';
    armF = armF * 0.25 + 0.05;
  }
  if (anim === 'sow') {
    const k = swing(cyc * 5, -0.15, -1.7);
    armF = k;
    armB = -0.55;
    heldB = 'basket';
  }
  if (carry === 'sheaf') {
    shoulder = 'sheaf';
    armF = -2.45;
  }
  if (carry === 'hay') {
    back = 'hay';
    armF = -2.3;
    armB = -2.1;
    lean += 0.15;
  }
  if (carry === 'logs') {
    back = 'logs';
    armF = -0.35 + armF * 0.3;
    armB = -0.35 + armB * 0.3;
    lean += 0.12;
  }
  const load = LOADS[carry];
  if (load && load.on === 'back') {
    back = carry;
    armF = -0.35 + armF * 0.3;
    armB = -0.35 + armB * 0.3;
    lean += 0.13;
  } else if (load && load.on === 'neck') {
    shoulder = carry;
    armF = armB = -2.3;
    lean += 0.1;
  } else if (load) {
    heldF = carry;
    armF = armF * 0.25 + 0.05;
  }
  if (carry === 'fish') {
    heldF = 'catch';
    armF = armF * 0.25 + 0.05;
  }
  if (carry === 'buckets') {
    heldF = 'bucket';
    heldB = 'bucket';
    armF = armF * 0.25 + 0.05;
    armB = armB * 0.25 + 0.05;
  }
  if (!walking && anim === 'idle' && a.id % 3 === 0) headR = Math.sin(t * 0.4 + a.id) * 0.08;
  if (R.age >= STICK_AGE && !carry && (walking || anim === 'idle')) {
    lean += 0.28;
    headR -= 0.2;
    tool = 'stick';
    armF = -0.62 + (walking ? armF * 0.35 : 0);
  }
  // the hip is as high as the straighter leg holds it, so that the pawn sinks as its knees bend and its foot stays on the ground
  const reach = (hipR, knee) => 13 * Math.cos(hipR) + 13.6 * Math.cos(hipR + knee),
    hip = -Math.max(reach(legF, kneeF), reach(legB, kneeB)) - 0.4;
  R.legF.rotation = legF;
  R.legB.rotation = legB;
  R.shinF.rotation = kneeF;
  R.shinB.rotation = kneeB;
  R.shoeF.rotation = -(legF + kneeF) * 0.65;
  R.shoeB.rotation = -(legB + kneeB) * 0.65;
  R.legF.y = R.legB.y = hip;
  const low = lean * 0.22,
    up = lean * 0.95;
  R.upper.rotation = low;
  R.upper.y = hip + bob * 0.5;
  R.torso.rotation = R.torsoB.rotation = up;
  R.torso.y = R.torsoB.y = R.skirt.y + (walking ? 0 : bob * 0.6);
  R.belt.rotation = -up * 0.6;
  R.cloak.rotation = -up * 0.75;
  R.skirt.rotation = walking ? 0.03 : 0;
  // a long skirt folds as the body sinks: it touches the ground at most
  R.skirt.scale.y = R.apron ? Math.min(1, (-hip + 12) / 39) : 1;
  R.armF.rotation = armF;
  R.armB.rotation = armB;
  R.head.rotation = headR - (sit ? 0 : up * 0.35);
  // what hangs from a hand hangs straight down
  R.heldF.rotation = -(low + up + armF);
  R.heldB.rotation = -(low + up + armB);
  R.cloak.visible = winter && R.age >= CLOAK_AGE && !back;
  R.stool.visible = sit;
  if (tool === 'stick') toolR = -(low + up + armF);
  const set = (spr, name) => {
    if (name) {
      spr.texture = atlas[name];
      spr.visible = true;
    } else spr.visible = false;
  };
  set(R.tool, tool);
  R.tool.rotation = toolR;
  R.tool.anchor.set(...(TOOL_GRIP[tool] || GRIP));
  R.armB.scale.y = draw;
  set(R.prop, prop);
  R.prop.position.set(PROP_AT[prop] || 0, high);
  R.root.pivot.y = high;
  set(R.back, back);
  set(R.shoulder, shoulder);
  set(R.heldF, heldF);
  set(R.heldB, heldB);
  R.shoulder.scale.set(1.7);
  R.shoulder.rotation = -0.35;
  R.back.scale.set(1.5);
  R.heldF.scale.set(1.35);
  R.heldB.scale.set(heldB === 'basket' ? 1.45 : 1.35);
  if (R.look.hoodSprite) {
    const hood = R.look.hood || winter;
    R.look.hoodSprite.visible = hood;
    R.look.hairSprite.visible = !hood;
  }
}
