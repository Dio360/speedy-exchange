const {chromium}=require('playwright');
const {buildSetup}=require('./setup-db');
const path=require('path');
(async()=>{
 const fixture=await buildSetup(),browser=await chromium.launch({args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await context.route('**/js/firebase-config.js',r=>r.fulfill({contentType:'application/javascript',body:'window.SX_FIREBASE_CONFIG=null;window.SX_CLOUDINARY=null;'}));
 await context.addInitScript(f=>{if(!localStorage.getItem('sx_local_db_v1'))localStorage.setItem('sx_local_db_v1',f.db);localStorage.setItem('sx_local_session_v1',f.custUid);localStorage.setItem('sx_theme','light');},fixture);
 const page=await context.newPage();
 const base=process.env.SX_TEST_URL||'http://127.0.0.1:3010';
 await page.goto(base+'/dashboard/rates.html',{waitUntil:'networkidle'});
 await page.selectOption('#calcBrand','amazon');await page.selectOption('#calcType','physical');
 await page.click('#calcCta');await page.waitForURL('**/dashboard/sell.html?**');
 await page.waitForSelector('#giftCardCode',{state:'attached'});
 const selected=await page.evaluate(()=>({brand:document.querySelector('#brandChoices .selected').dataset.brand,type:document.querySelector('#typeChoices .selected').dataset.type,pin:!!document.getElementById('giftCardPin')}));
 if(selected.brand!=='amazon'||selected.type!=='physical'||selected.pin)throw Error(JSON.stringify(selected));
 for(const name of ['products','index']){
  await page.goto(base+'/dashboard/'+name+'.html',{waitUntil:'networkidle'});
  await page.screenshot({path:path.join(__dirname,'../test-artifacts/mobile/customer-'+name+'-revised.png'),fullPage:true});
 }
 await browser.close();console.log('PASS: real Chromium calculator → sell form preserves brand/physical format; PIN absent.');
})().catch(e=>{console.error(e);process.exit(1)});
