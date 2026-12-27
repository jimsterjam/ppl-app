import { describe, it, expect, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const purchasesMock = vi.hoisted(() => ({ purchase: vi.fn(), restore: vi.fn(), signOut: vi.fn(), isAvailable: () => true }))
const activeUid = vi.hoisted(() => ({ value: 'normal-user' }))
vi.mock('@/utils/purchases', () => ({ purchases: purchasesMock }))
vi.mock('@/api/subscription', () => ({ fetchSubscriptionStatus: vi.fn().mockResolvedValue({}) }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token') }))
vi.mock('@/utils/userScopedStorage', () => ({ getActiveUid: () => activeUid.value }))

import { PRO_PURCHASE_ENABLED, PRO_PURCHASE_ADMIN_ONLY, proPurchaseVisibleFor, purchaseVisibleRule } from '@/config/features'
import { ADMIN_UIDS } from '@/config/admin'
import { useSubscriptionStore } from '../subscriptionStore.js'

// Gegenannahme (Absprache 20.12.): Solange PRO_PURCHASE_ADMIN_ONLY gilt, darf nur ein Admin-Konto kaufen; jedes andere Konto,
// auch eingeloggt, bekommt weder Kauf noch Wiederherstellen und Apple wird nie aufgerufen.
describe.runIf(PRO_PURCHASE_ADMIN_ONLY)('Pro-Kauf nur für Admin-Konten', () => {
  it('Regel: Schalter an + nur Admin; Gast und fremde Konten sehen nichts', () => {
    expect(PRO_PURCHASE_ENABLED).toBe(true)
    expect(PRO_PURCHASE_ADMIN_ONLY).toBe(true)
    expect(proPurchaseVisibleFor(ADMIN_UIDS[0])).toBe(true)
    expect(proPurchaseVisibleFor('normal-user')).toBe(false)
    expect(proPurchaseVisibleFor('guest')).toBe(false)
    expect(proPurchaseVisibleFor('')).toBe(false)
    expect(proPurchaseVisibleFor(null)).toBe(false)
  })

  it('normales Konto: Kauf und Wiederherstellen werfen und rufen Apple nicht', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    setActivePinia(createPinia())
    activeUid.value = 'normal-user'
    const store = useSubscriptionStore()
    await expect(store.purchasePro({ raw: {} })).rejects.toThrow('disabled')
    await expect(store.restorePro()).rejects.toThrow('disabled')
    expect(purchasesMock.purchase).not.toHaveBeenCalled()
    expect(purchasesMock.restore).not.toHaveBeenCalled()
  })

  it('Admin-Konto: der Kauf wird an Apple weitergereicht', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    setActivePinia(createPinia())
    activeUid.value = ADMIN_UIDS[0]
    purchasesMock.purchase.mockResolvedValue('cancelled')
    const store = useSubscriptionStore()
    expect(await store.purchasePro({ raw: {} })).toEqual({ status: 'cancelled' })
    expect(purchasesMock.purchase).toHaveBeenCalledWith(ADMIN_UIDS[0], { raw: {} })
  })
})

// Nach dem Ausrollen (PRO_PURCHASE_ADMIN_ONLY = false): jedes angemeldete Konto sieht den Kauf, der Schalter bleibt der einzige Aus-Knopf.
describe.runIf(!PRO_PURCHASE_ADMIN_ONLY)('Pro-Kauf für alle Konten', () => {
  it('Regel: Schalter an, jedes Konto sieht den Kauf', () => {
    expect(PRO_PURCHASE_ENABLED).toBe(true)
    expect(proPurchaseVisibleFor('normal-user')).toBe(true)
    expect(proPurchaseVisibleFor(ADMIN_UIDS[0])).toBe(true)
  })

  it('normales Konto: der Kauf wird an Apple weitergereicht', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    setActivePinia(createPinia())
    activeUid.value = 'normal-user'
    purchasesMock.purchase.mockResolvedValue('cancelled')
    const store = useSubscriptionStore()
    expect(await store.purchasePro({ raw: {} })).toEqual({ status: 'cancelled' })
    // Die Zuordnung: RevenueCat bekommt genau die UID des angemeldeten normalen Kontos.
    expect(purchasesMock.purchase).toHaveBeenLastCalledWith('normal-user', { raw: {} })
  })
})

// Gegenannahme für den Notfall-Aus-Knopf: Ist PRO_PURCHASE_ENABLED aus, sieht NIEMAND den Kauf, auch kein Admin
// (die Regel wird mit beiden Schalterwerten geprüft, unabhängig vom aktuellen Wert in config/features.js).
describe('Regel für die Sichtbarkeit des Pro-Kaufs', () => {
  it('Haupt-Schalter aus: niemand, auch kein Admin', () => {
    for (const adminOnly of [true, false]) {
      expect(purchaseVisibleRule({ enabled: false, adminOnly, uid: ADMIN_UIDS[0] })).toBe(false)
      expect(purchaseVisibleRule({ enabled: false, adminOnly, uid: 'normal-user' })).toBe(false)
    }
  })

  it('an + nur Admin: Admin ja, andere und leere UID nein', () => {
    expect(purchaseVisibleRule({ enabled: true, adminOnly: true, uid: ADMIN_UIDS[0] })).toBe(true)
    expect(purchaseVisibleRule({ enabled: true, adminOnly: true, uid: 'normal-user' })).toBe(false)
    expect(purchaseVisibleRule({ enabled: true, adminOnly: true, uid: null })).toBe(false)
  })

  it('an + für alle: jedes Konto', () => {
    expect(purchaseVisibleRule({ enabled: true, adminOnly: false, uid: 'normal-user' })).toBe(true)
  })

  it('Gegenfall: ohne angemeldetes Konto (null, leer) nie sichtbar, auch nicht für alle', () => {
    for (const adminOnly of [true, false]) {
      expect(purchaseVisibleRule({ enabled: true, adminOnly, uid: null })).toBe(false)
      expect(purchaseVisibleRule({ enabled: true, adminOnly, uid: '' })).toBe(false)
      expect(purchaseVisibleRule({ enabled: true, adminOnly, uid: undefined })).toBe(false)
    }
  })
})
