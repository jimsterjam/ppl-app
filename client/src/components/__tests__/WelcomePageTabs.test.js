// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createI18nInstance } from '@/i18n'

vi.mock('@/utils/firebaseAuth', () => ({
  initFirebaseAuth: vi.fn(),
  useFirebaseAuth: () => ({
    signInWithGoogle: vi.fn(), signInWithApple: vi.fn(), signInWithAppleRedirect: vi.fn(), signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(), resetPassword: vi.fn(), getCurrentUser: vi.fn(), getIdToken: vi.fn(),
    resendVerification: vi.fn(), requestVerificationLink: vi.fn()
  })
}))

import WelcomePage from '../WelcomePage.vue'

async function mountPage(locale) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div/>' } }] })
  await router.push('/')
  const i18n = createI18nInstance()
  i18n.global.locale.value = locale
  const w = mount(WelcomePage, { global: { plugins: [pinia, router, i18n] } })
  return { w, i18n }
}

describe('Anmeldeseite (Signal-Design): Wechsel Anmelden / Registrieren', () => {
  beforeEach(() => localStorage.clear())

  it('startet im Modus Anmelden, der Link unten wechselt Schlagzeile und Passwort-Hinweis, und zurück', async () => {
    const { w, i18n } = await mountPage('de')
    const t = i18n.global.t
    expect(w.find('h1').text()).toBe(t('auth.headlineSignIn'))
    expect(w.find('.password-hint').exists()).toBe(false)
    // Wechsel-Link ganz unten, hinter dem Hauptknopf (nicht als Umschalter oben)
    const html = w.html()
    expect(html.indexOf('auth-btn')).toBeLessThan(html.indexOf('toggle-btn'))
    expect(w.find('.auth-tab').exists()).toBe(false)
    expect(w.find('.toggle-btn').text()).toBe(t('auth.noAccount'))

    await w.find('.toggle-btn').trigger('click')
    expect(w.find('h1').text()).toBe(t('auth.headlineSignUp'))
    expect(w.find('.password-hint').exists()).toBe(true)
    expect(w.find('.toggle-btn').text()).toBe(t('auth.haveAccount'))

    await w.find('.toggle-btn').trigger('click')
    expect(w.find('h1').text()).toBe(t('auth.headlineSignIn'))
    expect(w.find('.password-hint').exists()).toBe(false)
  })

  it('Google und Apple stehen nebeneinander vor dem E-Mail-Formular, mit übersetzter Bedienungshilfe (DE und EN)', async () => {
    for (const locale of ['de', 'en']) {
      const { w, i18n } = await mountPage(locale)
      const html = w.html()
      expect(html.indexOf('google-btn')).toBeLessThan(html.indexOf('auth-form'))
      expect(html.indexOf('apple-btn')).toBeLessThan(html.indexOf('auth-form'))
      expect(w.find('.google-btn').attributes('aria-label')).toBe(i18n.global.t('auth.continueGoogle'))
      expect(w.find('.apple-btn').attributes('aria-label')).toBe(i18n.global.t('auth.continueApple'))
      // Apple gleichwertig zu Google: beide in derselben Reihe, ohne eigene Größenvorgabe nur für einen von beiden
      expect(w.find('.social-buttons').findAll('button')).toHaveLength(2)
    }
  })
})
