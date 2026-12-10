// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

// Standardmodus (freemium, Absprache 10.12.): jedes Konto sieht die Zeile, Free nur mit den 3 freien Workouts
const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))

import WodDailyRow from '../WodDailyRow.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { FREE_WODS, WODS } from '@/data/wods'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const freeNames = FREE_WODS.map((w) => w.key)

describe('WodDailyRow für Free- und Pro-Konten', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('irgendein-konto')
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
  })
  afterEach(() => vi.useRealTimers())

  async function nameOnDay(env, day) {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, day, 10, 0, 0))
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const text = w.find('.wod-name').text()
    w.unmount()
    return text
  }

  it('Free: sieht die klickbare Zeile (kein Schloss) und den Link zur Liste mit „27 mit Pro“', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-row"]').exists()).toBe(true)
    expect(w.find('[data-testid="wod-row-locked"]').exists()).toBe(false)
    expect(w.find('[data-testid="wod-all-link"]').text()).toContain('27 mit Pro')
  })

  it('Free: der Tagesvorschlag ist an jedem Tag eines der 3 freien Workouts', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const seen = new Set()
    for (let day = 1; day <= 12; day++) seen.add(await nameOnDay(env, day))
    const freeTitles = new Set(FREE_WODS.map((w) => env.i18n.global.t(`wod.items.${w.key}.name`)))
    expect([...seen].every((n) => freeTitles.has(n))).toBe(true)
    expect(freeNames).toHaveLength(3)
    expect(seen.size).toBe(3) // alle drei kommen vor, nichts anderes
  })

  it('Gegenfall: Pro bekommt Vorschläge aus allen 30 und keinen „mit Pro“-Hinweis', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    const freeTitles = new Set(FREE_WODS.map((w) => env.i18n.global.t(`wod.items.${w.key}.name`)))
    const seen = new Set()
    for (let day = 1; day <= 30; day++) seen.add(await nameOnDay(env, day))
    expect([...seen].some((n) => !freeTitles.has(n))).toBe(true)
    expect(seen.size).toBe(WODS.length)
    vi.useRealTimers()
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-all-link"]').exists()).toBe(true)
    expect(w.find('[data-testid="wod-all-link"]').text()).not.toContain('mit Pro')
  })

  it('Der Link führt zur Liste', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    await w.find('[data-testid="wod-all-link"]').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-list')
  })

  it('Gegenfall: nicht angemeldet sieht nichts', async () => {
    const env = makeEnv({ uid: null })
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(w.text()).toBe('')
    expect(api.listWodLogs).not.toHaveBeenCalled()
  })
})
