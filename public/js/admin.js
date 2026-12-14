/* ============================================================
   SpeedyExchange — admin.js
   Admin console: overview, users, brands, rates, trade review
   queue, wallet ledger, withdrawals pipeline, staff & audit.
   All sensitive operations route through SX.api which maps to
   the Firebase API facade and Firestore enforcement rules (no Cloud Functions).
   ============================================================ */
(function () {
  "use strict";
  var SX = window.SX, U = SX.util;
  var HIGH_VALUE_MINOR = 50000000; // ₦500,000 — second-person approval threshold

  function fmtUser(u) {
    return u ? ((u.firstName || "") + " " + (u.lastName || "")).trim() || u.email : "—";
  }
  function roleChip(role) {
    if (!role) return '<span class="muted tiny">Customer</span>';
    return '<span class="role-chip' + (role === "super_admin" ? " super" : "") + '">' + U.esc(SX.ROLES[role] || role) + "</span>";
  }
  function userPill(status) {
    var map = { active: ["pill-green", "Active"], suspended: ["pill-red", "Suspended"], invited: ["pill-blue", "Invited"] };
    var m = map[status] || ["pill-neutral", status];
    return '<span class="pill ' + m[0] + '"><span class="dot"></span>' + m[1] + "</span>";
  }
  function highValueFlag(minor) {
    return minor >= HIGH_VALUE_MINOR
      ? ' <span class="pill pill-violet" title="Requires second-person approval">' + SX.icon("shield", 12) + " High value</span>" : "";
  }
  function auditRow(l) {
    var iconMap = { trade: "card", withdrawal: "banknote", wallet: "wallet", rate: "percent", brand: "tag", user: "users", staff: "userPlus", bank: "bank" };
    var cat = (l.action.split(".")[0]) || "info";
    return '<div class="audit-item"><span class="a-ico">' + SX.icon(iconMap[cat] || "info", 15) + "</span>" +
      '<span class="a-main"><b>' + U.esc(l.summary || l.action) + "</b>" +
      '<div class="a-meta">' + U.esc(l.actorEmail || l.actorUid) + " · " + U.esc(l.action) + (l.targetId ? " · " + U.esc(l.targetType || "") + " " + U.esc(l.targetId) : "") + "</div></span>" +
      "<time>" + U.fmtDateTime(l.createdAt) + "</time></div>";
  }

  /* ================= overview ================= */
  SX.onPage("a_overview", async function () {
    var s = await SX.api.stats();
    var cards = [
      { label: "Customers", value: s.customers, sub: "registered accounts", icon: "users" },
      { label: "Trade volume", value: U.naira(s.approvedVolumeMinor), sub: s.tradesTotal + " trades total", icon: "card" },
      { label: "Pending trades", value: s.pendingTrades, sub: "awaiting review", icon: "inbox", alert: s.pendingTrades > 0 },
      { label: "Wallet liabilities", value: U.naira(s.walletLiabilitiesMinor), sub: s.pendingWithdrawals + " withdrawals in flight", icon: "wallet", alert: s.pendingWithdrawals > 0 }
    ];
    document.getElementById("admStats").innerHTML = cards.map(function (c) {
      return '<div class="stat-card' + (c.alert ? " alert" : "") + '"><div class="s-label">' + c.label + '</div>' +
        '<div class="s-value">' + U.esc(String(c.value)) + '</div><div class="s-sub">' + U.esc(c.sub) + "</div>" +
        '<span class="s-ico">' + SX.icon(c.icon, 26, 1.5) + "</span></div>";
    }).join("");
    var badge = document.querySelector('[data-badge="pendingTrades"]');
    if (badge && s.pendingTrades) { badge.textContent = s.pendingTrades; badge.style.display = ""; }

    var brands = await SX.api.brands();
    var pending = await SX.api.allTrades({ status: "under_review" });
    document.getElementById("admPendingTrades").innerHTML = pending.length
      ? pending.slice(0, 5).map(function (t) {
          var b = brands.find(function (x) { return x.id === t.brandId; });
          return SX.renderTradeCard(t, b);
        }).join("")
      : '<div class="empty-state" style="padding:30px"><b>Queue is clear ✓</b>No trades awaiting review.</div>';

    var logs = await SX.api.auditLogs();
    document.getElementById("admAudit").innerHTML = logs.length
      ? logs.slice(0, 6).map(auditRow).join("")
      : '<div class="empty-state" style="padding:30px"><b>No activity yet</b></div>';
    // (auditRow is defined at module scope above)

    var wds = await SX.api.allWithdrawals();
    var open = wds.filter(function (w) { return ["pending_verification", "pending_approval", "processing"].indexOf(w.status) !== -1; });
    document.getElementById("admWithdrawals").innerHTML = open.length
      ? open.slice(0, 5).map(function (w) {
          return '<div class="tx-row"><span class="tx-ico pending">' + SX.icon("banknote", 17) + "</span>" +
            '<span class="tx-main"><b>' + U.esc(w.reference) + highValueFlag(w.amountMinor) + "</b><span>" + U.fmtDateTime(w.createdAt) + "</span></span>" +
            '<span class="tx-amt"><b>' + U.naira(w.amountMinor) + "</b>" + SX.statusPill(SX.wdStatus, w.status) + "</span></div>";
        }).join("")
      : '<div class="empty-state" style="padding:30px"><b>No open withdrawals</b></div>';
  });

  SX.showCustomerFinancials=async function(uid,withdrawal){
    try {
      var data=await SX.api.customerFinancials(uid);
      var wallet=data.wallet;
      var html='<dl class="kv"><dt>Available balance</dt><dd>'+ (wallet?U.naira(wallet.availableMinor):'Wallet unavailable')+'</dd><dt>Reserved balance</dt><dd>'+(wallet?U.naira(wallet.pendingMinor):'Wallet unavailable')+'</dd></dl>';
      if(withdrawal){
        var saved=data.banks.find(function(b){return b.id===withdrawal.bankAccountId && b.accountNumber===withdrawal.bankAccountNumber;});
        var holder=withdrawal.bankAccountName || (saved && saved.accountName);
        html+='<h4 style="margin-top:20px">Recipient for '+U.esc(withdrawal.reference)+'</h4><dl class="kv"><dt>Bank</dt><dd>'+U.esc(withdrawal.bankName)+'</dd><dt>Account number</dt><dd class="mono selectable">'+U.esc(withdrawal.bankAccountNumber || 'Unavailable')+'</dd><dt>Account holder</dt><dd>'+U.esc(holder || 'Not stored on this older request — confirm securely before payment')+'</dd></dl><p class="tiny muted">Use this withdrawal snapshot, not a newly changed saved account. No bank-name lookup has verified these details.</p>';
      }else{
        html+='<h4 style="margin-top:20px">Saved bank accounts</h4>'+(data.banks.length?data.banks.map(function(b){return '<dl class="kv bank-private"><dt>Bank</dt><dd>'+U.esc(b.bankName)+'</dd><dt>Account holder</dt><dd>'+U.esc(b.accountName)+'</dd><dt>Account number</dt><dd class="mono selectable">'+U.esc(b.accountNumber)+'</dd><dt>Verification</dt><dd>Customer supplied — not independently verified</dd></dl>';}).join(''):'<p>No saved accounts.</p>');
      }
      await SX.modal({title:'Customer financial details',sub:'Private admin view. Access recorded in the audit log. Balances are a point-in-time snapshot, not proof that theft has or has not occurred.',body:html,wide:true,actions:[{label:'Close',value:true}]});
    }catch(err){SX.toast('Unable to load financial details',err.message,'error');}
  };

  /* ================= users ================= */
  SX.onPage("a_users", async function (c) {
    var mount = document.getElementById("usersTable");
    var search = document.getElementById("userSearch");
    var all = await SX.api.users();
    var wallets=c.user.role==="super_admin"?await SX.api.customerWallets():[];

    function render() {
      var q = (search.value || "").toLowerCase();
      var rows = all.filter(function (u) {
        return !q || (u.email + " " + u.firstName + " " + u.lastName + " " + (u.phone || "")).toLowerCase().indexOf(q) !== -1;
      });
      mount.innerHTML = rows.length
        ? '<div class="table-card"><table class="tbl"><thead><tr><th>Customer</th><th>Phone</th><th>Status</th><th>Role</th><th>Joined</th><th>Available / reserved</th><th class="num">Actions</th></tr></thead><tbody>' +
          rows.map(function (u) {
            var wallet=wallets.find(function(w){return w.userId===u.uid || w.id===u.uid;});
            return "<tr>" +
              '<td><div style="display:flex;align-items:center;gap:11px"><span class="avatar" style="width:34px;height:34px;font-size:12px">' + U.esc(U.initials(u.firstName, u.lastName)) + "</span>" +
              "<span><b>" + U.esc(fmtUser(u)) + "</b><br><span class=\"tiny muted\">" + U.esc(u.email) + (u.emailVerified ? "" : " · unverified") + "</span></span></div></td>" +
              "<td>" + U.esc(u.phone || "—") + "</td>" +
              "<td>" + userPill(u.status) + "</td>" +
              "<td>" + roleChip(u.role) + "</td>" +
              "<td>" + U.fmtDate(u.createdAt) + "</td>" +
              '<td>' + (wallet ? U.naira(wallet.availableMinor)+'<br><span class="tiny muted">Reserved: '+U.naira(wallet.pendingMinor)+'</span>' : 'Unavailable') + '</td>' +
              '<td><div class="row-actions">' +
              (c.user.role==="super_admin"?'<button class="btn btn-outline btn-sm" data-financials="'+u.uid+'">Bank & balances</button>':'')+
              (u.uid === c.user.uid ? '<span class="tiny muted">you</span>' :
                u.status === "suspended"
                  ? '<button class="icon-btn green" data-act="reactivate" data-uid="' + u.uid + '" title="Reactivate">' + SX.icon("check", 15) + "</button>"
                  : '<button class="icon-btn danger" data-act="suspend" data-uid="' + u.uid + '" title="Suspend">' + SX.icon("lock", 15) + "</button>") +
              "</div></td></tr>";
          }).join("") + "</tbody></table></div>"
        : '<div class="empty-state"><b>No users found</b></div>';
      U.qsa("[data-financials]",mount).forEach(function(b){b.addEventListener("click",function(){SX.showCustomerFinancials(b.dataset.financials);});});
      U.qsa("[data-act]", mount).forEach(function (b) {
        b.addEventListener("click", async function () {
          var act = b.dataset.act, uidv = b.dataset.uid;
          var user = all.find(function (x) { return x.uid === uidv; });
          var ok = await SX.confirm({
            title: act === "suspend" ? "Suspend " + fmtUser(user) + "?" : "Reactivate " + fmtUser(user) + "?",
            sub: act === "suspend" ? "They will be blocked from signing in, trading and withdrawing." : "Access will be restored.",
            confirmLabel: act === "suspend" ? "Suspend" : "Reactivate", danger: act === "suspend"
          });
          if (!ok) return;
          try {
            await SX.api.setUserStatus(uidv, act === "suspend" ? "suspended" : "active");
            SX.toast("Updated", "", "info");
            all = await SX.api.users(); render();
          } catch (err) { SX.toast("Error", err.message, "error"); }
        });
      });
    }
    search.addEventListener("input", U.debounce(render, 150));
    render();
  });

  /* ================= brands ================= */
  SX.onPage("a_brands", async function () {
    var mount = document.getElementById("brandsTable");
    var all = await SX.api.allBrands();

    function render() {
      mount.innerHTML = '<div class="table-card"><table class="tbl"><thead><tr><th>Brand</th><th>Category</th><th>Status</th><th class="num">Actions</th></tr></thead><tbody>' +
        all.map(function (b) {
          return "<tr>" +
            '<td><span style="display:flex;align-items:center;gap:11px">' + SX.brandLogo(b, "sm") + "<b>" + U.esc(b.name) + "</b></span></td>" +
            "<td>" + U.esc(b.category || "—") + "</td>" +
            "<td>" + (b.isActive ? '<span class="pill pill-green"><span class="dot"></span>Active</span>' : '<span class="pill pill-neutral"><span class="dot"></span>Deactivated</span>') + "</td>" +
            '<td><div class="row-actions">' +
            '<button class="icon-btn" data-edit="' + b.id + '" title="Edit">' + SX.icon("edit", 15) + "</button>" +
            '<button class="icon-btn ' + (b.isActive ? "danger" : "green") + '" data-toggle="' + b.id + '" title="' + (b.isActive ? "Deactivate" : "Activate") + '">' + SX.icon(b.isActive ? "x" : "check", 15) + "</button>" +
            "</div></td></tr>";
        }).join("") + "</tbody></table></div>";
      U.qsa("[data-edit]", mount).forEach(function (b) {
        b.addEventListener("click", function () { openBrandModal(all.find(function (x) { return x.id === b.dataset.edit; })); });
      });
      U.qsa("[data-toggle]", mount).forEach(function (b) {
        b.addEventListener("click", async function () {
          var brand = all.find(function (x) { return x.id === b.dataset.toggle; });
          try {
            await SX.api.updateBrand(brand.id, { isActive: !brand.isActive });
            SX.toast(brand.isActive ? "Brand deactivated" : "Brand activated", brand.name, "info");
            all = await SX.api.allBrands(); render();
          } catch (err) { SX.toast("Error", err.message, "error"); }
        });
      });
    }

    function openBrandModal(brand) {
      var isNew = !brand;
      brand = brand || { name: "", category: "", description: "", color: "#0C4B36", glyph: "" };
      SX.modal({
        title: isNew ? "Add gift card brand" : "Edit " + brand.name,
        body:
          '<div class="field-row"><div class="field"><label for="brName">Name</label><input class="input" id="brName" value="' + U.esc(brand.name) + '"></div>' +
          '<div class="field"><label for="brCat">Category</label><input class="input" id="brCat" value="' + U.esc(brand.category || "") + '" placeholder="Gaming, Shopping…"></div></div>' +
          '<div class="field"><label for="brDesc">Description</label><textarea class="input" id="brDesc" rows="2">' + U.esc(brand.description || "") + "</textarea></div>" +
          '<div class="field-row"><div class="field"><label for="brColor">Logo colour</label><input class="input" id="brColor" type="color" value="' + U.esc(brand.color || "#0C4B36") + '" style="height:44px;padding:4px"></div>' +
          '<div class="field"><label for="brGlyph">Monogram (2 chars)</label><input class="input mono" id="brGlyph" maxlength="2" value="' + U.esc(brand.glyph || "") + '" placeholder="St"></div></div>',
        actions: [
          { label: "Cancel", cls: "btn-outline", value: null },
          { label: isNew ? "Add brand" : "Save changes", cls: "btn-primary", onClick: async function (bd) {
              var data = {
                name: bd.querySelector("#brName").value.trim(),
                category: bd.querySelector("#brCat").value.trim(),
                description: bd.querySelector("#brDesc").value.trim(),
                color: bd.querySelector("#brColor").value,
                glyph: (bd.querySelector("#brGlyph").value.trim() || data_name(bd)).slice(0, 2),
                slug: (bd.querySelector("#brName").value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "brand")
              };
              if (!data.name) { SX.toast("Name required", "", "warn"); return false; }
              try {
                if (isNew) await SX.api.createBrand(data);
                else await SX.api.updateBrand(brand.id, data);
                SX.toast(isNew ? "Brand added" : "Brand updated", "", "info");
                all = await SX.api.allBrands(); render();
                return true;
              } catch (err) { SX.toast("Error", err.message, "error"); return false; }
            } }
        ]
      });
      function data_name(bd) { return bd.querySelector("#brName").value.trim().slice(0, 2); }
    }

    document.getElementById("addBrandBtn").addEventListener("click", function () { openBrandModal(null); });
    render();
  });

  /* ================= rates ================= */
  SX.onPage("a_rates", async function () {
    var mount = document.getElementById("ratesTable");
    var brands = await SX.api.brands().catch(function () { return []; });
    var allBrands = await SX.api.allBrands();
    if(SX.ensureResearchDrafts && SX.user && ['super_admin','rate_manager'].indexOf(SX.user.role)!==-1){
      try{var added=await SX.ensureResearchDrafts();if(added)SX.toast('Reference drafts added',added+' sourced prices ready for owner review. None published.','info');}
      catch(err){SX.toast('Draft setup incomplete',err.message+' Reload to retry. Existing prices are unchanged.','warn',8000);}
    }
    var all = await SX.api.allRates();

    function render() {
      var sorted = all.slice().sort(function (a, b) {
        if (a.brandId !== b.brandId) return String(a.brandId).localeCompare(String(b.brandId));
        return (b.effectiveFrom || 0) - (a.effectiveFrom || 0);
      });
      mount.innerHTML = '<div class="table-card"><table class="tbl"><thead><tr><th>Brand</th><th>Type</th><th class="num">Rate</th><th class="num">Range</th><th>Version</th><th>Effective</th><th>Status</th><th class="num">Actions</th></tr></thead><tbody>' +
        sorted.map(function (r) {
          var b = allBrands.find(function (x) { return x.id === r.brandId; }) || { name: r.brandId };
          return "<tr>" +
            '<td><span style="display:flex;align-items:center;gap:10px">' + SX.brandLogo(b, "sm") + "<b>" + U.esc(b.name) + "</b></span></td>" +
            "<td>" + U.esc(r.cardType === "e-code" ? "E-code" : "Physical") + " · " + U.esc(r.faceCurrency || r.currency || "USD") + " · " + U.esc(r.country || "US") + "</td>" +
            '<td class="num"><b style="color:var(--green);font-size:15px">₦' + Number(r.nairaPerUnit).toLocaleString() + "</b></td>" +
            '<td class="num tiny">' + U.esc(SX.faceUnit(r)) + (r.minUsd != null ? r.minUsd : "—") + "<br>– " + U.esc(SX.faceUnit(r)) + (r.maxUsd != null ? r.maxUsd : "—") + "</td>" +
            "<td>v" + (r.version || 1) + '</td><td class="tiny">' + U.fmtDate(r.effectiveFrom) + "<br><span class=\"muted\">" + U.esc(r.createdBy || "") + "</span></td>" +
            "<td>" + (r.isActive ? '<span class="pill pill-green"><span class="dot"></span>Active</span>' : '<span class="pill pill-neutral"><span class="dot"></span>'+ (r.referenceOnly?'Reference draft — review':'Archived') +'</span>') + "</td>" +
            '<td><div class="row-actions">' +
            (r.isActive
              ? '<button class="icon-btn" data-edit-rate="' + r.id + '" title="Edit rate">' + SX.icon("edit", 15) + "</button>" +
                '<button class="icon-btn danger" data-off="' + r.id + '" title="Deactivate">' + SX.icon("x", 15) + "</button>"
              : '<button class="icon-btn" data-edit-rate="' + r.id + '" title="Review / edit">' + SX.icon("edit",15) + '</button><button class="icon-btn green" data-on="' + r.id + '" title="Reactivate">' + SX.icon("check", 15) + "</button>") +
            "</div></td></tr>";
        }).join("") + "</tbody></table></div>";

      U.qsa("[data-edit-rate]", mount).forEach(function (btn) {
        btn.addEventListener("click", function () {
          openRateModal(all.find(function (x) { return x.id === btn.dataset.editRate; }));
        });
      });
      U.qsa("[data-on]", mount).forEach(function (b) {
        b.addEventListener("click", async function () {
          var entry=all.find(function(r){return r.id===b.dataset.on;});
          if(entry && entry.referenceOnly && !window.confirm('This is an unverified competitor reference, not an approved SpeedyExchange price. Have you reviewed the price, country, format and limits and do you want to publish it?'))return;
          try { await SX.api.setRateActive(b.dataset.on, true); SX.toast("Rate activated", "", "info"); all = await SX.api.allRates(); render(); }
          catch (err) { SX.toast("Error", err.message, "error"); }
        });
      });
      U.qsa("[data-off]", mount).forEach(function (b) {
        b.addEventListener("click", async function () {
          var ok = await SX.confirm({ title: "Deactivate this rate?", sub: "New submissions using it will be blocked. Existing trades keep their locked snapshot.", confirmLabel: "Deactivate", danger: true });
          if (!ok) return;
          try { await SX.api.setRateActive(b.dataset.off, false); SX.toast("Rate deactivated", "", "info"); all = await SX.api.allRates(); render(); }
          catch (err) { SX.toast("Error", err.message, "error"); }
        });
      });
    }

    function openRateModal(rate) {
      var isEdit = !!rate;
      var eb = isEdit ? (allBrands.find(function (x) { return x.id === rate.brandId; }) || { name: rate.brandId }) : null;
      var brandField = isEdit
        ? '<div class="field"><label>Brand</label><input class="input" value="' + U.esc(eb.name) + '" disabled></div>'
        : '<div class="field"><label for="nrBrand">Brand</label><select class="input" id="nrBrand">' +
          allBrands.filter(function (b) { return b.isActive; }).map(function (b) { return '<option value="' + b.id + '">' + U.esc(b.name) + "</option>"; }).join("") + "</select></div>";
      var typeField = isEdit
        ? '<div class="field"><label>Card type</label><input class="input" value="' + (rate.cardType === "e-code" ? "E-code" : "Physical") + '" disabled></div>'
        : '<div class="field"><label for="nrType">Card type</label><select class="input" id="nrType"><option value="e-code">E-code</option><option value="physical">Physical</option></select></div>';
      SX.modal({
        title: isEdit ? "Edit rate — " + eb.name + " " + (rate.cardType === "e-code" ? "E-code" : "Physical") : "Create rate version",
        sub: isEdit
          ? "Saving publishes a new version and archives the current one. Existing trades keep their locked snapshot."
          : "Publishing a new rate for the same brand, country, currency & card type archives the previous version. Existing trades keep their locked snapshot.",
        body:
          (rate && rate.referenceOnly?'<div class="notice warn"><span><b>Unverified reference draft.</b> Source: Astro public rates. The source displays a future-dated update, so freshness is not verified. Review the price and limits before publishing. <a href="https://astroafrica.site/rates" target="_blank" rel="noopener">View source</a></span></div>':'')+
          brandField +
          '<div class="field-row"><div class="field"><label for="nrCountry">Country</label><select class="input" id="nrCountry" '+(isEdit?'disabled':'')+'>'+Object.keys(window.SX_COUNTRIES).map(function(code){return '<option value="'+code+'" '+((isEdit?rate.country:'US')===code?'selected':'')+'>'+U.esc(window.SX_COUNTRIES[code][0])+' ('+code+')</option>';}).join('')+'</select></div><div class="field"><label for="nrCurrency">Face currency</label><input class="input" id="nrCurrency" readonly value="'+U.esc(isEdit?rate.faceCurrency || 'USD':'USD')+'"></div></div>'+
          '<div class="field-row">' + typeField +
          '<div class="field"><label for="nrRate">Rate (₦ per 1 face-currency unit)</label><input class="input" id="nrRate" inputmode="decimal" placeholder="e.g. 1182" value="' + (isEdit ? rate.nairaPerUnit : "") + '"></div></div>' +
          '<div class="field-row"><div class="field"><label for="nrMin">Min card value (face currency)</label><input class="input" id="nrMin" inputmode="decimal" value="' + (isEdit && rate.minUsd != null ? rate.minUsd : 10) + '"></div>' +
          '<div class="field"><label for="nrMax">Max card value (face currency)</label><input class="input" id="nrMax" inputmode="decimal" value="' + (isEdit && rate.maxUsd != null ? rate.maxUsd : 500) + '"></div></div>',
        onOpen:function(bd){
          var country=bd.querySelector('#nrCountry'),brand=bd.querySelector('#nrBrand');
          country.onchange=function(){bd.querySelector('#nrCurrency').value=window.SX_COUNTRIES[country.value][1];};
          function fill(){var b=allBrands.find(function(b){return b.id===brand.value;});country.innerHTML=SX.cardCountries(b).map(function(code){return '<option value="'+code+'">'+U.esc(window.SX_COUNTRIES[code][0])+' ('+code+')</option>';}).join('');country.onchange();}
          if(brand){brand.onchange=fill;fill();}
        },
        actions: [
          { label: "Cancel", cls: "btn-outline", value: null },
          { label: isEdit ? "Publish new version" : "Publish rate", cls: "btn-primary", onClick: async function (bd) {
              var perUnit = parseFloat(String(bd.querySelector("#nrRate").value).replace(/[₦,\s]/g, ""));
              if (!isFinite(perUnit) || perUnit <= 0 || perUnit > 1000000) { SX.toast("Invalid rate", "Enter a positive naira rate per 1 unit of the selected face currency.", "warn"); return false; }
              var minUsd = parseFloat(bd.querySelector("#nrMin").value) || 10;
              var maxUsd = parseFloat(bd.querySelector("#nrMax").value) || 500;
              if (minUsd <= 0 || maxUsd <= minUsd) { SX.toast("Invalid range", "Max card value must be greater than min.", "warn"); return false; }
              try {
                await SX.api.createRate({
                  brandId: isEdit ? rate.brandId : bd.querySelector("#nrBrand").value,
                  cardType: isEdit ? rate.cardType : bd.querySelector("#nrType").value,
                  country: isEdit ? rate.country : bd.querySelector("#nrCountry").value,
                  faceCurrency: bd.querySelector("#nrCurrency").value,
                  nairaPerUnit: Math.round(perUnit),
                  minUsd: minUsd,
                  maxUsd: maxUsd
                });
                SX.toast(isEdit ? "Rate updated" : "Rate published", "Customers will see the new rate immediately.", "info");
                all = await SX.api.allRates(); render();
                return true;
              } catch (err) { SX.toast("Error", err.message, "error"); return false; }
            } }
        ]
      });
    }

    document.getElementById("newRateBtn").addEventListener("click", function () { openRateModal(null); });

    render();
  });

  /* ================= trades queue ================= */
  SX.onPage("a_trades", async function (c) {
    var mount = document.getElementById("tradesTable");
    var search = document.getElementById("tradeSearch");
    var status = "under_review";
    var all = await SX.api.allTrades({});
    var allBrands = await SX.api.allBrands();
    var users = await SX.api.users().catch(function () { return []; });

    var seg = document.getElementById("tradeSeg");
    seg.innerHTML = ["under_review", "needs_information", "approved_and_credited", "rejected", "cancelled", "all"].map(function (k, i) {
      var label = k === "all" ? "All" : SX.tradeStatus[k].label;
      return '<button class="' + (i === 0 ? "active" : "") + '" data-f="' + k + '">' + label + "</button>";
    }).join("");
    U.qsa("button", seg).forEach(function (b) {
      b.addEventListener("click", function () {
        U.qsa("button", seg).forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        status = b.dataset.f;
        render();
      });
    });

    function brandOf(t) { return allBrands.find(function (x) { return x.id === t.brandId; }) || { name: t.brandId, color: "#7C8A82", glyph: "?", id: t.brandId }; }
    function userOf(t) { return users.find(function (u) { return u.uid === t.userId; }); }

    function render() {
      var q = (search.value || "").toLowerCase();
      var rows = all.filter(function (t) {
        if (status !== "all" && t.status !== status) return false;
        if (!q) return true;
        var u = userOf(t);
        return (t.reference + " " + (u ? u.email + " " + fmtUser(u) : t.userId)).toLowerCase().indexOf(q) !== -1;
      });
      mount.innerHTML = rows.length
        ? '<div class="table-card"><table class="tbl"><thead><tr><th>Reference</th><th>Customer</th><th>Brand</th><th class="num">Face</th><th class="num">Payout</th><th>Status</th><th>Submitted</th><th></th></tr></thead><tbody>' +
          rows.map(function (t) {
            var u = userOf(t);
            return '<tr class="clickable" data-open="' + t.id + '">' +
              '<td class="mono"><b>' + U.esc(t.reference) + "</b></td>" +
              "<td>" + U.esc(u ? fmtUser(u) : t.userId) + '<br><span class="tiny muted">' + U.esc(u ? u.email : "") + "</span></td>" +
              '<td><span style="display:flex;align-items:center;gap:9px">' + SX.brandLogo(brandOf(t), "sm") + U.esc(brandOf(t).name) + "</span></td>" +
              '<td class="num">$' + U.esc(String(t.denominationUsd)) + "</td>" +
              '<td class="num"><b>' + U.naira(t.approvedAmountMinor != null ? t.approvedAmountMinor : t.estimatedPayoutMinor) + "</b>" + highValueFlag(t.approvedAmountMinor != null ? t.approvedAmountMinor : t.estimatedPayoutMinor) + "</td>" +
              "<td>" + SX.statusPill(SX.tradeStatus, t.status) + "</td>" +
              '<td class="tiny">' + U.timeAgo(t.createdAt) + "</td>" +
              '<td><div class="row-actions"><button class="icon-btn" title="Open">' + SX.icon("eye", 15) + "</button></div></td></tr>";
          }).join("") + "</tbody></table></div>"
        : '<div class="empty-state"><div class="es-icon">' + SX.icon("inbox", 24) + '</div><b>Queue clear</b>No trades match this view.</div>';
      U.qsa("[data-open]", mount).forEach(function (tr) {
        tr.addEventListener("click", function () { openDrawer(all.find(function (t) { return t.id === tr.dataset.open; })); });
      });
    }
    search.addEventListener("input", U.debounce(render, 150));
    render();

    /* ----- review drawer ----- */
    function openDrawer(t) {
      var b = brandOf(t), u = userOf(t);
      var wrap = document.createElement("div");
      wrap.innerHTML = '<div class="drawer-backdrop" id="drwBg"></div>' +
        '<aside class="drawer" id="drw">' +
        '<div class="drawer-head"><div><h3 class="mono">' + U.esc(t.reference) + "</h3>" +
        '<div style="margin-top:6px">' + SX.statusPill(SX.tradeStatus, t.status) + "</div></div>" +
        '<button class="icon-btn x" id="drwX" style="margin-left:auto">' + SX.icon("x", 16) + "</button></div>" +
        '<div class="drawer-body">' +
        '<dl class="kv">' +
        "<dt>Customer</dt><dd>" + U.esc(u ? fmtUser(u) + " · " + u.email : t.userId) + "</dd>" +
        "<dt>Brand</dt><dd>" + U.esc(b.name) + " · " + U.esc(t.rateSnapshot && t.rateSnapshot.cardType === "physical" ? "Physical" : "E-code") + "</dd>" +
        "<dt>Card value</dt><dd>" + U.esc(SX.faceUnit(t.rateSnapshot)) + U.esc(String(t.denominationUsd)) + " · " + U.esc((t.rateSnapshot && t.rateSnapshot.country) || "US") + "</dd>" +
        "<dt>Rate (locked)</dt><dd>" + (t.rateSnapshot ? "₦" + Number(t.rateSnapshot.nairaPerUnit).toLocaleString() + " per " + U.esc(SX.faceUnit(t.rateSnapshot)) + "1" : "—") + "</dd>" +
        "<dt>Estimated payout</dt><dd><b>" + U.naira(t.estimatedPayoutMinor) + "</b></dd>" +
        (t.approvedAmountMinor != null ? "<dt>Credited</dt><dd><b>" + U.naira(t.approvedAmountMinor) + "</b></dd>" : "") +
        "<dt>Submitted</dt><dd>" + U.fmtDateTime(t.createdAt) + "</dd>" +
        (t.notes ? "<dt>Customer notes</dt><dd>" + U.esc(t.notes) + "</dd>" : "") +
        (t.reviewNote ? "<dt>Reviewer note</dt><dd>" + U.esc(t.reviewNote) + "</dd>" : "") +
        "</dl>" +
        ((t.rateSnapshot && t.rateSnapshot.cardType==="e-code")?'<section class="ecode-review"><h4>Private e-code</h4><p class="tiny muted">Hidden until a reviewer opens it. Access is recorded; do not paste codes into review notes.</p><button class="btn btn-outline btn-sm" type="button" id="revealEcode">Reveal code / PIN</button><div id="ecodePrivate" hidden></div></section>':'')+
        '<div style="margin-top:16px"><div class="tiny muted" style="font-weight:600;margin-bottom:8px">Evidence (' + (t.evidence || []).length + ")</div>" +
        ((t.evidence || []).length
          ? '<div class="upload-preview">' + SX.evidenceHTML(t.evidence) + '</div>'
          : '<div class="tiny muted">No evidence attached — request more information if needed.</div>') + "</div>" +
        '<div style="margin-top:16px"><div class="tiny muted" style="font-weight:600;margin-bottom:6px">Timeline</div>' +
        t.history.map(function (h) {
          return '<div class="quote-line"><span>' + U.esc(h.action.replace(/_/g, " ")) + '</span><b class="tiny">' + U.fmtDateTime(h.at) + "</b></div>";
        }).join("") + "</div>" +
        "</div>" +
        '<div class="drawer-foot">' +
        (["under_review", "needs_information", "submitted"].indexOf(t.status) !== -1
          ? '<button class="btn btn-primary btn-sm" data-d="approve">' + SX.icon("check", 15) + " Approve & credit</button>" +
            '<button class="btn btn-outline btn-sm" data-d="info">Request info</button>' +
            '<button class="btn btn-danger btn-sm" data-d="reject">Reject</button>'
          : '<span class="tiny muted">Decision recorded — see timeline and audit log.</span>') +
        "</div></aside>";
      document.body.appendChild(wrap);
      SX.bindEvidence(wrap,t.evidence || []);
      var reveal=wrap.querySelector("#revealEcode"),secretPanel=wrap.querySelector("#ecodePrivate");
      if(reveal)reveal.onclick=async function(){
        if(!secretPanel.hidden){secretPanel.textContent="";secretPanel.hidden=true;reveal.textContent="Reveal code / PIN";return;}
        reveal.disabled=true;
        try{var secret=await SX.api.getTradeSecret(t.id);secretPanel.textContent="";
          var codeLabel=document.createElement("b");codeLabel.textContent="Redemption code";
          var code=document.createElement("pre");code.className="private-code selectable";code.textContent=secret.code;
          secretPanel.append(codeLabel,code);
          if(secret.pin){var pin=document.createElement("p");pin.className="mono selectable";pin.textContent="PIN: "+secret.pin;secretPanel.appendChild(pin);}
          secretPanel.hidden=false;reveal.textContent="Hide code / PIN";
        }catch(err){SX.toast("Unable to reveal code",err.message,"error");}finally{reveal.disabled=false;}
      };

      function close() { wrap.remove(); }
      document.getElementById("drwBg").addEventListener("click", close);
      document.getElementById("drwX").addEventListener("click", close);

      U.qsa("[data-d]", wrap).forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var action = btn.dataset.d;
          if (action === "approve") {
            var amount = await SX.modal({
              title: "Approve & credit wallet",
              sub: "Crediting is idempotent — it can only happen once per trade, in a single transaction.",
              body: '<div class="field"><label for="apAmount">Amount to credit (₦)</label>' +
                '<input class="input" id="apAmount" inputmode="decimal" value="' + (t.estimatedPayoutMinor / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 }) + '">' +
                '<div class="hint">Leave as the estimated payout unless the verified card value differs.</div></div>' +
                '<div class="field"><label for="apNote">Note (optional)</label><input class="input" id="apNote" placeholder="Visible to the customer"></div>',
              actions: [
                { label: "Cancel", cls: "btn-outline", value: null },
                { label: "Approve", cls: "btn-primary", onClick: function (bd) {
                    return { amountMinor: U.parseNairaInput(bd.querySelector("#apAmount").value), note: bd.querySelector("#apNote").value.trim() };
                  } }
              ]
            });
            if (!amount) return;
            try {
              await SX.api.decideTrade(t.id, "approve", { amountMinor: amount.amountMinor, note: amount.note });
              SX.toast("Trade approved", U.naira(amount.amountMinor) + " credited to " + (u ? fmtUser(u) : t.userId) + "'s wallet.", "info", 5000);
              close(); refreshAll();
            } catch (err) { SX.toast("Error", err.message, "error", 6000); }
          } else if (action === "reject") {
            var reason = await SX.modal({
              title: "Reject trade",
              sub: "A reason is mandatory and will be shown to the customer.",
              body: '<div class="field"><label for="rjReason">Reason</label><textarea class="input" id="rjReason" rows="3" placeholder="e.g. Evidence unreadable; card already redeemed…"></textarea></div>',
              actions: [
                { label: "Cancel", cls: "btn-outline", value: null },
                { label: "Reject trade", cls: "btn-danger", onClick: function (bd) { return { reason: bd.querySelector("#rjReason").value.trim() }; } }
              ]
            });
            if (!reason || !reason.reason) { SX.toast("Reason required", "", "warn"); return; }
            try {
              await SX.api.decideTrade(t.id, "reject", { reason: reason.reason });
              SX.toast("Trade rejected", "", "info"); close(); refreshAll();
            } catch (err) { SX.toast("Error", err.message, "error"); }
          } else if (action === "info") {
            var msg = await SX.modal({
              title: "Request more information",
              sub: "The trade moves to “needs information” and the customer is notified.",
              body: '<div class="field"><label for="miMsg">Message</label><textarea class="input" id="miMsg" rows="3" placeholder="e.g. Please upload a photo showing the full code…"></textarea></div>',
              actions: [
                { label: "Cancel", cls: "btn-outline", value: null },
                { label: "Send request", cls: "btn-primary", onClick: function (bd) { return { message: bd.querySelector("#miMsg").value.trim() }; } }
              ]
            });
            if (!msg || !msg.message) { SX.toast("Message required", "", "warn"); return; }
            try {
              await SX.api.decideTrade(t.id, "request_info", { message: msg.message });
              SX.toast("Request sent", "", "info"); close(); refreshAll();
            } catch (err) { SX.toast("Error", err.message, "error"); }
          }
        });
      });
    }

    async function refreshAll() {
      all = await SX.api.allTrades({});
      var badge = document.querySelector('[data-badge="pendingTrades"]');
      var pending = all.filter(function (t) { return t.status === "under_review"; }).length;
      if (badge) { if (pending) { badge.textContent = pending; badge.style.display = ""; } else badge.style.display = "none"; }
      render();
    }
  });

  /* ================= wallets & ledger ================= */
  SX.onPage("a_wallets", async function () {
    var users = await SX.api.users();
    var ledger = await SX.api.allWalletTransactions({});

    /* balances per customer */
    var balMount = document.getElementById("walletBalances");
    var rows = users.filter(function (u) { return !u.role; }).map(function (u) {
      var txs = ledger.filter(function (x) { return x.userId === u.uid; });
      var avail = txs.reduce(function (s, x) { return s + (x.direction === "credit" ? x.amountMinor : -x.amountMinor); }, 0);
      return { u: u, avail: avail, txCount: txs.length };
    }).filter(function (r) { return r.txCount > 0 || r.avail !== 0; });

    balMount.innerHTML = rows.length
      ? '<div class="table-card"><table class="tbl"><thead><tr><th>Customer</th><th class="num">Balance (computed)</th><th class="num">Ledger entries</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return "<tr><td><b>" + U.esc(fmtUser(r.u)) + '</b><br><span class="tiny muted">' + U.esc(r.u.email) + "</span></td>" +
            '<td class="num"><b style="color:var(--green)">' + U.naira(r.avail) + "</b></td>" +
            '<td class="num">' + r.txCount + "</td></tr>";
        }).join("") + "</tbody></table></div>"
      : '<div class="empty-state" style="padding:30px"><b>No wallet activity</b></div>';

    /* ledger */
    var ledgerMount = document.getElementById("ledgerTable");
    var typeFilter = document.getElementById("ledgerType");
    typeFilter.innerHTML = ["all", "trade_credit", "withdrawal_reserve", "withdrawal_payout", "withdrawal_release", "admin_adjustment"]
      .map(function (k) { return '<option value="' + k + '">' + (k === "all" ? "All types" : SX.TX_META[k].label) + "</option>"; }).join("");

    function renderLedger() {
      var f = typeFilter.value;
      var rows = ledger.filter(function (x) { return f === "all" || x.type === f; });
      ledgerMount.innerHTML = rows.length
        ? '<div class="table-card"><table class="tbl"><thead><tr><th>When</th><th>Customer</th><th>Type</th><th>Description</th><th class="num">Amount</th></tr></thead><tbody>' +
          rows.slice(0, 100).map(function (x) {
            var u = users.find(function (y) { return y.uid === x.userId; });
            var m = SX.TX_META[x.type] || { label: x.type };
            return "<tr>" +
              '<td class="tiny">' + U.fmtDateTime(x.createdAt) + "</td>" +
              "<td>" + U.esc(u ? fmtUser(u) : x.userId) + "</td>" +
              "<td>" + U.esc(m.label) + "</td>" +
              '<td class="tiny">' + U.esc(x.description || "") + (x.idempotencyKey ? '<br><span class="mono muted" style="font-size:11px">' + U.esc(x.idempotencyKey) + "</span>" : "") + "</td>" +
              '<td class="num"><b style="color:' + (x.direction === "credit" ? "var(--green)" : "var(--red)") + '">' + (x.direction === "credit" ? "+" : "−") + U.naira(x.amountMinor) + "</b></td></tr>";
          }).join("") + "</tbody></table></div>" + (rows.length > 100 ? '<div class="tiny muted" style="margin-top:8px">Showing first 100 of ' + rows.length + " entries.</div>" : "")
        : '<div class="empty-state" style="padding:30px"><b>No ledger entries</b></div>';
    }
    typeFilter.addEventListener("change", renderLedger);
    renderLedger();

    /* adjustment */
    document.getElementById("adjustBtn").addEventListener("click", function () {
      SX.modal({
        title: "Manual wallet adjustment",
        sub: "Requires a reason. Recorded in the ledger and the audit log with your identity.",
        body:
          '<div class="field"><label for="adjUser">Customer</label><select class="input" id="adjUser">' +
          users.filter(function (u) { return !u.role; }).map(function (u) {
            return '<option value="' + u.uid + '">' + U.esc(fmtUser(u)) + " · " + U.esc(u.email) + "</option>";
          }).join("") + "</select></div>" +
          '<div class="field-row"><div class="field"><label for="adjDir">Direction</label><select class="input" id="adjDir"><option value="credit">Credit (+)</option><option value="debit">Debit (−)</option></select></div>' +
          '<div class="field"><label for="adjAmt">Amount (₦)</label><input class="input" id="adjAmt" inputmode="decimal" placeholder="0.00"></div></div>' +
          '<div class="field"><label for="adjReason">Reason (mandatory)</label><input class="input" id="adjReason" placeholder="e.g. Goodwill credit for rejected trade SX-…"></div>',
        actions: [
          { label: "Cancel", cls: "btn-outline", value: null },
          { label: "Post adjustment", cls: "btn-primary", onClick: async function (bd) {
              var amt = U.parseNairaInput(bd.querySelector("#adjAmt").value);
              var reason = bd.querySelector("#adjReason").value.trim();
              if (!amt) { SX.toast("Amount required", "", "warn"); return false; }
              if (!reason) { SX.toast("Reason required", "Adjustments must be justified.", "warn"); return false; }
              var ok = await SX.confirm({ title: "Post this adjustment?", sub: U.naira(amt) + " " + bd.querySelector("#adjDir").value + " · " + reason, confirmLabel: "Post it" });
              if (!ok) return false;
              try {
                await SX.api.adjustWallet({ userId: bd.querySelector("#adjUser").value, direction: bd.querySelector("#adjDir").value, amountMinor: amt, reason: reason });
                SX.toast("Adjustment posted", "Ledger and audit log updated.", "info");
                location.reload();
                return true;
              } catch (err) { SX.toast("Error", err.message, "error"); return false; }
            } }
        ]
      });
    });
  });

  /* ================= withdrawals pipeline ================= */
  SX.onPage("a_withdrawals", async function (c) {
    var mount = document.getElementById("wdTable");
    // Finance permission does not grant bulk user-profile access.
    var users = c.user.role==='finance_officer'?[]:await SX.api.users();
    var wds = await SX.api.allWithdrawals({});

    function userOf(id) { return users.find(function (u) { return u.uid === id; }); }

    function render() {
      mount.innerHTML = wds.length
        ? '<div class="table-card"><table class="tbl"><thead><tr><th>Reference</th><th>Customer</th><th class="num">Amount</th><th>Bank</th><th>Status</th><th>Requested</th><th class="num">Actions</th></tr></thead><tbody>' +
          wds.map(function (w) {
            var u = userOf(w.userId);
            var actions = "";
            if (w.status === "pending_verification") actions = '<span class="tiny muted">Legacy request — support review needed</span>';
            if (w.status === "pending_approval") actions =
              '<button class="btn btn-primary btn-sm" data-wd-approve="' + w.id + '">Approve</button> ' +
              '<button class="btn btn-outline btn-sm" data-wd-reject="' + w.id + '">Reject</button>';
            if (w.status === "processing") actions =
              '<button class="btn btn-primary btn-sm" data-wd-paid="' + w.id + '">Mark paid</button> ' +
              '<button class="btn btn-outline btn-sm" data-wd-failed="' + w.id + '">Mark failed</button>';
            if (["successful", "failed", "rejected"].indexOf(w.status) !== -1) actions = '<span class="tiny muted">' + U.fmtDate(w.processedAt || w.updatedAt) + "</span>";
            return "<tr>" +
              '<td class="mono"><b>' + U.esc(w.reference) + "</b>" + highValueFlag(w.amountMinor) + "</td>" +
              "<td>" + U.esc(u ? fmtUser(u) : w.userId) + '<br><span class="tiny muted">' + U.esc(u ? u.email : "") + "</span></td>" +
              '<td class="num"><b>' + U.naira(w.amountMinor) + "</b>" + (w.feeMinor ? '<br><span class="tiny muted">fee ' + U.naira(w.feeMinor) + "</span>" : "") + "</td>" +
              '<td class="tiny">' + U.esc((w.bankName || "Bank")) + (w.bankAccountNumber ? " ····" + U.esc(String(w.bankAccountNumber).slice(-4)) : "") + "</td>" +
              "<td>" + SX.statusPill(SX.wdStatus, w.status) + "</td>" +
              '<td class="tiny">' + U.timeAgo(w.createdAt) + "</td>" +
              '<td><div class="row-actions">' + (c.user.role==="super_admin"?'<button class="btn btn-outline btn-sm" data-bank-details="'+w.id+'">Full bank details</button>':'') + actions + "</div></td></tr>";
          }).join("") + "</tbody></table></div>"
        : '<div class="empty-state"><div class="es-icon">' + SX.icon("banknote", 24) + '</div><b>No withdrawals</b>Requests will appear here for review.</div>';
      bind();
    }

    async function act(w, action, extra) {
      var note = extra;
      if (action === "paid") {
        note = await SX.modal({ title: "Confirm completed bank transfer", sub: "Transfer the funds outside this app first. Enter the real bank transfer reference for the audit trail.",
          body: '<div class="field"><label for="payoutReference">Bank transfer reference</label><input class="input" id="payoutReference" maxlength="120" autocomplete="off"></div>',
          actions: [{ label: "Cancel", value: null }, { label: "Mark paid", cls: "btn-primary", onClick: function (bd) {
            var ref = bd.querySelector("#payoutReference").value.trim();
            if (!ref) { SX.toast("Reference required", "Enter the completed transfer reference.", "warn"); return false; }
            return ref;
          } }] });
        if (!note) return;
      }
      if (action === "reject") {
        var r = await SX.modal({ title: "Reject withdrawal", sub: "Reserved funds are released back to the customer's available balance.", body: '<div class="field"><label>Reason (mandatory)</label><textarea class="input" id="wdRj" rows="3"></textarea></div>', actions: [{ label: "Cancel", cls: "btn-outline", value: null }, { label: "Reject", cls: "btn-danger", onClick: function (bd) { return bd.querySelector("#wdRj").value.trim(); } }] });
        if (!r) return;
        note = r;
      }
      if (action === "approve" && w.amountMinor >= HIGH_VALUE_MINOR) {
        var ok2 = await SX.confirm({ title: "High-value withdrawal", sub: U.naira(w.amountMinor) + " is a high-value manual payout. Check the recipient details and your available bank funds before approving.", confirmLabel: "Approve for manual transfer" });
        if (!ok2) return;
      }
      try {
        await SX.api.decideWithdrawal(w.id, action, typeof note === "string" ? { note: note, reason: note } : note);
        SX.toast("Withdrawal updated", w.reference + " → " + action, "info");
        wds = await SX.api.allWithdrawals({}); render();
      } catch (err) { SX.toast("Error", err.message, "error", 6000); }
    }

    function bind() {
      U.qsa("[data-bank-details]",mount).forEach(function(b){b.addEventListener("click",function(){var wd=wds.find(function(w){return w.id===b.dataset.bankDetails;});SX.showCustomerFinancials(wd.userId,wd);});});
      U.qsa("[data-wd-approve]", mount).forEach(function (b) { b.addEventListener("click", function () { act(wds.find(function (w) { return w.id === b.dataset.wdApprove; }), "approve"); }); });
      U.qsa("[data-wd-reject]", mount).forEach(function (b) { b.addEventListener("click", function () { act(wds.find(function (w) { return w.id === b.dataset.wdReject; }), "reject"); }); });
      U.qsa("[data-wd-paid]", mount).forEach(function (b) { b.addEventListener("click", function () { act(wds.find(function (w) { return w.id === b.dataset.wdPaid; }), "paid", "Paid via bank transfer."); }); });
      U.qsa("[data-wd-failed]", mount).forEach(function (b) { b.addEventListener("click", function () { act(wds.find(function (w) { return w.id === b.dataset.wdFailed; }), "failed", "Payout failed at provider."); }); });
    }
    render();
  });

  /* ================= staff ================= */
  SX.onPage("a_staff", async function (c) {
    var mount = document.getElementById("staffTable");
    var staff = await SX.api.staff();
    var isSuper = c.user.role === "super_admin";

    var ROLE_DOCS = {
      super_admin: "All platform configuration and staff management.",
      operations_manager: "Trade review and operational customer support.",
      rate_manager: "Create and update gift card rates.",
      finance_officer: "Review and process withdrawals; inspect wallet ledger.",
      customer_support: "View permitted customer and trade information; no financial approval."
    };

    function render() {
      mount.innerHTML = '<div class="table-card"><table class="tbl"><thead><tr><th>Staff member</th><th>Role</th><th>Status</th><th>Added</th>' + (isSuper ? '<th class="num">Change role</th>' : "<th></th>") + "</tr></thead><tbody>" +
        staff.map(function (s) {
          return "<tr>" +
            '<td><b>' + U.esc(s.name || s.email) + '</b><br><span class="tiny muted">' + U.esc(s.email) + "</span></td>" +
            "<td>" + roleChip(s.role) + "</td>" +
            "<td>" + userPill(s.status) + "</td>" +
            '<td class="tiny">' + U.fmtDate(s.createdAt) + "</td>" +
            (isSuper ? '<td><div class="row-actions">' + (s.uid
              ? '<select class="input" data-role="' + s.uid + '" style="width:auto;padding:7px 30px 7px 10px;font-size:13px">' +
                Object.keys(SX.ROLES).map(function (r) { return '<option value="' + r + '"' + (r === s.role ? " selected" : "") + ">" + SX.ROLES[r] + "</option>"; }).join("") +
                "</select>"
              : '<span class="tiny muted">Takes effect when they sign up</span>') + "</div></td>" : "<td></td>") +
            "</tr>";
        }).join("") + "</tbody></table></div>" +
        '<div class="panel" style="margin-top:18px"><h3 style="font-size:16px">Least-privilege roles</h3><div class="perm-grid" style="grid-template-columns:1fr;margin-top:10px">' +
        Object.keys(SX.ROLES).map(function (r) { return "<div><b>" + SX.ROLES[r] + "</b> — " + ROLE_DOCS[r] + "</div>"; }).join("") +
        '</div><p class="tiny muted" style="margin:10px 0 0">High-value withdrawals (≥ ₦500,000) require second-person approval. All adjustments are audited.</p></div>';
      U.qsa("[data-role]", mount).forEach(function (sel) {
        sel.addEventListener("change", async function () {
          var ok = await SX.confirm({ title: "Change role?", sub: "Permissions take effect on the user's next sign-in.", confirmLabel: "Change" });
          if (!ok) { sel.value = staff.find(function (s) { return s.uid === sel.dataset.role; }).role; return; }
          try {
            await SX.api.setStaffRole(sel.dataset.role, sel.value);
            SX.toast("Role updated", "", "info");
            staff = await SX.api.staff(); render();
          } catch (err) { SX.toast("Error", err.message, "error"); render(); }
        });
      });
    }

    document.getElementById("inviteBtn").addEventListener("click", function () {
      SX.modal({
        title: "Invite staff member",
        sub: "Invitations are role-bound. The invitee must sign up or sign in with this exact email and verify it. Saving an invitation does not send an onboarding email.",
        body:
          '<div class="field"><label for="stName">Full name</label><input class="input" id="stName" placeholder="e.g. Musa Danladi"></div>' +
          '<div class="field"><label for="stEmail">Work email</label><input class="input" id="stEmail" type="email" placeholder="name@speedyexchange.ng"></div>' +
          '<div class="field"><label for="stRole">Role</label><select class="input" id="stRole">' +
          Object.keys(SX.ROLES).filter(function (r) { return r !== "super_admin"; }).map(function (r) {
            return '<option value="' + r + '">' + SX.ROLES[r] + "</option>";
          }).join("") + "</select><div class=\"hint\" id=\"stRoleHint\">" + ROLE_DOCS.operations_manager + "</div></div>",
        actions: [
          { label: "Cancel", cls: "btn-outline", value: null },
          { label: "Save invite", cls: "btn-primary", onClick: async function (bd) {
              var email = bd.querySelector("#stEmail").value.trim();
              if (!/^\S+@\S+\.\S+$/.test(email)) { SX.toast("Valid email required", "", "warn"); return false; }
              try {
                await SX.api.inviteStaff({ name: bd.querySelector("#stName").value.trim(), email: email, role: bd.querySelector("#stRole").value });
                SX.toast("Invitation saved", email + " should sign up/sign in with this address, verify it, then check verification or sign in again. Share the sign-in link with them.", "info", 9000);
                staff = await SX.api.staff(); render();
                return true;
              } catch (err) { SX.toast("Error", err.message, "error"); return false; }
            } }
        ],
        onOpen: function (bd) {
          bd.querySelector("#stRole").addEventListener("change", function (e) {
            bd.querySelector("#stRoleHint").textContent = ROLE_DOCS[e.target.value] || "";
          });
        }
      });
    });
    render();
  });

  /* ================= audit ================= */
  SX.onPage("a_audit", async function () {
    var mount = document.getElementById("auditList");
    var filterSel = document.getElementById("auditFilter");
    var cats = ["all", "trade", "withdrawal", "wallet", "rate", "brand", "user", "staff", "bank"];
    filterSel.innerHTML = cats.map(function (k) {
      return '<option value="' + (k === "all" ? "" : k + ".") + '">' + (k === "all" ? "All activity" : k.charAt(0).toUpperCase() + k.slice(1)) + "</option>";
    }).join("");

    async function load() {
      var logs = await SX.api.auditLogs({ action: filterSel.value.replace(/\.$/, "") });
      mount.innerHTML = logs.length ? logs.map(auditRow).join("") : '<div class="empty-state"><b>No audit entries</b>Sensitive actions are recorded here automatically.</div>';
    }
    // (uses the module-scope auditRow helper)
    filterSel.addEventListener("change", load);
    load();
  });
})();