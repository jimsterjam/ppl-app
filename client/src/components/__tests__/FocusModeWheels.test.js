// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18nInstance } from '@/i18n'
import FocusMode from '../FocusMode.vue'
import { useFocusModeStore } from '@/stores/focusModeStore'

function current(mode, row) {
  return { key: '0:0', exIndex: 0, rowIndex: 0, exPos: 1, exCount: 3, name: 'Bench Press', setNumber: 1, setTotal: 3, mode, row, targetText: '8–12' }
}

function setup(cur, lang = 'de', open = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18nInstance()
  i18n.global.locale.value = lang
  if (open) useFocusModeStore().open()
  const wrapper = mount(FocusMode, {
    props: { current: cur },
    global: { plugins: [pinia, i18n], stubs: { teleport: true } }
  })
  return wrapper
}

// Rad "scrollt" im Test: Scroll-Position setzen, Ereignis feuern, Entprellung abwarten (happy-dom rechnet kein Layout, 40 px = Rückfall).
async function scrollWheel(wrapper, selector, index) {
  await new Promise((r) => setTimeout(r, 200)) // Rad hat sich nach dem Einhängen (inkl. Nachziehen) auf den Startwert gestellt
  await nextTick()
  const el = wrapper.find(selector).element
  el.scrollTop = index * 40
  el.dispatchEvent(new Event('scroll'))
  await new Promise((r) => setTimeout(r, 120))
  await nextTick()
}

describe('Großansicht: Drehräder für Kraftsätze', () => {
  beforeEach(() => localStorage.clear())

  it('Kraftsatz zeigt Räder statt Plus/Minus', () => {
    const w = setup(current('weight', { reps: 10, weight: 62.5 }))
    expect(w.find('.fm-wheels').exists()).toBe(true)
    expect(w.findAll('.fm-step-btn')).toHaveLength(0)
    expect(w.find('.fm-w-whole .is-on').text()).toBe('62')
    expect(w.find('.fm-w-dec .is-on').text()).toBe('50')
    expect(w.find('.fm-w-reps .is-on').text()).toBe('10')
  })

  it('Gegenfall: Zeitübung (Zeit halten) ohne Räder; Wdh. in fester Zeit nur mit Wdh.-Rad', () => {
    const time = setup(current('time', { durationSeconds: 60 }))
    expect(time.find('.fm-wheels').exists()).toBe(false)
    const repsTime = setup(current('repsTime', { reps: 12, durationSeconds: 60 }))
    expect(repsTime.find('.fm-wheels').exists()).toBe(false)
    expect(repsTime.find('.sets-wheels .sw-reps').exists()).toBe(true) // nur Wdh.-Rad, kein Gewicht
    expect(repsTime.find('.sw-whole').exists()).toBe(false)
    expect(repsTime.findAll('.fm-step-btn')).toHaveLength(0)
  })

  it('Wischen sendet ganze kg, Nachkomma und Wdh. – mit dem jeweils anderen Wert unverändert', async () => {
    const w = setup(current('weight', { reps: 10, weight: 62.5 }))
    await scrollWheel(w, '.fm-w-whole', 80)
    await scrollWheel(w, '.fm-w-dec', 1)
    await scrollWheel(w, '.fm-w-reps', 11) // Index 11 = 12 Wdh.
    const sets = w.emitted('set')
    expect(sets).toContainEqual(['weight', 80.5])
    expect(sets).toContainEqual(['weight', 62.25])
    expect(sets).toContainEqual(['reps', 12])
  })

  it('sendet nichts, solange niemand das Rad bewegt (Gewicht auf dem Raster)', async () => {
    const w = setup(current('weight', { reps: 10, weight: 62.5 }))
    await new Promise((r) => setTimeout(r, 150))
    expect(w.emitted('set')).toBeUndefined()
  })

  it('leeres Wdh.-Feld wird auf das Ziel gesetzt, damit die angezeigte Zahl gespeichert ist', () => {
    const w = setup(current('weight', { reps: '', weight: 20 }))
    expect(w.emitted('adjust')).toContainEqual(['reps', 1])
    const filled = setup(current('weight', { reps: 8, weight: 20 }))
    expect(filled.emitted('adjust')).toBeUndefined()
  })

  it('Rad, das neben der Zeile stehen bleibt (gleicher Wert, falscher Versatz), wird auf die Zeile gezogen', async () => {
    const w = setup(current('weight', { reps: 10, weight: 39 }))
    await new Promise((r) => setTimeout(r, 200))
    const el = w.find('.fm-w-whole').element
    el.scrollTop = 39 * 40 - 12 // Wert unter dem Band bleibt 39, sitzt aber 12 px zu hoch
    el.dispatchEvent(new Event('scroll'))
    await new Promise((r) => setTimeout(r, 140))
    expect(el.scrollTop).toBe(39 * 40)
    expect(w.emitted('set')).toBeUndefined() // Ausrichten ändert keinen gespeicherten Wert
  })

  it('Zeilen mit Bruchhöhe (Zoom): Ausrichten rechnet mit dem echten Zeilenabstand, nicht mit 40 px', async () => {
    const w = setup(current('weight', { reps: 10, weight: 39 }))
    await new Promise((r) => setTimeout(r, 200))
    const el = w.find('.fm-w-whole').element
    el.querySelectorAll('.sw-item').forEach((item, i) => Object.defineProperty(item, 'offsetTop', { configurable: true, get: () => 80 + i * 40.5 }))
    el.scrollTop = 39 * 40.5 - 12
    el.dispatchEvent(new Event('scroll'))
    await new Promise((r) => setTimeout(r, 200))
    expect(el.scrollTop).toBeCloseTo(39 * 40.5, 1)
  })

  it('Gegenfall: bei geschlossener Großansicht wird nichts vorbelegt oder gespeichert', () => {
    const w = setup(current('weight', { reps: '', weight: 62.3 }), 'de', false)
    expect(w.emitted('adjust')).toBeUndefined()
    expect(w.emitted('set')).toBeUndefined()
  })

  it('Nachkommawerte zwischen den 0,25-Schritten werden beim Öffnen nie verändert', async () => {
    const w = setup(current('weight', { reps: 10, weight: 62.3 }))
    await new Promise((r) => setTimeout(r, 200))
    expect(w.emitted('set')).toBeUndefined()
    expect(w.find('.fm-w-dec .is-on').text()).toBe('25') // Anzeige: nächster Schritt, gespeichert bleibt 62,3
  })

  it('Nur Wdh. drehen lässt das Gewicht (62,3) unangetastet; ganze kg drehen behält den genauen Rest', async () => {
    const w = setup(current('weight', { reps: 10, weight: 62.3 }))
    await scrollWheel(w, '.fm-w-reps', 11)
    expect(w.emitted('set').every(([f]) => f === 'reps')).toBe(true)
    await scrollWheel(w, '.fm-w-whole', 70)
    expect(w.emitted('set')).toContainEqual(['weight', 70.3]) // Nachkomma ,3 bleibt exakt erhalten (nicht ,25)
  })

  it('Beschriftung Englisch: Punkt als Trenner', () => {
    const w = setup(current('weight', { reps: 10, weight: 62.5 }), 'en')
    expect(w.find('.fm-wsep').text()).toBe('.')
    expect(w.find('.fm-wheels-labels').text()).toContain('Weight (kg)')
  })
})
