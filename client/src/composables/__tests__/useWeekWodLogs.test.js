// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
// Admin-Modus: prüft den Zustand „hidden“ (Konto ohne Sichtbarkeit). Der Standard (freemium) steht in WodDailyRowFree.test.js und wodAccess.test.js.
vi.mock('@/config/features', async (importOriginal) => ({ ...(await importOriginal()), WOD_ACCESS_MODE: 'admin' }))
// Zwei freigeschaltete Konten (A und B) und ein nicht freigeschaltetes
vi.mock('@/config/admin', () => ({ ADMIN_UIDS: ['uid-a', 'uid-b'], isAdminUid: (uid) => uid === 'uid-a' || uid === 'uid-b' }))

import { useWeekWodLogs } from '../useWeekWodLogs'
import { useAuthStore } from '@/stores/authStore'
import { useWodStore } from '@/stores/wodStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const log = { clientId: 'wl_1', wodId: 'wod-03', date: '2026-12-08', timeSeconds: 700, createdAt: 'x' }

function setup(uid) {
  setActivePinia(createPinia())
  setActiveUid(uid)
  const auth = useAuthStore()
  auth.user = { uid, emailVerified: true }
  const store = useWodStore()
  store.serverLogs = [log]
  store.recompute()
  store.loaded = true
  store.lastRefreshAt = Date.now() // frisch: refresh() lädt nicht noch einmal vom Server
  const refresh = vi.spyOn(store, 'refresh').mockResolvedValue(true)
  let result
  const w = mount({ setup() { result = useWeekWodLogs(); return {} }, template: '<div />' })
  return { auth, store, refresh, result, w }
}

describe('useWeekWodLogs (Wochenstreifen im Dashboard)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
  })

  it('freigeschaltetes Konto: gibt die Einträge weiter und lädt sie', () => {
    const { result, refresh } = setup('uid-a')
    expect(result.weekWodLogs.value).toEqual([log])
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('Gegenfall: Konto ohne Zugang bekommt keine Einträge, auch wenn der Speicher welche hält, und löst keine Anfrage aus', () => {
    const { result, refresh } = setup('uid-fremd')
    expect(result.weekWodLogs.value).toEqual([])
    expect(refresh).not.toHaveBeenCalled()
  })

  it('Kontowechsel A -> B mit gleichem Zugang lädt neu (der Speicher wurde dabei geleert)', async () => {
    const { auth, refresh } = setup('uid-a')
    expect(refresh).toHaveBeenCalledTimes(1)
    auth.user = { uid: 'uid-b', emailVerified: true }
    await nextTick()
    await flushPromises()
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('Gegenfall: Wechsel auf ein Konto ohne Zugang lädt nicht und zeigt nichts', async () => {
    const { auth, refresh, result } = setup('uid-a')
    auth.user = { uid: 'uid-fremd', emailVerified: true }
    await nextTick()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(result.weekWodLogs.value).toEqual([])
  })
})
