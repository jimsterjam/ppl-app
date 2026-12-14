import { describe, it, expect, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const purchasesMock = vi.hoisted(() => ({ purchase: vi.fn(), restore: vi.fn(), signOut: vi.fn(), isAvailable: () => true }))
vi.mock('@/utils/purchases', () => ({ purchases: purchasesMock }))
vi.mock('@/api/subscription', () => ({ fetchSubscriptionStatus: vi.fn().mockResolvedValue({}) }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token') }))

import { PRO_PURCHASE_ENABLED } from '@/config/features'
import { useSubscriptionStore } from '../subscriptionStore.js'

// Gegenannahme: Solange der Schalter in config/features.js aus ist, gibt es weder Kauf noch Wiederherstellen.
describe('Pro-Kauf ist standardmäßig aus', () => {
  it('Schalter steht auf false, Kauf und Wiederherstellen werfen und rufen Apple nicht', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    setActivePinia(createPinia())
    expect(PRO_PURCHASE_ENABLED).toBe(false)
    const store = useSubscriptionStore()
    await expect(store.purchasePro({ raw: {} })).rejects.toThrow('disabled')
    await expect(store.restorePro()).rejects.toThrow('disabled')
    expect(purchasesMock.purchase).not.toHaveBeenCalled()
    expect(purchasesMock.restore).not.toHaveBeenCalled()
  })
})
