// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import CoachMarks from '../CoachMarks.vue'
import { createI18nInstance } from '@/i18n'
import { useCoachMarkStore } from '@/stores/coachMarkStore'
import { useFocusModeStore } from '@/stores/focusModeStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'

const marks = [
  { id: 'coach-a', selector: '#a', title: 'A', text: 'a' },
  { id: 'coach-b', selector: '#b', title: 'B', text: 'b' }
]

let pinia
function mountMarks(active = true) {
  return mount(CoachMarks, { props: { marks, active }, global: { plugins: [pinia, createI18nInstance()], stubs: { teleport: true } } })
}

beforeEach(() => {
  vi.useFakeTimers()
  const data = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k)
  })
  pinia = createPinia()
  setActivePinia(pinia)
  document.body.innerHTML = '<div id="a"></div><div id="b"></div>'
  // happy-dom rechnet kein Layout: Größe explizit setzen
  Element.prototype.getBoundingClientRect = () => ({ left: 10, top: 10, width: 100, height: 40, bottom: 50, right: 110 })
  Element.prototype.scrollIntoView = () => {}
  useCoachMarkStore().switchUser('u1')
})
afterEach(() => { vi.useRealTimers() })

describe('CoachMarks', () => {
  it('zeigt eine Blase und merkt sie sofort als gezeigt (auch ohne „Verstanden“)', async () => {
    const w = mountMarks()
    await vi.advanceTimersByTimeAsync(700)
    expect(w.find('.coach-bubble').exists()).toBe(true)
    expect(useCoachMarkStore().isDismissed('coach-a')).toBe(true)
    w.unmount()
    // Screenwechsel und zurück: Blase A kommt nicht erneut, B ist noch offen
    const w2 = mountMarks()
    await vi.advanceTimersByTimeAsync(700)
    expect(w2.find('.coach-title').text()).toBe('B')
    w2.unmount()
  })

  it('Gegenannahme: bei offener Fokus-Großansicht kommt keine Blase, und sie entfällt für die Anmeldung', async () => {
    useFocusModeStore().open()
    const w = mountMarks()
    await vi.advanceTimersByTimeAsync(700)
    expect(w.find('.coach-bubble').exists()).toBe(false)
    expect(useCoachMarkStore().isDismissed('coach-a')).toBe(true)
    expect(useCoachMarkStore().isDismissed('coach-b')).toBe(true)
    useFocusModeStore().close()
    await vi.advanceTimersByTimeAsync(2000)
    expect(w.find('.coach-bubble').exists()).toBe(false)
    w.unmount()
  })

  it('Gegenannahme: Vollbild-Timer der Workouts des Tages sperrt ebenfalls', async () => {
    useWodTimerStore().expanded = true
    const w = mountMarks()
    await vi.advanceTimersByTimeAsync(700)
    expect(w.find('.coach-bubble').exists()).toBe(false)
    w.unmount()
  })

  it('nach Abmelden und Anmelden kommt die Blase wieder', async () => {
    const store = useCoachMarkStore()
    store.dismiss('coach-a')
    store.dismiss('coach-b')
    store.endSession()
    store.switchUser(null)
    store.switchUser('u1')
    const w = mountMarks()
    await vi.advanceTimersByTimeAsync(700)
    expect(w.find('.coach-title').text()).toBe('A')
    w.unmount()
  })

  it('ausgeschaltete Hinweise bleiben aus', async () => {
    useCoachMarkStore().setEnabled(false)
    const w = mountMarks()
    await vi.advanceTimersByTimeAsync(700)
    expect(w.find('.coach-bubble').exists()).toBe(false)
    w.unmount()
  })
})
