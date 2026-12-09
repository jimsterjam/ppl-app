// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18nInstance } from '@/i18n'
import WodStartBlockedNotice from '../WodStartBlockedNotice.vue'
import { useToastStore } from '@/stores/toastStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'

function setup(lang = 'de') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18nInstance()
  i18n.global.locale.value = lang
  mount(WodStartBlockedNotice, { global: { plugins: [pinia, i18n] } })
  return { toast: useToastStore(), timer: useWodTimerStore() }
}

describe('Hinweis: Workout des Tages läuft noch', () => {
  beforeEach(() => localStorage.clear())

  it('zeigt bei jedem blockierten Start den Hinweis (DE)', async () => {
    const { toast, timer } = setup()
    expect(toast.messages).toHaveLength(0) // Gegenfall: ohne Auslöser kein Hinweis
    timer.startBlockedTick += 1
    await nextTick()
    expect(toast.messages).toHaveLength(1)
    expect(toast.messages[0]).toMatchObject({ type: 'warning', text: 'Dein Workout des Tages läuft noch. Beende es zuerst, dann kannst du ein Workout starten.' })
    timer.startBlockedTick += 1
    await nextTick()
    expect(toast.messages).toHaveLength(2)
  })

  it('Englisch', async () => {
    const { toast, timer } = setup('en')
    timer.startBlockedTick += 1
    await nextTick()
    expect(toast.messages[0].text).toBe('Your workout of the day is still running. Finish it first, then you can start a workout.')
  })
})
