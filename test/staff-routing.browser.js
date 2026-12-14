const {chromium}=require('playwright');const {buildSetup}=require('./setup-db');
(async()=>{
 const fixture=await buildSetup(),browser=await chromium.launch({args:['--no-sandbox']});
 for(const [role,target] of [['rate_manager','rates'],['finance_officer','withdrawals'],['operations_manager','trades'],['customer_support','users']]){
  const context=await browser.newContext({serviceWorkers:'block'});const db=JSON.parse(fixture.db);db.users.find(u=>u.uid===fixture.custUid).role=role;
  await context.route('**/js/firebase-config.js',r=>r.fulfill({contentType:'application/javascript',body:'window.SX_FIREBASE_CONFIG=null;window.SX_CLOUDINARY=null;'}));
  await context.addInitScript(({db,uid})=>{if(!localStorage.getItem('sx_local_db_v1'))localStorage.setItem('sx_local_db_v1',db);localStorage.setItem('sx_local_session_v1',uid);},{db:JSON.stringify(db),uid:fixture.custUid});
  const page=await context.newPage();await page.goto('http://127.0.0.1:3010/auth/login.html?next=dashboard/sell.html');await page.waitForURL('**/admin/'+target+'.html');
  if(!await page.locator('#side').innerText().then(s=>s.toLowerCase().includes(role.replaceAll('_',' ')) || role==='operations_manager'&&s.includes('Operations')))throw Error('Missing role label '+role);
  console.log('PASS '+role+' lands on '+target+' despite customer next');await context.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
