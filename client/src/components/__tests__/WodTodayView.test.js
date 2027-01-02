// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/components/HeaderBar.vue', () => ({ default: { props: ['title'], template: '<header class="header-stub">{{ title }}</header>' } }))

import WodTodayView from '../../views/WodTodayView.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { FREE_WOD_IDS, getWodById } from '@/data/wods'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { wodForDate } from '@/utils/wodDaily'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const tid = (w, id) => w.find(`[data-testid="${id}"]`)
let timer

describe('Seite „Workout des Tages“', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('irgendein-konto')
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodLog.mockReset().mockImplementation(async (_t, log) => ({ status: 'ok', data: log }))
  })
  afterEach(() => { timer?.clearMemory(); document.body.innerHTML = '' })

  async function open() {
    const env = makeEnv({ uid: 'irgendein-konto' })
    timer = useWodTimerStore()
    timer.clear()
    const w = mount(WodTodayView, mountOptions(env))
    await flushPromises()
    return { env, w }
  }

  it('zeigt das Workout von heute mit Warm-up, Timer, Aufgabe und Ergebnis, ohne Fenster und ohne „Anderes vorschlagen“', async () => {
    const { env, w } = await open()
    const wod = wodForDate(new Date(), FREE_WOD_IDS.map(getWodById))
    expect(w.text()).toContain(env.i18n.global.t(`wod.items.${wod.key}.name`))
    expect(tid(w, 'wod-warmup').exists()).toBe(true)
    expect(w.find('.wod-modal').exists()).toBe(false)
    expect(tid(w, 'wod-skip').exists()).toBe(false)
    expect(tid(w, 'wod-pick').exists()).toBe(true)
  })

  it('„Anderes Workout auswählen“ führt zur Liste', async () => {
    const { env, w } = await open()
    await tid(w, 'wod-pick').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-list')
  })

  it('zeigt die Auswahl für heute mit Rückweg zum Vorschlag; Gegenfall: ohne Auswahl kein Hinweis', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro' // nur Pro hat mehr als ein Workout zur Auswahl
    timer = useWodTimerStore()
    timer.clear()
    const w = mount(WodTodayView, mountOptions(env))
    await flushPromises()
    expect(tid(w, 'wod-picked').exists()).toBe(false)
    const suggestedId = tid(w, 'wod-today-name').text()
    // Der Vorschlag wechselt täglich und kann selbst wod-01 sein (CI-Fehler 02.01.): ein Pro-Workout wählen, das NICHT der Vorschlag ist.
    const nameOf = (wod) => env.i18n.global.t(`wod.items.${wod.key}.name`)
    const picked = ['wod-01', 'wod-02', 'wod-03'].map(getWodById).find((wod) => nameOf(wod) !== suggestedId)
    expect(picked).toBeTruthy()
    expect(FREE_WOD_IDS).not.toContain(picked.id)
    useWodTodayStore().pick(picked.id)
    await flushPromises()
    expect(w.text()).toContain(env.i18n.global.t(`wod.items.${picked.key}.name`))
    expect(tid(w, 'wod-picked').exists()).toBe(true)
    await tid(w, 'wod-pick-back').trigger('click')
    await flushPromises()
    expect(tid(w, 'wod-picked').exists()).toBe(false)
  })

  it('Gegenfall: eine Auswahl, die das Konto nicht nutzen darf (Free, Pro-Workout), gilt nicht', async () => {
    const { env, w } = await open()
    const proId = 'wod-01'
    expect(FREE_WOD_IDS).not.toContain(proId)
    useWodTodayStore().pick(proId)
    await flushPromises()
    const suggested = wodForDate(new Date(), FREE_WOD_IDS.map(getWodById))
    expect(tid(w, 'wod-today-name').text()).toBe(env.i18n.global.t(`wod.items.${suggested.key}.name`))
    expect(tid(w, 'wod-picked').exists()).toBe(false)
  })

  it('Pro darf jedes Workout für heute wählen', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    timer = useWodTimerStore()
    timer.clear()
    useWodTodayStore().pick('wod-01')
    const w = mount(WodTodayView, mountOptions(env))
    await flushPromises()
    expect(w.text()).toContain(env.i18n.global.t(`wod.items.${getWodById('wod-01').key}.name`))
  })

  it('Gegenfall: Timer läuft, dann ist die Auswahl gesperrt und das Workout des Timers bleibt', async () => {
    const { w } = await open()
    timer.start(FREE_WOD_IDS[0], 600)
    await flushPromises()
    expect(tid(w, 'wod-pick').attributes('disabled')).toBeDefined()
    expect(tid(w, 'wod-pick-blocked').exists()).toBe(true)
  })

  async function saveFreeWod(w, env) {
    await env.router.push('/wods/today').catch(() => {})
    await tid(w, 'wod-note').setValue('lief gut')
    await tid(w, 'wod-today-save').trigger('click')
    await flushPromises()
  }

  it('Speichern (Free, freies Workout): legt den Eintrag an, zeigt zuerst den Pro-Hinweis, „Später“ führt zum Dashboard', async () => {
    const { env, w } = await open()
    await saveFreeWod(w, env)
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
    expect(api.saveWodLog.mock.calls[0][1].note).toBe('lief gut')
    // Hinweis nach dem Workout, Seite bleibt stehen
    const modal = w.find('.wod-after-free-modal')
    expect(modal.exists()).toBe(true)
    expect(modal.text()).toContain('Das war 1 von 30 Workouts')
    expect(modal.text()).toContain('29 weitere Workouts')
    expect(env.router.currentRoute.value.name).not.toBe('dashboard')
    await modal.find('.btn.secondary').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('dashboard')
  })

  it('Gegenfall: Pro-Konto bekommt keinen Hinweis und kommt direkt zum Dashboard', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    timer = useWodTimerStore()
    timer.clear()
    const w = mount(WodTodayView, mountOptions(env))
    await flushPromises()
    await saveFreeWod(w, env)
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
    expect(w.find('.wod-after-free-modal').exists()).toBe(false)
    expect(env.router.currentRoute.value.name).toBe('dashboard')
  })

  it('Gegenfall: der Hinweis erscheint nicht beim Öffnen der Seite, nur nach dem Speichern', async () => {
    const { w } = await open()
    expect(w.find('.wod-after-free-modal').exists()).toBe(false)
  })

  it('Gegenfall: ohne Freischaltung (nicht angemeldet) geht es zurück zum Dashboard', async () => {
    const env = makeEnv({ uid: null })
    setActiveUid('')
    await env.router.push('/wods')
    mount(WodTodayView, mountOptions(env))
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('dashboard')
  })
})
