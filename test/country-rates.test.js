/* Interaction test: drives the real UI through the core money flows
   against the fixture database. (node test/interact-ui.test.js) */
const { JSDOM, VirtualConsole } = require("jsdom");
const fs = require("fs");
const path = require("path");
const { buildSetup } = require("./setup-db");

const PUB = path.join(__dirname, "..", "public");
let FIX = null;

async function bootPage(rel, sessionUid, preloadDb) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    const msg = String(e.message || e);
    if (/Could not parse CSS|Not implemented: navigation|Could not load/i.test(msg)) return;
    errors.push("jsdomError: " + msg);
  });
  vc.on("error", (...a) => errors.push("console.error: " + a.map(String).join(" ").split("\n")[0]));

  let html = fs.readFileSync(path.join(PUB, rel), "utf8").replace(/<link[^>]+>/g, "");
  const srcs = [];
  const re = /<script\s+src="([^"]+)"><\/script>/g;
  let m;
  while ((m = re.exec(html))) srcs.push(m[1]);

  const dom = new JSDOM(html, {
    url: "http://localhost:3000/" + rel,
    runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc
  });
  const w = dom.window;
  w.localStorage.setItem("sx_local_db_v1", preloadDb || FIX.db);
  if (sessionUid) w.localStorage.setItem("sx_local_session_v1", sessionUid);
  for (const src of srcs) {
    const p = path.join(PUB, src.replace(/^(\.\.\/)+/, ""));
    const s = w.document.createElement("script");
    s.textContent = fs.readFileSync(p, "utf8");
    w.document.body.appendChild(s);
    if (src.indexOf("firebase-config") !== -1) {
      // harnesses always run hermetically on the local backend,
      // even though the repo now carries live credentials
      const o = w.document.createElement("script");
      o.textContent = "window.SX_FIREBASE_CONFIG = null; window.SX_CLOUDINARY = null;";
      w.document.body.appendChild(o);
    }
  }
  await new Promise((r) => setTimeout(r, 600));
  return { w, d: w.document, errors };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name + (extra ? " — " + extra : "")); }
}

(async()=>{
 FIX=await buildSetup();
 const admin=await bootPage('admin/rates.html',FIX.adminUid);
 const us=(await admin.w.SX.api.allRates()).find(r=>r.brandId==='itunes'&&r.cardType==='e-code'&&r.country==='US');
 const gb=await admin.w.SX.api.createRate({brandId:'itunes',cardType:'e-code',country:'GB',faceCurrency:'GBP',nairaPerUnit:1500,minUsd:10,maxUsd:200});
 check('Publishing GB preserves US rate',(await admin.w.SX.api.allRates()).find(r=>r.id===us.id).isActive);
 const gb2=await admin.w.SX.api.createRate({brandId:'itunes',cardType:'e-code',country:'GB',faceCurrency:'GBP',nairaPerUnit:1600,minUsd:10,maxUsd:200});
 const list=await admin.w.SX.api.allRates();
 check('GB versions archive only previous GB quote',!list.find(r=>r.id===gb.id).isActive&&list.find(r=>r.id===gb2.id).isActive&&list.find(r=>r.id===us.id).isActive);
 let rejected=false;try{await admin.w.SX.api.createRate({brandId:'itunes',cardType:'e-code',country:'GB',faceCurrency:'USD',nairaPerUnit:1600,minUsd:10,maxUsd:200});}catch(e){rejected=true;}
 check('Wrong local currency rejected',rejected);
 const db=admin.w.localStorage.getItem('sx_local_db_v1');
 const rates=await bootPage('dashboard/rates.html',FIX.custUid,db);
 const country=rates.d.getElementById('calcCountry');country.value='GB';country.dispatchEvent(new rates.w.Event('change'));
 rates.d.getElementById('calcAmount').value='100';rates.d.getElementById('calcAmount').dispatchEvent(new rates.w.Event('input'));await wait(250);
 check('Calculator country controls GBP quote',rates.d.getElementById('calcOut').textContent.includes('₦160,000.00')&&rates.d.getElementById('calcOut').textContent.includes('£1'));
 check('Calculator preserves country in sell URL',rates.d.getElementById('calcCta').href.includes('country=GB'));
 const sell=await bootPage('dashboard/sell.html',FIX.custUid,db);
 const sc=sell.d.getElementById('tradeCountry');sc.value='GB';sc.dispatchEvent(new sell.w.Event('change'));
 check('Sell form uses local face currency',sell.d.getElementById('denomLabel').textContent.includes('GBP')&&sell.d.getElementById('quoteMount').textContent.includes('£1'));
 const trade=await sell.w.SX.api.submitTrade({brandId:'itunes',rateId:gb2.id,denominationUsd:100,giftCardCode:'TEST-ONLY-NONREDEEMABLE'});
 check('GBP trade snapshots country and currency',trade.rateSnapshot.country==='GB'&&trade.rateSnapshot.faceCurrency==='GBP');
 check('GBP payout uses local face amount',trade.estimatedPayoutMinor===16000000);
 check('Rates table labels GB and GBP',rates.d.getElementById('dashRatesTable').textContent.includes('GBP · GB'));
 [admin,rates,sell].forEach(x=>x.w.close());console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
})().catch(e=>{console.error(e);process.exit(1);});
