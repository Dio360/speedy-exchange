/* Static and service-worker policy checks. Native installation still needs
   acceptance testing in real HTTPS Chrome/Edge/Safari browsers. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../public');
let pass=0;
function check(label,value){assert.ok(value,label);pass++;console.log('  ✓ '+label);}
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(dir,entry.name)):[path.join(dir,entry.name)]);}
(async()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest')));
 check('manifest is standalone and has relative scope',manifest.display==='standalone'&&manifest.scope==='./'&&manifest.start_url==='./index.html');
 for(const icon of manifest.icons){
  const bytes=fs.readFileSync(path.join(root,icon.src));
  const expected=Number(icon.sizes.split('x')[0]);
  check(icon.sizes+' install icon has real PNG dimensions',bytes.readUInt32BE(16)===expected&&bytes.readUInt32BE(20)===expected);
 }
 const pages=walk(root).filter(file=>file.endsWith('.html')&&!file.endsWith('offline.html'));
 for(const file of pages){
  const html=fs.readFileSync(file,'utf8');
  assert.match(html,/rel="manifest"/);
  assert.doesNotMatch(html,/<script>/);
  for(const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)){
   if(/^(?:https?:|data:|mailto:|tel:)/.test(match[1]))continue;
   const target=match[1].split('?')[0];
   if(!target)continue;
   assert.ok(fs.existsSync(path.resolve(path.dirname(file),target)),file+' missing local asset '+target);
  }
 }
 check('all '+pages.length+' app pages have manifests and valid local assets',true);
 const handlers={};let failNetwork=false,puts=0;const preCache=[];
 const context={URL,Response,Request,console,
  self:{location:new URL('https://example.com/speedyexchange/public/sw.js'),addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:()=>{},clients:{claim:async()=>{}}},
  caches:{open:async()=>({addAll:async urls=>preCache.push(...urls),put:async()=>{puts++;}}),keys:async()=>[],delete:async()=>{},match:async()=>new Response('Offline help')},
  fetch:async()=>{if(failNetwork)throw new Error('offline');return new Response('network');}
 };
 vm.runInNewContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'),context);
 let work;handlers.install({waitUntil:promise=>work=promise});await work;
 check('precache contains only generic offline help and icons',preCache.length===3&&preCache.every(u=>/offline\.html$|assets\/icons\//.test(u)));
 async function dispatch(url,mode='cors',authorization=false){
  let reply=null;const waits=[];
  handlers.fetch({request:{url,method:'GET',mode,headers:new Headers(authorization?{Authorization:'Bearer test'}:{})},respondWith:p=>reply=p,waitUntil:p=>waits.push(p)});
  return {reply:reply?await reply:null,waits};
 }
 let event=await dispatch('https://example.com/speedyexchange/public/admin/users.html','navigate');
 check('online account pages are fetched, not cached',await event.reply.text()==='network'&&puts===0);
 failNetwork=true;event=await dispatch('https://example.com/speedyexchange/public/dashboard/index.html','navigate');
 check('offline navigation returns generic help, not financial data',await event.reply.text()==='Offline help');
 event=await dispatch('https://firestore.googleapis.com/v1/projects/test/documents');
 check('cross-origin database requests are never intercepted',event.reply===null);
 event=await dispatch('https://example.com/private',{toString:()=>''},true);
 check('authenticated requests are never cached',event.reply===null);
 event=await dispatch('https://example.com/speedyexchange/public/js/firebase-config.js');
 check('Firebase configuration is not cached by service worker',event.reply===null);
 console.log('\n'+pass+' PWA policy checks passed; actual install/offline browser acceptance still required.');
})().catch(err=>{console.error(err);process.exitCode=1;});
