// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))

import WodDailyRow from '../WodDailyRow.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'
import { wodForDate } from '@/utils/wodDaily'

describe('WodDailyRow (Dashboard-Zeile "Your Workout of the Day")', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodLog.mockReset().mockResolvedValue({ status: 'ok', data: {} })
  })

  it('freigeschaltetes Konto: Zeile mit heutigem Workout, Format und Gerät; Tippen öffnet das Fenster', async () => {
    const env = makeEnv()
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const row = w.find('[data-testid="wod-row"]')
    expect(row.exists()).toBe(true)
    const wod = wodForDate(new Date())
    expect(row.text()).toContain(env.i18n.global.t('wod.title'))
    expect(row.text()).toContain(env.i18n.global.t(`wod.items.${wod.key}.name`))
    expect(row.text()).toMatch(/·/)
    expect(w.find('.wod-modal').exists()).toBe(false)
    await row.trigger('click')
    await flushPromises()
    expect(w.find('.wod-modal').exists()).toBe(true)
  })

  it('lädt für freigeschaltete Konten die Einträge vom Server', async () => {
    const env = makeEnv()
    mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(api.listWodLogs).toHaveBeenCalledTimes(1)
  })

  it('Gegenfall: anderes Konto sieht nichts und löst keine Anfrage aus', async () => {
    const env = makeEnv({ uid: 'anderes-konto' })
    setActiveUid('anderes-konto')
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-row"]').exists()).toBe(false)
    expect(w.find('[data-testid="wod-row-locked"]').exists()).toBe(false)
    expect(w.text()).toBe('')
    expect(api.listWodLogs).not.toHaveBeenCalled()
  })

  it('Gegenfall: nicht angemeldet sieht nichts', async () => {
    const env = makeEnv({ uid: null })
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    expect(w.text()).toBe('')
  })
})
