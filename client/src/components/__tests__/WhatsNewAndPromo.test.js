// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createI18nInstance } from '@/i18n'
import { setActiveUid, __resetUserScopedStorageForTests, readPref } from '@/utils/userScopedStorage'
import { WHATS_NEW_ID, WHATS_NEW_PREF } from '@/config/whatsNew'

const state = vi.hoisted(() => ({ routeName: 'dashboard', visible: true, premium: false }))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRoute: () => ({ get name() { return state.routeName } }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/composables/usePurchaseEnabled', async () => {
  const { computed } = await import('vue')
  return { usePurchaseEnabled: () => computed(() => state.visible) }
})
vi.mock('@/utils/purchases', () => ({ purchases: { isAvailable: () => false, loadPackages: vi.fn() } }))
vi.mock('@/components/UpgradeModal.vue', () => ({ default: { props: ['show'], template: '<div v-if="show" data-testid="upgrade-stub" />' } }))

import WhatsNewModal from '../WhatsNewModal.vue'
import ProPromoRow from '../ProPromoRow.vue'
import { useAuthStore } from '@/stores/authStore'
import { useOnboardingStore } from '@/stores/onboardingStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'

let counter = 0
function setup({ uid = 'u1', completed = true, premium = false, known = true, fresh = true } = {}) {
  const pinia = createPinia(); setActivePinia(pinia)
  setActiveUid(uid)
  const auth = useAuthStore(); auth.user = { uid, emailVerified: true }
  vi.spyOn(auth, 'isAuthenticated', 'get').mockReturnValue(true)
  const onboarding = useOnboardingStore(); onboarding.statusReady = true; onboarding.statusKnown = known; onboarding.completed = completed
  const sub = useSubscriptionStore(); sub.subscription.plan = premium ? 'pro' : 'free'
  vi.spyOn(sub, 'serverConfirmationCount').mockImplementation(() => counter)
  vi.spyOn(sub, 'checkSubscription').mockImplementation(() => { if (fresh) counter += 1; return fresh ? Promise.resolve(sub.subscription) : Promise.resolve(sub.subscription) })
  return { pinia, auth, onboarding, sub }
}
const mountIt = (comp, pinia) => mount(comp, { global: { plugins: [pinia, createI18nInstance()], stubs: { teleport: true } } })

beforeEach(() => { localStorage.clear(); __resetUserScopedStorageForTests(); state.routeName = 'dashboard'; state.visible = true })

describe('Neuerungen-Seite', () => {
  it('erscheint einmal für ein Free-Konto, mit Pro-Block, und merkt sich das pro Konto', async () => {
    const { pinia } = setup()
    const w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
    // Seite 1: nur Neuerungen, kein Schließen-Kreuz, unten „Weiter“; Pro erst auf Seite 2
    expect(w.find('[data-testid="whats-new-pro"]').exists()).toBe(false)
    expect(w.find('[data-testid="whats-new-close"]').exists()).toBe(false)
    await w.find('[data-testid="whats-new-next"]').trigger('click')
    expect(w.find('[data-testid="whats-new-pro"]').exists()).toBe(true)
    await w.find('[data-testid="whats-new-later"]').trigger('click')
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    expect(readPref(WHATS_NEW_PREF, 'u1')).toBe(WHATS_NEW_ID)
    w.unmount()
    const w2 = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w2.find('[data-testid="whats-new"]').exists()).toBe(false)
  })
  it('Gegenannahme: zweites Konto auf demselben Gerät sieht sie nochmal', async () => {
    let { pinia } = setup({ uid: 'u1' })
    mountIt(WhatsNewModal, pinia); await flushPromises()
    ;({ pinia } = setup({ uid: 'u2' }))
    const w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
  })
  it('Konto mit Pro: Neuerungen ohne Pro-Block', async () => {
    const { pinia } = setup({ premium: true })
    const w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
    expect(w.find('[data-testid="whats-new-pro"]').exists()).toBe(false)
    expect(w.find('[data-testid="whats-new-next"]').exists()).toBe(false)
    expect(w.find('[data-testid="whats-new-done"]').exists()).toBe(true)
  })
  it('Gegenannahme: nicht mitten im Workout und nicht im Einführungsflow', async () => {
    state.routeName = 'workout'
    let { pinia } = setup()
    let w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    expect(readPref(WHATS_NEW_PREF, 'u1')).toBe(null)
    state.routeName = 'dashboard'
    ;({ pinia } = setup({ uid: 'u3', completed: false }))
    w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    expect(readPref(WHATS_NEW_PREF, 'u3')).toBe(WHATS_NEW_ID)
  })
  it('Gegenannahme: Netzwerkfehler beim Onboarding-Status (Standardwert) markiert nichts als gesehen', async () => {
    const { pinia } = setup({ completed: false, known: false })
    const w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
    expect(readPref(WHATS_NEW_PREF, 'u1')).toBe(null)
  })
  it('Gegenannahme: Abo-Status nicht aktuell (Zeitüberschreitung): keine Pro-Seite für einen womöglich zahlenden Nutzer', async () => {
    vi.useFakeTimers()
    try {
      const { pinia } = setup({ fresh: false })
      const w = mountIt(WhatsNewModal, pinia)
      await vi.advanceTimersByTimeAsync(3500); await flushPromises()
      expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
      expect(w.find('[data-testid="whats-new-next"]').exists()).toBe(false)
      expect(w.find('[data-testid="whats-new-done"]').exists()).toBe(true)
    } finally { vi.useRealTimers() }
  })
  it('Gegenannahme: Fenster schließt, wenn die App währenddessen vom Dashboard weg navigiert (kein Fenster mitten im Workout)', async () => {
    const { pinia } = setup()
    const w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
    state.routeName = 'workout'
    // useRoute ist hier ein einfacher Getter; ein Auslöser der Beobachter ist nötig
    useOnboardingStore().completed = false; useOnboardingStore().completed = true
    await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(false)
  })
  it('ohne sichtbaren Kauf: nur Neuerungen', async () => {
    state.visible = false
    const { pinia } = setup()
    const w = mountIt(WhatsNewModal, pinia); await flushPromises()
    expect(w.find('[data-testid="whats-new"]').exists()).toBe(true)
    expect(w.find('[data-testid="whats-new-pro"]').exists()).toBe(false)
  })
})

describe('Pro-Zeile im Dashboard', () => {
  it('zeigt sich für Free, lässt sich schließen und bleibt pro Konto weg', async () => {
    const { pinia } = setup()
    const w = mountIt(ProPromoRow, pinia)
    expect(w.find('[data-testid="pro-promo"]').exists()).toBe(true)
    await w.find('[data-testid="pro-promo-close"]').trigger('click')
    expect(w.find('[data-testid="pro-promo"]').exists()).toBe(false)
    expect(mountIt(ProPromoRow, pinia).find('[data-testid="pro-promo"]').exists()).toBe(false)
    const other = setup({ uid: 'u2' })
    expect(mountIt(ProPromoRow, other.pinia).find('[data-testid="pro-promo"]').exists()).toBe(true)
  })
  it('Gegenannahme: nicht mit Pro und nicht ohne sichtbaren Kauf', () => {
    const a = setup({ premium: true })
    expect(mountIt(ProPromoRow, a.pinia).find('[data-testid="pro-promo"]').exists()).toBe(false)
    state.visible = false
    const b = setup()
    expect(mountIt(ProPromoRow, b.pinia).find('[data-testid="pro-promo"]').exists()).toBe(false)
  })
})
