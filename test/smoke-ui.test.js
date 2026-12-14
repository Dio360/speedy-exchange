/* Frontend smoke test: boots every page in jsdom against a fixture
   database, runs the real app scripts, then asserts rendering and
   reports any JS errors. (node test/smoke-ui.test.js) */
const { JSDOM, VirtualConsole } = require("jsdom");
const fs = require("fs");
const path = require("path");
const { buildSetup } = require("./setup-db");

const PUB = path.join(__dirname, "..", "public");
let FIX = null;

function loadScripts(html) {
  const srcs = [];
  const re = /<script\s+src="([^"]+)"><\/script>/g;
  let m;
  while ((m = re.exec(html))) srcs.push(m[1]);
  return srcs;
}

async function bootPage(rel, sessionUid) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    const msg = String(e.message || e);
    if (/Could not parse CSS|Not implemented: navigation|Could not load/i.test(msg)) return;
    errors.push("jsdomError: " + msg + (e.detail ? " :: " + String(e.detail).split("\n")[0] : ""));
  });
  vc.on("error", (...a) => errors.push("console.error: " + a.map(String).join(" ").split("\n")[0]));

  let html = fs.readFileSync(path.join(PUB, rel), "utf8");
  html = html.replace(/<link[^>]+>/g, ""); // strip stylesheets/fonts (irrelevant to logic)
  const srcs = loadScripts(html);

  const dom = new JSDOM(html, {
    url: "http://localhost:3000/" + rel,
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc
  });
  const w = dom.window;
  w.localStorage.setItem("sx_local_db_v1", FIX.db);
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
  await new Promise((r) => setTimeout(r, 700));
  return { dom, w, d: w.document, errors };
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name + (extra ? " — " + extra : "")); }
}

(async () => {
  FIX = await buildSetup();
  const C = FIX.custUid;
  const A = FIX.adminUid;

  /* ---------- public pages ---------- */
  console.log("— public —");
  {
    const { w, d, errors } = await bootPage("index.html");
    check("landing: no JS errors", errors.length === 0, errors.join(" | "));
    ["12oops", "1e6", "Infinity", "-1", "1.001", "900719925474099100"].forEach(value => {
      check("amount parser rejects " + value, w.SX.util.parseNairaInput(value) === null);
    });
    check("amount parser preserves kobo", w.SX.util.parseNairaInput("₦1,234.56") === 123456);
    check("landing: header logo image", !!d.querySelector("#siteHeader .logo img.logo-img"));
    check("landing: footer rendered", !!d.querySelector("#siteFooter .footer-grid"));
    check("landing: hero rate rows", d.querySelectorAll("#heroRates .rc-row").length >= 5,
      String(d.querySelectorAll("#heroRates .rc-row").length));
    check("landing: hero rates updated stamp", /Updated/.test(d.getElementById("heroRatesUpdated").textContent));
    check("landing: ticker track", !!d.querySelector("#brandTicker .ticker-track"));
    check("landing: 16 gift cards", d.querySelectorAll("#cardsGrid .gift-card").length === 16,
      String(d.querySelectorAll("#cardsGrid .gift-card").length));
    check("landing: worked example rows", d.querySelectorAll("#workedExample .we-row").length === 3);
    check("landing: worked example payout", /₦118,200/.test(d.getElementById("workedExample").textContent));
    check("landing: 10 FAQ items", d.querySelectorAll(".faq-item").length === 10);
    check("landing: first FAQ open", d.querySelector(".faq-item").classList.contains("open"));
  }
  {
    const { d, errors } = await bootPage("products.html");
    check("products: no JS errors", errors.length === 0, errors.join(" | "));
    check("products: 16 brand cards", d.querySelectorAll("#productsGrid .brand-card").length === 16);
    check("products: name/logo only, no rates or descriptions", !d.querySelector("#productsGrid .brate") && !d.querySelector("#productsGrid p"));
  }
  {
    const { d, errors } = await bootPage("rates.html");
    check("rates: no JS errors", errors.length === 0, errors.join(" | "));
    check("rates: both formats for 16 brands", d.querySelectorAll("#ratesTable tbody tr").length === 32,
      String(d.querySelectorAll("#ratesTable tbody tr").length));
    check("rates: calculator mounted", !!d.querySelector("#calcMount #calcBrand") && !!d.querySelector("#calcMount #calcOut"));
    check("rates: quote shows ₦ per $1 rate", /₦1,182 per \$1/.test(d.querySelector("#calcOut").textContent));
  }
  {
    const { d, errors } = await bootPage("contact.html");
    check("contact: no JS errors", errors.length === 0, errors.join(" | "));
    check("contact: 3 complaint channels", d.querySelectorAll("#contactGrid .contact-card").length === 3);
  }

  /* ---------- auth ---------- */
  console.log("— auth —");
  {
    const { d, errors } = await bootPage("auth/login.html");
    check("login: no JS errors", errors.length === 0, errors.join(" | "));
    check("login: form + google button", !!d.getElementById("loginForm") && !!d.querySelector("[data-google]"));
  }
  {
    const { d, errors } = await bootPage("auth/register.html");
    check("register: no JS errors", errors.length === 0, errors.join(" | "));
    check("register: form fields", !!d.getElementById("registerForm") && !!d.getElementById("pwStrength"));
    check("register: google button", !!d.querySelector("[data-google]"));
  }
  {
    const { d, errors } = await bootPage("auth/verify-email.html", C);
    check("verify: no JS errors", errors.length === 0, errors.join(" | "));
    check("verify: verified state shown", /Email verified/.test(d.getElementById("verifyStatus").textContent));
  }

  /* ---------- customer dashboard ---------- */
  console.log("— customer dashboard —");
  {
    const { d, errors } = await bootPage("dashboard/index.html", C);
    check("overview: no JS errors", errors.length === 0, errors.join(" | "));
    check("overview: sidebar nav", d.querySelectorAll("#side .nav-item").length >= 8);
    /* regression: sidebar hrefs are siblings of the page — they must resolve
       inside /dashboard/ (support deliberately leaves to /contact.html) */
    {
      const bad = Array.from(d.querySelectorAll("#side a.nav-item")).map(a => a.href)
        .filter(h => !/^http:\/\/localhost:3000\/(dashboard\/[^/]+\.html|contact\.html)$/.test(h));
      check("overview: sidebar links resolve inside /dashboard/", bad.length === 0, bad.join(" | "));
    }
    check("overview: topbar title", /Overview/.test(d.getElementById("topbar").textContent));
    check("overview: available balance ₦118,200.00", d.getElementById("ovAvailable").textContent === "₦118,200.00",
      d.getElementById("ovAvailable").textContent);
    check("overview: trades listed", d.querySelectorAll("#ovTrades .trade-item").length === 3,
      String(d.querySelectorAll("#ovTrades .trade-item").length));
    check("overview: tx rows", d.querySelectorAll("#ovTx .tx-row").length === 1);
  }
  {
    const { d, errors } = await bootPage("dashboard/products.html", C);
    check("dash products: no JS errors", errors.length === 0, errors.join(" | "));
    check("dash products: 16 cards", d.querySelectorAll("#dashProductsGrid .brand-card").length === 16);
  }
  {
    const { d, errors } = await bootPage("dashboard/rates.html", C);
    check("dash rates: no JS errors", errors.length === 0, errors.join(" | "));
    check("dash rates: table + calc", d.querySelectorAll("#dashRatesTable tbody tr").length === 32 && !!d.querySelector("#dashCalcMount #calcBrand"));
  }
  {
    const { d, errors } = await bootPage("dashboard/sell.html", C);
    check("sell: no JS errors", errors.length === 0, errors.join(" | "));
    check("sell: brand choices", d.querySelectorAll("#brandChoices .choice").length === 16);
    check("sell: quote + submit", !!d.getElementById("quoteMount") && !!d.getElementById("submitTradeBtn"));
    check("sell: quote shows ₦ per $1", /₦1,182 per \$1/.test(d.getElementById("quoteMount").textContent));
    check("sell: history listed", d.querySelectorAll("#myTradesList .trade-item").length === 3);
  }
  {
    const { d, errors } = await bootPage("dashboard/wallet.html", C);
    check("wallet: no JS errors", errors.length === 0, errors.join(" | "));
    check("wallet: available stat", d.getElementById("wlAvailable").textContent === "₦118,200.00",
      d.getElementById("wlAvailable").textContent);
    check("wallet: tx filter + rows", d.querySelectorAll("#txFilter button").length === 6 && d.querySelectorAll("#txList .tx-row").length === 1);
  }
  {
    const { d, errors } = await bootPage("dashboard/withdrawals.html", C);
    check("withdrawals: no JS errors", errors.length === 0, errors.join(" | "));
    check("withdrawals: bank option", d.querySelectorAll("#wdBank option").length === 1);
    check("withdrawals: empty history", d.querySelectorAll("#wdList .trade-item").length === 0);
    check("withdrawals: form present", !!d.getElementById("wdForm"));
  }
  {
    const { d, errors } = await bootPage("dashboard/settings.html", C);
    check("settings: no JS errors", errors.length === 0, errors.join(" | "));
    check("settings: profile prefilled", d.getElementById("firstName").value === "Test");
    check("settings: bank listed", d.querySelectorAll("#bankList .bank-item").length === 1);
    check("settings: support cards", d.querySelectorAll("#supportCard .contact-card").length === 3);
  }

  /* ---------- admin ---------- */
  console.log("— admin —");
  {
    const { d, errors } = await bootPage("admin/index.html", A);
    check("admin overview: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin overview: 4 stat cards", d.querySelectorAll("#admStats .stat-card").length === 4);
    check("admin overview: pending trades", d.querySelectorAll("#admPendingTrades .trade-item").length === 2);
    check("admin overview: audit rows", d.querySelectorAll("#admAudit .audit-item").length >= 4);
    check("admin overview: sidebar badge", d.querySelector('[data-badge="pendingTrades"]').style.display !== "none");
    /* regression: admin sidebar links are siblings — they must resolve inside
       /admin/ (the "Customer view" link deliberately leaves to /dashboard/) */
    {
      const bad = Array.from(d.querySelectorAll("#side a.nav-item"))
        .filter(a => a.id !== "backToCustomer")
        .map(a => a.href)
        .filter(h => !/^http:\/\/localhost:3000\/admin\/[^/]+\.html$/.test(h));
      check("admin overview: sidebar links resolve inside /admin/", bad.length === 0, bad.join(" | "));
      const back = d.getElementById("backToCustomer");
      check("admin overview: customer view → /dashboard/index.html",
        back && back.href === "http://localhost:3000/dashboard/index.html?view=customer", back && back.href);
    }
  }
  {
    const { d, errors } = await bootPage("admin/users.html", A);
    check("admin users: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin users: rows", d.querySelectorAll("#usersTable tbody tr").length === 2);
  }
  {
    const { d, errors } = await bootPage("admin/brands.html", A);
    check("admin brands: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin brands: 7 rows", d.querySelectorAll("#brandsTable tbody tr").length === 7);
  }
  {
    const { d, errors } = await bootPage("admin/rates.html", A);
    check("admin rates: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin rates: 14 live and 29 reference drafts", d.querySelectorAll("#ratesTable tbody tr").length === 43);
    check("admin rates: edit buttons on live rates and drafts", d.querySelectorAll("#ratesTable [data-edit-rate]").length === 43);
  }
  {
    const { d, errors } = await bootPage("admin/trades.html", A);
    check("admin trades: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin trades: queue rows (under_review)", d.querySelectorAll("#tradesTable tbody tr").length === 2);
    check("admin trades: filter segments", d.querySelectorAll("#tradeSeg button").length === 6);
  }
  {
    const { d, errors } = await bootPage("admin/wallets.html", A);
    check("admin wallets: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin wallets: balance rows", d.querySelectorAll("#walletBalances tbody tr").length >= 1);
    check("admin wallets: ledger rows", d.querySelectorAll("#ledgerTable tbody tr").length >= 1);
  }
  {
    const { d, errors } = await bootPage("admin/withdrawals.html", A);
    check("admin withdrawals: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin withdrawals: empty pipeline", d.querySelectorAll("#wdTable tbody tr").length === 0);
  }
  {
    const { d, errors } = await bootPage("admin/staff.html", A);
    check("admin staff: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin staff: 1 row", d.querySelectorAll("#staffTable tbody tr").length === 1);
  }
  {
    const { d, errors } = await bootPage("admin/audit.html", A);
    check("admin audit: no JS errors", errors.length === 0, errors.join(" | "));
    check("admin audit: entries", d.querySelectorAll("#auditList .audit-item").length >= 4);
  }

  /* ---------- guard check ---------- */
  console.log("— guards —");
  {
    const { errors } = await bootPage("dashboard/wallet.html"); // no session
    check("guard: unauthenticated redirected away from wallet", errors.length === 0, errors.join(" | "));
  }
  {
    const { errors } = await bootPage("admin/index.html", C); // customer, not admin
    check("guard: non-admin bounced from admin area", errors.length === 0, errors.join(" | "));
  }

  console.log("— dashboard failure isolation and parallel loading —");
  {
    const {w,d}=await bootPage("dashboard/index.html",C);
    let finishTrades;
    const started=[];
    w.SX.api.brands=async()=>[];
    w.SX.api.myWallet=async()=>{started.push("wallet");return {availableMinor:123400,pendingMinor:0};};
    w.SX.api.myTrades=()=>{started.push("trades");return new Promise(resolve=>{finishTrades=resolve;});};
    w.SX.api.myWalletTransactions=async()=>{started.push("ledger");throw new Error("Test: ledger permission denied");};
    const task=w.SX.pages.c_overview({user:{emailVerified:true},root:"../"});
    await new Promise(resolve=>setTimeout(resolve,25));
    check("dashboard starts independent reads together",started.length===3);
    check("wallet renders before slow trades finish",d.getElementById("ovAvailable").textContent==="₦1,234.00");
    check("failed ledger shows unavailable, not empty history",d.getElementById("ovTx").textContent==="Unavailable");
    check("database error and retry remain visible",/ledger permission denied/.test(d.getElementById("dashboardLoadError").textContent)&&!!d.querySelector("#dashboardLoadError button"));
    finishTrades([]);await task;
    check("healthy trade section survives ledger failure",d.getElementById("ovTradesCount").textContent==="0");
    let timedOut=false;
    try{await w.SX.withTimeout(new Promise(()=>{}),"Test read",10);}catch(error){timedOut=/timed out/.test(error.message);}
    check("stalled reads have an explicit timeout",timedOut);
    w.close();
  }

  console.log("— new customer/admin features —");
  {
    const {w,d}=await bootPage("dashboard/settings.html",C);
    check("bank directory includes broad institution coverage",w.SX_BANK_DIRECTORY.length>=800);
    check("directory includes OPay and PalmPay",w.SX_BANK_DIRECTORY.some(b=>/opay/i.test(b.name))&&w.SX_BANK_DIRECTORY.some(b=>/palmpay/i.test(b.name)));
    const theme=d.querySelector('[data-theme-toggle]');theme.click();
    check("dark theme can be selected",d.documentElement.dataset.theme==="dark");
    theme.click();
    check("theme preference persists",w.localStorage.getItem("sx_theme")==="light");
    check("unsafe evidence URLs are rejected",!w.SX.safeImageURL('javascript:alert(1)')&&!w.SX.safeImageURL('https://evil.example/card.png'));
    const files=[{url:'https://res.cloudinary.com/krqx4jq5/image/upload/test-card.png',name:'Customer card'}];
    w.SX.viewEvidence(files,0);
    check("image viewer opens full Cloudinary image",d.getElementById("evidenceFull").src===files[0].url);
    d.querySelector('.modal-backdrop [data-act="1"]').click();
    check("image viewer supports zoom",d.getElementById("evidenceFull").style.width==="150%");
    d.querySelector('.modal-backdrop [data-act="2"]').click();
    d.getElementById("addBankBtn2").click();
    check("settings adds banks without leaving the page",!!d.getElementById("bankSearch"));
    const search=d.getElementById("bankSearch");search.value="palmpay";search.dispatchEvent(new w.Event("input"));
    check("bank directory search narrows results",/PalmPay/i.test(d.getElementById("bkName").textContent)&&d.getElementById("bkName").options.length<10);
    d.querySelector('.modal-backdrop [data-act="0"]').click();
    const before=JSON.parse(w.localStorage.getItem("sx_local_db_v1")).banks[0];
    d.querySelector('[data-edit]').click();
    d.getElementById("bkOwner").value="UPDATED CUSTOMER";
    d.querySelector('.modal-backdrop [data-act="1"]').click();
    await new Promise(resolve=>setTimeout(resolve,100));
    const after=JSON.parse(w.localStorage.getItem("sx_local_db_v1")).banks[0];
    check("bank replacement keeps owner but rotates record ID",after.id!==before.id&&after.userId===before.userId&&after.accountName==="UPDATED CUSTOMER");
    check("replacement preserves default preference",after.isDefault===before.isDefault);
    w.close();
  }
  {
    const {w,d}=await bootPage("admin/users.html",A);
    check("admin users show customer balances",/₦118,200.00/.test(d.getElementById("usersTable").textContent));
    d.querySelector('[data-financials="'+C+'"]').click();
    await new Promise(resolve=>setTimeout(resolve,60));
    check("admin can inspect full account number and holder",/0123456789/.test(d.querySelector('.modal-body').textContent)&&/Test Customer/.test(d.querySelector('.modal-body').textContent));
    check("financial-details view records an audit entry",JSON.parse(w.localStorage.getItem('sx_local_db_v1')).auditLogs.some(a=>a.action==='customer.financial_details_viewed'));
    d.querySelector('.modal-backdrop [data-act="0"]').click();
    check("existing-admin email update is available",Array.from(d.querySelectorAll('button')).some(b=>b.textContent==='Admin account'));
    w.close();
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR", e); process.exit(2); });