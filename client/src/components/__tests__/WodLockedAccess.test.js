// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

// Gesperrte (Pro-)Workouts zeigen nie Übungen, Ablauf oder Timer – auch nicht über alte Links, den Verlauf oder direkte Wege (Review-Fund 11.12.)
const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: vi.fn(), ensureAudioUnlocked: vi.fn() }))
vi.mock('@/utils/restEndSignal', () => ({ scheduleRestEndSignal: vi.fn().mockResolvedValue('alarm'), cancelRestEndSignal: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/keepAwakeGuard', () => ({ acquireKeepAwake: vi.fn().mockResolvedValue(undefined), releaseKeepAwake: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/components/HeaderBar.vue', () => ({ default: { props: ['title'], template: '<header class="header-stub">{{ title }}</header>' } }))

import WodDailyRow from '../WodDailyRow.vue'
import WodTimerFullscreen from '../WodTimerFullscreen.vue'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import WodDetailModal from '../WodDetailModal.vue'
import WodWorkoutHistoryView from '../../views/WodWorkoutHistoryView.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const PRO_WOD = 'wod-01'
const FREE_WOD = 'wod-13'

describe('Gesperrte Workouts bleiben zu', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('irgendein-konto')
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
  })

  const modal = async (env, wodId) => {
    const w = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId } })
    await flushPromises()
    return w
  }

  it('Free: Fenster zu einem Pro-Workout zeigt weder Übungen noch Timer', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = await modal(env, PRO_WOD)
    expect(w.find('.wod').exists()).toBe(false)
    expect(w.find('.wod-cards').exists()).toBe(false)
    expect(w.find('[data-testid="wod-warmup"]').exists()).toBe(false)
  })

  it('Gegenfall: Free sieht ein freies Workout, Pro sieht auch das Pro-Workout', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const free = await modal(env, FREE_WOD)
    expect(free.find('.wod-cards').exists()).toBe(true)
    expect(free.find('[data-testid="wod-warmup"]').exists()).toBe(true) // Warm-up gehört zu jedem Workout, das man öffnen darf
    useSubscriptionStore().subscription.plan = 'pro'
    expect((await modal(env, PRO_WOD)).find('.wod-cards').exists()).toBe(true)
  })

  it('Free: Verlauf eines Pro-Workouts bleibt lesbar, aber ohne Aufgabe und ohne „Nochmal“', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [{ clientId: 'wl_alt_0001', wodId: PRO_WOD, date: '2026-12-02', rounds: 6, timeSeconds: null, note: '', createdAt: '2026-12-02T10:00:00Z' }] })
    const env = makeEnv({ uid: 'irgendein-konto' })
    await env.router.push(`/wods/${PRO_WOD}`)
    const w = mount(WodWorkoutHistoryView, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-entry-wl_alt_0001"]').exists()).toBe(true)
    expect(w.find('[data-testid="wod-again"]').exists()).toBe(false)
    expect(w.text()).not.toContain('Aufgabe')
  })

  it('Gegenfall: Verlauf eines freien Workouts hat Aufgabe und „Nochmal“', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    await env.router.push(`/wods/${FREE_WOD}`)
    const w = mount(WodWorkoutHistoryView, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-again"]').exists()).toBe(true)
    expect(w.text()).toContain('Aufgabe')
  })

  it('Free mit laufendem Timer eines Pro-Workouts (z. B. nach Planwechsel): Zeile zeigt den normalen Vorschlag, Großansicht bleibt zu', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const timer = useWodTimerStore()
    timer.start(PRO_WOD, 600)
    timer.expand()
    const row = mount(WodDailyRow, mountOptions(env))
    const full = mount(WodTimerFullscreen, mountOptions(env))
    await flushPromises()
    const proName = env.i18n.global.t('wod.items.wod01.name')
    expect(row.find('[data-testid="wod-row"]').attributes('data-wod-id')).not.toBe(PRO_WOD)
    expect(row.find('[data-testid="wod-row-meta"]').classes()).not.toContain('wod-meta--live')
    expect(full.find('.ft').exists()).toBe(false)
    expect(full.text()).not.toContain(proName)
    timer.clear()
  })

  it('Gegenfall: Pro mit laufendem Timer desselben Workouts sieht den Timer in der Zeile', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    const timer = useWodTimerStore()
    timer.start(PRO_WOD, 600)
    timer.expand()
    const full = mount(WodTimerFullscreen, mountOptions(env))
    const row = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(full.find('.ft').exists()).toBe(true) // belegt, dass der Selektor oben etwas Echtes prüft
    expect(row.find('[data-testid="wod-row"]').attributes('data-wod-id')).toBe('wod-01')
    expect(row.find('[data-testid="wod-row-meta"]').classes()).toContain('wod-meta--live')
    timer.clear()
  })

  it('Free: „Bearbeiten“ fehlt bei alten Pro-Einträgen, Löschen bleibt', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [{ clientId: 'wl_alt_0001', wodId: PRO_WOD, date: '2026-12-02', rounds: 6, timeSeconds: null, note: '', createdAt: '2026-12-02T10:00:00Z' }] })
    const env = makeEnv({ uid: 'irgendein-konto' })
    await env.router.push(`/wods/${PRO_WOD}`)
    const w = mount(WodWorkoutHistoryView, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-edit"]').exists()).toBe(false)
    expect(w.find('[data-testid="wod-delete"]').exists()).toBe(true)
  })
})
