// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const purchasesMock = vi.hoisted(() => ({ isAvailable: vi.fn(), loadPackages: vi.fn(), purchase: vi.fn(), restore: vi.fn(), signOut: vi.fn() }))
const restorePro = vi.hoisted(() => vi.fn())
vi.mock('@/utils/purchases', () => ({ purchases: purchasesMock }))
vi.mock('@/api/subscription', () => ({ fetchSubscriptionStatus: vi.fn().mockResolvedValue({}) }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token') }))
vi.mock('@/utils/userScopedStorage', () => ({ getActiveUid: () => 'uid-1' }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import SubscriptionSettings from '../SubscriptionSettings.vue'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useToastStore } from '@/stores/toastStore'
import { useAuthStore } from '@/stores/authStore'
import { createI18nInstance } from '@/i18n'
import { ADMIN_UIDS } from '@/config/admin'

let pinia
let toast
function mountCard() {
  const i18n = createI18nInstance()
  i18n.global.locale.value = 'de'
  return mount(SubscriptionSettings, { global: { plugins: [pinia, i18n], stubs: { teleport: true } } })
}
function setSubscription(sub) {
  const store = useSubscriptionStore()
  store.subscription = { features: [], ...sub }
  store.restorePro = restorePro
}

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  purchasesMock.isAvailable.mockReturnValue(true)
  purchasesMock.loadPackages.mockResolvedValue({ yearly: null, monthly: null })
  toast = useToastStore()
  vi.spyOn(toast, 'success').mockImplementation(() => {})
  vi.spyOn(toast, 'info').mockImplementation(() => {})
  vi.spyOn(toast, 'error').mockImplementation(() => {})
})
afterEach(() => vi.clearAllMocks())

describe('SubscriptionSettings (Abo-Karte)', () => {
  it('Pro mit Testphase: Status, Abzeichen und Verwalten-Link, keine Kaufen-Schaltfläche', () => {
    setSubscription({ plan: 'pro', status: 'active', trial: true, billingCycle: 'yearly', expiresAt: new Date(Date.now() + 5 * 86400000).toISOString() })
    const w = mountCard()
    expect(w.find('[data-testid="subscription-paid"]').exists()).toBe(true)
    expect(w.find('[data-testid="subscription-manage"]').exists()).toBe(true)
    expect(w.find('[data-testid="subscription-see-pro"]').exists()).toBe(false)
  })

  it('Gegenannahme: Free zeigt die Kaufen-Schaltfläche, aber weder Status noch Verwalten-Link', () => {
    setSubscription({ plan: 'free', status: 'active' })
    const w = mountCard()
    expect(w.find('[data-testid="subscription-none"]').exists()).toBe(true)
    expect(w.find('[data-testid="subscription-see-pro"]').exists()).toBe(true)
    expect(w.find('[data-testid="subscription-paid"]').exists()).toBe(false)
    expect(w.find('[data-testid="subscription-manage"]').exists()).toBe(false)
  })

  it('abgelaufen: eigener Titel und "Erneut abonnieren"', () => {
    setSubscription({ plan: 'free', status: 'expired', expiresAt: new Date(Date.now() - 3 * 86400000).toISOString() })
    const w = mountCard()
    expect(w.get('[data-testid="subscription-none"]').text()).toContain('abgelaufen')
  })

  it('Admin-Konto (ohne bezahlten Plan): Hinweis auf vollen Zugang statt Kaufen-Schaltfläche', () => {
    setSubscription({ plan: 'free', status: 'active' })
    useAuthStore().$patch({ user: { uid: ADMIN_UIDS[0] } })
    const w = mountCard()
    expect(w.find('[data-testid="subscription-admin"]').exists()).toBe(true)
    expect(w.find('[data-testid="subscription-see-pro"]').exists()).toBe(false)
  })

  it('Wiederherstellen: aktiv = Erfolgsmeldung, pending = eigener Hinweis, nichts gefunden = Info, Fehler = Fehlermeldung', async () => {
    setSubscription({ plan: 'free', status: 'active' })
    const w = mountCard()
    const click = async () => { await w.get('[data-testid="subscription-restore"]').trigger('click'); await flushPromises() }
    restorePro.mockResolvedValueOnce({ status: 'active' })
    await click()
    expect(toast.success).toHaveBeenCalledTimes(1)
    restorePro.mockResolvedValueOnce({ status: 'pending' })
    await click()
    expect(toast.info).toHaveBeenLastCalledWith(expect.stringContaining('Freischaltung'))
    restorePro.mockResolvedValueOnce({ status: 'none' })
    await click()
    expect(toast.info).toHaveBeenLastCalledWith(expect.stringContaining('kein Pro-Abo'))
    restorePro.mockRejectedValueOnce(new Error('store down'))
    await click()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('ohne Kauf-Möglichkeit (Web, kein Schlüssel) gibt es keine Wiederherstellen-Schaltfläche', () => {
    purchasesMock.isAvailable.mockReturnValue(false)
    setSubscription({ plan: 'free', status: 'active' })
    expect(mountCard().find('[data-testid="subscription-restore"]').exists()).toBe(false)
  })
})
