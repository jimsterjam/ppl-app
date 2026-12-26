// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18nInstance } from '@/i18n'
import FocusMode from '../FocusMode.vue'
import { useFocusModeStore } from '@/stores/focusModeStore'

function current(timerKind, row = { durationSeconds: null }) {
  return { key: '0:0', exIndex: 0, rowIndex: 0, exPos: 1, exCount: 1, name: 'Stationary Bike', setNumber: 1, setTotal: 1, mode: 'time', timerKind, row, targetText: '' }
}

function setup(cur) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18nInstance()
  i18n.global.locale.value = 'de'
  const focus = useFocusModeStore()
  focus.open()
  const wrapper = mount(FocusMode, { props: { current: cur }, global: { plugins: [pinia, i18n], stubs: { teleport: true } } })
  return { wrapper, focus }
}

describe('Großansicht: Stoppuhr bei Zeit-Übungen', () => {
  beforeEach(() => localStorage.clear())

  it('Auswahl Halten / Stoppuhr hoch / runter ist vor dem Start da und sendet die Wahl', async () => {
    const { wrapper } = setup(current('up'))
    const buttons = wrapper.findAll('.fm-kind-btn')
    expect(buttons).toHaveLength(3)
    expect(buttons[1].classes()).toContain('on')
    await buttons[2].trigger('click')
    expect(wrapper.emitted('kind')[0]).toEqual(['down'])
  })

  it('Hochzählen: Start zeigt keinen Vorlauf und der Stopp-Knopf meldet die Stoppuhr', async () => {
    const { wrapper, focus } = setup(current('up'))
    await wrapper.find('.fm-cta').trigger('click')
    expect(focus.countUp).toBe(true)
    expect(focus.inPrep).toBe(false)
    await nextTick()
    expect(wrapper.find('.fm-kind').exists()).toBe(false) // Art lässt sich während des Satzes nicht ändern
    const stop = wrapper.findAll('.fm-cta').find((b) => b.text().includes('Stoppen und speichern'))
    await stop.trigger('click')
    expect(wrapper.emitted('done')[0]).toEqual([{ stopwatch: true, includeOvertime: true }])
  })

  it('Herunterzählen: Zielzeit-Auswahl sendet die Sekunden, Standard sind 20 Minuten', async () => {
    const { wrapper } = setup(current('down'))
    expect(wrapper.find('.fm-ring-time').text()).toBe('20:00')
    await wrapper.findAll('.fm-chip-btn')[2].trigger('click')
    expect(wrapper.emitted('set')[0]).toEqual(['durationSeconds', 1800])
  })

  it('Zusatzzeit wird nur auf Wunsch mitgespeichert: zwei getrennte Knöpfe', async () => {
    vi.useFakeTimers()
    try {
      const { wrapper, focus } = setup(current('down', { durationSeconds: 60 }))
      focus.startStopwatch('0:0', 60)
      // Vor dem Ziel: nur ein Stopp-Knopf
      vi.advanceTimersByTime(30_000)
      await nextTick()
      expect(wrapper.findAll('.fm-cta').filter((b) => b.text().includes('Zielzeit'))).toHaveLength(0)
      vi.advanceTimersByTime(65_000) // 95 s: 35 s Zusatzzeit
      await nextTick()
      expect(wrapper.find('.fm-ring-time').text()).toBe('+0:35')
      const ctas = wrapper.findAll('.fm-cta')
      const withExtra = ctas.find((b) => b.text().includes('inklusive Zusatzzeit (1:35)'))
      const targetOnly = ctas.find((b) => b.text().includes('Nur die Zielzeit speichern (1:00)'))
      expect(withExtra).toBeTruthy()
      expect(targetOnly).toBeTruthy()
      await targetOnly.trigger('click')
      expect(wrapper.emitted('done')[0]).toEqual([{ stopwatch: true, includeOvertime: false }])
    } finally {
      useFocusModeStore().close()
      vi.useRealTimers()
    }
  })

  it('Cardio-Gerät: „Halten“ wird nicht angeboten, nur Stoppuhr hoch/runter', () => {
    const { wrapper } = setup({ ...current('up'), timerKinds: ['up', 'down'] })
    const labels = wrapper.findAll('.fm-kind-btn').map((b) => b.text())
    expect(labels).toHaveLength(2)
    expect(labels.join()).not.toContain('Halten')
  })

  it('Gegenfall: Halten bleibt der bisherige Countdown ohne Stoppuhr-Elemente', () => {
    const { wrapper } = setup(current('hold', { durationSeconds: 60 }))
    expect(wrapper.find('.fm-chip-btn').exists()).toBe(false)
    expect(wrapper.find('.fm-ring-time').text()).toBe('1:00')
  })
})
