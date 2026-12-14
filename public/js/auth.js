/* ============================================================
   SpeedyExchange — auth.js
   Handles the auth pages: register, login and verify-email.
   ============================================================ */
(function () {
  "use strict";
  var SX = window.SX, U = SX.util;

  function nextParam() {
    var m = new URLSearchParams(location.search).get("next");
    return m && (/^(dashboard|admin)\/[a-z-]+\.html(?:\?[^#]*)?$/.test(m) || /^admin:[a-z_]+$/.test(m)) ? m : null;
  }
  function redirectAfterLogin(user) {
    var next=nextParam();
    var destination=SX.accountDestination?SX.accountDestination(user,next):(user && user.isAdmin?'admin/index.html':next || 'dashboard/index.html');
    location.replace('../'+destination);
  }

  document.addEventListener("DOMContentLoaded",function(){
    var next=nextParam();if(!next)return;
    document.querySelectorAll('a[href="register.html"],a[href="login.html"]').forEach(function(a){a.href=a.getAttribute("href")+"?next="+encodeURIComponent(next);});
  });
  function setBusy(form, busy, label) {
    var btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    btn.disabled = busy;
    if (busy) { btn.dataset.orig = btn.innerHTML; btn.innerHTML = label || "Please wait…"; }
    else if (btn.dataset.orig) btn.innerHTML = btn.dataset.orig;
  }
  function showError(form, msg) {
    var box = form.querySelector(".form-error");
    if (box) { box.textContent = msg; box.classList.add("show"); }
    else SX.toast("Error", msg, "error");
  }

  /* ---------- register ---------- */
  var regForm = document.getElementById("registerForm");
  if (regForm) {
    var pw = document.getElementById("regPassword"),
        bar = document.getElementById("pwStrength");
    if (pw && bar) {
      pw.addEventListener("input", function () {
        var v = pw.value, score = 0;
        if (v.length >= 8) score++;
        if (v.length >= 12) score++;
        if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
        if (/\d/.test(v)) score++;
        if (/[^A-Za-z0-9]/.test(v)) score++;
        var pct = Math.min(100, score * 20);
        bar.style.width = pct + "%";
        bar.style.background = pct < 40 ? "var(--red)" : pct < 80 ? "var(--orange)" : "var(--green)";
      });
    }
    regForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fd = new FormData(regForm);
      var data = {
        firstName: (fd.get("firstName") || "").trim(),
        lastName: (fd.get("lastName") || "").trim(),
        email: (fd.get("email") || "").trim(),
        phone: (fd.get("phone") || "").trim(),
        password: fd.get("password") || ""
      };
      if (!data.firstName || !data.lastName) return showError(regForm, "Please enter your first and surname.");
      if (!/^\+?[\d\s-]{7,18}$/.test(data.phone)) return showError(regForm, "Please enter a valid phone number.");
      if (data.password.length < 8) return showError(regForm, "Password must be at least 8 characters.");
      if (!regForm.querySelector("#terms").checked) return showError(regForm, "Please accept the terms to continue.");
      setBusy(regForm, true, "Creating account…");
      try {
        var user = await SX.api.register(data);
        if (user && !user.emailVerified) {
          SX.toast("Verify your email", "We sent a link to " + user.email + ". Trading unlocks once you click it.", "info", 6500);
          location.replace("../auth/verify-email.html"+(nextParam()?"?next="+encodeURIComponent(nextParam()):""));
          return;
        }
        SX.toast("Welcome, " + user.firstName + "!", "Your account is ready — let's get you paid.", "info", 4500);
        redirectAfterLogin(user);
      } catch (err) {
        showError(regForm, err.message || "Registration failed.");
        setBusy(regForm, false);
      }
    });
  }

  /* ---------- login ---------- */
  var loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fd = new FormData(loginForm);
      var email = (fd.get("email") || "").trim(), password = fd.get("password") || "";
      if (!email || !password) return showError(loginForm, "Enter your email and password.");
      setBusy(loginForm, true, "Signing in…");
      try {
        var user = await SX.api.login(email, password);
        if (!user.emailVerified && !new URLSearchParams(location.search).get("skipverify")) {
          SX.toast("Verify your email", "Trading is blocked until your email is verified.", "warn", 4500);
        }
        redirectAfterLogin(user);
      } catch (err) {
        showError(loginForm, err.message || "Sign-in failed.");
        setBusy(loginForm, false);
      }
    });

    var forgot = document.getElementById("forgotLink");
    if (forgot) {
      forgot.addEventListener("click", async function (e) {
        e.preventDefault();
        var email = (new FormData(loginForm).get("email") || "").trim();
        if (!email) {
          email = await SX.modal({
            title: "Reset your password",
            sub: "Enter the email you registered with. We'll send you a reset link.",
            body: '<div class="field"><input class="input" id="resetEmail" type="email" placeholder="you@example.com"></div>',
            actions: [
              { label: "Cancel", cls: "btn-outline", value: null },
              { label: "Send link", cls: "btn-primary", onClick: function (bd) { return bd.querySelector("#resetEmail").value.trim() || false; } }
            ]
          });
          if (!email) return;
        }
        try {
          await SX.api.resetPassword(email);
          SX.toast("Reset link sent", "If an account exists for " + email + ", a reset link is on its way.", "info", 6000);
        } catch (err) { SX.toast("Error", err.message, "error"); }
      });
    }
  }

  /* ---------- google (login + register) ---------- */
  Array.prototype.slice.call(document.querySelectorAll("[data-google]")).forEach(function (btn) {
    btn.addEventListener("click", async function () {
      var orig = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = "Opening Google…";
      try {
        var user = await SX.api.googleSignIn();
        redirectAfterLogin(user);
      } catch (err) {
        var code = err && err.code;
        if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
          SX.toast("Google sign-in", (err && err.message) || "Could not sign in with Google.", "error", 7000);
        }
        btn.disabled = false;
        btn.innerHTML = orig;
      }
    });
  });

  /* ---------- verify email ---------- */
  var verifyPage = document.getElementById("verifyEmailPage");
  if (verifyPage) {
    var statusEl = document.getElementById("verifyStatus");
    var resendBtn = document.getElementById("resendBtn");

    var checking=false,finished=false,interval;
    var checkBtn=document.getElementById('checkVerificationBtn');
    async function refresh(){
      if(checking || finished)return;checking=true;if(checkBtn)checkBtn.disabled=true;
      try{
        await SX.api.ready;
        var u=await SX.api.refreshCurrent();
        if(!u){statusEl.innerHTML='<div class="notice warn"><span>Your session has expired. Sign in again, then check verification.</span></div><a class="btn btn-primary" href="login.html">Sign in</a>';return;}
        SX.user=u;
        if(u.emailVerified){
          finished=true;clearInterval(interval);
          var destination=SX.accountDestination?SX.accountDestination(u,nextParam()):(u.isAdmin?'admin/index.html':nextParam() || 'dashboard/index.html');
          statusEl.innerHTML='<div class="notice green"><span><b>Email verified.</b> Your '+(u.isAdmin?'staff':'customer')+' account is ready.</span></div><a class="btn btn-primary btn-block" href="../'+U.esc(destination)+'">Continue to '+(u.isAdmin?'admin':'dashboard')+'</a>';
          if(resendBtn)resendBtn.hidden=true;if(checkBtn)checkBtn.hidden=true;
          return;
        }
        statusEl.innerHTML='<div class="notice info"><span>Open the verification link sent to <b>'+U.esc(u.email)+'</b>, then return here. We will check again automatically, or tap “I have verified my email”.</span></div>';
      }catch(err){
        statusEl.textContent='';var box=document.createElement('div');box.className='notice warn';box.setAttribute('role','alert');box.textContent='Unable to check verification: '+(err.message || String(err))+' Tap the check button to retry.';statusEl.appendChild(box);
      }finally{checking=false;if(checkBtn)checkBtn.disabled=false;}
    }
    if(checkBtn)checkBtn.onclick=refresh;
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',function(){if(!document.hidden)refresh();});
    interval=setInterval(function(){if(!document.hidden)refresh();},15000);
    window.addEventListener('pagehide',function(){clearInterval(interval);});
    if(resendBtn)resendBtn.onclick=async function(){
      resendBtn.disabled=true;
      try{await SX.api.sendVerification();SX.toast('Email sent','Open the newest verification link. Check spam/junk too.','info');}
      catch(err){SX.toast('Unable to send verification',err.message || String(err),'error');}
      finally{resendBtn.disabled=false;}
    };
    refresh();
  }
})();