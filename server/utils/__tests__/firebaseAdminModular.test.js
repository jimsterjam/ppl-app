import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';

// firebase-admin 14: die alte Schreibweise (admin.auth(), admin.apps, admin.credential.cert()) gibt es nicht mehr.
// Dieser Test startet das Admin-SDK mit einem frisch erzeugten Schlüssel (kein echtes Konto, kein Netz) und prüft
// den Login-Pfad: Initialisierung, Auth-Zugriff und dass ungültige Tokens von der Middleware mit 401 abgewiesen werden.
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' }
});
process.env.FIREBASE_ADMIN_CREDENTIAL_JSON = JSON.stringify({
  type: 'service_account',
  project_id: 'test-projekt-ohne-konto',
  private_key_id: 'abc',
  private_key: privateKey,
  client_email: 'test@test-projekt-ohne-konto.iam.gserviceaccount.com',
  client_id: '1'
});

let mod;
let middleware;
before(async () => {
  mod = await import('../firebaseAdmin.js');
  middleware = await import('../../middleware/firebaseAuth.js');
});

function fakeRes() {
  return {
    code: null,
    body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; }
  };
}

describe('firebaseAdmin (modulare API)', () => {
  it('initialisiert genau eine App mit der Projekt-ID aus den Zugangsdaten', () => {
    assert.equal(mod.adminAppCount(), 1);
    assert.equal(mod.adminAppOptions().projectId, 'test-projekt-ohne-konto');
  });

  it('liefert den Auth-Dienst mit den Methoden, die der Server nutzt', () => {
    const auth = mod.adminAuth();
    for (const fn of ['verifyIdToken', 'getUser', 'getUserByEmail', 'createCustomToken', 'updateUser', 'createUser', 'deleteUser', 'listUsers', 'generateEmailVerificationLink']) {
      assert.equal(typeof auth[fn], 'function', fn);
    }
  });

  it('createCustomToken signiert lokal mit dem Dienstkonto (Login-Pfad für Google-Native)', async () => {
    const token = await mod.adminAuth().createCustomToken('uid-123', { emailVerified: true });
    const [, payloadB64] = token.split('.');
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    assert.equal(payload.uid, 'uid-123');
    assert.equal(payload.iss, 'test@test-projekt-ohne-konto.iam.gserviceaccount.com');
    assert.equal(payload.claims.emailVerified, true);
  });

  it('verifyIdToken weist ein ungültiges Token ab', async () => {
    await assert.rejects(() => mod.adminAuth().verifyIdToken('kein.gueltiges.token'));
  });

  it('Middleware: ungültiges Token ergibt 401 und ruft next nicht auf', async () => {
    const res = fakeRes();
    let nextCalled = false;
    await middleware.firebaseAuthMiddleware({ headers: { authorization: 'Bearer kein.gueltiges.token' }, method: 'GET', originalUrl: '/x' }, res, () => { nextCalled = true; });
    assert.equal(res.code, 401);
    assert.equal(nextCalled, false);
  });

  it('Middleware: fehlender Authorization-Header ergibt 401', async () => {
    const res = fakeRes();
    let nextCalled = false;
    await middleware.firebaseAuthMiddleware({ headers: {}, method: 'GET', originalUrl: '/x' }, res, () => { nextCalled = true; });
    assert.equal(res.code, 401);
    assert.equal(nextCalled, false);
  });
});
