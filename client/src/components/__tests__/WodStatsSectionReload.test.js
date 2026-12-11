// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
// Admin-Modus: prüft den Zustand „hidden“ (Konto ohne Sichtbarkeit). Der Standard (freemium) steht in WodDailyRowFree.test.js und wodAccess.test.js.
vi.mock('@/config/features', async (importOriginal) => ({ ...(await importOriginal()), WOD_ACCESS_MODE: 'admin' }))
// Zwei freigeschaltete Konten (A und B) und ein nicht freigeschaltetes
vi.mock('@/config/admin', () => ({ ADMIN_UIDS: ['uid-a', 'uid-b'], isAdminUid: (uid) => uid === 'uid-a' || uid === 'uid-b' }))

import WodStatsSection from '../WodStatsSection.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { useAuthStore } from '@/stores/authStore'
import { useWodStore } from '@/stores/wodStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

function setup(uid) {
  setActiveUid(uid)
  const env = makeEnv({ uid })
  const store = useWodStore()
  store.hydrated = true
  const refresh = vi.spyOn(store, 'refresh').mockResolvedValue(true)
  const w = mount(WodStatsSection, mountOptions(env))
  return { w, store, refresh, auth: useAuthStore() }
}

describe('Stats-Abschnitt: Laden bei Konto- und Zugangswechsel', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
  })

  it('Wechsel von Konto A zu Konto B (beide freigeschaltet) lädt neu', async () => {
    const { refresh, auth } = setup('uid-a')
    expect(refresh).toHaveBeenCalledTimes(1)
    auth.user = { uid: 'uid-b', emailVerified: true }
    await nextTick()
    await flushPromises()
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('Gegenfall: Konto ohne Zugang lädt nie, auch nach einem Wechsel nicht', async () => {
    const { refresh, auth } = setup('uid-fremd')
    expect(refresh).not.toHaveBeenCalled()
    auth.user = { uid: 'uid-fremd-2', emailVerified: true }
    await nextTick()
    expect(refresh).not.toHaveBeenCalled()
  })
})
