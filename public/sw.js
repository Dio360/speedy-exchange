/* Static assets only. Never cache account HTML, API responses, card images,
   Firebase responses, bank details or authenticated requests. */
const CACHE='speedyexchange-static-v14';
const BASE=new URL('./',self.location.href);
const offline=new URL('offline.html',BASE).href;
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([offline,new URL('assets/icons/icon-192.png',BASE).href,new URL('assets/icons/icon-512.png',BASE).href])));
 self.skipWaiting();
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('speedyexchange-static-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||req.headers.has('Authorization'))return;
 if(req.mode==='navigate'){
  event.respondWith(fetch(req).catch(()=>caches.match(offline)));return;
 }
 if(!url.pathname.startsWith(BASE.pathname))return;
 const rel=url.pathname.slice(BASE.pathname.length);
 if(!/^(css\/.*\.css|js\/.*\.js|assets\/icons\/.*\.png|manifest\.webmanifest)$/.test(rel)||rel==='js/firebase-config.js')return;
 event.respondWith(fetch(req).then(res=>{
  if(res.ok&&res.type==='basic'){const copy=res.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(req,copy)));}return res;
 }).catch(()=>caches.match(req).then(cached=>cached||Response.error())));
});
