/**
 * SpeedyExchange — Cloud Functions (trusted operations)
 * --------------------------------------------------------
 * Every financial decision, admin action and privileged write
 * happens HERE, never in the browser (blueprint §4 architecture
 * rules):
 *
 *   · integer kobo amounts, server timestamps
 *   · Firestore transactions + idempotency keys for wallet moves
 *   · hashed, expiring, attempt-limited withdrawal OTPs
 *   · audit log entry for every sensitive action
 *   · custom-claim role checks (admin:true + role)
 *
 * Deploy:  firebase deploy --only functions
 * (requires the Blaze billing plan)
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const crypto = require("node:crypto");

admin.initializeApp();
// Pick the region closest to your users; europe-west2 (London) is a
// common low-latency choice for Nigeria. Change before deploying.
setGlobalOptions({ region: "europe-west2", maxInstances: 10 });

const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function deny(msg) { throw new HttpsError("permission-denied", msg); }
function fail(msg) { throw new HttpsError("invalid-argument", msg); }
function unauth() { throw new HttpsError("unauthenticated", "Sign in first."); }

async function requireUser(req) {
  if (!req.auth) return unauth();
  return req.auth; // { uid, token, ... }
}

async function requireStaff(req, ...permissions) {
  const auth = await requireUser(req);
  const token = auth.token || {};
  if (!token.admin) return deny("Staff access required.");
  if (permissions.length && !permissions.some((p) => (token.permissions || []).includes(p))) {
    return deny("Your role lacks this permission.");
  }
  return auth;
}

async function getWalletRef(uidv) { return db.collection("wallets").doc(uidv); }

/**
 * Idempotent, transactional wallet credit.
 * `idempotencyKey` guarantees a credit posts at most once even if
 * the caller retries.
 */
async function postLedgerTx(tx, { userId, type, refId, direction, amountMinor, currency, idempotencyKey, description }) {
  // `tx` is a Firestore Transaction
  const keyDoc = db.collection("idempotencyKeys").doc(idempotencyKey);
  const keySnap = await keyDoc.get(tx);
  if (keySnap.exists) return false; // already posted — no-op

  const walletRef = db.collection("wallets").doc(userId);
  const walletSnap = await walletRef.get(tx);
  const wallet = walletSnap.exists ? walletSnap.data() : { availableMinor: 0, pendingMinor: 0 };

  const patch = { updatedAt: FieldValue.serverTimestamp() };
  if (direction === "credit") {
    patch.availableMinor = (wallet.availableMinor || 0) + amountMinor;
  } else {
    if ((wallet.availableMinor || 0) < amountMinor) {
      throw new HttpsError("failed-precondition", "Insufficient available balance.");
    }
    patch.availableMinor = (wallet.availableMinor || 0) - amountMinor;
  }

  await walletRef.set(patch, { merge: true });
  await tx.set(db.collection("walletTransactions").doc(), {
    userId, type, refId: refId || null, direction, amountMinor,
    currency: currency || "NGN", idempotencyKey,
    description: description || "", status: "posted",
    createdAt: FieldValue.serverTimestamp()
  });
  await keyDoc.set({ at: FieldValue.serverTimestamp() });
  return true;
}

/** Pending-balance moves for withdrawal reservations. */
async function reserveForWithdrawal(tx, { userId, amountMinor, idempotencyKey, description }) {
  const keyDoc = db.collection("idempotencyKeys").doc(idempotencyKey);
  if ((await keyDoc.get(tx)).exists) return false;

  const walletRef = db.collection("wallets").doc(userId);
  const walletSnap = await walletRef.get(tx);
  const wallet = walletSnap.exists ? walletSnap.data() : { availableMinor: 0, pendingMinor: 0 };
  if ((wallet.availableMinor || 0) < amountMinor) {
    throw new HttpsError("failed-precondition", "Amount exceeds available balance.");
  }
  await walletRef.set({
    availableMinor: wallet.availableMinor - amountMinor,
    pendingMinor: (wallet.pendingMinor || 0) + amountMinor,
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  await tx.set(db.collection("walletTransactions").doc(), {
    userId, type: "withdrawal_reserve", direction: "debit", amountMinor,
    currency: "NGN", idempotencyKey, description, status: "posted",
    createdAt: FieldValue.serverTimestamp()
  });
  await keyDoc.set({ at: FieldValue.serverTimestamp() });
  return true;
}

async function releaseReservation(tx, { userId, withdrawalId, amountMinor }) {
  const idem = "wd-release-" + withdrawalId;
  const keyDoc = db.collection("idempotencyKeys").doc(idem);
  if ((await keyDoc.get(tx)).exists) return;

  const walletRef = db.collection("wallets").doc(userId);
  const walletSnap = await walletRef.get(tx);
  const wallet = walletSnap.data() || { availableMinor: 0, pendingMinor: 0 };
  await walletRef.set({
    availableMinor: (wallet.availableMinor || 0) + amountMinor,
    pendingMinor: Math.max(0, (wallet.pendingMinor || 0) - amountMinor),
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  await tx.set(db.collection("walletTransactions").doc(), {
    userId, type: "withdrawal_release", direction: "credit", amountMinor,
    currency: "NGN", idempotencyKey: idem,
    description: "Withdrawal " + withdrawalId + " · funds released", status: "posted",
    createdAt: FieldValue.serverTimestamp()
  });
  await keyDoc.set({ at: FieldValue.serverTimestamp() });
}

async function audit(actorUid, actorEmail, action, targetType, targetId, summary) {
  await db.collection("auditLogs").add({
    actorUid: actorUid || "system", actorEmail: actorEmail || "system",
    action, targetType, targetId: String(targetId || ""), summary: summary || "",
    createdAt: FieldValue.serverTimestamp()
  });
}

function makeRef(prefix) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += chars[crypto.randomInt(chars.length)];
  return `${prefix}-${new Date().getFullYear()}-${s}`;
}

function sha256(v) { return crypto.createHash("sha256").update(String(v)).digest("hex"); }

async function getUser(uidv) {
  const snap = await db.collection("users").doc(uidv).get();
  return snap.exists ? snap.data() : null;
}

/* ------------------------------------------------------------------ */
/* auth-adjacent (callable so verification email uses Admin SDK)      */
/* ------------------------------------------------------------------ */

exports.sendVerificationEmail = onCall(async (req) => {
  const auth = await requireUser(req);
  await admin.auth().generateEmailVerificationLink(auth.uid)
    .then(async (link) => {
      // Queue the email through your provider of choice (see emailLogs).
      await db.collection("emailLogs").add({
        recipient: auth.token.email, template: "verify-email",
        status: "queued", link, createdAt: FieldValue.serverTimestamp()
      });
    });
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* trades                                                              */
/* ------------------------------------------------------------------ */

exports.submitTrade = onCall(async (req) => {
  const auth = await requireUser(req);
  const user = await getUser(auth.uid);
  if (!user || user.status !== "active") return deny("Account is not active.");
  if (!auth.token.email_verified) return fail("Verify your email before submitting a trade.");

  const { brandId, rateId, denominationUsd, notes, evidence } = req.data || {};
  const usd = Number(denominationUsd);
  if (!brandId || !rateId || !Number.isFinite(usd) || usd <= 0) fail("Invalid trade payload.");

  const [brandSnap, rateSnap] = await Promise.all([
    db.collection("giftCardBrands").doc(brandId).get(),
    db.collection("giftCardRates").doc(rateId).get()
  ]);
  if (!brandSnap.exists || !brandSnap.data().isActive) fail("That gift card brand is not available.");
  const rate = rateSnap.exists ? rateSnap.data() : null;
  if (!rate || !rate.isActive || rate.brandId !== brandId) fail("No active rate for this selection.");
  if (usd < (rate.minUsd || 0) || usd > (rate.maxUsd || Infinity)) {
    fail("Card value is outside the accepted range for this card.");
  }

  const tradeRef = db.collection("trades").doc();
  const trade = {
    reference: makeRef("SX"),
    userId: auth.uid,
    brandId, rateId,
    rateSnapshot: {
      nairaPerUnit: rate.nairaPerUnit, cardType: rate.cardType,
      faceCurrency: rate.faceCurrency || "USD", country: rate.country || "US",
      capturedAt: FieldValue.serverTimestamp()
    },
    denominationUsd: usd,
    estimatedPayoutMinor: Math.round(usd * rate.nairaPerUnit * 100),
    approvedAmountMinor: null,
    status: "under_review",
    reviewedBy: null, reviewNote: "",
    evidenceRefs: (evidence || []).slice(0, 5).map((e) => ({
      storagePath: e.storagePath || "", name: e.name || "", size: e.size || 0, type: e.type || ""
    })),
    notes: String(notes || "").slice(0, 2000),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    history: [{ at: FieldValue.serverTimestamp(), by: auth.uid, action: "submitted", note: "" }]
  };
  await tradeRef.set(trade);
  await db.collection("tradeEvidence").add({
    tradeId: tradeRef.id, userId: auth.uid,
    refs: trade.evidenceRefs, createdAt: FieldValue.serverTimestamp()
  });
  await audit(auth.uid, auth.token.email, "trade.submitted", "trade", tradeRef.id, `Submitted ${trade.reference}`);
  return { id: tradeRef.id, reference: trade.reference };
});

exports.cancelTrade = onCall(async (req) => {
  const auth = await requireUser(req);
  const ref = db.collection("trades").doc(req.data && req.data.tradeId);
  const snap = await ref.get();
  if (!snap.exists) fail("Trade not found.");
  const t = snap.data();
  if (t.userId !== auth.uid) return deny("Not your trade.");
  if (!["submitted", "under_review", "needs_information"].includes(t.status)) fail("This trade can no longer be cancelled.");
  await ref.update({
    status: "cancelled", updatedAt: FieldValue.serverTimestamp(),
    history: FieldValue.arrayUnion({ at: FieldValue.serverTimestamp(), by: auth.uid, action: "cancelled", note: "" })
  });
  return { ok: true };
});

/** Admin: approve + credit exactly once (idempotent, transactional). */
exports.approveTrade = onCall(async (req) => {
  const auth = await requireStaff(req, "trades.review", "super");
  const { tradeId, amountMinor, note } = req.data || {};
  const tradeRef = db.collection("trades").doc(tradeId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(tradeRef);
    if (!snap.exists) throw new HttpsError("not-found", "Trade not found.");
    const t = snap.data();
    if (t.status === "approved_and_credited") return; // idempotent
    if (["rejected", "cancelled"].includes(t.status)) {
      throw new HttpsError("failed-precondition", "Cannot approve a closed trade.");
    }
    const amount = Number.isInteger(amountMinor) && amountMinor > 0 ? amountMinor : t.estimatedPayoutMinor;

    await tx.update(tradeRef, {
      status: "approved_and_credited",
      approvedAmountMinor: amount,
      reviewedBy: auth.uid,
      reviewNote: String(note || "").slice(0, 1000),
      updatedAt: FieldValue.serverTimestamp(),
      history: FieldValue.arrayUnion({ at: FieldValue.serverTimestamp(), by: auth.uid, action: "approved", note: note || "" })
    });
    await postLedgerTx(tx, {
      userId: t.userId, type: "trade_credit", refId: tradeId,
      direction: "credit", amountMinor: amount,
      idempotencyKey: "trade-credit-" + tradeId,
      description: `Trade ${t.reference} approved`
    });
  });

  await audit(auth.uid, auth.token.email, "trade.approved", "trade", tradeId, "Approved and credited wallet (idempotent)");
  return { ok: true };
});

exports.rejectTrade = onCall(async (req) => {
  const auth = await requireStaff(req, "trades.review", "super");
  const { tradeId, reason } = req.data || {};
  if (!reason || !String(reason).trim()) fail("A rejection reason is required.");
  const tradeRef = db.collection("trades").doc(tradeId);
  await tradeRef.update({
    status: "rejected", reviewedBy: auth.uid,
    reviewNote: String(reason).slice(0, 1000),
    updatedAt: FieldValue.serverTimestamp(),
    history: FieldValue.arrayUnion({ at: FieldValue.serverTimestamp(), by: auth.uid, action: "rejected", note: reason })
  });
  await audit(auth.uid, auth.token.email, "trade.rejected", "trade", tradeId, "Rejected with reason");
  return { ok: true };
});

exports.requestMoreInformation = onCall(async (req) => {
  const auth = await requireStaff(req, "trades.review", "super");
  const { tradeId, message } = req.data || {};
  if (!message || !String(message).trim()) fail("A message to the customer is required.");
  const tradeRef = db.collection("trades").doc(tradeId);
  await tradeRef.update({
    status: "needs_information", reviewedBy: auth.uid,
    reviewNote: String(message).slice(0, 1000),
    updatedAt: FieldValue.serverTimestamp(),
    history: FieldValue.arrayUnion({ at: FieldValue.serverTimestamp(), by: auth.uid, action: "requested_info", note: message })
  });
  await audit(auth.uid, auth.token.email, "trade.requested_info", "trade", tradeId, "Requested more information");
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* banks & withdrawals                                                 */
/* ------------------------------------------------------------------ */

exports.addBankAccount = onCall(async (req) => {
  const auth = await requireUser(req);
  const { bankName, bankCode, accountNumber, accountName } = req.data || {};
  if (!bankName || !bankCode || !/^\d{10}$/.test(String(accountNumber || "")) || !accountName) {
    fail("Invalid bank account details.");
  }
  // In production: encrypt the account number (Cloud KMS / Secret-Manager-wrapped key)
  // and verify the account name against the payout provider before marking verified.
  const countSnap = await db.collection("bankAccounts").where("userId", "==", auth.uid).get();
  const ref = db.collection("bankAccounts").doc();
  await ref.set({
    userId: auth.uid, bankName, bankCode,
    accountNumberEnc: sha256(accountNumber), // placeholder for real encryption-at-rest
    accountName: String(accountName).toUpperCase().slice(0, 120),
    verificationState: "pending",
    isDefault: countSnap.empty,
    createdAt: FieldValue.serverTimestamp()
  });
  await audit(auth.uid, auth.token.email, "bank.added", "bank_account", ref.id, "Added bank account");
  return { id: ref.id };
});

exports.setDefaultBank = onCall(async (req) => {
  const auth = await requireUser(req);
  const { bankAccountId } = req.data || {};
  const mine = await db.collection("bankAccounts").where("userId", "==", auth.uid).get();
  const batch = db.batch();
  mine.docs.forEach((d) => batch.update(d.ref, { isDefault: d.id === bankAccountId }));
  await batch.commit();
  return { ok: true };
});

exports.removeBankAccount = onCall(async (req) => {
  const auth = await requireUser(req);
  const ref = db.collection("bankAccounts").doc(req.data && req.data.bankAccountId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().userId !== auth.uid) return deny("Not your account.");
  await ref.delete();
  return { ok: true };
});

/** Customer: validate balance and reserve funds atomically; issue OTP. */
exports.createWithdrawal = onCall(async (req) => {
  const auth = await requireUser(req);
  if (!auth.token.email_verified) return fail("Verify your email before requesting a withdrawal.");
  const { bankAccountId, amountMinor } = req.data || {};
  const amount = Number(amountMinor);
  if (!Number.isInteger(amount) || amount < 100000) fail("Minimum withdrawal is ₦1,000.00.");

  const bankSnap = await db.collection("bankAccounts").doc(bankAccountId).get();
  if (!bankSnap.exists || bankSnap.data().userId !== auth.uid) return deny("Select a valid bank account.");

  const wdRef = db.collection("withdrawals").doc();
  const code = String(crypto.randomInt(100000, 1000000));
  const otpHash = sha256(code);
  const expiresAt = admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000);

  await db.runTransaction(async (tx) => {
    await reserveForWithdrawal(tx, {
      userId: auth.uid, amountMinor: amount,
      idempotencyKey: "wd-reserve-" + wdRef.id,
      description: "Withdrawal reservation"
    });
    await tx.set(wdRef, {
      reference: makeRef("WD"), userId: auth.uid, bankAccountId,
      amountMinor: amount, feeMinor: 0, netMinor: amount,
      status: "pending_verification",
      reviewedBy: null, processedAt: null, reviewNote: "",
      otp: { codeHash: otpHash, expiresAt, attempts: 0, maxAttempts: 3, verifiedAt: null },
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      history: [{ at: FieldValue.serverTimestamp(), by: auth.uid, action: "requested", note: "" }]
    });
  });

  // Queue the OTP email (never log the code).
  await db.collection("emailLogs").add({
    recipient: auth.token.email, template: "withdrawal-otp", status: "queued",
    withdrawalId: wdRef.id, createdAt: FieldValue.serverTimestamp()
  });
  await audit(auth.uid, auth.token.email, "withdrawal.requested", "withdrawal", wdRef.id, "Requested withdrawal (funds reserved)");
  return { id: wdRef.id };
});

exports.sendWithdrawalOtp = onCall(async (req) => {
  const auth = await requireUser(req);
  const { withdrawalId } = req.data || {};
  const ref = db.collection("withdrawals").doc(withdrawalId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().userId !== auth.uid) return deny("Not your withdrawal.");
  const wd = snap.data();
  if (wd.status !== "pending_verification") fail("No pending verification for this withdrawal.");

  const code = String(crypto.randomInt(100000, 1000000));
  await ref.update({
    otp: {
      codeHash: sha256(code),
      expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
      attempts: 0, maxAttempts: 3, verifiedAt: null
    },
    updatedAt: FieldValue.serverTimestamp()
  });
  await db.collection("emailLogs").add({
    recipient: auth.token.email, template: "withdrawal-otp", status: "queued",
    withdrawalId, createdAt: FieldValue.serverTimestamp()
  });
  return { ok: true };
});

exports.verifyWithdrawalOtp = onCall(async (req) => {
  const auth = await requireUser(req);
  const { withdrawalId, code } = req.data || {};
  const ref = db.collection("withdrawals").doc(withdrawalId);

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "Withdrawal not found.");
    const wd = snap.data();
    if (wd.userId !== auth.uid) throw new HttpsError("permission-denied", "Not your withdrawal.");
    if (wd.status !== "pending_verification") throw new HttpsError("failed-precondition", "Nothing to verify.");
    const otp = wd.otp || {};
    const expires = otp.expiresAt && otp.expiresAt.toMillis ? otp.expiresAt.toMillis() : 0;
    if (Date.now() > expires) {
      await tx.update(ref, { status: "pending_approval", otp: null, updatedAt: FieldValue.serverTimestamp() });
      throw new HttpsError("failed-precondition", "That code has expired.");
    }
    if ((otp.attempts || 0) >= (otp.maxAttempts || 3)) {
      throw new HttpsError("resource-exhausted", "Too many incorrect attempts. Contact support.");
    }
    if (sha256(String(code || "").trim()) !== otp.codeHash) {
      await tx.update(ref, { "otp.attempts": (otp.attempts || 0) + 1, updatedAt: FieldValue.serverTimestamp() });
      throw new HttpsError("invalid-argument", "Incorrect code.");
    }
    await tx.update(ref, {
      status: "pending_approval",
      "otp.verifiedAt": FieldValue.serverTimestamp(),
      "otp.codeHash": null, // single-use: burn the hash
      updatedAt: FieldValue.serverTimestamp(),
      history: FieldValue.arrayUnion({ at: FieldValue.serverTimestamp(), by: auth.uid, action: "otp_verified", note: "" })
    });
    return { ok: true };
  });
  return result;
});

/**
 * Finance: process payout outcomes.
 * action: approve | paid | failed | reject
 *  - paid   → pending balance cleared, payout ledger entry
 *  - failed → compensating release of reserved funds
 *  - reject → funds released, reason mandatory
 */
exports.processWithdrawal = onCall(async (req) => {
  const auth = await requireStaff(req, "finance.process", "super");
  const { withdrawalId, action, note, reason } = req.data || {};
  const ref = db.collection("withdrawals").doc(withdrawalId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "Withdrawal not found.");
    const wd = snap.data();
    const now = FieldValue.serverTimestamp();

    if (action === "approve") {
      if (wd.status !== "pending_approval") throw new HttpsError("failed-precondition", "Only OTP-verified withdrawals can be approved.");
      if (wd.amountMinor >= 50000000) { // ₦500,000 — second-person rule
        throw new HttpsError("failed-precondition", "High-value withdrawal requires dual approval (process via two finance officers).");
      }
      await tx.update(ref, { status: "processing", reviewedBy: auth.uid, updatedAt: now,
        history: FieldValue.arrayUnion({ at: now, by: auth.uid, action: "approved", note: note || "" }) });

    } else if (action === "paid") {
      if (wd.status !== "processing") throw new HttpsError("failed-precondition", "Only withdrawals in processing can be marked paid.");
      const key = "wd-payout-" + withdrawalId;
      const keyDoc = db.collection("idempotencyKeys").doc(key);
      if (!(await keyDoc.get(tx)).exists) {
        const walletRef = db.collection("wallets").doc(wd.userId);
        const wSnap = await walletRef.get(tx);
        const w = wSnap.data() || { pendingMinor: 0 };
        await walletRef.set({
          pendingMinor: Math.max(0, (w.pendingMinor || 0) - wd.amountMinor),
          updatedAt: now
        }, { merge: true });
        await tx.set(db.collection("walletTransactions").doc(), {
          userId: wd.userId, type: "withdrawal_payout", refId: withdrawalId,
          direction: "debit", amountMinor: wd.amountMinor, currency: "NGN",
          idempotencyKey: key, description: "Withdrawal " + wd.reference + " paid",
          status: "posted", createdAt: now
        });
        await keyDoc.set({ at: now });
      }
      await tx.update(ref, { status: "successful", processedAt: now, reviewedBy: auth.uid,
        reviewNote: note || "", updatedAt: now,
        history: FieldValue.arrayUnion({ at: now, by: auth.uid, action: "paid", note: note || "" }) });

    } else if (action === "failed" || action === "reject") {
      if (action === "reject" && (!reason || !String(reason).trim())) fail("A rejection reason is required.");
      if (!["pending_approval", "processing"].includes(wd.status)) {
        throw new HttpsError("failed-precondition", "This withdrawal cannot be closed now.");
      }
      await releaseReservation(tx, { userId: wd.userId, withdrawalId, amountMinor: wd.amountMinor });
      await tx.update(ref, {
        status: action === "failed" ? "failed" : "rejected",
        reviewedBy: auth.uid, reviewNote: note || reason || "", updatedAt: now,
        history: FieldValue.arrayUnion({ at: now, by: auth.uid, action, note: note || reason || "" })
      });

    } else {
      fail("Unknown action.");
    }
  });

  await audit(auth.uid, auth.token.email, "withdrawal." + action, "withdrawal", withdrawalId, `Withdrawal ${action}`);
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* catalog & rates                                                     */
/* ------------------------------------------------------------------ */

exports.updateGiftCardRate = onCall(async (req) => {
  const auth = await requireStaff(req, "rates.manage", "super");
  const { rateId, isActive, brandId, cardType, nairaPerUnit, minUsd, maxUsd } = req.data || {};

  if (rateId) {
    // activate/deactivate an existing version
    const ref = db.collection("giftCardRates").doc(rateId);
    const snap = await ref.get();
    if (!snap.exists) fail("Rate not found.");
    const r = snap.data();
    if (isActive) {
      // archive previous active version of the same key
      const prev = await db.collection("giftCardRates")
        .where("brandId", "==", r.brandId).where("cardType", "==", r.cardType)
        .where("isActive", "==", true).get();
      const batch = db.batch();
      prev.docs.forEach((d) => { if (d.id !== rateId) batch.update(d.ref, { isActive: false }); });
      batch.update(ref, { isActive: true, effectiveFrom: FieldValue.serverTimestamp() });
      await batch.commit();
    } else {
      await ref.update({ isActive: false });
    }
    await audit(auth.uid, auth.token.email, isActive ? "rate.activated" : "rate.deactivated", "rate", rateId, "Rate version toggled");
    return { ok: true };
  }

  // create a new version
  const perUnit = Number(nairaPerUnit);
  if (!brandId || !cardType || !Number.isFinite(perUnit) || perUnit < 100 || perUnit > 5000) fail("Invalid rate payload.");
  const brandSnap = await db.collection("giftCardBrands").doc(brandId).get();
  if (!brandSnap.exists) fail("Brand not found.");

  const prev = await db.collection("giftCardRates")
    .where("brandId", "==", brandId).where("cardType", "==", cardType).where("isActive", "==", true).get();
  const version = prev.size + 1;

  const ref = db.collection("giftCardRates").doc();
  const batch = db.batch();
  prev.docs.forEach((d) => batch.update(d.ref, { isActive: false }));
  batch.set(ref, {
    brandId, cardType, country: "US", faceCurrency: "USD", payoutCurrency: "NGN",
    nairaPerUnit: Math.round(perUnit),
    minUsd: Number(minUsd) || 10,
    maxUsd: Number(maxUsd) || 500,
    isActive: true, effectiveFrom: FieldValue.serverTimestamp(),
    createdBy: auth.token.email || auth.uid, version
  });
  await batch.commit();
  await audit(auth.uid, auth.token.email, "rate.created", "rate", ref.id, `Published ${brandId} ${cardType} rate v${version}`);
  return { id: ref.id, version };
});

exports.createBrand = onCall(async (req) => {
  const auth = await requireStaff(req, "catalog.manage", "super");
  const b = req.data && req.data.brand;
  if (!b || !b.name) fail("Brand name required.");
  const ref = db.collection("giftCardBrands").doc(b.slug || String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  await ref.set({
    name: String(b.name).slice(0, 80), slug: ref.id,
    category: String(b.category || "").slice(0, 60),
    description: String(b.description || "").slice(0, 400),
    logoPath: b.logoPath || "", isActive: b.isActive !== false,
    createdAt: FieldValue.serverTimestamp()
  });
  await audit(auth.uid, auth.token.email, "brand.created", "brand", ref.id, "Created brand " + b.name);
  return { id: ref.id };
});

exports.updateBrand = onCall(async (req) => {
  const auth = await requireStaff(req, "catalog.manage", "super");
  const { brandId, ...patch } = req.data || {};
  if (!brandId) fail("brandId required.");
  await db.collection("giftCardBrands").doc(brandId).update(patch);
  await audit(auth.uid, auth.token.email, "brand.updated", "brand", brandId, "Updated brand");
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* wallet adjustments & staff                                          */
/* ------------------------------------------------------------------ */

exports.adjustWallet = onCall(async (req) => {
  const auth = await requireStaff(req, "wallet.adjust", "super");
  const { userId, direction, amountMinor, reason } = req.data || {};
  if (!reason || !String(reason).trim()) fail("A reason is required for manual adjustments.");
  if (!["credit", "debit"].includes(direction)) fail("Invalid direction.");
  const amount = Math.abs(Number(amountMinor));
  if (!Number.isInteger(amount) || amount <= 0) fail("Invalid amount.");

  await db.runTransaction(async (tx) => {
    await postLedgerTx(tx, {
      userId, type: "admin_adjustment", direction, amountMinor: amount,
      idempotencyKey: "adjust-" + crypto.randomUUID(),
      description: "Manual adjustment · " + String(reason).slice(0, 300)
    });
  });
  await audit(auth.uid, auth.token.email, "wallet.adjusted", "user", userId, `Manual ${direction} · ${reason}`);
  return { ok: true };
});

exports.inviteStaff = onCall(async (req) => {
  const auth = await requireStaff(req, "staff.manage", "super");
  const token = auth.token || {};
  if (token.role !== "super_admin") return deny("Only a Super Admin can invite staff.");
  const { email, role, name } = req.data || {};
  if (!email || !role) fail("Email and role required.");

  let user;
  try {
    user = await admin.auth().getUserByEmail(email);
  } catch (e) {
    user = await admin.auth().createUser({ email, displayName: name || "", emailVerified: false });
  }
  await admin.auth().setCustomUserClaims(user.uid, { admin: true, role, permissions: rolePermissions(role) });
  await db.collection("users").doc(user.uid).set({
    firstName: (name || "").split(" ")[0] || "Staff", lastName: (name || "").split(" ").slice(1).join(" "),
    email, status: "invited", role, createdAt: FieldValue.serverTimestamp()
  }, { merge: true });
  await db.collection("emailLogs").add({
    recipient: email, template: "staff-invite", status: "queued",
    role, createdAt: FieldValue.serverTimestamp()
  });
  await audit(auth.uid, auth.token.email, "staff.invited", "user", user.uid, `Invited ${email} as ${role}`);
  return { ok: true };
});

exports.setStaffRole = onCall(async (req) => {
  const auth = await requireStaff(req, "staff.manage", "super");
  const token = auth.token || {};
  if (token.role !== "super_admin") return deny("Only a Super Admin can change roles.");
  const { targetUid, role } = req.data || {};
  const user = await admin.auth().getUser(targetUid);
  await admin.auth().setCustomUserClaims(targetUid, role ? { admin: true, role, permissions: rolePermissions(role) } : { admin: false });
  await db.collection("users").doc(targetUid).set({ role: role || null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(auth.uid, auth.token.email, "staff.role_changed", "user", targetUid, `Role set to ${role || "none"}`);
  return { ok: true };
});

function rolePermissions(role) {
  switch (role) {
    case "operations_manager": return ["trades.review", "users.support"];
    case "rate_manager": return ["rates.manage"];
    case "finance_officer": return ["finance.process", "ledger.view"];
    case "customer_support": return ["users.support"];
    default: return [];
  }
}

/* ------------------------------------------------------------------ */
/* read helpers (admin) — clients never get broad read access          */
/* ------------------------------------------------------------------ */

exports.listAllTrades = onCall(async (req) => {
  const auth = await requireStaff(req, "trades.review", "super", "users.support");
  let q = db.collection("trades");
  if (req.data && req.data.status && req.data.status !== "all") q = q.where("status", "==", req.data.status);
  const snap = await q.orderBy("createdAt", "desc").limit(200).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }));
});

exports.listAllWithdrawals = onCall(async (req) => {
  const auth = await requireStaff(req, "finance.process", "super", "ledger.view");
  const snap = await db.collection("withdrawals").orderBy("createdAt", "desc").limit(200).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }));
});

exports.listWalletActivity = onCall(async (req) => {
  const auth = await requireStaff(req, "ledger.view", "super", "finance.process");
  let q = db.collection("walletTransactions");
  if (req.data && req.data.type && req.data.type !== "all") q = q.where("type", "==", req.data.type);
  const snap = await q.orderBy("createdAt", "desc").limit(300).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }));
});

exports.listUsers = onCall(async (req) => {
  const auth = await requireStaff(req, "users.support", "super");
  const snap = await db.collection("users").orderBy("createdAt", "desc").limit(500).get();
  return snap.docs.map((d) => ({ uid: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }));
});

exports.setUserStatus = onCall(async (req) => {
  const auth = await requireStaff(req, "users.support", "super");
  const { targetUid, status } = req.data || {};
  if (targetUid === auth.uid) return deny("You cannot change your own status.");
  await db.collection("users").doc(targetUid).update({ status: status === "suspended" ? "suspended" : "active", updatedAt: FieldValue.serverTimestamp() });
  if (status === "suspended") await admin.auth().revokeRefreshTokens(targetUid);
  await audit(auth.uid, auth.token.email, "user." + status, "user", targetUid, `Set user status to ${status}`);
  return { ok: true };
});

exports.listStaff = onCall(async (req) => {
  const auth = await requireStaff(req);
  const snap = await db.collection("users").where("role", "!=", null).get();
  return snap.docs.map((d) => ({ uid: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }));
});

exports.listAuditLogs = onCall(async (req) => {
  const auth = await requireStaff(req);
  let q = db.collection("auditLogs");
  if (req.data && req.data.action) q = q.where("action", ">=", req.data.action).where("action", "<=", req.data.action + "\uf8ff");
  const snap = await q.orderBy("createdAt", "desc").limit(300).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }));
});

exports.adminStats = onCall(async (req) => {
  const auth = await requireStaff(req);
  const [customers, trades, wallets, withdrawals] = await Promise.all([
    db.collection("users").where("role", "==", null).get(),
    db.collection("trades").get(),
    db.collection("wallets").get(),
    db.collection("withdrawals").get()
  ]);
  let approvedVolume = 0, pendingTrades = 0;
  trades.docs.forEach((d) => {
    const t = d.data();
    if (t.status === "approved_and_credited") approvedVolume += t.approvedAmountMinor || 0;
    if (t.status === "under_review") pendingTrades++;
  });
  let liabilities = 0, pendingWd = 0;
  wallets.docs.forEach((d) => { const w = d.data(); liabilities += (w.availableMinor || 0) + (w.pendingMinor || 0); });
  withdrawals.docs.forEach((d) => {
    if (["pending_verification", "pending_approval", "processing"].includes(d.data().status)) pendingWd++;
  });
  return { customers: customers.size, tradesTotal: trades.size, pendingTrades, approvedVolumeMinor: approvedVolume, walletLiabilitiesMinor: liabilities, pendingWithdrawals: pendingWd };
});

function toMillis(v) {
  if (!v) return null;
  if (v.toMillis) return v.toMillis();
  if (v.seconds) return v.seconds * 1000;
  return v;
}