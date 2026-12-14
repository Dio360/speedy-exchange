/* ============================================================
   SpeedyExchange — app.js
   Shared chrome (header, sidebar, topbar), route guards,
   shared renderers and page handlers for public pages and the
   customer dashboard (overview, products, rates).
   ============================================================ */
(function () {
  "use strict";
  var SX = window.SX, U = SX.util;

  /* ================= icons ================= */
  var ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/>',
    grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
    percent: '<line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2.5"/><line x1="2" y1="10" x2="22" y2="10"/>',
    wallet: '<path d="M21 12V9a2 2 0 0 0-2-2H5.5A2.5 2.5 0 0 1 3 4.5 2.5 2.5 0 0 1 5.5 2H18"/><path d="M3 6v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 12h-4a2 2 0 0 0 0 4h4z"/><circle cx="17.2" cy="14" r=".6" fill="currentColor"/>',
    banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M5.5 9.5v.01M18.5 14.5v.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.2 9.2a2.8 2.8 0 0 1 5.4.9c0 1.9-2.6 2.5-2.6 4.2"/><circle cx="12" cy="17.3" r=".7" fill="currentColor"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    tag: '<path d="M20.6 13.4 12 22l-9-9V4h9l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shield: '<path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-3"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><circle cx="12" cy="17" r=".7" fill="currentColor"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4.5"/><circle cx="12" cy="8" r=".7" fill="currentColor"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    eye: '<path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>',
    chat: '<path d="M21 11.5a8.5 8.5 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',
    send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    bank: '<path d="M3 21h18M5 21V9M19 21V9M9 21v-6h6v6M2 9l10-6 10 6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    instagram: '<rect x="2.5" y="2.5" width="19" height="19" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.6" cy="6.4" r=".8" fill="currentColor"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14 21 3"/>',
    star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8 5.8 21l1.2-6.9-5-4.9 6.9-1z"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    whatsapp: '<path fill="currentColor" stroke="none" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>'
  };
  SX.icon = function (name, size, sw) {
    return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || "") + "</svg>";
  };

  /* ================= support channels ================= */
  SX.CHANNELS = {
    whatsapp: { label: "WhatsApp", value: "+234 916 594 9428", href: "https://wa.me/2349165949428", icon: "chat", color: "#1FA855" },
    email: { label: "Email", value: "support@speedyexchange.ng", href: "mailto:support@speedyexchange.ng", icon: "mail", color: "#001D66" },
    phone: { label: "Phone", value: "0916 594 9428", href: "tel:+2349165949428", icon: "phone", color: "#001D66" },
    telegram: { label: "Telegram", value: "@speedyexchange", href: "https://t.me/speedyexchange", icon: "send", color: "#2AABEE" },
    instagram: { label: "Instagram", value: "@speedyexchange001", href: "https://instagram.com/speedyexchange001", icon: "instagram", color: "#C13584" },
    tiktok: { label: "TikTok", value: "@speedyexchange001", href: "https://tiktok.com/@speedyexchange001", icon: "music", color: "#111111" },
    x: { label: "X (Twitter)", value: "@speedy_exchange", href: "https://x.com/speedy_exchange", icon: "x", color: "#14201B" }
  };

  SX.ROLES = {
    super_admin: "Super Admin",
    operations_manager: "Operations Manager",
    rate_manager: "Rate Manager",
    finance_officer: "Finance Officer",
    customer_support: "Customer Support"
  };

  /* ================= chrome: logo ================= */
  function logoHTML(root, light) {
    return '<a class="logo" href="' + root + 'index.html">' +
      '<img class="logo-img" src="' + root + "assets/images/" + (light ? "logo-light.png" : "logo.png") + '" alt="SpeedyExchange"></a>';
  }

  /* ================= chrome: public header/footer ================= */
  function renderPublicChrome(root, user) {
    var page = document.body.dataset.page;
    var home = root + (page === "home" ? "" : "index.html");
    var nav = [
      { key: "sell", label: "Sell cards", href: root + "dashboard/sell.html" },
      { key: "rates", label: "Rates", href: root + "rates.html" },
      { key: "how", label: "How it works", href: home + "#how" },
      { key: "faq", label: "FAQ", href: home + "#faq" },
      { key: "contact", label: "Contact", href: root + "contact.html" }
    ];
    var header = document.getElementById("siteHeader");
    if (header) {
      header.className = "site-header";
      header.innerHTML =
        '<div class="container header-inner">' + logoHTML(root) +
        '<nav class="main-nav" id="mainNav">' + nav.map(function (n) {
          return '<a href="' + n.href + '" class="' + (page === n.key ? "active" : "") + '">' + n.label + "</a>";
        }).join("") + "</nav>" +
        '<div class="header-actions">' +
        (user
          ? '<a class="btn btn-outline btn-sm" href="' + root + (user.isAdmin ? SX.staffHome(user) : "dashboard/index.html") + '">Dashboard</a>' +
            '<a class="btn btn-wa btn-sm" href="' + root + 'dashboard/sell.html">Sell a card</a>'
          : '<a class="btn btn-outline btn-sm" href="' + root + 'rates.html">Check rates</a>' +
            '<a class="btn btn-wa btn-sm" href="' + root + 'dashboard/sell.html">Sell a card</a>' ) +
        "</div>" +
        '<button class="nav-toggle" id="navToggle" aria-label="Menu" aria-controls="mainNav" aria-expanded="false">' + SX.icon("menu", 22) + "</button></div>";
      var t = document.getElementById("navToggle"), nv = document.getElementById("mainNav");
      if (t) {
        function closeMenu(){nv.classList.remove("open");t.setAttribute("aria-expanded","false");}
        t.addEventListener("click",function(){var open=nv.classList.toggle("open");t.setAttribute("aria-expanded",String(open));});
        nv.querySelectorAll("a").forEach(function(a){a.addEventListener("click",closeMenu);});
        document.addEventListener("keydown",function(e){if(e.key==="Escape")closeMenu();});
        document.addEventListener("click",function(e){if(!header.contains(e.target))closeMenu();});
      }
    }
    var footer = document.getElementById("siteFooter");
    if (footer) {
      footer.className = "site-footer";
      var ch = SX.CHANNELS;
      footer.innerHTML =
        '<div class="container">' +
        '<div class="footer-grid">' +
        '<div class="footer-brand">' + logoHTML(root, true) +
        "<p>Speed you can trust, every single time.</p>" +
        '<div class="footer-social">' +
        '<a href="' + ch.instagram.href + '" target="_blank" rel="noopener" aria-label="Instagram">' + SX.icon("instagram", 17) + "</a>" +
        '<a href="' + ch.tiktok.href + '" target="_blank" rel="noopener" aria-label="TikTok">' + SX.icon("music", 17) + "</a>" +
        '<a href="' + ch.x.href + '" target="_blank" rel="noopener" aria-label="X (Twitter)">' + SX.icon("x", 17) + "</a>" +
        "</div></div>" +
        "<div><h5>Trade</h5><ul>" +
        '<li><a href="' + root + "dashboard/sell.html" + '">Sell cards</a></li>' +
        '<li><a href="' + root + 'rates.html">Rates</a></li>' +
        '<li><a href="' + home + '#how">How it works</a></li></ul></div>' +
        "<div><h5>Company</h5><ul>" +
        '<li><a href="' + root + 'products.html">Cards we trade</a></li>' +
        '<li><a href="' + home + '#faq">FAQ</a></li>' +
        '<li><a href="' + root + 'contact.html">Contact</a></li></ul></div>' +
        "<div><h5>Legal</h5><ul>" +
        '<li><a href="#" data-pending>Terms of service</a></li>' +
        '<li><a href="#" data-pending>Privacy policy</a></li></ul></div>' +
        '<div class="footer-contact"><h5>Contact</h5><ul>' +
        '<li>' + SX.icon("whatsapp", 14) + '<a href="' + ch.whatsapp.href + '" target="_blank" rel="noopener">' + ch.whatsapp.value + "</a></li>" +
        '<li>' + SX.icon("phone", 14) + '<a href="' + ch.phone.href + '">' + ch.phone.value + "</a></li>" +
        '<li>' + SX.icon("send", 14) + '<a href="' + ch.telegram.href + '" target="_blank" rel="noopener">Telegram</a></li>' +
        '<li>' + SX.icon("mail", 14) + '<a href="' + ch.email.href + '">' + ch.email.value + "</a></li>" +
        "<li>" + SX.icon("clock", 14) + "24/7 — we are always active</li></ul></div>" +
        "</div>" +
        '<div class="footer-bottom"><span>© ' + new Date().getFullYear() + ' SpeedyExchange.</span>' +
        '<span><a href="#" data-pending>Terms</a> · <a href="#" data-pending>Privacy</a></span></div></div>';
      U.qsa("[data-pending]", footer).forEach(function (a) {
        a.addEventListener("click", function (e) {
          e.preventDefault();
          SX.toast("Coming soon", "This page is being finalised and will be published before launch.", "info");
        });
      });
    }
  }

  /* ================= chrome: app sidebar/topbar ================= */
  var CUSTOMER_NAV = [
    { label: "Menu", items: [
      { key: "overview", label: "Overview", href: "index.html", icon: "home" },
      { key: "products", label: "Products", href: "products.html", icon: "grid" },
      { key: "rates", label: "Rates", href: "rates.html", icon: "percent" },
      { key: "sell", label: "Sell gift cards", href: "sell.html", icon: "card" }
    ]},
    { label: "Money", items: [
      { key: "wallet", label: "Wallet", href: "wallet.html", icon: "wallet" },
      { key: "withdrawals", label: "Withdrawals", href: "withdrawals.html", icon: "banknote" }
    ]},
    { label: "Account", items: [
      { key: "settings", label: "Settings", href: "settings.html", icon: "gear" },
      { key: "support", label: "Support", href: "../contact.html", icon: "help", ext: true }
    ]}
  ];
  var ADMIN_NAV = [
    { label: "", items: [
      { key: "a_overview", label: "Overview", href: "index.html", icon: "home" }
    ]},
    { label: "Operations", items: [
      { key: "a_users", label: "Users", href: "users.html", icon: "users" },
      { key: "a_trades", label: "Trades", href: "trades.html", icon: "inbox", badge: "pendingTrades" },
      { key: "a_withdrawals", label: "Withdrawals", href: "withdrawals.html", icon: "banknote" }
    ]},
    { label: "Catalog", items: [
      { key: "a_brands", label: "Gift card brands", href: "brands.html", icon: "tag" },
      { key: "a_rates", label: "Rates", href: "rates.html", icon: "percent" }
    ]},
    { label: "Finance", items: [
      { key: "a_wallets", label: "Wallet ledger", href: "wallets.html", icon: "book" }
    ]},
    { label: "System", items: [
      { key: "a_staff", label: "Staff & roles", href: "staff.html", icon: "userPlus" },
      { key: "a_audit", label: "Audit logs", href: "audit.html", icon: "fileText" }
    ]}
  ];
  var TITLES = {
    overview: ["Overview", "Your account at a glance"],
    products: ["Products", "Supported gift card brands"],
    rates: ["Rates", "Current rates & payout calculator"],
    sell: ["Sell gift cards", "Submit a trade for review"],
    wallet: ["Wallet", "Balance & transaction history"],
    withdrawals: ["Withdrawals", "Cash out to your bank account"],
    settings: ["Settings", "Profile, security & bank details"],
    a_overview: ["Admin overview", "Platform health at a glance"],
    a_users: ["Users", "Customer accounts"],
    a_brands: ["Gift card brands", "Catalog management"],
    a_rates: ["Rates", "Rate versions & history"],
    a_trades: ["Trades", "Review queue & decisions"],
    a_wallets: ["Wallet ledger", "Ledger activity & adjustments"],
    a_withdrawals: ["Withdrawals", "Review, approve & reconcile payouts"],
    a_staff: ["Staff & roles", "Least-privilege administration"],
    a_audit: ["Audit logs", "Immutable trail of sensitive actions"]
  };

  function renderAppChrome(root, area, user, page) {
    var side = document.getElementById("side");
    var topbar = document.getElementById("topbar");
    var navCfg = area === "admin" ? ADMIN_NAV : CUSTOMER_NAV;
    if(area==='admin' && user.role!=='super_admin')navCfg=ADMIN_NAV.map(function(group){return {label:group.label,items:group.items.filter(function(item){return (SX.adminPages[user.role] || []).indexOf(item.href.replace('.html',''))!==-1;})};}).filter(function(group){return group.items.length;});
    var titleKey = area === "admin" ? "a_" + page : page;
    var t = TITLES[titleKey] || [page, ""];

    if (side) {
      side.innerHTML =
        '<div style="padding:6px 10px 14px">' + logoHTML(root) + "</div>" +
        navCfg.map(function (sec) {
          return (sec.label ? '<div class="side-label">' + sec.label + "</div>" : "") +
            sec.items.map(function (it) {
              var active = it.key === titleKey;
              /* nav items are siblings of the current page (admin/ or
                 dashboard/) — hrefs must NOT be prefixed with data-root,
                 which points up to the site root ("../") */
              return '<a class="nav-item' + (active ? " active" : "") + '" href="' + it.href + '"' + (it.ext ? ' target="_blank" rel="noopener"' : "") + ">" +
                SX.icon(it.icon, 18) + "<span>" + it.label + "</span>" +
                (it.badge ? '<span class="badge-count" data-badge="' + it.badge + '" style="display:none"></span>' : "") + "</a>";
            }).join("");
        }).join("") +
        (area === "admin" ? '<div class="side-label"></div><a class="nav-item" href="' + root.replace(/admin\/$/, "") + 'dashboard/index.html?view=customer" id="backToCustomer">' + SX.icon("external", 18) + "<span>Customer view</span></a>" : "") +
        '<div class="side-foot"><div class="side-user">' +
        '<span class="avatar' + (area === "admin" ? " amber" : "") + '">' + U.esc(U.initials(user.firstName, user.lastName)) + "</span>" +
        '<span class="who"><b>' + U.esc((user.firstName + " " + user.lastName).trim() || user.email) + "</b><span>" +
        U.esc(area === "admin" && user.role ? (SX.ROLES[user.role] || user.role) : (user.emailVerified ? "Verified account" : "Unverified")) +
        "</span></span>" +
        '<button class="logout" id="logoutBtn" title="Sign out">' + SX.icon("logout", 17) + "</button>" +
        "</div></div>";
    }
    if (topbar) {
      topbar.innerHTML =
        '<button class="icon-btn side-toggle" id="sideToggle" aria-label="Menu">' + SX.icon("menu", 18) + "</button>" +
        '<div class="topbar-title"><h1>' + U.esc(t[0]) + '</h1><div class="crumb">' + U.esc(t[1]) + "</div></div>" +
        '<div class="spacer"></div>' +
        (area === "admin" ? '<a class="btn btn-ghost btn-sm" href="' + root.replace(/admin\/$/, "") + 'index.html" target="_blank">' + SX.icon("external", 15) + " View site</a>" : '<a class="btn btn-ghost btn-sm" href="' + root.replace(/dashboard\/$/, "") + 'dashboard/sell.html">' + SX.icon("plus", 15) + " New trade</a>") +
        '<span class="avatar' + (area === "admin" ? " amber" : "") + '" style="width:32px;height:32px;font-size:12px">' + U.esc(U.initials(user.firstName, user.lastName)) + "</span>";
    }
    if(SX.mountExperience)SX.mountExperience(topbar || document.body);
    if(area==="admin" && user.role==="super_admin" && topbar){
      var accountButton=document.createElement("button");accountButton.className="btn btn-outline btn-sm";accountButton.textContent="Admin account";topbar.appendChild(accountButton);
      accountButton.onclick=function(){
        var password=SX.api.usesPassword();
        SX.modal({title:"Update existing admin email",sub:"Keeps your current account UID and sole-admin role. Verify the link sent to the new email before signing in with it. Never reuse a password posted in chat.",
          body:'<div class="field"><label for="adminNewEmail">New email</label><input class="input" type="email" id="adminNewEmail" value="chaliejohnson2017@gmail.com" autocomplete="email"></div>'+(password?'<div class="field"><label for="adminCurrentPassword">Current password</label><input class="input" type="password" id="adminCurrentPassword" autocomplete="current-password"></div>':'<p>Continue with Google to confirm your identity.</p>'),
          actions:[{label:"Cancel",value:null},{label:"Send verification link",cls:"btn-primary",onClick:async function(bd){
            var input=bd.querySelector("#adminCurrentPassword");try{await SX.api.requestAdminEmailChange(bd.querySelector("#adminNewEmail").value,input?input.value:"");if(input)input.value="";SX.toast("Check the new inbox","Follow the verification link, then sign in with the new email. Your admin role stays on the same account.","info",10000);return true;}catch(err){if(input)input.value="";SX.toast("Unable to change email",err.message,"error");return false;}
          }}]
        });
      };
    }
    var lo = document.getElementById("logoutBtn");
    if (lo) lo.addEventListener("click", function () { SX.api.logout().then(function () { location.href = root + (area === "admin" ? "" : "") + "index.html"; }); });
    var st = document.getElementById("sideToggle"), scrim = document.getElementById("sideScrim");
    if (st && side) {
      st.addEventListener("click", function () {
        side.classList.toggle("open");
        if (scrim) scrim.classList.toggle("show", side.classList.contains("open"));
      });
      if (scrim) scrim.addEventListener("click", function () { side.classList.remove("open"); scrim.classList.remove("show"); });
    }
  }

  /* ================= shared renderers ================= */
  SX.bestRateFor = function (rates, brandId) {
    var best = null;
    rates.forEach(function (r) {
      if (!r.isActive || r.brandId !== brandId) return;
      if (!best || r.nairaPerUnit > best.nairaPerUnit) best = r;
    });
    return best;
  };

  SX.renderBrandGrid = function (el, brands, rates, opts) {
    opts = opts || {};
    if (!brands.length) {
      el.innerHTML = '<div class="empty-state"><b>No brands available</b>Check back soon.</div>';
      return;
    }
    el.innerHTML = brands.map(function (b) {
      return '<div class="brand-card product-only"><div class="top">'+SX.brandLogo(b)+'<div class="bname">'+U.esc(b.name)+'</div></div></div>';
    }).join("");
  };

  SX.renderRateTable = function (el, rates, brands, opts) {
    opts = opts || {};
    var rows = rates.filter(function (r) { return opts.all ? true : r.isActive; });
    if(!opts.all){brands.filter(function(b){return b.isActive;}).forEach(function(b){["e-code","physical"].forEach(function(type){
      if(!rows.some(function(r){return r.brandId===b.id&&r.cardType===type;}))rows.push({brandId:b.id,cardType:type,faceCurrency:"USD",isActive:false,nairaPerUnit:null});
    });});}

    if (!rows.length) { el.innerHTML = '<div class="empty-state"><b>No rates published</b>Rates appear here once administrators publish them.</div>'; return; }
      el.innerHTML = '<div class="table-card"><table class="tbl"><thead><tr>' +
        "<th>Brand</th><th>Card type · Country</th><th class=\"num\">Rate per local unit</th><th class=\"num\">Min</th><th class=\"num\">Max</th><th>Status</th>" +
        "</tr></thead><tbody>" +
        rows.map(function (r) {
          var b = brands.find(function (x) { return x.id === r.brandId; }) || { name: r.brandId };
          return "<tr" + (opts.onRow ? ' class="clickable" data-rate-id="' + r.id + '"' : "") + ">" +
            '<td><span style="display:flex;align-items:center;gap:10px">' + SX.brandLogo(b, "sm") + "<b>" + U.esc(b.name) + "</b></span></td>" +
            "<td>" + U.esc(r.cardType === "e-code" ? "E-code" : "Physical") + " · " + U.esc(r.faceCurrency || r.currency || "USD") + " · " + U.esc(r.country || "—") + "</td>" +
            '<td class="num"><b class="rate-hi">₦' + (r.nairaPerUnit==null ? '— Quote unavailable' : Number(r.nairaPerUnit).toLocaleString()+" / "+U.esc(SX.faceUnit(r))+"1") + "</b></td>" +
            '<td class="num">' + U.esc(SX.faceUnit(r)) + (r.minUsd != null ? r.minUsd : "—") + "</td>" +
            '<td class="num">' + U.esc(SX.faceUnit(r)) + (r.maxUsd != null ? r.maxUsd : "—") + "</td>" +
            "<td>" + (r.isActive ? '<span class="pill pill-green"><span class="dot"></span>Active</span>' : '<span class="pill pill-neutral"><span class="dot"></span>Awaiting verified quote</span>') + "</td>" +
            "</tr>";
        }).join("") + "</tbody></table></div>";
  };

  SX.renderTradeCard = function (t, brand, opts) {
    opts = opts || {};
    var amount = t.approvedAmountMinor != null ? t.approvedAmountMinor : t.estimatedPayoutMinor;
    var label = t.approvedAmountMinor != null ? "Credited" : "Est. payout";
    return '<div class="trade-item" data-trade-id="' + t.id + '">' +
      SX.brandLogo(brand) +
      '<div class="ti-main"><div class="ti-ref">' + U.esc(t.reference) + "</div>" +
      '<div class="ti-title">' + U.esc(brand ? brand.name : t.brandId) + " · " + U.esc(t.rateSnapshot && t.rateSnapshot.cardType === "physical" ? "Physical" : "E-code") + "</div>" +
      '<div class="ti-meta"><span>Face ' + U.esc(SX.faceUnit(t.rateSnapshot)) + U.esc(String(t.denominationUsd)) +
        (t.rateSnapshot && t.rateSnapshot.country ? " · " + U.esc(t.rateSnapshot.country) : "") +
        "</span><span>" + U.timeAgo(t.createdAt) + "</span></div></div>" +
      '<div class="ti-summary" style="display:flex;flex-direction:column;align-items:flex-end;gap:7px">' +
      '<div class="ti-amt"><b>' + U.naira(amount) + "</b><span>" + label + "</span></div>" +
      SX.statusPill(SX.tradeStatus, t.status) + "</div>" +
      (opts.actions || "") +
      "</div>";
  };

  SX.TX_META = {
    trade_credit: { label: "Trade credit", icon: "plus", cls: "credit" },
    withdrawal_reserve: { label: "Withdrawal reserved", icon: "lock", cls: "pending" },
    withdrawal_release: { label: "Funds released", icon: "refresh", cls: "credit" },
    withdrawal_payout: { label: "Payout sent", icon: "banknote", cls: "debit" },
    admin_adjustment: { label: "Admin adjustment", icon: "edit", cls: "pending" },
    fee: { label: "Fee", icon: "percent", cls: "debit" }
  };
  SX.renderTxRow = function (x, opts) {
    opts = opts || {};
    var m = SX.TX_META[x.type] || { label: x.type, icon: "book", cls: "credit" };
    var sign = x.direction === "credit" ? "+" : "−";
    return '<div class="tx-row">' +
      '<span class="tx-ico ' + m.cls + '">' + SX.icon(m.icon, 17) + "</span>" +
      '<span class="tx-main"><b>' + U.esc(x.description || m.label) + "</b><span>" + U.fmtDateTime(x.createdAt) + (opts.showRef && x.refId ? " · " + U.esc(x.refId) : "") + "</span></span>" +
      '<span class="tx-amt"><b class="' + (x.direction === "credit" ? "plus" : "minus") + '">' + sign + U.naira(x.amountMinor) + "</b><span>" + U.esc(m.label) + "</span></span>" +
      "</div>";
  };

  /* payout calculator (public rates + dashboard rates) */
  SX.mountCalculator = function (mount, ctx) {
    var brands = ctx.brands.filter(function (b) { return b.isActive; });
    var rates = ctx.rates.filter(function (r) { return r.isActive; });
    var ctaHref = (document.body.dataset.area === "customer" ? "sell.html" : (ctx.root || "") + "dashboard/sell.html");
    mount.innerHTML =
      '<div class="panel">' +
      "<h3>Payout calculator</h3>" +
      '<div class="sub">Pick your card and amount — the calculator shows the payout at today’s rate. Indicative until your card is reviewed.</div>' +
      '<div class="field"><label for="calcBrand">Gift card brand</label><select class="input" id="calcBrand">' +
      brands.map(function (b) { return '<option value="' + b.id + '">' + U.esc(b.name) + "</option>"; }).join("") +
      '</select></div>' +
      '<div class="field"><label for="calcType">Card type</label><select class="input" id="calcType"><option value="e-code">E-code</option><option value="physical">Physical card</option></select></div>' +
      '<div class="field"><label for="calcCountry">Country</label><select class="input" id="calcCountry"></select></div>' +
      '<div class="field"><label id="calcAmountLabel" for="calcAmount">Card value</label><input class="input" id="calcAmount" inputmode="decimal" placeholder="e.g. 100"><div class="hint" id="calcRange"></div></div>' +
      '<div class="quote-box" id="calcOut"></div>' +
      '<div style="margin-top:16px"><a class="btn btn-wa btn-block" id="calcCta" href="' + ctaHref + '">Start a trade</a></div>' +
      "</div>";

    var brandSel = mount.querySelector("#calcBrand"),
        typeSel = mount.querySelector("#calcType"),
        countrySel = mount.querySelector("#calcCountry"),
        amt = mount.querySelector("#calcAmount"),
        out = mount.querySelector("#calcOut"),
        rangeHint = mount.querySelector("#calcRange");

    function refreshCountries(){
      var old=countrySel.value;
      var countries=SX.cardCountries(brands.find(function(b){return b.id===brandSel.value;}));
      countrySel.innerHTML=countries.length?countries.map(function(code){return '<option value="'+U.esc(code)+'">'+U.esc((window.SX_COUNTRIES[code] || [code])[0])+' ('+U.esc(code)+')</option>';}).join(''):'<option value="">No published country rate</option>';
      countrySel.disabled=!countries.length;if(countries.indexOf(old)!==-1)countrySel.value=old;
    }
    function currentRate() {
      var r = rates.find(function (x) { return x.brandId === brandSel.value && x.cardType === typeSel.value && (x.country || "US")===countrySel.value; });

      return r || null;
    }
    function render() {
      var r = currentRate();
      var cta=mount.querySelector("#calcCta");
      cta.href=ctaHref+"?brand="+encodeURIComponent(brandSel.value)+"&type="+encodeURIComponent(typeSel.value)+"&country="+encodeURIComponent(countrySel.value);
      cta.hidden=!r;rangeHint.textContent="";
      var usd = parseFloat(String(amt.value).replace(/[$,\s]/g, ""));
      if (!r) { out.innerHTML = '<div class="quote-line"><span>Quote pending for this country and card type.</span></div>'; return; }
      mount.querySelector("#calcAmountLabel").textContent="Card value ("+(r.faceCurrency || "USD")+")";
      rangeHint.textContent = "Accepted range: " + SX.faceUnit(r) + r.minUsd + " – " + SX.faceUnit(r) + r.maxUsd;
      if (!usd || usd <= 0) {
        out.innerHTML = '<div class="quote-line"><span>Rate</span><b>₦' + Number(r.nairaPerUnit).toLocaleString() + " per " + U.esc(SX.faceUnit(r)) + "1</b></div>" +
          '<div class="quote-total"><span>Estimated payout</span><b>—</b></div>';
        return;
      }
      var estMinor = Math.round(usd * r.nairaPerUnit * 100);
      var inRange = usd >= r.minUsd && usd <= r.maxUsd;
      out.innerHTML =
        '<div class="quote-line"><span>Card value</span><b>' + U.esc(SX.faceUnit(r)) + usd.toLocaleString() + "</b></div>" +
        '<div class="quote-line"><span>Rate</span><b>₦' + Number(r.nairaPerUnit).toLocaleString() + " per " + U.esc(SX.faceUnit(r)) + "1</b></div>" +
        '<div class="quote-line"><span>Estimated payout</span><b>' + U.naira(estMinor) + "</b></div>" +
        (inRange ? "" : '<div class="notice warn" style="margin:10px 0 0">' + SX.icon("alert", 16) + "<span>Outside the accepted range (" + U.esc(SX.faceUnit(r)) + r.minUsd + " – " + U.esc(SX.faceUnit(r)) + r.maxUsd + ").</span></div>") +
        '<div class="tiny muted" style="margin-top:8px">Credited to your SpeedyExchange wallet after review. Withdraw to your bank anytime.</div>';
    }
    brandSel.addEventListener("change",function(){refreshCountries();render();});
    typeSel.addEventListener("change",function(){refreshCountries();render();});
    countrySel.addEventListener("change",render);
    amt.addEventListener("input", U.debounce(render, 120));
    refreshCountries();render();
  };

  /* ================= page handlers registry ================= */
  SX.pages = {};
  SX.onPage = function (key, fn) { SX.pages[key] = fn; };

  /* ================= boot ================= */
  async function boot() {
    var body = document.body;
    var area = body.dataset.area || "public";
    var page = body.dataset.page || "";
    var guard = body.dataset.guard || "";
    var root = body.dataset.root != null ? body.dataset.root : "";

    function startupFailure(error) {
      console.error("[SpeedyExchange] Startup:",error);
      var box=document.createElement("div");box.className="notice warn";box.setAttribute("role","alert");
      box.style.margin="24px";
      var message=document.createElement("span");message.textContent="Unable to load your account: "+(error.message || String(error));
      var retry=document.createElement("button");retry.className="btn btn-outline btn-sm";retry.textContent="Retry";
      retry.onclick=function(){location.reload();};box.append(message,retry);(document.getElementById("page") || body).prepend(box);
    }
    var user = null;
    try { await SX.api.ready; user = await SX.api.current(); }
    catch (e) { startupFailure(e); return; }
    SX.user = user;

    if (user && user.status === "suspended") {
      SX.toast("Account suspended", "This account has been suspended. Contact support.", "error", 8000);
      try { await SX.api.logout(); } catch (e) { /* noop */ }
      location.replace(root + "auth/login.html");
      return;
    }

    // route guards
    if (guard === "auth" && !user) {
      location.replace(root + "auth/login.html?next=" + encodeURIComponent((area==="customer"?"dashboard/":"")+location.pathname.split("/").pop() + location.search));
      return;
    }
    if (guard === "admin") {
      if (!user) { location.replace(root + "auth/login.html?next=" + encodeURIComponent("admin:" + page)); return; }
      if (!user.isAdmin) {
        SX.toast("Admin access required", "Your account does not have administrator permissions.", "error");
        setTimeout(function () { location.replace(root.replace(/admin\/$/, "") + "dashboard/index.html"); }, 900);
        return;
      }
    }
    if(user && SX.adminPages[user.role]){
      if(area==='customer' && page==='overview' && new URLSearchParams(location.search).get('view')!=='customer'){
        location.replace(root+SX.staffHome(user));return;
      }
      if(area==='admin' && SX.adminPages[user.role].indexOf(page==='overview'?'index':page)===-1){location.replace(root+SX.staffHome(user));return;}
    }
    if (area === "auth" && page === "login" && user) {
      var next=new URLSearchParams(location.search).get("next") || "";
      location.replace(root+SX.accountDestination(user,next)); return;
    }

    // chrome
    if (area === "public") {renderPublicChrome(root, user);if(SX.mountExperience)SX.mountExperience(document.body);}
    else renderAppChrome(root, area, user, page);

    // page handlers (namespaced per area to avoid public/dashboard collisions)
    var key = area === "admin" ? "a_" + page : (area === "customer" ? "c_" + page : page);
    var handler = SX.pages[key];
    if (handler) {
      try { await handler({ user: user, root: root, area: area }); }
      catch (e) {
        console.error(e);
        SX.toast("Something went wrong", e.message || String(e), "error");
      }
    }
    document.dispatchEvent(new CustomEvent("sx:ready", { detail: { user: user } }));
  }

  /* ================= public pages ================= */
  SX.onPage("home", async function () {
    var rates = await SX.api.rates();
    var brands = await SX.api.brands();
    var ecode = rates.filter(function (r) { return r.cardType === "e-code" && r.isActive && r.country === "US" && r.faceCurrency === "USD"; });

    // hero "Today's rates" card — top 5 e-code rates by ₦ per $1
    var heroRates = document.getElementById("heroRates");
    if (heroRates) {
      var top = ecode.slice().sort(function (a, b) { return b.nairaPerUnit - a.nairaPerUnit; }).slice(0, 5);
      heroRates.innerHTML = top.map(function (r) {
        var b = brands.find(function (x) { return x.id === r.brandId; });
        if (!b) return "";
        return '<div class="rc-row"><div><div class="rr-name">' + U.esc(b.name) + "</div>" +
          '<div class="rr-sub">' + U.esc(r.country || "US") + " · " + U.esc(r.faceCurrency || "USD") + "</div></div>" +
          '<div class="rr-val"><b>₦' + Number(r.nairaPerUnit).toLocaleString() + "</b><span>/ $1</span></div></div>";
      }).join("");
      var upd = document.getElementById("heroRatesUpdated");
      if (upd) {
        var newest = ecode.reduce(function (m, r) { return Math.max(m, r.effectiveFrom || 0); }, 0);
        upd.textContent = newest ? "Updated " + U.fmtDate(newest) : "";
      }
    }

    // orange marquee ticker
    var ticker = document.getElementById("brandTicker");
    if (ticker && brands.length) {
      var seq = brands.map(function (b) { return U.esc(b.name); }).concat(["Lagos, Nigeria"]).join("&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;");
      ticker.innerHTML = '<div class="ticker-track"><span>' + seq + "&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;</span>" +
        '<span aria-hidden="true">' + seq + "&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;</span></div>";
    }

    // cards-we-buy row (fanned CSS gift cards)
    var grid = document.getElementById("cardsGrid");
    if (grid) {
      grid.innerHTML = brands.map(function (b) {
        var r = ecode.find(function (x) { return x.brandId === b.id; }) || SX.bestRateFor(rates, b.id);
        return '<a class="gift-card" href="rates.html" style="--card-bg:' + U.esc(b.cardBg || b.color || "#001D66") +
          ";--card-text:" + U.esc(b.cardText || "#FFFFFF") + '">' +
          '<span class="gc-chip"></span>' +
          '<div class="gc-name">' + U.esc(b.name) + "</div>" +
          '<div class="gc-meta">E-code<br>' + U.esc(b.regions || "US") + "</div>" +
          '<div class="gc-cta">SEE RATE →</div></a>';
      }).join("");
    }

    // calculator section — worked example built from the live iTunes rate
    var ex = document.getElementById("workedExample");
    if (ex) {
      var it = ecode.find(function (r) { return r.brandId === "itunes"; }) || ecode[0];
      if (it) {
        var b = brands.find(function (x) { return x.id === it.brandId; });
        var usd = 100;
        ex.innerHTML =
          '<div class="we-row"><div class="we-label"><b>Card</b></div><div class="we-val">$' + usd + " " + U.esc(b ? b.name : it.brandId) + ", " + U.esc(it.country || "US") + ", E-code</div></div>" +
          '<div class="we-row"><div class="we-label"><b>Rate we pay</b><span>per $1</span></div><div class="we-val">₦' + Number(it.nairaPerUnit).toLocaleString() + "<span>/ $1</span></div></div>" +
          '<div class="we-row total"><div class="we-label"><b>You receive</b><span>after the card is confirmed</span></div><div class="we-val">₦' + (usd * it.nairaPerUnit).toLocaleString() + "</div></div>";
      }
    }

    // FAQ accordion (single-open)
    U.qsa(".faq-item .faq-q").forEach(function (q) {
      q.addEventListener("click", function () {
        var item = q.closest(".faq-item");
        var open = item.classList.contains("open");
        U.qsa(".faq-item.open").forEach(function (o) { o.classList.remove("open"); });
        if (!open) item.classList.add("open");
      });
    });
  });

  SX.onPage("products", async function () {
    var brands = await SX.api.brands();
    SX.renderBrandGrid(document.getElementById("productsGrid"), brands, null,
      { cta: { label: "Sell this card", href: (SX.user ? "" : "auth/register.html") } });
  });

  SX.onPage("rates", async function () {
    var ctx = { rates: await SX.api.rates(), brands: await SX.api.brands(), root: "" };
    SX.renderRateTable(document.getElementById("ratesTable"), ctx.rates, ctx.brands);
    SX.mountCalculator(document.getElementById("calcMount"), ctx);
    var updated = document.getElementById("ratesUpdated");
    if (updated) {
      var newest = ctx.rates.reduce(function (m, r) { return Math.max(m, r.effectiveFrom || 0); }, 0);
      updated.textContent = newest ? "Last rate update: " + U.fmtDate(newest) : "";
    }
  });

  /* ================= customer dashboard ================= */
  SX.onPage("c_overview", async function (c) {
    if (!c.user.emailVerified) {
      var n = document.createElement("div");
      n.className = "notice warn";
      n.innerHTML = SX.icon("alert", 17) + "<span>Your email is not verified yet — trading and withdrawals are blocked. <a href=\"" + c.root + 'auth/verify-email.html">Verify now →</a></span>';
      document.getElementById("page").prepend(n);
    }

    function sectionError(ids,error) {
      ids.forEach(function(id){var el=document.getElementById(id);el.textContent="Unavailable";el.title=error.message || String(error);});
      var box=document.getElementById("dashboardLoadError");
      if(!box){box=document.createElement("div");box.id="dashboardLoadError";box.className="notice warn";box.setAttribute("role","alert");document.getElementById("page").prepend(box);}
      var line=document.createElement("div");line.textContent=error.message || String(error);box.appendChild(line);
      if(!box.querySelector("button")){var retry=document.createElement("button");retry.className="btn btn-outline btn-sm";retry.textContent="Retry loading";retry.onclick=function(){location.reload();};box.appendChild(retry);}
      console.error("[SpeedyExchange] Dashboard section:",error);
    }
    // Start all reads together. Each section renders as soon as it is ready.
    var brandPromise=SX.api.brands().catch(function(){return [];});
    await Promise.all([
      SX.api.myWallet().then(function(w){
        document.getElementById("ovAvailable").textContent=U.naira(w.availableMinor);
        document.getElementById("ovPending").textContent=U.naira(w.pendingMinor);
      }).catch(function(err){sectionError(["ovAvailable","ovPending"],err);}),
      SX.api.myTrades().then(async function(trades){
        document.getElementById("ovTradesCount").textContent=trades.length;
        var approved=trades.filter(function(t){return t.status==="approved_and_credited";});
        document.getElementById("ovCredited").textContent=U.naira(approved.reduce(function(sum,t){return sum+(t.approvedAmountMinor || 0);},0));
        var recent=document.getElementById("ovTrades");
        function renderTrades(brands){recent.innerHTML=trades.length?trades.slice(0,5).map(function(t){return SX.renderTradeCard(t,brands.find(function(b){return b.id===t.brandId;}));}).join(""):'<div class="empty-state"><b>No trades yet</b>Sell your first gift card to see it here.</div>';}
        renderTrades([]);renderTrades(await brandPromise);
      }).catch(function(err){sectionError(["ovTradesCount","ovCredited","ovTrades"],err);}),
      SX.api.myWalletTransactions().then(function(txs){
        document.getElementById("ovTx").innerHTML=txs.length?txs.slice(0,6).map(function(tx){return SX.renderTxRow(tx);}).join(""):'<div class="empty-state"><b>No wallet activity yet</b></div>';
      }).catch(function(err){sectionError(["ovTx"],err);})
    ]);
  });

  SX.onPage("c_products", async function (c) {
    var brands = await SX.api.brands();
    SX.renderBrandGrid(document.getElementById("dashProductsGrid"), brands, null,
      { cta: { label: "Sell this card", href: "sell.html" } });
  });

  SX.onPage("c_rates", async function (c) {
    var ctx = { rates: await SX.api.rates(), brands: await SX.api.brands(), root: "" };
    SX.renderRateTable(document.getElementById("dashRatesTable"), ctx.rates, ctx.brands);
    SX.mountCalculator(document.getElementById("dashCalcMount"), ctx);
    var updated = document.getElementById("dashRatesUpdated");
    if (updated) {
      var newest = ctx.rates.reduce(function (m, r) { return Math.max(m, r.effectiveFrom || 0); }, 0);
      updated.textContent = newest ? "Last rate update: " + U.fmtDate(newest) : "";
    }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();