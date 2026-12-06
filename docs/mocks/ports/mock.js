// Mocks for porting the classic gift, swap and family tree to the new interface (Dec 2026), drawn over the real ui2 page at phone size.
// Not game code. Run: node docs/mocks/ports/mock.js OUTDIR [ONLY-prefix]. Dashed outline = a mocked part.
const root=require('path').join(__dirname,'../../..');
const { builtPage } = require(root+'/tests/lib/page');
const { browserHTML } = require(root+'/tests/lib/browser');
const fs=require('fs'); const { chromium } = require(root+'/node_modules/playwright');
const pixi = fs.readFileSync(root+'/node_modules/pixi.js/dist/pixi.min.js');
const out=process.argv[2], only=process.argv[3]||'';
const HOOK='let st = null,\n';
const html = browserHTML(builtPage({ui2:true}).replace(HOOK,'window.__e=(s)=>eval(s);\n'+HOOK));
if(!html.includes('window.__e')) throw new Error('hook');
const CSS = fs.readFileSync(__dirname+'/mock.css','utf8');
const MOCKS = [
 ['g1-gift','gift',`{const t=st.farmsteads.find(g=>g.name!==st.farmsteads[st.households[st.pawns[played()].household].farmstead].name&&g.village===st.farmsteads[st.households[st.pawns[played()].household].farmstead].village&&g.household!==null).house; ui.at=t; centreOn(t); redraw('all');}`],
 ['g2-floor','gift',null],
];
MOCKS[1][2]=MOCKS[0][2];
const GREEN=`{const v=st.villages[st.farmsteads[st.households[st.pawns[played()].household].farmstead].village]; ui.at=v.center; centreOn(v.center); redraw('all');}`;
const FACE=`{document.getElementById('u2Face').click();}`;
MOCKS.push(['t1-dynasty-tab','tree',FACE],['t2-whole-tree','tree','']);
MOCKS.push(['s1-swap','swap',GREEN],['s2-goodwill','swap',GREEN]);
(async()=>{
 const b=await chromium.launch();
 for(const [id,file,setup] of MOCKS.filter(m=>m[0].startsWith(only))){
  const page=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:+(process.env.DSF||2),isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>console.error('pageerror',e.message));
  await page.route('https://village.test/',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/,r=>/pixi(\.min)?\.js/.test(r.request().url())?r.fulfill({contentType:'application/javascript',body:pixi}):r.fulfill({contentType:'text/css',body:''}));
  await page.goto('https://village.test/#pt7');
  await page.waitForSelector('#choose:not([hidden])');
  await page.locator('button',{hasText:'Play as'}).first().click();
  await page.waitForFunction(()=>!document.getElementById('u2').hidden);
  await page.waitForTimeout(2500);
  await page.evaluate((s)=>__e('setSpeed(0);'+s),setup);
  await page.waitForTimeout(800);
  const draw=fs.readFileSync(__dirname+`/draw-${file}.js`,'utf8');
  await page.evaluate(([css,draw,id])=>{const s=document.createElement('style');s.textContent=css;document.head.appendChild(s);__e(`var id=${JSON.stringify(id)};`+draw);},[CSS,draw,id]);
  await page.waitForTimeout(800);
  await page.screenshot({path:`${out}/${id}.png`});
  console.log('ok',id);
  await page.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
