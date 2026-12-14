> Updated release: `FEATURE-UPDATE.md` is the authoritative current deployment guide. The new Worker binds codes/proofs to the recipient details as well as user/amount/bank ID. No Apps Script or D1 schema change is needed. Prior verification counts below are historical.

# Email withdrawal verification — email-proof-v2-bank-bound

## What is ready locally
The frontend asks the Worker to send an email code to the signed-in user's verified Firebase email. The Worker validates a Google-signed Firebase ID token, checks the active user, bank ownership and available balance, then sends through your signed Apps Script relay. Codes expire in five minutes, allow three incorrect attempts, and have a 60-second resend cooldown. Each account is limited to five send attempts per UTC day; the application cap is 80 attempts per UTC day. Google's separate quota still applies and failures fail closed.

Successful verification creates a short-lived, server-written Firestore document in withdrawalVerifications. The browser consumes it in the SAME transaction that reserves wallet funds, writes the withdrawal and appends the reserve ledger record. Rules pin the proof to the user, email, amount, bank account, expiry and single withdrawal. Password/Google reauthentication alone can no longer authorise a new withdrawal.

No bank transfer is automated. Admin payouts remain manual.

## Cloudflare deployment
1. Keep your existing D1 binding OTP_DB and tables from schema.sql. No schema changes are required if you already ran that file.
2. Keep EMAIL_RELAY_URL (Text), RELAY_SECRET (Secret), FIREBASE_PROJECT_ID (Text, speedyexchange), FIREBASE_CLIENT_EMAIL (Secret) and FIREBASE_PRIVATE_KEY (Secret).
3. Replace the entire Worker source in Cloudflare's editor with email-backend/worker.js from THIS package and Deploy. No npm packages are required by the Worker.
4. Open https://speedyexchange-api.speedyexchange-notifications.workers.dev/health . Expected:

```json
{"ok":true,"service":"SpeedyExchange email verification","configured":true,"firebaseCredentialsPresent":true,"withdrawalIntegration":"email-proof-v2-bank-bound"}
```

This health check confirms setting presence and code version, NOT credential validity or real email delivery. A missing database schema or invalid credential will surface when sending a code.

Optional ALLOWED_ORIGINS is a comma-separated list of exact website origins, without paths or trailing slashes. Defaults are https://speedyexchange.web.app, https://speedyexchange.firebaseapp.com, http://127.0.0.1:5500 and http://localhost:5500. Add another legitimate website origin explicitly if needed. CORS is not the authentication mechanism: every code request also requires a valid Firebase ID token.

## Deploy Firebase rules and website together
Back up your existing project and use this updated package. Do not deploy only the frontend while leaving older rules that permit bypass.

From the project directory, with Firebase CLI installed and signed into the project owner account:

```sh
firebase deploy --only firestore:rules,hosting --project speedyexchange
```

Or publish the included firestore.rules in Firebase Console > Firestore Database > Rules, then immediately update the local/hosted frontend with the included public/ files. Old frontend versions will stop creating withdrawals under the new rules; this intentional fail-closed transition can cause a brief interruption.

Do not replace existing Firestore data or rerun database seeding as part of deployment. The Worker creates verification documents when needed; do not create permissive collection rules manually.

## Live acceptance test — still required
Use your own legitimate verified Firebase customer account and a controlled, legitimate available balance. Do not fabricate credits merely to test in production.

1. Sign in on the updated website, save a bank account, enter a withdrawal amount of at least NGN 1,000 and submit.
2. Verify that a code reaches the registered email; look in spam if needed. No code should appear in the API response or website.
3. Enter an incorrect code once: no withdrawal or wallet reservation should appear.
4. Enter the correct code: exactly one pending-approval withdrawal and one reservation should appear, with one consumed verification document.
5. Check wallet/ledger conservation. Attempt a direct withdrawal without a proof in an emulator rather than experimenting with live balances.
6. Test expiry, resend cooldown, cancellation, delivery failure and retry behaviour in a staging project before broad launch.
7. Admin reviews the request; any actual bank transfer must be done outside the app and reconciled before Mark paid. Email verification is not bank verification.

If credential checks fail, inspect Worker operational errors WITHOUT logging request bodies, codes, tokens or private keys. Confirm the service account belongs to speedyexchange and has its intended Cloud Datastore User role. An organisation policy or disabled API may require project-owner action; do not enable billing or weaken policy simply to proceed.

## Existing old pending_verification requests
This release blocks the older owner-driven verification transition. These old reserved requests are NOT automatically migrated or released; customers see a contact-support notice. Reconcile them individually before launch. Do not tell a customer to create a duplicate withdrawal against an old reserved amount. Do not manually change a status or wallet balance without a matching, reviewed ledger correction. A dedicated, tested migration/admin resolution workflow is a remaining task.

## Test results and boundaries
- Local business flows: 56 passed (legacy local implementation).
- Frontend smoke: 89 passed.
- Frontend interactions: 35 passed (test-only email adapter).
- Firestore emulator: 66 passed, revised rules compiled.
- Worker integration: 13 passed using real WebCrypto and SQLite with simulated external transports.
- Total: 259 checks passed.

No live deployment or real email was performed by the assistant. The user's earlier Worker health result predates this integration. Simulated tests do not establish Google delivery, real account privileges, or production security certification. Service-account tokens are cached briefly; disabled/revoked Firebase login tokens are not checked for revocation using Firebase Admin Auth. Active profile status is checked on send and proof publication. Broader production review, rate-abuse protection, challenge/proof retention cleanup, monitoring, and end-to-end browser testing remain recommended before handling substantial balances. The email relay should be dedicated to this app and must use the rotated private secret, never the value exposed in chat.
