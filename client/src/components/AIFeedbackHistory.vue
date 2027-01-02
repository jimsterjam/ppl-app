<template>
  <div class="ai-feedback-history glass">
    <div class="header">
      <h3>{{ t('feedbackHistory.title') }}</h3>
      <AiQuotaChip />
    </div>

    <div v-if="loading && items.length === 0" class="state-message">
      <div class="spinner spin-indicator"></div>
    </div>

    <div v-else-if="error" class="state-message error">
      <p>{{ error }}</p>
      <button class="retry-btn" type="button" @click="load(1)">
        {{ t('common.retry') }}
      </button>
    </div>

    <div v-else-if="items.length === 0" class="empty-state">
      <div class="empty-icon">🤖</div>
      <p>{{ t('feedbackHistory.empty') }}</p>
    </div>

    <div v-else class="feedback-list">
      <div
        v-for="item in items"
        :id="`feedback-item-${item.workoutId}`"
        :key="item.workoutId"
        class="feedback-item"
        :class="{ expanded: expandedId === item.workoutId }"
        @click="toggle(item.workoutId)"
      >
        <div class="feedback-summary">
          <div class="feedback-info">
            <span class="feedback-name">{{ stripWorkoutNameDate(item.name) || 'Workout' }}</span>
            <span class="feedback-date">
              {{ formatDate(item.ai_generated_at || item.date) }}
              <span v-if="item.ai_feedback_kind === 'first_look' && item.ai_feedback" class="pending-badge">
                {{ t('feedbackHistory.firstLookBadge') }}
              </span>
              <span v-else-if="item.ai_feedback_kind === 'early_comparison' && item.ai_feedback" class="pending-badge">
                {{ t('feedbackHistory.earlyComparisonBadge') }}
              </span>
              <span v-else-if="item.ai_feedback_kind === 'coach_check' && item.ai_feedback" class="pending-badge">
                {{ t('feedbackHistory.coachCheckBadge') }}
              </span>
              <span v-if="item.ai_feedback_status === 'deferred'" class="pending-badge">
                {{ t('feedbackHistory.pendingBadge') }}
              </span>
              <!-- Wird noch erstellt (App lädt automatisch nach, feedbackTracker.js) bzw. konnte
                   nach 30 Min. nicht erstellt werden (dann "Erneut versuchen"). -->
              <span v-else-if="item.ai_feedback_status === 'pending'" class="pending-badge">
                {{ t('feedbackHistory.creatingBadge') }}
              </span>
              <span v-else-if="item.ai_feedback_status === 'failed'" class="pending-badge">
                {{ t('feedbackHistory.failedBadge') }}
              </span>
            </span>
          </div>
          <span class="chevron" :class="{ open: expandedId === item.workoutId }">›</span>
        </div>

        <!-- Feature "Feedback später bewerten": noch kein ai_feedback vorhanden, Nutzer hat die
             Analyse beim Speichern bewusst zurückgestellt (siehe ai_feedback_status in
             models/Workout.js) - eigener Zustand mit "Jetzt generieren"-Button statt des
             normalen Feedback-Texts, der hier ja noch gar nicht existiert. -->
        <div v-if="expandedId === item.workoutId && item.ai_feedback_status === 'deferred'" class="feedback-text pending" @click.stop>
          <p class="pending-hint">{{ t('feedbackHistory.pendingHint') }}</p>
          <p v-if="costHint" class="quota-hint" role="status">{{ costHint }}</p>
          <p v-if="generateError === item.workoutId" class="generate-error">{{ t('feedbackHistory.generateError') }}</p>
          <button
            class="generate-now-btn"
            type="button"
            :disabled="generatingId === item.workoutId"
            @click.stop="generateNow(item)"
          >
            <span v-if="generatingId === item.workoutId" class="generate-spinner spin-indicator" aria-hidden="true"></span>
            {{ generatingId === item.workoutId ? (t('feedbackHistory.generating')) : (t('feedbackHistory.generateNow')) }}
          </button>
        </div>

        <div v-else-if="expandedId === item.workoutId && item.ai_feedback_status === 'pending'" class="feedback-text pending" @click.stop>
          <p class="pending-hint">{{ t('feedbackHistory.creatingHint') }}</p>
        </div>

        <div v-else-if="expandedId === item.workoutId && item.ai_feedback_status === 'failed'" class="feedback-text pending" @click.stop>
          <p class="pending-hint">{{ t('feedbackHistory.failedHint') }}</p>
          <p v-if="costHint" class="quota-hint" role="status">{{ costHint }}</p>
          <button
            class="generate-now-btn"
            type="button"
            :disabled="generatingId === item.workoutId"
            @click.stop="generateNow(item)"
          >
            <span v-if="generatingId === item.workoutId" class="generate-spinner spin-indicator" aria-hidden="true"></span>
            {{ generatingId === item.workoutId ? t('feedbackHistory.generating') : t('feedbackHistory.retryNow') }}
          </button>
        </div>

        <div v-else-if="expandedId === item.workoutId" class="feedback-text" @click.stop>
          <AiFeedbackDeltaSummary
            v-if="item.ai_analysis_snapshot?.length > 0"
            class="feedback-delta-summary"
            :snapshot="item.ai_analysis_snapshot"
            :language="resolveFeedbackLanguage(item, locale)"
          />
          {{ item.ai_feedback }}

          <AiNoteAnswers
            v-if="item.ai_note_answers?.length > 0"
            :answers="item.ai_note_answers"
            :language="resolveFeedbackLanguage(item, locale)"
          />

          <!-- Coach-Check auf Wunsch (Absprache Jimmy 13.11.): nur selbst zusammengestellte Workouts, deren Feedback nicht
               schon ein Coach-Check ist. Ergebnis bleibt gespeichert (kein zweiter Verbrauch). -->
          <div v-if="canCoachCheck(item)" class="coach-check" @click.stop>
            <template v-if="item.ai_coach_check?.text">
              <p class="coach-check-label">{{ t('feedbackHistory.coachCheckBadge') }}</p>
              <p class="coach-check-text">{{ item.ai_coach_check.text }}</p>
            </template>
            <template v-else>
              <button
                class="generate-now-btn"
                type="button"
                :disabled="coachCheckingId === item.workoutId"
                @click.stop="requestCoachCheckFor(item)"
              >
                <span v-if="coachCheckingId === item.workoutId" class="generate-spinner spin-indicator" aria-hidden="true"></span>
                {{ coachCheckingId === item.workoutId ? t('feedbackHistory.coachCheckLoading') : t('feedbackHistory.coachCheckButton') }}
              </button>
              <p class="coach-check-hint">{{ t('feedbackHistory.coachCheckHint') }}</p>
              <p v-if="coachCheckError === item.workoutId" class="generate-error" role="alert">{{ t('feedbackHistory.coachCheckError') }}</p>
            </template>
          </div>

          <AiFeedbackRatingWidget
            :workout-id="String(item.workoutId)"
            :exercise-names="(item.ai_analysis_snapshot || []).map(e => e.exercise)"
          />

          <button
            class="share-btn"
            type="button"
            :aria-label="t('feedbackHistory.share')"
            @click.stop="shareFeedback(item)"
          >
            <Share2 class="share-icon" aria-hidden="true" />
            <span>{{ t('feedbackHistory.share') }}</span>
          </button>
        </div>
      </div>

      <button
        v-if="hasMore"
        class="load-more-btn"
        type="button"
        :disabled="loading"
        @click.stop="loadMore"
      >
        {{ loading ? (t('common.loading')) : (t('feedbackHistory.loadMore')) }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { stripWorkoutNameDate } from '@/utils/workoutName'
import { Share2 } from 'lucide-vue-next'
import { Share } from '@capacitor/share'
import { generateFeedbackShareImage } from '@/utils/feedbackShareImage'
import { trackPendingFeedback } from '@/utils/feedbackTracker'
import { REQUEST_TIMEOUT_MS } from '@/utils/feedbackRetryRules'
import AiQuotaChip from '@/components/AiQuotaChip.vue'
import AiFeedbackDeltaSummary from '@/components/AiFeedbackDeltaSummary.vue'
import AiNoteAnswers from '@/components/AiNoteAnswers.vue'
import { resolveFeedbackLanguage } from '@/utils/feedbackLanguage'
import AiFeedbackRatingWidget from '@/components/AiFeedbackRatingWidget.vue'
import { useFirebaseAuth } from '@/utils/firebaseAuth'
import { fetchWorkoutFeedbacks, requestAiAnalysis, requestCoachCheck } from '@/api/workouts'
import { isValidObjectId } from '@/utils/workoutHelpers'
import { logger } from '@/utils/logger'
import { getMetadata, setMetadata, AI_FEEDBACK_UPDATED_EVENT, WORKOUT_DELETED_EVENT } from '@/utils/offlineStorage'
import { useToastStore } from '@/stores/toastStore'
import { useAiConsentStore } from '@/stores/aiConsentStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { logDiagnostic } from '@/utils/diagnosticsLog'

const props = defineProps({
  // Von StatsView.vue aus route.query.highlightWorkoutId durchgereicht (siehe
  // PostWorkoutSummary.vue -> goToAnalytics()): springt beim Laden automatisch zu diesem
  // Eintrag und klappt ihn auf - v.a. für den "Zum Feedback-Verlauf"-Button beim Feature
  // "Feedback später bewerten" gedacht, damit der Nutzer den gerade zurückgestellten Eintrag
  // nicht erst in der Liste suchen muss.
  highlightWorkoutId: {
    type: String,
    default: ''
  }
})

const { t, locale } = useI18n()
const { getIdToken, getCurrentUser } = useFirebaseAuth()
const toast = useToastStore()
const aiConsent = useAiConsentStore()
const subscriptionStore = useSubscriptionStore()

// Gratis-Tarif: eine (Neu-)Auswertung kostet 1 KI-Anfrage (Absprache Jimmy 24.10.).
const costHint = computed(() => {
  if (!Number.isFinite(subscriptionStore.aiRequestsLimit)) return ''
  if (subscriptionStore.aiRequestsRemaining <= 0) return t('quota.exhausted')
  return t('quota.costHint', { remaining: subscriptionStore.aiRequestsRemaining, limit: subscriptionStore.aiRequestsLimit })
})

// Initial nur die letzten 5 Analysen laden - abgeschlossene Analysen ändern sich nie wieder,
// ältere holt sich der Nutzer bei Bedarf explizit über "Mehr laden" (loadMore()).
const FEEDBACK_PAGE_SIZE = 5

// Kürzerer Timeout als der globale 25s-Default (siehe api/workouts.js) - diese Liste läuft
// hier meist als Hintergrund-Refresh hinter bereits sichtbaren Cache-Daten, es lohnt sich
// nicht, bei einem kalt startenden Server minutenlang zu warten, bevor der Nutzer eine
// Fehler-/Retry-Möglichkeit sieht.
const FEEDBACK_TIMEOUT_MS = 12000

const items = ref([])
const loading = ref(false)
const error = ref(null)
const page = ref(1)
const hasMore = ref(false)
const expandedId = ref(null)

// User-Report: nach dem Löschen eines Workouts in den Stats blieb dessen KI-Feedback hier stehen.
// Gelöschte Workouts werden sofort ausgeblendet und auch aus später eintreffenden Server-/Cache-
// Ständen herausgefiltert (ein bereits laufender Refresh könnte sie sonst kurz zurückbringen).
const deletedWorkoutIds = new Set()

function withoutDeleted(list) {
  if (!deletedWorkoutIds.size) return list
  return list.filter((item) => !deletedWorkoutIds.has(String(item?.workoutId || '')))
}
// Coach-Check auf Wunsch (Knopf im aufgeklappten Feedback)
const coachCheckingId = ref(null)
const coachCheckError = ref(null)

/** Knopf bzw. Ergebnis nur bei selbst zusammengestellten Workouts, deren Feedback nicht schon ein Coach-Check ist. */
function canCoachCheck(item) {
  return item?.origin === 'manual' && item?.ai_feedback_kind !== 'coach_check'
}

async function requestCoachCheckFor(item) {
  if (coachCheckingId.value) return
  if (!isValidObjectId(item.workoutId)) {
    coachCheckError.value = item.workoutId
    return
  }
  if (!(await aiConsent.request())) return
  coachCheckingId.value = item.workoutId
  coachCheckError.value = null
  try {
    const token = await getIdToken().catch(() => null)
    const data = await requestCoachCheck(String(item.workoutId), token, { timeoutMs: REQUEST_TIMEOUT_MS })
    if (data?.aiUsage) subscriptionStore.applyAiUsageSnapshot(data.aiUsage)
    if (data?.coach_check?.text) item.ai_coach_check = data.coach_check
    else coachCheckError.value = item.workoutId
    logDiagnostic('coach-check', { workoutId: item.workoutId, outcome: data?.coach_check?.text ? 'ok' : 'empty' })
  } catch (err) {
    const code = err?.response?.data?.code
    if (code === 'AI_CONSENT_REQUIRED') aiConsent.noteServerRefusal()
    if (code === 'AI_QUOTA_EXHAUSTED' && err?.response?.data?.aiUsage) subscriptionStore.applyAiUsageSnapshot(err.response.data.aiUsage)
    coachCheckError.value = item.workoutId
    const message = code === 'AI_QUOTA_EXHAUSTED'
      ? t('feedbackHistory.coachCheckQuota')
      : code === 'COACH_CHECK_NO_DATA' ? t('postWorkout.noDataFeedback') : t('feedbackHistory.coachCheckError')
    toast.show(message, { type: 'warning', duration: 3500 })
    logDiagnostic('coach-check', { workoutId: item.workoutId, outcome: 'error', code: code || null })
  } finally {
    coachCheckingId.value = null
  }
}

// Feature "Feedback später bewerten": Zustand für den manuellen "Jetzt generieren"-Button.
const generatingId = ref(null)
const generateError = ref(null)

function toggle(id) {
  expandedId.value = expandedId.value === id ? null : id
}

// Stößt die KI-Analyse manuell für ein zuvor zurückgestelltes Workout an (siehe
// ai_feedback_status === 'deferred') und aktualisiert den Eintrag in-place, sobald das
// Ergebnis da ist - kein erneutes Laden der ganzen Liste nötig.
function markCreating(item) {
  item.ai_feedback_status = 'pending'
  trackPendingFeedback(item.workoutId, { name: item.name })
}

async function generateNow(item) {
  if (generatingId.value) return
  // Sicherheitsnetz (siehe isValidObjectId-Kommentar in workoutHelpers.js): sollte item.workoutId
  // aus irgendeinem Grund keine gültige Server-ID sein (z.B. ein noch nicht synchronisierter
  // lokaler Eintrag), gar nicht erst anfragen statt eine sicher fehlschlagende Anfrage zu
  // verschicken.
  if (!isValidObjectId(item.workoutId)) {
    logger.warn('[AIFeedbackHistory] generateNow: ungültige workoutId, breche ab', { workoutId: item.workoutId })
    generateError.value = item.workoutId
    return
  }
  if (!(await aiConsent.request())) return
  generatingId.value = item.workoutId
  generateError.value = null
  try {
    const token = await getIdToken().catch(() => null)
    const data = await requestAiAnalysis(String(item.workoutId), token, { timeoutMs: REQUEST_TIMEOUT_MS })
    if (data?.aiUsage) subscriptionStore.applyAiUsageSnapshot(data.aiUsage)
    if (data?.ai_feedback) {
      item.ai_feedback = data.ai_feedback
      item.ai_feedback_language = data.feedback_language || null
      item.ai_note_answers = Array.isArray(data.note_answers) ? data.note_answers : []
      item.ai_generated_at = new Date().toISOString()
      item.ai_metadata = data.ai_metadata
      item.ai_analysis_snapshot = data.ai_analysis_snapshot || []
      item.ai_feedback_status = 'generated'
      // Art übernehmen (erste Einordnung, Vergleich, Coach-Check) - sonst fehlt das Abzeichen und der
      // Coach-Check-Knopf erschiene unter einem Coach-Check (Selbstprüfung 13.11.)
      item.ai_feedback_kind = data.feedback_kind || null
      logDiagnostic('feedback-history-generate-now', { workoutId: item.workoutId, outcome: 'feedback' })
      // Andere gemountete Instanzen (z.B. diese Ansicht in einem Hintergrund-Tab) über das
      // frisch generierte Feedback informieren - siehe Listener in onMounted() unten.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(AI_FEEDBACK_UPDATED_EVENT, { detail: { workoutId: item.workoutId } }))
      }
    } else if (data?.feedback_status === 'no_data') {
      // Keine erledigten Sätze mit Werten: es gibt kein Feedback - Eintrag aus der Liste nehmen (der Server listet ihn
      // ebenfalls nicht mehr, solange keine Werte da sind)
      items.value = items.value.filter((entry) => entry !== item)
      // Auch im Zwischenspeicher, sonst taucht der Eintrag offline wieder auf (wie beim Löschen, Copilot-Review #185)
      cacheFirstPage(items.value.slice(0, FEEDBACK_PAGE_SIZE), hasMore.value)
      toast.show(t('postWorkout.noDataFeedback'), { type: 'info', duration: 4000 })
      logDiagnostic('feedback-history-generate-now', { workoutId: item.workoutId, outcome: 'no_data' })
    } else if (data?.feedback_status === 'insufficient_history') {
      // Bleibt "ausstehend" (kein Fehler) - nur noch nicht genug Trainingshistorie für eine
      // wertende Analyse. Gleicher Hinweistext wie in PostWorkoutSummary.vue.
      toast.show(
        t('postWorkout.insufficientHistoryExplainer'),
        { type: 'info', duration: 4000 }
      )
      logDiagnostic('feedback-history-generate-now', { workoutId: item.workoutId, outcome: 'insufficient_history' })
    } else {
      // Noch nicht fertig (z.B. Kaltstart) - kein Fehlertext: "wird erstellt", die App lädt
      // automatisch nach und meldet sich (feedbackTracker.js).
      markCreating(item)
      logDiagnostic('feedback-history-generate-now', { workoutId: item.workoutId, outcome: data?.feedback_status || 'empty' })
    }
  } catch (err) {
    logger.warn('[AIFeedbackHistory] generateNow failed', err?.message)
    if (err?.response?.data?.code === 'AI_CONSENT_REQUIRED') aiConsent.noteServerRefusal()
    markCreating(item)
    logDiagnostic('feedback-history-generate-now', { workoutId: item.workoutId, outcome: 'error', message: err?.message })
  } finally {
    generatingId.value = null
  }
}

// Nutzt den nativen Share-Sheet (@capacitor/share) statt eines eigenen E-Mail-Versands zu
// bauen - der Nutzer kann darüber selbst "An Mail senden" o.ä. wählen. Auf Web fällt das
// Plugin auf die Web-Share-API zurück, die aber (a) einen sicheren Kontext (HTTPS) UND
// (b) Browser-Unterstützung braucht - in vielen Desktop-Browsern (z.B. beim lokalen Testen
// über `npm run dev`) fehlt navigator.share komplett, dann wirft Share.share() sofort.
// Deshalb vorher mit canShare() prüfen und in dem Fall in die Zwischenablage kopieren statt
// nur einen "geht nicht"-Fehler zu zeigen.
async function shareFeedback(item) {
  const dateLabel = formatDate(item?.ai_generated_at || item?.date)
  const text = [stripWorkoutNameDate(item?.name) || 'Workout', dateLabel, '', item?.ai_feedback || '']
    .filter(Boolean)
    .join('\n')

  let canShare = false
  try {
    canShare = Boolean((await Share.canShare())?.value)
  } catch (err) {
    // canShare() selbst sollte eigentlich nicht werfen, aber sicherheitshalber wie
    // "nicht verfügbar" behandeln statt die Funktion abzubrechen.
    logger.debug('[AIFeedbackHistory] Share.canShare check failed', err?.message)
  }

  if (!canShare) {
    await copyFeedbackToClipboard(text)
    return
  }

  // Zusätzlich ein Bild rendern ("Stufe 1" der Instagram-Anbindung, siehe
  // utils/feedbackShareImage.js), damit Instagram-Stories/-Reels als Ziel im Share-Sheet
  // auftauchen (die verlangen Bild-/Videoinhalt, reiner Text reicht ihnen nicht). Rein additiv:
  // schlägt die Erzeugung fehl, bleibt es beim bisherigen Text-Only-Share, kein Fehler sichtbar.
  const imageUri = await generateFeedbackShareImage(item, {
    dateLabel,
    footerText: t('feedbackHistory.shareFooter'),
    units: {
      sets: t('feedbackHistory.shareUnitSets'),
      reps: t('feedbackHistory.shareUnitReps'),
      seconds: t('feedbackHistory.shareUnitSeconds')
    }
  }).catch((err) => {
    logger.debug('[AIFeedbackHistory] Share-Bild-Erzeugung fehlgeschlagen', err?.message)
    return null
  })

  try {
    await Share.share({
      title: t('feedbackHistory.shareTitle'),
      text,
      ...(imageUri ? { files: [imageUri] } : {}),
      dialogTitle: t('feedbackHistory.shareTitle')
    })
  } catch (err) {
    // Nutzer hat den Share-Sheet einfach abgebrochen - das ist kein Fehler, kein Toast.
    const message = String(err?.message || '')
    if (/cancel/i.test(message)) return
    logger.warn('[AIFeedbackHistory] shareFeedback failed', message)
    // Fallback statt hartem Fehler: wenn der native Share-Sheet aus irgendeinem Grund doch
    // scheitert (z.B. Plugin auf iOS noch nicht per `pod install` eingebunden), versuchen
    // wir trotzdem noch die Zwischenablage, bevor wir wirklich aufgeben.
    await copyFeedbackToClipboard(text)
  }
}

async function copyFeedbackToClipboard(text) {
  try {
    if (!navigator?.clipboard?.writeText) throw new Error('clipboard-unavailable')
    await navigator.clipboard.writeText(text)
    toast.success(t('feedbackHistory.copiedToClipboard'))
  } catch (err) {
    logger.warn('[AIFeedbackHistory] clipboard fallback failed', err?.message)
    toast.error(t('feedbackHistory.shareError'))
  }
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) return ''
  const loc = String(locale.value).startsWith('de') ? 'de-DE' : 'en-US'
  return date.toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' })
}

// Cache-Key pro Nutzer (nicht global), damit auf einem geteilten Gerät nach Account-Wechsel
// nicht versehentlich der Feedback-Verlauf des vorherigen Nutzers aufblitzt. Wird zusätzlich
// beim Logout ohnehin über clearAllOfflineData() komplett geleert (firebaseAuth.js).
function getCacheKey() {
  const uid = getCurrentUser?.()?.uid
  return uid ? `ai_feedback_history_cache_${uid}` : null
}

// Lädt die zuletzt angezeigten (letzten 5) Analysen aus dem IndexedDB-Cache
// (utils/offlineStorage.js), damit fertige Analysen beim App-Start SOFORT sichtbar sind,
// statt bei jedem Start erneut hinter einem Spinner zu verschwinden.
async function loadFromCache() {
  const cacheKey = getCacheKey()
  if (!cacheKey) return false
  try {
    const cached = await getMetadata(cacheKey)
    if (!cached || !Array.isArray(cached.items) || cached.items.length === 0) return false
    items.value = withoutDeleted(cached.items)
    hasMore.value = Boolean(cached.hasMore)
    page.value = 1
    return true
  } catch (err) {
    logger.warn('[AIFeedbackHistory] loadFromCache failed', err?.message)
    return false
  }
}

async function cacheFirstPage(newItems, hasMoreValue) {
  const cacheKey = getCacheKey()
  if (!cacheKey) return
  try {
    await setMetadata(cacheKey, { items: newItems, hasMore: hasMoreValue, cachedAt: Date.now() })
  } catch (err) {
    logger.warn('[AIFeedbackHistory] cacheFirstPage failed', err?.message)
  }
}

// silent: true unterdrückt Spinner/Fehleranzeige, wenn bereits Cache-Daten sichtbar sind -
// ein Hintergrund-Refresh soll nicht mit dem, was der Nutzer schon sieht, "flackern".
async function load(targetPage = 1, { silent = false } = {}) {
  if (!silent) {
    loading.value = true
    error.value = null
  }
  const startedAt = Date.now()
  try {
    const token = await getIdToken().catch(() => null)
    const res = await fetchWorkoutFeedbacks(token, {
      page: targetPage,
      limit: FEEDBACK_PAGE_SIZE,
      timeoutMs: FEEDBACK_TIMEOUT_MS
    })
    const newItems = withoutDeleted(Array.isArray(res?.items) ? res.items : [])
    // "Wird erstellt"-Einträge (auch von einem anderen Gerät angestoßen) automatisch nachladen.
    newItems
      .filter((entry) => entry?.ai_feedback_status === 'pending')
      .forEach((entry) => trackPendingFeedback(entry.workoutId, { name: entry.name }))
    items.value = targetPage === 1 ? newItems : [...items.value, ...newItems]
    hasMore.value = Boolean(res?.hasMore)
    page.value = targetPage
    if (targetPage === 1) {
      cacheFirstPage(newItems, hasMore.value)
    }
    logDiagnostic('feedback-history-load', {
      page: targetPage, silent, ms: Date.now() - startedAt, count: newItems.length
    })
  } catch (err) {
    logger.error('[AIFeedbackHistory] load failed', err?.message)
    logDiagnostic('feedback-history-load-failed', {
      page: targetPage, silent, ms: Date.now() - startedAt, error: err?.message || String(err)
    })
    // Im Hintergrund-Refresh (silent) bleibt der bereits sichtbare Cache-Stand einfach stehen,
    // statt ihn durch eine Fehlermeldung zu ersetzen - der Nutzer hat ja etwas Nützliches vor
    // sich, auch wenn der aktuelle Netzwerk-Versuch fehlschlägt.
    if (!silent) {
      error.value = t('feedbackHistory.error')
    }
  } finally {
    if (!silent) {
      loading.value = false
    }
  }
}

function loadMore() {
  if (loading.value || !hasMore.value) return
  load(page.value + 1)
}

// Springt zum per highlightWorkoutId-Prop markierten Eintrag, sobald er in items steht -
// klappt ihn auf und scrollt ihn in den sichtbaren Bereich. Läuft sowohl beim initialen Laden
// (Cache-Treffer ODER Netzwerk-Antwort) als auch bei einer späteren Prop-Änderung, falls die
// Komponente schon vor der Navigation gemountet war.
function applyHighlight() {
  const id = String(props.highlightWorkoutId || '').trim()
  if (!id) return
  const match = items.value.find((it) => String(it.workoutId) === id)
  if (!match) return
  expandedId.value = match.workoutId
  nextTick(() => {
    document.getElementById(`feedback-item-${match.workoutId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

watch([items, () => props.highlightWorkoutId], applyHighlight)

// Bug-Fix (User-Report "Feedback-Verlauf aktualisiert sich nicht automatisch"): bisher lud diese
// Komponente die Liste NUR einmalig in onMounted() - blieb sie danach im Speicher (kein Remount
// beim Tab-Wechsel), bekam sie neu generiertes Feedback aus PostWorkoutSummary.vue nie mit. Ein
// stiller Reload (kein Spinner/Flackern, da bereits Daten sichtbar sind) auf dieses Event behebt
// das, unabhängig davon, ob die Komponente frisch gemountet wurde oder schon länger sichtbar ist.
function handleAiFeedbackUpdated() {
  load(1, { silent: true })
}

function handleWorkoutDeleted(event) {
  const workoutId = String(event?.detail?.workoutId || '').trim()
  if (!workoutId) return
  deletedWorkoutIds.add(workoutId)
  const before = items.value.length
  items.value = withoutDeleted(items.value)
  if (expandedId.value === workoutId) expandedId.value = null
  if (items.value.length !== before) {
    cacheFirstPage(items.value.slice(0, FEEDBACK_PAGE_SIZE), hasMore.value)
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener(AI_FEEDBACK_UPDATED_EVENT, handleAiFeedbackUpdated)
    window.addEventListener(WORKOUT_DELETED_EVENT, handleWorkoutDeleted)
  }
  // Cache-Lesen (schnelles IndexedDB) und Netzwerk-Refresh bewusst NICHT nacheinander
  // (await ... dann erst starten), sondern parallel anstoßen - der Netzwerk-Request ist der
  // eigentlich langsame Teil (v.a. bei einem kalt startenden Server), da soll nicht noch
  // zusätzlich auf den (i.d.R. sehr schnellen) Cache-Read gewartet werden, bevor er überhaupt
  // losgeht. loadFromCache() setzt items/hasMore direkt bei einem Treffer; egal ob das VOR
  // oder NACH dem Start des Netzwerk-Requests passiert, das silent-Flag unten entscheidet nur
  // darüber, ob load() einen Spinner zeigt.
  const cachePromise = loadFromCache()
  loading.value = true
  cachePromise.then((hadCache) => {
    logDiagnostic('feedback-history-cache', { hit: hadCache })
    // Sobald der Cache-Status feststeht: bei Treffer sofort den Spinner wegnehmen (Cache-Daten
    // sind ja schon in items) und den Netzwerk-Request nur noch still im Hintergrund laufen
    // lassen; ohne Treffer bleibt der Spinner bis der Netzwerk-Request selbst fertig ist.
    if (hadCache) loading.value = false
    load(1, { silent: hadCache })
  })
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener(AI_FEEDBACK_UPDATED_EVENT, handleAiFeedbackUpdated)
    window.removeEventListener(WORKOUT_DELETED_EVENT, handleWorkoutDeleted)
  }
})
</script>

<style scoped>
.quota-hint {
  margin: 6px 0 10px;
  font-size: 0.85rem;
  color: var(--muted);
}
.ai-feedback-history {
  padding: 16px;
  border-radius: var(--card-radius);
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.header { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.header h3 {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 800;
}

.state-message {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 1.5rem 0;
  text-align: center;
}

.state-message.error p {
  /* War var(--error, #FF3B30) - --error existiert im Design-System nicht (siehe style.css:
     --danger/--danger-text), fiel also IMMER auf die feste Farbe zurück statt sich dem
     gewählten Theme anzupassen. */
  color: var(--danger-text, var(--danger, #ff5f5f));
  margin: 0;
}

.retry-btn {
  padding: 0.5rem 1rem;
  border-radius: 0.5rem;
  /* War var(--border, #ddd) / var(--secondary-bg, #f5f5f5) - beide Variablen existieren im
     Design-System nicht, der Button blieb dadurch immer hellgrau/hell umrandet, auch im
     Dark Mode. */
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  cursor: pointer;
}

.spinner {
  width: 1.75rem;
  height: 1.75rem;
  /* War var(--border, #ddd) / var(--primary, #007AFF) - beide Variablen existieren im
     Design-System nicht (siehe style.css: --card-border/--accent). */
  border: 2px solid var(--card-border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.5rem;
  padding: 1.5rem 0.5rem;
  color: var(--muted);
}

.empty-icon {
  font-size: 2rem;
}

.feedback-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.feedback-item {
  border-radius: var(--card-radius);
  background: var(--surface);
  padding: 0.85rem 1rem;
  cursor: pointer;
  transition: background-color 0.15s;
  /* Damit scrollIntoView() (siehe applyHighlight()) den Eintrag nicht unter dem fixierten
     Header verschwinden lässt. */
  scroll-margin-top: 80px;
}

.feedback-item:active {
  background: var(--surface-strong);
}

.feedback-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.feedback-info {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.feedback-name {
  font-weight: 600;
  font-size: 0.95rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.feedback-date {
  font-size: 0.8rem;
  color: var(--muted);
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

/* Feature "Feedback später bewerten": Hinweis-Badge für Workouts, die beim Speichern bewusst
   ohne KI-Analyse gespeichert wurden (siehe ai_feedback_status in models/Workout.js). Warm/
   auffällig, aber nicht "Fehler"-rot - es ist ja kein Problem, sondern eine offene, vom Nutzer
   selbst gewählte Aufgabe. */
.pending-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--warning) 20%, transparent);
  border: 1px solid color-mix(in srgb, var(--warning) 45%, transparent);
  color: var(--warning-text);
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.feedback-text.pending {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
}

.coach-check {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--card-border);
  white-space: normal;
}
.coach-check-label {
  margin: 0 0 6px;
  color: var(--accent-text);
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.coach-check-text {
  margin: 0;
  white-space: pre-line;
}
.coach-check-hint {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 0.82rem;
}
.pending-hint {
  margin: 0;
  color: var(--muted);
  font-size: 0.88rem;
  line-height: 1.5;
}

.generate-error {
  margin: 0;
  color: var(--danger-text, var(--danger));
  font-size: 0.85rem;
}

.generate-now-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 0.9rem;
  border-radius: 0.6rem;
  border: none;
  background: var(--accent);
  color: var(--accent-contrast);
  font-weight: 600;
  font-size: 0.88rem;
  cursor: pointer;
}

.generate-now-btn:disabled {
  opacity: 0.65;
  cursor: default;
}

.generate-spinner {
  width: 0.9rem;
  height: 0.9rem;
  border: 2px solid color-mix(in srgb, var(--accent-contrast) 35%, transparent);
  border-top-color: var(--accent-contrast);
  border-radius: 50%;
  flex-shrink: 0;
  animation: generate-spin 0.8s linear infinite;
}

@keyframes generate-spin {
  to { transform: rotate(360deg); }
}

.chevron {
  font-size: 1.4rem;
  color: var(--muted);
  transform: rotate(90deg);
  transition: transform 0.2s;
  flex-shrink: 0;
}

.chevron.open {
  transform: rotate(-90deg);
}

.feedback-text {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--line-soft);
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 0.9rem;
  line-height: 1.6;
  /* War fest auf var(--text-primary, #000) - diese Variable existiert im Design-System
     nicht (style.css definiert --fg/--muted), fiel also immer auf schwarz zurück. Auf dem
     im Dark Mode dunklen .glass-Panel-Hintergrund war der aufgeklappte Feedback-Text dadurch
     schwarz auf dunkel - nicht lesbar. */
  color: var(--fg);
}

.feedback-delta-summary {
  margin-bottom: 0.85rem;
}

.share-btn {
  margin-top: 0.75rem;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.75rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--line-strong));
  background: var(--accent-soft);
  color: var(--fg);
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
}

.share-btn:active {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 40%, transparent);
}

.share-icon {
  width: 16px;
  height: 16px;
  stroke: var(--fg);
  stroke-width: 1.8;
  fill: none;
}

.load-more-btn {
  margin-top: 0.25rem;
  padding: 0.65rem;
  border-radius: 0.5rem;
  border: 1px solid var(--line-soft);
  background: transparent;
  color: var(--fg);
  font-weight: 500;
  cursor: pointer;
}

.load-more-btn:disabled {
  opacity: 0.6;
}

/* Der vorherige @media (prefers-color-scheme: dark)-Block wurde entfernt: er reagierte auf
   die OS-Einstellung statt auf das im Theme-Store gewählte App-Theme ([data-theme] am Root)
   und deckte ohnehin nicht die eigentliche Ursache ab (siehe .feedback-text oben). Hintergründe
   kommen jetzt direkt über var(--surface)/var(--surface-strong) theme-aware. */
</style>
