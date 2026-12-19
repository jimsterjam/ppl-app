import { createRouter, createWebHistory } from 'vue-router'
import { Capacitor } from '@capacitor/core'
import { useAuthStore } from '@/stores/authStore'
import { useFirebaseAuth, isEffectivelyEmailVerified } from '@/utils/firebaseAuth'
import { logger } from '@/utils/logger'
import { isOnline } from '@/utils/offlineStorage'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { WORKOUT_START_ROUTES } from '@/utils/wodStartGuard'

const WelcomeView = () => import('../views/WelcomeView.vue')
const GetTheAppView = () => import('../views/GetTheAppView.vue')
const AuthLayout = () => import('../layouts/AuthLayout.vue')
const DashboardView = () => import('../views/DashboardView.vue')
const StatsView = () => import('../views/StatsView.vue')
const ExercisesView = () => import('../views/ExercisesView.vue')
const SettingsView = () => import('../views/SettingsView.vue')
const WorkoutBuilder = () => import('../components/WorkoutBuilder.vue')
const QuickWorkoutGeneratorView = () => import('../views/QuickWorkoutGeneratorView.vue')
const WorkoutDetailView = () => import('../views/WorkoutDetailView.vue')
const FaqsView = () => import('../views/FaqsView.vue')
const FeaturesTestView = () => import('../views/FeaturesTestView.vue')
const LegalNoticeView = () => import('../views/LegalNoticeView.vue')
const PrivacyView = () => import('../views/PrivacyView.vue')
const PlansView = () => import('../views/PlansView.vue')
const PlanNewView = () => import('../views/PlanNewView.vue')
const PlanTemplateView = () => import('../views/PlanTemplateView.vue')
const PlanCustomInfoView = () => import('../views/PlanCustomInfoView.vue')
const PlanBuilderView = () => import('../views/PlanBuilderView.vue')
const PlanImportView = () => import('../views/PlanImportView.vue')
const PlanDetailView = () => import('../views/PlanDetailView.vue')
const WodListView = () => import('../views/WodListView.vue')
const WodBuilderView = () => import('../views/WodBuilderView.vue')
const WodTodayView = () => import('../views/WodTodayView.vue')
const WodHistoryView = () => import('../views/WodHistoryView.vue')
const WodWorkoutHistoryView = () => import('../views/WodWorkoutHistoryView.vue')
const AdminFeedbackView = () => import('../views/AdminFeedbackView.vue')

const routes = [
  {
    path: '/',
    name: 'welcome',
    component: WelcomeView,
    meta: { requiresAuth: false, layout: 'public' }
  },
  {
    path: '/get-the-app',
    name: 'get-the-app',
    component: GetTheAppView,
    meta: { requiresAuth: false, layout: 'public' }
  },
  // Geschützte Routen unter AuthLayout, mit identischen (absoluten) Pfaden
  {
    path: '/',
    component: AuthLayout,
    meta: { layout: 'auth' },
    children: [
      { path: 'dashboard', name: 'dashboard', component: DashboardView },
      { path: 'stats', name: 'stats', component: StatsView },
      { path: 'exercises', name: 'exercises', component: ExercisesView },
      { path: 'settings', name: 'settings', component: SettingsView },
      { path: 'workout-builder', name: 'workout-builder', component: WorkoutBuilder },
      { path: 'quick-workout-generator', name: 'quick-workout-generator', component: QuickWorkoutGeneratorView },
      { path: 'faqs', name: 'faqs', component: FaqsView },
      { path: 'plans', name: 'plans', component: PlansView },
      { path: 'plans/new', name: 'plan-new', component: PlanNewView },
      { path: 'plans/new/custom', name: 'plan-custom-info', component: PlanCustomInfoView },
      { path: 'plans/new/custom/build', name: 'plan-builder', component: PlanBuilderView },
      { path: 'plans/new/import', name: 'plan-import', component: PlanImportView },
      // Workout aus Text (Absprache Jimmy 15.12.): dieselbe Ansicht im Modus „ein Workout“
      { path: 'workout/import', name: 'workout-import', component: PlanImportView },
      { path: 'plans/new/:templateId', name: 'plan-template', component: PlanTemplateView },
      { path: 'plans/:id/edit', name: 'plan-edit', component: PlanBuilderView },
      { path: 'plans/:id', name: 'plan-detail', component: PlanDetailView },
      { path: 'wods', name: 'wods', component: WodHistoryView },
      { path: 'wods/today', name: 'wod-today', component: WodTodayView },
      { path: 'wods/list', name: 'wod-list', component: WodListView },
      { path: 'wods/builder', name: 'wod-builder', component: WodBuilderView },
      { path: 'wods/builder/:id', name: 'wod-builder-edit', component: WodBuilderView },
      { path: 'wods/:id', name: 'wod-history', component: WodWorkoutHistoryView },
      { path: 'features-test', name: 'features-test', component: FeaturesTestView },
      { path: 'workouts/:id', name: 'workout-detail', component: WorkoutDetailView }
    ]
  },
  {
    path: '/info',
    redirect: '/faqs'
  },
  {
    path: '/legal',
    name: 'legal',
    component: LegalNoticeView,
    meta: { requiresAuth: false }
  },
  {
    path: '/privacy',
    name: 'privacy',
    component: PrivacyView,
    meta: { requiresAuth: false }
  },
  {
    // Interne Admin-Übersicht für AppFeedback - bewusst außerhalb von AuthLayout/Firebase-Login,
    // da der Schutz über einen separaten Admin-Schlüssel läuft (siehe AdminFeedbackView.vue /
    // server/middleware/adminAuth.js). Kein Link in der App-Navigation, nur per direkter URL.
    path: '/admin/feedback',
    name: 'admin-feedback',
    component: AdminFeedbackView,
    meta: { requiresAuth: false }
  },
  {
    path: '/plan',
    name: 'plan',
    // Weiterleitung zum Workout-Builder
    redirect: '/workout-builder'
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

// Optional funnel: only redirect in real browsers when enabled via env flag
const isNativePlatform = () => {
  try {
    const platform = Capacitor?.getPlatform?.() ?? Capacitor?.platform
    if (platform && platform !== 'web') return true
    if (typeof location !== 'undefined' && location.protocol === 'capacitor:') return true
  } catch {}
  return false
}

async function waitForAuthHydration(authStore, getCurrentUser, timeoutMs = 1800) {
  if (authStore.initialized || authStore.isAuthenticated || getCurrentUser()) return

  await new Promise((resolve) => {
    const startedAt = Date.now()
    const tick = () => {
      if (authStore.initialized || authStore.isAuthenticated || getCurrentUser() || Date.now() - startedAt >= timeoutMs) {
        resolve()
        return
      }
      setTimeout(tick, 100)
    }
    tick()
  })
}

router.beforeEach((to, from, next) => {
  const funnelEnabled = import.meta.env?.VITE_ENABLE_WEB_FUNNEL === '1'
  if (funnelEnabled && !isNativePlatform() && to.name !== 'get-the-app') {
    return next({ name: 'get-the-app' })
  }
  next()
})

// Läuft das Workout des Tages, startet kein neues Workout (Absprache Jimmy 09.12.): Hinweis statt Navigation.
// Ein Entwurf wird über 'workout-detail' fortgesetzt und bleibt davon unberührt.
router.beforeEach((to, from) => {
  if (!WORKOUT_START_ROUTES.includes(to.name)) return true
  let blocked = false
  try { blocked = useWodTimerStore().noteBlockedWorkoutStart() } catch { blocked = false }
  if (!blocked) return true
  // Direkter Einstieg (App-Start auf dieser Adresse): zurück zum Start-Tab statt leerer Seite
  return from?.name ? false : { name: 'dashboard' }
})

// Einfache Auth-Guards
router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore()
  // Ohne Firebase-Konfiguration (Web-Version, bewusst ohne Firebase-Web-Config) wirft schon useFirebaseAuth() einen Fehler.
  // Das brach die Navigation ab und ließ auch die öffentlichen Seiten (Datenschutz, Impressum) leer: dort gilt dann
  // "niemand angemeldet".
  let firebase = null
  try { firebase = useFirebaseAuth() } catch { firebase = null }
  const getCurrentUser = () => {
    try { return firebase ? firebase.getCurrentUser() : null } catch { return null }
  }
  const getIdToken = (...args) => (firebase ? firebase.getIdToken(...args) : Promise.resolve(null))

  if (to.meta.requiresAuth !== false) {
    await waitForAuthHydration(authStore, getCurrentUser)
  }

  if (!authStore.isAuthenticated) {
    const currentUser = getCurrentUser()
    if (currentUser) {
      logger.debug('[router] restoring auth state from Firebase user')
      const token = isOnline() ? await getIdToken().catch(() => null) : null
      authStore.setUser({
        uid: currentUser.uid,
        email: currentUser.email,
        displayName: currentUser.displayName,
        photoURL: currentUser.photoURL,
        providerId: currentUser.providerData?.[0]?.providerId || null,
        // SICHERHEITSFIX: fehlte hier komplett - dadurch wurde emailVerified beim Restore auf
        // undefined gesetzt, was isAuthenticated (prüft nur "!== false") faelschlich auf true
        // kippen liess. Das umging den Email-Verifizierungs-Schutz und war zugleich Ursache
        // für das kurze "Dashboard blitzt auf und man wird sofort wieder ausgeloggt" beim
        // Registrieren (Firebase loggt beim Signup kurzzeitig echt ein, bevor signOut() greift).
        // isEffectivelyEmailVerified() statt currentUser.emailVerified direkt: Apple-Logins
        // setzen dieses Feld bei Firebase nicht zuverlässig auf true, obwohl der Account bereits
        // über Apple verifiziert ist - sonst verlieren Apple-Nutzer hier den Datenzugriff.
        emailVerified: isEffectivelyEmailVerified(currentUser)
      }, token)
    }
  }

  logger.debug('[router] navigating to', to.fullPath, 'auth:', authStore.isAuthenticated, 'initialized:', authStore.initialized)

  // Public routes bleiben immer zugänglich
  if (to.name === 'welcome' || to.meta.requiresAuth === false) {
    // Wenn bereits eingeloggt und auf /, direkt ins Dashboard
    if (to.name === 'welcome' && authStore.isAuthenticated) {
      logger.debug('[router] already authenticated, redirecting from welcome to dashboard')
      return next({ name: 'dashboard' })
    }
    return next()
  }

  // Für alle anderen Routen: Auth erforderlich
  if (!authStore.isAuthenticated) {
    logger.debug('[router] not authenticated, redirecting to welcome with redirect query')
    return next({ name: 'welcome', query: { redirect: to.fullPath } })
  }

  // Wenn bereits authentifiziert und Store initialisiert → kein erneuter Token-Check,
  // um Navigation zwischen App-Seiten nicht mit async Firebase-Calls zu verzögern.
  if (authStore.initialized && authStore.isAuthenticated) {
    if (!isOnline()) {
      if (!authStore.isOfflineSessionValid) {
        logger.warn('[router] offline session expired or missing token, redirecting to welcome')
        authStore.clearUser()
        return next({ name: 'welcome', query: { redirect: to.fullPath, reason: 'offline-expired' } })
      }
    }
    return next()
  }

  // Defense-in-depth: nur beim ersten Init oder wenn Store-Zustand unklar
  if (!isOnline()) {
    if (!authStore.isOfflineSessionValid) {
      logger.warn('[router] offline session expired or missing token, redirecting to welcome')
      authStore.clearUser()
      return next({ name: 'welcome', query: { redirect: to.fullPath, reason: 'offline-expired' } })
    }
    return next()
  }

  const realUser = getCurrentUser()
  let token = null
  try {
    token = await getIdToken()
  } catch { token = null }
  if (!realUser || !token) {
    logger.warn('[router] Auth store out of sync with Firebase (user/token missing). Forcing sign-out redirect.')
    authStore.clearUser()
    return next({ name: 'welcome', query: { redirect: to.fullPath } })
  }

  next()
})

export default router
