const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert');
const script=fs.readFileSync(require('path').join(__dirname,'../public/js/auth.js'),'utf8');
const wait=()=>new Promise(r=>setTimeout(r,25));let passed=0;
function check(name,value){assert(value,name);passed++;console.log('✓ '+name);}
function boot(api){
 const dom=new JSDOM('<div id="verifyEmailPage"><div id="verifyStatus">Loading…</div><button id="checkVerificationBtn">Check</button><button id="resendBtn">Resend</button></div>',{url:'https://example.test/auth/verify-email.html',runScripts:'outside-only'});
 dom.window.SX={api,util:{esc:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;')},toast:()=>{}};dom.window.eval(script);return dom;
}
(async()=>{
 let release,calls=0,verified=false;
 const api={ready:new Promise(r=>release=r),refreshCurrent:async()=>{calls++;return {email:'staff@example.test',emailVerified:verified,isAdmin:verified};},sendVerification:async()=>true};
 const dom=boot(api),w=dom.window,d=w.document;
 await wait();check('waits for Firebase readiness before checking',calls===0);
 release();await wait();check('renders pending state instead of permanent loading',d.getElementById('verifyStatus').textContent.includes('staff@example.test')&&!d.getElementById('verifyStatus').textContent.includes('Loading'));
 verified=true;w.dispatchEvent(new w.Event('focus'));await wait();
 check('returning from email refreshes verified session',d.getElementById('verifyStatus').textContent.includes('Email verified'));
 check('verified staff continue to admin',d.querySelector('#verifyStatus a').getAttribute('href')==='../admin/index.html');
 check('verified state hides resend and check buttons',d.getElementById('resendBtn').hidden&&d.getElementById('checkVerificationBtn').hidden);w.close();
 let fail=true;const err=boot({ready:Promise.resolve(),refreshCurrent:async()=>{if(fail)throw Error('Connection timed out');return {email:'customer@example.test',emailVerified:true,isAdmin:false};}});
 await wait();check('network failure replaces Loading with actionable error',err.window.document.getElementById('verifyStatus').textContent.includes('Connection timed out'));
 check('check button is restored after failure',!err.window.document.getElementById('checkVerificationBtn').disabled);
 fail=false;err.window.document.getElementById('checkVerificationBtn').click();await wait();check('manual retry succeeds',err.window.document.getElementById('verifyStatus').textContent.includes('Email verified'));err.window.close();
 const expired=boot({ready:Promise.resolve(),refreshCurrent:async()=>null});await wait();check('expired session offers sign in rather than endless loading',!!expired.window.document.querySelector('#verifyStatus a[href="login.html"]'));expired.window.close();
 console.log(passed+' passed, 0 failed');
})().catch(e=>{console.error(e);process.exit(1)});
