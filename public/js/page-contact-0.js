document.addEventListener("sx:ready", function () {
      var grid = document.getElementById("contactGrid");
      grid.innerHTML = ["whatsapp", "telegram", "email"].map(function (k) {
        var ch = SX.CHANNELS[k];
        return '<a class="contact-card" href="' + ch.href + '" target="_blank" rel="noopener">' +
          '<span class="ci" style="background:' + ch.color + '">' + SX.icon(ch.icon, 19) + "</span>" +
          "<span><b>" + ch.label + "</b><span>" + ch.value + "</span></span></a>";
      }).join("");
    });
