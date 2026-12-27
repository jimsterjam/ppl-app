// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { createI18nInstance } from '@/i18n'

const leave = vi.hoisted(() => vi.fn())
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ push: vi.fn(), replace: leave }) }))
vi.mock('@/composables/usePurchaseEnabled', async () => { const { computed } = await import('vue'); return { usePurchaseEnabled: () => computed(() => true) } })
vi.mock('@/composables/useWodAccess', async () => { const { computed } = await import('vue'); return { useWodAccess: () => ({ access: computed(() => 'enabled'), fullAccess: computed(() => false) }) } })
vi.mock('@/composables/useTodayWod', async () => {
  const { WODS } = await import('@/data/wods')
  return { useTodayWod: () => ({ wod: ref(WODS[0]), today: ref(new Date(2026, 11, 27)), timerShown: ref(false) }) }
})
vi.mock('@/components/WodWorkoutPanel.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/HeaderBar.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/UpgradeModal.vue', () => ({ default: { props: ['show'], emits: ['close', 'upgraded'], template: '<div v-if="show" data-testid="upgrade-stub"><button data-testid="stub-close" @click="$emit(\'close\')" /></div>' } }))

import WodTodayView from '../WodTodayView.vue'

describe('Pro-Hinweis auf „Workout des Tages“', () => {
  it('Der Knopf öffnet die Kaufseite, Schließen lässt die Seite stehen (kein Wechsel zum Dashboard)', async () => {
    setActivePinia(createPinia())
    const w = mount(WodTodayView, { global: { plugins: [createI18nInstance()], stubs: { teleport: true } } })
    expect(w.find('[data-testid="wod-today-pro-hint"]').exists()).toBe(true)
    expect(w.find('[data-testid="upgrade-stub"]').exists()).toBe(false)
    await w.find('[data-testid="wod-today-pro-hint-btn"]').trigger('click')
    expect(w.find('[data-testid="upgrade-stub"]').exists()).toBe(true)
    await w.find('[data-testid="stub-close"]').trigger('click')
    expect(w.find('[data-testid="upgrade-stub"]').exists()).toBe(false)
    expect(leave).not.toHaveBeenCalled()
  })
})
