// @vitest-environment happy-dom
// Absprache 13.12.: Laufende Person statt Blitz, Wochenkreis bei Workout + WOD, WOD-Ergebnisse in den Stats korrigieren.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: vi.fn(), ensureAudioUnlocked: vi.fn() }))
vi.mock('@/utils/restEndSignal', () => ({ scheduleRestEndSignal: vi.fn().mockResolvedValue('alarm'), cancelRestEndSignal: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/keepAwakeGuard', () => ({ acquireKeepAwake: vi.fn().mockResolvedValue(undefined), releaseKeepAwake: vi.fn().mockResolvedValue(undefined) }))

import WeekStrip from '../WeekStrip.vue'
import WodStatsSection from '../WodStatsSection.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import weekStripSource from '../WeekStrip.vue?raw'
import { useWodStore as useStore } from '@/stores/wodStore'
import { FREE_WODS, WODS } from '@/data/wods'
import { localDateString } from '@/utils/wodLogs'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const tid = (w, id) => w.find(`[data-testid="${id}"]`)
const PRO_ONLY = WODS.find((w) => !FREE_WODS.some((f) => f.id === w.id))

function seed(logs) {
  const store = useStore()
  api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: logs })
  store.serverLogs = logs
  store.recompute()
  store.loaded = true
  store.hydrated = true
  store.lastRefreshAt = Date.now()
}

beforeEach(() => {
  localStorage.clear()
  __resetUserScopedStorageForTests()
  setActiveUid(ADMIN_UID)
})

describe('Wochenstreifen: Symbol und Kreis', () => {
  it('Tag nur mit Workout des Tages zeigt die laufende Person, nicht den Blitz', () => {
    const start = new Date(); start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    const w = mount(WeekStrip, { ...mountOptions(makeEnv()), props: { caption: 'x', wodLogs: [{ date: localDateString(start) }] } })
    const cell = w.findAll('.week-day')[0]
    expect(cell.find('[data-testid="running-man-icon"]').exists()).toBe(true)
    expect(cell.html()).not.toContain('lucide-zap')
  })

  it('Gegenfall: Tag mit Workout und WOD zeigt den Haken und keine Person', () => {
    const start = new Date(); start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    const w = mount(WeekStrip, { ...mountOptions(makeEnv()), props: { caption: 'x', workouts: [{ date: start.toISOString() }], wodLogs: [{ date: localDateString(start) }] } })
    const cell = w.findAll('.week-day')[0]
    expect(cell.classes()).toContain('both')
    expect(cell.find('[data-testid="running-man-icon"]').exists()).toBe(false)
  })

  it('geteilter Kreis: Verlauf füllt auch den Rand (border-box), sonst wiederholt er sich unter dem Rand (Stil-Wache, happy-dom rechnet kein Layout)', () => {
    const src = weekStripSource
    const rule = src.split('\n').find((l) => l.startsWith('.week-day.both .week-dot'))
    expect(rule).toMatch(/linear-gradient\(.*50%\)\s*border-box/)
    // heute + beides: kein Akzent-Rand über dem geteilten Kreis
    expect(src).toMatch(/\.week-day\.today\.both \.week-dot \{ border-color: transparent; \}/)
  })
})

describe('Stats-Liste: Ergebnis bearbeiten', () => {
  it('Stift an der Zeile meldet den Eintrag zum Bearbeiten', async () => {
    const env = makeEnv()
    const entry = { clientId: 'wl_x', wodId: FREE_WODS[0].id, date: localDateString(), createdAt: '2026-12-13T10:00:00.000Z', rounds: 5, timeSeconds: null }
    seed([entry])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    await tid(w, 'wod-stats-edit').trigger('click')
    expect(w.emitted('edit')).toHaveLength(1)
    expect(w.emitted('edit')[0][0].clientId).toBe('wl_x')
  })

  it('Gegenfall: Eintrag eines gesperrten Workouts (Konto ohne Zugang) hat keinen Stift', async () => {
    const env = makeEnv({ uid: 'normales-konto' })
    const entry = { clientId: 'wl_p', wodId: PRO_ONLY.id, date: localDateString(), createdAt: '2026-12-13T10:00:00.000Z', rounds: 5, timeSeconds: null }
    setActiveUid('normales-konto')
    seed([entry])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    expect(w.findAll('[data-testid="wod-stats-row"]')).toHaveLength(1) // Eintrag ist sichtbar, aber nicht änderbar
    expect(tid(w, 'wod-stats-edit').exists()).toBe(false)
  })
})
