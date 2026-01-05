const admin = require('firebase-admin');

function initFirebase() {
  if (admin.apps && admin.apps.length) return admin;
  const key = process.env.FIREBASE_SERVICE_KEY;
  if (!key) {
    console.warn('FIREBASE_SERVICE_KEY not set; Firebase admin not initialized');
    return null;
  }
  const decoded = Buffer.from(key, 'base64').toString('utf8');
  const serviceAccount = JSON.parse(decoded);
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  return admin;
}

module.exports = initFirebase();
