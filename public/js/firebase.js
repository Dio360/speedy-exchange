/* ============================================================
   SpeedyExchange — firebase.js
   Shared core: namespace, formatting utils, toasts, modals,
   Firebase initialisation and the SX.api facade.

   Two run modes:
   · local    — no firebase-config.js values present; the app runs
                entirely on window.SXLocal (browser-local backend).
   · firebase — real config present; loads the Firebase JS SDK v10
                from CDN and runs on Firebase Auth + Firestore with
                transactional writes enforced by firestore.rules
                (free-plan build: no Cloud Functions). Card evidence
                photos upload to Cloudinary (unsigned preset).
   ============================================================ */
(function () {
  "use strict";

  var SX = (window.SX = window.SX || {});

  /* ================= utils ================= */
  var util = (SX.util = {
    qs: function (sel, root) { return (root || document).querySelector(sel); },
    qsa: function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); },

    naira: function (minor) {
      var n = (Number(minor) || 0) / 100;
      return "₦" + n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },
    nairaPlain: function (minor) {
      var n = (Number(minor) || 0) / 100;
      return n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },
    pct: function (perUnit) { return (Number(perUnit) * 100).toFixed(1).replace(/\.0$/, "") + "%"; },

    fmtDate: function (ts) {
      if (!ts) return "—";
      var d = new Date(ts);
      return d.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
    },
    fmtDateTime: function (ts) {
      if (!ts) return "—";
      var d = new Date(ts);
      return d.toLocaleDateString("en-NG", { day: "numeric", month: "short" }) + ", " +
        d.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });
    },
    timeAgo: function (ts) {
      if (!ts) return "—";
      var s = Math.floor((Date.now() - Number(ts)) / 1000);
      if (s < 60) return "just now";
      var m = Math.floor(s / 60); if (m < 60) return m + "m ago";
      var h = Math.floor(m / 60); if (h < 24) return h + "h ago";
      var d = Math.floor(h / 24); if (d < 30) return d + "d ago";
      return util.fmtDate(ts);
    },
    initials: function (first, last) {
      return ((first || "?").charAt(0) + (last || "").charAt(0)).toUpperCase();
    },
    esc: function (s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    },
    uid: function (p) { return (p || "id") + "_" + Math.random().toString(36).slice(2, 10); },
    debounce: function (fn, ms) {
      var t; return function () {
        var args = arguments, ctx = this;
        clearTimeout(t); t = setTimeout(function () { fn.apply(ctx, args); }, ms || 250);
      };
    },
    parseNairaInput: function (str) {
      // "12,500.50" -> 1250050 kobo
      var cleaned = String(str || "").replace(/[₦,\s]/g, "");
      if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
      var n = Number(cleaned);
      var minor = Math.round(n * 100);
      return Number.isSafeInteger(minor) ? minor : null;
    }
  });

  /* ================= status metadata ================= */
  SX.tradeStatus = {
    submitted: { label: "Submitted", cls: "pill-neutral" },
    under_review: { label: "Under review", cls: "pill-amber" },
    needs_information: { label: "Needs information", cls: "pill-blue" },
    approved_and_credited: { label: "Approved & credited", cls: "pill-green" },
    rejected: { label: "Rejected", cls: "pill-red" },
    cancelled: { label: "Cancelled", cls: "pill-neutral" }
  };
  SX.wdStatus = {
    pending_verification: { label: "Verify your identity", cls: "pill-blue" },
    pending_approval: { label: "Pending approval", cls: "pill-amber" },
    processing: { label: "Processing", cls: "pill-violet" },
    successful: { label: "Successful", cls: "pill-green" },
    failed: { label: "Failed · funds released", cls: "pill-red" },
    rejected: { label: "Rejected · funds released", cls: "pill-red" }
  };
  SX.statusPill = function (map, status) {
    var m = map[status] || { label: status || "—", cls: "pill-neutral" };
    return '<span class="pill ' + m.cls + '"><span class="dot"></span>' + util.esc(m.label) + "</span>";
  };

  SX.adminPages={super_admin:['index','users','trades','withdrawals','brands','rates','wallets','staff','audit'],operations_manager:['trades','users','wallets','audit'],rate_manager:['rates','brands','audit'],finance_officer:['withdrawals','wallets','audit'],customer_support:['users','trades','wallets','audit']};
  SX.staffHome=function(user){var pages=user && SX.adminPages[user.role];return 'admin/'+(pages?pages[0]:'index')+'.html';};
  SX.accountDestination=function(user,next){
    var pages=user && SX.adminPages[user.role];
    if(pages){var match=/^admin\/([a-z-]+)\.html(?:\?[^#]*)?$/.exec(next || '');return match && pages.indexOf(match[1])!==-1?next:SX.staffHome(user);}
    return /^dashboard\/[a-z-]+\.html(?:\?[^#]*)?$/.test(next || '')?next:'dashboard/index.html';
  };

  /* ================= brand monogram ================= */
  SX.brandLogo = function (brand, size) {
    if (!brand) return '<div class="mono-logo ' + (size || "") + '" style="background:#7C8A82">?</div>';
    var cls = "mono-logo" + (size ? " " + size : "");
    var key=brand.slug==="app-store-itunes"?"itunes":(brand.slug || brand.id);
    if(window.SX_BRAND_ICONS && window.SX_BRAND_ICONS[key])return '<div class="'+cls+' brand-symbol" aria-hidden="true">'+window.SX_BRAND_ICONS[key]+'</div>';

    return '<div class="' + cls + '" style="background:' + util.esc(brand.color || "#001D66") + ';color:' + (/^#fff(fff)?$/i.test(brand.color || "") ? "#001D66" : "#FFFFFF") + '">' +
      util.esc(brand.glyph || brand.name.slice(0, 2)) + "</div>";
  };

  /* ================= toasts ================= */
  SX.toast = function (title, msg, type, ms) {
    var root = document.getElementById("toast-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "toast-root";
      document.body.appendChild(root);
    }
    var el = document.createElement("div");
    el.className = "toast " + (type || "");
    el.innerHTML = "<div><b>" + util.esc(title) + "</b>" + (msg ? "<span>" + util.esc(msg) + "</span>" : "") + "</div>";
    root.appendChild(el);
    setTimeout(function () {
      el.style.opacity = "0";
      el.style.transition = "opacity .25s";
      setTimeout(function () { el.remove(); }, 260);
    }, ms || 3800);
    return el;
  };

  /* ================= modal ================= */
  SX.modal = function (opts) {
    return new Promise(function (resolve) {
      var previousFocus = document.activeElement;
      var busy = false;
      var backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop";
      var actions = (opts.actions || []).map(function (a, i) {
        return '<button class="btn ' + (a.cls || "btn-outline") + '" data-act="' + i + '">' + util.esc(a.label) + "</button>";
      }).join("");
      backdrop.innerHTML =
        '<div class="modal ' + (opts.wide ? "wide" : "") + '" role="dialog" aria-modal="true">' +
        '<div class="modal-head"><div><h3>' + util.esc(opts.title || "") + "</h3>" +
        (opts.sub ? "<p>" + util.esc(opts.sub) + "</p>" : "") + "</div></div>" +
        '<div class="modal-body">' + (opts.body || "") + "</div>" +
        (actions ? '<div class="modal-foot">' + actions + "</div>" : "") +
        "</div>";
      document.body.appendChild(backdrop);
      var heading = backdrop.querySelector("h3");
      heading.id = util.uid("dialog");
      backdrop.querySelector('[role="dialog"]').setAttribute("aria-labelledby", heading.id);
      function close(val) {
        backdrop.remove(); document.removeEventListener("keydown", onKey);
        if (previousFocus && previousFocus.isConnected) previousFocus.focus();
        resolve(val);
      }
      function onKey(e) {
        if (e.key === "Escape" && !busy) { e.preventDefault(); close(null); }
        if (e.key !== "Tab") return;
        var els = util.qsa('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]', backdrop);
        if (!els.length) { e.preventDefault(); return; }
        var first = els[0], last = els[els.length - 1];
        if (e.shiftKey && (document.activeElement === first || !backdrop.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      document.addEventListener("keydown", onKey);
      backdrop.addEventListener("click", function (e) { if (e.target === backdrop && !busy) close(null); });
      util.qsa("[data-act]", backdrop).forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (busy) return;
          var a = opts.actions[Number(btn.dataset.act)];
          if (a.onClick) {
            var v = a.onClick(backdrop);
            if (v && typeof v.then === "function") {
              // async action: keep the modal open until it resolves;
              // resolving with false keeps it open (e.g. validation error)
              busy = true;
              var buttons = util.qsa("[data-act]", backdrop);
              buttons.forEach(function (b) { b.disabled = true; });
              backdrop.setAttribute("aria-busy", "true");
              function release() { busy = false; buttons.forEach(function (b) { b.disabled = false; }); backdrop.removeAttribute("aria-busy"); }
              v.then(function (res) { release(); if (res !== false) close(res); })
               .catch(function (err) { release(); SX.toast("Action failed", err.message || "Please try again.", "error"); });
            } else if (v !== false) close(v);
          } else close(a.value);
        });
      });
      if (opts.onOpen) opts.onOpen(backdrop);
      var focusEl = backdrop.querySelector("input,textarea,select,button");
      if (focusEl) focusEl.focus();
    });
  };
  SX.confirm = function (opts) {
    opts = opts || {};
    return SX.modal({
      title: opts.title || "Are you sure?",
      sub: opts.sub,
      body: opts.body || "",
      actions: [
        { label: opts.cancelLabel || "Cancel", cls: "btn-outline", value: false },
        { label: opts.confirmLabel || "Confirm", cls: opts.danger ? "btn-danger" : "btn-primary", value: true }
      ]
    }).then(function (v) { return !!v; });
  };

  function withTimeout(promise, label, ms) {
    var timer;
    return Promise.race([promise,new Promise(function(_,reject){timer=setTimeout(function(){
      reject(new Error(label + " timed out. Check your connection and retry."));
    },ms || 15000);})]).finally(function(){clearTimeout(timer);});
  }
  SX.withTimeout = withTimeout;

  /* ================= firebase init ================= */
  var cfg = window.SX_FIREBASE_CONFIG || null;
  var configOk = cfg && cfg.apiKey && String(cfg.apiKey).indexOf("PASTE") === -1 && cfg.projectId;

  SX.mode = configOk ? "firebase" : "local";

  var F = { app: null, auth: null, db: null, sdk: null };

  SX.api = {
    mode: SX.mode,
    ready: (async function () {
      if (SX.mode === "local") return "local";
      try {
        var V = "10.12.2";
        var base = "https://www.gstatic.com/firebasejs/" + V + "/";
        var sdk = await withTimeout(Promise.all([
          import(base + "firebase-app.js"),
          import(base + "firebase-auth.js"),
          import(base + "firebase-firestore.js")
        ]), "Firebase connection", 20000);
        F.app = sdk[0].initializeApp(cfg);
        F.auth = sdk[1].getAuth(F.app);
        F.db = sdk[2].getFirestore(F.app);
        F.sdk = { fs: sdk[2], auth: sdk[1] };
        return "firebase";
      } catch (e) {
        console.error("[SpeedyExchange] Firebase connection failed:", e);
        SX.initError = new Error("Unable to connect to Firebase. Check your internet connection or browser blocking settings, then retry.");
        return "firebase-error";
      }
    })()
  };

  /* ================= api facade ================= */
  var local = window.SXLocal;

  function d(fn) { return function () { return local[fn].apply(local, arguments); }; }

  var api = SX.api;

  /* Map raw backend errors to human sentences — Firestore surfaces
     configuration problems (rules not deployed, missing indexes,
     database not enabled) as cryptic gRPC messages. */
  function mapErr(e) {
    var m = String((e && e.message) || e || "");
    if (/Missing or insufficient permissions/i.test(m)) {
      var err1 = new Error("Permission denied. Check your signed-in account and the deployed Firestore rules. Do not weaken the rules.");
      err1.code = e && e.code; throw err1;
    }
    if (/requires an index/i.test(m)) {
      var err2 = new Error("The database needs a compound index — deploy the project (\`firebase deploy\`) or open the link inside the console error and create it.");
      err2.code = e && e.code; throw err2;
    }
    if (/has not been enabled|Cloud Firestore API|database.*not found/i.test(m)) {
      var err3 = new Error("The Firebase backend is not enabled for this project yet — create the Firestore database in the console, then deploy.");
      err3.code = e && e.code; throw err3;
    }
    return e;
  }

  // Preserve existing catalog/rate IDs while correcting legacy display names.
  function appleBrandName(b) {
    if(b.id === "itunes") return Object.assign({}, b, {name:"Apple/iTunes"});
    return b;
  }

  // local-mode passthroughs
  [
    "register", "login", "logout", "resetPassword",
    "updateProfile", "changePassword",
    "brands", "allBrands", "rates", "allRates", "createRate", "setRateActive",
    "createBrand", "updateBrand",
    "submitTrade", "getTradeSecret", "myTrades", "getTrade", "allTrades", "decideTrade", "cancelTrade",
    "myWallet", "myWalletTransactions", "allWalletTransactions", "adjustWallet",
    "myBankAccounts", "addBankAccount", "replaceBankAccount", "setDefaultBank", "deleteBank", "customerFinancials", "customerWallets",
    "createWithdrawal", "myWithdrawals", "allWithdrawals", "verifyWithdrawalOtp",
    "resendWithdrawalOtp", "verifyWithdrawalIdentity", "decideWithdrawal",
    "users", "setUserStatus", "staff", "inviteStaff", "setStaffRole",
    "auditLogs", "stats"
  ].forEach(function (name) {
    api[name] = function () {
      if (SX.mode === "local") return local[name].apply(local, arguments);
      return firebaseOp(name, arguments).catch(function (e) { throw mapErr(e); });
    };
  });

  api.reauthenticate = async function (password) {
    if (SX.mode === "local") throw new Error("Secure withdrawal verification requires Firebase sign-in.");
    var user = F.auth.currentUser;
    if (!user) throw new Error("Please sign in again.");
    try {
      if (user.providerData.some(function (p) { return p.providerId === "password"; })) {
        if (!password) throw new Error("Enter your current password.");
        await F.sdk.auth.reauthenticateWithCredential(user,
          F.sdk.auth.EmailAuthProvider.credential(user.email, password));
      } else if (user.providerData.some(function (p) { return p.providerId === "google.com"; })) {
        await F.sdk.auth.reauthenticateWithPopup(user, new F.sdk.auth.GoogleAuthProvider());
      } else throw new Error("This sign-in provider does not support withdrawal verification.");
      await user.getIdToken(true);
      return true;
    } catch (e) { throw mapErr(e); }
  };
  api.usesPassword = function () {
    return !!(F.auth && F.auth.currentUser && F.auth.currentUser.providerData.some(function (p) {
      return p.providerId === "password";
    }));
  };

  async function emailBackend(path, payload) {
    if (SX.mode !== "firebase" || !F.auth.currentUser) throw new Error("Sign in with Firebase to verify your email.");
    var token = await F.auth.currentUser.getIdToken();
    var base = window.SX_EMAIL_API || "https://speedyexchange-api.speedyexchange-notifications.workers.dev";
    var res = await fetch(base + path, {method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer " + token},body:JSON.stringify(payload)});
    var data;
    try { data=await res.json(); } catch (_) { throw new Error("Email verification service is unavailable."); }
    if (!res.ok || !data.ok) throw new Error(data.error || "Email verification failed.");
    return data;
  }
  api.requestWithdrawalCode = function (payload) { return emailBackend("/otp/request",payload); };
  api.verifyWithdrawalCode = function (payload) { return emailBackend("/otp/verify",payload); };

  api.requestAdminEmailChange = async function(newEmail,password) {
    if(SX.mode!=="firebase") throw new Error("Email changes require Firebase.");
    var actor=await guardAdmin();
    if(actor.role!=="super_admin") throw new Error("Only the existing super admin can change this email.");
    newEmail=String(newEmail || "").trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) throw new Error("Enter a valid new email address.");
    await api.reauthenticate(password);
    await F.sdk.auth.verifyBeforeUpdateEmail(F.auth.currentUser,newEmail);
    return true;
  };

  api.current = async function () {
    await api.ready;
    if (SX.mode === "local") return local.current();
    return firebaseCurrent().catch(function (e) { throw mapErr(e); });
  };
  api.refreshCurrent = async function(){
    await api.ready;
    if(SX.initError)throw SX.initError;
    if(SX.mode==='local')return local.current();
    if(F.auth.authStateReady)await withTimeout(F.auth.authStateReady(),'Sign-in restoration');
    var u=F.auth.currentUser;
    if(!u)return firebaseCurrent();
    await withTimeout(F.sdk.auth.reload(u),'Verification refresh');
    await withTimeout(u.getIdToken(true),'Verified session refresh');
    delete profileReads[u.uid];
    return firebaseCurrent();
  };
  api.staffAccessInfo=async function(){
    var user=await api.refreshCurrent();
    if(!user)return {user:null,state:'signed_out'};
    if(user.role)return {user:user,state:'assigned',assignedRole:user.role};
    if(SX.mode==='local')return {user:user,state:'none'};
    var fs=FS(),email=String(user.email || '').toLowerCase();
    var invite=await withTimeout((fs.getDocFromServer || fs.getDoc)(fs.doc(F.db,'staffInvites',email)),'Staff access check');
    return {user:user,state:invite.exists()?(invite.data().claimed?'claimed':'pending'):'none',assignedRole:invite.exists()?invite.data().role:null};
  };
  api.sendVerification = async function () {
    await api.ready;
    if (SX.mode === "local") return local.sendVerification();
    var u = F.auth.currentUser;
    if (!u) throw new Error("Not signed in.");
    await F.sdk.auth.sendEmailVerification(u);
    return true;
  };
  api.googleSignIn = async function () {
    if (SX.mode !== "firebase") {
      throw new Error("Google sign-in activates once a Firebase project is connected (README → Going live with Firebase). Email registration works right now.");
    }
    await api.ready;
    var provider = new F.sdk.auth.GoogleAuthProvider();
    var cred = await F.sdk.auth.signInWithPopup(F.auth, provider);
    await ensureProfile(cred.user, {});
    return firebaseCurrent();
  };
  api.ready = api.ready;

  /* ---------- firebase-mode implementations ---------- */

  function fromSnap(doc) {
    var o = doc.data() || {};
    o.id = doc.id;
    var conv = function (v) {
      if (!v) return v;
      if (v.toDate) return v.toDate().getTime();
      if (v.seconds) return v.seconds * 1000;
      return v;
    };
    ["createdAt", "updatedAt", "effectiveFrom", "processedAt", "expiresAt", "verifiedAt", "readAt"].forEach(function (k) {
      if (o[k]) o[k] = conv(o[k]);
    });
    return o;
  }
  function ts() { return F.sdk.fs.serverTimestamp(); }

  async function firebaseCurrent() {
    if (SX.initError) throw SX.initError;
    return withTimeout(new Promise(function (resolve, reject) {
      var unsub = F.auth.onAuthStateChanged(async function (u) {
        unsub();
        if (!u) return resolve(null);
        try {
        var doc = await readProfile(u.uid);
        if (!doc.exists()) throw new Error("Your account profile is missing. Contact support.");
        var profile = fromSnap(doc);
        if(u.emailVerified && !profile.role && profile.status==='active'){
          await claimStaffInvite(u);
          delete profileReads[u.uid];
          doc=await readProfile(u.uid);profile=fromSnap(doc);
        }
        if(u.emailVerified && profile.email!==u.email){
          await withTimeout(F.sdk.fs.updateDoc(F.sdk.fs.doc(F.db,"users",u.uid),{email:u.email,updatedAt:Date.now()}),"Email profile sync");
          profile.email=u.email;
        }
        var claims = {};
        try { claims = (await u.getIdTokenResult()).claims || {}; } catch (e) { /* no network */ }
        resolve({
          uid: u.uid,
          firstName: profile.firstName || (u.displayName || "").split(" ")[0] || "",
          lastName: profile.lastName || (u.displayName || "").split(" ").slice(1).join(" ") || "",
          email: u.email, phone: profile.phone || "",
          status: profile.status || "active",
          emailVerified: u.emailVerified,
          role: profile.role || null,
          isAdmin: !!profile.role,
          createdAt: profile.createdAt
        });
        } catch (err) { reject(err); }
      },reject);
    }), "Account loading");
  }

  async function claimStaffInvite(user){
    if(!user.emailVerified || !user.email)return false;
    var fs=FS(),email=String(user.email).trim().toLowerCase();
    var inviteRef=fs.doc(F.db,'staffInvites',email),profileRef=fs.doc(F.db,'users',user.uid);
    var pending=await withTimeout(fs.getDoc(inviteRef),'Staff invitation lookup');
    if(!pending.exists() || pending.data().claimed!==false)return false;
    return withTimeout(fs.runTransaction(F.db,async function(tx){
      var records=await Promise.all([tx.get(profileRef),tx.get(inviteRef)]),profile=records[0],invite=records[1];
      if(!profile.exists() || profile.data().status!=='active' || profile.data().role || !invite.exists() || invite.data().claimed!==false)return false;
      var data=invite.data();
      if(String(data.email).toLowerCase()!==email || ['operations_manager','rate_manager','finance_officer','customer_support'].indexOf(data.role)===-1)throw new Error('Invalid staff invitation. Ask the Super Admin to reissue it.');
      tx.update(profileRef,{role:data.role,updatedAt:Date.now()});
      tx.update(inviteRef,{claimed:true,claimedAt:Date.now(),claimedBy:user.uid});
      tx.set(fs.doc(fs.collection(F.db,'auditLogs')),mkAudit({uid:user.uid,email:user.email},'staff.invite_claimed','user',user.uid,'Claimed assigned staff role '+data.role));
      return true;
    }),'Staff invitation activation');
  }

  async function fsQuery(path, constraints) {
    var col = F.sdk.fs.collection(F.db, path);
    var q = col;
    (constraints || []).forEach(function (c) { q = F.sdk.fs.query(q, c); });
    var snap = await withTimeout(F.sdk.fs.getDocs(q), "Database query (" + path + ")");
    return snap.docs.map(fromSnap);
  }

  /* ================= helpers (firebase mode) =================
     Free-plan build: there are no Cloud Functions, so every mutation
     runs as a Firestore transaction and the Security Rules
     (firestore.rules) re-check ownership, roles, wallet conservation,
     state machines and the pinned rate on every write. */

  function FS() { return F.sdk.fs; }

  function makeRef(prefix) {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return prefix + "-" + new Date().getFullYear() + "-" + s;
  }
  function stripId(o) { var c = Object.assign({}, o); delete c.id; return c; }
  function mkAudit(actor, action, targetType, targetId, summary) {
    return {
      actorUid: (actor && actor.uid) || "system",
      actorEmail: (actor && actor.email) || "system",
      action: action, targetType: targetType, targetId: targetId,
      summary: summary, createdAt: Date.now()
    };
  }
  /* SHA-256 hex via Web Crypto. On insecure origins (plain-http LAN dev)
     crypto.subtle is unavailable, so fall back to a keyed non-cryptographic
     digest that still produces 64 hex chars; production is always https. */
  async function sha256hex(s) {
    s = String(s);
    if (window.crypto && crypto.subtle && crypto.subtle.digest) {
      var buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    }
    var out = "";
    for (var round = 0; round < 8; round++) {
      var h = (0x811c9dc5 ^ (round * 0x9e3779b9)) >>> 0;
      for (var i = 0; i < s.length; i++) { h = ((h ^ (s.charCodeAt(i) + round)) * 0x01000193) >>> 0; }
      out += ("00000000" + h.toString(16)).slice(-8);
    }
    return out;
  }
  // Deduplicate simultaneous profile reads; never cache authorisation indefinitely.
  var profileReads = Object.create(null);
  function readProfile(uid) {
    if (!profileReads[uid]) profileReads[uid] = withTimeout((FS().getDocFromServer || FS().getDoc)(FS().doc(F.db,"users",uid)),"Account profile")
      .finally(function(){delete profileReads[uid];});
    return profileReads[uid];
  }
  async function myRows(collection, uid) {
    // Owner-filtered single-field queries do not require composite indexes.
    var rows=await fsQuery(collection,[FS().where("userId","==",uid)]);
    return rows.sort(function(a,b){return (b.createdAt || 0)-(a.createdAt || 0);});
  }
  async function guardUser() {
    var u = F.auth.currentUser;
    if (!u) throw new Error("You must be signed in.");
    var s = await readProfile(u.uid);
    if (!s.exists()) throw new Error("Your account profile is missing. Contact support.");
    if (s.exists() && s.data().status === "suspended") {
      throw new Error("This account has been suspended. Contact support.");
    }
    return { uid: u.uid, email: u.email };
  }
  async function guardAdmin() {
    var a = await guardUser();
    var s = await FS().getDoc(FS().doc(F.db, "users", a.uid));
    var role = s.exists() ? s.data().role : null;
    if (!role) throw new Error("Administrator access required.");
    return { uid: a.uid, email: a.email, role: role };
  }
  /* The catalog ships with the app (local-store.js exposes the same seed),
     written once by the bootstrapping Super Admin with deterministic doc
     ids, so re-running is a no-op. */
  async function seedCatalogIfEmpty(actor) {
    var fs = FS();
    var snap = await fs.getDocs(fs.query(fs.collection(F.db, "giftCardBrands"), fs.limit(1)));
    if (!snap.empty) return;
    var seed = window.SXLocal && window.SXLocal._seedCatalog ? window.SXLocal._seedCatalog() : null;
    if (!seed) return;
    var batch = fs.writeBatch(F.db);
    seed.brands.forEach(function (b) { batch.set(fs.doc(F.db, "giftCardBrands", b.id), stripId(b)); });
    seed.rates.forEach(function (r) { batch.set(fs.doc(F.db, "giftCardRates", r.id), stripId(r)); });
    await batch.commit();
    await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor, "system.bootstrap", "system", "catalog",
      "Seeded catalog · " + seed.brands.length + " brands, " + seed.rates.length + " rates"));
  }
  /* Creates profile + empty wallet for a brand-new Auth user in one
     transaction. The first account ever bootstraps as super_admin (the
     meta/bootstrap doc write makes the race impossible — one transaction
     wins, the other retries and sees the guard); an unclaimed
     staffInvites/{email} grants the invited role exactly once. */
  async function ensureProfile(authUser, info) {
    var fs = FS();
    info = info || {};
    var uRef = fs.doc(F.db, "users", authUser.uid);
    var wRef = fs.doc(F.db, "wallets", authUser.uid);
    var bootRef = fs.doc(F.db, "meta", "bootstrap");
    var emailLc = String(authUser.email || "").toLowerCase();
    var existing = await fs.getDoc(uRef);
    if (existing.exists()) return null;
    var invite = null;
    try {
      var iSnap = await fs.getDoc(fs.doc(F.db, "staffInvites", emailLc));
      if (authUser.emailVerified && iSnap.exists() && iSnap.data().claimed === false) invite = iSnap.data();
    } catch (e) { invite = null; }
    var now = Date.now();
    var result = await fs.runTransaction(F.db, async function (tx) {
      var b = await tx.get(bootRef);
      var bootstrapped = !b.exists();
      var role = bootstrapped ? "super_admin" : (invite ? invite.role : null);
      tx.set(uRef, {
        firstName: info.firstName || (authUser.displayName || "").split(" ")[0] || "",
        lastName: info.lastName || (authUser.displayName || "").split(" ").slice(1).join(" ") || "",
        email: authUser.email, phone: info.phone || authUser.phoneNumber || "",
        status: "active", role: role, createdAt: now, updatedAt: now
      });
      tx.set(wRef, { userId: authUser.uid, currency: "NGN", availableMinor: 0, pendingMinor: 0, updatedAt: now });
      if (bootstrapped) tx.set(bootRef, { uid: authUser.uid, email: authUser.email, createdAt: now });
      if (role && invite) tx.update(fs.doc(F.db, "staffInvites", emailLc), { claimed: true, claimedAt: now });
      return { bootstrapped: bootstrapped, role: role };
    });
    if (result.bootstrapped) {
      await seedCatalogIfEmpty({ uid: authUser.uid, email: authUser.email });
      await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(
        { uid: authUser.uid, email: authUser.email }, "system.bootstrap", "user", authUser.uid,
        "First account bootstrapped as Super Admin"));
    }
    return result;
  }

  async function firebaseOp(name, args) {
    var fs = FS();
    switch (name) {

      /* ---------- auth & profile ---------- */
      case "register": {
        var data = args[0] || {};
        var email = String(data.email || "").trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a valid email address.");
        if (!data.password || data.password.length < 8) throw new Error("Password must be at least 8 characters.");
        var cred = await F.sdk.auth.createUserWithEmailAndPassword(F.auth, email, data.password);
        try {
          await F.sdk.auth.updateProfile(cred.user, {
            displayName: ((data.firstName || "") + " " + (data.lastName || "")).trim()
          });
        } catch (e) { /* non-fatal */ }
        await ensureProfile(cred.user, {
          firstName: String(data.firstName || "").trim(),
          lastName: String(data.lastName || "").trim(),
          phone: String(data.phone || "").trim()
        });
        try { await F.sdk.auth.sendEmailVerification(cred.user); } catch (e) { /* resend from verify page */ }
        return firebaseCurrent();
      }
      case "login": {
        var c = await F.sdk.auth.signInWithEmailAndPassword(F.auth, String(args[0] || "").trim(), args[1] || "");
        var us = await fs.getDoc(fs.doc(F.db, "users", c.user.uid));
        if (us.exists() && us.data().status === "suspended") {
          await F.auth.signOut();
          throw new Error("This account has been suspended. Contact support.");
        }
        return firebaseCurrent();
      }
      case "logout":
        await F.auth.signOut();
        return true;
      case "resetPassword":
        await F.sdk.auth.sendPasswordResetEmail(F.auth, String(args[0] || "").trim());
        return true;
      case "changePassword": {
        var u0 = F.auth.currentUser;
        if (!u0) throw new Error("You must be signed in.");
        if (!u0.email) throw new Error("This account signs in with Google and has no password.");
        if (!args[1] || String(args[1]).length < 8) throw new Error("New password must be at least 8 characters.");
        var cred0 = F.sdk.auth.EmailAuthProvider.credential(u0.email, String(args[0] || ""));
        await F.sdk.auth.reauthenticateWithCredential(u0, cred0)
          .catch(function () { throw new Error("Your current password is incorrect."); });
        await F.sdk.auth.updatePassword(u0, String(args[1]));
        return true;
      }
      case "updateProfile": {
        var a1 = await guardUser();
        var patch1 = args[0] || {};
        var upd1 = { updatedAt: Date.now() };
        ["firstName", "lastName", "phone"].forEach(function (k) {
          if (patch1[k] !== undefined) upd1[k] = String(patch1[k]).trim();
        });
        await fs.updateDoc(fs.doc(F.db, "users", a1.uid), upd1);
        return firebaseCurrent();
      }

      /* ---------- catalog ---------- */
      case "brands":
        var visibleBrands=await fsQuery("giftCardBrands", []);
        return (window.SX_mergeCatalogBrands?window.SX_mergeCatalogBrands(visibleBrands):visibleBrands).filter(function(b){return b.isActive;}).map(appleBrandName);
      case "allBrands":
        return (await fsQuery("giftCardBrands", [])).map(appleBrandName);
      case "rates":
        return args[0] && args[0].all ? fsQuery("giftCardRates", [])
          : fsQuery("giftCardRates", [fs.where("isActive", "==", true)]);
      case "allRates":
        return fsQuery("giftCardRates", []);
      case "createRate": {
        var actor2 = await guardAdmin();
        var rd = Object.assign({}, args[0] || {});
        if (!rd.brandId || !rd.nairaPerUnit) throw new Error("Brand and rate are required.");
        var draftKey=rd.referenceOnly===true && rd.isActive===false && /^astro-reference-v1-[a-z]+-[A-Z]{2}-(e-code|physical)$/.test(rd.draftKey || '')?rd.draftKey:null;
        var rateRef = draftKey?fs.doc(F.db,"giftCardRates",draftKey):fs.doc(fs.collection(F.db, "giftCardRates"));
        var rateData = {
          brandId: rd.brandId, cardType: rd.cardType || "e-code", country: rd.country || "US",
          faceCurrency: rd.faceCurrency || "USD", payoutCurrency: "NGN",
          nairaPerUnit: Math.round(Number(rd.nairaPerUnit)),
          minUsd: Number(rd.minUsd) || 10, maxUsd: Number(rd.maxUsd) || 500,
          isActive: rd.isActive !== false, effectiveFrom: Date.now(),
          createdBy: actor2.email, version: 1
        };
        if(draftKey){rateData.referenceOnly=true;rateData.draftKey=draftKey;rateData.sourceURL=String(rd.sourceURL || '');rateData.sourceLabel=String(rd.sourceLabel || '');rateData.sourceDisplayedUpdated=String(rd.sourceDisplayedUpdated || '');}
        var definition=window.SX_COUNTRIES && window.SX_COUNTRIES[rateData.country];
        if(!definition || definition[1]!==rateData.faceCurrency)throw new Error("Select a supported country and its local face currency.");
        if(!isFinite(Number(rd.nairaPerUnit)) || Number(rd.nairaPerUnit)<=0 || !isFinite(Number(rd.minUsd)) || !isFinite(Number(rd.maxUsd)) || Number(rd.minUsd)<=0 || Number(rd.maxUsd)<Number(rd.minUsd))throw new Error("Enter a positive rate and valid card-value limits.");
        var q = fs.query(fs.collection(F.db, "giftCardRates"),
            fs.where("brandId", "==", rateData.brandId),
            fs.where("cardType", "==", rateData.cardType));
        var foundRates = await fs.getDocs(q);
        return await fs.runTransaction(F.db, async function (tx) {
          var now = Date.now();
          var alreadyDraft=draftKey?await tx.get(rateRef):null;
          if(alreadyDraft && alreadyDraft.exists())return Object.assign({id:rateRef.id},alreadyDraft.data());
          var rateDocs = await Promise.all(foundRates.docs.map(function (d) { return tx.get(d.ref); }));
          var old = { docs: rateDocs.filter(function (d) { return d.exists() && d.data().country===rateData.country && (d.data().faceCurrency || "USD")===rateData.faceCurrency; }) };
          old.docs.forEach(function (d) { if (rateData.isActive && d.data().isActive) tx.update(d.ref, { isActive: false, updatedAt: now }); });
          var version = old.docs.reduce(function (mx, d) { return Math.max(mx, d.data().version || 1); }, 0) + 1;
          rateData.version = version;
          if (rateData.isActive) rateData.effectiveFrom = now;
          tx.set(rateRef, rateData);
          tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor2, "rate.created", "rate", rateRef.id,
            rateData.brandId + " " + rateData.cardType + " set to ₦" + rateData.nairaPerUnit + " per " + rateData.faceCurrency + " 1 · " + rateData.country));
          return Object.assign({ id: rateRef.id }, rateData);
        });
      }
      case "setRateActive": {
        var actor3 = await guardAdmin();
        var rRef = fs.doc(F.db, "giftCardRates", args[0]);
        await fs.runTransaction(F.db, async function (tx) {
          var s = await tx.get(rRef);
          if (!s.exists()) throw new Error("Rate not found.");
          var upd = { isActive: !!args[1], updatedAt: Date.now() };
          if (args[1]) upd.effectiveFrom = Date.now();
          tx.update(rRef, upd);
          tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor3, args[1] ? "rate.activated" : "rate.deactivated",
            "rate", args[0], "Rate " + args[0] + (args[1] ? " activated" : " deactivated")));
        });
        var rs = await fs.getDoc(rRef);
        return Object.assign({ id: rRef.id }, rs.data());
      }
      case "createBrand": {
        var actor4 = await guardAdmin();
        var bRef = fs.doc(fs.collection(F.db, "giftCardBrands"));
        var bData = Object.assign({
          isActive: true, color: "#001D66", cardBg: "#001D66", cardText: "#FFFFFF",
          glyph: "SX", regions: "US"
        }, args[0] || {});
        delete bData.id;
        await fs.setDoc(bRef, bData);
        await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor4, "brand.created", "brand", bRef.id, "Created brand " + bData.name));
        return Object.assign({ id: bRef.id }, bData);
      }
      case "updateBrand": {
        var actor5 = await guardAdmin();
        var id5 = args[0], patch5 = args[1] || {};
        var clean5 = {};
        Object.keys(patch5).forEach(function (k) { if (patch5[k] !== undefined) clean5[k] = patch5[k]; });
        clean5.updatedAt = Date.now();
        await fs.updateDoc(fs.doc(F.db, "giftCardBrands", id5), clean5);
        await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor5, "brand.updated", "brand", id5, "Updated brand " + id5));
        var bs5 = await fs.getDoc(fs.doc(F.db, "giftCardBrands", id5));
        return Object.assign({ id: id5 }, bs5.data());
      }

      /* ---------- trades (USD face value, ₦ per $1 rate) ---------- */
      case "submitTrade": {
        var u6 = F.auth.currentUser;
        if (!u6) throw new Error("You must be signed in.");
        if (!u6.emailVerified) {
          throw new Error("Verify your email first — we sent a link to " + u6.email + ". Trading unlocks after you click it.");
        }
        var p6 = args[0] || {};
        var brandRef = fs.doc(F.db, "giftCardBrands", p6.brandId);
        var rateRRef = fs.doc(F.db, "giftCardRates", p6.rateId);
        var tRef = fs.doc(fs.collection(F.db, "trades"));
        return await fs.runTransaction(F.db, async function (tx) {
          var bS = await tx.get(brandRef);
          if (!bS.exists() || !bS.data().isActive) throw new Error("That gift card brand is not available.");
          var rS = await tx.get(rateRRef);
          if (!rS.exists() || !rS.data().isActive || rS.data().brandId !== p6.brandId) {
            throw new Error("No active rate for this selection. Refresh rates and try again.");
          }
          var rate = rS.data();
          var usd = Number(p6.denominationUsd);
          if (!isFinite(usd) || usd < rate.minUsd || usd > rate.maxUsd) {
            throw new Error("Card value must be between " + (rate.faceCurrency || "USD") + " " + rate.minUsd + " and " + rate.maxUsd + " for this card.");
          }
          var code6=String(p6.giftCardCode || "").trim(),pin6=String(p6.giftCardPin || "").trim();
          if(rate.cardType==="e-code" && (code6.length<4 || code6.length>512 || pin6.length>64))throw new Error("Enter a valid e-code (4–512 characters) and optional PIN.");
          if(rate.cardType==="physical" && (!Array.isArray(p6.evidence) || !p6.evidence.length))throw new Error("Upload a physical card image first.");
          var now = Date.now();
          var t = {
            id: tRef.id, reference: makeRef("SX"), userId: u6.uid,
            brandId: rate.brandId, rateId: rateRRef.id,
            rateSnapshot: { nairaPerUnit: rate.nairaPerUnit, cardType: rate.cardType, country: rate.country, faceCurrency: rate.faceCurrency || "USD" },
            denominationUsd: usd,
            estimatedPayoutMinor: Math.round(usd * rate.nairaPerUnit * 100),
            approvedAmountMinor: null, status: "under_review",
            reviewedBy: null, reviewNote: "",
            evidence: (p6.evidence || []).slice(0, 5), notes: String(p6.notes || ""),
            createdAt: now, updatedAt: now,
            history: [{ at: now, by: u6.uid, action: "submitted", note: "" }]
          };
          tx.set(tRef, stripId(t));
          if(rate.cardType==="e-code")tx.set(fs.doc(F.db,"tradeSecrets",tRef.id),{userId:u6.uid,code:code6,pin:pin6,createdAt:now});
          tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(u6, "trade.submitted", "trade", tRef.id,
            "Submitted " + t.reference + " · " + bS.data().name + " " + (rate.faceCurrency || "USD") + " " + usd));
          return t;
        });
      }
      case "getTradeSecret": {
        var secretActor=await guardAdmin();
        if(["super_admin","operations_manager","customer_support"].indexOf(secretActor.role)===-1)throw new Error("Trade reviewer access required.");
        var secretId=String(args[0] || "");
        var secretSnap=await fs.getDoc(fs.doc(F.db,"tradeSecrets",secretId));
        if(!secretSnap.exists())throw new Error("No e-code was stored for this older trade. Request the code securely from the customer.");
        await fs.setDoc(fs.doc(fs.collection(F.db,"auditLogs")),mkAudit(secretActor,"trade.ecode_viewed","trade",secretId,"Reviewer revealed e-code; code omitted from logs"));
        return {code:secretSnap.data().code,pin:secretSnap.data().pin || ""};
      }
      case "myTrades": {
        var u7 = await guardUser();
        return myRows("trades", u7.uid);
      }
      case "getTrade": {
        var u8 = await guardUser();
        var tS8 = await fs.getDoc(fs.doc(F.db, "trades", args[0]));
        if (!tS8.exists()) throw new Error("Trade not found.");
        var t8 = tS8.data();
        if (t8.userId !== u8.uid) {
          var me8 = await fs.getDoc(fs.doc(F.db, "users", u8.uid));
          if (!me8.exists() || !me8.data().role) throw new Error("Not permitted.");
        }
        return Object.assign({ id: args[0] }, t8);
      }
      case "allTrades": {
        await guardAdmin();
        var flt9 = args[0] || {};
        var rows9 = await fsQuery("trades", [fs.orderBy("createdAt", "desc"), fs.limit(1000)]);
        return rows9.filter(function (t) {
          if (flt9.status && flt9.status !== "all" && t.status !== flt9.status) return false;
          if (flt9.q) {
            var q = String(flt9.q).toLowerCase();
            if ((String(t.reference) + " " + t.userId).toLowerCase().indexOf(q) === -1) return false;
          }
          return true;
        });
      }
      case "decideTrade": {
        var actor10 = await guardAdmin();
        var tid = args[0], action10 = args[1], pl10 = args[2] || {};
        var tRef10 = fs.doc(F.db, "trades", tid);
        return await fs.runTransaction(F.db, async function (tx) {
          var s = await tx.get(tRef10);
          if (!s.exists()) throw new Error("Trade not found.");
          var t = s.data();
          var now = Date.now();
          if (action10 === "approve") {
            if (t.status === "approved_and_credited") return Object.assign({ id: tid }, t); // idempotent
            if (["rejected", "cancelled"].indexOf(t.status) !== -1) {
              throw new Error("Cannot approve a " + String(t.status).replace("_", " ") + " trade.");
            }
            var amount = pl10.amountMinor ? Math.round(pl10.amountMinor) : t.estimatedPayoutMinor;
            var wR = fs.doc(F.db, "wallets", t.userId);
            var wS = await tx.get(wR);
            var key = "trade-credit-" + tid;
            var kR = fs.doc(F.db, "walletTransactions", key);
            var credited = await tx.get(kR);
            if (!wS.exists()) throw new Error("Customer wallet is missing. Contact support before approving.");
            if (credited.exists()) throw new Error("This trade already has a credit entry. Review the ledger.");
            if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Enter a valid positive amount.");
            if (wS.exists()) {
              tx.update(wR, { availableMinor: wS.data().availableMinor + amount, updatedAt: now });
            } else {
              tx.set(wR, { userId: t.userId, currency: "NGN", availableMinor: amount, pendingMinor: 0, updatedAt: now });
            }
            if (!credited.exists()) {
              tx.set(kR, {
                userId: t.userId, type: "trade_credit", refId: tid, direction: "credit",
                amountMinor: amount, currency: "NGN", idempotencyKey: key,
                description: "Trade " + t.reference + " $" + t.denominationUsd + " approved",
                status: "posted", createdAt: now
              });
            }
            tx.update(tRef10, {
              status: "approved_and_credited", approvedAmountMinor: amount,
              reviewedBy: actor10.uid, reviewNote: pl10.note || "", updatedAt: now,
              history: fs.arrayUnion({ at: now, by: actor10.uid, action: "approved", note: pl10.note || "" })
            });
            tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor10, "trade.approved", "trade", tid, "Approved " + t.reference + " · credited wallet"));
            return Object.assign({ id: tid }, t, { status: "approved_and_credited", approvedAmountMinor: amount });
          }
          if (action10 === "reject") {
            if (!pl10.reason) throw new Error("A rejection reason is required.");
            tx.update(tRef10, {
              status: "rejected", reviewedBy: actor10.uid, reviewNote: pl10.reason, updatedAt: now,
              history: fs.arrayUnion({ at: now, by: actor10.uid, action: "rejected", note: pl10.reason })
            });
            tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor10, "trade.rejected", "trade", tid, "Rejected " + t.reference));
            return Object.assign({ id: tid }, t, { status: "rejected" });
          }
          if (action10 === "request_info") {
            if (!pl10.message) throw new Error("A message to the customer is required.");
            tx.update(tRef10, {
              status: "needs_information", reviewedBy: actor10.uid, reviewNote: pl10.message, updatedAt: now,
              history: fs.arrayUnion({ at: now, by: actor10.uid, action: "requested_info", note: pl10.message })
            });
            tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor10, "trade.requested_info", "trade", tid, "Requested more information for " + t.reference));
            return Object.assign({ id: tid }, t, { status: "needs_information" });
          }
          throw new Error("Unknown action.");
        });
      }
      case "cancelTrade": {
        var u11 = await guardUser();
        var cRef = fs.doc(F.db, "trades", args[0]);
        return await fs.runTransaction(F.db, async function (tx) {
          var s = await tx.get(cRef);
          if (!s.exists()) throw new Error("Trade not found.");
          var t = s.data();
          if (t.userId !== u11.uid) throw new Error("Trade not found.");
          if (["under_review", "needs_information", "submitted"].indexOf(t.status) === -1) {
            throw new Error("This trade can no longer be cancelled.");
          }
          var now = Date.now();
          tx.update(cRef, {
            status: "cancelled", updatedAt: now,
            history: fs.arrayUnion({ at: now, by: u11.uid, action: "cancelled", note: "" })
          });
          return Object.assign({ id: args[0] }, t, { status: "cancelled" });
        });
      }

      /* ---------- wallet & ledger ---------- */
      case "myWallet": {
        var u12 = await guardUser();
        var ws = await withTimeout(fs.getDoc(fs.doc(F.db, "wallets", u12.uid)), "Wallet loading");
        if (!ws.exists()) throw new Error("Your wallet is missing. Contact support.");
        return ws.exists() ? Object.assign({ id: u12.uid }, ws.data())
          : { userId: u12.uid, currency: "NGN", availableMinor: 0, pendingMinor: 0 };
      }
      case "myWalletTransactions": {
        var u13 = await guardUser();
        return myRows("walletTransactions", u13.uid);
      }
      case "allWalletTransactions": {
        await guardAdmin();
        var f14 = args[0] || {};
        var all14 = await fsQuery("walletTransactions", [fs.orderBy("createdAt", "desc"), fs.limit(1000)]);
        return all14.filter(function (x) {
          if (f14.userId && x.userId !== f14.userId) return false;
          if (f14.type && f14.type !== "all" && x.type !== f14.type) return false;
          return true;
        });
      }
      case "adjustWallet": {
        var actor15 = await guardAdmin();
        var p15 = args[0] || {};
        if (!p15.reason) throw new Error("A reason is required for manual adjustments.");
        var amount15 = Math.abs(Math.round(Number(p15.amountMinor)));
        if (!amount15) throw new Error("Adjustment amount must be non-zero.");
        var wR15 = fs.doc(F.db, "wallets", p15.userId);
        var key15 = "adjust-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        await fs.runTransaction(F.db, async function (tx) {
          var wS = await tx.get(wR15);
          var w = wS.exists() ? wS.data() : { availableMinor: 0, pendingMinor: 0 };
          if (!wS.exists()) throw new Error("Customer wallet is missing. The customer must sign in to initialise it.");
          if (!Number.isSafeInteger(amount15) || ["credit", "debit"].indexOf(p15.direction) === -1) throw new Error("Enter a valid adjustment.");
          if (p15.direction === "debit" && w.availableMinor < amount15) {
            throw new Error("Customer available balance is insufficient for a debit adjustment.");
          }
          var now = Date.now();
            if (wS.exists()) {
              tx.update(wR15, { availableMinor: w.availableMinor + (p15.direction === "credit" ? amount15 : -amount15), updatedAt: now });
            } else {
              tx.update(fs.doc(F.db, "wallets", p15.userId), { userId: p15.userId, currency: "NGN", availableMinor: 0, pendingMinor: 0, updatedAt: now });
              tx.update(wR15, { availableMinor: p15.direction === "credit" ? amount15 : 0, updatedAt: now });
            }
          tx.set(fs.doc(F.db, "walletTransactions", key15), {
            userId: p15.userId, type: "admin_adjustment", refId: null, direction: p15.direction,
            amountMinor: amount15, currency: "NGN", idempotencyKey: key15,
            description: "Manual adjustment · " + p15.reason, status: "posted", createdAt: now
          });
          tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor15, "wallet.adjusted", "user", p15.userId,
            (p15.direction === "credit" ? "Credited" : "Debited") + " · reason: " + p15.reason));
        });
        var ws15 = await fs.getDoc(wR15);
        return Object.assign({ id: p15.userId }, ws15.data());
      }

      /* ---------- bank accounts ---------- */
      case "customerWallets": {
        var cwActor=await guardAdmin();
        if(cwActor.role!=="super_admin") throw new Error("Only the sole super admin can inspect customer balances here.");
        return fsQuery("wallets",[]);
      }
      case "customerFinancials": {
        var cfActor=await guardAdmin();
        if(cfActor.role!=="super_admin") throw new Error("Only the sole super admin can inspect full bank details.");
        var targetCf=String(args[0] || "");
        if(!targetCf || targetCf.indexOf("/")!==-1) throw new Error("Invalid customer.");
        var cf=await Promise.all([fs.getDoc(fs.doc(F.db,"wallets",targetCf)),fsQuery("bankAccounts",[fs.where("userId","==",targetCf)])]);
        await fs.setDoc(fs.doc(fs.collection(F.db,"auditLogs")),mkAudit(cfActor,"customer.financial_details_viewed","user",targetCf,"Viewed bank details and wallet balances"));
        return {wallet:cf[0].exists()?cf[0].data():null,banks:cf[1]};
      }
      case "replaceBankAccount": {
        var rbActor=await guardUser(),rbId=String(args[0] || ""),rb=args[1] || {};
        if(!/^\d{10}$/.test(String(rb.accountNumber || "")) || !String(rb.bankName || "").trim() || !String(rb.accountName || "").trim()) throw new Error("Enter bank name, ten-digit account number and account holder name.");
        var oldBank=fs.doc(F.db,"bankAccounts",rbId),newBank=fs.doc(fs.collection(F.db,"bankAccounts"));
        await fs.runTransaction(F.db,async function(tx){
          var old=await tx.get(oldBank);
          if(!old.exists() || old.data().userId!==rbActor.uid) throw new Error("Bank account not found.");
          tx.set(newBank,{userId:rbActor.uid,bankName:String(rb.bankName).trim(),bankCode:String(rb.bankCode || ""),bankCodeScheme:String(rb.bankCodeScheme || "not-listed"),accountName:String(rb.accountName).trim(),accountNumber:String(rb.accountNumber),verificationState:"unverified",isDefault:!!old.data().isDefault,createdAt:Date.now()});
          tx.delete(oldBank);
          tx.set(fs.doc(fs.collection(F.db,"auditLogs")),mkAudit(rbActor,"bank.replaced","bank_account",newBank.id,"Replaced saved bank details; previous withdrawal snapshots unchanged"));
        });return {id:newBank.id};
      }
      case "myBankAccounts": {
        var u16 = await guardUser();
        return fsQuery("bankAccounts", [fs.where("userId", "==", u16.uid)]);
      }
      case "addBankAccount": {
        var u17 = await guardUser();
        var d17 = args[0] || {};
        var num = String(d17.accountNumber || "").replace(/\s+/g, "");
        if (!/^\d{10}$/.test(num) || !String(d17.bankName || "").trim() || !String(d17.accountName || "").trim()) throw new Error("Enter a bank, account holder name and ten-digit account number.");
        var mine17 = await fsQuery("bankAccounts", [fs.where("userId", "==", u17.uid)]);
        var bRef17 = fs.doc(fs.collection(F.db, "bankAccounts"));
        var b17 = {
          userId: u17.uid, bankName: d17.bankName, bankCode: String(d17.bankCode || ""),
          accountNumber: num, accountName: d17.accountName, bankCodeScheme:String(d17.bankCodeScheme || "legacy"),
          verificationState: "unverified", isDefault: mine17.length === 0, createdAt: Date.now()
        };
        await fs.setDoc(bRef17, b17);
        await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(u17, "bank.added", "bank_account", bRef17.id, "Added bank account · " + b17.bankName));
        return Object.assign({ id: bRef17.id }, b17);
      }
      case "setDefaultBank": {
        var u18 = await guardUser();
        var id18 = args[0];
        var accounts18 = await fs.getDocs(fs.query(fs.collection(F.db, "bankAccounts"), fs.where("userId", "==", u18.uid)));
        if (!accounts18.docs.some(function (d) { return d.id === id18; })) throw new Error("Account not found.");
        var batch18 = fs.writeBatch(F.db);
        accounts18.docs.forEach(function (d) { batch18.update(d.ref, { isDefault: d.id === id18 }); });
        await batch18.commit();
        return true;
      }
      case "deleteBank": {
        var u19 = await guardUser();
        var bs19 = await fs.getDoc(fs.doc(F.db, "bankAccounts", args[0]));
        if (!bs19.exists() || bs19.data().userId !== u19.uid) throw new Error("Account not found.");
        await fs.deleteDoc(fs.doc(F.db, "bankAccounts", args[0]));
        return true;
      }

      /* ---------- withdrawals (OTP hashed, funds reserved) ---------- */
      case "createWithdrawal": {
        var u20 = await guardUser();
        var p20 = args[0] || {};
        var bankRef = fs.doc(F.db, "bankAccounts", p20.bankAccountId);
        var wdRef = fs.doc(fs.collection(F.db, "withdrawals"));
        var wRef20 = fs.doc(F.db, "wallets", u20.uid);
        if (!p20.proofId || !/^[a-f0-9-]{36}$/.test(p20.proofId)) throw new Error("Verify the email code first.");
        var proofRef20 = fs.doc(F.db,"withdrawalVerifications",p20.proofId);
        var wd20 = await fs.runTransaction(F.db, async function (tx) {
          var proof20 = await tx.get(proofRef20);
          var pv20 = proof20.exists() ? proof20.data() : {};
          if (pv20.userId !== u20.uid || pv20.consumedBy !== null || pv20.expiresAt <= Date.now() ||
              pv20.email !== F.auth.currentUser.email || pv20.amountMinor !== p20.amountMinor || pv20.bankAccountId !== p20.bankAccountId) {
            throw new Error("Email verification has expired, was used, or does not match this withdrawal.");
          }
          var bS = await tx.get(bankRef);
          if (!bS.exists() || bS.data().userId !== u20.uid) throw new Error("Select a valid bank account.");
          if(pv20.bankAccountNumber!==bS.data().accountNumber || pv20.bankAccountName!==bS.data().accountName || pv20.bankName!==bS.data().bankName) throw new Error("Bank details changed after verification. Request a new code.");
          var wS = await tx.get(wRef20);
          var w = wS.exists() ? wS.data() : { availableMinor: 0, pendingMinor: 0 };
          var amount = Math.round(Number(p20.amountMinor));
          if (!isFinite(amount) || amount < 100000) throw new Error("Minimum withdrawal is ₦1,000.00.");
          if (w.availableMinor < amount) throw new Error("Amount exceeds your available balance.");
          var now = Date.now();
          tx.update(wRef20, { availableMinor: w.availableMinor - amount, pendingMinor: w.pendingMinor + amount, updatedAt: now });
          var wd = {
            id: wdRef.id, reference: makeRef("WD"), userId: u20.uid, bankAccountId: bankRef.id,
            bankName: bS.data().bankName, bankAccountNumber: bS.data().accountNumber, bankAccountName:bS.data().accountName, bankCode:bS.data().bankCode || "", bankCodeScheme:bS.data().bankCodeScheme || "legacy",
            amountMinor: amount, feeMinor: 0, netMinor: amount, status: "pending_approval",
            reviewedBy: null, processedAt: null,
            otp: null, verificationId: p20.proofId,
            reviewNote: "", createdAt: now, updatedAt: now,
            history: [{ at: now, by: u20.uid, action: "requested", note: "" }]
          };
          tx.update(proofRef20,{consumedBy:wdRef.id});
          tx.set(wdRef, stripId(wd));
          tx.set(fs.doc(F.db, "walletTransactions", "wd-reserve-" + wdRef.id), {
            userId: u20.uid, type: "withdrawal_reserve", refId: wdRef.id, direction: "debit",
            amountMinor: amount, currency: "NGN", idempotencyKey: "wd-reserve-" + wdRef.id,
            description: "Withdrawal " + wd.reference + " reserved", status: "posted", createdAt: now
          });
          tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(u20, "withdrawal.requested", "withdrawal", wdRef.id, "Requested " + wd.reference));
          return wd;
        });
        return wd20;
      }
      case "myWithdrawals": {
        var u21 = await guardUser();
        return myRows("withdrawals", u21.uid);
      }
      case "allWithdrawals": {
        await guardAdmin();
        var f22 = args[0] || {};
        var rows22 = await fsQuery("withdrawals", [fs.orderBy("createdAt", "desc"), fs.limit(1000)]);
        return rows22.filter(function (x) {
          if (f22.status && f22.status !== "all" && x.status !== f22.status) return false;
          return true;
        });
      }
      case "verifyWithdrawalIdentity":
        throw new Error("Legacy withdrawal verification needs administrator support. No additional withdrawal has been created.");
      case "verifyWithdrawalOtp":
      case "resendWithdrawalOtp":
        throw new Error("Code verification has been retired. Verify your account identity instead.");
      case "decideWithdrawal": {
        var actor25 = await guardAdmin();
        var wid = args[0], action25 = args[1], pl25 = args[2] || {};
        var wdR25 = fs.doc(F.db, "withdrawals", wid);
        return await fs.runTransaction(F.db, async function (tx) {
          var s = await tx.get(wdR25);
          if (!s.exists()) throw new Error("Withdrawal not found.");
          var wd = s.data();
          var wR = fs.doc(F.db, "wallets", wd.userId);
          var wS = await tx.get(wR);
          var w = wS.exists() ? wS.data() : { availableMinor: 0, pendingMinor: 0 };
          var now = Date.now();
          var payoutRef = fs.doc(F.db, "walletTransactions", "wd-payout-" + wid);
          var releaseRef = fs.doc(F.db, "walletTransactions", "wd-release-" + wid);
          var payoutSnap = await tx.get(payoutRef);
          var releaseSnap = await tx.get(releaseRef);
          if (action25 !== "approve" && w.pendingMinor < wd.amountMinor) throw new Error("Reserved balance does not cover this withdrawal. Review the ledger.");
          async function ledger(key, type, dir, amt, desc) {
            var kR = fs.doc(F.db, "walletTransactions", key);
            if ((key === "wd-payout-" + wid ? payoutSnap : releaseSnap).exists()) throw new Error("This withdrawal already has a settlement entry. Review the ledger.");
            tx.set(kR, {
              userId: wd.userId, type: type, refId: wid, direction: dir, amountMinor: amt,
              currency: "NGN", idempotencyKey: key, description: desc, status: "posted", createdAt: now
            });
          }
          function release(note) {
            return ledger("wd-release-" + wid, "withdrawal_release", "credit", wd.amountMinor,
              "Withdrawal " + wd.reference + " · funds released " + (note || ""));
          }
          function hist(a, n) { return fs.arrayUnion({ at: now, by: actor25.uid, action: a, note: n || "" }); }
          var patch = { updatedAt: now, reviewedBy: actor25.uid };
          if (action25 === "approve") {
            if (wd.status !== "pending_approval") throw new Error("Only identity-verified withdrawals awaiting approval can be approved.");
            patch.status = "processing";
            tx.update(wdR25, Object.assign({}, patch, { history: hist("approved", pl25.note) }));
            tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor25, "withdrawal.approved", "withdrawal", wid, "Approved " + wd.reference));
          } else if (action25 === "paid") {
            if (wd.status !== "processing") throw new Error("Only withdrawals in processing can be marked paid.");
            if (!String(pl25.note || "").trim()) throw new Error("A bank transfer reference is required before marking paid.");
            patch.status = "successful"; patch.processedAt = now; patch.reviewNote = pl25.note || "";
            tx.update(wR, { pendingMinor: w.pendingMinor - wd.amountMinor, updatedAt: now });
            await ledger("wd-payout-" + wid, "withdrawal_payout", "debit", wd.amountMinor, "Withdrawal " + wd.reference + " paid to bank");
            tx.update(wdR25, Object.assign({}, patch, { history: hist("paid", patch.reviewNote) }));
            tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor25, "withdrawal.paid", "withdrawal", wid, "Marked " + wd.reference + " successful"));
          } else if (action25 === "failed") {
            if (wd.status !== "processing") throw new Error("Only withdrawals in processing can be marked failed.");
            patch.status = "failed"; patch.reviewNote = pl25.note || "Payout failed.";
            tx.update(wR, { pendingMinor: w.pendingMinor - wd.amountMinor, availableMinor: w.availableMinor + wd.amountMinor, updatedAt: now });
            await release("(failed payout)");
            tx.update(wdR25, Object.assign({}, patch, { history: hist("failed", patch.reviewNote) }));
            tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor25, "withdrawal.failed", "withdrawal", wid, "Marked " + wd.reference + " failed · funds released"));
          } else if (action25 === "reject") {
            if (!pl25.reason) throw new Error("A rejection reason is required.");
            if (["pending_approval", "processing"].indexOf(wd.status) === -1) throw new Error("This withdrawal cannot be rejected now.");
            patch.status = "rejected"; patch.reviewNote = pl25.reason;
            tx.update(wR, { pendingMinor: w.pendingMinor - wd.amountMinor, availableMinor: w.availableMinor + wd.amountMinor, updatedAt: now });
            await release("(rejected)");
            tx.update(wdR25, Object.assign({}, patch, { history: hist("rejected", pl25.reason) }));
            tx.set(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor25, "withdrawal.rejected", "withdrawal", wid, "Rejected " + wd.reference + " · funds released"));
          } else throw new Error("Unknown action.");
          return Object.assign({ id: wid }, wd, patch);
        });
      }

      /* ---------- admin: users, staff, audit, stats ---------- */
      case "users": {
        await guardAdmin();
        var rows26 = await fsQuery("users", [fs.orderBy("createdAt", "desc")]);
        return rows26.map(function (o) {
          return {
            uid: o.id, firstName: o.firstName || "", lastName: o.lastName || "", email: o.email || "",
            phone: o.phone || "", status: o.status || "active", emailVerified: !!o.emailVerified,
            role: o.role || null, isAdmin: !!o.role, createdAt: o.createdAt
          };
        });
      }
      case "setUserStatus": {
        var actor27 = await guardAdmin();
        var target = args[0];
        var status27 = args[1] === "suspended" ? "suspended" : "active";
        if (target === actor27.uid) throw new Error("You cannot change your own account status.");
        await fs.updateDoc(fs.doc(F.db, "users", target), { status: status27, updatedAt: Date.now() });
        await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor27, status27 === "suspended" ? "user.suspended" : "user.active",
          "user", target, (status27 === "suspended" ? "Suspended " : "Reactivated ") + target));
        return true;
      }
      case "staff": {
        await guardAdmin();
        var all28 = await fsQuery("users", []);
        var rows28 = all28.filter(function (o) { return o.role; }).map(function (o) {
          return {
            uid: o.id, email: o.email || "", name: ((o.firstName || "") + " " + (o.lastName || "")).trim(),
            role: o.role, status: o.status || "active", createdAt: o.createdAt
          };
        });
        var inv28 = await fsQuery("staffInvites", []);
        inv28.forEach(function (i) {
          if (i.claimed === false) {
            rows28.push({ uid: null, email: i.email, name: i.name || "", role: i.role, status: "invited", createdAt: i.invitedAt });
          }
        });
        rows28.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        return rows28;
      }
      case "inviteStaff": {
        var actor29 = await guardAdmin();
        if (actor29.role !== "super_admin") throw new Error("Only a Super Admin can invite staff.");
        var p29 = args[0] || {};
        var email29 = String(p29.email || "").trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email29)) throw new Error("Enter a valid email address.");
        if (["operations_manager","rate_manager","finance_officer","customer_support"].indexOf(p29.role)===-1) throw new Error("Choose a staff role. A second super admin is not allowed.");
        var q29 = await fs.getDocs(fs.query(fs.collection(F.db, "users"), fs.where("email", "==", email29)));
        if (!q29.empty) {
          var d29 = q29.docs[0];
          if (d29.data().role) throw new Error("That user is already staff.");

        }
        await fs.setDoc(fs.doc(F.db, "staffInvites", email29), {
          email: email29, name: p29.name || "", role: p29.role,
          invitedAt: Date.now(), invitedBy: actor29.email, claimed: false
        });
        await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor29, "staff.invited", "user", email29, "Invited " + email29 + " as " + p29.role));
        return { uid: null, email: email29, name: p29.name || "", role: p29.role, status: "invited" };
      }
      case "setStaffRole": {
        var actor30 = await guardAdmin();
        if (actor30.role !== "super_admin") throw new Error("Only a Super Admin can change staff roles.");
        if(args[0]===actor30.uid || args[1]==="super_admin") throw new Error("The sole super admin identity cannot be duplicated or changed here.");
        await fs.updateDoc(fs.doc(F.db, "users", args[0]), { role: args[1] || null, updatedAt: Date.now() });
        await fs.setDoc(fs.doc(fs.collection(F.db, "auditLogs")), mkAudit(actor30, "staff.role_changed", "user", args[0],
          "Role for " + args[0] + " set to " + (args[1] || "none")));
        return true;
      }
      case "auditLogs": {
        await guardAdmin();
        var f31 = args[0] || {};
        var rows31 = await fsQuery("auditLogs", [fs.orderBy("createdAt", "desc"), fs.limit(500)]);
        return rows31.filter(function (l) {
          return !f31.action || String(l.action).indexOf(f31.action) === 0;
        });
      }
      case "stats": {
        await guardAdmin();
        var us32 = await fsQuery("users", []);
        var tr32 = await fsQuery("trades", []);
        var wa32 = await fsQuery("wallets", []);
        var wd32 = await fsQuery("withdrawals", []);
        var customers = us32.filter(function (u) { return !u.role; }).length;
        var pendingTrades = tr32.filter(function (t) { return t.status === "under_review"; }).length;
        var approvedVolume = tr32.filter(function (t) { return t.status === "approved_and_credited"; })
          .reduce(function (s, t) { return s + (t.approvedAmountMinor || 0); }, 0);
        var liabilities = wa32.reduce(function (s, w) { return s + (w.availableMinor || 0) + (w.pendingMinor || 0); }, 0);
        var pendingWd = wd32.filter(function (w) {
          return ["pending_verification", "pending_approval", "processing"].indexOf(w.status) !== -1;
        }).length;
        return {
          customers: customers, tradesTotal: tr32.length, pendingTrades: pendingTrades,
          approvedVolumeMinor: approvedVolume, walletLiabilitiesMinor: liabilities, pendingWithdrawals: pendingWd
        };
      }
      default:
        throw new Error("Unsupported operation: " + name);
    }
  }

  /* ================= evidence uploads =================
     firebase mode → Cloudinary unsigned upload (image-only, folder-
     scoped, preset-controlled). local mode → in-browser data URL
     capped at 500 KB, metadata-only beyond that. */
  var CLOUD = window.SX_CLOUDINARY || null;
  var cloudOk = CLOUD && CLOUD.cloudName && CLOUD.uploadPreset &&
    String(CLOUD.cloudName).indexOf("PASTE") === -1 && String(CLOUD.uploadPreset).indexOf("PASTE") === -1;

  api.uploadEvidence = async function (file) {
    if (SX.mode === "local") {
      return new Promise(function (resolve, reject) {
        if (file.size > 500 * 1024) {
          resolve({ name: file.name, size: file.size, type: file.type, stored: "metadata-only" });
          return;
        }
        var r = new FileReader();
        r.onload = function () { resolve({ name: file.name, size: file.size, type: file.type, dataUrl: r.result }); };
        r.onerror = reject;
        r.readAsDataURL(file);
      });
    }
    if (!cloudOk) {
      throw new Error("Photo uploads are not configured yet — add your Cloudinary cloud name and upload preset to firebase-config.js (README → Going live).");
    }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type || "")) throw new Error("Evidence files must be images.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Each image must be 5 MB or smaller.");
    var fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", CLOUD.uploadPreset);
    if (CLOUD.folder) fd.append("folder", CLOUD.folder);
    var res = await fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(CLOUD.cloudName) + "/image/upload", { method: "POST", body: fd });
    var json = null;
    try { json = await res.json(); } catch (e) { json = null; }
    if (!res.ok || !json || !json.secure_url) {
      throw new Error((json && json.error && json.error.message) || "Upload failed. Check the Cloudinary preset.");
    }
    return { name: file.name, size: file.size, type: file.type, url: json.secure_url, publicId: json.public_id || null };
  };
})();