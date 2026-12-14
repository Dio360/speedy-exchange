/* ============================================================
   SpeedyExchange — active Firebase + Cloudinary config
   Set SX_FIREBASE_CONFIG back to null at any time to drop the app
   onto the built-in browser-local backend (public/js/local-store.js).

   Live wiring (free Spark plan — no Blaze required):
   · Firebase web app config below (values are public by design;
     firestore.rules is the enforcement layer).
   · Cloudinary unsigned preset stores card evidence photos.
   The first account registered on the live site becomes the
   Super Admin and the catalog seeds itself automatically.
   ============================================================ */
window.SX_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDIt0CWG7W6u4UK0lzuRdWqO803jZzEFC8",
  authDomain: "speedyexchange.firebaseapp.com",
  projectId: "speedyexchange",
  storageBucket: "speedyexchange.firebasestorage.app",
  messagingSenderId: "233111618218",
  appId: "1:233111618218:web:bc5a546a173e245f6b86d3"
};

window.SX_CLOUDINARY = {
  cloudName: "krqx4jq5",
  uploadPreset: "speedyexchange",
  folder: "speedyexchange/evidence"
};
