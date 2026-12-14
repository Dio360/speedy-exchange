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
 var site=await bootPage('index.html');
 var theme=site.d.querySelector('[data-theme-toggle]');
 check('Theme is icon only',theme.textContent===''&&!!theme.querySelector('svg'));
 check('Theme lives in the top header',!!theme.closest('#siteHeader'));
 check('Install lives in a banner',!!site.d.querySelector('#sxInstallBanner [data-install-app]'));
 check('Social handles updated',site.w.SX.CHANNELS.instagram.href==='https://instagram.com/speedyexchange001'&&site.w.SX.CHANNELS.tiktok.href==='https://tiktok.com/@speedyexchange001'&&site.w.SX.CHANNELS.x.href==='https://x.com/speedy_exchange');
 theme.click();check('Icon toggle switches to dark',site.d.documentElement.dataset.theme==='dark'&&theme.getAttribute('aria-label')==='Switch to light mode');
 site.w.dispatchEvent(new site.w.Event('appinstalled'));
 check('Install event hides banner',site.d.getElementById('sxInstallBanner').hidden);
 check('Install status persists',site.w.localStorage.getItem('sx_app_installed')==='1');
 var offered=new site.w.Event('beforeinstallprompt',{cancelable:true});site.w.dispatchEvent(offered);
 check('New install offer clears stale installed marker',!site.d.getElementById('sxInstallBanner').hidden);
 site.w.close();
 var dash=await bootPage('dashboard/index.html',FIX.custUid);
 check('Dashboard theme icon in topbar',!!dash.d.querySelector('#topbar [data-theme-toggle]'));
 check('No legacy install button in topbar',!dash.d.querySelector('#topbar [data-install-app]'));
 dash.w.close();console.log(pass+' passed, '+fail+' failed');process.exitCode=fail?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
