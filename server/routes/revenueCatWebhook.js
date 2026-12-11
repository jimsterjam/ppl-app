// RevenueCat-Webhook: setzt Pro nach einem echten App-Store-Kauf (siehe utils/revenueCat.js).
//
// Sicherheit: Der Aufruf kommt nicht von einem angemeldeten Konto, sondern von RevenueCat. Geprüft wird der Header
// `Authorization` gegen das Geheimnis REVENUECAT_WEBHOOK_AUTH (Render, dasselbe in RevenueCat unter Webhooks eingetragen).
// Ist es nicht gesetzt, antwortet der Server 503 und ändert nichts (nie "offen"). Zustellung ist "mindestens einmal" und
// ungeordnet: Wir verarbeiten jede Ereignis-ID nur einmal und übernehmen nur Ereignisse, die nicht älter sind als das zuletzt
// verarbeitete (atomar in der Datenbank). Antwort 200 für alles, was wir bewusst ignorieren, damit RevenueCat nicht wiederholt.
import crypto from 'node:crypto';
import express from 'express';
import UserProfile from '../models/UserProfile.js';
import { interpretRevenueCatEvent } from '../utils/revenueCat.js';
import { logger } from '../utils/logger.js';

function sameSecret(received, expected) {
  const a = crypto.createHash('sha256').update(String(received || '')).digest();
  const b = crypto.createHash('sha256').update(String(expected || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

// Nur Ereignisse zulassen, die neuer oder gleich alt sind und nicht schon verarbeitet wurden.
function freshnessFilter(uid, eventId, eventAtMs) {
  return {
    uid,
    'subscription.lastEventId': { $ne: eventId },
    $or: [{ 'subscription.lastEventAtMs': null }, { 'subscription.lastEventAtMs': { $lte: eventAtMs } }]
  };
}

const defaultStore = {
  // true, wenn ein Konto geändert wurde
  async applySet({ uid, eventId, eventAtMs, subscription }) {
    const set = {};
    for (const [key, value] of Object.entries(subscription)) set[`subscription.${key}`] = value;
    const res = await UserProfile.updateOne(freshnessFilter(uid, eventId, eventAtMs), { $set: set });
    return res.modifiedCount > 0;
  },
  async applyRevoke({ uids, eventId, eventAtMs }) {
    let changed = 0;
    for (const uid of uids) {
      const res = await UserProfile.updateOne(
        { ...freshnessFilter(uid, eventId, eventAtMs), 'subscription.source': 'revenuecat' },
        { $set: { 'subscription.plan': 'free', 'subscription.status': 'active', 'subscription.trial': false, 'subscription.lastEventId': eventId, 'subscription.lastEventAtMs': eventAtMs } }
      );
      changed += res.modifiedCount;
    }
    return changed > 0;
  }
};

export function createRevenueCatWebhookRouter({ env = process.env, store = defaultStore } = {}) {
  const router = express.Router();
  router.post('/webhook', async (req, res) => {
    const secret = String(env.REVENUECAT_WEBHOOK_AUTH || '');
    if (!secret) return res.status(503).json({ error: 'Webhook not configured' });
    if (!sameSecret(req.get('authorization'), secret)) return res.status(401).json({ error: 'Unauthorized' });

    try {
      const result = interpretRevenueCatEvent(req.body?.event);
      if (result.kind === 'ignore') {
        logger.info(`[revenuecat] ignoriert: ${result.reason}`);
        return res.json({ ok: true, ignored: result.reason });
      }
      const changed = result.kind === 'set' ? await store.applySet(result) : await store.applyRevoke(result);
      // Keine Nutzer-IDs ins Log, nur Art und Ergebnis.
      logger.info(`[revenuecat] ${result.kind}: ${changed ? 'übernommen' : 'veraltet, doppelt oder Konto unbekannt'}`);
      return res.json({ ok: true, applied: changed });
    } catch (error) {
      logger.error(`[revenuecat] Verarbeitung fehlgeschlagen: ${error?.message || error}`);
      // 500 -> RevenueCat wiederholt die Zustellung
      return res.status(500).json({ error: 'Processing failed' });
    }
  });
  return router;
}

export default createRevenueCatWebhookRouter();
