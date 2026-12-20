import { describe, it, expect } from 'vitest'
import { describeSubscription } from '../subscriptionView.js'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const DAY = 86400000
const iso = (ms) => new Date(ms).toISOString()

describe('describeSubscription', () => {
  it('Free ohne Vorgeschichte: kein Abo', () => {
    expect(describeSubscription({ plan: 'free', expiresAt: null }, NOW).kind).toBe('none')
    expect(describeSubscription(undefined, NOW).kind).toBe('none')
  })
  it('Free mit Ablaufdatum in der Vergangenheit: abgelaufen; in der Zukunft (Altdaten): kein Abo', () => {
    expect(describeSubscription({ plan: 'free', expiresAt: iso(NOW - DAY) }, NOW).kind).toBe('expired')
    expect(describeSubscription({ plan: 'free', expiresAt: iso(NOW + DAY) }, NOW).kind).toBe('none')
  })
  it('Testphase: Tage aufgerundet, Datum', () => {
    const v = describeSubscription({ plan: 'pro', status: 'active', trial: true, billingCycle: 'yearly', expiresAt: iso(NOW + 4.2 * DAY) }, NOW)
    expect(v).toMatchObject({ kind: 'paid', cycle: 'yearly', badge: 'trial', textKey: 'trialLeft', params: { days: 5 } })
  })
  it('aktiv: verlängert sich; gekündigt: Zugang bis Datum; Zahlungsproblem: Hinweis', () => {
    const base = { plan: 'pro', billingCycle: 'monthly', expiresAt: iso(NOW + 10 * DAY) }
    expect(describeSubscription({ ...base, status: 'active' }, NOW)).toMatchObject({ badge: null, textKey: 'activeRenews' })
    expect(describeSubscription({ ...base, status: 'canceled' }, NOW)).toMatchObject({ badge: 'canceled', textKey: 'canceledUntil' })
    expect(describeSubscription({ ...base, status: 'past_due' }, NOW)).toMatchObject({ badge: 'pastDue', textKey: 'pastDue' })
  })
  it('Gegenannahme: Gekündigt zeigt nie "verlängert sich"; Testphase + gekündigt zeigt Kündigung', () => {
    const v = describeSubscription({ plan: 'pro', status: 'canceled', trial: true, expiresAt: iso(NOW + DAY) }, NOW)
    expect(v.textKey).toBe('canceledUntil')
  })
  it('Pro ohne Datum (Altdaten, Admin-Handarbeit): keine erfundene Datumszeile', () => {
    const v = describeSubscription({ plan: 'pro', status: 'active', expiresAt: null }, NOW)
    expect(v.kind).toBe('paid')
    expect(v.textKey).toBeUndefined()
  })
})
