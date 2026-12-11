// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

// Gesperrte (Pro-)Workouts zeigen nie Übungen, Ablauf oder Timer – auch nicht über alte Links, den Verlauf oder direkte Wege (Review-Fund 11.12.)
const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/components/HeaderBar.vue', () => ({ default: { props: ['title'], template: '<header class="header-stub">{{ title }}</header>' } }))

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
  })

  it('Gegenfall: Free sieht ein freies Workout, Pro sieht auch das Pro-Workout', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    expect((await modal(env, FREE_WOD)).find('.wod-cards').exists()).toBe(true)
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
})
