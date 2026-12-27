import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { usePurchaseEnabled } from '../usePurchaseEnabled.js'
import { useAuthStore } from '@/stores/authStore'
import { ADMIN_UIDS } from '@/config/admin'

// Absprache 20.12.: Der Pro-Kauf ist in der App zunächst nur für Admin-Konten sichtbar (config/features.js).
describe('usePurchaseEnabled', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('Admin-Konto sieht den Kauf', () => {
    const auth = useAuthStore()
    auth.$patch({ user: { uid: ADMIN_UIDS[0] } })
    expect(usePurchaseEnabled().value).toBe(true)
  })

  it('Gegenannahme: normales Konto und nicht angemeldet sehen ihn nicht', () => {
    const auth = useAuthStore()
    const enabled = usePurchaseEnabled()
    expect(enabled.value).toBe(false)
    auth.$patch({ user: { uid: 'some-normal-user' } })
    expect(enabled.value).toBe(false)
  })

  it('reagiert auf Kontowechsel (vom Admin zum normalen Konto)', () => {
    const auth = useAuthStore()
    auth.$patch({ user: { uid: ADMIN_UIDS[0] } })
    const enabled = usePurchaseEnabled()
    expect(enabled.value).toBe(true)
    auth.$patch({ user: { uid: 'some-normal-user' } })
    expect(enabled.value).toBe(false)
  })
})
