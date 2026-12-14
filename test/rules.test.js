/* Behavioral test suite for SpeedyExchange firestore.rules.
   Runs against the local Firestore emulator (demo-sx-test) using
   @firebase/rules-unit-testing. Every money-critical invariant is
   asserted: wallet conservation, pinned rates, append-only ledger,
   state machines, recent authentication, roles, bootstrap, invites. */
const fs = require("fs");
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const { doc, setDoc, updateDoc, getDoc, getDocs, collection, query, writeBatch } = require("firebase/firestore");

const RULES = fs.readFileSync(require("path").join(__dirname, "../firestore.rules"), "utf8");
const HASH64 = "a3f5b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f70819293a4b5c6d7e8f90123";

let pass = 0, fail = 0;
async function ok(name, p) {
  try { await p; pass++; console.log("  \u2713 " + name); }
  catch (e) { fail++; console.log("  \u2717 " + name + " — was DENIED: " + String(e.message || e).split("\n")[0]); }
}
async function nope(name, p) {
  try { await p; fail++; console.log("  \u2717 " + name + " — SHOULD HAVE BEEN DENIED"); }
  catch (e) { pass++; console.log("  \u2713 " + name); }
}

(async () => {
  const env = await initializeTestEnvironment({
    projectId: "demo-sx-test",
    firestore: { rules: RULES, host: "127.0.0.1", port: 8080 },
  });
  console.log("rules compiled + pushed to emulator");

  const now = Date.now();
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users", "admin"), { firstName: "Adm", lastName: "In", email: "admin@x.com", phone: "", status: "active", role: "super_admin", createdAt: now, updatedAt: now });
    await setDoc(doc(db, "users", "cust"), { firstName: "Cus", lastName: "Tom", email: "cust@x.com", phone: "", status: "active", role: null, createdAt: now, updatedAt: now });
    await setDoc(doc(db, "users", "u4"), { firstName: "Fin", lastName: "Off", email: "fin@x.com", phone: "", status: "active", role: "finance_officer", createdAt: now, updatedAt: now });
    await setDoc(doc(db, "meta", "bootstrap"), { uid: "admin", email: "admin@x.com", createdAt: now });
    await setDoc(doc(db, "wallets", "cust"), { userId: "cust", currency: "NGN", availableMinor: 500000, pendingMinor: 0, updatedAt: now });
    await setDoc(doc(db, "giftCardBrands", "itunes"), { name: "App Store & iTunes", isActive: true, cardBg: "#111", cardText: "#fff", glyph: "iT", regions: "US" });
    await setDoc(doc(db, "giftCardRates", "rt_itunes_ec"), { brandId: "itunes", cardType: "e-code", country: "US", faceCurrency: "USD", payoutCurrency: "NGN", nairaPerUnit: 1182, minUsd: 10, maxUsd: 500, isActive: true, effectiveFrom: now, createdBy: "catalog", version: 1 });
    await setDoc(doc(db, "bankAccounts", "bank1"), { userId: "cust", bankName: "GTB", bankCode: "058", accountNumber: "0123456789", accountName: "Cus Tom", verificationState: "verified", isDefault: true, createdAt: now });
    await setDoc(doc(db, "trades", "tr1"), { reference: "SX-2026-AAAAA", userId: "cust", brandId: "itunes", rateId: "rt_itunes_ec", rateSnapshot: { nairaPerUnit: 1182, cardType: "e-code", country: "US", faceCurrency: "USD" }, denominationUsd: 100, estimatedPayoutMinor: 11820000, approvedAmountMinor: null, status: "under_review", reviewedBy: null, reviewNote: "", evidence: [], notes: "", createdAt: now, updatedAt: now, history: [{ at: now, by: "cust", action: "submitted", note: "" }] });
    await setDoc(doc(db, "trades", "tr5"), { reference: "SX-2026-EEEEE", userId: "u4", brandId: "itunes", rateId: "rt_itunes_ec", rateSnapshot: { nairaPerUnit: 1182, cardType: "e-code", country: "US", faceCurrency: "USD" }, denominationUsd: 20, estimatedPayoutMinor: 2364000, approvedAmountMinor: null, status: "under_review", reviewedBy: null, reviewNote: "", evidence: [], notes: "", createdAt: now, updatedAt: now, history: [] });
    await setDoc(doc(db, "withdrawals", "wd9"), { reference: "WD-2026-99999", userId: "u4", bankAccountId: "bank1", bankName: "GTB", bankAccountNumber: "0123456789", bankAccountName:"Cus Tom", amountMinor: 100000, feeMinor: 0, netMinor: 100000, status: "pending_approval", reviewedBy: null, processedAt: null, otp: null, reviewNote: "", createdAt: now, updatedAt: now, history: [] });
  });

  const anon = env.unauthenticatedContext().firestore();
  const cust = env.authenticatedContext("cust", { email: "cust@x.com", email_verified: true, auth_time: Math.floor(Date.now() / 1000) }).firestore();
  const admin = env.authenticatedContext("admin", { email: "admin@x.com", email_verified: true }).firestore();
  const fin = env.authenticatedContext("u4", { email: "fin@x.com", email_verified: true }).firestore();

  console.log("— anonymous —");
  await ok("reads public catalog", getDoc(doc(anon, "giftCardBrands", "itunes")));
  await nope("cannot read user profiles", getDoc(doc(anon, "users", "cust")));
  await nope("cannot list trades", getDocs(query(collection(anon, "trades"))));

  console.log("— customer wallet conservation —");
  await nope("cannot self-credit", updateDoc(doc(cust, "wallets", "cust"), { availableMinor: 999999999, updatedAt: now }));
  await ok("can reserve (available → pending)", updateDoc(doc(cust, "wallets", "cust"), { availableMinor: 400000, pendingMinor: 100000, updatedAt: now }));
  await nope("cannot un-reserve back to available", updateDoc(doc(cust, "wallets", "cust"), { availableMinor: 500000, pendingMinor: 0, updatedAt: now }));

  console.log("— trade creation: verified email, pinned rate —");
  const trFields = (over) => Object.assign({
    reference: "SX-2026-TEST0", userId: "cust", brandId: "itunes", rateId: "rt_itunes_ec",
    rateSnapshot: { nairaPerUnit: 1182, cardType: "e-code", country: "US", faceCurrency: "USD" },
    denominationUsd: 50, estimatedPayoutMinor: 5910000, approvedAmountMinor: null,
    status: "under_review", reviewedBy: null, reviewNote: "", evidence: [], notes: "",
    createdAt: now, updatedAt: now, history: [{ at: now, by: "cust", action: "submitted", note: "" }]
  }, over);
  function createEcode(db,id,fields) {
    const batch=writeBatch(db);batch.set(doc(db,"trades",id),fields);
    batch.set(doc(db,"tradeSecrets",id),{userId:fields.userId,code:"TEST-NONREDEEMABLE",pin:"",createdAt:now});return batch.commit();
  }
  await nope("ecode without private code rejected",setDoc(doc(cust,"trades","missing-code"),trFields()));
  await ok("valid ecode and private code accepted atomically",createEcode(cust,"tr2",trFields()));
  await nope("tampered payout amount rejected", createEcode(cust, "tr3", trFields({ reference: "SX-2026-TEST3", estimatedPayoutMinor: 5910001 })));
  await nope("tampered rate snapshot rejected", createEcode(cust, "tr4", trFields({ reference: "SX-2026-TEST4", rateSnapshot: { nairaPerUnit: 999, cardType: "e-code", country: "US", faceCurrency: "USD" } })));
  await nope("unverified account cannot submit", setDoc(doc(env.authenticatedContext("custX", { email: "x@y.z" }).firestore(), "trades", "trX"), trFields({ userId: "custX" })));

  await ok("owner can get own private code",getDoc(doc(cust,"tradeSecrets","tr2")));
  await ok("reviewer can get private code",getDoc(doc(admin,"tradeSecrets","tr2")));
  await nope("finance cannot read another user's ecode",getDoc(doc(fin,"tradeSecrets","tr2")));
  await nope("anonymous cannot read ecode",getDoc(doc(anon,"tradeSecrets","tr2")));
  await nope("private codes cannot be bulk listed",getDocs(collection(admin,"tradeSecrets")));
  await nope("private code cannot be rewritten",updateDoc(doc(cust,"tradeSecrets","tr2"),{code:"different"}));
  await nope("redemption code cannot be stored on public trade metadata",createEcode(cust,"leaky-code",trFields({giftCardCode:"TEST-NONREDEEMABLE"})));
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),"giftCardRates","rt_itunes_ph"),{brandId:"itunes",cardType:"physical",country:"US",faceCurrency:"USD",nairaPerUnit:1182,minUsd:10,maxUsd:500,isActive:true,version:1});
  });
  const physical=trFields({rateId:"rt_itunes_ph",rateSnapshot:{nairaPerUnit:1182,cardType:"physical",country:"US",faceCurrency:"USD"}});
  await nope("physical trade requires image evidence",setDoc(doc(cust,"trades","physical-empty"),physical));
  await ok("physical trade accepts image without ecode",setDoc(doc(cust,"trades","physical-valid"),Object.assign({},physical,{evidence:[{url:"https://res.cloudinary.com/test/image/upload/card.png"}]})));
  await nope("card type cannot be forged to bypass rate requirements",setDoc(doc(cust,"trades","fake-physical"),Object.assign({},physical,{rateId:"rt_itunes_ec",evidence:[{url:"https://res.cloudinary.com/test/image/upload/card.png"}]})));

  await nope("forged country snapshot rejected",createEcode(cust,"wrong-country",trFields({rateSnapshot:{nairaPerUnit:1182,cardType:"e-code",country:"GB",faceCurrency:"USD"}})));
  await nope("forged local currency snapshot rejected",createEcode(cust,"wrong-currency",trFields({rateSnapshot:{nairaPerUnit:1182,cardType:"e-code",country:"US",faceCurrency:"GBP"}})));
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),"giftCardRates","rt_itunes_gb"),{brandId:"itunes",cardType:"e-code",country:"GB",faceCurrency:"GBP",nairaPerUnit:1600,minUsd:10,maxUsd:200,isActive:true});
  });
  await ok("GBP card uses its own country rate atomically",createEcode(cust,"gb-trade",trFields({rateId:"rt_itunes_gb",rateSnapshot:{nairaPerUnit:1600,cardType:"e-code",country:"GB",faceCurrency:"GBP"},denominationUsd:100,estimatedPayoutMinor:16000000})));

  console.log("— trade state machine —");
  await ok("owner cancels an open trade", updateDoc(doc(cust, "trades", "tr1"), { status: "cancelled", updatedAt: now }));
  await nope("cannot cancel twice", updateDoc(doc(cust, "trades", "tr1"), { status: "cancelled", updatedAt: now }));
  await nope("customer cannot approve trades", updateDoc(doc(cust, "trades", "tr2"), { status: "approved_and_credited", approvedAmountMinor: 5910000, reviewedBy: "cust", updatedAt: now }));
  await ok("admin approves & attributes decision", updateDoc(doc(admin, "trades", "tr2"), { status: "approved_and_credited", approvedAmountMinor: 5910000, reviewedBy: "admin", reviewNote: "ok", updatedAt: now }));

  console.log("— ledger: append-only, id = idempotency key —");
  await ok("admin posts the credit voucher", setDoc(doc(admin, "walletTransactions", "trade-credit-tr2"), { userId: "cust", type: "trade_credit", refId: "tr2", direction: "credit", amountMinor: 5910000, currency: "NGN", idempotencyKey: "trade-credit-tr2", description: "Trade SX-2026-TEST0 approved", status: "posted", createdAt: now }));
  await nope("mismatched doc id vs key rejected", setDoc(doc(admin, "walletTransactions", "bogus-id"), { userId: "cust", type: "trade_credit", refId: "tr2", direction: "credit", amountMinor: 1, currency: "NGN", idempotencyKey: "trade-credit-tr2", description: "x", status: "posted", createdAt: now }));
  await nope("ledger row cannot be edited", updateDoc(doc(admin, "walletTransactions", "trade-credit-tr2"), { amountMinor: 1 }));
  await nope("ledger row cannot be deleted", (async () => { const { deleteDoc } = require("firebase/firestore"); await deleteDoc(doc(admin, "walletTransactions", "trade-credit-tr2")); })());

  console.log("— staff wallet posting —");
  await ok("admin credits the wallet (trade approval)", updateDoc(doc(admin, "wallets", "cust"), { availableMinor: 6310000, updatedAt: now }));
  await ok("finance officer posts an adjustment voucher", setDoc(doc(fin, "walletTransactions", "adjust-fin1"), { userId: "cust", type: "admin_adjustment", refId: null, direction: "credit", amountMinor: 100000, currency: "NGN", idempotencyKey: "adjust-fin1", description: "Manual adjustment · goodwill", status: "posted", createdAt: now }));
  await nope("wrong direction for a voucher type rejected", setDoc(doc(admin, "walletTransactions", "bad-dir"), { userId: "cust", type: "trade_credit", refId: "x", direction: "debit", amountMinor: 1, currency: "NGN", idempotencyKey: "bad-dir", description: "x", status: "posted", createdAt: now }));

  console.log("— withdrawals: recent authentication, minimum, state machine —");
  const wdFields = (over) => Object.assign({
    reference: "WD-2026-TEST1", userId: "cust", bankAccountId: "bank1", bankName: "GTB", bankAccountNumber: "0123456789", bankAccountName:"Cus Tom",
    amountMinor: 100000, feeMinor: 0, netMinor: 100000, status: "pending_approval",
    reviewedBy: null, processedAt: null,
    otp: null, verificationId:"proof1",
    reviewNote: "", createdAt: now, updatedAt: now, history: [{ at: now, by: "cust", action: "requested", note: "" }]
  }, over);
  await nope("withdrawal without atomic reservation rejected", setDoc(doc(cust, "withdrawals", "no-reserve"), wdFields()));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(),"withdrawalVerifications","proof1"),{userId:"cust",email:"cust@x.com",amountMinor:100000,bankAccountId:"bank1",bankAccountNumber:"0123456789",bankAccountName:"Cus Tom",bankName:"GTB",expiresAt:Date.now()+300000,verifiedAt:Date.now(),consumedBy:null});
  });
  await nope("customer cannot create verification proofs",setDoc(doc(cust,"withdrawalVerifications","forged-proof"),{userId:"cust"}));
  await nope("customer cannot rewrite proof amount",updateDoc(doc(cust,"withdrawalVerifications","proof1"),{amountMinor:1}));
  const reserveBatch = writeBatch(cust);
  reserveBatch.update(doc(cust,"withdrawalVerifications","proof1"),{consumedBy:"wd1"});
  const walletNow = (await getDoc(doc(cust, "wallets", "cust"))).data();
  reserveBatch.update(doc(cust, "wallets", "cust"), { availableMinor: walletNow.availableMinor - 100000, pendingMinor: walletNow.pendingMinor + 100000, updatedAt: now });
  reserveBatch.set(doc(cust, "withdrawals", "wd1"), wdFields());
  reserveBatch.set(doc(cust, "walletTransactions", "wd-reserve-wd1"), { userId: "cust", type: "withdrawal_reserve", refId: "wd1", direction: "debit", amountMinor: 100000, currency: "NGN", idempotencyKey: "wd-reserve-wd1", description: "Withdrawal reserved", status: "posted", createdAt: now });
  await ok("valid email-proof withdrawal accepted atomically", reserveBatch.commit());
  await nope("consumed proof cannot be reset",updateDoc(doc(cust,"withdrawalVerifications","proof1"),{consumedBy:null}));
  await nope("proof cannot be consumed twice",updateDoc(doc(cust,"withdrawalVerifications","proof1"),{consumedBy:"wd-other"}));
  async function attemptProofWithdrawal(id, proofId, fields) {
    const batch=writeBatch(cust);
    const wallet=(await getDoc(doc(cust,"wallets","cust"))).data();
    batch.update(doc(cust,"wallets","cust"),{availableMinor:wallet.availableMinor-100000,pendingMinor:wallet.pendingMinor+100000,updatedAt:now});
    batch.update(doc(cust,"withdrawalVerifications",proofId),{consumedBy:id});
    batch.set(doc(cust,"withdrawals",id),wdFields(Object.assign({verificationId:proofId},fields)));
    batch.set(doc(cust,"walletTransactions","wd-reserve-"+id),{userId:"cust",type:"withdrawal_reserve",refId:id,direction:"debit",amountMinor:100000,currency:"NGN",idempotencyKey:"wd-reserve-"+id,description:"reserved",status:"posted",createdAt:now});
    return batch.commit();
  }
  for (const [id, patch] of [
    ["expired-proof",{expiresAt:now-1000}],
    ["other-user-proof",{userId:"u4"}],
    ["wrong-email-proof",{email:"other@x.com"}],
    ["wrong-amount-proof",{amountMinor:200000}],
    ["wrong-bank-proof",{bankAccountId:"bank2"}],
    ["wrong-recipient-proof",{bankAccountNumber:"9876543210"}],
    ["wrong-holder-proof",{bankAccountName:"Different holder"}]
  ]) {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(),"withdrawalVerifications",id),Object.assign({userId:"cust",email:"cust@x.com",amountMinor:100000,bankAccountId:"bank1",bankAccountNumber:"0123456789",bankAccountName:"Cus Tom",bankName:"GTB",expiresAt:now+300000,verifiedAt:now,consumedBy:null},patch));
    });
    await nope(id+" cannot authorise withdrawal",attemptProofWithdrawal("wd-"+id,id));
  }
  await nope("consumed proof cannot authorise second withdrawal",attemptProofWithdrawal("wd-replay","proof1"));
  await nope("plaintext OTP code rejected", setDoc(doc(cust, "withdrawals", "wd2"), wdFields({ reference: "WD-2026-TEST2", otp: { code: "123456", expiresAt: now + 600000, attempts: 0, maxAttempts: 3, verifiedAt: null } })));
  await nope("below-minimum withdrawal rejected", setDoc(doc(cust, "withdrawals", "wd3"), wdFields({ reference: "WD-2026-TEST3", amountMinor: 50000, netMinor: 50000 })));
  const stale = env.authenticatedContext("cust", { email: "cust@x.com", email_verified: true, auth_time: Math.floor(Date.now()/1000) - 600 }).firestore();
  await nope("stale session cannot request a withdrawal", setDoc(doc(stale, "withdrawals", "wd-stale"), wdFields()));
  await nope("cannot request against another bank account", setDoc(doc(cust, "withdrawals", "wd-bank"), wdFields({ bankAccountId: "missing-bank" })));
  await nope("customer cannot forge adjustment credits", setDoc(doc(cust, "walletTransactions", "forged"), { userId: "cust", type: "admin_adjustment", refId: null, direction: "credit", amountMinor: 100000, currency: "NGN", idempotencyKey: "forged", description: "x", status: "posted", createdAt: now }));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "withdrawals", "legacy"), wdFields({ status: "pending_verification", otp: { hash: HASH64 } }));
  });
  await nope("stale session cannot verify a legacy withdrawal", updateDoc(doc(stale, "withdrawals", "legacy"), { status: "pending_approval", otp: null, updatedAt: now }));
  await nope("recent sign-in alone cannot bypass email verification", updateDoc(doc(cust, "withdrawals", "legacy"), { status: "pending_approval", otp: null, updatedAt: now }));
  await nope("customer cannot approve their own withdrawal", updateDoc(doc(cust, "withdrawals", "wd1"), { status: "processing", reviewedBy: "cust", updatedAt: now }));
  await ok("finance officer approves (pending_approval → processing)", updateDoc(doc(fin, "withdrawals", "wd9"), { status: "processing", reviewedBy: "u4", updatedAt: now }));
  await ok("finance officer marks paid (→ successful)", updateDoc(doc(fin, "withdrawals", "wd9"), { status: "successful", processedAt: now, reviewedBy: "u4", reviewNote: "NIBSS", updatedAt: now }));
  await nope("successful cannot move again", updateDoc(doc(fin, "withdrawals", "wd9"), { status: "failed", reviewedBy: "u4", updatedAt: now }));
  await ok("failed-release voucher from client shape", setDoc(doc(fin, "walletTransactions", "wd-release-wd9"), { userId: "u4", type: "withdrawal_failed_release", refId: "wd9", direction: "credit", amountMinor: 100000, currency: "NGN", idempotencyKey: "wd-release-wd9", description: "Withdrawal WD-2026-99999 · funds released", status: "posted", createdAt: now }));

  console.log("— role boundaries —");
  await nope("finance officer cannot review trades", updateDoc(doc(fin, "trades", "tr5"), { status: "rejected", reviewedBy: "u4", reviewNote: "no", updatedAt: now }));
  await ok("finance officer reads the ledger", getDocs(query(collection(fin, "walletTransactions"))));
  await nope("finance officer cannot invite staff", setDoc(doc(fin, "staffInvites", "hacker@x.com"), { email: "hacker@x.com", name: "H", role: "super_admin", invitedAt: now, invitedBy: "fin@x.com", claimed: false }));
  await nope("finance officer cannot change roles", updateDoc(doc(fin, "users", "u4"), { role: "super_admin", updatedAt: now }));
  await ok("admin reads user list", getDocs(query(collection(admin, "users"))));
  await nope("customer cannot read other profiles", getDoc(doc(cust, "users", "admin")));
  await ok("admin suspends a user", updateDoc(doc(admin, "users", "cust"), { status: "suspended", updatedAt: now }));
  await nope("suspended user loses wallet access", updateDoc(doc(cust, "wallets", "cust"), { availableMinor: 7000000, updatedAt: now }));
  await nope("suspended user cannot submit trades", setDoc(doc(cust, "trades", "tr6"), trFields({ reference: "SX-2026-TEST6" })));
  await ok("admin writes audit rows", setDoc(doc(admin, "auditLogs", "al1"), { actorUid: "admin", actorEmail: "admin@x.com", action: "user.suspended", targetType: "user", targetId: "cust", summary: "Suspended cust@x.com", createdAt: now }));
  await nope("audit rows must name the writer", setDoc(doc(admin, "auditLogs", "al2"), { actorUid: "cust", actorEmail: "cust@x.com", action: "x", targetType: "y", targetId: "z", summary: "s", createdAt: now }));
  await nope("audit is write-once", updateDoc(doc(admin, "auditLogs", "al1"), { summary: "tampered" }));

  console.log("— bootstrap & invites —");
  const u2 = env.authenticatedContext("u2", { email: "u2@x.com", email_verified: true }).firestore();
  const u2Fields = (over) => Object.assign({ firstName: "U", lastName: "Two", email: "u2@x.com", phone: "", status: "active", createdAt: now, updatedAt: now }, over);
  await nope("strangers cannot self-appoint super_admin", setDoc(doc(u2, "users", "u2"), u2Fields({ role: "super_admin" })));
  await ok("strangers register as plain customers", setDoc(doc(u2, "users", "u2"), u2Fields({ role: null })));
  await ok("admin invites staff", setDoc(doc(admin, "staffInvites", "staff@x.com"), { email: "staff@x.com", name: "Staff Member", role: "finance_officer", invitedAt: now, invitedBy: "admin@x.com", claimed: false }));
  const unverifiedInvitee=env.authenticatedContext('unverified-staff',{email:'staff@x.com',email_verified:false}).firestore();
  await nope('unverified signup cannot claim invited role',setDoc(doc(unverifiedInvitee,'users','unverified-staff'),{firstName:'Unverified',lastName:'Staff',email:'staff@x.com',status:'active',role:'finance_officer',createdAt:now}));
  const u3 = env.authenticatedContext("u3", { email: "staff@x.com", email_verified: true }).firestore();
  await ok("invited email claims its role at signup", setDoc(doc(u3, "users", "u3"), { firstName: "Staff", lastName: "Member", email: "staff@x.com", phone: "", status: "active", role: "finance_officer", createdAt: now, updatedAt: now }));
  await ok("invite is marked claimed", updateDoc(doc(u3, "staffInvites", "staff@x.com"), { claimed: true, claimedAt: now }));
  const u5 = env.authenticatedContext("u5", { email: "staff@x.com", email_verified: true }).firestore();
  const u6 = env.authenticatedContext('u6', { email: 'u6@x.com', email_verified: true }).firestore();
  const newbie = env.authenticatedContext('u6', { email: 'u6@x.com', email_verified: true }).firestore();
  await ok('new customer creates their own empty wallet', setDoc(doc(newbie, 'wallets', 'u6'), { userId: 'u6', currency: 'NGN', availableMinor: 0, pendingMinor: 0, updatedAt: now }));
  await ok('admin posts adjustment voucher for the new customer', setDoc(doc(admin, 'walletTransactions', 'adjust-newbie1'), { userId: 'u6', type: 'admin_adjustment', refId: null, direction: 'credit', amountMinor: 250000, currency: 'NGN', idempotencyKey: 'adjust-newbie1', description: 'Manual adjustment · welcome bonus', status: 'posted', createdAt: now }));
  await ok('admin credits the new wallet (voucher-backed)', updateDoc(doc(admin, 'wallets', 'u6'), { availableMinor: 250000, updatedAt: now }));
  await nope("claimed invite cannot be reused by a second account", setDoc(doc(u5, "users", "u5"), { firstName: "S", lastName: "Two", email: "staff@x.com", phone: "", status: "active", role: "finance_officer", createdAt: now, updatedAt: now }));

  console.log('— verified existing-customer invite recovery —');
  await ok('invite existing customer email',setDoc(doc(admin,'staffInvites','u2@x.com'),{email:'u2@x.com',role:'rate_manager',claimed:false,invitedAt:now,invitedBy:'admin@x.com'}));
  function claimExisting(db,role='rate_manager',by='u2'){
    const batch=writeBatch(db);batch.update(doc(db,'users','u2'),{role,updatedAt:now});
    batch.update(doc(db,'staffInvites','u2@x.com'),{claimed:true,claimedAt:now,claimedBy:by});return batch.commit();
  }
  const unverifiedU2=env.authenticatedContext('u2',{email:'u2@x.com',email_verified:false}).firestore();
  await nope('unverified invitee cannot activate staff role',claimExisting(unverifiedU2));
  await nope('customer cannot choose a different invited role',claimExisting(u2,'finance_officer'));
  await nope('customer cannot claim for another UID',claimExisting(u2,'rate_manager','someone-else'));
  await nope('role assignment requires atomic invite claim',updateDoc(doc(u2,'users','u2'),{role:'rate_manager',updatedAt:now}));
  await nope('invite cannot be consumed without assigned role',updateDoc(doc(u2,'staffInvites','u2@x.com'),{claimed:true,claimedAt:now,claimedBy:'u2'}));
  await ok('verified existing customer claims exact invitation atomically',claimExisting(u2));
  await nope('claimed invitation cannot be claimed twice',claimExisting(u2));

  console.log("— privacy, single admin and email identity —");
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),'users','rate-only'),{firstName:'Rate',lastName:'Staff',email:'rates@x.com',status:'active',role:'rate_manager',createdAt:now});
  });
  const rateOnly=env.authenticatedContext('rate-only',{email:'rates@x.com',email_verified:true}).firestore();
  await nope('rate staff cannot read customer card evidence',getDoc(doc(rateOnly,'trades','tr2')));
  await nope('rate staff cannot read full bank details',getDoc(doc(rateOnly,'bankAccounts','bank1')));
  await nope('rate staff cannot inspect customer balances',getDoc(doc(rateOnly,'wallets','cust')));
  await nope('customer cannot read another customer bank details',getDoc(doc(u2,'bankAccounts','bank1')));
  await ok('super admin can inspect full bank details',getDoc(doc(admin,'bankAccounts','bank1')));
  await nope('admin cannot promote second super admin',updateDoc(doc(admin,'users','u2'),{role:'super_admin',updatedAt:now}));
  await nope('admin cannot invite a second super admin',setDoc(doc(admin,'staffInvites','second@x.com'),{email:'second@x.com',role:'super_admin',claimed:false,invitedAt:now,invitedBy:'admin@x.com'}));
  await nope('owner cannot invent a new profile email',updateDoc(doc(admin,'users','admin'),{email:'unverified@x.com',updatedAt:now}));
  const changedAdmin=env.authenticatedContext('admin',{email:'newadmin@x.com',email_verified:true}).firestore();
  await ok('verified new email sync preserves existing admin UID',updateDoc(doc(changedAdmin,'users','admin'),{email:'newadmin@x.com',updatedAt:now}));
  const changed=(await getDoc(doc(changedAdmin,'users','admin'))).data();
  if(changed.role==='super_admin'){pass++;console.log('  ✓ email sync keeps sole super-admin role');}else{fail++;console.log('  ✗ email sync lost role');}
  console.log("\n" + pass + " passed, " + fail + " failed");
  await env.deleteFirestore?.();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR", e); process.exit(2); });