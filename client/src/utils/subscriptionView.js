// Was die Abo-Karte in den Einstellungen anzeigt (reine Logik, getestet). Quelle ist allein der Status vom Server.
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * @param {{ plan?: string, status?: string, trial?: boolean, billingCycle?: string|null, expiresAt?: string|null }} sub
 * @returns {{ kind: 'none'|'expired'|'paid', cycle?: string|null, badge?: 'trial'|'canceled'|'pastDue'|null,
 *             textKey?: string, params?: object }}
 */
export function describeSubscription(sub, now = Date.now()) {
  const expiresMs = sub?.expiresAt ? new Date(sub.expiresAt).getTime() : NaN
  const hasDate = Number.isFinite(expiresMs)
  if (!sub || sub.plan === 'free' || !sub.plan) {
    // Früher bezahlt, jetzt abgelaufen: Ablaufdatum liegt in der Vergangenheit.
    return hasDate && expiresMs < now ? { kind: 'expired', params: { date: expiresMs } } : { kind: 'none' }
  }
  const base = { kind: 'paid', cycle: sub.billingCycle || null }
  if (!hasDate) return { ...base, badge: sub.trial ? 'trial' : null }
  if (sub.status === 'past_due') return { ...base, badge: 'pastDue', textKey: 'pastDue', params: { date: expiresMs } }
  if (sub.status === 'canceled') return { ...base, badge: 'canceled', textKey: 'canceledUntil', params: { date: expiresMs } }
  if (sub.trial) {
    return { ...base, badge: 'trial', textKey: 'trialLeft', params: { date: expiresMs, days: Math.max(0, Math.ceil((expiresMs - now) / DAY_MS)) } }
  }
  return { ...base, badge: null, textKey: 'activeRenews', params: { date: expiresMs } }
}
