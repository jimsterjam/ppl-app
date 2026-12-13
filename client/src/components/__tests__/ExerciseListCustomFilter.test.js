// @vitest-environment happy-dom
// Absprache Jimmy 11.12.: In der Übungsliste lassen sich die selbst angelegten Übungen gesondert anzeigen.
import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'

const mk = (id, name, extra = {}) => ({ _id: `ex_${id}`, id, name, name_en: name.toLowerCase(), category: 'Push', muscleGroup: 'Brust', equipment: 'Körpergewicht', description: 'd', description_en: 'd', imageUrl: '', thumbnailUrl: '', ...extra })
const CATALOG = [mk('0025', 'Bench Press'), mk('0100', 'Row')]

vi.mock('@/utils/firebaseAuth', () => ({ useFirebaseAuth: () => ({ getIdToken: async () => null, user: { value: null } }), getCurrentUser: () => null, getIdToken: async () => null }))
vi.mock('@/utils/defaultExercisesLoader', () => ({ loadDefaultExercises: async () => CATALOG, getCachedDefaultExercises: () => CATALOG }))

import ExerciseList from '../ExerciseList.vue'
import { createI18nInstance } from '@/i18n'

async function mountList(locale) {
  const i18n = createI18nInstance(); i18n.global.locale.value = locale
  const items = [CATALOG[0], mk('c1', 'My Special Curl', { _isCustom: true }), CATALOG[1]]
  const w = mount(ExerciseList, { props: { showTitle: false, showControls: true, items }, global: { plugins: [createPinia(), i18n] } })
  await flushPromises(); await new Promise((r) => setTimeout(r, 30)); await flushPromises()
  return w
}
const titles = (w) => w.findAll('.exercise-card .title').map((t) => t.text().trim())

describe('ExerciseList: Filter „Nur eigene Übungen“', () => {
  it('zeigt nur eigene Übungen, erneutes Tippen und Zurücksetzen zeigen wieder alle', async () => {
    const w = await mountList('de')
    expect(titles(w)).toHaveLength(3)
    const toggle = w.find('.custom-only-toggle')
    expect(toggle.text()).toBe('Nur meine eigenen Übungen')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    await toggle.trigger('click')
    expect(titles(w)).toEqual(['My Special Curl Eigene Übung'])
    expect(toggle.attributes('aria-pressed')).toBe('true')
    await toggle.trigger('click')
    expect(titles(w)).toHaveLength(3)
    await toggle.trigger('click')
    await w.find('.filter-reset').trigger('click')
    await flushPromises()
    expect(titles(w)).toHaveLength(3)
    expect(w.find('.custom-only-toggle').attributes('aria-pressed')).toBe('false')
    w.unmount()
  })

  it('englischer Text', async () => {
    const w = await mountList('en')
    expect(w.find('.custom-only-toggle').text()).toBe('Only my own exercises')
    w.unmount()
  })
})
