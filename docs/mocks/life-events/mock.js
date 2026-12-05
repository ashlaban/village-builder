// Mocks of the life-event cards and the chronicle of the played line (item 7, 5 Dec 2026), drawn over the real new interface at phone size.
// Not game code. Run: node docs/mocks/life-events/mock.js OUTDIR [chronicle.json]. ONLY=e2 renders one; DSF=1 at scale 1.
// Faces are the played household's in populous tiny #pt7; names, dates and numbers on the cards are mocked (dashed outline = mocked value).
const root=require('path').join(__dirname,'../../..');
const { builtPage } = require(root+'/tests/lib/page');
const { browserHTML } = require(root+'/tests/lib/browser');
const fs=require('fs'); const { chromium } = require(root+'/node_modules/playwright');
const pixi = fs.readFileSync(root+'/node_modules/pixi.js/dist/pixi.min.js');
const out=process.argv[2];
const CHRON = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3],'utf8')) : null;
const HOOK='let st = null,\n';
const html = browserHTML(builtPage({ui2:true}).replace(HOOK,'window.__k={pause:()=>setSpeed(0),goodIcon:(k)=>goodIcon(k),svgIcon:(a,b,c)=>svgIcon(a,b,c,ICON_STROKE),faceImg:(i,c)=>faceImg(i,c),st:()=>st,played:()=>played()};\n'+HOOK));
if(!html.includes('window.__k')) throw new Error('hook');
const CSS = fs.readFileSync(__dirname+'/mock.css','utf8');
const DRAW = fs.readFileSync(__dirname+'/draw.js','utf8');
const VARIANTS = ['e1-birth','e2-wedding','e2b-wedding-why','e3-move','e4-death','e5-succession','c1-chronicle-ladder','c2-chronicle-strip','c3-chronicle-entry','c4-chronicle-fading'];
(async()=>{
 const b=await chromium.launch();
 for(const id of VARIANTS.filter(v=>!process.env.ONLY||v.startsWith(process.env.ONLY))){
  const page=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:(process.env.DSF?+process.env.DSF:2),isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>console.error('pageerror',e.message));
  await page.route('https://village.test/',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/,r=>/pixi(\.min)?\.js/.test(r.request().url())?r.fulfill({contentType:'application/javascript',body:pixi}):r.fulfill({contentType:'text/css',body:''}));
  await page.goto('https://village.test/#pt7');
  await page.waitForSelector('#choose:not([hidden])');
  await page.locator('button',{hasText:'Play as'}).first().click();
  await page.waitForFunction(()=>!document.getElementById('u2').hidden && document.querySelector('#u2Alert .u2-yline'));
  await page.waitForTimeout(2500);
  await page.evaluate(()=>__k.pause());
  await page.evaluate(([css,draw,id,chron])=>{
   const s=document.createElement('style'); s.textContent=css; document.head.appendChild(s);
   (new Function('id','chron',draw))(id,chron);
  },[CSS,DRAW,id,CHRON]);
  await page.waitForTimeout(1200);
  await page.screenshot({path:`${out}/${id}.png`});
  console.log('ok',id);
  await page.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
