/* Runtime contract test of the browser-local backend
   (node test/local-flow.test.js). Covers auth bootstrap, catalog,
   trades, idempotent crediting, OTP-gated withdrawals, the payout
   pipeline, rate versioning, adjustments, staff roles and audit. */
const fs = require("fs");
const path = require("path");

const store = {};
global.window = {};
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
eval(fs.readFileSync(path.join(__dirname, "..", "public", "js", "local-store.js"), "utf8"));
const D = global.window.SXLocal;

let pass = 0, failCount = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { failCount++; console.log("  ✗ " + name + (extra ? " — " + extra : "")); }
}
async function expectThrow(name, fn) {
  try { await fn(); check(name, false, "did not throw"); }
  catch (e) { check(name, true); }
}

(async () => {
  console.log("— fresh store: catalog only, no accounts —");
  check("no session on a fresh browser", (await D.current()) === null);
  const brands = await D.brands();
  check("7 active brands seeded as catalog", brands.length === 7, String(brands.length));
  const rates = await D.rates();
  check("14 rates (7 brands × 2 types)", rates.length === 14, String(rates.length));
  const it = rates.find((r) => r.brandId === "itunes" && r.cardType === "e-code");
  check("itunes e-code rate ₦1,182 per $1", it.nairaPerUnit === 1182, String(it.nairaPerUnit));
  const stRate = rates.find((r) => r.brandId === "steam" && r.cardType === "e-code");
  check("steam e-code rate ₦1,140 per $1", stRate.nairaPerUnit === 1140, String(stRate.nairaPerUnit));

  console.log("— registration bootstrap —");
  await expectThrow("short password rejected", () =>
    D.register({ firstName: "A", lastName: "B", email: "a@b.co", phone: "+2348000000000", password: "short" }));
  const admin = await D.register({ firstName: "Admin", lastName: "One", email: "admin@speedyexchange.ng", phone: "+2348000000001", password: "password1" });
  check("first account bootstraps as Super Admin", admin.role === "super_admin" && admin.isAdmin);
  check("first account is auto-verified locally", admin.emailVerified === true);
  await expectThrow("duplicate email rejected", () =>
    D.register({ firstName: "X", lastName: "Y", email: "admin@speedyexchange.ng", phone: "+2348000000009", password: "password1" }));
  const cust = await D.register({ firstName: "Test", lastName: "Customer", email: "tunde@example.com", phone: "+2348000000002", password: "password2" });
  check("second account is a plain customer", !cust.isAdmin && cust.role === null);
  await expectThrow("wrong password rejected", () => D.login("tunde@example.com", "nope"));
  const cu = await D.login("tunde@example.com", "password2");
  check("login works", cu.email === "tunde@example.com");

  console.log("— trade submission (USD face, ₦ per $1 rate) —");
  const t = await D.submitTrade({ giftCardCode:"TEST-ONLY-NONREDEEMABLE",
    brandId: "itunes", rateId: it.id, denominationUsd: 100,
    evidence: [{ name: "card.jpg", size: 1234, type: "image/jpeg" }], notes: "contract test"
  });
  check("trade under_review", t.status === "under_review");
  check("estimate = $100 × ₦1,182 = ₦118,200.00", t.estimatedPayoutMinor === 11820000, String(t.estimatedPayoutMinor));
  check("reference generated", /^SX-\d{4}-[A-Z0-9]{5}$/.test(t.reference), t.reference);
  await expectThrow("card value below minimum rejected", () =>
    D.submitTrade({ giftCardCode:"TEST-ONLY-NONREDEEMABLE", brandId: "itunes", rateId: it.id, denominationUsd: 5 }));
  await expectThrow("rate/brand mismatch rejected", () =>
    D.submitTrade({ giftCardCode:"TEST-ONLY-NONREDEEMABLE", brandId: "itunes", rateId: stRate.id, denominationUsd: 100 }));

  console.log("— cancellation + review permissions —");
  const t2 = await D.submitTrade({ giftCardCode:"TEST-ONLY-NONREDEEMABLE", brandId: "steam", rateId: stRate.id, denominationUsd: 50 });
  await D.cancelTrade(t2.id);
  check("customer can cancel an unreviewed trade", (await D.getTrade(t2.id)).status === "cancelled");
  await expectThrow("cancelled trade cannot be approved", () => D.decideTrade(t2.id, "approve", {}));
  await expectThrow("customer cannot review trades", () => D.decideTrade(t.id, "approve", {}));

  console.log("— idempotent approval (admin) —");
  await D.login("admin@speedyexchange.ng", "password1");
  await D.decideTrade(t.id, "approve", { amountMinor: 11820000, note: "ok" });
  await D.decideTrade(t.id, "approve", { amountMinor: 11820000, note: "retry" }); // no-op
  await D.login("tunde@example.com", "password2");
  const w1 = await D.myWallet();
  check("wallet credited exactly once", w1.availableMinor === 11820000 && w1.pendingMinor === 0, String(w1.availableMinor));
  const w1Avail = w1.availableMinor;
  const txs = await D.myWalletTransactions();
  check("single ledger credit row", txs.filter((x) => x.idempotencyKey === "trade-credit-" + t.id).length === 1);

  console.log("— withdrawal with OTP —");
  const bank = await D.addBankAccount({ bankName: "Guaranty Trust Bank", bankCode: "058", accountNumber: "0123456789", accountName: "Test Customer" });
  check("bank account added verified", bank.verificationState === "verified" && bank.isDefault === true);
  await expectThrow("over-balance withdrawal blocked", () =>
    D.createWithdrawal({ bankAccountId: bank.id, amountMinor: w1Avail + 1 }));
  await expectThrow("below-minimum withdrawal blocked", () =>
    D.createWithdrawal({ bankAccountId: bank.id, amountMinor: 50000 }));
  const wd = await D.createWithdrawal({ bankAccountId: bank.id, amountMinor: 500000 });
  check("withdrawal pending_verification", wd.status === "pending_verification");
  const wRes = await D.myWallet();
  check("funds reserved (available down, pending up)",
    wRes.availableMinor === w1Avail - 500000 && wRes.pendingMinor === 500000,
    wRes.availableMinor + "/" + wRes.pendingMinor);
  await expectThrow("wrong OTP rejected", () =>
    D.verifyWithdrawalOtp({ withdrawalId: wd.id, code: wd.otp.code === "000000" ? "111111" : "000000" }));
  const wdV = await D.verifyWithdrawalOtp({ withdrawalId: wd.id, code: wd.otp.code });
  check("OTP verified → pending_approval", wdV.status === "pending_approval");
  await expectThrow("OTP is single-use", () =>
    D.verifyWithdrawalOtp({ withdrawalId: wd.id, code: wdV.otp && wdV.otp.code ? wdV.otp.code : "123456" }));

  console.log("— payout pipeline —");
  await D.login("admin@speedyexchange.ng", "password1");
  await expectThrow("cannot mark paid before approval", () => D.decideWithdrawal(wd.id, "paid", {}));
  await D.decideWithdrawal(wd.id, "approve");
  let wdS = (await D.allWithdrawals({})).find((x) => x.id === wd.id);
  check("approved → processing", wdS.status === "processing");
  await D.decideWithdrawal(wd.id, "paid", { note: "NIBSS" });
  wdS = (await D.allWithdrawals({})).find((x) => x.id === wd.id);
  check("paid → successful", wdS.status === "successful" && wdS.processedAt > 0);
  const allTx = await D.allWalletTransactions({});
  check("payout ledger row exists", allTx.some((x) => x.idempotencyKey === "wd-payout-" + wd.id));
  check("release key absent on success", !allTx.some((x) => x.idempotencyKey === "wd-release-" + wd.id));

  console.log("— failure path releases funds —");
  await D.login("tunde@example.com", "password2");
  const wd2 = await D.createWithdrawal({ bankAccountId: bank.id, amountMinor: 100000 });
  await D.verifyWithdrawalOtp({ withdrawalId: wd2.id, code: wd2.otp.code });
  await D.login("admin@speedyexchange.ng", "password1");
  await D.decideWithdrawal(wd2.id, "approve");
  await D.decideWithdrawal(wd2.id, "failed", { note: "provider error" });
  await D.login("tunde@example.com", "password2");
  const wRel = await D.myWallet();
  check("failed payout released funds", wRel.pendingMinor === 0 && wRel.availableMinor === w1Avail - 500000,
    wRel.availableMinor + "/" + wRel.pendingMinor);
  check("compensating release row", (await D.myWalletTransactions()).some((x) => x.idempotencyKey === "wd-release-" + wd2.id));

  console.log("— rate versioning —");
  await D.login("admin@speedyexchange.ng", "password1");
  await D.createRate({ brandId: "steam", cardType: "e-code", nairaPerUnit: 1150, minUsd: 10, maxUsd: 500 });
  const after = (await D.allRates()).filter((r) => r.brandId === "steam" && r.cardType === "e-code" && r.isActive);
  check("new rate version active, old archived", after.length === 1 && after[0].nairaPerUnit === 1150, JSON.stringify(after.map((r) => r.nairaPerUnit)));
  await D.setRateActive(after[0].id, false);
  const none = (await D.allRates()).filter((r) => r.brandId === "steam" && r.cardType === "e-code" && r.isActive);
  check("deactivate works", none.length === 0);
  await D.setRateActive(after[0].id, true);
  await expectThrow("adjustment requires a reason", () =>
    D.adjustWallet({ userId: cust.uid, direction: "credit", amountMinor: 100000 }));
  await expectThrow("debit beyond balance blocked", () =>
    D.adjustWallet({ userId: cust.uid, direction: "debit", amountMinor: 99999999999, reason: "oops" }));
  await D.adjustWallet({ userId: cust.uid, direction: "credit", amountMinor: 100000, reason: "goodwill" });
  check("credit adjustment applied", (await D.allWalletTransactions({})).some((x) => /goodwill/.test(x.reason || x.description || "")));

  console.log("— staff & roles —");
  await D.login("tunde@example.com", "password2");
  await expectThrow("customer cannot invite staff", () => D.inviteStaff({ email: "x@y.z", role: "finance_officer" }));
  await D.login("admin@speedyexchange.ng", "password1");
  let fin = await D.inviteStaff({ email: "finance@speedyexchange.ng", role: "finance_officer", name: "Fina Offi" });
  check("staff invite creates an invited account", fin.status === "invited" && fin.role === "finance_officer");
  check("staff list has 2 roles", (await D.staff()).length === 2);
  await expectThrow("cannot create a second super admin",()=>D.setStaffRole(fin.uid,"super_admin"));
  fin=await D.register({firstName:'Fina',lastName:'Offi',email:'finance@speedyexchange.ng',password:'password3'});
  check('invited registrant receives assigned role',fin.role==='finance_officer');
  await D.login('admin@speedyexchange.ng','password1');
  await D.setStaffRole(fin.uid,"operations_manager");
  check("non-admin staff role change applies",(await D.staff()).find(s=>s.uid===fin.uid).role==="operations_manager");
  await D.setUserStatus(cust.uid, "suspended");
  await expectThrow("suspended customer cannot log in", () => D.login("tunde@example.com", "password2"));
  await D.setUserStatus(cust.uid, "active");
  await expectThrow("cannot suspend yourself", () => D.setUserStatus(admin.uid, "suspended"));

  console.log("— stats + audit —");
  const stats = await D.stats();
  check("stats: 1 customer", stats.customers === 1, String(stats.customers));
  check("stats: liabilities > 0", stats.walletLiabilitiesMinor > 0);
  const aud = await D.auditLogs({});
  check("audit recorded approval", aud.some((l) => l.action === "trade.approved"));
  check("audit recorded payout", aud.some((l) => l.action === "withdrawal.paid"));
  check("audit recorded rate creation", aud.some((l) => l.action === "rate.created"));
  check("audit recorded adjustment", aud.some((l) => l.action === "wallet.adjusted" && /goodwill/.test(l.summary)));

  console.log("— reset —");
  D._reset();
  check("reset clears the session", (await D.current()) === null);
  check("reset keeps the catalog", (await D.brands()).length === 7);

  console.log("\n" + pass + " passed, " + failCount + " failed");
  process.exit(failCount ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR", e); process.exit(2); });