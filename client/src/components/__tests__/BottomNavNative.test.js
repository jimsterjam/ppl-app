// @vitest-environment happy-dom
// Native iOS-Tab-Leiste (Jim 24.12.): auf iOS mit Plugin ersetzt sie die Vue-Leiste, sonst bleibt alles wie vorher.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'

const env = vi.hoisted(() => ({ platform: 'ios', calls: {}, listeners: {}, fail: false, failListener: false }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => env.platform },
  registerPlugin: () => new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') throw new Error('"NativeTabBar.then()" is not implemented on ios')
      return async (...args) => {
        ;(env.calls[prop] ||= []).push(args)
        if (env.fail) throw new Error('not implemented')
        if (prop === 'isAvailable') return { available: true }
        if (prop === 'setTabs') return { clearance: 80 }
        if (prop === 'addListener' && env.failListener) throw new Error('listener')
        if (prop === 'addListener') { env.listeners[args[0]] = args[1]; return { remove() {} } }
        return {}
      }
    }
  })
}))
vi.mock('@capacitor/app', () => ({ App: { addListener: async () => ({ remove() {} }) } }))
vi.mock('@/utils/diagnosticsLog', () => ({ logDiagnostic: () => {} }))

import BottomNav from '../BottomNav.vue'
import { makeEnv, ADMIN_UID } from './wodTestHelpers'
import { setActiveDraft } from '@/utils/activeWorkoutDraft'
import { useScrollLock, __resetScrollLockForTests } from '@/composables/useScrollLock'
import { __resetNativeTabBarForTests } from '@/utils/nativeTabBar'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const last = (name) => env.calls[name]?.[env.calls[name].length - 1]?.[0]

async function mountNav(lang = 'de', path = '/stats') {
  const e = makeEnv({ lang })
  const Dummy = { template: '<div />' }
  const history = createMemoryHistory()
  history.replace(path)
  const router = createRouter({
    history,
    routes: ['/dashboard', '/stats', '/exercises', '/faqs', '/settings', '/workouts/:id', '/plans'].map((p) => ({ path: p, component: Dummy }))
  })
  const w = mount(BottomNav, { global: { plugins: [e.pinia, e.i18n, router] } })
  await router.isReady()
  await flushPromises()
  await flushPromises()
  return { w, router }
}

describe('BottomNav: native Tab-Leiste auf iOS', () => {
  beforeEach(() => {
    env.platform = 'ios'
    env.calls = {}
    env.listeners = {}
    env.fail = false
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    __resetScrollLockForTests()
    __resetNativeTabBarForTests()
    document.documentElement.setAttribute('data-theme', 'dark')
    document.body.className = ''
  })
  afterEach(() => { document.body.innerHTML = '' })

  it('iOS mit Plugin: Vue-Leiste ist weg, native Leiste bekommt 5 Tabs (deutsch) mit der aktuellen Seite gewählt', async () => {
    const { w } = await mountNav('de', '/stats')
    expect(w.find('.app-nav').exists()).toBe(false)
    const state = last('setTabs')
    expect(state.tabs.map((t) => t.title)).toEqual(['Home', 'Stats', 'Übungen', 'FAQs', 'Einst.'])
    expect(state.selected).toBe('/stats')
    expect(last('setStyle').dark).toBe(true)
    expect(last('setHidden').hidden).toBe(false)
    w.unmount()
  })

  it('englische Titel', async () => {
    const { w } = await mountNav('en')
    expect(last('setTabs').tabs.map((t) => t.title)).toEqual(['Home', 'Stats', 'Exercises', 'FAQs', 'Settings'])
    w.unmount()
  })

  it('Auswahl in der nativen Leiste navigiert; derselbe Tab tut nichts', async () => {
    const { w, router } = await mountNav('de', '/stats')
    env.listeners.tabSelected({ id: '/settings' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/settings')
    const push = vi.spyOn(router, 'push')
    env.listeners.tabSelected({ id: '/settings' })
    env.listeners.tabSelected({ id: '/gibt-es-nicht' })
    await flushPromises()
    expect(push).not.toHaveBeenCalled()
    w.unmount()
  })

  it('Seitenwechsel von außen (z.B. Wischen) setzt die Auswahl in der nativen Leiste', async () => {
    const { w, router } = await mountNav('de', '/stats')
    await router.push('/exercises')
    await flushPromises()
    expect(last('setTabs').selected).toBe('/exercises')
    w.unmount()
  })

  it('laufendes Workout: Workout-Tab ersetzt FAQ, Auswahl führt zum Workout', async () => {
    setActiveDraft(ADMIN_UID, { _id: 'w1', exercises: [], completed: false })
    const { w, router } = await mountNav('de', '/workouts/w1')
    const state = last('setTabs')
    expect(state.tabs.map((t) => t.id)).toEqual(['/dashboard', '/stats', '/exercises', '/settings', '__workout__'])
    expect(state.tabs[4].title).toBe('Workout')
    expect(state.selected).toBe('__workout__')
    await router.push('/stats')
    await flushPromises()
    env.listeners.tabSelected({ id: '__workout__' })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/workouts/w1')
    w.unmount()
  })

  it('offenes Fenster blendet die native Leiste aus, Schließen blendet sie wieder ein', async () => {
    const { w } = await mountNav()
    const lock = useScrollLock()
    lock.lock()
    await flushPromises()
    expect(last('setHidden').hidden).toBe(true)
    lock.unlock()
    await flushPromises()
    expect(last('setHidden').hidden).toBe(false)
    w.unmount()
  })

  it('Vollbild-Timer (Querformat) blendet die native Leiste aus', async () => {
    const { w } = await mountNav()
    document.body.classList.add('timer-landscape-fullscreen')
    await new Promise((r) => setTimeout(r, 10))
    await flushPromises()
    expect(last('setHidden').hidden).toBe(true)
    document.body.classList.remove('timer-landscape-fullscreen')
    await new Promise((r) => setTimeout(r, 10))
    await flushPromises()
    expect(last('setHidden').hidden).toBe(false)
    w.unmount()
  })

  it('heller Modus der App wird an die Leiste gegeben (unabhängig vom System)', async () => {
    document.documentElement.setAttribute('data-theme', 'light')
    const { w } = await mountNav()
    expect(last('setStyle').dark).toBe(false)
    w.unmount()
  })

  it('Abmelden (Leiste ausgehängt) entfernt die native Leiste; erneutes Einhängen baut sie wieder auf', async () => {
    const first = await mountNav()
    first.w.unmount()
    expect(env.calls.remove).toHaveLength(1)
    env.calls.setTabs = []
    const second = await mountNav()
    expect(env.calls.setTabs.length).toBeGreaterThan(0)
    expect(second.w.find('.app-nav').exists()).toBe(false)
    second.w.unmount()
  })

  it('Gegenprobe Android/Web: Vue-Leiste bleibt, kein Plugin-Aufruf', async () => {
    env.platform = 'android'
    const { w } = await mountNav()
    expect(w.find('.app-nav').exists()).toBe(true)
    expect(w.findAll('.nav-btn')).toHaveLength(5)
    expect(Object.keys(env.calls)).toEqual([])
    w.unmount()
  })

  it('Gegenprobe: Plugin fällt aus -> Vue-Leiste kommt zurück', async () => {
    const { w } = await mountNav()
    expect(w.find('.app-nav').exists()).toBe(false)
    env.fail = true
    document.documentElement.setAttribute('data-theme', 'light')
    await new Promise((r) => setTimeout(r, 10))
    await flushPromises()
    expect(w.find('.app-nav').exists()).toBe(true)
    w.unmount()
  })

  it('Selbst-Review: Stilwechsel sendet die Auswahl nicht erneut (kein Zurückspringen, solange die Seite noch lädt)', async () => {
    const { w } = await mountNav('de', '/stats')
    expect(last('setTabs').selected).toBe('/stats')
    document.documentElement.setAttribute('data-theme', 'light')
    await new Promise((r) => setTimeout(r, 10))
    await flushPromises()
    expect(last('setTabs').selected).toBe(null)
    w.unmount()
  })

  it('Selbst-Review: erst ausblenden, dann anlegen (Leiste nie kurz sichtbar bei offenem Fenster)', async () => {
    useScrollLock().lock()
    const { w } = await mountNav()
    const names = Object.keys(env.calls).filter((n) => n === 'setHidden' || n === 'setTabs')
    expect(names[0]).toBe('setHidden')
    expect(env.calls.setHidden[0][0].hidden).toBe(true)
    w.unmount()
  })

  it('Selbst-Review: schlägt der Listener fehl, wird die native Leiste nicht angelegt', async () => {
    const original = env.fail
    env.failListener = true
    const { w } = await mountNav()
    expect(env.calls.setTabs).toBeUndefined()
    expect(w.find('.app-nav').exists()).toBe(true)
    env.failListener = false
    env.fail = original
    w.unmount()
  })
})
