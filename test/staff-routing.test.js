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
 FIX=await buildSetup();var page=await bootPage('dashboard/settings.html',FIX.custUid),SX=page.w.SX;
 const homes={super_admin:'admin/index.html',operations_manager:'admin/trades.html',rate_manager:'admin/rates.html',finance_officer:'admin/withdrawals.html',customer_support:'admin/users.html'};
 for(const [role,home] of Object.entries(homes)){
  check(role+' overrides customer next',SX.accountDestination({role,isAdmin:true},'dashboard/sell.html')===home);
 }
 check('Customer cannot use admin next',SX.accountDestination({role:null,isAdmin:false},'admin/rates.html')==='dashboard/index.html');
 check('Rate manager cannot resume another role page',SX.accountDestination({role:'rate_manager'},'admin/staff.html')==='admin/rates.html');
 check('Rate manager can resume brands',SX.accountDestination({role:'rate_manager'},'admin/brands.html')==='admin/brands.html');
 check('Customer selling destination preserved',SX.accountDestination({role:null},'dashboard/sell.html')==='dashboard/sell.html');
 check('Settings provides access refresh and account identity',!!page.d.querySelector('button')&&page.d.body.textContent.includes('Refresh staff access')&&page.d.body.textContent.includes('tunde@example.com'));page.w.close();
 var db=JSON.parse(FIX.db);db.users.find(u=>u.uid===FIX.custUid).role='rate_manager';
 var admin=await bootPage('admin/rates.html',FIX.custUid,JSON.stringify(db));
 check('Assigned role shown in staff sidebar',admin.d.querySelector('#side').textContent.toLowerCase().includes('rate manager'));
 check('Staff-only links excluded for rate manager',!admin.d.querySelector('#side a[href="staff.html"]'));
 admin.w.close();console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
})().catch(e=>{console.error(e);process.exit(1)});
