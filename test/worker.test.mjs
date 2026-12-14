/* Hermetic Worker integration test. Real WebCrypto + SQLite; Google/Firebase/
   mail transports are test doubles. Never sends mail or uses production keys. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
globalThis.crypto ||= webcrypto;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sx-worker-'));
const dbPath=path.join(dir,'test.sqlite');
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const schema=fs.readFileSync(path.join(root,'email-backend/schema.sql'),'utf8');
const bridge=`import sqlite3,json,sys
p=json.loads(sys.stdin.read()); c=sqlite3.connect(p['db']); c.row_factory=sqlite3.Row
if 'schema' in p: c.executescript(p['schema']); out=None
else:
 r=c.execute(p['sql'],p.get('args',[])); out=[dict(x) for x in r.fetchall()] if r.description else []
c.commit(); print(json.dumps(out))`;
function sql(statement,args=[]){return JSON.parse(execFileSync('python3',['-c',bridge],{input:JSON.stringify({db:dbPath,sql:statement,args})}).toString());}
execFileSync('python3',['-c',bridge],{input:JSON.stringify({db:dbPath,schema})});
const OTP_DB={prepare(text){let args=[];return {bind(...values){args=values;return this;},async first(){return sql(text,args)[0]||null;},async run(){sql(text,args);return {success:true};}};}};
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);pub.kid='test-kid';
const privateBytes=Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey));
const env={OTP_DB,RELAY_SECRET:'test-only-not-production-secret',EMAIL_RELAY_URL:'https://script.google.com/macros/s/test/exec',
 FIREBASE_PROJECT_ID:'speedyexchange',FIREBASE_CLIENT_EMAIL:'test@example.invalid',
 FIREBASE_PRIVATE_KEY:'-----BEGIN PRIVATE KEY-----\\n'+privateBytes.toString('base64')+'\\n-----END PRIVATE KEY-----\\n'};
const now=Math.floor(Date.now()/1000);
const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'test-kid'})).toString('base64url');
const payload=Buffer.from(JSON.stringify({aud:'speedyexchange',iss:'https://securetoken.google.com/speedyexchange',sub:'u1',iat:now,exp:now+3600,email:'customer@example.com',email_verified:true})).toString('base64url');
const signature=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(header+'.'+payload))).toString('base64url');
const token=header+'.'+payload+'.'+signature;
const proofs=new Map();let sent=null,sendCount=0,relayAvailable=true,bankNumber="0123456789";
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
globalThis.fetch=async (input,options={})=>{
 const url=String(input);
 if(url.includes('googleapis.com/service_accounts/v1/jwk/'))return json({keys:[pub]});
 if(url==='https://oauth2.googleapis.com/token')return json({access_token:'test-server-token'});
 if(url.startsWith(env.EMAIL_RELAY_URL)){
  if(!relayAvailable)return json({ok:false});
  sent=JSON.parse(options.body);sendCount++;
  return json({ok:true});
 }
 const match=url.match(/\/documents\/(\w+)\/([^?]+)/);
 if(match){
  const [,collection,id]=match;
  if(collection==='users')return json({fields:{status:{stringValue:'active'}}});
  if(collection==='bankAccounts')return json({fields:{userId:{stringValue:'u1'},accountNumber:{stringValue:bankNumber},accountName:{stringValue:'Customer'},bankName:{stringValue:'Test bank'}}});
  if(collection==='wallets')return json({fields:{availableMinor:{integerValue:'500000'}}});
  if(collection==='withdrawalVerifications'){
   if(options.method==='PATCH'){
    if(proofs.has(id))return json({error:'exists'},409);
    proofs.set(id,JSON.parse(options.body).fields);return json({fields:proofs.get(id)});
   }
   return proofs.has(id)?json({fields:proofs.get(id)}):json({},404);
  }
 }
 throw new Error('Unexpected test fetch: '+url);
};
const source=fs.readFileSync(path.join(root,'email-backend/worker.js'),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
let passed=0;
function check(label,value){assert.ok(value,label);passed++;console.log('  ✓ '+label);}
async function call(route,body,auth=token){
 const res=await worker.fetch(new Request('https://test.example'+route,{method:'POST',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
 return {status:res.status,body:await res.json()};
}
try{
 let result=await call('/otp/request',{amountMinor:100000,bankAccountId:'bank1'},'forged.token.value');
 check('forged Firebase token rejected',result.status===401&&sendCount===0);
 result=await call('/otp/request',{amountMinor:100000,bankAccountId:'bank1'});
 check('authenticated request accepted',result.status===200);
 check('code not returned to browser',!JSON.stringify(result.body).includes(sent.code)&&/^\d{6}$/.test(sent.code));
 let id=result.body.challengeId;
 const firstCode=sent.code;
 const hmacKey=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.RELAY_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 check('relay signature matches Apps Script format',await crypto.subtle.verify('HMAC',hmacKey,Buffer.from(sent.signature,'hex'),new TextEncoder().encode(JSON.stringify([sent.timestamp,sent.nonce,sent.to,sent.code,sent.amount]))));
 result=await call('/otp/request',{amountMinor:100000,bankAccountId:'bank1'});
 check('immediate resend blocked',result.status===429&&sendCount===1);
 bankNumber='9876543210';
 result=await call('/otp/verify',{challengeId:id,code:firstCode});
 check('code cannot verify against changed bank details',result.status===400&&proofs.size===0);
 bankNumber='0123456789';
 const wrong=firstCode==='000000'?'111111':'000000';
 result=await call('/otp/verify',{challengeId:id,code:wrong});
 check('wrong code creates no proof',result.status===400&&proofs.size===0);
 result=await call('/otp/verify',{challengeId:id,code:firstCode});
 check('correct code creates trusted Firestore proof',result.status===200&&proofs.has(id));
 check('proof is bound to user, amount and bank',proofs.get(id).userId.stringValue==='u1'&&proofs.get(id).amountMinor.integerValue==='100000'&&proofs.get(id).bankAccountId.stringValue==='bank1');
 result=await call('/otp/verify',{challengeId:id,code:firstCode});
 check('network retry does not overwrite proof',result.status===200&&proofs.size===1);
 proofs.get(id).consumedBy={stringValue:'wd1'};
 result=await call('/otp/verify',{challengeId:id,code:firstCode});
 check('consumed proof cannot be resurrected',result.status===400);
 sql('UPDATE email_challenges SET created_at=0');
 result=await call('/otp/request',{amountMinor:100000,bankAccountId:'bank1'});id=result.body.challengeId;
 const secondCode=sent.code;const wrong2=secondCode==='000000'?'111111':'000000';
 for(let i=0;i<3;i++)await call('/otp/verify',{challengeId:id,code:wrong2});
 result=await call('/otp/verify',{challengeId:id,code:secondCode});
 check('three wrong attempts lock the challenge',result.status===400&&!proofs.has(id));
 sql('UPDATE email_challenges SET created_at=0');
 result=await call('/otp/request',{amountMinor:100000,bankAccountId:'bank1'});id=result.body.challengeId;
 sql('UPDATE email_challenges SET expires_at=0');
 result=await call('/otp/verify',{challengeId:id,code:sent.code});
 check('expired code creates no proof',result.status===400&&!proofs.has(id));
 sql('UPDATE email_challenges SET created_at=0');relayAvailable=false;
 result=await call('/otp/request',{amountMinor:100000,bankAccountId:'bank1'});
 check('mail failure fails closed',result.status===503&&sql('SELECT expires_at FROM email_challenges')[0].expires_at===0);
 console.log('\n'+passed+' Worker integration checks passed; no real emails sent.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
