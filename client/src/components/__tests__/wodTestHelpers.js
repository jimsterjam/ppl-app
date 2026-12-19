// Gemeinsame Helfer für die WOD-Komponententests (kein eigener Test).
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createI18nInstance } from '@/i18n'
import { ADMIN_UIDS } from '@/config/admin'
import { useAuthStore } from '@/stores/authStore'

export const ADMIN_UID = ADMIN_UIDS[0]

export function makeEnv({ uid = ADMIN_UID, lang = 'de' } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = uid ? { uid, emailVerified: true } : null
  const i18n = createI18nInstance()
  i18n.global.locale.value = lang
  const Dummy = { template: '<div />' }
  const history = createMemoryHistory()
  history.replace('/dashboard') // Startadresse, damit der Router beim Einbinden keine Warnung ausgibt
  const router = createRouter({
    history,
    routes: [
      { path: '/dashboard', name: 'dashboard', component: Dummy },
      { path: '/wods', name: 'wods', component: Dummy },
      { path: '/wods/list', name: 'wod-list', component: Dummy },
      { path: '/wods/builder', name: 'wod-builder', component: Dummy },
      { path: '/wods/builder/:id', name: 'wod-builder-edit', component: Dummy },
      { path: '/wods/today', name: 'wod-today', component: Dummy },
      { path: '/wods/:id', name: 'wod-history', component: Dummy }
    ]
  })
  return { pinia, i18n, router }
}

export const mountOptions = (env) => ({ global: { plugins: [env.pinia, env.i18n, env.router], stubs: { teleport: true } } })
export const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
