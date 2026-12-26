// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18nInstance } from '@/i18n'
import WeekStrip from '../WeekStrip.vue'

// Mittwoch, 29.10.2025 (Woche: Mo 27.10. bis So 02.11.)
const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).toISOString()

function mountStrip(props) {
  return mount(WeekStrip, { props: { caption: '2 von 4 Trainings', ...props }, global: { plugins: [createI18nInstance()] } })
}

describe('WeekStrip: Strichliste der Woche', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2025, 9, 29, 12, 0, 0)) })
  afterEach(() => vi.useRealTimers())

  it('ein Strich je Trainingstag dieser Woche; Entwürfe und andere Wochen zählen nicht', () => {
    const workouts = [
      { date: at(2025, 10, 27) },
      { date: at(2025, 10, 29) },
      { date: at(2025, 10, 28), isDraft: true },
      { date: at(2025, 10, 20) }
    ]
    const w = mountStrip({ workouts })
    expect(w.findAll('.tally line')).toHaveLength(2)
    expect(w.find('.week-caption').text()).toBe('2 von 4 Trainings') // Klartext bleibt neben der Zierde
  })

  it('Gegenfall: ohne Training in dieser Woche keine Strichliste', () => {
    const w = mountStrip({ workouts: [{ date: at(2025, 10, 20) }] })
    expect(w.find('.tally').exists()).toBe(false)
  })
})
