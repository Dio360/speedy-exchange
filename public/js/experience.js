/* Theme, install affordances and safe evidence viewing. No credentials here. */
(function(){
  'use strict';
  var SX=window.SX=window.SX || {}, choice='light', installPrompt=null;
  try{choice=localStorage.getItem('sx_theme') || 'light';}catch(_){}
  function applyTheme(){
    var dark=choice==='dark' || (choice==='system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme=dark?'dark':'light';
    document.documentElement.style.colorScheme=dark?'dark':'light';
    document.querySelectorAll('[data-theme-toggle]').forEach(function(b){b.innerHTML=dark?'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.9 13.4A9 9 0 0 1 10.6 3.1 9 9 0 1 0 20.9 13.4Z"/></svg>';b.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');b.title=dark?'Switch to light mode':'Switch to dark mode';b.setAttribute('aria-pressed',dark?'true':'false');});
  }
  applyTheme();
  if(window.matchMedia){var mq=window.matchMedia('(prefers-color-scheme: dark)');if(mq.addEventListener)mq.addEventListener('change',applyTheme);}
  function installed(){
    var standalone=!!navigator.standalone || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if(standalone){try{localStorage.setItem('sx_app_installed','1');}catch(_){}}
    try{return standalone || localStorage.getItem('sx_app_installed')==='1';}catch(_){return standalone;}
  }
  function syncInstall(){var banner=document.getElementById('sxInstallBanner'),dismissed=false;try{dismissed=sessionStorage.getItem('sx_install_dismissed')==='1';}catch(_){}if(banner)banner.hidden=installed() || dismissed;}
  window.addEventListener('beforeinstallprompt',function(e){
    e.preventDefault();installPrompt=e;
    // A fresh install offer means a previous installation marker is stale.
    if(!navigator.standalone && !(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)){
      try{localStorage.removeItem('sx_app_installed');}catch(_){}
    }
    syncInstall();
  });
  function markInstalled(){installPrompt=null;try{localStorage.setItem('sx_app_installed','1');}catch(_){}syncInstall();}
  window.addEventListener('appinstalled',markInstalled);
  window.addEventListener('storage',function(e){if(e.key==='sx_app_installed')syncInstall();});
  if(window.matchMedia){var display=window.matchMedia('(display-mode: standalone)');if(display.addEventListener)display.addEventListener('change',syncInstall);}
  SX.mountExperience=function(parent){
    if(document.querySelector('.sx-controls'))return;
    var controls=document.createElement('div');controls.className='sx-controls';
    var theme=document.createElement('button');theme.type='button';theme.className='sx-theme-icon';theme.dataset.themeToggle='';
    theme.onclick=function(){choice=document.documentElement.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem('sx_theme',choice);}catch(_){}applyTheme();};
    controls.appendChild(theme);
    var top=document.querySelector('#topbar'),publicHeader=document.querySelector('#siteHeader .header-inner');
    (top || (publicHeader && publicHeader.querySelector('.header-actions')) || publicHeader || parent || document.body).appendChild(controls);
    var banner=document.createElement('aside');banner.id='sxInstallBanner';banner.className='sx-install-banner';banner.setAttribute('aria-label','Install SpeedyExchange app');
    var root=document.body.dataset.root || '';
    var icon=document.createElement('img');icon.src=root+'assets/icons/icon-192.png';icon.alt='';icon.width=40;icon.height=40;
    var copy=document.createElement('div');copy.className='sx-install-copy';
    var heading=document.createElement('b');heading.textContent='SpeedyExchange app';
    var desc=document.createElement('span');desc.textContent='Add to your home screen for quick access.';copy.append(heading,desc);
    var install=document.createElement('button');install.type='button';install.className='btn btn-primary btn-sm';install.dataset.installApp='';install.textContent='Install';
    install.onclick=async function(){
      if(installPrompt){
        var prompt=installPrompt;installPrompt=null;install.disabled=true;
        try{await prompt.prompt();var result=await prompt.userChoice;if(result && result.outcome==='accepted')markInstalled();}
        catch(error){if(SX.toast)SX.toast('Install unavailable','Use your browser menu to add this app to your home screen.','info');}
        finally{install.disabled=false;}
      }else if(SX.modal)SX.modal({title:'Install SpeedyExchange',body:'<p>On iPhone/iPad Safari, tap <b>Share → Add to Home Screen</b>.</p><p>On Android or desktop Chrome/Edge, use the browser menu and choose <b>Install app</b> or <b>Add to Home screen</b> when offered.</p><p>An internet connection is required for account and trading features.</p>',actions:[{label:'Close',value:true}]});
    };
    var close=document.createElement('button');close.type='button';close.className='sx-install-close';close.setAttribute('aria-label','Dismiss install suggestion');close.textContent='×';
    close.onclick=function(){try{sessionStorage.setItem('sx_install_dismissed','1');}catch(_){}banner.hidden=true;};
    banner.append(icon,copy,install,close);
    document.body.appendChild(banner);
    applyTheme();syncInstall();
  };
  SX.safeImageURL=function(value){
    value=String(value || '');
    if(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(value))return value;
    try{var u=new URL(value);if(u.protocol==='https:' && u.hostname==='res.cloudinary.com' && !u.username && !u.password)return u.href;}catch(_){}
    return '';
  };
  function escape(value){return String(value || '').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  SX.evidenceHTML=function(files){return (files || []).map(function(file,i){
    var src=SX.safeImageURL(file.url || file.dataUrl);
    return src?'<button type="button" class="evidence-open" data-evidence="'+i+'" aria-label="View '+escape(file.name || 'card image')+'"><img src="'+escape(src)+'" alt="'+escape(file.name || 'Submitted card evidence')+'" loading="lazy" referrerpolicy="no-referrer"><span>View image</span></button>':'<span class="tiny muted">Image unavailable</span>';
  }).join('');};
  SX.bindEvidence=function(root,files){root.querySelectorAll('[data-evidence]').forEach(function(button){button.onclick=function(){SX.viewEvidence(files,Number(button.dataset.evidence));};});};
  SX.viewEvidence=function(files,index){
    var file=files[index],src=file && SX.safeImageURL(file.url || file.dataUrl);
    if(!src){SX.toast('Image unavailable','The image URL is missing or unsupported.','warn');return;}
    var scale=1;
    return SX.modal({title:'Card image '+(index+1)+' of '+files.length,wide:true,sub:file.name || 'Customer evidence — handle privately.',
      body:'<div class="evidence-viewer"><img id="evidenceFull" src="'+escape(src)+'" alt="'+escape(file.name || 'Card evidence')+'" referrerpolicy="no-referrer"></div><p class="tiny muted" id="evidenceLoadStatus" role="status">Loading image…</p>',
      onOpen:function(bd){var img=bd.querySelector('#evidenceFull'),status=bd.querySelector('#evidenceLoadStatus');img.onload=function(){status.textContent='Use Zoom in/out to inspect. Scroll or swipe the image when zoomed.';};img.onerror=function(){status.textContent='The image could not load. Check your connection and the Cloudinary asset.';};if(img.complete && img.naturalWidth)img.onload();},
      actions:[{label:'Zoom out',onClick:function(bd){scale=Math.max(1,scale-0.5);bd.querySelector('#evidenceFull').style.width=(scale*100)+'%';return false;}},{label:'Zoom in',onClick:function(bd){scale=Math.min(5,scale+0.5);bd.querySelector('#evidenceFull').style.width=(scale*100)+'%';return false;}},{label:'Close',value:true}]
    });
  };
  // Browser-side idle sign-out complements server access rules; it does not
  // revoke stolen tokens or replace account-level MFA.
  document.addEventListener('sx:ready',function(){
    if(!document || !document.body)return;
    if(document.body.dataset.area!=='admin' || !SX.user || !SX.user.isAdmin)return;
    var lastActivity=Date.now(),ending=false;
    ['pointerdown','keydown','scroll','touchstart'].forEach(function(name){document.addEventListener(name,function(){lastActivity=Date.now();},{passive:true});});
    setInterval(function(){
      if(ending || Date.now()-lastActivity<15*60*1000)return;
      ending=true;
      SX.api.logout().finally(function(){
        var root=document.body.dataset.root || '../';
        window.location.replace(root+'auth/login.html');
      });
    },30000);
  });
  SX.prepareResponsiveTables=function(root){
    if(!document || !document.body)return;
    if(document.body.dataset.area!=="admin")return;
    (root || document).querySelectorAll('table.tbl').forEach(function(table){
      table.classList.add('mobile-stack');
      var headers=Array.from(table.querySelectorAll('thead th')).map(function(th){th.setAttribute('scope','col');return th.textContent.trim();});
      table.querySelectorAll('tbody tr').forEach(function(row){Array.from(row.children).forEach(function(td,i){if(td.tagName==='TD' && headers[i])td.dataset.label=headers[i];});});
    });
  };
  document.addEventListener('DOMContentLoaded',function(){
    var queued=false;
    var observer=new MutationObserver(function(){
      if(queued)return;queued=true;
      Promise.resolve().then(function(){queued=false;SX.prepareResponsiveTables(document);});
    });
    observer.observe(document.body,{childList:true,subtree:true});SX.prepareResponsiveTables(document);
  });
  function register(){
    if(!('serviceWorker' in navigator) || !window.isSecureContext)return;
    var script=document.querySelector('script[src$="/experience.js"]');
    if(!script)return;
    var base=new URL('../',script.src);
    navigator.serviceWorker.register(new URL('sw.js',base).href,{scope:base.pathname}).catch(function(error){console.warn('PWA registration failed:',error.message);});
  }
  window.addEventListener('load',register);
})();
