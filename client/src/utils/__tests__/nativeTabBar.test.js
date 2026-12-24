// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'

// Plugin NativeTabBar (NativeTabBarPlugin.swift) wie auf iOS: ein Proxy, der beim Abruf von `.then` wirft
// (siehe capacitorPluginThenable.test.js). Die Brücke darf das Plugin nie als Promise-Ergebnis weiterreichen.
const env = vi.hoisted(() => ({ platform: 'ios', calls: {}, impl: {}, listeners: {} }))
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => env.platform },
  registerPlugin: () => new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') throw new Error('"NativeTabBar.then()" is not implemented on ios')
      return (...args) => {
        ;(env.calls[prop] ||= []).push(args)
        const fn = env.impl[prop]
        if (!fn) return Promise.reject(new Error(`"NativeTabBar.${String(prop)}()" is not implemented on ios`))
        return fn(...args)
      }
    }
  })
}))
vi.mock('@/utils/diagnosticsLog', () => ({ logDiagnostic: () => {} }))

async function fresh() {
  vi.resetModules()
  return import('../nativeTabBar.js')
}

const ITEMS = [
  { key: '/dashboard', label: 'Home' },
  { key: '/stats', label: 'Stats' },
  { key: '/exercises', label: 'Übungen' },
  { key: '/faqs', label: 'FAQs' },
  { key: '/settings', label: 'Einst.' }
]

describe('nativeTabBar: Brücke zur echten iOS-Tab-Leiste', () => {
  beforeEach(() => {
    env.platform = 'ios'
    env.calls = {}
    env.listeners = {}
    env.impl = {
      isAvailable: async () => ({ available: true }),
      setTabs: async () => ({ clearance: 83.4 }),
      setSelected: async () => ({}),
      setHidden: async () => ({}),
      setStyle: async () => ({}),
      remove: async () => ({}),
      addListener: async (name, cb) => {
        env.listeners[name] = cb
        return { remove: () => {} }
      }
    }
    document.documentElement.style.removeProperty('--native-tab-bar-clearance')
  })

  it('iOS mit Plugin: bereit nach der Prüfung, setzt Tabs und die Höhe als CSS-Variable', async () => {
    const m = await fresh()
    expect(m.nativeTabBarReady.value).toBe(false)
    expect(await m.probeNativeTabBar()).toBe(true)
    m.nativeTabBarReady.value = true
    const state = m.buildNativeTabsState(ITEMS, '/stats')
    await m.setNativeTabBarTabs(state)
    expect(env.calls.setTabs[0][0].selected).toBe('/stats')
    expect(env.calls.setTabs[0][0].tabs).toHaveLength(5)
    expect(document.documentElement.style.getPropertyValue('--native-tab-bar-clearance')).toBe('83px')
  })

  it('Gegenprobe: Browser/Android -> nie bereit, kein einziger Plugin-Aufruf', async () => {
    env.platform = 'android'
    const m = await fresh()
    expect(await m.probeNativeTabBar()).toBe(false)
    await m.setNativeTabBarTabs(m.buildNativeTabsState(ITEMS, '/stats'))
    await m.setNativeTabBarHidden(true)
    await m.setNativeTabBarStyle({ dark: true })
    expect(Object.keys(env.calls)).toEqual([])
    expect(m.nativeTabBarReady.value).toBe(false)
  })

  it('Gegenprobe: alter Build ohne Plugin (Aufruf lehnt ab) -> Vue-Leiste bleibt', async () => {
    env.impl = {}
    const m = await fresh()
    expect(await m.probeNativeTabBar()).toBe(false)
    expect(m.nativeTabBarReady.value).toBe(false)
  })

  it('Fehler beim Setzen -> zurück auf die Vue-Leiste, Leiste wird entfernt, kein erneuter Versuch', async () => {
    env.impl.setTabs = async () => { throw new Error('boom') }
    const m = await fresh()
    await m.probeNativeTabBar()
    m.nativeTabBarReady.value = true
    await m.setNativeTabBarTabs(m.buildNativeTabsState(ITEMS, '/stats'))
    expect(m.nativeTabBarReady.value).toBe(false)
    expect(env.calls.remove).toHaveLength(1)
    expect(await m.probeNativeTabBar()).toBe(false)
  })

  it('Auswahl in der nativen Leiste geht an die zuletzt angemeldete Instanz', async () => {
    const m = await fresh()
    await m.probeNativeTabBar()
    m.nativeTabBarReady.value = true
    const first = vi.fn()
    const second = vi.fn()
    m.registerNativeTabBarConsumer(first)
    const unregisterSecond = m.registerNativeTabBarConsumer(second)
    await m.setNativeTabBarTabs(m.buildNativeTabsState(ITEMS, '/stats'))
    env.listeners.tabSelected({ id: '/settings' })
    expect(second).toHaveBeenCalledWith('/settings')
    expect(first).not.toHaveBeenCalled()
    unregisterSecond()
    env.listeners.tabSelected({ id: '/stats' })
    expect(first).toHaveBeenCalledWith('/stats')
  })

  it('Leiste wird erst entfernt, wenn die letzte Instanz weg ist (Builder-Seite hat zwei)', async () => {
    const m = await fresh()
    await m.probeNativeTabBar()
    const a = m.registerNativeTabBarConsumer(() => {})
    const b = m.registerNativeTabBarConsumer(() => {})
    b()
    expect(env.calls.remove).toBeUndefined()
    a()
    expect(env.calls.remove).toHaveLength(1)
  })

  it('Höhe 0 / ungültig entfernt die CSS-Variable wieder', async () => {
    const m = await fresh()
    await m.probeNativeTabBar()
    m.nativeTabBarReady.value = true
    await m.setNativeTabBarTabs(m.buildNativeTabsState(ITEMS, '/stats'))
    expect(document.documentElement.style.getPropertyValue('--native-tab-bar-clearance')).toBe('83px')
    env.impl.setTabs = async () => ({ clearance: 0 })
    await m.setNativeTabBarTabs(m.buildNativeTabsState(ITEMS, '/stats'))
    expect(document.documentElement.style.getPropertyValue('--native-tab-bar-clearance')).toBe('')
  })

  describe('buildNativeTabsState', () => {
    it('ordnet SF-Symbole zu, auch für den Workout-Tab', async () => {
      const m = await fresh()
      const state = m.buildNativeTabsState(
        [...ITEMS.filter((i) => i.key !== '/faqs'), { key: '__workout__', label: 'Workout' }],
        '__workout__'
      )
      expect(state.tabs.map((t) => t.symbol)).toEqual(['house', 'chart.bar', 'dumbbell', 'gearshape', 'timer'])
      expect(state.selected).toBe('__workout__')
      // nur der Workout-Tab ist fest grün (läuft gerade), die anderen folgen der Leistenfarbe
      expect(state.tabs.map((t) => t.color)).toEqual([undefined, undefined, undefined, undefined, '#34C759'])
    })

    it('Gegenfall: Auswahl nicht in der Liste (z.B. FAQ während eines Workouts) -> erster Tab statt ins Leere', async () => {
      const m = await fresh()
      const state = m.buildNativeTabsState(ITEMS.filter((i) => i.key !== '/faqs'), '/faqs')
      expect(state.selected).toBe('/dashboard')
    })

    it('unbekannter Schlüssel bekommt ein Ersatz-Symbol statt zu fehlen', async () => {
      const m = await fresh()
      expect(m.buildNativeTabsState([{ key: '/neu', label: 'Neu' }], '/neu').tabs[0].symbol).toBe('circle')
    })
  })

  describe('shouldHideNativeTabBar', () => {
    it('versteckt bei offenem Fenster oder Vollbild-Timer, sonst nicht', async () => {
      const m = await fresh()
      expect(m.shouldHideNativeTabBar({ scrollLocked: true, landscapeFullscreen: false })).toBe(true)
      expect(m.shouldHideNativeTabBar({ scrollLocked: false, landscapeFullscreen: true })).toBe(true)
      expect(m.shouldHideNativeTabBar({ scrollLocked: false, landscapeFullscreen: false })).toBe(false)
      expect(m.shouldHideNativeTabBar({})).toBe(false)
    })
  })
})
