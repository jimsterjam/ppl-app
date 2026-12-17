// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const purchasesMock = vi.hoisted(() => ({ isAvailable: vi.fn(), loadPackages: vi.fn(), purchase: vi.fn(), restore: vi.fn(), signOut: vi.fn() }))
vi.mock('@/utils/purchases', () => ({ purchases: purchasesMock }))
vi.mock('@/api/subscription', () => ({ fetchSubscriptionStatus: vi.fn().mockResolvedValue({}) }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token') }))
vi.mock('@/utils/userScopedStorage', () => ({ getActiveUid: () => 'uid-1' }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import UpgradeModal from '../UpgradeModal.vue'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { createI18nInstance } from '@/i18n'
import { __resetScrollLockForTests } from '@/composables/useScrollLock'

const offer = (cycle, price, trialDays = 7) => ({ cycle, productId: `fbe_pro_${cycle}`, priceString: `${String(price).replace('.', ',')} €`, price, currencyCode: 'EUR', trialDays, raw: { id: cycle } })
const PACKAGES = { yearly: offer('yearly', 29.99), monthly: offer('monthly', 3.99) }

let pinia
function mountModal(props = { show: true }, lang = 'de') {
  const i18n = createI18nInstance()
  i18n.global.locale.value = lang
  return mount(UpgradeModal, { props, global: { plugins: [pinia, i18n], stubs: { teleport: true } } })
}

beforeEach(() => {
  __resetScrollLockForTests()
  document.body.removeAttribute('style')
  pinia = createPinia()
  setActivePinia(pinia)
  purchasesMock.isAvailable.mockReturnValue(true)
  purchasesMock.loadPackages.mockResolvedValue(PACKAGES)
})
afterEach(() => vi.clearAllMocks())

describe('UpgradeModal (Kaufseite)', () => {
  it('zeigt echte Store-Preise, Jahresabo vorgewählt, Testphase im Knopf und das Enddatum im Hinweis', async () => {
    const w = mountModal()
    await flushPromises()
    expect(purchasesMock.loadPackages).toHaveBeenCalledWith('uid-1')
    const text = w.text()
    expect(text).toContain('29,99 €')
    expect(text).toContain('3,99 €')
    expect(w.find('[data-testid="upgrade-plan-yearly"]').attributes('aria-checked')).toBe('true')
    expect(w.get('[data-testid="upgrade-cta"]').text()).toContain('7 Tage gratis testen')
    expect(w.get('[data-testid="upgrade-legal"]').text()).toMatch(/Die Testphase endet am .+ Danach 29,99 € pro Jahr, automatische Verlängerung/)
    expect(w.find('[data-testid="upgrade-restore"]').exists()).toBe(true)
  })

  it('Englisch: Knopf, Hinweis und Preisart sind übersetzt', async () => {
    const w = mountModal({ show: true }, 'en')
    await flushPromises()
    expect(w.get('[data-testid="upgrade-cta"]').text()).toBe('Try free for 7 days')
    expect(w.get('[data-testid="upgrade-legal"]').text()).toMatch(/Your free trial ends on .+ After that 29,99 € per year, renewing automatically/)
  })

  it('Apple 3.1.2: beim Jahresabo steht der abgebuchte Betrag groß, der Monatspreis nur als kleiner Zusatz', async () => {
    const w = mountModal()
    await flushPromises()
    const yearly = w.get('[data-testid="upgrade-plan-yearly"]')
    expect(yearly.find('.plan-price strong').text()).toBe('29,99 €')
    expect(w.get('[data-testid="upgrade-per-month"]').text()).toMatch(/^entspricht .*2,50.* pro Monat$/)
    expect(w.get('[data-testid="upgrade-per-month"]').element.tagName).not.toBe('STRONG')
    expect(w.find('[data-testid="upgrade-plan-monthly"] [data-testid="upgrade-per-month"]').exists()).toBe(false)
  })

  it('Monatsabo wählen ändert Preis im Hinweis', async () => {
    const w = mountModal()
    await flushPromises()
    await w.get('[data-testid="upgrade-plan-monthly"]').trigger('click')
    expect(w.get('[data-testid="upgrade-legal"]').text()).toContain('3,99 € pro Monat')
  })

  it('Gegenannahme: ohne Testphase (schon genutzt) steht kein Gratis-Versprechen da', async () => {
    purchasesMock.loadPackages.mockResolvedValue({ yearly: offer('yearly', 29.99, null), monthly: offer('monthly', 3.99, null) })
    const w = mountModal()
    await flushPromises()
    expect(w.get('[data-testid="upgrade-cta"]').text()).toBe('Pro abonnieren')
    expect(w.text()).not.toMatch(/gratis/i)
    expect(w.get('[data-testid="upgrade-legal"]').text()).not.toContain('Testphase')
  })

  it('Gegenannahme: ohne Kaufmöglichkeit (Web, kein Schlüssel) gibt es keinen Kauf-Knopf und keine Store-Abfrage', async () => {
    purchasesMock.isAvailable.mockReturnValue(false)
    const w = mountModal()
    await flushPromises()
    expect(w.find('[data-testid="upgrade-unavailable"]').exists()).toBe(true)
    expect(w.find('[data-testid="upgrade-cta"]').exists()).toBe(false)
    expect(purchasesMock.loadPackages).not.toHaveBeenCalled()
  })

  it('Preise nicht ladbar: Fehlertext, kein Kauf-Knopf, "Erneut versuchen" lädt neu', async () => {
    purchasesMock.loadPackages.mockRejectedValueOnce(new Error('offline'))
    const w = mountModal()
    await flushPromises()
    expect(w.find('[data-testid="upgrade-load-error"]').exists()).toBe(true)
    expect(w.find('[data-testid="upgrade-cta"]').exists()).toBe(false)
    await w.get('[data-testid="upgrade-load-error"] button').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="upgrade-cta"]').exists()).toBe(true)
  })

  it('Kauf erfolgreich: meldet upgraded und schließt', async () => {
    const store = useSubscriptionStore()
    vi.spyOn(store, 'purchasePro').mockResolvedValue({ status: 'active' })
    const w = mountModal()
    await flushPromises()
    await w.get('[data-testid="upgrade-cta"]').trigger('click')
    await flushPromises()
    expect(store.purchasePro).toHaveBeenCalledWith(PACKAGES.yearly)
    expect(w.emitted('upgraded')).toHaveLength(1)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('Gegenannahme: Abbruch im Apple-Fenster lässt die Seite offen, ohne upgraded', async () => {
    const store = useSubscriptionStore()
    vi.spyOn(store, 'purchasePro').mockResolvedValue({ status: 'cancelled' })
    const w = mountModal()
    await flushPromises()
    await w.get('[data-testid="upgrade-cta"]').trigger('click')
    await flushPromises()
    expect(w.emitted('upgraded')).toBeUndefined()
    expect(w.emitted('close')).toBeUndefined()
  })

  it('Gegenannahme: Kauffehler meldet upgraded nie und lässt die Seite offen', async () => {
    const store = useSubscriptionStore()
    vi.spyOn(store, 'purchasePro').mockRejectedValue(new Error('x'))
    const w = mountModal()
    await flushPromises()
    await w.get('[data-testid="upgrade-cta"]').trigger('click')
    await flushPromises()
    expect(w.emitted('upgraded')).toBeUndefined()
    expect(w.emitted('close')).toBeUndefined()
    expect(w.get('[data-testid="upgrade-cta"]').attributes('disabled')).toBeUndefined()
  })

  it('Während des Kaufs schließt "×" nicht und ein zweiter Klick löst keinen zweiten Kauf aus', async () => {
    const store = useSubscriptionStore()
    let release
    vi.spyOn(store, 'purchasePro').mockImplementation(() => new Promise((resolve) => { release = resolve }))
    const w = mountModal()
    await flushPromises()
    await w.get('[data-testid="upgrade-cta"]').trigger('click')
    await w.get('[data-testid="upgrade-cta"]').trigger('click')
    await w.get('.close-btn').trigger('click')
    expect(store.purchasePro).toHaveBeenCalledTimes(1)
    expect(w.emitted('close')).toBeUndefined()
    release({ status: 'cancelled' })
    await flushPromises()
  })

  it('sperrt den Hintergrund solange offen', async () => {
    const w = mountModal()
    await flushPromises()
    expect(document.body.style.overflow).toBe('hidden')
    await w.setProps({ show: false })
    expect(document.body.style.overflow).toBe('')
  })
})
