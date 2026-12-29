// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'
import { createI18nInstance } from '@/i18n'
import { __resetScrollLockForTests } from '@/composables/useScrollLock'

const route = reactive({ name: 'dashboard' })
const auth = reactive({ isAuthenticated: true, uid: 'u1' })
const onboarding = reactive({ statusReady: true, completed: true })
const getInfo = vi.fn()
const fetchInfo = vi.fn()
const prefs = new Map()

vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/onboardingStore', () => ({ useOnboardingStore: () => onboarding }))
vi.mock('@capacitor/app', () => ({ App: { getInfo: (...a) => getInfo(...a), addListener: vi.fn().mockResolvedValue({ remove() {} }) } }))
vi.mock('@/api/appUpdate', () => ({ fetchAppUpdateInfo: (...a) => fetchInfo(...a) }))
vi.mock('@/utils/userScopedStorage', () => ({
  readPref: (name, uid) => prefs.get(`${name}:${uid}`) ?? '',
  writePref: (name, value, uid) => prefs.set(`${name}:${uid}`, value)
}))

import UpdateNotice from '../UpdateNotice.vue'
import { WHATS_NEW_ID } from '@/config/whatsNew'

const mountIt = async () => {
  const w = mount(UpdateNotice, { global: { plugins: [createI18nInstance()], stubs: { teleport: true } } })
  await flushPromises()
  return w
}

describe('UpdateNotice', () => {
  beforeEach(() => {
    __resetScrollLockForTests()
    document.body.removeAttribute('style')
    prefs.clear()
    prefs.set('whats-new-seen:u1', WHATS_NEW_ID)
    route.name = 'dashboard'
    auth.isAuthenticated = true
    onboarding.completed = true
    getInfo.mockResolvedValue({ version: '1.0.1' })
    fetchInfo.mockResolvedValue({ latestVersion: '1.1.0', minVersion: null })
  })

  it('zeigt bei neuerer Store-Version den Hinweis mit Store-Link und Später', async () => {
    const w = await mountIt()
    expect(w.find('[data-testid="update-notice"]').exists()).toBe(true)
    expect(w.find('[data-testid="update-store"]').attributes('href')).toContain('id6808702632')
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('Später blendet aus und merkt es sich; Scroll-Sperre wird frei', async () => {
    const w = await mountIt()
    await w.find('[data-testid="update-later"]').trigger('click')
    expect(w.find('[data-testid="update-notice"]').exists()).toBe(false)
    expect(prefs.get('update-hint-dismissed:u1')).toMatch(/^1\.1\.0\|\d+$/)
    expect(document.body.style.overflow).toBe('')
    expect((await mountIt()).find('[data-testid="update-notice"]').exists()).toBe(false)
  })

  it('Pflicht-Update: Vollbild ohne Später', async () => {
    fetchInfo.mockResolvedValue({ latestVersion: '1.1.0', minVersion: '1.0.5' })
    const w = await mountIt()
    expect(w.find('[data-testid="update-force"]').exists()).toBe(true)
    expect(w.find('[data-testid="update-later"]').exists()).toBe(false)
    expect(w.find('[data-testid="update-notice"]').exists()).toBe(false)
  })

  it('nichts bei aktueller Version, im Training, ohne Verbindung oder im Browser (Gegenfälle)', async () => {
    fetchInfo.mockResolvedValue({ latestVersion: '1.0.1', minVersion: null })
    expect((await mountIt()).html()).not.toContain('data-testid')
    fetchInfo.mockResolvedValue({ latestVersion: '1.1.0', minVersion: '1.0.5' })
    route.name = 'workout'
    expect((await mountIt()).html()).not.toContain('data-testid')
    route.name = 'dashboard'
    fetchInfo.mockRejectedValue(new Error('offline'))
    expect((await mountIt()).html()).not.toContain('data-testid')
    fetchInfo.mockResolvedValue({ latestVersion: '1.1.0', minVersion: '1.0.5' })
    getInfo.mockRejectedValue(new Error('web'))
    expect((await mountIt()).html()).not.toContain('data-testid')
  })

  it('Hinweis wartet, bis die Neuerungen-Seite gesehen wurde; ein zweites Konto sieht „Später“ des ersten nicht', async () => {
    prefs.delete('whats-new-seen:u1')
    expect((await mountIt()).find('[data-testid="update-notice"]').exists()).toBe(false)
    prefs.set('whats-new-seen:u1', WHATS_NEW_ID)
    prefs.set('update-hint-dismissed:u1', `1.1.0|${Date.now()}`)
    auth.uid = 'u2'
    prefs.set('whats-new-seen:u2', WHATS_NEW_ID)
    expect((await mountIt()).find('[data-testid="update-notice"]').exists()).toBe(true)
    auth.uid = 'u1'
  })
})
