// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
// Admin-Modus: prüft den Zustand „hidden“ (Konto ohne Sichtbarkeit). Der Standard (freemium) steht in WodDailyRowFree.test.js und wodAccess.test.js.
vi.mock('@/config/features', async (importOriginal) => ({ ...(await importOriginal()), WOD_ACCESS_MODE: 'admin' }))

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

  it('freigeschaltetes Konto: Zeile mit heutigem Workout und Format (ohne Umfang und Gerät, damit sie in eine Zeile passt); Tippen öffnet das Fenster', async () => {
    const env = makeEnv()
    const w = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const row = w.find('[data-testid="wod-row"]')
    expect(row.exists()).toBe(true)
    const wod = wodForDate(new Date())
    expect(row.text()).toContain(env.i18n.global.t('wod.title'))
    expect(row.text()).toContain(env.i18n.global.t(`wod.items.${wod.key}.name`))
    expect(row.find('[data-testid="wod-row-meta"]').text()).toBe(env.i18n.global.t(`wod.formats.${wod.format}.name`))
    expect(row.text()).not.toMatch(/·/) // Gegenfall: Umfang und Gerät stehen nicht in der Zeile, sondern im Fenster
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
  it('Mitternacht: die Zeile wechselt per Zeitgeber auf das neue Workout; Gegenfall: ein offenes Fenster bleibt unverändert', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 11, 7, 23, 58, 0))
      const env = makeEnv()
      const w = mount(WodDailyRow, mountOptions(env))
      await flushPromises()
      const before = wodForDate(new Date())
      expect(w.find('[data-testid="wod-row"]').text()).toContain(env.i18n.global.t(`wod.items.${before.key}.name`))
      // Fenster offen -> Tageswechsel wird übersprungen
      await w.find('[data-testid="wod-row"]').trigger('click')
      await flushPromises()
      vi.setSystemTime(new Date(2026, 11, 8, 0, 1, 0))
      vi.advanceTimersByTime(60 * 1000)
      await flushPromises()
      expect(w.find('.wod-modal').text()).toContain(env.i18n.global.t(`wod.items.${before.key}.name`))
      w.unmount()
      // ohne offenes Fenster wechselt die Zeile
      const w2 = mount(WodDailyRow, mountOptions(makeEnv()))
      await flushPromises()
      vi.setSystemTime(new Date(2026, 11, 9, 0, 1, 0))
      vi.advanceTimersByTime(60 * 1000)
      await flushPromises()
      const next = wodForDate(new Date())
      expect(next.id).not.toBe(before.id)
      expect(w2.find('[data-testid="wod-row"]').text()).toContain(env.i18n.global.t(`wod.items.${next.key}.name`))
      w2.unmount()
    } finally {
      vi.useRealTimers()
    }
  })
})
