// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createI18nInstance } from '@/i18n'
import { setActiveUid, __resetUserScopedStorageForTests, readPref } from '@/utils/userScopedStorage'
import { RECAP_STATE_PREF } from '@/config/recap'
import { whatsNewOpen } from '@/utils/overlayGate'

const state = vi.hoisted(() => ({ routeName: 'dashboard', fetchResult: null }))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRoute: () => ({ get name() { return state.routeName } }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/api/recap', () => ({ fetchRecap: vi.fn(async () => state.fetchResult) }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn(async () => 'token') }))

import RecapHost from '../RecapHost.vue'
import RecapBang from '../RecapBang.vue'
import RecapSlideshow from '../RecapSlideshow.vue'
import RecapOverlay from '../RecapOverlay.vue'
import { useAuthStore } from '@/stores/authStore'
import { useRecapStore } from '@/stores/recapStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'

const improvement = { name: 'Bench Press', startKg: 60, endKg: 70, gainKg: 10, reps: 5, points: [{ week: 0, kg: 60 }, { week: 6, kg: 65 }, { week: 12, kg: 70 }] }
const recap3 = (extra = {}) => ({
  version: 1, months: 3, periodStart: '2026-10-02T10:00:00.000Z', periodEnd: '2027-01-02T10:00:00.000Z',
  workouts: 36, activeWeeks: 11, totalWeeks: 13, weekFlags: [1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0], improvement, positive: true, ...extra
})

function setup({ uid = 'u1', premium = true } = {}) {
  const pinia = createPinia(); setActivePinia(pinia)
  setActiveUid(uid)
  const auth = useAuthStore(); auth.user = { uid, emailVerified: true }
  const sub = useSubscriptionStore(); sub.subscription.plan = premium ? 'pro' : 'free'
  return { pinia }
}
const mountIt = (comp, pinia, props = {}) => mount(comp, { props, global: { plugins: [pinia, createI18nInstance()], stubs: { teleport: true } } })

beforeEach(() => {
  localStorage.clear(); __resetUserScopedStorageForTests(); state.routeName = 'dashboard'; whatsNewOpen.value = false
  state.fetchResult = { status: 'ok', data: { recaps: [recap3()], next: { months: 6, dueAt: '2027-04-02T10:00:00.000Z' } } }
})

describe('Rückblick im Dashboard: Overlay und "!"', () => {
  it('Pro: Overlay erscheint beim Betreten, "Später" lässt nur das "!" übrig, Tippen bringt das Overlay zurück (nicht die Diashow)', async () => {
    const { pinia } = setup()
    const w = mountIt(RecapHost, pinia); const bang = mountIt(RecapBang, pinia); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(true)
    expect(w.find('[data-testid="recap-slideshow"]').exists()).toBe(false)
    await w.find('[data-testid="recap-overlay-later"]').trigger('click')
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
    expect(bang.find('[data-testid="recap-bang"]').exists()).toBe(true)
    await bang.find('[data-testid="recap-bang"]').trigger('click'); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(true)
    expect(w.find('[data-testid="recap-slideshow"]').exists()).toBe(false)
  })

  it('"Ansehen" startet die Diashow; bis zur letzten Folie geblättert ist der Rückblick erledigt und das "!" weg', async () => {
    const { pinia } = setup()
    const w = mountIt(RecapHost, pinia); const bang = mountIt(RecapBang, pinia); await flushPromises()
    await w.find('[data-testid="recap-overlay-watch"]').trigger('click')
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
    expect(w.find('[data-testid="recap-slideshow"]').exists()).toBe(true)
    expect(bang.find('[data-testid="recap-bang"]').exists()).toBe(true) // noch nicht bis zum Ende angesehen
    for (let i = 0; i < 3; i++) await w.find('[data-testid="recap-next"]').trigger('click')
    expect(w.find('[data-testid="recap-thumb"]').exists()).toBe(true)
    expect(bang.find('[data-testid="recap-bang"]').exists()).toBe(false)
    await w.find('[data-testid="recap-done"]').trigger('click')
    expect(w.find('[data-testid="recap-slideshow"]').exists()).toBe(false)
    expect(JSON.parse(readPref(RECAP_STATE_PREF, 'u1'))).toEqual({ 3: 'done' })
  })

  it('Gegenannahme: erscheint nach "Später" und Neustart nicht nochmal von selbst', async () => {
    const { pinia } = setup()
    let w = mountIt(RecapHost, pinia); await flushPromises()
    await w.find('[data-testid="recap-overlay-later"]').trigger('click')
    w.unmount()
    ;({ pinia: setup().pinia })
    const fresh = setup().pinia
    w = mountIt(RecapHost, fresh); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
  })

  it('Gegenannahme: Free-Konto sieht weder Overlay noch "!" und lädt nichts', async () => {
    const { pinia } = setup({ premium: false })
    const w = mountIt(RecapHost, pinia); const bang = mountIt(RecapBang, pinia); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
    expect(bang.find('[data-testid="recap-bang"]').exists()).toBe(false)
    expect(useRecapStore().loaded).toBe(false)
  })

  it('Gegenannahme: nicht über der Neuerungen-Seite, danach aber schon', async () => {
    const { pinia } = setup()
    whatsNewOpen.value = true
    const w = mountIt(RecapHost, pinia); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
    whatsNewOpen.value = false; await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(true)
  })

  it('Gegenannahme: nicht mitten in einem laufenden Workout (Entwurf)', async () => {
    const { pinia } = setup()
    const w = mountIt(RecapHost, pinia, { hasDraft: true }); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
    await w.setProps({ hasDraft: false }); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(true)
  })

  it('Gegenannahme: nicht auf anderen Seiten', async () => {
    state.routeName = 'workout'
    const { pinia } = setup()
    const w = mountIt(RecapHost, pinia); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
    expect(readPref(RECAP_STATE_PREF, 'u1')).toBe(null)
  })

  it('Gegenannahme: zweites Konto auf demselben Gerät bekommt das Overlay auch (Zustand gehört zum Konto)', async () => {
    let { pinia } = setup({ uid: 'u1' })
    let w = mountIt(RecapHost, pinia); await flushPromises()
    await w.find('[data-testid="recap-overlay-later"]').trigger('click')
    w.unmount()
    ;({ pinia } = setup({ uid: 'u2' }))
    w = mountIt(RecapHost, pinia); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(true)
    expect(readPref(RECAP_STATE_PREF, 'u1')).toBe('{"3":"pending"}')
  })

  it('Gegenannahme: Serverfehler oder offline = kein Overlay und nichts als angeboten gemerkt', async () => {
    state.fetchResult = { status: 'error' }
    const { pinia } = setup()
    const w = mountIt(RecapHost, pinia); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').exists()).toBe(false)
    expect(readPref(RECAP_STATE_PREF, 'u1')).toBe(null)
  })

  it('mehrere fällige Rückblicke: nur der neueste wird angeboten, der ältere erzeugt kein zweites "!"', async () => {
    state.fetchResult = { status: 'ok', data: { recaps: [recap3(), recap3({ months: 6 })], next: null } }
    const { pinia } = setup()
    const w = mountIt(RecapHost, pinia); await flushPromises()
    expect(w.find('[data-testid="recap-overlay"]').text()).toContain('6')
    expect(JSON.parse(readPref(RECAP_STATE_PREF, 'u1'))).toEqual({ 3: 'done', 6: 'pending' })
  })
})

describe('Diashow', () => {
  const show = (recap, pinia) => mountIt(RecapSlideshow, pinia, { modelValue: true, recap })

  it('Folien mit Zahlen aus den Daten; Daumen nur bei echter Verbesserung', async () => {
    const { pinia } = setup()
    const w = show(recap3(), pinia)
    expect(w.text()).toContain('3')
    await w.find('[data-testid="recap-go"]').trigger('click')
    expect(w.text()).toContain('36')
    expect(w.text()).toContain('11')
    await w.find('[data-testid="recap-next"]').trigger('click')
    expect(w.text()).toContain('Bench Press')
    expect(w.text()).toContain('60')
    expect(w.text()).toContain('70')
    await w.find('[data-testid="recap-next"]').trigger('click')
    expect(w.find('[data-testid="recap-thumb"]').exists()).toBe(true)
  })

  it('Gegenannahme: ohne Verbesserung keine Verbesserungs-Folie und kein Daumen', async () => {
    const { pinia } = setup()
    const w = show(recap3({ improvement: null, positive: false }), pinia)
    await w.find('[data-testid="recap-go"]').trigger('click')
    await w.find('[data-testid="recap-next"]').trigger('click')
    expect(w.text()).not.toContain('Bench Press')
    expect(w.find('[data-testid="recap-thumb"]').exists()).toBe(false)
    expect(w.find('[data-testid="recap-done"]').exists()).toBe(true)
  })

  it('zurück blättern, ✕ schließt (meldet nur "zu", beendet nichts anderes)', async () => {
    const { pinia } = setup()
    const w = show(recap3(), pinia)
    await w.find('[data-testid="recap-go"]').trigger('click')
    await w.find('[data-testid="recap-back"]').trigger('click')
    expect(w.find('[data-testid="recap-go"]').exists()).toBe(true)
    await w.find('[data-testid="recap-close"]').trigger('click')
    expect(w.emitted('update:modelValue')[0]).toEqual([false])
    expect(w.emitted('watched')).toBeUndefined()
  })

  it('Gegenannahme: "angesehen" erst auf der letzten Folie', async () => {
    const { pinia } = setup()
    const w = show(recap3(), pinia)
    await w.find('[data-testid="recap-go"]').trigger('click')
    expect(w.emitted('watched')).toBeUndefined()
    await w.find('[data-testid="recap-next"]').trigger('click')
    await w.find('[data-testid="recap-next"]').trigger('click')
    expect(w.emitted('watched')).toEqual([[3]])
  })

  it('Overlay: "Später" und "Ansehen" melden sich, ohne Rückblick nichts', async () => {
    const { pinia } = setup()
    const w = mountIt(RecapOverlay, pinia, { modelValue: true, recap: recap3() })
    await w.find('[data-testid="recap-overlay-watch"]').trigger('click')
    expect(w.emitted('watch')).toBeTruthy()
    await w.find('[data-testid="recap-overlay-later"]').trigger('click')
    expect(w.emitted('update:modelValue')[0]).toEqual([false])
    const empty = mountIt(RecapOverlay, pinia, { modelValue: true, recap: null })
    expect(empty.find('[data-testid="recap-overlay"]').exists()).toBe(false)
  })
})

describe('Teilen', () => {
  it('Teilen-Knopf nur auf der letzten Folie; Tipp teilt Zahlen und Übungsname, ohne Konto-Daten', async () => {
    const mod = await import('@/utils/recapShare')
    const spy = vi.spyOn(mod, 'shareRecap').mockResolvedValue('shared')
    const { pinia } = setup({ uid: 'geheime-uid' })
    const w = mountIt(RecapSlideshow, pinia, { modelValue: true, recap: recap3() })
    expect(w.find('[data-testid="recap-share"]').exists()).toBe(false)
    await w.find('[data-testid="recap-go"]').trigger('click')
    for (let i = 0; i < 2; i++) await w.find('[data-testid="recap-next"]').trigger('click')
    expect(spy).not.toHaveBeenCalled() // Gegenannahme: nie von selbst
    await w.find('[data-testid="recap-share"]').trigger('click'); await flushPromises()
    expect(spy).toHaveBeenCalledTimes(1)
    const arg = spy.mock.calls[0][0]
    expect(arg.text).toContain('36')
    expect(arg.text).toContain('+10')
    expect(arg.image.gain.name).toContain('Bench Press')
    expect(JSON.stringify(arg)).not.toContain('geheime-uid')
    spy.mockRestore()
  })

  it('Gegenannahme: ohne Steigerung kein Steigerungs-Text im Bild', async () => {
    const mod = await import('@/utils/recapShare')
    const spy = vi.spyOn(mod, 'shareRecap').mockResolvedValue('shared')
    const { pinia } = setup()
    const w = mountIt(RecapSlideshow, pinia, { modelValue: true, recap: recap3({ improvement: null, positive: false }) })
    await w.find('[data-testid="recap-go"]').trigger('click')
    await w.find('[data-testid="recap-next"]').trigger('click')
    await w.find('[data-testid="recap-share"]').trigger('click'); await flushPromises()
    expect(spy.mock.calls[0][0].image.gain).toBe(null)
    expect(spy.mock.calls[0][0].text).not.toContain('+')
    spy.mockRestore()
  })
})
