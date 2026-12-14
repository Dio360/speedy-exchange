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
 var sell=await bootPage('dashboard/sell.html',FIX.custUid);
 check('PIN field removed',!sell.d.getElementById('giftCardPin'));
 check('Notes empty without placeholder',sell.d.getElementById('tradeNotes').value===''&&!sell.d.getElementById('tradeNotes').hasAttribute('placeholder'));
 check('24/7 review copy',sell.d.body.textContent.includes('Trades are reviewed within minutes. We trade 24/7.'));
 var products=await bootPage('dashboard/products.html',FIX.custUid);
 check('16 product name/logo tiles',products.d.querySelectorAll('.product-only').length===16);
 check('No rates/descriptions/actions on products',!products.d.querySelector('#dashProductsGrid .brate,#dashProductsGrid p,#dashProductsGrid a'));
 check('No ecode-only banner',!products.d.body.textContent.includes('current live rates for e-codes'));
 var rates=await bootPage('dashboard/rates.html',FIX.custUid);
 check('Calculator CTA resolves to customer sell form',new URL(rates.d.getElementById('calcCta').href).pathname==='/dashboard/sell.html');
 check('Rates table displays both formats',/E-code/.test(rates.d.getElementById('dashRatesTable').textContent)&&/Physical/.test(rates.d.getElementById('dashRatesTable').textContent));
 rates.d.getElementById('calcBrand').value='macys';rates.d.getElementById('calcBrand').dispatchEvent(new rates.w.Event('change'));
 check('Unverified quote does not enable trading',rates.d.getElementById('calcCta').hidden);
 var admin=await bootPage('admin/brands.html',FIX.adminUid);
 var prompts=['10','500'];admin.w.prompt=()=>prompts.shift();admin.w.confirm=()=>true;
 await admin.d.getElementById('importCatalogUpdate').onclick();
 var brands=await admin.w.SX.api.allBrands(),allRates=await admin.w.SX.api.allRates();
 check('Import persists all 16 brands',brands.length===16);
 var seph=brands.find(b=>b.slug==='sephora');
 check('Import publishes only four supplied physical rates',allRates.filter(r=>brands.find(b=>b.id===r.brandId&&['sephora','nordstrom','nike','ebay'].includes(b.slug))).length===4);
 check('Sephora physical is 1185',allRates.some(r=>r.brandId===seph.id&&r.cardType==='physical'&&r.nairaPerUnit===1185));
 check('Sephora asterisk ecode remains unpublished',!allRates.some(r=>r.brandId===seph.id&&r.cardType==='e-code'));
 prompts=['10','500'];await admin.d.getElementById('importCatalogUpdate').onclick();
 check('Import retry does not duplicate rates',(await admin.w.SX.api.allRates()).length===allRates.length);
 [sell,products,rates,admin].forEach(x=>x.w.close());
 console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
})().catch(e=>{console.error(e);process.exitCode=1;});
