/* Shared fixture builder for the UI test harnesses.
   Runs public/js/local-store.js in a bare node stub and drives the
   public API to produce a realistic database snapshot:
     · admin  — first registered account (Super Admin)
     · cust   — second registered account (customer)
     · t1     — itunes $100 e-code, approved & credited (₦118,200.00)
     · t2/t3  — steam $50 + google play $25, still under review
     · bank   — one verified bank account on the customer
   Returns { db (JSON string), adminUid, custUid }. */
const fs = require("fs");
const path = require("path");

function buildSetup() {
  const store = {};
  const sandbox = {
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    }
  };
  sandbox.window = sandbox;
  // eslint-disable-next-line no-new-func
  const fn = new Function("window", "localStorage",
    fs.readFileSync(path.join(__dirname, "..", "public", "js", "local-store.js"), "utf8"));
  fn(sandbox, sandbox.localStorage);
  const L = sandbox.SXLocal;

  return (async () => {
    const admin = await L.register({ firstName: "Admin", lastName: "One", email: "admin@speedyexchange.ng", phone: "+2348000000001", password: "password1" });
    const cust = await L.register({ firstName: "Test", lastName: "Customer", email: "tunde@example.com", phone: "+2348000000002", password: "password2" });
    const rates = await L.rates();
    const it = rates.find((r) => r.brandId === "itunes" && r.cardType === "e-code");
    const st = rates.find((r) => r.brandId === "steam" && r.cardType === "e-code");
    const gp = rates.find((r) => r.brandId === "googleplay" && r.cardType === "e-code");

    const t1 = await L.submitTrade({ giftCardCode:"TEST-ONLY-NONREDEEMABLE", brandId: "itunes", rateId: it.id, denominationUsd: 100, notes: "fixture" });
    await L.submitTrade({ giftCardCode:"TEST-ONLY-NONREDEEMABLE", brandId: "steam", rateId: st.id, denominationUsd: 50, notes: "fixture" });
    await L.submitTrade({ giftCardCode:"TEST-ONLY-NONREDEEMABLE", brandId: "googleplay", rateId: gp.id, denominationUsd: 25, notes: "fixture" });

    await L.login(admin.email, "password1");
    await L.decideTrade(t1.id, "approve", { amountMinor: 100 * it.nairaPerUnit * 100, note: "ok" });

    await L.login(cust.email, "password2");
    await L.addBankAccount({ bankName: "Guaranty Trust Bank", bankCode: "058", accountNumber: "0123456789", accountName: "Test Customer" });

    const db = store["sx_local_db_v1"];
    if (!db) throw new Error("fixture: db not persisted");
    const parsed = JSON.parse(db);
    return { db, adminUid: admin.uid, custUid: cust.uid, parsed };
  })();
}

module.exports = { buildSetup };