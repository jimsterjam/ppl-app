

// firebase-admin 14: nur noch die modularen Importe (die alte Schreibweise admin.auth(), admin.apps und
// admin.credential.cert() gibt es nicht mehr).
import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

if (!getApps().length) {
  let credential, projectIdFromSa;
  if (process.env.FIREBASE_ADMIN_CREDENTIAL_JSON) {
    try {
      const parsed = JSON.parse(process.env.FIREBASE_ADMIN_CREDENTIAL_JSON);
      credential = cert(parsed);
      projectIdFromSa = parsed?.project_id;
    } catch (err) {
      console.error('[firebaseAdmin] Failed to parse FIREBASE_ADMIN_CREDENTIAL_JSON:', err);
      throw err;
    }
  } else {
    // Fallback: serviceAccount.json laden
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const saPath = path.join(__dirname, '../serviceAccount.json');
    if (!fs.existsSync(saPath)) {
      throw new Error('[firebaseAdmin] Missing Firebase Admin credentials. Set FIREBASE_ADMIN_CREDENTIAL_JSON in ENV or provide serviceAccount.json.');
    }
    const parsed = JSON.parse(fs.readFileSync(saPath, 'utf8'));
    credential = cert(parsed);
    projectIdFromSa = parsed?.project_id;
  }
  initializeApp({
    credential,
    projectId: projectIdFromSa
  });
  try {
    const opts = getApps()[0]?.options || {};
    console.log('[firebaseAdmin] Initialized for projectId:', opts.projectId || projectIdFromSa);
  } catch (_err) {
    void _err;
  }
}

/** Auth-Dienst der Standard-App (ersetzt admin.auth()). */
export function adminAuth() {
  return getAuth(getApp());
}

/** Optionen der Standard-App, z. B. projectId (ersetzt admin.apps[0].options). */
export function adminAppOptions() {
  return getApps()[0]?.options || {};
}

/** Anzahl initialisierter Apps (ersetzt admin.apps.length). */
export function adminAppCount() {
  return getApps().length;
}

