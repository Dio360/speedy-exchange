/* ============================================================
   SpeedyExchange — Firebase web app config
   Copy this file to firebase-config.js, create a Firebase project,
   register a Web App, then paste the config object below.

   While firebase-config.js is absent or contains PASTE placeholders,
   the app runs on the browser-local backend (local-store.js). With real values,
   it connects to Firebase Authentication + Firestore (free Spark plan —
   no Cloud Functions, no Blaze required) and uploads card evidence
   photos to Cloudinary.
   ============================================================ */
window.SX_FIREBASE_CONFIG = {
  apiKey: "PASTE-YOUR-API-KEY",
  authDomain: "PASTE-YOUR-PROJECT.firebaseapp.com",
  projectId: "PASTE-YOUR-PROJECT-ID",
  storageBucket: "PASTE-YOUR-PROJECT.appspot.com",
  messagingSenderId: "PASTE-SENDER-ID",
  appId: "PASTE-APP-ID"
};
/* Cloudinary (free tier): dashboard → Settings → Upload →
   "Upload presets" → Add preset:
     · Signing mode: Unsigned
     · Folder: speedyexchange/evidence
     · (restrict formats to images if your plan allows)
   Then copy the Cloud name + preset below. */
window.SX_CLOUDINARY = {
  cloudName: "PASTE-YOUR-CLOUD-NAME",
  uploadPreset: "PASTE-YOUR-UNSIGNED-PRESET",
  folder: "speedyexchange/evidence"
};