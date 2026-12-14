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
 var admin=await bootPage('admin/rates.html',FIX.adminUid);
 var all=await admin.w.SX.api.allRates();
 check('29 researched drafts created automatically',all.filter(r=>r.referenceOnly).length===29);
 check('Research prices are inactive',all.filter(r=>r.referenceOnly).every(r=>r.isActive===false));
 check('14 original live rates untouched',all.filter(r=>r.isActive).length===14);
 check('Every research draft carries source and exact limits',all.filter(r=>r.referenceOnly).every(r=>r.sourceURL==='https://astroafrica.site/rates'&&r.minUsd>0&&r.maxUsd>=r.minUsd));
 await admin.w.SX.ensureResearchDrafts();check('Import is idempotent',(await admin.w.SX.api.allRates()).length===43);
 var draft=all.find(r=>r.brandId==='itunes'&&r.country==='CH'&&r.cardType==='e-code');
 admin.d.querySelector('[data-edit-rate="'+draft.id+'"]').click();
 check('Client can edit inactive reference price',admin.d.querySelector('#nrRate').value==='1144');
 admin.d.querySelector('#nrRate').value='1200';
 var publish=Array.from(admin.d.querySelectorAll('.modal-foot button')).find(b=>b.textContent==='Publish new version');publish.click();await wait(350);
 all=await admin.w.SX.api.allRates();
 check('Editing publishes owner price for correct country',all.some(r=>r.brandId==='itunes'&&r.country==='CH'&&r.cardType==='e-code'&&r.isActive&&r.nairaPerUnit===1200));
 var db=admin.w.localStorage.getItem('sx_local_db_v1');
 var sell=await bootPage('dashboard/sell.html',FIX.custUid,db);
 check('Apple requested country options include Greece and France',Array.from(sell.d.querySelectorAll('#tradeCountry option')).some(o=>o.value==='GR')&&Array.from(sell.d.querySelectorAll('#tradeCountry option')).some(o=>o.value==='FR'));
 sell.d.getElementById('tradeCountry').value='GR';sell.d.getElementById('tradeCountry').dispatchEvent(new sell.w.Event('change'));
 check('Unpriced Greece cannot submit',sell.d.getElementById('submitTradeBtn').disabled&&sell.d.getElementById('quoteMount').textContent.includes('Quote pending'));
 sell.d.querySelector('[data-brand="steam"]').click();check('Steam has 7 requested countries',sell.d.getElementById('tradeCountry').options.length===7);
 sell.d.querySelector('[data-brand="razer"]').click();check('Razer has US Canada Singapore',Array.from(sell.d.getElementById('tradeCountry').options).map(o=>o.value).join(',')==='US,CA,SG');
 sell.d.querySelector('[data-brand="nordstrom"]').click();check('Nordstrom stays US only',sell.d.getElementById('tradeCountry').options.length===1&&sell.d.getElementById('tradeCountry').value==='US');
 [admin,sell].forEach(x=>x.w.close());console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
})().catch(e=>{console.error(e);process.exit(1);});
