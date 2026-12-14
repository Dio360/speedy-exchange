/* ============================================================
   SpeedyExchange — wallet.js
   Wallet history, withdrawal requests with account reauthentication,
   and the settings page (profile, password, bank accounts).
   ============================================================ */
(function () {
  "use strict";
  var SX = window.SX, U = SX.util;

  SX.openBankForm = function(existing,onSaved) {
    existing=existing || {};
    var directory=window.SX_BANK_DIRECTORY || [];
    var chosen=directory.find(function(b){return b.name===existing.bankName || b.legalName===existing.bankName;});
    return SX.modal({title:existing.id?"Change bank account":"Add bank account",wide:true,
      sub:"Account details are entered by you, not verified with a bank. Changes apply to future requests only; existing withdrawals keep their original recipient.",
      body:'<div class="field"><label for="bankSearch">Search Nigerian banks, microfinance or fintech</label><input class="input" id="bankSearch" type="search" placeholder="Search by name"></div>'+ 
        '<div class="field"><label for="bkName">Institution</label><select class="input" id="bkName"></select><div class="hint" id="bankDirectoryCount"></div></div>'+ 
        '<div class="field" id="manualBankWrap"><label for="manualBankName">Bank name (if not listed)</label><input class="input" id="manualBankName" value="'+U.esc(existing.bankName || '')+'"></div>'+ 
        '<div class="field"><label for="bkAcc">Account number (10 digits)</label><input class="input mono" id="bkAcc" maxlength="10" inputmode="numeric" autocomplete="off" value="'+U.esc(existing.accountNumber || '')+'"></div>'+ 
        '<div class="field"><label for="bkOwner">Account holder name</label><input class="input" id="bkOwner" maxlength="120" value="'+U.esc(existing.accountName || '')+'"></div>',
      onOpen:function(bd){
        var select=bd.querySelector("#bkName"),search=bd.querySelector("#bankSearch");
        function populate(){
          var previous=select.value || (chosen && chosen.id) || "";
          var q=search.value.toLowerCase().trim();
          var matches=directory.filter(function(b){return (b.name+" "+b.legalName).toLowerCase().indexOf(q)!==-1;});
          select.innerHTML='<option value="">Choose an institution</option>'+matches.map(function(b){return '<option value="'+U.esc(b.id)+'">'+U.esc(b.name)+' — '+U.esc(b.type.replace(/_/g,' '))+'</option>';}).join('')+'<option value="other">Other / not listed</option>';
          if(matches.some(function(b){return b.id===previous;}))select.value=previous;
          else if(existing.id && !chosen && !q)select.value="other";
          bd.querySelector("#bankDirectoryCount").textContent=matches.length+" institutions shown · directory snapshot 8 Nov 2026; availability may change.";
          toggle();
        }
        function toggle(){bd.querySelector("#manualBankWrap").hidden=select.value!=="other";}
        search.addEventListener("input",populate);select.addEventListener("change",toggle);populate();
      },
      actions:[{label:"Cancel",value:null},{label:"Save account",cls:"btn-primary",onClick:async function(bd){
        var selection=bd.querySelector("#bkName").value;
        var bank=directory.find(function(b){return b.id===selection;});
        var bankName=selection==="other"?bd.querySelector("#manualBankName").value.trim():(bank && bank.name);
        var number=bd.querySelector("#bkAcc").value.trim(),owner=bd.querySelector("#bkOwner").value.trim();
        if(!bankName || !/^\d{10}$/.test(number) || !owner){SX.toast("Check bank details","Select a bank, enter all ten account digits and the account holder name.","warn");return false;}
        var data={bankName:bankName,bankCode:bank?bank.code:"",bankCodeScheme:bank?bank.codeScheme:"not-listed",accountNumber:number,accountName:owner.toUpperCase()};
        try{
          if(existing.id)await SX.api.replaceBankAccount(existing.id,data);else await SX.api.addBankAccount(data);
          if(onSaved)await onSaved();SX.toast("Bank details saved","Existing withdrawals have not been redirected.","info");return true;
        }catch(err){SX.toast("Unable to save bank",err.message,"error");return false;}
      }}]
    });
  };

  /* ================= wallet page ================= */
  SX.onPage("c_wallet", async function () {
    var w = await SX.api.myWallet();
    var txs = await SX.api.myWalletTransactions();

    document.getElementById("wlAvailable").textContent = U.naira(w.availableMinor);
    document.getElementById("wlPending").textContent = U.naira(w.pendingMinor);
    document.getElementById("wlCount").textContent = txs.length;
    var credits = txs.filter(function (x) { return x.direction === "credit"; }).reduce(function (s, x) { return s + x.amountMinor; }, 0);
    document.getElementById("wlCredits").textContent = U.naira(credits);

    var filter = "all";
    var seg = document.getElementById("txFilter");
    seg.innerHTML = ["all", "trade_credit", "withdrawal_reserve", "withdrawal_payout", "withdrawal_release", "admin_adjustment"]
      .map(function (k, i) {
        var label = k === "all" ? "All" : (SX.TX_META[k] ? SX.TX_META[k].label : k);
        return '<button class="' + (i === 0 ? "active" : "") + '" data-f="' + k + '">' + label + "</button>";
      }).join("");
    U.qsa("button", seg).forEach(function (b) {
      b.addEventListener("click", function () {
        U.qsa("button", seg).forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        filter = b.dataset.f;
        render();
      });
    });
    function render() {
      var shown = txs.filter(function (x) { return filter === "all" || x.type === filter; });
      var mount = document.getElementById("txList");
      mount.innerHTML = shown.length
        ? shown.map(function (x) { return SX.renderTxRow(x, { showRef: true }); }).join("")
        : '<div class="empty-state"><b>No transactions</b>Wallet activity will appear here.</div>';
    }
    render();
  });

  /* ================= withdrawals page ================= */
  SX.onPage("c_withdrawals", async function () {
    var w = await SX.api.myWallet();
    var banks = await SX.api.myBankAccounts();
    var wds = await SX.api.myWithdrawals();

    document.getElementById("wdAvailable").textContent = U.naira(w.availableMinor);
    document.getElementById("wdPending").textContent = U.naira(w.pendingMinor);

    var form = document.getElementById("wdForm");
    var bankSel = document.getElementById("wdBank");
    var amountInput = document.getElementById("wdAmount");

    function renderBanks() {
      banks = banks.slice().sort(function (a, b) { return (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0); });
      bankSel.innerHTML = banks.length
        ? banks.map(function (b) {
            return '<option value="' + b.id + '"' + (b.isDefault ? " selected" : "") + ">" +
              U.esc(b.bankName) + " ····" + U.esc(String(b.accountNumber).slice(-4)) + " (" + U.esc(b.accountName) + ")</option>";
          }).join("")
        : '<option value="">No bank account saved</option>';
      document.getElementById("addBankHint").style.display = banks.length ? "none" : "";
      var canSubmit = banks.length > 0;
      form.querySelector("button[type=submit]").disabled = !canSubmit;
    }
    renderBanks();

    U.qsa(".quick-amt", document).forEach(function (b) {
      b.addEventListener("click", function () {
        amountInput.value = Number(b.dataset.amt).toLocaleString("en-NG");
        amountInput.dispatchEvent(new Event("input"));
      });
    });
    amountInput.addEventListener("input", function () {
      var minor = U.parseNairaInput(amountInput.value);
      var out = document.getElementById("wdOut");
      if (!minor) { out.textContent = ""; return; }
      var over = minor > w.availableMinor;
      out.innerHTML = over
        ? '<span style="color:var(--red)">Exceeds available balance (' + U.naira(w.availableMinor) + ")</span>"
        : "You will receive <b>" + U.naira(minor) + "</b> · reserved immediately, released if the payout fails.";
    });

    var submitting = false;
    form.addEventListener("submit", async function (e) {
      if (submitting) { e.preventDefault(); return; }
      e.preventDefault();
      var minor = U.parseNairaInput(amountInput.value);
      var bankId = bankSel.value;
      if (!bankId) { openBankModal(); return; }
      if (!minor || minor < 100000) { SX.toast("Amount too small", "Minimum withdrawal is ₦1,000.00.", "warn"); return; }
      if (minor > w.availableMinor) { SX.toast("Insufficient balance", "Amount exceeds your available balance.", "error"); return; }
      submitting = true;
      try {
        var proofId = await verifyEmail(minor,bankId);
        if (!proofId) return;
        var wd = await SX.api.createWithdrawal({ bankAccountId: bankId, amountMinor: minor, proofId:proofId });
        amountInput.value = "";
        SX.toast("Withdrawal requested", "Your funds are reserved. An administrator will review and manually transfer your payout.", "info");
        await refresh();

      } catch (err) { SX.toast("Request failed", err.message || String(err), "error", 6000); }
      finally { submitting = false; }
    });

    document.getElementById("addBankBtn").addEventListener("click", openBankModal);

    /* --- list --- */
    var listEl = document.getElementById("wdList");
    function renderList() {
      if (!wds.length) {
        listEl.innerHTML = '<div class="empty-state"><div class="es-icon">' + SX.icon("banknote", 24) + '</div><b>No withdrawals yet</b>Cash out your balance to your saved bank account.</div>';
        return;
      }
      listEl.innerHTML = wds.map(function (wd) {
        var bank = banks.find(function (b) { return b.id === wd.bankAccountId; }) || {};
        var canVerify = wd.status === "pending_verification";
        return '<div class="trade-item" data-wd="' + wd.id + '">' +
          '<span class="tx-ico pending">' + SX.icon("banknote", 17) + "</span>" +
          '<div class="ti-main"><div class="ti-ref">' + U.esc(wd.reference) + "</div>" +
          '<div class="ti-title">' + U.esc(bank.bankName || wd.bankName || "Bank account") + " ····" + U.esc(String(bank.accountNumber || wd.bankAccountNumber || "").slice(-4)) + "</div>" +
          '<div class="ti-meta"><span>' + U.fmtDateTime(wd.createdAt) + "</span>" +
          (wd.reviewNote ? "<span>· " + U.esc(wd.reviewNote) + "</span>" : "") + "</div></div>" +
          '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:7px">' +
          '<div class="ti-amt"><b>' + U.naira(wd.amountMinor) + "</b><span>" + (wd.feeMinor ? "fee " + U.naira(wd.feeMinor) : "no fee") + "</span></div>" +
          SX.statusPill(SX.wdStatus, wd.status) +
          (canVerify ? '<button class="btn btn-primary btn-sm" data-otp="' + wd.id + '">Verify identity</button>' : "") +
          "</div></div>";
      }).join("");
      U.qsa("[data-otp]", listEl).forEach(function (b) {
        b.addEventListener("click", function () {
          SX.toast("Legacy withdrawal", "Contact support to review this older reserved request. Do not submit a duplicate.", "warn");
        });
      });
    }

    async function verifyEmail(amountMinor,bankAccountId) {
      var challenge=await SX.api.requestWithdrawalCode({amountMinor:amountMinor,bankAccountId:bankAccountId});
      var nextSend=Date.now()+challenge.resendAfter*1000;
      var recipient=banks.find(function(b){return b.id===bankAccountId;}) || {};
      return SX.modal({
        title:"Verify withdrawal email",
        sub:"Enter the six-digit code sent to your registered email. Check spam too. It expires in five minutes; three attempts are allowed.",
        body:'<div class="field"><label for="withdrawalCode">Email code</label><input class="input mono" id="withdrawalCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></div><p class="tiny muted">Confirming ' + U.naira(amountMinor) + ' to ' + U.esc(recipient.bankName || 'your selected bank') + ' ····' + U.esc(String(recipient.accountNumber || '').slice(-4)) + '. Never share this code with anyone.</p>',
        actions:[{label:"Cancel",value:null,cls:"btn-ghost"},
          {label:"Resend",cls:"btn-outline",onClick:async function(bd){
            if(Date.now()<nextSend){SX.toast("Please wait","Wait 60 seconds between code requests.","warn");return false;}
            try{challenge=await SX.api.requestWithdrawalCode({amountMinor:amountMinor,bankAccountId:bankAccountId});nextSend=Date.now()+challenge.resendAfter*1000;bd.querySelector("#withdrawalCode").value="";SX.toast("New code requested","Use the newest code in your inbox.","info");}
            catch(err){SX.toast("Unable to resend",err.message,"error");}return false;
          }},
          {label:"Verify & request withdrawal",cls:"btn-primary",onClick:async function(bd){
            var input=bd.querySelector("#withdrawalCode");
            if(!/^\d{6}$/.test(input.value.trim())){SX.toast("Enter all six digits","","warn");return false;}
            try{var verified=await SX.api.verifyWithdrawalCode({challengeId:challenge.challengeId,code:input.value.trim()});input.value="";return verified.proofId;}
            catch(err){input.value="";SX.toast("Verification failed",err.message,"error");return false;}
          }}]
      });
    }

    /* --- bank modal --- */
    function openBankModal() { return SX.openBankForm({},refresh); }

    /* --- refresh data --- */
    async function refresh() {
      w = await SX.api.myWallet();
      banks = await SX.api.myBankAccounts();
      wds = await SX.api.myWithdrawals();
      document.getElementById("wdAvailable").textContent = U.naira(w.availableMinor);
      document.getElementById("wdPending").textContent = U.naira(w.pendingMinor);
      renderBanks();
      renderList();
    }
    renderList();
  });

  /* ================= settings page ================= */
  SX.onPage("c_settings", async function (c) {
    var access=document.createElement('section');access.className='card';access.style.marginBottom='20px';
    var accessBody=document.createElement('div');accessBody.className='card-body';
    var heading=document.createElement('h3');heading.textContent='Account access';
    var status=document.createElement('p');status.className='small muted';status.textContent='Signed in as '+c.user.email+' · Role: '+(SX.ROLES[c.user.role] || 'Customer');
    var check=document.createElement('button');check.type='button';check.className='btn btn-outline btn-sm';check.textContent='Refresh staff access';
    check.onclick=async function(){check.disabled=true;status.textContent='Checking your verified account and invitation…';
      try{var info=await SX.api.staffAccessInfo();
        if(info.state==='assigned'){SX.user=info.user;location.replace('../'+SX.staffHome(info.user));return;}
        if(!info.user){status.textContent='Session expired. Sign in again.';return;}
        status.textContent='Account: '+info.user.email+' · ';
        if(!info.user.emailVerified)status.textContent+='Verify this email first, then check again.';
        else if(info.state==='claimed')status.textContent+='The invitation was already claimed, but this profile has no staff role. Ask the Super Admin to reissue the invitation for this exact email.';
        else if(info.state==='pending')status.textContent+='An invitation exists but could not be applied. Ask the Super Admin to check the role and deployed Firestore rules.';
        else status.textContent+='No pending staff invitation or assigned staff role exists for this email. Ask the Super Admin to invite this exact address.';
      }catch(err){status.textContent='Staff access could not be checked: '+(err.message || String(err))+'. Check that the updated Firestore rules are deployed.';}
      finally{check.disabled=false;}
    };
    accessBody.append(heading,status,check);access.appendChild(accessBody);document.getElementById('page').prepend(access);

    var u = c.user;

    /* profile */
    var pf = document.getElementById("profileForm");
    document.getElementById("firstName").value = u.firstName || "";
    document.getElementById("lastName").value = u.lastName || "";
    document.getElementById("email").value = u.email;
    document.getElementById("phone").value = u.phone || "";
    pf.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fd = new FormData(pf);
      try {
        await SX.api.updateProfile({ firstName: fd.get("firstName"), lastName: fd.get("lastName"), phone: fd.get("phone") });
        SX.toast("Profile saved", "", "info");
        setTimeout(function () { location.reload(); }, 600);
      } catch (err) { SX.toast("Error", err.message, "error"); }
    });

    /* password */
    var pwf = document.getElementById("passwordForm");
    pwf.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fd = new FormData(pwf);
      if (fd.get("new") !== fd.get("confirm")) { SX.toast("Mismatch", "New passwords do not match.", "warn"); return; }
      try {
        await SX.api.changePassword(fd.get("current"), fd.get("new"));
        SX.toast("Password updated", "", "info");
        pwf.reset();
      } catch (err) { SX.toast("Error", err.message, "error"); }
    });

    /* bank accounts */
    var bankList = document.getElementById("bankList");
    async function renderBanks() {
      var banks = await SX.api.myBankAccounts();
      if (!banks.length) {
        bankList.innerHTML = '<div class="empty-state" style="padding:30px"><b>No bank accounts</b>Add one to request withdrawals.</div>';
        return;
      }
      bankList.innerHTML = banks.map(function (b) {
        return '<div class="bank-item">' +
          '<span class="bank-logo">' + U.esc((b.bankName || "BK").slice(0, 2).toUpperCase()) + "</span>" +
          '<span class="bi-main"><b>' + U.esc(b.bankName) + " ····" + U.esc(String(b.accountNumber).slice(-4)) +
          (b.isDefault ? ' <span class="pill pill-green" style="margin-left:6px">Default</span>' : "") + "</b>" +
          "<span>" + U.esc(b.accountName) + " · " + U.esc(b.bankCode) + "</span></span>" +
          (b.isDefault ? "" : '<button class="btn btn-ghost btn-sm" data-def="' + b.id + '">Make default</button>') +
          '<button class="btn btn-outline btn-sm" data-edit="' + b.id + '">Change</button>' +
          '<button class="icon-btn danger" data-del="' + b.id + '" title="Remove">' + SX.icon("trash", 15) + "</button>" +
          "</div>";
      }).join("");
      U.qsa("[data-edit]",bankList).forEach(function(button){button.addEventListener("click",function(){SX.openBankForm(banks.find(function(b){return b.id===button.dataset.edit;}),renderBanks);});});
      U.qsa("[data-def]", bankList).forEach(function (b) {
        b.addEventListener("click", async function () { try {await SX.api.setDefaultBank(b.dataset.def); await renderBanks();} catch(err){SX.toast("Unable to change default",err.message,"error");} });
      });
      U.qsa("[data-del]", bankList).forEach(function (b) {
        b.addEventListener("click", async function () {
          var ok = await SX.confirm({ title: "Remove bank account?", sub: "You can add it again later.", confirmLabel: "Remove", danger: true });
          if (ok) {try{await SX.api.deleteBank(b.dataset.del); await renderBanks();}catch(err){SX.toast("Unable to remove bank",err.message,"error");}}
        });
      });
    }
    await renderBanks();
    var addBtn = document.getElementById("addBankBtn2");
    if (addBtn) addBtn.addEventListener("click", function () { SX.openBankForm({},renderBanks); });

    /* support card */
    var sup = document.getElementById("supportCard");
    if (sup) {
      sup.innerHTML = ["whatsapp", "telegram", "email"].map(function (k) {
        var ch = SX.CHANNELS[k];
        return '<a class="contact-card" href="' + ch.href + '" target="_blank" rel="noopener" style="padding:14px 16px">' +
          '<span class="ci" style="background:' + ch.color + ';width:34px;height:34px;border-radius:10px">' + SX.icon(ch.icon, 16) + "</span>" +
          "<span><b style=\"font-size:13.5px\">" + ch.label + "</b><br><span style=\"font-size:12px\">" + U.esc(ch.value) + "</span></span></a>";
      }).join("");
    }
  });
})();