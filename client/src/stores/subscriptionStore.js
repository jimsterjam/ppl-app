/**
 * 💳 Subscription Store für Freemium/Premium Model
 * 
 * @description
 * Verwaltet Subscription-Status und Feature-Limits:
 * - Free Plan: Tracking ohne Limits, KI-Kontingent pro Monat (Server: FREE_AI_MONTHLY_LIMIT)
 * - Pro Plan (aktuell nicht kaufbar): kein KI-Limit, AI Coach, Advanced Stats
 * - Elite Plan: Alles + Personal Coaching, Priority Support
 * 
 * @features
 * - Feature-Gating (hasFeature Checks)
 * - Usage Tracking (Workouts diese Woche/Monat)
 * - Upgrade-Flow mit Demo-Mode Fallback
 * - localStorage Persistence für Offline
 * 
 * @example
 * ```javascript
 * import { useSubscriptionStore } from '@/stores/subscriptionStore'
 * 
 * const subscription = useSubscriptionStore()
 * 
 * // Check feature flags
 * if (!subscription.hasFeature('hasAICoach')) {
 *   // Show upgrade modal
 * }
 * 
 * // Upgrade to Pro
 * await subscription.purchasePro(describedPackage)
 * ```
 * 
 * @version 1.0.0
 * @since 2025-11-06
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { logger } from '@/utils/logger'
import { getAuthToken } from '@/utils/authToken'
import { fetchSubscriptionStatus } from '@/api/subscription'
import { purchases } from '@/utils/purchases'
import { getActiveUid } from '@/utils/userScopedStorage'
import { proPurchaseVisibleFor } from '@/config/features'
import { readPlanOverrideConfig } from '@/utils/planOverrideConfig'
// Avoid calling useClerk/useAuth here: Pinia stores run outside a component setup
// context and calling useClerk() may throw. We will rely on getAuthToken()
// which falls back to window.Clerk or cached tokens.

const TRANSIENT_REQUEST_COOLDOWN_MS = 15000
let serverConfirmations = 0 // zählt erfolgreiche Serverantworten; die Aktivierung nach dem Kauf zählt nur mit einer neuen
let subscriptionCheckPromise = null
let subscriptionCooldownUntil = 0

// Erzwungener Plan und Entwickler-Überschreibung gelten nur in Entwicklungs-Builds (utils/planOverrideConfig.js).
const planOverrideConfig = readPlanOverrideConfig(import.meta.env)
if (planOverrideConfig.ignoredInProduction) {
  logger.warn('[subscription] VITE_FORCE_PLAN / VITE_ENABLE_DEV_PLAN_OVERRIDE sind gesetzt, werden im Produktions-Build aber ignoriert.')
}
const ENV_FORCE_PLAN = planOverrideConfig.forcedPlan || ''
const isValidForcedPlan = Boolean(ENV_FORCE_PLAN)
const DEV_PLAN_OVERRIDE_ENABLED = planOverrideConfig.devOverrideEnabled

function isTransientRequestError(error) {
  const status = Number(error?.statusCode || error?.response?.status || error?.context?.originalError?.response?.status || 0)
  const code = String(error?.code || error?.context?.originalError?.code || '')
  return status === 0 || [502, 503, 504].includes(status) || code === 'ECONNABORTED' || code === 'ERR_NETWORK'
}

export const useSubscriptionStore = defineStore('subscription', () => {
  const DEV_PLAN_KEY = 'bro_split_dev_plan'
  const USAGE_KEY = 'bro_split_usage'
  const subscription = ref({
    plan: 'free',
    persistedPlan: 'free',
    planSource: 'db',
    status: 'active',
    billingCycle: null,
    trial: false,
    expiresAt: null,
    features: []
  })
  
  const createDefaultUsage = () => ({
    workoutsThisWeek: 0,
    workoutsThisMonth: 0,
    totalWorkouts: 0,
    lastWorkoutDate: null,
    // KI-Kontingent (server/utils/aiQuota.js): Willkommenskontingent in den ersten Tagen, danach ein Monatskontingent.
    // "Monthly"-Felder beschreiben immer den AKTUELLEN Topf. Default-Limit hier nur ein Platzhalter bis zur ersten
    // echten Server-Antwort (checkSubscription).
    aiMonthlyCount: 0,
    aiMonthlyLimit: 30,
    aiMonthWindowStart: null,
    aiPhase: 'monthly',
    aiResetsAt: null,
    aiRegularLimit: null,
    quickGenerationsThisMonth: 0,
    quickGenerationMonth: null
  })

  const usage = ref(createDefaultUsage())
  
  const limits = ref({
    free: {
      maxQuickGenerationsPerMonth: 3,
      maxFriends: 5,
      hasAICoach: false,
      hasAdvancedStats: false,
      hasWorkoutSharing: false,
      hasCustomTemplates: false
    },
    pro: {
      maxQuickGenerationsPerMonth: -1,
      maxFriends: 50,
      hasAICoach: true,
      hasAdvancedStats: true,
      hasWorkoutSharing: true,
      hasCustomTemplates: true
    },
    elite: {
      maxQuickGenerationsPerMonth: -1,
      maxFriends: -1, // unlimited
      hasAICoach: true,
      hasAdvancedStats: true,
      hasWorkoutSharing: true,
      hasCustomTemplates: true,
      hasPersonalCoaching: true,
      hasPrioritySupport: true
    }
  })
  
  const devPlanOverride = ref(localStorage.getItem(DEV_PLAN_KEY))

  const getMonthKey = () => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  }

  const persistUsage = () => {
    try {
      localStorage.setItem(USAGE_KEY, JSON.stringify(usage.value))
    } catch {}
  }

  const ensureQuickGeneratorMonthWindow = () => {
    const monthKey = getMonthKey()
    if (usage.value.quickGenerationMonth !== monthKey) {
      usage.value.quickGenerationMonth = monthKey
      usage.value.quickGenerationsThisMonth = 0
      persistUsage()
    }
  }

  const buildPlanSnapshot = (planType) => {
    const validPlan = ['free', 'pro', 'elite'].includes(planType) ? planType : 'free'
    return {
      plan: validPlan,
      persistedPlan: validPlan,
      planSource: 'local',
      status: 'active',
      billingCycle: validPlan === 'free' ? null : 'monthly',
      expiresAt: validPlan === 'free' ? null : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      features: []
    }
  }

  const applyPlan = (planType, { persist = true, reason = 'manual' } = {}) => {
    const snapshot = buildPlanSnapshot(planType)
    subscription.value = snapshot
    if (persist) {
      localStorage.setItem('bro_split_subscription', JSON.stringify(snapshot))
    }
    logger.debug(`📦 Subscription plan set to ${snapshot.plan} (${reason})`)
    return snapshot
  }

  // Kontowechsel (Absprache Jimmy 05.11.): Plan, Nutzung und die lokalen Zwischenspeicher gehören zum bisherigen Konto. Ohne
  // Zurücksetzen erbt ein anderes Konto in derselben Sitzung dessen Plan (z. B. Pro: dann fehlt die Kontingent-Karte, und
  // echte Monatsberichte erscheinen). Antworten einer noch laufenden Abfrage des alten Kontos werden verworfen.
  let userEpoch = 0
  const resetForUserChange = () => {
    userEpoch += 1
    try {
      localStorage.removeItem('bro_split_subscription')
      localStorage.removeItem(USAGE_KEY)
    } catch {}
    subscription.value = buildPlanSnapshot('free')
    usage.value = createDefaultUsage()
    subscriptionCooldownUntil = 0
    // Kauf-Zuordnung der App lösen: ein zweites Konto auf dem Gerät darf nichts vom ersten erben.
    void purchases.signOut()
    subscriptionCheckPromise = null
  }

  // Subscription Status checken
  const checkSubscription = async (planOverride = null, options = {}) => {
    const force = options?.force === true
    const epoch = userEpoch
    const effectiveForcedPlan = isValidForcedPlan ? ENV_FORCE_PLAN : null

    try {
      const savedUsage = localStorage.getItem(USAGE_KEY)
      if (savedUsage) {
        usage.value = {
          ...usage.value,
          ...JSON.parse(savedUsage)
        }
      }
    } catch {}

    const savedSubscription = localStorage.getItem('bro_split_subscription')
    if (savedSubscription) {
      subscription.value = JSON.parse(savedSubscription)
      if (effectiveForcedPlan && limits.value[effectiveForcedPlan]) {
        applyPlan(effectiveForcedPlan, { persist: false, reason: 'env-force-bootstrap' })
      }
    } else {
      applyPlan(effectiveForcedPlan || planOverride || 'free', { persist: true, reason: effectiveForcedPlan ? 'env-force-bootstrap' : 'bootstrap' })
    }

    if (subscriptionCheckPromise) {
      return subscriptionCheckPromise
    }

    if (!force && subscriptionCooldownUntil > Date.now()) {
      const serverControlsPlan = subscription.value?.planSource === 'override'
      const devOverride = DEV_PLAN_OVERRIDE_ENABLED ? devPlanOverride.value : null
      const effectiveOverride = effectiveForcedPlan || planOverride || devOverride
      if (!serverControlsPlan && effectiveOverride && limits.value[effectiveOverride]) {
        applyPlan(effectiveOverride, { persist: false, reason: effectiveForcedPlan ? 'env-force' : 'dev-override' })
      }
      ensureQuickGeneratorMonthWindow()
      return subscription.value
    }

    const request = (async () => {
      try {
        const token = await getAuthToken()
        if (token) {
          const remote = await fetchSubscriptionStatus(token)
          if (epoch !== userEpoch) return subscription.value // Konto inzwischen gewechselt: Antwort gehört zum alten Konto
          const remoteSub = remote?.subscription || null
          const remoteUsage = remote?.usage || null

          if (remoteSub && remoteSub.plan) {
            subscription.value = {
              plan: remoteSub.plan,
              persistedPlan: remoteSub.persistedPlan || remoteSub.plan,
              planSource: remoteSub.planSource || 'db',
              status: remoteSub.status || 'active',
              billingCycle: remoteSub.billingCycle || null,
              trial: remoteSub.trial === true,
              expiresAt: remoteSub.expiresAt || null,
              features: Array.isArray(remoteSub.features) ? remoteSub.features : []
            }
            localStorage.setItem('bro_split_subscription', JSON.stringify(subscription.value))
            serverConfirmations += 1 // echter Serverstatus angekommen (nicht nur der gespeicherte Stand)
          }

          if (remoteUsage) {
            usage.value = {
              ...usage.value,
              workoutsThisWeek: Number(remoteUsage.workoutsThisWeek) || 0,
              workoutsThisMonth: Number(remoteUsage.workoutsThisMonth) || 0,
              totalWorkouts: Number(remoteUsage.totalWorkouts) || 0,
              lastWorkoutDate: remoteUsage.lastWorkoutDate || null,
              aiMonthlyCount: Number(remoteUsage?.ai?.monthlyCount) || 0,
              aiMonthlyLimit: Number.isFinite(Number(remoteUsage?.ai?.monthlyLimit))
                ? Number(remoteUsage?.ai?.monthlyLimit)
                : -1,
              aiMonthWindowStart: remoteUsage?.ai?.monthWindowStart || null,
              aiPhase: remoteUsage?.ai?.phase === 'welcome' ? 'welcome' : 'monthly',
              aiResetsAt: remoteUsage?.ai?.resetsAt || null,
              aiRegularLimit: Number.isFinite(Number(remoteUsage?.ai?.regularMonthlyLimit)) ? Number(remoteUsage.ai.regularMonthlyLimit) : null
            }
            persistUsage()
          }
          subscriptionCooldownUntil = 0
        }
      } catch (error) {
        // Fehler einer Abfrage des alten Kontos dürfen weder die Sperrzeit noch den Zustand des neuen Kontos beeinflussen.
        if (epoch === userEpoch && isTransientRequestError(error)) {
          subscriptionCooldownUntil = Date.now() + TRANSIENT_REQUEST_COOLDOWN_MS
        }
        logger.warn('⚠️ Subscription status fallback to local cache:', error?.message)
      }
      if (epoch !== userEpoch) return subscription.value

      const serverControlsPlan = subscription.value?.planSource === 'override'
      const devOverride = DEV_PLAN_OVERRIDE_ENABLED ? devPlanOverride.value : null
      const effectiveOverride = effectiveForcedPlan || planOverride || devOverride
      if (!serverControlsPlan && effectiveOverride && limits.value[effectiveOverride]) {
        applyPlan(effectiveOverride, { persist: false, reason: effectiveForcedPlan ? 'env-force' : 'dev-override' })
      }

      ensureQuickGeneratorMonthWindow()
      return subscription.value
    })().finally(() => {
      // Nur die gerade aktive Abfrage räumt auf: nach einem Kontowechsel läuft vielleicht schon die des neuen Kontos.
      if (subscriptionCheckPromise === request) subscriptionCheckPromise = null
    })
    subscriptionCheckPromise = request

    return request
  }
  
  // Demo-Reset Funktion für Testing
  const resetToFree = () => {
    applyPlan('free', { persist: true, reason: 'reset' })
    localStorage.removeItem(DEV_PLAN_KEY)
    devPlanOverride.value = null
    logger.debug('🧪 Demo Mode: Reset to free plan')
  }
  
  // Pro kaufen: Apple bezahlt, den Zugang setzt der SERVER per Webhook (server/routes/revenueCatWebhook.js). Darum fragen
  // wir den Status nach dem Kauf mehrmals ab (der Webhook braucht meist 5 bis 60 Sekunden). Nie den Plan lokal setzen.
  const ACTIVATION_POLL_MS = 2000
  const ACTIVATION_POLL_TRIES = 15
  // `maxTries` begrenzt das Warten (Wiederherstellen ohne Kauf prüft nur einmal). Wirft nie: ein Netzfehler während des
  // Wartens heißt nicht, dass der Kauf gescheitert ist (Apple hat dann schon bezahlt) -> der Aufrufer meldet "pending".
  const waitForActivation = async (epoch, maxTries = ACTIVATION_POLL_TRIES) => {
    for (let attempt = 0; attempt < maxTries; attempt += 1) {
      if (epoch !== userEpoch) return false
      const confirmedBefore = serverConfirmations
      try {
        await checkSubscription(null, { force: true })
      } catch (error) {
        logger.warn('[subscription] Status nach dem Kauf nicht abrufbar', error?.message)
      }
      if (epoch !== userEpoch) return false
      // Nur ein wirklich vom Server bestätigter Stand zählt: ein gespeichertes "pro" (z. B. abgelaufen, offline) darf keinen Kauf bestätigen.
      if (serverConfirmations > confirmedBefore && isPremium.value) return true
      if (attempt < maxTries - 1) await new Promise((resolve) => setTimeout(resolve, ACTIVATION_POLL_MS))
    }
    return false
  }

  /** @returns {Promise<{ status: 'active'|'pending'|'cancelled' }>} 'pending' = bezahlt, Freischaltung folgt gleich */
  const purchasePro = async (described) => {
    if (!proPurchaseVisibleFor(getActiveUid())) throw new Error('Pro purchase is disabled')
    const epoch = userEpoch
    const result = await purchases.purchase(getActiveUid(), described)
    if (result === 'cancelled') return { status: 'cancelled' }
    const active = await waitForActivation(epoch)
    return { status: active ? 'active' : 'pending' }
  }

  /** Käufe dieses Apple-Kontos wiederherstellen; Pro gilt danach, sobald der Server es meldet. */
  const restorePro = async () => {
    if (!proPurchaseVisibleFor(getActiveUid())) throw new Error('Pro purchase is disabled')
    const epoch = userEpoch
    const hasPro = await purchases.restore(getActiveUid())
    // RevenueCat meldet nichts zu holen: nur noch einmal den Server fragen, nicht 30 Sekunden warten.
    const active = await waitForActivation(epoch, hasPro === false ? 1 : ACTIVATION_POLL_TRIES)
    // RevenueCat kennt das Abo, der Server noch nicht (Webhook unterwegs): "pending", nicht "nichts gefunden".
    return { status: active ? 'active' : hasPro === true ? 'pending' : 'none' }
  }

  const setDevPlanOverride = (planType) => {
    if (!planType || !limits.value[planType]) {
      return
    }
    devPlanOverride.value = planType
    localStorage.setItem(DEV_PLAN_KEY, planType)
    applyPlan(planType, { persist: false, reason: 'dev-override' })
  }

  const clearDevPlanOverride = () => {
    devPlanOverride.value = null
    localStorage.removeItem(DEV_PLAN_KEY)
    checkSubscription()
  }
  
  // Usage tracking
  const trackWorkoutCreated = () => {
    usage.value.workoutsThisWeek++
    usage.value.workoutsThisMonth++
    usage.value.totalWorkouts++
    usage.value.lastWorkoutDate = new Date().toISOString()
    persistUsage()
  }

  const trackQuickGeneration = () => {
    ensureQuickGeneratorMonthWindow()
    usage.value.quickGenerationsThisMonth += 1
    usage.value.aiMonthlyCount = (Number(usage.value.aiMonthlyCount) || 0) + 1
    persistUsage()
  }

  const applyAiUsageSnapshot = (ai = null) => {
    if (!ai || typeof ai !== 'object') return
    usage.value = {
      ...usage.value,
      aiMonthlyCount: Number(ai.monthlyCount) || 0,
      aiMonthlyLimit: Number.isFinite(Number(ai.monthlyLimit)) ? Number(ai.monthlyLimit) : -1,
      aiMonthWindowStart: ai.monthWindowStart || usage.value.aiMonthWindowStart,
      aiPhase: ai.phase === 'welcome' ? 'welcome' : 'monthly',
      aiResetsAt: ai.resetsAt || usage.value.aiResetsAt,
      aiRegularLimit: Number.isFinite(Number(ai.regularMonthlyLimit)) ? Number(ai.regularMonthlyLimit) : usage.value.aiRegularLimit
    }
    persistUsage()
  }
  
  // Feature-Checks
  
  
  const hasFeature = computed(() => (featureName) => {
    const currentLimits = limits.value[subscription.value.plan]
    return currentLimits[featureName] || false
  })
  
  const isPremium = computed(() => {
    return subscription.value.plan !== 'free'
  })
  
  const isElite = computed(() => {
    return subscription.value.plan === 'elite'
  })
  

  const canUseQuickGenerator = computed(() => {
    if (subscription.value.plan !== 'free') return true
    const limit = Number(usage.value.aiMonthlyLimit)
    if (!Number.isFinite(limit) || limit < 0) return true
    return (Number(usage.value.aiMonthlyCount) || 0) < limit
  })

  const quickGenerationsRemaining = computed(() => {
    if (subscription.value.plan !== 'free') return Infinity
    const limit = Number(usage.value.aiMonthlyLimit)
    if (!Number.isFinite(limit) || limit < 0) return Infinity
    return Math.max(0, limit - (Number(usage.value.aiMonthlyCount) || 0))
  })

  // Nächster Monatsbeginn (UTC) nach dem gespeicherten Fenster-Start - ersetzt die alte
  // "+7 Tage"-Schätzung, die noch vom wöchentlichen Kontingent stammte und nach der Umstellung
  // auf ein monatliches Fenster ein falsches (viel zu frühes) Reset-Datum angezeigt hätte.
  const quickGeneratorResetDate = computed(() => {
    // Der Server nennt das Datum, an dem das Kontingent wieder voll ist bzw. das Monatskontingent beginnt.
    const serverDate = usage.value.aiResetsAt ? new Date(usage.value.aiResetsAt) : null
    if (serverDate && !Number.isNaN(serverDate.getTime())) return serverDate
    const startRaw = usage.value.aiMonthWindowStart
    const start = startRaw ? new Date(startRaw) : null
    if (start && !Number.isNaN(start.getTime())) {
      const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1, 0, 0, 0, 0))
      return end
    }
    const now = new Date()
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0))
  })

  // Verbleibende KI-Anfragen dieses Monats (Generator und Feedback teilen sich ein Kontingent); Infinity = unbegrenzt.
  const aiRequestsRemaining = quickGenerationsRemaining
  const aiRequestsLimit = computed(() => {
    if (subscription.value.plan !== 'free') return Infinity
    const limit = Number(usage.value.aiMonthlyLimit)
    return !Number.isFinite(limit) || limit < 0 ? Infinity : limit
  })

  const quickGenerationsUsedThisMonth = computed(() => {
    return Number(usage.value.aiMonthlyCount) || 0
  })
  

  const hasDevOverride = computed(() => !!devPlanOverride.value)
  
  // Pricing
  const pricing = ref({
    pro: {
      monthly: 4.99,
      yearly: 49.99,
      features: [
        'Unlimited Workouts',
        'AI Coach Recommendations',
        'Advanced Stats & Analytics',
        'Workout Sharing',
        'Custom Templates',
        'Up to 50 Friends'
      ]
    },
    elite: {
      monthly: 9.99,
      yearly: 99.99,
      features: [
        'Everything in Pro',
        'Unlimited Friends',
        'Personal Coaching Insights',
        'Priority Support',
        'Early Access to Features',
        'Export Data'
      ]
    }
  })
  
  // Anzahl erfolgreicher Serverantworten (nur zum Vergleich vorher/nachher: kam der Abo-Status wirklich vom Server?)
  const serverConfirmationCount = () => serverConfirmations

  return {
    // State
    subscription,
    usage,
    limits,
    pricing,
    devPlanOverride,
    resetForUserChange,
    
    // Actions
    checkSubscription,
    serverConfirmationCount,
    purchasePro,
    restorePro,
    trackWorkoutCreated,
    trackQuickGeneration,
    applyAiUsageSnapshot,
    resetToFree,
    setDevPlanOverride,
    clearDevPlanOverride,
    
    // Computed
    hasFeature,
    isPremium,
    isElite,
    canUseQuickGenerator,
    quickGenerationsRemaining,
    aiRequestsRemaining,
    aiRequestsLimit,
    quickGeneratorResetDate,
    quickGenerationsUsedThisMonth,
    hasDevOverride
  }
})