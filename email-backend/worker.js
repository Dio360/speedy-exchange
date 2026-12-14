/* SpeedyExchange email-code backend — email-proof-v2-bank-bound.
 * Required: OTP_DB D1 binding, EMAIL_RELAY_URL variable, RELAY_SECRET secret,
 * FIREBASE_CLIENT_EMAIL secret, FIREBASE_PRIVATE_KEY secret.
 * FIREBASE_PROJECT_ID defaults to speedyexchange.
 * Pair with the included frontend and Firestore rules; this Worker creates
 * short-lived server-trusted proofs, not withdrawals or bank payments.
 * The browser consumes each proof atomically with the wallet reservation.
 */
const enc = new TextEncoder();
let keyCache = { until: 0, keys: [] };
class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function response(value, status = 200, origin = '') {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
  }
  return new Response(JSON.stringify(value), { status, headers });
}
function decode64(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  s += '='.repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
async function authenticate(request, env) {
  const match = (request.headers.get('Authorization') || '').match(/^Bearer ([A-Za-z0-9_.-]+)$/);
  if (!match || match[1].length > 12000) throw new ApiError(401, 'Sign in to continue.');
  try {
    const parts = match[1].split('.');
    if (parts.length !== 3) throw new Error();
    const header = JSON.parse(new TextDecoder().decode(decode64(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(decode64(parts[1])));
    const project = env.FIREBASE_PROJECT_ID || 'speedyexchange';
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' ||
        claims.aud !== project || claims.iss !== 'https://securetoken.google.com/' + project ||
        typeof claims.exp !== 'number' || claims.exp <= now ||
        typeof claims.iat !== 'number' || claims.iat > now + 30 ||
        typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
        claims.email_verified !== true || typeof claims.email !== 'string' ||
        !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(claims.email)) throw new Error();
    if (Date.now() > keyCache.until) {
      const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
      if (!res.ok) throw new ApiError(503, 'Identity verification is temporarily unavailable.');
      const body = await res.json();
      keyCache = { keys: body.keys || [], until: Date.now() + 300000 };
    }
    const jwk = keyCache.keys.find(k => k.kid === header.kid);
    if (!jwk) throw new Error();
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode64(parts[2]), enc.encode(parts[0] + '.' + parts[1]))) throw new Error();
    return { uid: claims.sub, email: claims.email };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(401, 'Your sign-in could not be verified. Sign in again.');
  }
}
async function hmac(secret, value) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(value))))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomCode() {
  // Rejection sampling avoids modulo bias.
  let value;
  do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (value >= 4294000000);
  return String(value % 1000000).padStart(6, '0');
}
async function bodyOf(request) {
  const text = await request.text();
  if (text.length > 2048) throw new ApiError(413, 'Request is too large.');
  try { const body = JSON.parse(text); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); return body; }
  catch (_) { throw new ApiError(400, 'Invalid request.'); }
}
let oauthCache = { until: 0, token: '' };
function b64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
async function serverToken(env) {
  if (oauthCache.until > Date.now()) return oauthCache.token;
  const now = Math.floor(Date.now()/1000);
  const header = b64url(enc.encode(JSON.stringify({alg:'RS256',typ:'JWT'})));
  const payload = b64url(enc.encode(JSON.stringify({iss:env.FIREBASE_CLIENT_EMAIL,
    scope:'https://www.googleapis.com/auth/datastore',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600})));
  const pem = env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g,'').replace(/\s/g,'');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),
    {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const signature = b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(header+'.'+payload))));
  const res = await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:header+'.'+payload+'.'+signature}),signal:AbortSignal.timeout(15000)});
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new ApiError(503,'Firebase server credentials could not be verified.');
  oauthCache={token:data.access_token,until:Date.now()+3000000};
  return data.access_token;
}
function documentUrl(env, collection, id) {
  return 'https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(env.FIREBASE_PROJECT_ID || 'speedyexchange')+
    '/databases/(default)/documents/'+collection+'/'+encodeURIComponent(id);
}
async function readDocument(env, collection, id) {
  const res=await fetch(documentUrl(env,collection,id),{headers:{Authorization:'Bearer '+await serverToken(env)},signal:AbortSignal.timeout(15000)});
  if (!res.ok) throw new ApiError(res.status===404?400:503,'Unable to check your account or bank details.');
  return (await res.json()).fields;
}
async function checkAccount(env,user,amount,bankId) {
  const profile=await readDocument(env,'users',user.uid);
  if (profile.status?.stringValue!=='active') throw new ApiError(403,'Your account is not active.');
  const bank=await readDocument(env,'bankAccounts',bankId);
  if (bank.userId?.stringValue!==user.uid) throw new ApiError(403,'Select your own bank account.');
  const wallet=await readDocument(env,'wallets',user.uid);
  if (Number(wallet.availableMinor?.integerValue || 0)<amount) throw new ApiError(400,'Insufficient available balance.');
  const snapshot={number:bank.accountNumber?.stringValue,name:bank.bankName?.stringValue,holder:bank.accountName?.stringValue};
  if(!/^\d{10}$/.test(snapshot.number || '') || !snapshot.name || !snapshot.holder) throw new ApiError(400,'Complete your bank account details first.');
  return snapshot;
}
async function publishProof(env,user,row,expectedBank) {
  const bank=await checkAccount(env,user,row.amount_minor,row.bank_account_id);
  if(JSON.stringify(bank)!==JSON.stringify(expectedBank))throw new ApiError(400,"Bank details changed. Request a new code.");
  const fields={userId:{stringValue:user.uid},email:{stringValue:user.email},
    amountMinor:{integerValue:String(row.amount_minor)},bankAccountId:{stringValue:row.bank_account_id},
    bankAccountNumber:{stringValue:bank.number},bankAccountName:{stringValue:bank.holder},bankName:{stringValue:bank.name},
    expiresAt:{integerValue:String(row.expires_at)},verifiedAt:{integerValue:String(row.verified_at)},consumedBy:{nullValue:null}};
  const url=documentUrl(env,'withdrawalVerifications',row.challenge_id);
  const token=await serverToken(env);
  const res=await fetch(url+'?currentDocument.exists=false',{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({fields}),signal:AbortSignal.timeout(15000)});
  if (!res.ok) {
    // Retry-safe: never overwrite or resurrect an existing consumed proof.
    if (![409,400,412].includes(res.status)) throw new ApiError(503,'Unable to record verification. Retry the same code.');
    const old=await readDocument(env,'withdrawalVerifications',row.challenge_id);
    if (old.userId?.stringValue!==user.uid || old.email?.stringValue!==user.email ||
        Number(old.amountMinor?.integerValue)!==row.amount_minor || old.bankAccountId?.stringValue!==row.bank_account_id ||
        !('nullValue' in (old.consumedBy || {}))) throw new ApiError(400,'Verification already used.');
  }
  return {ok:true,verified:true,proofId:row.challenge_id};
}
async function requestCode(env, user, body) {
  if (!Number.isSafeInteger(body.amountMinor) || body.amountMinor < 100000 || body.amountMinor > 99999999999999 ||
      typeof body.bankAccountId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(body.bankAccountId)) {
    throw new ApiError(400, 'Enter a valid withdrawal amount and bank account.');
  }
  const selectedBank=await checkAccount(env,user,body.amountMinor,body.bankAccountId);
  const now = Date.now();
  const id = crypto.randomUUID();
  const code = randomCode();
  const hash = await hmac(env.RELAY_SECRET, 'withdrawal-code:' + JSON.stringify([user.uid, id, code,selectedBank]));
  // Atomic cooldown: concurrent requests cannot both replace the same challenge.
  const row = await env.OTP_DB.prepare(`INSERT INTO email_challenges
    (uid, challenge_id, email, code_hash, amount_minor, bank_account_id, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET challenge_id=excluded.challenge_id, email=excluded.email,
    code_hash=excluded.code_hash, amount_minor=excluded.amount_minor, bank_account_id=excluded.bank_account_id,
    created_at=excluded.created_at, expires_at=excluded.expires_at, attempts=0, delivered=0, verified_at=NULL
    WHERE email_challenges.created_at <= ? RETURNING challenge_id`)
    .bind(user.uid, id, user.email, hash, body.amountMinor, body.bankAccountId, now, now + 300000, now - 60000).first();
  if (!row) throw new ApiError(429, 'Wait 60 seconds before requesting another code.');
  // Conservative application-wide cap leaves room under the Gmail allowance.
  // This UTC-day cap is not a replacement for Google's own rolling quota.
  // Relay quota failures always fail closed; failed attempts count locally.
  const day = new Date(now).toISOString().slice(0, 10);
  const personalCap = await env.OTP_DB.prepare(`INSERT INTO email_daily_limits(scope, day, sends) VALUES (?, ?, 1)
    ON CONFLICT(scope,day) DO UPDATE SET sends=sends+1 WHERE sends < 5 RETURNING sends`)
    .bind('user:' + user.uid, day).first();
  if (!personalCap) throw new ApiError(429, 'You have reached the daily code limit. Try again tomorrow.');
  await env.OTP_DB.prepare('DELETE FROM email_daily_limits WHERE day < ?').bind(day).run();
  const cap = await env.OTP_DB.prepare(`INSERT INTO email_daily_limits(scope, day, sends) VALUES ('global', ?, 1)
    ON CONFLICT(scope,day) DO UPDATE SET sends=sends+1 WHERE sends < 80 RETURNING sends`)
    .bind(new Date(now).toISOString().slice(0, 10)).first();
  if (!cap) throw new ApiError(429, 'Email sending is temporarily at capacity. Try again later.');
  const timestamp = Date.now();
  const nonce = crypto.randomUUID();
  const amount = (body.amountMinor / 100).toFixed(2);
  const signature = await hmac(env.RELAY_SECRET, JSON.stringify([timestamp, nonce, user.email, code, amount]));
  let accepted = false;
  try {
    const relay = new URL(env.EMAIL_RELAY_URL);
    if (relay.protocol !== 'https:' || relay.hostname !== 'script.google.com' || !relay.pathname.endsWith('/exec')) throw new Error();
    const res = await fetch(relay.href, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timestamp, nonce, to: user.email, code, amount, signature }),
      redirect: 'follow', signal: AbortSignal.timeout(20000)
    });
    const result = await res.json();
    accepted = res.ok && result.ok === true;
  } catch (_) { /* No secrets, recipient addresses or codes in logs. */ }
  if (!accepted) {
    await env.OTP_DB.prepare('UPDATE email_challenges SET expires_at=0 WHERE uid=? AND challenge_id=?').bind(user.uid, id).run();
    throw new ApiError(503, 'Unable to send your code. Wait a minute and try again.');
  }
  await env.OTP_DB.prepare('UPDATE email_challenges SET delivered=1 WHERE uid=? AND challenge_id=?').bind(user.uid, id).run();
  return { ok: true, challengeId: id, expiresIn: 300, resendAfter: 60, message: 'Code accepted for sending. Check your inbox and spam folder.' };
}
async function verifyCode(env, user, body) {
  if (typeof body.challengeId !== 'string' || !/^[a-f0-9-]{36}$/.test(body.challengeId) ||
      typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) throw new ApiError(400, 'Enter the six-digit code.');
  const now = Date.now();
  const pending=await env.OTP_DB.prepare('SELECT * FROM email_challenges WHERE uid=? AND challenge_id=? AND email=?').bind(user.uid,body.challengeId,user.email).first();
  if(!pending)throw new ApiError(400,'No pending code found. Request a new code.');
  const selectedBank=await checkAccount(env,user,pending.amount_minor,pending.bank_account_id);
  const hash = await hmac(env.RELAY_SECRET, 'withdrawal-code:' + JSON.stringify([user.uid, body.challengeId, body.code,selectedBank]));
  // Comparison, attempt increment and single-use transition are one atomic SQL update.
  const row = await env.OTP_DB.prepare(`UPDATE email_challenges SET attempts=attempts+1,
    verified_at=CASE WHEN code_hash=? THEN ? ELSE NULL END
    WHERE uid=? AND email=? AND challenge_id=? AND delivered=1 AND expires_at>?
    AND attempts<3 AND verified_at IS NULL RETURNING *`)
    .bind(hash, now, user.uid, user.email, body.challengeId, now).first();
  let verified = row;
  if (!verified) {
    // A network error after successful verification may retry the same request.
    verified=await env.OTP_DB.prepare('SELECT * FROM email_challenges WHERE uid=? AND email=? AND challenge_id=? AND code_hash=? AND delivered=1 AND expires_at>? AND verified_at IS NOT NULL')
      .bind(user.uid,user.email,body.challengeId,hash,now).first();
  }
  if (!verified || !verified.verified_at) throw new ApiError(400,'Incorrect, expired or already-used code. Request a new code if needed.');
  return publishProof(env,user,verified,selectedBank);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const origins = (env.ALLOWED_ORIGINS || 'https://speedyexchange.web.app,https://speedyexchange.firebaseapp.com,http://127.0.0.1:5500,http://localhost:5500')
      .split(',').map(x => x.trim()).filter(Boolean);
    const allowedOrigin = origins.includes(origin) ? origin : '';
    if (origin && !allowedOrigin) return response({ ok: false, error: 'Origin not allowed.' }, 403);
    if (request.method === 'OPTIONS') return response({ ok: true }, 200, allowedOrigin);
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return response({ ok: true, service: 'SpeedyExchange email verification',
        configured: Boolean(env.OTP_DB && env.RELAY_SECRET && env.EMAIL_RELAY_URL),
        firebaseCredentialsPresent: Boolean(env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY),
        withdrawalIntegration: "email-proof-v2-bank-bound" }, 200, allowedOrigin);
    }
    if (request.method !== 'POST' || !['/otp/request', '/otp/verify'].includes(url.pathname)) {
      return response({ ok: false, error: 'Not found.' }, 404, allowedOrigin);
    }
    try {
      if (!env.OTP_DB || !env.RELAY_SECRET || !env.EMAIL_RELAY_URL || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) throw new ApiError(503, 'Backend setup is incomplete.');
      const user = await authenticate(request, env);
      const body = await bodyOf(request);
      const result = url.pathname === '/otp/request' ? await requestCode(env, user, body) : await verifyCode(env, user, body);
      return response(result, 200, allowedOrigin);
    } catch (e) {
      return response({ ok: false, error: e instanceof ApiError ? e.message : 'Service temporarily unavailable.' }, e instanceof ApiError ? e.status : 503, allowedOrigin);
    }
  }
};
