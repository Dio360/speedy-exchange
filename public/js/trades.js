/* ============================================================
   SpeedyExchange — trades.js
   Customer sell flow (brand → rate → denomination → evidence →
   submit) and the personal trade history with detail view.
   ============================================================ */
(function () {
  "use strict";
  var SX = window.SX, U = SX.util;

  var state = {
    brands: [], rates: [],
    country: "US", brandId: null, cardType: "e-code",
    evidence: [] // {name,size,type,dataUrl?,url?}
  };

  SX.onPage("c_sell", async function (c) {
    var page = document.getElementById("page");

    var catalog=await Promise.all([SX.api.brands(),SX.api.rates()]);
    state.brands=catalog[0].filter(function(b){return b.isActive;});state.rates=catalog[1];
    state.cardType="e-code";state.evidence=[];

    if (!state.brands.length) {
      page.innerHTML = '<div class="empty-state"><b>No gift card brands are active right now.</b>Please check back soon.</div>';
      return;
    }
    var requested=new URLSearchParams(location.search);
    state.country=requested.get("country") || "US";
    state.brandId=state.brands.some(function(b){return b.id===requested.get("brand");})?requested.get("brand"):state.brands[0].id;
    state.cardType=requested.get("type")==="physical"?"physical":"e-code";

    page.innerHTML =
      (c.user.emailVerified ? "" :
        '<div class="notice warn">' + SX.icon("alert", 17) +
        '<span>Your email is not verified. You can prepare your trade, but submission is blocked until you <a href="' + c.root + 'auth/verify-email.html">verify your email</a>.</span></div>') +

      '<div class="sell-grid">' +
      "<div class=\"stack\">" +

      // step 1 — card selection
      '<section class="card"><div class="card-head"><h3>1 · Choose your gift card</h3></div><div class="card-body">' +
      '<div class="choice-grid" id="brandChoices" style="margin-bottom:16px"></div>' +
      '<div class="field"><label>Card type</label><div class="choice-grid" id="typeChoices" style="grid-template-columns:1fr 1fr">' +
      '<button type="button" class="choice selected" data-type="e-code"><span><b>E-code</b><span>Delivered by email or code</span></span></button>' +
      '<button type="button" class="choice" data-type="physical"><span><b>Physical card</b><span>Scratch card / gift card</span></span></button>' +
      "</div></div>" +
      "</div></section>" +

      // step 2 — details
      '<section class="card"><div class="card-head"><h3>2 · Card details</h3></div><div class="card-body">' +
      '<div class="field"><label for="tradeCountry">Country</label><select class="input" id="tradeCountry"></select></div>' +
      '<div class="field"><label id="denomLabel" for="denom">Card value</label>' +
      '<input class="input" id="denom" inputmode="decimal" placeholder="e.g. 100">' +
      '<div class="hint" id="denomHint"></div></div>' +
      '<div id="ecodeFields"><div class="field"><label for="giftCardCode">Gift-card code / redemption code <span aria-hidden="true">*</span></label><textarea class="input mono" id="giftCardCode" required rows="3" maxlength="512" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Enter the complete code exactly as supplied"></textarea><div class="hint">Required for e-codes. Do not put the code in general notes or share it in support chats.</div></div>'+ 
      '</div><div class="field"><label for="tradeNotes">Notes for the reviewer (optional)</label>' +
      '<textarea class="input" id="tradeNotes" rows="2"></textarea></div>' +
      "</div></section>" +

      // step 3 — evidence
      '<section class="card"><div class="card-head"><h3>3 · Evidence</h3>' +
      '<span class="spacer"></span><span class="tiny muted">Handle card details carefully</span></div><div class="card-body">' +
      '<div class="upload-zone" id="uploadZone" tabindex="0" role="button">' +
      SX.icon("camera", 26) +
      '<div class="uz-title" id="uploadTitle" style="margin-top:8px">Optional screenshot for this e-code</div>' +
      '<div class="tiny">Front of card (and receipt if you have it) · JPG/PNG · up to 5 files</div>' +
      '<input type="file" id="fileInput" accept="image/jpeg,image/png,image/webp" multiple hidden>' +
      "</div>" +
      '<div class="upload-preview" id="uploadPreview"></div>' +
      '<div class="notice info" style="margin-top:14px">' + SX.icon("lock", 16) +
      "<span>Only upload cards you own. Evidence is for trade review. Uploaded image links must be kept confidential; do not forward them. Avoid including personal information beyond the card itself.</span></div>" +
      "</div></section>" +
      "</div>" +

      // quote sidebar
      '<div class="stack"><section class="card"><div class="card-head"><h3>Your quote</h3></div><div class="card-body">' +
      '<div id="quoteMount"></div>' +
      '<div class="field" style="margin-top:16px"><label class="check"><input type="checkbox" id="confirmOwn"><span>I confirm this card is mine, unspent, and the details are accurate. I understand approval requires manual verification.</span></label></div>' +
      '<button class="btn btn-primary btn-block btn-lg" id="submitTradeBtn">Submit for review</button>' +
      '<div class="tiny muted" style="margin-top:10px;text-align:center">Trades are reviewed within minutes. We trade 24/7.</div>' +
      "</div></section>" +
      '<section class="card"><div class="card-body">' +
      '<div class="quote-line"><span>How review works</span><b></b></div>' +
      '<p class="small muted" style="margin:8px 0 0">1 · We validate the card and evidence.<br>2 · You get a decision with a reason.<br>3 · Approved amounts are credited to your wallet — withdraw to your bank anytime.</p>' +
      "</div></section></div>" +
      "</div>" +

      // history
      '<section style="margin-top:34px"><div class="filter-row"><h3 style="font-family:var(--font-display);font-size:20px;margin-right:auto">Your trades</h3>' +
      '<div class="seg" id="tradeFilter">' +
      '<button class="active" data-f="all">All</button><button data-f="under_review">In review</button><button data-f="approved_and_credited">Credited</button><button data-f="rejected">Rejected</button>' +
      "</div></div><div class=\"stack-sm\" id=\"myTradesList\"></div></section>";

    /* ----- brand & type choices ----- */
    var brandWrap = document.getElementById("brandChoices");
    function renderBrands() {
      brandWrap.innerHTML = state.brands.map(function (b) {
        return '<button type="button" class="choice' + (b.id === state.brandId ? " selected" : "") + '" data-brand="' + b.id + '">' +
          SX.brandLogo(b) + "<span><b>" + U.esc(b.name) + "</b><span>" + U.esc(b.category || "") + "</span></span></button>";
      }).join("");
      U.qsa("[data-brand]", brandWrap).forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.brandId = btn.dataset.brand;
          renderBrands();
          refreshCountries();renderQuote();
        });
      });
    }
    U.qsa("#typeChoices .choice").forEach(function (btn) {
      btn.addEventListener("click", function () {
        U.qsa("#typeChoices .choice").forEach(function (x) { x.classList.remove("selected"); });
        btn.classList.add("selected");
        state.cardType = btn.dataset.type;
        document.getElementById("ecodeFields").hidden=state.cardType!=="e-code";
        document.getElementById("giftCardCode").required=state.cardType==="e-code";
        document.getElementById("uploadTitle").textContent=state.cardType==="physical"?"Upload card photos — at least one required":"Optional screenshot for this e-code";
        refreshCountries();renderQuote();
      });
    });

    /* ----- quote ----- */
    function parseUsd(v) {
      var raw=String(v || "").replace(/[$,\s]/g, "");
      if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return null;
      var n=Number(raw);
      return isFinite(n) && n > 0 ? n : null;
    }
    function refreshCountries(){
      var select=document.getElementById('tradeCountry');
      var countries=SX.cardCountries(state.brands.find(function(b){return b.id===state.brandId;}));
      if(countries.indexOf(state.country)===-1)state.country=countries[0] || '';
      select.innerHTML=countries.length?countries.map(function(code){return '<option value="'+U.esc(code)+'">'+U.esc((window.SX_COUNTRIES[code] || [code])[0])+' ('+U.esc(code)+')'+(state.rates.some(function(r){return r.isActive&&r.brandId===state.brandId&&r.cardType===state.cardType&&r.country===code;})?'':' — Quote pending')+'</option>';}).join(''):'<option value="">No published country rate</option>';
      select.value=state.country;select.disabled=!countries.length;
    }
    document.getElementById('tradeCountry').onchange=function(){state.country=this.value;renderQuote();};
    function currentRate() {
      return state.rates.find(function (r) {
        return r.isActive && r.brandId === state.brandId && r.cardType === state.cardType && (r.country || "US")===state.country;
      }) || null;
    }
    function renderQuote() {
      var r = currentRate();
      var mount = document.getElementById("quoteMount");
      var denom = parseUsd(document.getElementById("denom").value);
      var hint = document.getElementById("denomHint");
      var btn = document.getElementById("submitTradeBtn");

      if (!r) {
        mount.innerHTML = '<div class="notice warn">' + SX.icon("info", 16) + "<span>Quote pending for this country and card type. Please choose another option or contact support.</span></div>";
        btn.disabled = true;
        hint.textContent = "";
        return;
      }
      document.getElementById("denomLabel").textContent="Card value ("+(r.faceCurrency || "USD")+")";
      hint.textContent = "Accepted range: " + SX.faceUnit(r) + r.minUsd + " – " + SX.faceUnit(r) + r.maxUsd;
      var est = denom ? Math.round(denom * r.nairaPerUnit * 100) : null;
      var inRange = denom && denom >= r.minUsd && denom <= r.maxUsd;
      mount.innerHTML =
        '<div class="quote-line"><span>Brand</span><b>' + U.esc((state.brands.find(function (b) { return b.id === state.brandId; }) || {}).name) + "</b></div>" +
        '<div class="quote-line"><span>Card type</span><b>' + (state.cardType === "e-code" ? "E-code" : "Physical") + "</b></div>" +
        '<div class="quote-line"><span>Region · currency</span><b>' + U.esc(r.country || "US") + " · " + U.esc(r.faceCurrency || "USD") + "</b></div>" +
        '<div class="quote-line"><span>Card value</span><b>' + (denom ? U.esc(SX.faceUnit(r)) + denom.toLocaleString() : "—") + "</b></div>" +
        '<div class="quote-line"><span>Rate (locked at submission)</span><b>₦' + Number(r.nairaPerUnit).toLocaleString() + " per " + U.esc(SX.faceUnit(r)) + "1</b></div>" +
        '<div class="quote-total"><span>Estimated payout</span><b>' + (est ? U.naira(est) : "—") + "</b></div>" +
        (denom && !inRange ? '<div class="notice warn" style="margin:10px 0 0">' + SX.icon("alert", 16) + "<span>Outside accepted range — adjust the card value.</span></div>" : "") +
        '<div class="tiny muted" style="margin-top:8px">The rate shown is locked into your trade; later rate changes never alter it.</div>';
      btn.disabled = !c.user.emailVerified || !denom || !inRange;
    }
    document.getElementById("denom").addEventListener("input", U.debounce(renderQuote, 120));
    renderBrands();
    document.querySelector('#typeChoices [data-type="'+state.cardType+'"]').click();

    /* ----- evidence upload ----- */
    var zone = document.getElementById("uploadZone");
    var fileInput = document.getElementById("fileInput");
    zone.addEventListener("click", function () { fileInput.click(); });
    zone.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
    ["dragover", "dragenter"].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add("drag"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove("drag"); });
    });
    zone.addEventListener("drop", function (e) { handleFiles(e.dataTransfer.files); });
    fileInput.addEventListener("change", function () { handleFiles(fileInput.files); fileInput.value = ""; });

    async function handleFiles(files) {
      var list = Array.prototype.slice.call(files || []);
      for (var i = 0; i < list.length; i++) {
        var f = list[i];
        if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { SX.toast("Unsupported file", f.name + " is not an image.", "error"); continue; }
        if (f.size > 5 * 1024 * 1024) { SX.toast("File too large", f.name + " exceeds 5 MB.", "error"); continue; }
        if (state.evidence.length >= 5) { SX.toast("Limit reached", "Maximum of 5 evidence files.", "warn"); break; }
        try {
          var meta = await SX.api.uploadEvidence(f);
          state.evidence.push(meta);
        } catch (err) { SX.toast("Upload failed", err.message || String(err), "error"); }
      }
      renderEvidence();
    }
    function renderEvidence() {
      var wrap = document.getElementById("uploadPreview");
      wrap.innerHTML = state.evidence.map(function (ev, i) {
        var source=SX.safeImageURL(ev.url || ev.dataUrl);
        return '<div class="thumb" title="' + U.esc(ev.name) + '">' +
          (source?'<img src="'+U.esc(source)+'" alt="'+U.esc(ev.name || 'Upload preview')+'" style="width:100%;height:100%;object-fit:cover">':SX.icon("camera",20))+
          '<button class="x" data-i="'+i+'" title="Remove">✕</button></div>';
      }).join("");
      U.qsa(".thumb .x", wrap).forEach(function (b) {
        b.addEventListener("click", function () { state.evidence.splice(Number(b.dataset.i), 1); renderEvidence(); });
      });
    }

    /* ----- submit ----- */
    var submitting=false;
    document.getElementById("submitTradeBtn").addEventListener("click", async function () {
      if(submitting)return;
      if (!document.getElementById("confirmOwn").checked) {
        SX.toast("Confirmation required", "Please confirm the ownership statement first.", "warn");
        return;
      }
      var r = currentRate();
      var denom = parseUsd(document.getElementById("denom").value);
      var code=document.getElementById("giftCardCode").value.trim();
      if(!r || !denom || denom<r.minUsd || denom>r.maxUsd){SX.toast("Check the card value","Choose an active rate and accepted amount.","warn");return;}
      if(state.cardType==="e-code" && code.length<4){SX.toast("Gift-card code required","Enter the complete redemption code.","warn");document.getElementById("giftCardCode").focus();return;}
      if(state.cardType==="physical" && !state.evidence.length){SX.toast("Card image required","Upload at least one clear image of your physical card.","warn");return;}
      var btn = this;submitting=true;
      btn.disabled = true; btn.textContent = "Submitting…";
      try {
        var payload = {
          brandId: state.brandId, rateId: r.id,
          denominationUsd: denom, giftCardCode:state.cardType==="e-code"?code:"", 
          notes: document.getElementById("tradeNotes").value.trim(),
          evidence: state.evidence.map(function (e) { return { name: e.name, size: e.size, type: e.type, dataUrl: e.dataUrl || null, url: e.url || null, stored: e.stored || null }; })
        };
        var t = await SX.api.submitTrade(payload);
        state.evidence = [];
        document.getElementById("denom").value = "";
        document.getElementById("tradeNotes").value = "";
        document.getElementById("giftCardCode").value="";
        document.getElementById("confirmOwn").checked = false;
        renderEvidence(); renderQuote();
        SX.modal({
          title: "Trade submitted ✓",
          body: '<div style="text-align:center;padding:8px 0 4px">' +
            '<div class="pill pill-amber" style="margin-bottom:14px"><span class="dot"></span>Under review</div>' +
            '<p style="margin-bottom:6px">Your reference is</p>' +
            '<div class="mono" style="font-size:22px;font-weight:700;letter-spacing:.04em">' + U.esc(t.reference) + "</div>" +
            '<p class="small muted" style="margin-top:14px">We\'ll notify you when the review completes. Approved amounts are credited to your wallet instantly after review.</p></div>',
          actions: [
            { label: "View my trades", cls: "btn-outline", value: "list" },
            { label: "Done", cls: "btn-primary", value: true }
          ]
        }).then(function (v) { if (v === "list") loadTrades(); });
        loadTrades();
      } catch (err) {
        SX.toast("Submission failed", err.message || String(err), "error", 6000);
      }
      submitting=false;btn.disabled = false; btn.textContent = "Submit for review";
      renderQuote();
    });

    /* ----- history ----- */
    var filter = "all";
    U.qsa("#tradeFilter button").forEach(function (b) {
      b.addEventListener("click", function () {
        U.qsa("#tradeFilter button").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        filter = b.dataset.f;
        loadTrades();
      });
    });

    async function loadTrades() {
      var trades = await SX.api.myTrades();
      var list = document.getElementById("myTradesList");
      var shown = trades.filter(function (t) { return filter === "all" || t.status === filter; });
      if (!shown.length) {
        list.innerHTML = '<div class="empty-state"><div class="es-icon">' + SX.icon("card", 24) + '</div><b>Nothing here</b>Trades matching this filter will appear here.</div>';
        return;
      }
      list.innerHTML = shown.map(function (t) {
        var b = state.brands.find(function (x) { return x.id === t.brandId; });
        var canCancel = ["under_review", "needs_information", "submitted"].indexOf(t.status) !== -1;
        return SX.renderTradeCard(t, b, {
          actions: '<button class="btn btn-ghost btn-sm" data-view="' + t.id + '">Details</button>' +
            (canCancel ? '<button class="btn btn-outline btn-sm" data-cancel="' + t.id + '">Cancel</button>' : "")
        });
      }).join("");
      U.qsa("[data-view]", list).forEach(function (b) {
        b.addEventListener("click", function () { showTrade(shown.find(function (t) { return t.id === b.dataset.view; })); });
      });
      U.qsa("[data-cancel]", list).forEach(function (b) {
        b.addEventListener("click", async function () {
          var ok = await SX.confirm({ title: "Cancel this trade?", sub: "The submission will be withdrawn from the review queue.", confirmLabel: "Cancel trade", danger: true });
          if (!ok) return;
          try { await SX.api.cancelTrade(b.dataset.cancel); SX.toast("Trade cancelled", "", "info"); loadTrades(); }
          catch (err) { SX.toast("Error", err.message, "error"); }
        });
      });
    }

    async function showTrade(t) {
      var b = state.brands.find(function (x) { return x.id === t.brandId; }) || {};
      var amount = t.approvedAmountMinor != null ? t.approvedAmountMinor : t.estimatedPayoutMinor;
      var body =
        '<dl class="kv">' +
        "<dt>Reference</dt><dd class=\"mono\">" + U.esc(t.reference) + "</dd>" +
        "<dt>Brand</dt><dd>" + U.esc(b.name || t.brandId) + " · " + (t.rateSnapshot && t.rateSnapshot.cardType === "physical" ? "Physical" : "E-code") + "</dd>" +
        "<dt>Card value</dt><dd>" + U.esc(SX.faceUnit(t.rateSnapshot)) + U.esc(String(t.denominationUsd)) + " · " + U.esc((t.rateSnapshot && t.rateSnapshot.country) || "US") + "</dd>" +
        "<dt>Rate locked</dt><dd>" + (t.rateSnapshot ? "₦" + Number(t.rateSnapshot.nairaPerUnit).toLocaleString() + " per " + U.esc(SX.faceUnit(t.rateSnapshot)) + "1" : "—") + "</dd>" +
        "<dt>" + (t.approvedAmountMinor != null ? "Credited" : "Estimated payout") + "</dt><dd><b>" + U.naira(amount) + "</b></dd>" +
        "<dt>Status</dt><dd>" + SX.statusPill(SX.tradeStatus, t.status) + "</dd>" +
        "<dt>Submitted</dt><dd>" + U.fmtDateTime(t.createdAt) + "</dd>" +
        "</dl>" +
        (t.reviewNote ? '<div class="notice ' + (t.status === "rejected" ? "red" : t.status === "needs_information" ? "info" : "green") + '" style="margin-top:14px">' +
          SX.icon(t.status === "needs_information" ? "info" : t.status === "rejected" ? "alert" : "check", 16) +
          "<span><b>Reviewer note:</b> " + U.esc(t.reviewNote) + "</span></div>" : "") +
        (t.evidence && t.evidence.length ? '<div style="margin-top:14px"><div class="tiny muted" style="margin-bottom:8px">Evidence (' + t.evidence.length + ")</div>" +
          '<div class="upload-preview">' + SX.evidenceHTML(t.evidence) + '</div></div>' : '') +
        '<div style="margin-top:16px"><div class="tiny muted" style="margin-bottom:8px;font-weight:600">Timeline</div>' +
        t.history.map(function (h) {
          return '<div class="quote-line"><span>' + U.esc(h.action.replace(/_/g, " ")) + '</span><b>' + U.fmtDateTime(h.at) + "</b></div>";
        }).join("") + "</div>";
      SX.modal({ title: "Trade " + t.reference, body: body, wide: true, onOpen:function(bd){SX.bindEvidence(bd,t.evidence || []);}, actions: [{ label: "Close", cls: "btn-primary", value: true }] });
    }

    loadTrades();
  });
})();