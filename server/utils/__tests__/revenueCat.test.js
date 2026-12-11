import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { interpretRevenueCatEvent } from '../revenueCat.js'
import { storedPlanOf, SUBSCRIPTION_EXPIRY_GRACE_MS, resolvePlan } from '../entitlements.js'

const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000
const ev = (over = {}) => ({
  id: 'evt1', type: 'INITIAL_PURCHASE', app_user_id: 'uid1', product_id: 'fbe_pro_yearly',
  period_type: 'TRIAL', event_timestamp_ms: NOW, expiration_at_ms: NOW + 7 * DAY, ...over
})

describe('interpretRevenueCatEvent', () => {
  test('Kauf mit Testphase: Pro, aktiv, Testphase, Ablaufdatum aus dem Ereignis', () => {
    const r = interpretRevenueCatEvent(ev())
    assert.equal(r.kind, 'set')
    assert.equal(r.uid, 'uid1')
    assert.deepEqual(
      { plan: r.subscription.plan, status: r.subscription.status, trial: r.subscription.trial, cycle: r.subscription.billingCycle, source: r.subscription.source },
      { plan: 'pro', status: 'active', trial: true, cycle: 'yearly', source: 'revenuecat' }
    )
    assert.equal(r.subscription.expiresAt.getTime(), NOW + 7 * DAY)
  })

  test('Verlängerung nach der Testphase: Pro ohne Testphase, monatlich', () => {
    const r = interpretRevenueCatEvent(ev({ type: 'RENEWAL', period_type: 'NORMAL', product_id: 'fbe_pro_monthly' }))
    assert.equal(r.subscription.trial, false)
    assert.equal(r.subscription.billingCycle, 'monthly')
  })

  test('Kündigung: Zugang bleibt bis zum Ablaufdatum, Status canceled', () => {
    const r = interpretRevenueCatEvent(ev({ type: 'CANCELLATION', period_type: 'NORMAL' }))
    assert.equal(r.subscription.plan, 'pro')
    assert.equal(r.subscription.status, 'canceled')
  })

  test('Gegenannahme: Erstattung (Kündigung mit Ablaufdatum in der Vergangenheit) nimmt Pro sofort', () => {
    const r = interpretRevenueCatEvent(ev({ type: 'CANCELLATION', expiration_at_ms: NOW - 1000 }))
    assert.equal(r.subscription.plan, 'free')
  })

  test('Ablauf: kein Pro mehr', () => {
    const r = interpretRevenueCatEvent(ev({ type: 'EXPIRATION', expiration_at_ms: NOW }))
    assert.equal(r.subscription.plan, 'free')
    assert.equal(r.subscription.trial, false)
  })

  test('Zahlungsproblem: Pro bleibt bis zum Ablaufdatum, Status past_due', () => {
    const r = interpretRevenueCatEvent(ev({ type: 'BILLING_ISSUE', period_type: 'NORMAL' }))
    assert.equal(r.subscription.plan, 'pro')
    assert.equal(r.subscription.status, 'past_due')
  })

  test('Gegenannahme: unbekanntes Produkt vergibt kein Pro', () => {
    assert.deepEqual(interpretRevenueCatEvent(ev({ product_id: 'other_product' })), { kind: 'ignore', reason: 'unknown_product' })
  })

  test('Gegenannahme: anonyme RevenueCat-ID und fehlende ID vergeben nichts', () => {
    assert.equal(interpretRevenueCatEvent(ev({ app_user_id: '$RCAnonymousID:abc' })).kind, 'ignore')
    assert.equal(interpretRevenueCatEvent(ev({ app_user_id: undefined })).kind, 'ignore')
  })

  test('Gegenannahme: Ereignis ohne Ablaufdatum, ohne ID oder ohne Zeit wird ignoriert', () => {
    assert.equal(interpretRevenueCatEvent(ev({ expiration_at_ms: undefined })).kind, 'ignore')
    assert.equal(interpretRevenueCatEvent(ev({ id: undefined })).kind, 'ignore')
    assert.equal(interpretRevenueCatEvent(ev({ event_timestamp_ms: 'x' })).kind, 'ignore')
  })

  test('Test- und unbekannte Ereignisse werden ignoriert', () => {
    assert.equal(interpretRevenueCatEvent(ev({ type: 'TEST' })).kind, 'ignore')
    assert.equal(interpretRevenueCatEvent(ev({ type: 'SOMETHING_NEW' })).kind, 'ignore')
    assert.equal(interpretRevenueCatEvent(null).kind, 'ignore')
  })

  test('Übertragung: nur der alte Besitzer verliert Pro, nicht ein Konto, das auch Ziel ist', () => {
    const r = interpretRevenueCatEvent(ev({ type: 'TRANSFER', transferred_from: ['a', 'b', '$RCAnonymousID:x'], transferred_to: ['b'] }))
    assert.deepEqual(r.uids, ['a'])
    assert.equal(r.kind, 'revoke')
  })
})

describe('storedPlanOf (Ablauf wird auch ohne Webhook durchgesetzt)', () => {
  const paid = (extra = {}) => ({ plan: 'pro', source: 'revenuecat', expiresAt: new Date(NOW), ...extra })

  test('läuft noch: Pro', () => assert.equal(storedPlanOf(paid(), NOW - DAY), 'pro'))
  test('innerhalb der Karenzzeit: Pro', () => assert.equal(storedPlanOf(paid(), NOW + SUBSCRIPTION_EXPIRY_GRACE_MS - 1), 'pro'))
  test('gegen die Annahme: nach der Karenzzeit ohne Webhook ist es Free', () => {
    assert.equal(storedPlanOf(paid(), NOW + SUBSCRIPTION_EXPIRY_GRACE_MS + 1), 'free')
    assert.equal(resolvePlan(storedPlanOf(paid(), NOW + 2 * DAY), 'u', { NODE_ENV: 'production' }).paid, false)
  })
  test('Plan ohne Kaufherkunft (Altdaten) wird nicht abgelaufen', () => {
    assert.equal(storedPlanOf({ plan: 'pro', expiresAt: new Date(NOW - 100 * DAY) }, NOW), 'pro')
  })
  test('ungültiges Datum bei Kauf-Plan: Free; fehlendes Datum: unverändert', () => {
    assert.equal(storedPlanOf(paid({ expiresAt: 'kaputt' }), NOW), 'free')
    assert.equal(storedPlanOf({ plan: 'pro', source: 'revenuecat' }, NOW), 'pro')
  })
  test('fehlendes oder unbekanntes Abo: Free', () => {
    assert.equal(storedPlanOf(undefined), 'free')
    assert.equal(storedPlanOf({ plan: 'gold' }), 'free')
  })
})
