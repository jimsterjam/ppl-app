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

  it('Im Vorlauf gibt es keinen Stopp-Knopf und kein „Vorzeitig fertig“ (Fund Self-Review)', async () => {
    const { wrapper } = setup(current('up'))
    await wrapper.find('.fm-cta').trigger('click')
    await nextTick()
    expect(wrapper.findAll('.fm-cta')).toHaveLength(0)
  })

  it('Hochzählen: Start zeigt den Vorlauf, danach die Uhr; der Stopp-Knopf meldet die Stoppuhr', async () => {
    vi.useFakeTimers()
    try {
      const { wrapper, focus } = setup(current('up'))
      await wrapper.find('.fm-cta').trigger('click')
      expect(focus.countUp).toBe(true)
      expect(focus.inPrep).toBe(true)
      await nextTick()
      expect(wrapper.find('.fm-ring-time').text()).toBe('10')
      expect(wrapper.find('.fm-kind').exists()).toBe(false) // Art lässt sich während des Satzes nicht ändern
      vi.advanceTimersByTime(10_000 + 75_000)
      await nextTick()
      expect(wrapper.find('.fm-ring-time').text()).toBe('1:15')
      const stop = wrapper.findAll('.fm-cta').find((b) => b.text().includes('Stoppen und speichern'))
      await stop.trigger('click')
      expect(wrapper.emitted('done')[0]).toEqual([{ stopwatch: true }])
    } finally {
      useFocusModeStore().close()
      vi.useRealTimers()
    }
  })

  it('Runter: Zielzeit in Minuten und Sekunden (Standard 20:00), Auswahl sendet die Gesamtsekunden', async () => {
    const { wrapper } = setup(current('down'))
    expect(wrapper.find('.fm-ring-time').text()).toBe('20:00')
    const fields = wrapper.findAll('.fm-target-field')
    expect(fields).toHaveLength(2)
    expect(fields[0].text()).toContain('20')
    expect(fields[1].text()).toContain('0')
    await fields[0].trigger('click')
    wrapper.findComponent({ name: 'NumberPicker' }).vm.$emit('confirm', 30)
    await nextTick()
    expect(wrapper.emitted('set')[0]).toEqual(['durationSeconds', 1800])
  })

  it('60 Minuten gewählt: keine Sekunden mehr, Ergebnis genau 3600 (Copilot-Fund)', async () => {
    const { wrapper } = setup(current('down', { durationSeconds: 3600 }))
    await wrapper.findAll('.fm-target-field')[1].trigger('click')
    expect(wrapper.findComponent({ name: 'NumberPicker' }).props('max')).toBe(0)
    await wrapper.findAll('.fm-target-field')[0].trigger('click')
    wrapper.findComponent({ name: 'NumberPicker' }).vm.$emit('confirm', 60)
    await nextTick()
    expect(wrapper.emitted('set').pop()).toEqual(['durationSeconds', 3600])
  })

  it('Begriffe wie im Dashboard-Timer: Hoch / Runter', () => {
    const { wrapper } = setup(current('up'))
    const labels = wrapper.findAll('.fm-kind-btn').map((b) => b.text())
    expect(labels).toEqual(['Halten', 'Hoch', 'Runter'])
  })

  it('Cardio-Gerät: „Halten“ wird nicht angeboten, nur Stoppuhr hoch/runter', () => {
    const { wrapper } = setup({ ...current('up'), timerKinds: ['up', 'down'] })
    const labels = wrapper.findAll('.fm-kind-btn').map((b) => b.text())
    expect(labels).toHaveLength(2)
    expect(labels.join()).not.toContain('Halten')
  })

  it('Gegenfall: Halten bleibt der bisherige Countdown ohne Stoppuhr-Elemente', () => {
    const { wrapper } = setup(current('hold', { durationSeconds: 60 }))
    expect(wrapper.find('.fm-target').exists()).toBe(false)
    expect(wrapper.find('.fm-ring-time').text()).toBe('1:00')
  })
})
