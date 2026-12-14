/* ============================================================
   SpeedyExchange — local-store.js
   Browser-local development backend. It implements the same
   contract as the Cloud Functions layer (public/js/firebase.js
   dispatches to it when no Firebase config is present) so every
   screen is fully testable before credentials are added.

   It ships NO seeded accounts, trades, wallets or withdrawals —
   only the gift-card catalog (brands + rates), which is platform
   content, not user data. The first account registered becomes
   the Super Admin so the console is reachable during development.

   When public/js/firebase-config.js contains real values, this
   file is bypassed entirely and the app talks to Firebase.
   ============================================================ */
(function () {
  "use strict";

  var DB_KEY = "sx_local_db_v1";
  var SESSION_KEY = "sx_local_session_v1";

  /* ---------- catalog content (platform defaults) ---------- */
  function seedCatalog() {
    var now = Date.now();
    var brands = [
      { id: "itunes", name: "Apple/iTunes", slug: "app-store-itunes", category: "Apps & media", glyph: "iT", color: "#111112", cardBg: "#111112", cardText: "#FFFFFF", regions: "US", description: "Apple gift cards for apps, music, films and subscriptions.", isActive: true },
      { id: "razer", name: "Razer Gold", slug: "razer-gold", category: "Gaming", glyph: "RG", color: "#131313", cardBg: "#131313", cardText: "#FF5C00", regions: "US, CA, SG", description: "Razer Gold credit for thousands of games and titles.", isActive: true },
      { id: "steam", name: "Steam", slug: "steam", category: "Gaming", glyph: "St", color: "#1D2F43", cardBg: "#1D2F43", cardText: "#FFFFFF", regions: "US, UK, EU, CA, AU, CH, NZ", description: "Valve Steam wallet codes for PC games and content.", isActive: true },
      { id: "xbox", name: "Xbox", slug: "xbox", category: "Gaming", glyph: "Xb", color: "#167E16", cardBg: "#167E16", cardText: "#FFFFFF", regions: "US", description: "Xbox and Microsoft Store credit for console and PC gaming.", isActive: true },
      { id: "googleplay", name: "Google Play", slug: "google-play", category: "Apps & media", glyph: "Gp", color: "#FFFFFF", cardBg: "#FFFFFF", cardText: "#001D66", regions: "US", description: "Google Play gift codes for Android apps, games and films.", isActive: true },
      { id: "amazon", name: "Amazon", slug: "amazon", category: "Shopping", glyph: "Am", color: "#233248", cardBg: "#233248", cardText: "#FF9900", regions: "US, UK", description: "Amazon gift cards for shopping across categories.", isActive: true },
      { id: "playstation", name: "PlayStation", slug: "playstation", category: "Gaming", glyph: "PS", color: "#05479E", cardBg: "#05479E", cardText: "#FFFFFF", regions: "US, EU", description: "PlayStation Store gift cards for PS4 and PS5 content.", isActive: true }
    ];
    var naira = { itunes: 1182, razer: 1122, steam: 1140, xbox: 1050, googleplay: 1000, amazon: 1080, playstation: 1040 };
    var rates = [];
    brands.forEach(function (b) {
      rates.push({
        id: "rt_" + b.id + "_ec", brandId: b.id, cardType: "e-code", country: "US",
        faceCurrency: "USD", nairaPerUnit: naira[b.id], minUsd: 10, maxUsd: 500,
        payoutCurrency: "NGN", isActive: true, effectiveFrom: now - 3 * 864e5,
        createdBy: "catalog", version: 1
      });
      rates.push({
        id: "rt_" + b.id + "_ph", brandId: b.id, cardType: "physical", country: "US",
        faceCurrency: "USD", nairaPerUnit: Math.round(naira[b.id] * 0.95), minUsd: 10, maxUsd: 500,
        payoutCurrency: "NGN", isActive: true, effectiveFrom: now - 3 * 864e5,
        createdBy: "catalog", version: 1
      });
    });
    if(window.SX_CATALOG_UPDATE){
      brands=window.SX_mergeCatalogBrands(brands);
    }
    return { v: 1, brands: brands, rates: rates, users: [], banks: [], trades: [], wallets: [], walletTransactions: [], withdrawals: [], auditLogs: [], staffInvites: [] };
  }

  /* ---------- storage ---------- */
  var mem = null;
  function load() {
    if (mem) return mem;
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) { mem = JSON.parse(raw); return mem; }
    } catch (e) { /* storage unavailable */ }
    mem = seedCatalog();
    save();
    return mem;
  }
  function save() { try { localStorage.setItem(DB_KEY, JSON.stringify(mem)); } catch (e) { /* quota */ } }
  function reset() {
    mem = seedCatalog();
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* noop */ }
    save();
  }
  function db() { return load(); }

  function uid(p) { return (p || "id") + "_" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); }
  function ref(p) {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return p + "-" + new Date().getFullYear() + "-" + s;
  }
  /* lightweight non-cryptographic hash — this store is browser-local
     development only; production passwords live in Firebase Auth */
  function hashPw(s) {
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    for (var i = 0; i < s.length; i++) {
      h1 ^= s.charCodeAt(i); h1 = (h1 * 0x01000193) >>> 0;
      h2 = ((h2 << 5) + h2 + s.charCodeAt(i)) >>> 0;
    }
    return ("00000000" + h1.toString(16)).slice(-8) + ("00000000" + h2.toString(16)).slice(-8);
  }

  function publicUser(u) {
    if (!u) return null;
    return {
      uid: u.uid, firstName: u.firstName, lastName: u.lastName, email: u.email,
      phone: u.phone, status: u.status, emailVerified: !!u.emailVerified,
      role: u.role || null, isAdmin: !!u.role, createdAt: u.createdAt
    };
  }
  function session() {
    try { return localStorage.getItem(SESSION_KEY); } catch (e) { return memSession; }
  }
  var memSession = null;
  function setSession(v) {
    memSession = v;
    try { if (v) localStorage.setItem(SESSION_KEY, v); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* noop */ }
  }
  function requireUser() {
    var s = session();
    if (!s) throw new Error("You must be signed in.");
    var u = db().users.find(function (x) { return x.uid === s; });
    if (!u) throw new Error("Session expired. Please sign in again.");
    if (u.status === "suspended") throw new Error("This account has been suspended. Contact support.");
    return u;
  }
  function appleBrandName(b) { return b.id === "itunes" ? Object.assign({},b,{name:"Apple/iTunes"}) : b; }
  function requireAdmin(actor) {
    if (!actor || !actor.role) throw new Error("Administrator access required.");
    return actor;
  }
  function getWallet(userId) {
    var d = db();
    var w = d.wallets.find(function (x) { return x.userId === userId; });
    if (!w) { w = { userId: userId, currency: "NGN", availableMinor: 0, pendingMinor: 0, updatedAt: Date.now() }; d.wallets.push(w); }
    return w;
  }
  function touchWallet(userId) {
    var w = db().wallets.find(function (x) { return x.userId === userId; });
    if (w) w.updatedAt = Date.now();
  }
  function audit(actor, action, targetType, targetId, summary) {
    db().auditLogs.unshift({
      id: uid("al"), actorUid: actor ? actor.uid : "system", actorEmail: actor ? actor.email : "system",
      action: action, targetType: targetType, targetId: targetId, summary: summary, createdAt: Date.now()
    });
    save();
  }

  function claimLocalInvitation(user){
    if(!user || !user.emailVerified || user.role || user.status!=='active')return user;
    var invite=(db().staffInvites || []).find(function(i){return i.email===user.email && i.claimed!==true;});
    if(invite && ['operations_manager','rate_manager','finance_officer','customer_support'].indexOf(invite.role)!==-1){user.role=invite.role;invite.claimed=true;invite.claimedBy=user.uid;save();audit(user,'staff.invite_claimed','user',user.uid,'Claimed assigned role '+user.role);}
    return user;
  }
  /* ---------- API ---------- */
  var api = {
    mode: "local",

    /* auth */
    async current() { return publicUser(claimLocalInvitation(db().users.find(function (x) { return x.uid === session(); }))); },
    async register(data) {
      var d = db();
      var email = String(data.email || "").trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a valid email address.");
      var previous=d.users.find(function(u){return u.email===email;});
      if(previous && !(previous.status==='invited' && previous.passHash===null))throw new Error("An account with this email already exists.");
      var pending=(d.staffInvites || []).find(function(i){return i.email===email && i.claimed!==true;});
      if (!data.password || data.password.length < 8) throw new Error("Password must be at least 8 characters.");
      var isFirst = !d.users.some(function (u) { return u.role; });
      var u = {
        uid: uid("u"), firstName: String(data.firstName || "").trim(), lastName: String(data.lastName || "").trim(),
        email: email, phone: String(data.phone || "").trim(), passHash: hashPw(data.password),
        status: "active", emailVerified: true, role: isFirst ? "super_admin" : (pending?pending.role:null), createdAt: Date.now()
      };
      if(previous)d.users=d.users.filter(function(x){return x.uid!==previous.uid;});
      if(pending){pending.claimed=true;pending.claimedBy=u.uid;}
      d.users.push(u);
      getWallet(u.uid);
      setSession(u.uid);
      save();
      if (isFirst) audit(u, "system.bootstrap", "user", u.uid, "First account bootstrapped as Super Admin");
      return publicUser(u);
    },
    async login(email, password) {
      var u = db().users.find(function (x) { return x.email === String(email || "").trim().toLowerCase(); });
      if (!u || u.passHash !== hashPw(password || "")) throw new Error("Incorrect email or password.");
      if (u.status === "suspended") throw new Error("This account has been suspended. Contact support.");
      setSession(u.uid);
      return publicUser(claimLocalInvitation(u));
    },
    async logout() { setSession(null); },
    async sendVerification() { return true; },
    async resetPassword() { return true; },

    /* profile */
    async updateProfile(patch) {
      var u = requireUser();
      ["firstName", "lastName", "phone"].forEach(function (k) { if (patch[k] !== undefined) u[k] = String(patch[k]).trim(); });
      save();
      return publicUser(u);
    },
    async changePassword(current, next) {
      var u = requireUser();
      if (u.passHash !== hashPw(current)) throw new Error("Your current password is incorrect.");
      if (!next || next.length < 8) throw new Error("New password must be at least 8 characters.");
      u.passHash = hashPw(next);
      save();
      return true;
    },

    /* catalog */
    async brands() { return (window.SX_mergeCatalogBrands?window.SX_mergeCatalogBrands(db().brands):db().brands).filter(function(b){return b.isActive;}).map(appleBrandName); },
    async allBrands() { requireAdmin(requireUser()); return db().brands.map(appleBrandName); },
    async rates(opts) {
      opts = opts || {};
      return opts.all ? db().rates.slice() : db().rates.filter(function (r) { return r.isActive; });
    },
    async allRates() { return db().rates.slice(); },
    async createRate(data) {
      var actor = requireAdmin(requireUser());
      var d = db();
      if(data.referenceOnly && data.draftKey){var existingDraft=d.rates.find(function(r){return r.draftKey===data.draftKey;});if(existingDraft)return existingDraft;}
      var rate = Object.assign({
        id: uid("rt"), country: "US", faceCurrency: "USD", payoutCurrency: "NGN",
        isActive: true, effectiveFrom: Date.now(), createdBy: actor.email, version: 1
      }, data);
      var definition=window.SX_COUNTRIES && window.SX_COUNTRIES[rate.country];
      if(window.SX_COUNTRIES && (!definition || definition[1]!==rate.faceCurrency))throw new Error("Select the country's local face currency.");
      if(!isFinite(Number(rate.nairaPerUnit)) || Number(rate.nairaPerUnit)<=0 || !isFinite(Number(rate.minUsd)) || !isFinite(Number(rate.maxUsd)) || Number(rate.minUsd)<=0 || Number(rate.maxUsd)<Number(rate.minUsd))throw new Error("Enter a positive rate and valid card-value limits.");
      if (rate.isActive) {
        d.rates.forEach(function (r) {
          if (r.brandId === rate.brandId && r.cardType === rate.cardType && r.country === rate.country && r.faceCurrency === rate.faceCurrency && r.isActive) r.isActive = false;
        });
        rate.version = d.rates.filter(function (r) { return r.brandId === rate.brandId && r.cardType === rate.cardType; }).reduce(function (mx, r) { return Math.max(mx, r.version || 1); }, 0) + 1;
      }
      d.rates.push(rate);
      save();
      var brand = d.brands.find(function (b) { return b.id === rate.brandId; });
      audit(actor, "rate.created", "rate", rate.id, (brand ? brand.name : rate.brandId) + " " + rate.cardType + " set to ₦" + rate.nairaPerUnit + " per " + rate.faceCurrency + " 1 · " + rate.country);
      return rate;
    },
    async setRateActive(id, active) {
      var actor = requireAdmin(requireUser());
      var r = db().rates.find(function (x) { return x.id === id; });
      if (!r) throw new Error("Rate not found.");
      r.isActive = !!active;
      if (active) r.effectiveFrom = Date.now();
      save();
      audit(actor, active ? "rate.activated" : "rate.deactivated", "rate", id, "Rate " + id + (active ? " activated" : " deactivated"));
      return r;
    },
    async createBrand(data) {
      var actor = requireAdmin(requireUser());
      var b = Object.assign({ id: uid("br"), isActive: true, color: "#001D66", cardBg: "#001D66", cardText: "#FFFFFF", glyph: "SX", regions: "US" }, data);
      db().brands.push(b);
      save();
      audit(actor, "brand.created", "brand", b.id, "Created brand " + b.name);
      return b;
    },
    async updateBrand(id, patch) {
      var actor = requireAdmin(requireUser());
      var b = db().brands.find(function (x) { return x.id === id; });
      if (!b) throw new Error("Brand not found.");
      Object.assign(b, patch);
      save();
      audit(actor, "brand.updated", "brand", id, "Updated brand " + b.name + (patch.isActive === false ? " (deactivated)" : ""));
      return b;
    },

    /* trades — face value in USD, payout in kobo (₦ per $1) */
    async submitTrade(payload) {
      var u = requireUser();
      var d = db();
      var brand = d.brands.find(function (b) { return b.id === payload.brandId && b.isActive; });
      if (!brand) throw new Error("That gift card brand is not available.");
      var rate = d.rates.find(function (r) { return r.id === payload.rateId && r.isActive && r.brandId === payload.brandId; });
      if (!rate) throw new Error("No active rate for this selection. Refresh rates and try again.");
      var usd = Number(payload.denominationUsd);
      if (!isFinite(usd) || usd < rate.minUsd || usd > rate.maxUsd) {
        throw new Error("Card value must be between " + (rate.faceCurrency || "USD") + " " + rate.minUsd + " and " + rate.maxUsd + " for this card.");
      }
      var code=String(payload.giftCardCode || "").trim();
      if(rate.cardType==="e-code" && (code.length<4 || code.length>512))throw new Error("Gift-card code required.");
      if(rate.cardType==="physical" && !(payload.evidence || []).length)throw new Error("Physical card image required.");
      var t = {
        id: uid("tr"), reference: ref("SX"), userId: u.uid,
        brandId: rate.brandId, rateId: rate.id,
        rateSnapshot: { nairaPerUnit: rate.nairaPerUnit, cardType: rate.cardType, country: rate.country, faceCurrency: rate.faceCurrency || "USD" },
        denominationUsd: usd,
        estimatedPayoutMinor: Math.round(usd * rate.nairaPerUnit * 100),
        approvedAmountMinor: null, status: "under_review",
        reviewedBy: null, reviewNote: "",
        evidence: payload.evidence || [], notes: payload.notes || "",
        createdAt: Date.now(), updatedAt: Date.now(),
        history: [{ at: Date.now(), by: u.uid, action: "submitted", note: "" }]
      };
      d.trades.unshift(t);
      if(rate.cardType==="e-code"){d.tradeSecrets=d.tradeSecrets || {};d.tradeSecrets[t.id]={code:code,pin:String(payload.giftCardPin || "").trim(),userId:u.uid};}
      save();
      audit(u, "trade.submitted", "trade", t.id, "Submitted " + t.reference + " · " + brand.name + " " + (rate.faceCurrency || "USD") + " " + usd);
      return t;
    },
    async getTradeSecret(id) {
      var a=requireAdmin(requireUser());
      if(["super_admin","operations_manager","customer_support"].indexOf(a.role)===-1)throw new Error("Reviewer required.");
      var secret=(db().tradeSecrets || {})[id];if(!secret)throw new Error("No e-code stored.");
      audit(a,"trade.ecode_viewed","trade",id,"E-code viewed; code omitted from log");return {code:secret.code,pin:secret.pin};
    },
    async myTrades() {
      var u = requireUser();
      return db().trades.filter(function (t) { return t.userId === u.uid; }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async getTrade(id) {
      var u = requireUser();
      var t = db().trades.find(function (x) { return x.id === id; });
      if (!t) throw new Error("Trade not found.");
      if (t.userId !== u.uid && !u.role) throw new Error("Not permitted.");
      return t;
    },
    async allTrades(filter) {
      requireAdmin(requireUser());
      filter = filter || {};
      return db().trades.filter(function (t) {
        if (filter.status && filter.status !== "all" && t.status !== filter.status) return false;
        if (filter.q) {
          var q = filter.q.toLowerCase();
          if ((t.reference + " " + t.userId).toLowerCase().indexOf(q) === -1) return false;
        }
        return true;
      }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async decideTrade(id, action, payload) {
      var actor = requireAdmin(requireUser());
      var d = db();
      var t = d.trades.find(function (x) { return x.id === id; });
      if (!t) throw new Error("Trade not found.");
      var now = Date.now();
      if (action === "approve") {
        if (t.status === "approved_and_credited") return t; // idempotent
        if (["rejected", "cancelled"].indexOf(t.status) !== -1) throw new Error("Cannot approve a " + t.status.replace("_", " ") + " trade.");
        var amount = payload && payload.amountMinor ? payload.amountMinor : t.estimatedPayoutMinor;
        var w = getWallet(t.userId);
        w.availableMinor += amount;
        t.approvedAmountMinor = amount;
        t.status = "approved_and_credited";
        t.reviewedBy = actor.uid;
        t.reviewNote = (payload && payload.note) || "";
        t.updatedAt = now;
        t.history.push({ at: now, by: actor.uid, action: "approved", note: t.reviewNote });
        var key = "trade-credit-" + t.id;
        if (!d.walletTransactions.some(function (x) { return x.idempotencyKey === key; })) {
          var brand = d.brands.find(function (b) { return b.id === t.brandId; });
          d.walletTransactions.unshift({
            id: uid("wtx"), userId: t.userId, type: "trade_credit", refId: t.id, direction: "credit",
            amountMinor: amount, currency: "NGN", idempotencyKey: key,
            description: "Trade " + t.reference + " · " + (brand ? brand.name : "") + " $" + t.denominationUsd + " approved",
            status: "posted", createdAt: now
          });
          touchWallet(t.userId);
        }
        audit(actor, "trade.approved", "trade", t.id, "Approved " + t.reference + " · credited wallet");
      } else if (action === "reject") {
        if (!payload || !payload.reason) throw new Error("A rejection reason is required.");
        t.status = "rejected"; t.reviewedBy = actor.uid; t.reviewNote = payload.reason; t.updatedAt = now;
        t.history.push({ at: now, by: actor.uid, action: "rejected", note: payload.reason });
        audit(actor, "trade.rejected", "trade", t.id, "Rejected " + t.reference);
      } else if (action === "request_info") {
        if (!payload || !payload.message) throw new Error("A message to the customer is required.");
        t.status = "needs_information"; t.reviewedBy = actor.uid; t.reviewNote = payload.message; t.updatedAt = now;
        t.history.push({ at: now, by: actor.uid, action: "requested_info", note: payload.message });
        audit(actor, "trade.requested_info", "trade", t.id, "Requested more information for " + t.reference);
      } else throw new Error("Unknown action.");
      save();
      return t;
    },
    async cancelTrade(id) {
      var u = requireUser();
      var t = db().trades.find(function (x) { return x.id === id && x.userId === u.uid; });
      if (!t) throw new Error("Trade not found.");
      if (["under_review", "needs_information", "submitted"].indexOf(t.status) === -1) throw new Error("This trade can no longer be cancelled.");
      t.status = "cancelled"; t.updatedAt = Date.now();
      t.history.push({ at: Date.now(), by: u.uid, action: "cancelled", note: "" });
      save();
      return t;
    },

    /* wallet */
    async myWallet() { return getWallet(requireUser().uid); },
    async myWalletTransactions() {
      var u = requireUser();
      return db().walletTransactions.filter(function (x) { return x.userId === u.uid; }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async allWalletTransactions(filter) {
      requireAdmin(requireUser());
      filter = filter || {};
      return db().walletTransactions.filter(function (x) {
        if (filter.userId && x.userId !== filter.userId) return false;
        if (filter.type && filter.type !== "all" && x.type !== filter.type) return false;
        return true;
      }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async adjustWallet(payload) {
      var actor = requireAdmin(requireUser());
      if (!payload || !payload.reason) throw new Error("A reason is required for manual adjustments.");
      var d = db();
      var w = getWallet(payload.userId);
      var amount = Math.abs(Math.round(payload.amountMinor));
      if (!amount) throw new Error("Adjustment amount must be non-zero.");
      if (payload.direction === "debit" && w.availableMinor < amount) throw new Error("Customer available balance is insufficient for a debit adjustment.");
      w.availableMinor += payload.direction === "credit" ? amount : -amount;
      d.walletTransactions.unshift({
        id: uid("wtx"), userId: payload.userId, type: "admin_adjustment", refId: null,
        direction: payload.direction, amountMinor: amount, currency: "NGN",
        idempotencyKey: "adjust-" + uid("x"), description: "Manual adjustment · " + payload.reason,
        status: "posted", createdAt: Date.now()
      });
      touchWallet(payload.userId);
      save();
      audit(actor, "wallet.adjusted", "user", payload.userId, (payload.direction === "credit" ? "Credited" : "Debited") + " · reason: " + payload.reason);
      return getWallet(payload.userId);
    },

    /* banks */
    async customerWallets() {
      var a=requireAdmin(requireUser());if(a.role!=="super_admin") throw new Error("Super admin required.");return db().wallets;
    },
    async customerFinancials(id) {
      var a=requireAdmin(requireUser());if(a.role!=="super_admin") throw new Error("Super admin required.");
      audit(a,"customer.financial_details_viewed","user",id,"Viewed financial details");
      return {wallet:db().wallets.find(function(w){return w.userId===id;}) || null,banks:db().banks.filter(function(b){return b.userId===id;})};
    },
    async replaceBankAccount(id,data) {
      var u=requireUser(),d=db(),index=d.banks.findIndex(function(b){return b.id===id && b.userId===u.uid;});
      if(index<0)throw new Error("Bank account not found.");
      if(!/^\d{10}$/.test(String(data.accountNumber || "")))throw new Error("Enter ten digits.");
      var next=Object.assign({},data,{id:uid("bank"),userId:u.uid,isDefault:d.banks[index].isDefault,verificationState:"unverified",createdAt:Date.now()});
      d.banks.splice(index,1,next);save();audit(u,"bank.replaced","bank_account",next.id,"Replaced bank details");return next;
    },
    async myBankAccounts() { var u = requireUser(); return db().banks.filter(function (b) { return b.userId === u.uid; }); },
    async addBankAccount(data) {
      var u = requireUser();
      var d = db();
      var b = {
        id: uid("bank"), userId: u.uid, bankName: data.bankName, bankCode: data.bankCode,
        accountNumber: String(data.accountNumber).replace(/\s+/g, ""), accountName: data.accountName, bankCodeScheme:data.bankCodeScheme || "legacy",
        verificationState: "verified", isDefault: d.banks.filter(function (x) { return x.userId === u.uid; }).length === 0,
        createdAt: Date.now()
      };
      d.banks.push(b);
      save();
      audit(u, "bank.added", "bank_account", b.id, "Added bank account · " + b.bankName);
      return b;
    },
    async setDefaultBank(id) {
      var u = requireUser();
      db().banks.forEach(function (b) { if (b.userId === u.uid) b.isDefault = b.id === id; });
      save();
      return true;
    },
    async deleteBank(id) {
      var u = requireUser();
      var d = db();
      var i = d.banks.findIndex(function (b) { return b.id === id && b.userId === u.uid; });
      if (i === -1) throw new Error("Account not found.");
      d.banks.splice(i, 1);
      save();
      return true;
    },

    /* withdrawals */
    async createWithdrawal(payload) {
      var u = requireUser();
      var d = db();
      var bank = d.banks.find(function (b) { return b.id === payload.bankAccountId && b.userId === u.uid; });
      if (!bank) throw new Error("Select a valid bank account.");
      var amount = Math.round(payload.amountMinor);
      if (!Number.isSafeInteger(amount) || amount < 100000) throw new Error("Minimum withdrawal is ₦1,000.00.");
      var w = getWallet(u.uid);
      if (w.availableMinor < amount) throw new Error("Amount exceeds your available balance.");
      w.availableMinor -= amount;
      w.pendingMinor += amount;
      var wd = {
        id: uid("wd"), reference: ref("WD"), userId: u.uid, bankAccountId: bank.id,
        bankName: bank.bankName, bankAccountNumber: bank.accountNumber, bankAccountName:bank.accountName, bankCode:bank.bankCode,
        amountMinor: amount, feeMinor: 0, netMinor: amount, status: "pending_verification",
        reviewedBy: null, processedAt: null,
        otp: { code: String(Math.floor(100000 + Math.random() * 900000)), expiresAt: Date.now() + 10 * 60e3, attempts: 0, maxAttempts: 3, verifiedAt: null },
        reviewNote: "", createdAt: Date.now(), updatedAt: Date.now(),
        history: [{ at: Date.now(), by: u.uid, action: "requested", note: "" }]
      };
      d.withdrawals.unshift(wd);
      d.walletTransactions.unshift({
        id: uid("wtx"), userId: u.uid, type: "withdrawal_reserve", refId: wd.id, direction: "debit",
        amountMinor: amount, currency: "NGN", idempotencyKey: "wd-reserve-" + wd.id,
        description: "Withdrawal " + wd.reference + " reserved", status: "posted", createdAt: Date.now()
      });
      touchWallet(u.uid);
      save();
      audit(u, "withdrawal.requested", "withdrawal", wd.id, "Requested " + wd.reference);
      return wd;
    },
    async myWithdrawals() {
      var u = requireUser();
      return db().withdrawals.filter(function (x) { return x.userId === u.uid; }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async allWithdrawals(filter) {
      requireAdmin(requireUser());
      filter = filter || {};
      return db().withdrawals.filter(function (x) {
        if (filter.status && filter.status !== "all" && x.status !== filter.status) return false;
        return true;
      }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async verifyWithdrawalOtp(payload) {
      var u = requireUser();
      var wd = db().withdrawals.find(function (x) { return x.id === payload.withdrawalId && x.userId === u.uid; });
      if (!wd) throw new Error("Withdrawal not found.");
      if (wd.status !== "pending_verification") throw new Error("This withdrawal is not awaiting verification.");
      if (!wd.otp) throw new Error("No verification code is pending.");
      if (Date.now() > wd.otp.expiresAt) { wd.updatedAt = Date.now(); save(); throw new Error("That code has expired. Request a new code."); }
      if (wd.otp.attempts >= wd.otp.maxAttempts) { wd.otp = null; save(); throw new Error("Too many incorrect attempts. Contact support to re-issue a code."); }
      wd.otp.attempts += 1;
      if (String(payload.code).trim() !== wd.otp.code) { save(); throw new Error("Incorrect code. " + (wd.otp.maxAttempts - wd.otp.attempts) + " attempt(s) left."); }
      wd.otp.verifiedAt = Date.now();
      wd.otp.code = null; // single use
      wd.status = "pending_approval";
      wd.updatedAt = Date.now();
      wd.history.push({ at: Date.now(), by: u.uid, action: "otp_verified", note: "" });
      save();
      return wd;
    },
    async resendWithdrawalOtp(withdrawalId) {
      var u = requireUser();
      var wd = db().withdrawals.find(function (x) { return x.id === withdrawalId && x.userId === u.uid; });
      if (!wd || wd.status !== "pending_verification") throw new Error("No pending verification for this withdrawal.");
      wd.otp = { code: String(Math.floor(100000 + Math.random() * 900000)), expiresAt: Date.now() + 10 * 60e3, attempts: 0, maxAttempts: 3, verifiedAt: null };
      wd.updatedAt = Date.now();
      save();
      return wd;
    },
    async decideWithdrawal(id, action, payload) {
      var actor = requireAdmin(requireUser());
      var d = db();
      var wd = d.withdrawals.find(function (x) { return x.id === id; });
      if (!wd) throw new Error("Withdrawal not found.");
      var w = getWallet(wd.userId);
      var now = Date.now();
      function releaseFunds(note) {
        w.pendingMinor = Math.max(0, w.pendingMinor - wd.amountMinor);
        w.availableMinor += wd.amountMinor;
        var key = "wd-release-" + wd.id;
        if (!d.walletTransactions.some(function (x) { return x.idempotencyKey === key; })) {
          d.walletTransactions.unshift({
            id: uid("wtx"), userId: wd.userId, type: "withdrawal_release", refId: wd.id, direction: "credit",
            amountMinor: wd.amountMinor, currency: "NGN", idempotencyKey: key,
            description: "Withdrawal " + wd.reference + " · funds released " + (note || ""), status: "posted", createdAt: now
          });
        }
        touchWallet(wd.userId);
      }
      if (action === "approve") {
        if (wd.status !== "pending_approval") throw new Error("Only OTP-verified withdrawals awaiting approval can be approved.");
        wd.status = "processing"; wd.reviewedBy = actor.uid; wd.updatedAt = now;
        wd.history.push({ at: now, by: actor.uid, action: "approved", note: (payload && payload.note) || "" });
        audit(actor, "withdrawal.approved", "withdrawal", wd.id, "Approved " + wd.reference);
      } else if (action === "paid") {
        if (wd.status !== "processing") throw new Error("Only withdrawals in processing can be marked paid.");
        wd.status = "successful"; wd.processedAt = now; wd.reviewedBy = actor.uid;
        wd.reviewNote = (payload && payload.note) || ""; wd.updatedAt = now;
        w.pendingMinor = Math.max(0, w.pendingMinor - wd.amountMinor);
        var pkey = "wd-payout-" + wd.id;
        if (!d.walletTransactions.some(function (x) { return x.idempotencyKey === pkey; })) {
          d.walletTransactions.unshift({
            id: uid("wtx"), userId: wd.userId, type: "withdrawal_payout", refId: wd.id, direction: "debit",
            amountMinor: wd.amountMinor, currency: "NGN", idempotencyKey: pkey,
            description: "Withdrawal " + wd.reference + " paid to bank", status: "posted", createdAt: now
          });
        }
        wd.history.push({ at: now, by: actor.uid, action: "paid", note: wd.reviewNote });
        touchWallet(wd.userId);
        audit(actor, "withdrawal.paid", "withdrawal", wd.id, "Marked " + wd.reference + " successful");
      } else if (action === "failed") {
        if (wd.status !== "processing") throw new Error("Only withdrawals in processing can be marked failed.");
        wd.status = "failed"; wd.reviewedBy = actor.uid;
        wd.reviewNote = (payload && payload.note) || "Payout failed."; wd.updatedAt = now;
        wd.history.push({ at: now, by: actor.uid, action: "failed", note: wd.reviewNote });
        releaseFunds("(failed payout)");
        audit(actor, "withdrawal.failed", "withdrawal", wd.id, "Marked " + wd.reference + " failed · funds released");
      } else if (action === "reject") {
        if (!payload || !payload.reason) throw new Error("A rejection reason is required.");
        if (["pending_approval", "processing"].indexOf(wd.status) === -1) throw new Error("This withdrawal cannot be rejected now.");
        wd.status = "rejected"; wd.reviewedBy = actor.uid; wd.reviewNote = payload.reason; wd.updatedAt = now;
        wd.history.push({ at: now, by: actor.uid, action: "rejected", note: payload.reason });
        releaseFunds("(rejected)");
        audit(actor, "withdrawal.rejected", "withdrawal", wd.id, "Rejected " + wd.reference + " · funds released");
      } else throw new Error("Unknown action.");
      save();
      return wd;
    },

    /* admin */
    async users() {
      requireAdmin(requireUser());
      return db().users.map(publicUser).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async setUserStatus(uidv, status) {
      var actor = requireAdmin(requireUser());
      var u = db().users.find(function (x) { return x.uid === uidv; });
      if (!u) throw new Error("User not found.");
      if (u.uid === actor.uid) throw new Error("You cannot change your own account status.");
      u.status = status === "suspended" ? "suspended" : "active";
      save();
      audit(actor, "user." + u.status, "user", u.uid, (u.status === "suspended" ? "Suspended " : "Reactivated ") + u.email);
      return publicUser(u);
    },
    async staff() {
      requireAdmin(requireUser());
      return db().users.filter(function (u) { return u.role; }).map(function (u) {
        return { uid: u.uid, email: u.email, name: u.firstName + " " + u.lastName, role: u.role, status: u.status, createdAt: u.createdAt };
      }).concat((db().staffInvites || []).filter(function(i){return i.claimed!==true && !db().users.some(function(u){return u.email===i.email && u.role;});}).map(function(i){return {uid:null,email:i.email,name:i.name || '',role:i.role,status:'invited',createdAt:i.invitedAt};}));
    },
    async inviteStaff(data) {
      if(data.role==="super_admin")throw new Error("A second super admin is not allowed.");
      var actor = requireAdmin(requireUser());
      if (actor.role !== "super_admin") throw new Error("Only a Super Admin can invite staff.");
      var d = db();
      var email = String(data.email || "").trim().toLowerCase();
      if (!email) throw new Error("Email is required.");
      var existing = d.users.find(function (u) { return u.email === email; });
      if(existing && existing.role)throw new Error("That user is already staff.");
      d.staffInvites=d.staffInvites || [];
      var invite=d.staffInvites.find(function(i){return i.email===email && i.claimed!==true;});
      if(!invite){invite={email:email};d.staffInvites.push(invite);}
      Object.assign(invite,{name:data.name || '',role:data.role,invitedAt:Date.now(),invitedBy:actor.email,claimed:false});
      save();audit(actor,'staff.invited','user',email,'Invited '+email+' as '+data.role);
      return {uid:null,email:email,name:data.name || '',role:data.role,status:'invited'};
    },
    async setStaffRole(uidv, role) {
      if(role==="super_admin")throw new Error("A second super admin is not allowed.");
      var actor = requireAdmin(requireUser());
      if (actor.role !== "super_admin") throw new Error("Only a Super Admin can change staff roles.");
      var u = db().users.find(function (x) { return x.uid === uidv; });
      if (!u) throw new Error("User not found.");
      u.role = role || null;
      save();
      audit(actor, "staff.role_changed", "user", uidv, "Role for " + u.email + " set to " + (role || "none"));
      return publicUser(u);
    },
    async auditLogs(filter) {
      requireAdmin(requireUser());
      filter = filter || {};
      return db().auditLogs.filter(function (l) {
        if (filter.action && l.action.indexOf(filter.action) !== 0) return false;
        return true;
      }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },
    async stats() {
      requireAdmin(requireUser());
      var d = db();
      var customers = d.users.filter(function (u) { return !u.role; });
      var pendingTrades = d.trades.filter(function (t) { return t.status === "under_review"; }).length;
      var approvedVolume = d.trades.filter(function (t) { return t.status === "approved_and_credited"; })
        .reduce(function (s, t) { return s + (t.approvedAmountMinor || 0); }, 0);
      var liabilities = d.wallets.reduce(function (s, w) { return s + w.availableMinor + w.pendingMinor; }, 0);
      var pendingWd = d.withdrawals.filter(function (w) {
        return ["pending_verification", "pending_approval", "processing"].indexOf(w.status) !== -1;
      }).length;
      return {
        customers: customers.length, tradesTotal: d.trades.length, pendingTrades: pendingTrades,
        approvedVolumeMinor: approvedVolume, walletLiabilitiesMinor: liabilities, pendingWithdrawals: pendingWd
      };
    },

    _reset: reset,
    _seedCatalog: function () { var s = seedCatalog(); return { brands: s.brands, rates: s.rates }; }
  };

  window.SXLocal = api;
})();