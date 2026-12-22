const { createCanvas, loadImage } = require(require('path').join(__dirname, '../../../node_modules/@napi-rs/canvas'));
const fs = require('fs');
const INK = 'rgb(44,32,28)';
function oak(c, x, y, s) {
  // shadow
  c.fillStyle = 'rgba(30,40,20,0.35)';
  c.beginPath(); c.ellipse(x + 6*s, y + 4*s, 34*s, 12*s, 0, 0, 7); c.fill();
  // trunk with spreading roots
  c.fillStyle = 'rgb(112,84,60)'; c.strokeStyle = INK; c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(x - 9*s, y + 2*s); c.quadraticCurveTo(x - 5*s, y - 6*s, x - 5*s, y - 20*s);
  c.lineTo(x + 5*s, y - 20*s); c.quadraticCurveTo(x + 5*s, y - 6*s, x + 10*s, y + 2*s);
  c.quadraticCurveTo(x, y - 1*s, x - 9*s, y + 2*s); c.closePath(); c.fill(); c.stroke();
  // crown: lobes
  const lobes = [[-22,-34,15],[22,-34,15],[-12,-48,16],[12,-50,16],[0,-38,18],[-26,-22,11],[26,-22,11],[0,-58,12]];
  c.fillStyle = 'rgb(70,104,58)';
  for (const [dx,dy,r] of lobes) { c.beginPath(); c.arc(x+dx*s, y+dy*s, r*s, 0, 7); c.fill(); c.stroke(); }
  c.fillStyle = 'rgb(70,104,58)';
  for (const [dx,dy,r] of lobes) { c.beginPath(); c.arc(x+dx*s, y+dy*s, r*s-1.2, 0, 7); c.fill(); }
  // light patches
  c.fillStyle = 'rgb(112,146,78)';
  for (const [dx,dy,r] of [[-14,-52,7],[6,-56,6],[-24,-38,6],[16,-40,6]]) { c.beginPath(); c.arc(x+dx*s, y+dy*s, r*s, 0, 7); c.fill(); }
  // acorns
  c.fillStyle = 'rgb(176,128,60)';
  for (const [dx,dy] of [[-18,-28],[10,-30],[22,-20],[-4,-44],[16,-48]]) { c.beginPath(); c.arc(x+dx*s, y+dy*s, 1.6*s, 0, 7); c.fill(); }
}
function boulder(c, x, y, s) {
  c.fillStyle = 'rgba(30,40,20,0.35)';
  c.beginPath(); c.ellipse(x + 6*s, y + 3*s, 32*s, 10*s, 0, 0, 7); c.fill();
  c.strokeStyle = INK; c.lineWidth = 1.3;
  const pts = [[-30,0],[-32,-12],[-24,-28],[-8,-36],[10,-34],[24,-24],[31,-10],[28,0]];
  c.beginPath(); pts.forEach(([dx,dy],k)=> k?c.lineTo(x+dx*s,y+dy*s):c.moveTo(x+dx*s,y+dy*s)); c.closePath();
  c.fillStyle = 'rgb(206,198,184)'; c.fill(); c.stroke();
  // shaded face
  c.beginPath(); [[6,-34],[24,-24],[31,-10],[28,0],[4,0],[10,-16]].forEach(([dx,dy],k)=> k?c.lineTo(x+dx*s,y+dy*s):c.moveTo(x+dx*s,y+dy*s)); c.closePath();
  c.fillStyle = 'rgb(160,150,138)'; c.fill();
  c.beginPath(); pts.forEach(([dx,dy],k)=> k?c.lineTo(x+dx*s,y+dy*s):c.moveTo(x+dx*s,y+dy*s)); c.closePath(); c.stroke();
  // crack
  c.beginPath(); c.moveTo(x-6*s,y-35*s); c.lineTo(x-2*s,y-24*s); c.lineTo(x-8*s,y-12*s); c.lineWidth=0.9; c.stroke();
  // lichen
  c.fillStyle = 'rgb(196,180,92)';
  for (const [dx,dy,r] of [[-18,-20,3],[-14,-26,2],[14,-20,2.5],[-22,-8,2]]) { c.beginPath(); c.arc(x+dx*s,y+dy*s,r*s,0,7); c.fill(); }
  // small stone beside
  c.beginPath(); c.ellipse(x+38*s, y-2*s, 6*s, 4*s, 0, 0, 7); c.fillStyle='rgb(222,214,198)'; c.fill(); c.lineWidth=0.8; c.stroke();
}
function label(c, x, y, text) {
  c.font = 'italic bold 22px serif';
  const w = c.measureText(text).width;
  c.fillStyle = 'rgba(250,244,228,0.92)'; c.strokeStyle = INK; c.lineWidth = 1;
  c.beginPath(); c.roundRect(x - w/2 - 8, y - 20, w + 16, 30, 6); c.fill(); c.stroke();
  c.fillStyle = INK; c.textAlign = 'center'; c.fillText(text, x, y + 2);
}
(async () => {
  const img = await loadImage('/tmp/shots/sum-at.jpg');
  const c0 = createCanvas(img.width, img.height), c = c0.getContext('2d');
  c.drawImage(img, 0, 0);
  // clear the meadow hex for the oak (no extra trees there already)
  oak(c, 985, 690, 1.05);
  boulder(c, 600, 680, 0.95);
  label(c, 985, 590, 'Storeken');
  label(c, 600, 735, 'Jättestenen');
  fs.writeFileSync('/tmp/mock/landmarks-map.png', c0.toBuffer('image/png'));
  // close-up panel: crop 2x
  const cw = 760, ch = 360, z = 2;
  const p = createCanvas(cw * 2 + 30, ch + 20), q = p.getContext('2d');
  q.fillStyle = 'rgb(238,230,212)'; q.fillRect(0,0,p.width,p.height);
  q.drawImage(c0, 985 - cw/z/2, 650 - ch/z/2, cw/z, ch/z, 10, 10, cw, ch);
  q.drawImage(c0, 600 - cw/z/2, 650 - ch/z/2, cw/z, ch/z, cw + 20, 10, cw, ch);
  fs.writeFileSync('/tmp/mock/landmarks-close.png', p.toBuffer('image/png'));
})();
