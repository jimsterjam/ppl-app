import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

// Vertrag der Bibliothek, wie routes/auth.js (verifyGoogleIdToken) sie nutzt: derselbe Aufruf
// `oauthClient.verifyIdToken({ idToken, audience: audiences })` mit einer Liste erlaubter Audiences. Der Test signiert
// ein Token mit einem frisch erzeugten Schlüssel und liefert dem Client die Google-Zertifikate aus einer Attrappe
// (`getFederatedSignonCertsAsync`), damit nichts ins Netz geht. Der Aussteller kommt aus der Bibliothek selbst
// (Google). Damit fällt ein Major-Upgrade auf, das die Prüfung von Empfänger, Aussteller oder Ablauf ändert.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const certs = { k1: publicKey.export({ type: 'spki', format: 'pem' }) };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);

function token(overrides = {}, key = privateKey) {
  const header = b64({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
  const payload = b64({
    iss: 'https://accounts.google.com', aud: 'client-a', sub: '123', email: 'a@example.de', email_verified: true,
    iat: now, exp: now + 300, ...overrides
  });
  const sig = sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), key).toString('base64url');
  return `${header}.${payload}.${sig}`;
}

const client = new OAuth2Client();
// Zertifikate wie sie Google liefert, aber lokal (kein Netz).
client.getFederatedSignonCertsAsync = async () => ({ certs, format: 'PEM' });
// Aufruf wie in routes/auth.js: verifyIdToken({ idToken, audience: audiences })
const verify = (idToken, audiences = ['client-a', 'client-b']) => client.verifyIdToken({ idToken, audience: audiences });

describe('google-auth-library: ID-Token-Prüfung wie im Google-Login', () => {
  it('nimmt ein gültiges Token an und liefert die Nutzdaten', async () => {
    const payload = (await verify(token())).getPayload();
    assert.equal(payload.sub, '123');
    assert.equal(payload.email, 'a@example.de');
    assert.equal(payload.email_verified, true);
  });

  it('akzeptiert jeden Eintrag der Audience-Liste', async () => {
    assert.equal((await verify(token({ aud: 'client-b' }))).getPayload().aud, 'client-b');
  });

  it('Gegenfall: fremde Audience wird abgelehnt', async () => {
    await assert.rejects(() => verify(token({ aud: 'fremd' })));
  });

  it('Gegenfall: fremder Aussteller wird abgelehnt', async () => {
    await assert.rejects(() => verify(token({ iss: 'https://evil.example' })));
  });

  it('Gegenfall: abgelaufenes Token wird abgelehnt', async () => {
    await assert.rejects(() => verify(token({ iat: now - 7200, exp: now - 3600 })));
  });

  it('Gegenfall: mit anderem Schlüssel signiertes Token wird abgelehnt', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    await assert.rejects(() => verify(token({}, other)));
  });

  it('bietet die Aufrufe, die routes/auth.js nutzt', () => {
    const c = new OAuth2Client('id', 'secret');
    assert.equal(typeof c.verifyIdToken, 'function');
    assert.equal(typeof c.getToken, 'function');
  });
});
