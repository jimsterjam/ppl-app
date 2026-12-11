// RevenueCat-Webhook: aus einem Ereignis die Änderung am Abo-Eintrag des Kontos berechnen (reine Logik, ohne Datenbank).
// Der Server vertraut nur dem, was der Webhook (geprüft über das gemeinsame Geheimnis) liefert. Grundregel: Zugang gilt bis
// `expiration_at_ms` des Ereignisses; Kündigung nimmt den Zugang also nicht sofort, Erstattung und Ablauf schon, weil
// RevenueCat dann ein Ablaufdatum in der Vergangenheit schickt.

// Produkt-IDs aus App Store Connect. Nur diese vergeben Pro; ein unbekanntes Produkt wird ignoriert.
export const PRO_PRODUCTS = Object.freeze({
  'fbe_pro_monthly': 'monthly',
  'fbe_pro_yearly': 'yearly'
});

// Ereignisse, die den Zugang setzen oder verlängern.
const GRANT_TYPES = new Set([
  'INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE', 'SUBSCRIPTION_EXTENDED',
  'TEMPORARY_ENTITLEMENT_GRANT'
]);

export function isAnonymousAppUserId(id) {
  return typeof id !== 'string' || !id || id.startsWith('$RCAnonymousID:');
}

function cleanTimestamp(value) {
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * @param {object} event  `event` aus dem RevenueCat-Webhook-Body
 * @returns {{ kind: 'ignore', reason: string } |
 *           { kind: 'set', uid: string, eventId: string, eventAtMs: number, subscription: object } |
 *           { kind: 'revoke', uids: string[], eventId: string, eventAtMs: number }}
 */
export function interpretRevenueCatEvent(event) {
  if (!event || typeof event !== 'object') return { kind: 'ignore', reason: 'no_event' };
  const type = String(event.type || '');
  const eventId = typeof event.id === 'string' ? event.id.slice(0, 100) : '';
  const eventAtMs = cleanTimestamp(event.event_timestamp_ms);
  if (!eventId || !eventAtMs) return { kind: 'ignore', reason: 'missing_id_or_time' };

  if (type === 'TRANSFER') {
    const from = Array.isArray(event.transferred_from) ? event.transferred_from : [];
    const to = new Set(Array.isArray(event.transferred_to) ? event.transferred_to : []);
    const uids = from.filter((id) => !isAnonymousAppUserId(id) && !to.has(id));
    // Der neue Besitzer bekommt sein Abo mit dem nächsten Ereignis bzw. beim Wiederherstellen; hier nur der alte verliert es.
    return uids.length ? { kind: 'revoke', uids, eventId, eventAtMs } : { kind: 'ignore', reason: 'transfer_nothing_to_revoke' };
  }

  const isGrant = GRANT_TYPES.has(type);
  const isCancel = type === 'CANCELLATION';
  const isBilling = type === 'BILLING_ISSUE';
  const isExpiration = type === 'EXPIRATION';
  if (!isGrant && !isCancel && !isBilling && !isExpiration) return { kind: 'ignore', reason: `type_${type || 'unknown'}` };

  const uid = event.app_user_id;
  if (isAnonymousAppUserId(uid)) return { kind: 'ignore', reason: 'anonymous_user' };

  const billingCycle = PRO_PRODUCTS[event.product_id];
  if (!billingCycle) return { kind: 'ignore', reason: 'unknown_product' };

  const expiresAtMs = cleanTimestamp(event.expiration_at_ms);
  if (!expiresAtMs) return { kind: 'ignore', reason: 'missing_expiration' };
  const expiresAt = new Date(expiresAtMs);
  const stillRunning = expiresAtMs > eventAtMs;
  const base = { source: 'revenuecat', billingCycle, expiresAt, lastEventId: eventId, lastEventAtMs: eventAtMs };

  if (isExpiration || !stillRunning) {
    // Abgelaufen (oder Erstattung mit Ablaufdatum in der Vergangenheit): kein Pro mehr.
    return { kind: 'set', uid, eventId, eventAtMs, subscription: { ...base, plan: 'free', status: 'active', trial: false } };
  }
  if (isCancel) {
    // Gekündigt, aber bezahlt bis zum Ablaufdatum.
    return { kind: 'set', uid, eventId, eventAtMs, subscription: { ...base, plan: 'pro', status: 'canceled', trial: event.period_type === 'TRIAL' } };
  }
  if (isBilling) {
    return { kind: 'set', uid, eventId, eventAtMs, subscription: { ...base, plan: 'pro', status: 'past_due', trial: false } };
  }
  return { kind: 'set', uid, eventId, eventAtMs, subscription: { ...base, plan: 'pro', status: 'active', trial: event.period_type === 'TRIAL' } };
}
