// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

// Späterer Modus: Premium klickbar, Free ausgegraut mit "Pro-Funktion"
vi.mock('@/config/features', async (importOriginal) => ({ ...(await importOriginal()), WOD_ACCESS_MODE: 'premium' }))
const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))

import WodDailyRow from '../WodDailyRow.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

describe('WodDailyRow im Premium-Modus', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('irgendein-konto')
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
  })

  it('Free: ausgegraut mit "Pro-Funktion", kein Knopf, kein Fenster, keine Anfrage', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const locked = w.find('[data-testid="wod-row-locked"]')
    expect(locked.exists()).toBe(true)
    expect(locked.attributes('aria-disabled')).toBe('true')
    expect(locked.text()).toContain('Pro-Funktion')
    expect(w.find('button').exists()).toBe(false)
    await locked.trigger('click')
    await flushPromises()
    expect(w.find('.wod-modal').exists()).toBe(false)
    expect(api.listWodLogs).not.toHaveBeenCalled()
  })

  it('Gegenfall: Premium sieht die klickbare Zeile, nicht die gesperrte', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-row"]').exists()).toBe(true)
    expect(w.find('[data-testid="wod-row-locked"]').exists()).toBe(false)
  })
})
