import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

vi.mock('@/api/account', () => ({ fetchAccountProfile: vi.fn(), updateAccountProfile: vi.fn() }))

import { useSettingsStore } from '../settingsStore.js'

// Das Wochenziel wird in den Einstellungen mit − und + geändert (SettingsView ruft setWeeklyGoal(±1)).
// Die Grenzen 1 und 14 müssen im Store halten, auch wenn die Knöpfe sie schon sperren.
describe('settingsStore: Wochenziel mit Plus und Minus', () => {
  beforeEach(() => {
    const mem = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k)
    })
    setActivePinia(createPinia())
  })

  it('Plus und Minus ändern das Ziel um genau eins', () => {
    const s = useSettingsStore()
    s.setWeeklyGoal(4)
    s.setWeeklyGoal(s.weeklyGoal + 1)
    expect(s.weeklyGoal).toBe(5)
    s.setWeeklyGoal(s.weeklyGoal - 1)
    s.setWeeklyGoal(s.weeklyGoal - 1)
    expect(s.weeklyGoal).toBe(3)
  })

  it('Gegenfall: unter 1 und über 14 wird begrenzt', () => {
    const s = useSettingsStore()
    s.setWeeklyGoal(1)
    s.setWeeklyGoal(s.weeklyGoal - 1)
    expect(s.weeklyGoal).toBe(1)
    s.setWeeklyGoal(14)
    s.setWeeklyGoal(s.weeklyGoal + 1)
    expect(s.weeklyGoal).toBe(14)
  })
})
