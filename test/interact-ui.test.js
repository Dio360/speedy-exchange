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

(async () => {
  FIX = await buildSetup();

  console.log("— customer: sell a card through the UI —");
  const sell = await bootPage("dashboard/sell.html", FIX.custUid);
  {
    const { w, d } = sell;
    check("sell: booted clean", sell.errors.length === 0, sell.errors.join(" | "));
    const quote0 = d.getElementById("quoteMount").textContent;
    check("sell: default quote shows ₦1,182 per $1", /₦1,182 per \$1/.test(quote0), quote0.slice(0, 120));
    const denom = d.getElementById("denom");
    denom.value = "100";
    denom.dispatchEvent(new w.Event("input", { bubbles: true }));
    await wait(350);
    const quote = d.getElementById("quoteMount").textContent;
    check("sell: quote shows ₦118,200.00 ($100 × ₦1,182)", quote.includes("₦118,200.00"), quote.slice(0, 160));
    d.getElementById("giftCardCode").value="UI-TEST-NONREDEEMABLE";
    d.getElementById("confirmOwn").checked = true;
    d.getElementById("submitTradeBtn").click();
    await wait(700);
    const modal = d.querySelector(".modal-backdrop");
    check("sell: confirmation modal shown", !!modal && /Trade submitted/.test(modal.textContent));
    const refMatch = modal && modal.textContent.match(/SX-\d{4}-[A-Z0-9]{5}/);
    check("sell: reference generated", !!refMatch, refMatch && refMatch[0]);
    if (refMatch) {
      const list = d.getElementById("myTradesList").textContent;
      check("sell: new trade at top of history", list.slice(0, 200).includes(refMatch[0]));
      check("sell: history shows Under review", /Under review/.test(d.getElementById("myTradesList").textContent));
    }
    const done = d.querySelector('.modal-backdrop [data-act="1"]');
    if (done) done.click();
    await wait(200);
    check("sell: no JS errors after submit", sell.errors.length === 0, sell.errors.join(" | "));
  }

  console.log("— customer: withdrawal email-code UI (test-only email adapter) —");
  const wd = await bootPage("dashboard/withdrawals.html", FIX.custUid);
  let dbAfterOtp = null;
  {
    const { w, d } = wd;
    check("withdrawals: booted clean", wd.errors.length === 0, wd.errors.join(" | "));
    // UI orchestration only: no real emails or server credentials in tests.
    w.SX.api.requestWithdrawalCode = async () => ({challengeId:"test-challenge",resendAfter:60});
    w.SX.api.verifyWithdrawalCode = async p => { if(p.code!=="123456") throw new Error("Incorrect code"); return {proofId:"test-proof"}; };
    const create = w.SX.api.createWithdrawal;
    w.SX.api.createWithdrawal = async payload => {
      const row = await create(payload);
      return w.SX.api.verifyWithdrawalOtp({ withdrawalId: row.id, code: row.otp.code });
    };
    const amt = d.getElementById("wdAmount");
    amt.value = "5,000";
    amt.dispatchEvent(new w.Event("input", { bubbles: true }));
    const before = JSON.parse(w.localStorage.getItem("sx_local_db_v1")).withdrawals.length;
    d.getElementById("wdForm").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
    await wait(400);
    const modal = d.querySelector(".modal-backdrop");
    check("withdrawals: email confirmation shown", !!modal && /Verify withdrawal email/.test(modal.textContent));
    check("withdrawals: no displayed OTP", !d.getElementById("otpInput") && !/code is/.test(modal.textContent));
    check("withdrawals: request waits for identity", JSON.parse(w.localStorage.getItem("sx_local_db_v1")).withdrawals.length === before);
    d.getElementById("withdrawalCode").value = "000000";
    d.querySelector('.modal-backdrop [data-act="2"]').click();
    await wait(300);
    check("withdrawals: wrong code keeps modal open", !!d.querySelector(".modal-backdrop") && /Incorrect code/.test(d.getElementById("toast-root").textContent));
    d.getElementById("withdrawalCode").value = "123456";
    d.querySelector('.modal-backdrop [data-act="2"]').click();
    await wait(700);
    check("withdrawals: modal closes after verification", !d.querySelector(".modal-backdrop"));
    check("withdrawals: now pending approval", /Pending approval/.test(d.getElementById("wdList").textContent));
    dbAfterOtp = w.localStorage.getItem("sx_local_db_v1");
    check("withdrawals: no JS errors", wd.errors.length === 0, wd.errors.join(" | "));
  }

  console.log("— admin: approve a trade from the queue —");
  {
    const admin = await bootPage("admin/trades.html", FIX.adminUid);
    const { w, d } = admin;
    check("admin trades: booted clean", admin.errors.length === 0, admin.errors.join(" | "));
    const rows = d.querySelectorAll("#tradesTable tbody tr");
    check("admin trades: 2 queued", rows.length === 2, String(rows.length));
    rows[0].click();
    await wait(300);
    const drawer = d.getElementById("drw");
    check("admin trades: drawer opened", !!drawer);
    check("admin trades: evidence + timeline rendered", /Evidence/.test(drawer.textContent) && /Timeline/.test(drawer.textContent));
    check("admin trades: card value in USD", /\$\d+/.test(drawer.textContent));
    drawer.querySelector('[data-d="approve"]').click();
    await wait(300);
    const modal = d.querySelector(".modal-backdrop");
    check("admin trades: approve modal", !!modal && /Approve & credit/.test(modal.textContent));
    check("admin trades: amount prefilled", modal.querySelector("#apAmount").value.length > 0, modal.querySelector("#apAmount").value);
    modal.querySelector('[data-act="1"]').click();
    await wait(800);
    check("admin trades: drawer closed after decision", !d.getElementById("drw"));
    check("admin trades: queue now has 1", d.querySelectorAll("#tradesTable tbody tr").length === 1);
    check("admin trades: credited toast", /credited/i.test(d.getElementById("toast-root").textContent));
    check("admin trades: no JS errors", admin.errors.length === 0, admin.errors.join(" | "));
  }

  console.log("— admin: approve + pay a reserved withdrawal —");
  {
    const admin = await bootPage("admin/withdrawals.html", FIX.adminUid, dbAfterOtp);
    const { w, d } = admin;
    check("admin withdrawals: booted clean", admin.errors.length === 0, admin.errors.join(" | "));
    const rows = d.querySelectorAll("#wdTable tbody tr");
    check("admin withdrawals: 1 pending row", rows.length === 1, String(rows.length));
    const pendingRow = Array.from(rows).find((r) => /Pending approval/.test(r.textContent));
    check("admin withdrawals: pending row found", !!pendingRow);
    pendingRow.querySelector("[data-wd-approve]").click();
    await wait(600);
    check("admin withdrawals: approved → processing", /Processing/.test(d.getElementById("wdTable").textContent));
    const paidRow = Array.from(d.querySelectorAll("#wdTable tbody tr")).find((r) => /Processing/.test(r.textContent));
    paidRow.querySelector("[data-wd-paid]").click();
    await wait(600);
    check("admin withdrawals: transfer reference required", !!d.getElementById("payoutReference"));
    d.getElementById("payoutReference").value = "BANK-TEST-REFERENCE";
    d.querySelector('.modal-backdrop [data-act="1"]').click();
    await wait(600);
    const finalText = d.getElementById("wdTable").textContent;
    check("admin withdrawals: marked successful", /Successful/.test(finalText));
    const dbJson = JSON.parse(w.localStorage.getItem("sx_local_db_v1"));
    const wallet = dbJson.wallets.find((x) => x.userId === FIX.custUid);
    check("admin withdrawals: pending cleared, available = ₦113,200.00",
      wallet.pendingMinor === 0 && wallet.availableMinor === 11320000,
      wallet.availableMinor + "/" + wallet.pendingMinor);
    check("admin withdrawals: no JS errors", admin.errors.length === 0, admin.errors.join(" | "));
  }

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR", e); process.exit(2); });