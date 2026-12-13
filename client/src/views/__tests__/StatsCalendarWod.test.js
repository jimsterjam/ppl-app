// @vitest-environment happy-dom
// Absprache 13.12.: Stats-Kalender zeigt auch Tage mit Workout des Tages (zweite Farbe); Ergebnis dort korrigierbar.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/utils/offlineStorage', () => ({
  isOnline: () => false,
  getAllWorkoutsOffline: vi.fn().mockResolvedValue([]),
  deleteWorkoutOffline: vi.fn(),
  saveWorkoutOffline: vi.fn(),
  OFFLINE_WORKOUTS_UPDATED_EVENT: 'x1',
  WORKOUT_DELETED_EVENT: 'x2',
  AI_FEEDBACK_UPDATED_EVENT: 'x3'
}))
vi.mock('@/utils/firebaseAuth', () => ({
  useFirebaseAuth: () => ({ getIdToken: vi.fn().mockResolvedValue(null), onAuthStateChanged: vi.fn(), getCurrentUser: vi.fn().mockReturnValue(null) })
}))

import StatsView from '../StatsView.vue'
import { makeEnv, ADMIN_UID } from '@/components/__tests__/wodTestHelpers'
import { useUserStore } from '@/stores/userStore'
import { useWodStore } from '@/stores/wodStore'
import { FREE_WODS } from '@/data/wods'
import { localDateString } from '@/utils/wodLogs'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const stub = (name) => ({ name, template: '<div />' })
const stubs = ['HeaderBar', 'RecentWorkouts', 'AIFeedbackHistory', 'MonthlyReportsSection', 'PostWorkoutSummary', 'UpgradeModal', 'AppModal', 'ProgressThreeMonthsSection', 'WorkoutComparisonSection'].reduce((o, n) => ({ ...o, [n]: stub(n) }), {})

async function mountStats({ workouts = [], logs = [] } = {}) {
  const env = makeEnv()
  setActiveUid(ADMIN_UID)
  const user = useUserStore()
  user.workouts = workouts
  const wod = useWodStore()
  api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: logs })
  wod.serverLogs = logs
  wod.recompute()
  wod.loaded = true
  wod.hydrated = true
  wod.lastRefreshAt = Date.now()
  const w = mount(StatsView, { global: { plugins: [env.pinia, env.i18n, env.router], stubs: { teleport: true, ...stubs } } })
  await flushPromises()
  return { w, env }
}

const todayCell = (w) => w.find('.calendar-cell.today')
const entry = (extra = {}) => ({ clientId: 'wl_cal', wodId: FREE_WODS[0].id, date: localDateString(), createdAt: '2026-12-13T10:00:00.000Z', rounds: 7, timeSeconds: null, ...extra })
const workout = () => ({ _id: 'w1', name: 'Push', date: new Date().toISOString(), exercises: [] })
const oldWorkout = () => ({ _id: 'w0', name: 'Old', date: new Date(2020, 0, 5, 12).toISOString(), exercises: [] })

beforeEach(() => {
  localStorage.clear()
  __resetUserScopedStorageForTests()
})

describe('Stats-Kalender mit Workout des Tages', () => {
  it('Tag nur mit Workout des Tages: klickbar, Punkt in der zweiten Farbe, Overlay zeigt Ergebnis', async () => {
    const { w } = await mountStats({ workouts: [oldWorkout()], logs: [entry()] })
    const cell = todayCell(w)
    expect(cell.classes()).toContain('active')
    expect(cell.findAll('.calendar-day-marker')).toHaveLength(1)
    expect(cell.find('.calendar-day-marker--wod').exists()).toBe(true)
    await cell.trigger('click')
    const row = w.find('[data-testid="day-overlay-wod"]')
    expect(row.exists()).toBe(true)
    expect(row.text()).toContain('7')
  })

  it('Tag mit Workout und Workout des Tages: beide Punkte', async () => {
    const { w } = await mountStats({ workouts: [workout()], logs: [entry()] })
    expect(todayCell(w).findAll('.calendar-day-marker')).toHaveLength(2)
  })

  it('Gegenfall: Eintrag eines anderen Tags färbt heute nicht', async () => {
    const { w } = await mountStats({ workouts: [workout()], logs: [entry({ date: '2020-01-05' })] })
    const cell = todayCell(w)
    expect(cell.findAll('.calendar-day-marker')).toHaveLength(1)
    expect(cell.find('.calendar-day-marker--wod').exists()).toBe(false)
  })

  it('Bearbeiten aus dem Kalender: Overlay schließt, Fenster mit dem Eintrag öffnet', async () => {
    const { w } = await mountStats({ workouts: [workout()], logs: [entry()] })
    await todayCell(w).trigger('click')
    await w.find('[data-testid="day-overlay-wod-edit"]').trigger('click')
    await flushPromises()
    expect(w.find('.day-overlay-panel').exists()).toBe(false)
    const modal = w.findComponent({ name: 'WodDetailModal' })
    expect(modal.props('modelValue')).toBe(true)
    expect(modal.props('editLog').clientId).toBe('wl_cal')
    // Gegenfall: nach dem Speichern bleibt der Eintrag, bis das Fenster zu ist (sonst leert sich der Inhalt beim Schließen)
    modal.vm.$emit('saved', { clientId: 'wl_cal' })
    await flushPromises()
    expect(modal.props('editLog')?.clientId).toBe('wl_cal')
    modal.vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(modal.props('editLog')).toBeNull()
  })
})
