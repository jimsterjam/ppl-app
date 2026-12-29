import { createApp } from 'vue'
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css'
import './style.css'
import App from './App.vue'
import { createPinia } from 'pinia'
import router from './router'
import { createI18nInstance } from './i18n'
import { useThemeStore } from './stores/themeStore'
import { useSubscriptionStore } from './stores/subscriptionStore'
import { useMonthlyReportStore } from './stores/monthlyReportStore'
import { useWodStore } from './stores/wodStore'
import { useWodCustomStore } from './stores/wodCustomStore'
import { useWodTimerStore } from './stores/wodTimerStore'
import { useWodTodayStore } from './stores/wodTodayStore'
import { installWodRetry } from './utils/wodRetry'
import { resetUserBoundStores } from './utils/userSessionReset'
import { clearAuthTokenCache } from './utils/authToken'
import { useAuthStore } from './stores/authStore'
import { useUserStore } from './stores/userStore'
import { useSettingsStore } from './stores/settingsStore'
import { startTrainingReminderSync } from './utils/trainingReminder'
import { useOnboardingStore } from './stores/onboardingStore'
import { useCoachMarkStore } from './stores/coachMarkStore'
import { useAiConsentStore } from './stores/aiConsentStore'
import { useTimerStore } from './stores/timerStore'
import { useRestTimerStore } from './stores/restTimerStore'
import { useWarmupTimerStore } from './stores/warmupTimerStore'
import { useTransitionTimerStore } from './stores/transitionTimerStore'
import { useSessionStopwatchStore } from './stores/sessionStopwatch'
import { applyUserPreferences } from './utils/userPreferences'
import { initFirebaseAuth, useFirebaseAuth, isEffectivelyEmailVerified } from './utils/firebaseAuth'
import { getActiveDraft, runningWorkoutPath } from './utils/activeWorkoutDraft'
import { reconcileFavoritesWithServer } from './utils/workoutFavorites'
import { reconcileTrainingPlansWithServer } from './utils/trainingPlanStorage'
import { syncCustomExercisesWithServer } from '@/api/customExercises'
import { App as CapacitorApp } from '@capacitor/app'
import { logger } from '@/utils/logger'
import { setCacheLimits } from '@/utils/assetCache'
import { setDownloadConcurrency } from '@/utils/assetResolver'
import { setupAutoSync, processSyncQueue } from '@/utils/syncManager'
import { saveWorkoutService } from '@/utils/SaveWorkoutService'
import { deleteWorkoutOffline, setMetadata, OFFLINE_WORKOUTS_UPDATED_EVENT } from '@/utils/offlineStorage'
import { processPendingAiFeedback } from '@/utils/pendingAiFeedback'
import { startFeedbackTracker, FEEDBACK_READY_EVENT } from '@/utils/feedbackTracker'
import { useToastStore } from '@/stores/toastStore'
import { stripWorkoutNameDate } from '@/utils/workoutName'
import { dismissStartSplash } from '@/utils/startSplash'
import { reapplyKeepAwake } from '@/utils/keepAwakeGuard'
import { rearmAudio } from '@/utils/timerAudio'
import { probeNativeTimerSound } from '@/utils/nativeTimerSound'
// Bewusst NICHT statisch importiert (siehe warmupExercisesArea unten): defaultExercisesLoader.js
// importiert die ~3,3MB große Übungsdatenbank (default-exercises.json) statisch - ein Top-Level-
// Import hier würde sie fest in den Haupt-Bundle-Chunk backen, obwohl sie erst gebraucht wird,
// wenn der Übungen-Bereich tatsächlich geöffnet wird (Ursache der "chunk > 500kB"-Build-Warnung).

const APP_RESUME_STATE_KEY = 'app_resume_state_v1'
const APP_RESUME_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

function setupGlobalDoubleTapZoomBlock() {
  if (typeof document === 'undefined') return

  let lastTouchEndAt = 0

  // Block browser-level zoom gesture on quick double taps.
  document.addEventListener('touchend', (event) => {
    const now = Date.now()
    if (now - lastTouchEndAt <= 320) {
      event.preventDefault()
    }
    lastTouchEndAt = now
  }, { passive: false })

  document.addEventListener('dblclick', (event) => {
    event.preventDefault()
  }, { passive: false })
}

setupGlobalDoubleTapZoomBlock()

function isRouteEligibleForResume(route) {
  const name = String(route?.name || '')
  if (!name) return false
  if (name === 'welcome' || name === 'get-the-app') return false
  return true
}

function saveResumeSnapshot(route, source = 'unknown') {
  try {
    if (!isRouteEligibleForResume(route)) return
    const fullPath = String(route?.fullPath || '').trim()
    if (!fullPath || !fullPath.startsWith('/')) return

    localStorage.setItem(APP_RESUME_STATE_KEY, JSON.stringify({
      fullPath,
      name: String(route?.name || ''),
      source,
      timestamp: Date.now()
    }))
  } catch {}
}

function readResumeSnapshot() {
  try {
    const raw = localStorage.getItem(APP_RESUME_STATE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const fullPath = String(parsed.fullPath || '').trim()
    const timestamp = Number(parsed.timestamp || 0)
    if (!fullPath || !fullPath.startsWith('/')) return null
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null
    if (Date.now() - timestamp > APP_RESUME_MAX_AGE_MS) return null
    return { fullPath, timestamp, name: String(parsed.name || '') }
  } catch {
    return null
  }
}

function clearResumeSnapshot() {
  try { localStorage.removeItem(APP_RESUME_STATE_KEY) } catch {}
}

function warmupExercisesArea() {
  const runWarmup = () => {
    // Route-/Component-Chunk vorladen, damit der Wechsel in den Übungen-Bereich direkter wirkt.
    Promise.all([
      import('./views/ExercisesView.vue'),
      import('./components/ExerciseList.vue'),
      import('@/utils/defaultExercisesLoader').then((m) => m.loadDefaultExercises()).catch(() => null)
    ]).catch(() => null)
  }

  if (typeof window === 'undefined') {
    runWarmup()
    return
  }

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => runWarmup(), { timeout: 1500 })
    return
  }

  setTimeout(runWarmup, 350)
}

// Tipp auf die Trainings-Erinnerung: kurz danach nicht die zuletzt gespeicherte Seite wiederherstellen, sondern im
// Dashboard bleiben (ein laufendes Workout hat weiterhin Vorrang).
const REMINDER_TAP_WINDOW_MS = 5000
let reminderTapAt = 0

// Laufendes Workout (aktiver Entwurf des angemeldeten Nutzers) -> Pfad der Workout-Ansicht, sonst null.
function getRunningWorkoutPath() {
  try {
    const uid = String(useFirebaseAuth().getCurrentUser?.()?.uid || useAuthStore(pinia).uid || '').trim()
    return uid ? runningWorkoutPath(getActiveDraft(uid)) : null
  } catch {
    return null
  }
}

async function tryRestoreLastRoute(reason = 'unknown') {
  const snapshot = readResumeSnapshot()
  // Laufendes Workout hat Vorrang vor dem zuletzt gespeicherten Pfad (Absprache Jimmy 23.10.).
  const runningPath = getRunningWorkoutPath()
  if (!snapshot && !runningPath) return false
  if (!runningPath && Date.now() - reminderTapAt < REMINDER_TAP_WINDOW_MS) return false

  const current = router.currentRoute.value
  const currentPath = String(current?.fullPath || '')
  const currentName = String(current?.name || '')

  // Nicht in laufende Navigation eingreifen; nur von "Start"-Routen zurücksetzen.
  const canOverrideCurrent = currentName === 'welcome' || currentName === 'dashboard' || currentPath === '/'
  if (!canOverrideCurrent) return false
  const targetPath = runningPath || snapshot.fullPath
  if (currentPath === targetPath) return false

  try {
    await router.replace(targetPath)
    logger.debug('[main] Restored last route', {
      reason,
      from: currentPath,
      to: targetPath,
      running: Boolean(runningPath),
      ageMs: snapshot ? Date.now() - snapshot.timestamp : null
    })
    return true
  } catch (error) {
    logger.warn('[main] Route restore failed', {
      reason,
      to: targetPath,
      message: error?.message || String(error)
    })
    return false
  }
}

const app = createApp(App)

// Globaler Vue-Error-Handler (bisher nicht vorhanden, siehe TESTPHASE-TESTMATRIX.md Blocker #6):
// ohne ihn führte ein unerwarteter Rendering-Fehler in einer Komponente zu einem stillen weißen
// Screen - Vue fängt den Fehler zwar intern ab (App stürzt nicht komplett ab), aber es gab
// weder ein Log noch irgendeine Nutzer-sichtbare Reaktion. Wichtig für die Testphase: Diagnose-
// Log-Export (copyDraftDebugLog in den Einstellungen) ist aktuell der einzige Weg, wie ein
// Tester-Bugreport überhaupt nachvollziehbar wird - ohne diesen Handler landet ein Komponenten-
// Fehler dort gar nicht erst im Log.
app.config.errorHandler = (err, instance, info) => {
  logger.error('💥 Unbehandelter Vue-Fehler', {
    message: err?.message || String(err),
    stack: err?.stack || null,
    componentName: instance?.$options?.name || instance?.$?.type?.name || 'unknown',
    info
  })
}

// Vue-Warnungen (z.B. fehlerhafte Props, Render-Function-Probleme) landen sonst nur in der
// Browser-Konsole und damit außerhalb des Diagnose-Log-Exports - hier zusätzlich ins
// strukturierte Logging aufgenommen, nur im Dev-Modus um Produktions-Logs nicht mit Vue-
// internen Warnungen zu fluten.
if (import.meta.env.DEV) {
  app.config.warnHandler = (msg, instance, trace) => {
    logger.warn('⚠️ Vue-Warnung', { msg, trace })
  }
}

// Timer-Töne über iOS (Plugin TimerSound) - früh prüfen, damit der erste Pausen-Gong schon darüber läuft.
probeNativeTimerSound()

const pinia = createPinia()
const i18n = createI18nInstance()
app.use(pinia)
app.use(router)
app.use(i18n)
const timerStore = useTimerStore(pinia)
timerStore.restoreState('main-init')

// KI-Feedback, das sich verzögert hat (z.B. Kaltstart auf Render), wird im Hintergrund
// nachgeladen (utils/feedbackTracker.js). Sobald es da ist: kurze Meldung, egal wo der Nutzer
// gerade ist. Kein Timeout-/Fehlertext in der Oberfläche.
window.addEventListener(FEEDBACK_READY_EVENT, (event) => {
  const name = stripWorkoutNameDate(event?.detail?.name || '')
  const t = i18n.global.t
  useToastStore(pinia).show(
    name ? t('postWorkout.feedbackReadyToastNamed', { name }) : t('postWorkout.feedbackReadyToast'),
    { type: 'success', duration: 6000 }
  )
})

// Letzten Navigationszustand fortlaufend speichern, damit die App nach Background/Screen-Off
// oder Process-Restart an derselben Stelle weiterlaufen kann.
router.afterEach((to) => {
  saveResumeSnapshot(to, 'afterEach')
})

// Asset-Cache Limits/Concurrency (optional via env)
const maxBytesEnv = Number(import.meta.env.VITE_ASSET_CACHE_MAX_BYTES)
const maxItemsEnv = Number(import.meta.env.VITE_ASSET_CACHE_MAX_ITEMS)
setCacheLimits({
  maxBytes: Number.isFinite(maxBytesEnv) ? maxBytesEnv : undefined,
  maxItems: Number.isFinite(maxItemsEnv) ? maxItemsEnv : undefined
})
setDownloadConcurrency(import.meta.env.VITE_ASSET_DOWNLOAD_CONCURRENCY)

// Async bootstrap für Firebase
async function bootstrapAuth() {
  await initFirebaseAuth() // <---- unbedingt zuerst

  const { onAuthStateChanged, getIdToken, getCurrentUser, handleRedirectResult } = useFirebaseAuth()
  const authStore = useAuthStore(pinia)
  const userStore = useUserStore(pinia)
  const settingsStore = useSettingsStore(pinia)
  const onboardingStore = useOnboardingStore(pinia)
  const coachMarkStore = useCoachMarkStore(pinia)
  const aiConsentStore = useAiConsentStore(pinia)
  const accountSubscriptionStore = useSubscriptionStore(pinia)
  const accountMonthlyReportStore = useMonthlyReportStore(pinia)
  const accountWodStore = useWodStore(pinia)
  const accountWodTimerStore = useWodTimerStore(pinia)
  const accountWodTodayStore = useWodTodayStore(pinia)
  const accountWodCustomStore = useWodCustomStore(pinia)
  // Offene Tages-Workout-Änderungen nachsenden, sobald wieder Netz da ist oder die App zurück im Vordergrund ist
  installWodRetry(accountWodStore)
  let lastUid = authStore.uid || null
  // Einstellungen gehören zum Konto (utils/userScopedStorage.js): bei Anmeldung laden, beim Abmelden auf Standard.
  const applyAccountPreferences = (uid) => applyUserPreferences(uid, {
    theme: useThemeStore(pinia),
    settings: settingsStore,
    restTimer: useRestTimerStore(pinia),
    warmupTimer: useWarmupTimerStore(pinia),
    transitionTimer: useTransitionTimerStore(pinia),
    stopwatch: useSessionStopwatchStore(pinia),
    timer: useTimerStore(pinia),
    i18n
  })
  // Token des bisherigen Kontos überall vergessen: Zwischenspeicher in authToken.js UND der Ersatz im authStore.
  const dropAccountTokens = () => {
    clearAuthTokenCache()
    authStore.dropToken()
  }

  logger.debug('[main] Initializing auth listener, store auth state:', authStore.isAuthenticated)

  // Globale Warteschlange für nachträgliche KI-Analysen (siehe pendingAiFeedback.js):
  // bisher lief der erneute Versuch nur innerhalb von PostWorkoutSummary.vue und ging verloren,
  // sobald diese Ansicht verlassen wurde, bevor die temporäre Workout-ID real aufgelöst war.
  // Jetzt app-weit registriert - läuft unabhängig davon, ob die Zusammenfassung noch offen ist.
  window.addEventListener(OFFLINE_WORKOUTS_UPDATED_EVENT, () => {
    processPendingAiFeedback().catch((error) => {
      logger.warn('[main] processPendingAiFeedback (Event) fehlgeschlagen:', error)
    })
  })

  onAuthStateChanged(async (user) => {
    logger.debug('[main] Firebase auth state changed:', user ? user.uid : 'null')
    if (user) {
      const accountChanged = lastUid !== user.uid
      if (lastUid && lastUid !== user.uid) {
        userStore.$reset()
      }
      // Bei jeder Anmeldung mit geänderter Nutzer-ID, auch beim ersten Rückruf nach einem Kaltstart ohne gemerktes Konto:
      // die lokalen Zwischenspeicher (Plan, Nutzung, Token) können zu einem früheren Konto gehören.
      if (accountChanged) {
        resetUserBoundStores({ subscription: accountSubscriptionStore, monthlyReports: accountMonthlyReportStore, wod: accountWodStore, wodTimer: accountWodTimerStore, wodToday: accountWodTodayStore, wodCustom: accountWodCustomStore, clearAuthToken: dropAccountTokens })
      }
      lastUid = user.uid
      applyAccountPreferences(user.uid)
      // Laufenden Workout-Timer dieses Kontos app-weit wiederherstellen (Wecker-Texte zuerst), nicht erst beim Öffnen der Dashboard-Zeile
      accountWodTimerStore.setAlarmTexts({ title: i18n.global.t('wod.timer.alarmTitle'), body: i18n.global.t('wod.timer.alarmBody'), stopLabel: i18n.global.t('wod.timer.alarmStop') })
      accountWodTimerStore.hydrate()
      accountWodTodayStore.hydrate()
      // Account-spezifische Daten (avatar, username) für diesen User laden
      settingsStore.switchUser(user.uid)
      // Onboarding-Status (5-seitiger Einführungsflow) - lädt zunächst den lokalen Cache für
      // diese UID, siehe onboardingStore.js.
      onboardingStore.switchUser(user.uid)
      coachMarkStore.switchUser(user.uid)
      aiConsentStore.switchUser(user.uid)
      const token = await getIdToken().catch((err) => {
        logger.warn('[main] Failed to fetch ID token:', err)
        return null
      })
      authStore.setUser({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        // Für die Konto-Info-Anzeige in den Einstellungen (welcher Login-Anbieter gerade aktiv
        // ist) - hilft Nutzern zu erkennen, dass E-Mail/Passwort-, Google- und Apple-Logins bei
        // Firebase eigenständige, nicht automatisch verknüpfte Konten sind.
        providerId: user.providerData?.[0]?.providerId || null,
        // Sicherheitsfix: fehlte bisher komplett - isAuthenticated in authStore.js prüft das
        // jetzt zusätzlich, damit ein Firebase-Session-Objekt mit emailVerified=false (egal auf
        // welchem Weg zustande gekommen) nicht automatisch vollen App-Zugriff gewährt.
        // isEffectivelyEmailVerified() behandelt Apple/Google-Logins zusätzlich als verifiziert,
        // auch wenn Firebase user.emailVerified dafür nicht zuverlässig auf true setzt (siehe
        // Kommentar in firebaseAuth.js) - sonst verlieren genau diese Nutzer den Datenzugriff.
        emailVerified: isEffectivelyEmailVerified(user),
      }, token)

      // Neues Konto (Anmeldung nach Abmeldung oder Kontowechsel): Plan und Kontingent frisch vom Server holen, statt auf eine
      // spätere Ansicht zu warten (die Kontingent-Karte erscheint z. B. nur, wenn der Plan schon als "free" bekannt ist).
      if (accountChanged && token) {
        accountSubscriptionStore.checkSubscription(null, { force: true }).catch(() => {})
      }

      if (token) {
        logger.debug('[main] Trigger processSyncQueue after auth', {
          uid: user.uid,
          hasToken: !!token
        })
        processSyncQueue(token).catch((error) => {
          logger.warn('[main] processSyncQueue after auth failed:', error)
        })

        // Favoriten-Workouts liefen bisher rein lokal (localStorage) - bei Geräteverlust,
        // Neuinstallation oder UID-Wechsel (z.B. Apple-Sign-In-Fall) gingen sie verloren.
        // Beim Login jetzt zusätzlich mit dem Server abgleichen (Server-Favoriten lokal
        // ergänzen, lokale Favoriten nachliefern, die der Server noch nicht kennt).
        if (authStore.isAuthenticated) {
          reconcileFavoritesWithServer(user.uid, token)
            .then((result) => {
              logger.debug('[main] Favoriten-Abgleich abgeschlossen', result)
            })
            .catch((error) => {
              logger.warn('[main] Favoriten-Abgleich fehlgeschlagen:', error)
            })

          // Trainingspläne: gleiche Idee wie bei den Favoriten (Restore nach Neuinstallation, Nachliefern bei Offline-Anlage).
          reconcileTrainingPlansWithServer(user.uid, token)
            .then((result) => {
              logger.debug('[main] Trainingspläne abgeglichen', result)
              if (result?.pulled) window.dispatchEvent(new Event('fbe:plans-changed'))
            })
            .catch((error) => logger.warn('[main] Plan-Abgleich fehlgeschlagen:', error))

          // Eigene Übungen: nach Neuinstallation/Gerätewechsel vom Server holen, offline angelegte nachliefern.
          syncCustomExercisesWithServer(token, user.uid)
            .then((result) => logger.debug('[main] Eigene Übungen abgeglichen', result))
            .catch((error) => logger.warn('[main] Abgleich eigener Übungen fehlgeschlagen:', error))

          // Falls beim letzten App-Ende noch nachträgliche KI-Analysen offen waren (z.B. App
          // wurde geschlossen, bevor eine temporäre Workout-ID real aufgelöst wurde), hier
          // einmal pro Login/App-Start nachholen statt auf das nächste Sync-Event zu warten.
          processPendingAiFeedback().catch((error) => {
            logger.warn('[main] processPendingAiFeedback (Start) fehlgeschlagen:', error)
          })

          // Verzögerte KI-Feedbacks nachladen (läuft danach app-weit weiter, siehe feedbackTracker.js).
          startFeedbackTracker()

          // Onboarding-Status mit dem Server abgleichen (geräteübergreifend konsistent, siehe
          // onboardingStore.js) - fire-and-forget, App.vue zeigt den Flow erst, sobald
          // statusReady true ist.
          onboardingStore.syncFromServer(token).catch((error) => {
            logger.warn('[main] onboardingStore.syncFromServer fehlgeschlagen:', error)
          })
          aiConsentStore.syncFromServer(token)
        }
      } else {
        logger.warn('[main] No token after auth state change, starte trotzdem Sync-Versuch', {
          uid: user.uid
        })
        processSyncQueue().catch((error) => {
          logger.warn('[main] processSyncQueue without initial token failed:', error)
        })
      }
      // If the app currently shows the welcome page, navigate to target immediately to avoid race conditions.
      // Wichtig: nur wenn authStore.isAuthenticated auch wirklich true ist (also E-Mail verifiziert) -
      // sonst würde z.B. direkt nach der Registrierung (Firebase loggt den neuen, noch unverifizierten
      // User kurzzeitig automatisch ein) unnötig Richtung Dashboard navigiert und sofort wieder zurück
      // zur Welcome-Seite gebounct, was als kurzes "Dashboard blitzt auf" sichtbar war.
      try {
        if (!authStore.isAuthenticated) {
          // E-Mail noch nicht verifiziert (z.B. gerade erst registriert) - keine Navigation
          // auslösen, sonst blitzt kurz das Dashboard auf, bevor der Router-Guard wieder zurück
          // zur Welcome-Seite schickt.
          logger.debug('[main] Firebase user present but not yet verified/authenticated - skipping auto-redirect')
        } else {
          const current = router.currentRoute.value
          if (current && current.name === 'welcome') {
            const redirect = current.query?.redirect
            const restored = await tryRestoreLastRoute('auth-state-welcome')
            const target = (typeof redirect === 'string' && redirect.startsWith('/'))
              ? redirect
              : (restored ? null : '/dashboard')
            logger.debug('[main] User signed in and current route is welcome — navigating to', target)
            if (target) {
              router.replace(target).catch(() => {})
            }
          } else {
            await tryRestoreLastRoute('auth-state-general')
          }
        }
      } catch (e) {
        logger.warn('[main] auto-redirect after sign-in failed:', e)
      }
    } else {
      lastUid = null
      applyAccountPreferences(null)
      settingsStore.switchUser(null)
      onboardingStore.switchUser(null)
      coachMarkStore.endSession()
      coachMarkStore.switchUser(null)
      aiConsentStore.switchUser(null)
      authStore.clearUser()
      userStore.$reset()
      resetUserBoundStores({ subscription: accountSubscriptionStore, monthlyReports: accountMonthlyReportStore, wod: accountWodStore, wodTimer: accountWodTimerStore, wodToday: accountWodTodayStore, wodCustom: accountWodCustomStore, clearAuthToken: dropAccountTokens })
      clearResumeSnapshot()
    }
  })

  // Helper mit Logging für Redirect-Ergebnis
  const processRedirectResult = async (source) => {
    try {
      logger.debug('[main] handleRedirectResult start (source:', source, ')')
      const res = await handleRedirectResult()
      if (res?.user) {
        logger.debug('[main] handleRedirectResult success, user:', res.user.uid, 'provider:', res.providerId)
      } else {
        logger.debug('[main] handleRedirectResult no user returned (source:', source, ')')
      }
    } catch (err) {
      logger.warn('[main] handleRedirectResult error (source:', source, '):', err?.message || err)
    }
  }

  // iOS Redirect-Fluss nach App-Start sicher abschließen
  processRedirectResult('startup')

  // Falls die App aus dem Redirect (Safari/WKWebView) zurückkehrt, erneut Result abholen
  CapacitorApp.addListener('appUrlOpen', async (data) => {
    logger.debug('[main] appUrlOpen event', data)
    await processRedirectResult('appUrlOpen')
  })
}

bootstrapAuth()

// Trainings-Erinnerung (Absprache Jimmy 11.11.): nächste Mitteilung bei Änderungen und beim Zurückkehren neu planen.
startTrainingReminderSync({
  authStore: useAuthStore(pinia),
  userStore: useUserStore(pinia),
  settingsStore: useSettingsStore(pinia),
  i18n,
  onTap: () => {
    reminderTapAt = Date.now()
    if (getRunningWorkoutPath()) return
    router.push({ name: 'dashboard' }).catch(() => {})
  },
  capacitorApp: CapacitorApp
})

// App-Lifecycle: Beim Verlassen Zustand sichern, beim Zurückkehren ggf. wiederherstellen.
CapacitorApp.addListener('appStateChange', async ({ isActive }) => {
  try {
    timerStore.setAppActive(isActive)
    if (!isActive) {
      saveResumeSnapshot(router.currentRoute.value, 'appState-inactive')
      timerStore.persistState(true, 'appState-inactive')
      return
    }
    // Bildschirm-an-Sperre (Stoppuhr/Pausentimer) nach App-Wechsel neu setzen.
    reapplyKeepAwake()
    // iOS stoppt den Ton im Hintergrund - wieder aufwecken, sonst bleibt der Pausen-Gong stumm.
    rearmAudio()
    await tryRestoreLastRoute('appState-active')
    timerStore.restoreState('appState-active')
  } catch {}
})

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      timerStore.setAppActive(false)
      saveResumeSnapshot(router.currentRoute.value, 'visibility-hidden')
      timerStore.persistState(true, 'visibility-hidden')
    } else {
      timerStore.setAppActive(true)
      reapplyKeepAwake()
      rearmAudio()
    }
  })
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    saveResumeSnapshot(router.currentRoute.value, 'beforeunload')
    timerStore.persistState(true, 'beforeunload')
  })
}

// Theme initial anwenden
const themeStore = useThemeStore()
themeStore.applyCurrent()

// Subscription Status beim App-Start laden
const subscriptionStore = useSubscriptionStore()
subscriptionStore.checkSubscription()

// Reconciliation: wenn syncManager ein offline_xxx Workout erfolgreich zum Server pusht,
// wird der lokale Store-Eintrag durch den echten Server-Eintrag ersetzt.
saveWorkoutService.init(async (tempId, workout) => {
  if (!tempId || !workout?._id) return
  const userStore = useUserStore()
  const idx = userStore.workouts.findIndex(w => String(w?._id || '') === String(tempId))
  if (idx !== -1) {
    userStore.workouts.splice(idx, 1, { ...workout, _offlineCreated: false })
    logger.debug('[main] reconcileCallback: Store-Eintrag ersetzt', { tempId, realId: workout._id })
  }
  // Bug-Fix (User-Report "kein Feedback erscheint, obwohl das Workout längst synchronisiert
  // ist"): resolveRealIdFromDraftId() (workoutHelpers.js) sucht ausschließlich in
  // 'workout_map_<tempId>' (sessionStorage/IndexedDB) nach der echten Server-ID. Dieses
  // Mapping wurde bisher NUR vom schnellen 2s-Race-Pfad in userStore.js.createWorkout()
  // geschrieben - für Workouts, die stattdessen über die allgemeine Offline-Sync-Queue
  // (dieser Reconcile-Callback hier, z.B. weil das Gerät beim Speichern komplett offline war
  // oder syncManager erst deutlich später erfolgreich pusht) synchronisiert wurden, fehlte das
  // Mapping komplett. Dadurch blieb resolveRealIdFromDraftId() für diese Workouts dauerhaft
  // ergebnislos, obwohl der Workout auf dem Server längst mit echter ID existierte - jede
  // spätere KI-Analyse-Anfrage (PostWorkoutSummary.vue, pendingAiFeedback.js) blieb im
  // 'syncPending'-Zustand hängen. Gleicher Mechanismus wie in userStore.js ergänzt.
  try {
    sessionStorage.setItem(`workout_map_${tempId}`, String(workout._id))
  } catch {}
  setMetadata(`workout_map_${tempId}`, String(workout._id)).catch(() => {})
  userStore.invalidateStatsCache()
  logger.debug('[main] reconcileCallback: Stats-Cache invalidiert')
  try {
    await deleteWorkoutOffline(tempId)
    logger.debug('[main] reconcileCallback: offline_xxx aus IndexedDB gelöscht', tempId)
  } catch (e) {
    logger.warn('[main] reconcileCallback: deleteWorkoutOffline fehlgeschlagen', e?.message)
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_WORKOUTS_UPDATED_EVENT, { detail: { type: 'reconcile', tempId, realId: workout._id } }))
  }
})

setupAutoSync().catch((error) => {
  logger.warn('[main] setupAutoSync failed:', error)
})

router.isReady().then(() => {
  // Startwiederherstellung ohne Auth-Zwang: Router-Guards entscheiden final über Zugriff.
  tryRestoreLastRoute('router-ready').catch(() => {})
  warmupExercisesArea()
})

app.mount('#app')
dismissStartSplash()
