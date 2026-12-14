/* Uses the real Firebase SDK offline to validate every fs.doc(...) expression
   in firebase.js. No network, authentication, or database writes. */
const assert = require('node:assert/strict');
const path = require('node:path');
const source = require('node:fs').readFileSync(path.join(__dirname, '../public/js/firebase.js'), 'utf8');
const { initializeApp, deleteApp } = require('firebase/app');
const fs = require('firebase/firestore');
(async () => {
  const app = initializeApp({ projectId: 'demo-document-refs' }, 'document-ref-test');
  const F = { db: fs.getFirestore(app) };
  const matches = Array.from(source.matchAll(/fs\.doc\(F\.db, "([A-Za-z]+)"\)|fs\.doc\(fs\.collection\(F\.db, "([A-Za-z]+)"\)\)/g));
  assert.ok(matches.length >= 26, 'must find auto-ID creation sites');
  let passed = 0;
  for (const match of matches) {
    const ref = Function('fs', 'F', 'return ' + match[0])(fs, F);
    assert.equal(ref.type, 'document');
    assert.equal(ref.path.split('/').length, 2);
    assert.equal(ref.parent.id, match[1] || match[2]);
    passed++;
  }
  // Explicit-ID references must remain unchanged.
  assert.equal(fs.doc(F.db, 'trades', 'known-id').path, 'trades/known-id');
  await deleteApp(app);
  console.log(passed + ' auto-ID reference checks passed using the real Firebase SDK; no writes made.');
})().catch(err => { console.error(err); process.exitCode = 1; });
