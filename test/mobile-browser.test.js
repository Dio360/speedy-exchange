/* Real Chromium layout audit with hermetic fixture data. No production
   credentials, real email, bank transfer or card redemption is used. */
const {chromium}=require('playwright');
const {buildSetup}=require('./setup-db');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const fixture=await buildSetup();
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const base=process.env.SX_TEST_URL || 'http://127.0.0.1:3010';
 const widths=[320,375,390,430,768,1280];
 const pages=[['index.html',null],['products.html',null],['rates.html',null],['contact.html',null],
  ...['index','sell','products','rates','wallet','withdrawals','settings'].map(p=>['dashboard/'+p+'.html',fixture.custUid]),
  ...['index','users','trades','withdrawals','brands','rates','wallets','staff','audit'].map(p=>['admin/'+p+'.html',fixture.adminUid])];
 let passed=0;const failures=[];
 const shots=path.join(__dirname,'../test-artifacts/mobile');fs.mkdirSync(shots,{recursive:true});
 for(const width of widths){
  const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1,serviceWorkers:'block'});
  await context.route('**/js/firebase-config.js',route=>route.fulfill({contentType:'application/javascript',body:'window.SX_FIREBASE_CONFIG=null;window.SX_CLOUDINARY=null;'}));
  for(const [rel,uid] of pages){
   const page=await context.newPage();const errors=[];page.on('pageerror',err=>errors.push(err.message));
   await page.addInitScript(({db,uid})=>{localStorage.setItem('sx_local_db_v1',db);if(uid)localStorage.setItem('sx_local_session_v1',uid);else localStorage.removeItem('sx_local_session_v1');localStorage.setItem('sx_theme','light');},{db:fixture.db,uid});
   await page.goto(base+'/'+rel,{waitUntil:'networkidle'});
   await page.waitForTimeout(60);
   const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,
    offenders:Array.from(document.querySelectorAll('body *')).filter(el=>el.getBoundingClientRect().right>innerWidth+2&&getComputedStyle(el).position!=='fixed').slice(0,7).map(el=>el.tagName+'.'+el.className)}));
   if(layout.scroll>width+2 || errors.length)failures.push({width,rel,layout,errors});else passed++;
   if(width===390&&['index.html','dashboard/sell.html','admin/trades.html'].includes(rel))await page.screenshot({path:path.join(shots,rel.replaceAll('/','-')+'.png'),fullPage:true});
   await page.close();
  }
  await context.close();
 }
 await browser.close();
 const result={passed,failed:failures.length,widths,pagesPerWidth:pages.length,failures};
 fs.writeFileSync(path.join(__dirname,'../test-artifacts/mobile-report.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify(result,null,2));if(failures.length)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=1;});
