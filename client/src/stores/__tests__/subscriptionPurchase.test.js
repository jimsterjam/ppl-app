import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const fetchStatus = vi.hoisted(() => vi.fn())
const purchasesMock = vi.hoisted(() => ({ purchase: vi.fn(), restore: vi.fn(), signOut: vi.fn().mockResolvedValue(undefined), isAvailable: () => true }))
vi.mock('@/api/subscription', () => ({ fetchSubscriptionStatus: fetchStatus }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token') }))
vi.mock('@/utils/purchases', () => ({ purchases: purchasesMock }))
vi.mock('@/utils/userScopedStorage', () => ({ getActiveUid: () => 'uid-1' }))
vi.mock('@/config/features', () => ({ proPurchaseVisibleFor: () => true }))

import { useSubscriptionStore } from '../subscriptionStore.js'

const FREE = { subscription: { plan: 'free', status: 'active' } }
const PRO = { subscription: { plan: 'pro', status: 'active', trial: true, billingCycle: 'yearly', expiresAt: '2026-12-30T00:00:00Z' } }

let data
beforeEach(() => {
  vi.useFakeTimers()
  data = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k)
  })
  setActivePinia(createPinia())
  fetchStatus.mockReset()
  purchasesMock.purchase.mockReset()
  purchasesMock.restore.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('Pro kaufen: der Server entscheidet, nicht die App', () => {
  it('Abbruch im Apple-Fenster: nichts passiert, der Status wird nicht abgefragt', async () => {
    purchasesMock.purchase.mockResolvedValue('cancelled')
    const store = useSubscriptionStore()
    expect(await store.purchasePro({ raw: {} })).toEqual({ status: 'cancelled' })
    expect(fetchStatus).not.toHaveBeenCalled()
    expect(store.isPremium).toBe(false)
  })

  it('bezahlt, Server meldet Pro beim dritten Abruf: aktiv, Plan stammt vom Server (Testphase, Jahr, Ablaufdatum)', async () => {
    purchasesMock.purchase.mockResolvedValue('purchased')
    fetchStatus.mockResolvedValueOnce(FREE).mockResolvedValueOnce(FREE).mockResolvedValue(PRO)
    const store = useSubscriptionStore()
    const run = store.purchasePro({ raw: {} })
    await vi.advanceTimersByTimeAsync(10000)
    expect(await run).toEqual({ status: 'active' })
    expect(purchasesMock.purchase).toHaveBeenCalledWith('uid-1', { raw: {} })
    expect(store.isPremium).toBe(true)
    expect(store.subscription).toMatchObject({ plan: 'pro', trial: true, billingCycle: 'yearly', expiresAt: '2026-12-30T00:00:00Z' })
  })

  it('Gegenannahme: bezahlt, aber der Server meldet nie Pro -> "pending", und der Plan wird NICHT lokal auf Pro gesetzt', async () => {
    purchasesMock.purchase.mockResolvedValue('purchased')
    fetchStatus.mockResolvedValue(FREE)
    const store = useSubscriptionStore()
    const run = store.purchasePro({ raw: {} })
    await vi.advanceTimersByTimeAsync(60000)
    expect(await run).toEqual({ status: 'pending' })
    expect(store.isPremium).toBe(false)
    expect(fetchStatus.mock.calls.length).toBe(15)
  })

  it('Gegenannahme: Kontowechsel während des Wartens -> nie "active" für das neue Konto', async () => {
    purchasesMock.purchase.mockImplementation(async () => { store.resetForUserChange(); return 'purchased' })
    fetchStatus.mockResolvedValue(PRO)
    const store = useSubscriptionStore()
    const result = await store.purchasePro({ raw: {} })
    expect(result.status).toBe('pending')
  })

  it('Regression: Netzfehler NACH der Zahlung zeigt keinen Kauffehler, sondern "pending" (Apple hat schon bezahlt)', async () => {
    purchasesMock.purchase.mockResolvedValue('purchased')
    fetchStatus.mockRejectedValue(new Error('offline'))
    const store = useSubscriptionStore()
    const run = store.purchasePro({ raw: {} })
    await vi.advanceTimersByTimeAsync(60000)
    expect(await run).toEqual({ status: 'pending' })
    expect(store.isPremium).toBe(false)
  })

  it('Regression (Copilot): ein gespeichertes "pro" (z. B. abgelaufen, offline) bestätigt keinen Kauf, nur ein echter Serverstatus', async () => {
    data.set('bro_split_subscription', JSON.stringify({ plan: 'pro', status: 'active' }))
    setActivePinia(createPinia())
    purchasesMock.purchase.mockResolvedValue('purchased')
    fetchStatus.mockRejectedValue(new Error('offline'))
    const store = useSubscriptionStore()
    const run = store.purchasePro({ raw: {} })
    await vi.advanceTimersByTimeAsync(60000)
    expect(await run).toEqual({ status: 'pending' })
  })

  it('Fehler beim Kauf werden weitergegeben und ändern nichts', async () => {
    purchasesMock.purchase.mockRejectedValue(new Error('store down'))
    const store = useSubscriptionStore()
    await expect(store.purchasePro({ raw: {} })).rejects.toThrow('store down')
    expect(store.isPremium).toBe(false)
  })
})

describe('Käufe wiederherstellen', () => {
  it('Pro gefunden: aktiv', async () => {
    purchasesMock.restore.mockResolvedValue(undefined)
    fetchStatus.mockResolvedValue(PRO)
    const store = useSubscriptionStore()
    expect(await store.restorePro()).toEqual({ status: 'active' })
    expect(purchasesMock.restore).toHaveBeenCalledWith('uid-1')
  })
  it('Gegenannahme: nichts zu holen (RevenueCat meldet kein Pro) -> sofort "none", kein 30-Sekunden-Warten, Plan bleibt Free', async () => {
    purchasesMock.restore.mockResolvedValue(false)
    fetchStatus.mockResolvedValue(FREE)
    const store = useSubscriptionStore()
    expect(await store.restorePro()).toEqual({ status: 'none' })
    expect(fetchStatus).toHaveBeenCalledTimes(1)
    expect(store.isPremium).toBe(false)
  })
  it('RevenueCat meldet Pro, der Server braucht noch: es wird gewartet', async () => {
    purchasesMock.restore.mockResolvedValue(true)
    fetchStatus.mockResolvedValueOnce(FREE).mockResolvedValue(PRO)
    const store = useSubscriptionStore()
    const run = store.restorePro()
    await vi.advanceTimersByTimeAsync(6000)
    expect(await run).toEqual({ status: 'active' })
  })
  it('Regression (Copilot): RevenueCat bestätigt Pro, der Server ist noch nicht so weit -> "pending", nie "nichts gefunden"', async () => {
    purchasesMock.restore.mockResolvedValue(true)
    fetchStatus.mockResolvedValue(FREE)
    const store = useSubscriptionStore()
    const run = store.restorePro()
    await vi.advanceTimersByTimeAsync(60000)
    expect(await run).toEqual({ status: 'pending' })
    expect(store.isPremium).toBe(false)
  })
  it('Antwort unklar (null): wie früher bis zu 15 Mal nachfragen', async () => {
    purchasesMock.restore.mockResolvedValue(null)
    fetchStatus.mockResolvedValue(FREE)
    const store = useSubscriptionStore()
    const run = store.restorePro()
    await vi.advanceTimersByTimeAsync(60000)
    expect(await run).toEqual({ status: 'none' })
    expect(fetchStatus).toHaveBeenCalledTimes(15)
  })
})

describe('Kontowechsel', () => {
  it('löst die Kauf-Zuordnung der App (zweites Konto erbt kein Abo)', () => {
    useSubscriptionStore().resetForUserChange()
    expect(purchasesMock.signOut).toHaveBeenCalled()
  })
})
