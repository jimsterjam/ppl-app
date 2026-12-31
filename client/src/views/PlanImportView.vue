<template>
  <div class="plan-import-view">
    <HeaderBar :title="tx('title')" />

    <div class="content">
      <button type="button" class="back-btn" @click="goBack">
        <span aria-hidden="true">←</span> {{ t('common.back') }}
      </button>

      <!-- Schritt 1: Text einfügen -->
      <template v-if="step === 'input' || step === 'loading'">
        <p class="muted">{{ tx('intro') }}</p>
        <label class="field">
          <span>{{ tx('textLabel') }}</span>
          <textarea
            v-model="text"
            class="text-input"
            rows="12"
            :maxlength="MAX_TEXT"
            :placeholder="tx('textPlaceholder')"
            :disabled="step === 'loading'"
          ></textarea>
        </label>
        <p class="muted small counter">{{ t('planImport.counter', { count: text.length, max: MAX_TEXT }) }}</p>
        <p v-if="errorText" class="error" role="alert">{{ errorText }}</p>
        <p v-if="!isWorkout && !canCreate" class="muted" role="status">{{ t('plans.limitHint') }}</p>
        <button type="button" class="btn-primary" :disabled="!canSubmit" @click="submit">
          {{ step === 'loading' ? tx('creating') : tx('create') }}
        </button>
        <p v-if="step === 'loading'" class="muted small" role="status">{{ t('planImport.creatingHint') }}</p>
        <p class="muted small">{{ t('planImport.privacy') }}</p>
      </template>

      <!-- Schritt 2: Vorschau und Auswahl -->
      <template v-else-if="preview">
        <h2 class="section-title">{{ tx('previewTitle') }}</h2>
        <p v-if="isWorkout" class="muted" data-testid="workout-summary">{{ t('planImport.previewExercises', { count: stats.exercises }, stats.exercises) }} · {{ t('workoutImport.setsCount', { count: totalSets }, totalSets) }}</p>
        <p v-else class="muted">{{ t('planImport.previewDays', { count: stats.days }, stats.days) }} · {{ t('planImport.previewExercises', { count: stats.exercises }, stats.exercises) }}</p>
        <div v-if="isWorkout && preview.moreDays" class="note note--info" role="note" data-testid="workout-more-days">{{ t('workoutImport.moreDays') }}</div>

        <div v-if="!isWorkout && preview.weeksDetected" class="note note--info" role="note">
          <strong>{{ t('planImport.weeksTitle') }}</strong> {{ t('planImport.weeksText') }}
        </div>
        <div v-if="preview.weightsInPercent" class="note note--warn" role="note">{{ t('planImport.percentText') }}</div>
        <div v-if="preview.cut.days" class="note note--warn" role="note">
          {{ t('planImport.cutDays', { count: preview.cut.days, max: PLAN_LIMITS.maxDays, names: preview.cut.dayLabels.join(', ') }, preview.cut.days) }}
        </div>
        <div v-if="preview.cut.exercises" class="note note--warn" role="note">
          {{ t('planImport.cutExercises', { count: preview.cut.exercises, max: PLAN_LIMITS.maxExercises, names: preview.cut.exerciseNames.join(', ') }, preview.cut.exercises) }}
        </div>
        <div v-if="stats.similar || stats.custom" class="note note--warn" role="note">{{ t('planImport.checkMarked') }}</div>

        <div v-for="(day, dIndex) in preview.days" :key="dIndex" class="card day-card">
          <strong v-if="!isWorkout" class="day-title">{{ day.label || t('plans.custom.dayHeading', { n: dIndex + 1 }) }}</strong>
          <ul class="exercise-list">
            <li v-for="(item, eIndex) in day.exercises" :key="eIndex" class="exercise-row" :class="{ 'exercise-row--skipped': item.choice === 'skip' }">
              <div class="exercise-main">
                <span class="exercise-name">{{ shownName(item) }}</span>
                <span v-if="isWorkout && item.choice !== 'skip'" class="exercise-numbers">
                  <label class="num"><span>{{ t('workoutImport.setsLabel') }}</span>
                    <input type="number" inputmode="numeric" min="1" :max="PLAN_LIMITS.maxSets" :value="item.sets" :aria-label="t('workoutImport.setsAria', { name: shownName(item) })" data-testid="workout-sets" @change="onNumbers(dIndex, eIndex, { sets: $event.target.value })" />
                  </label>
                  <label v-if="!item.timed" class="num"><span>{{ t('workoutImport.repsLabel') }}</span>
                    <input type="number" inputmode="numeric" min="1" max="100" :value="item.reps ?? ''" :aria-label="t('workoutImport.repsAria', { name: shownName(item) })" data-testid="workout-reps" @change="onNumbers(dIndex, eIndex, { reps: $event.target.value })" />
                  </label>
                  <span v-if="item.weightKg && !item.timed" class="muted">{{ t('planImport.weightValue', { weight: item.weightKg }) }}</span>
                </span>
                <span v-else-if="!isWorkout" class="exercise-meta muted">
                  {{ t('plans.exerciseSets', { count: item.sets }) }}<template v-if="item.weightKg && !item.timed"> · {{ t('planImport.weightValue', { weight: item.weightKg }) }}</template>
                </span>
                <span v-if="item.choice === 'skip'" class="tag tag--skip">{{ t('planImport.tagSkipped') }}</span>
                <span v-else-if="duplicateRows.has(rowKey(dIndex, eIndex))" class="tag tag--skip">{{ t('planImport.tagDuplicate') }}</span>
                <span v-else-if="item.match === 'similar' && item.choice === 'catalog' && !item.picked" class="tag tag--warn">{{ t('planImport.tagSimilar') }}</span>
                <span v-else-if="item.choice === 'custom'" class="tag tag--warn">{{ t('planImport.tagCustom') }}</span>
              </div>
              <div v-if="item.match === 'exact'" class="choice-group">
                <button type="button" class="choice" :class="{ active: searchKey === rowKey(dIndex, eIndex) }" :aria-expanded="searchKey === rowKey(dIndex, eIndex)" @click="toggleSearch(dIndex, eIndex)">{{ t('planImport.choiceSearch') }}</button>
                <button type="button" class="choice" :class="{ active: item.choice === 'skip' }" :aria-pressed="item.choice === 'skip'" @click="choose(dIndex, eIndex, item.choice === 'skip' ? 'catalog' : 'skip')">{{ t('planImport.choiceSkip') }}</button>
              </div>
              <div v-if="item.match === 'exact' && searchKey === rowKey(dIndex, eIndex)" class="catalog-search">
                <input v-model="searchText" type="search" :maxlength="60" :placeholder="t('planImport.searchPlaceholder')" :aria-label="t('planImport.searchAria', { name: item.name })" />
                <ul v-if="searchResults.length" class="search-results">
                  <li v-for="entry in searchResults" :key="entryKey(entry)">
                    <button type="button" class="choice" @click="pickEntry(dIndex, eIndex, entry)">{{ getTranslatedExerciseName(catalogName(entry)) }}</button>
                  </li>
                </ul>
                <p v-else-if="searchText.trim().length >= 2" class="muted small">{{ t('planImport.searchEmpty') }}</p>
              </div>
              <template v-if="item.match !== 'exact'">
                <p v-if="!item.picked" class="muted small hint">
                  {{ item.plainEntry ? t('planImport.weightedHint', { weight: item.weightKg }) : item.match === 'similar' ? t('planImport.similarHint', { name: item.name }) : t('planImport.unknownHint') }}
                </p>
                <!-- Dubletten vermeiden: gibt es einen passenden Katalogeintrag, vor „eigene Übung“ darauf hinweisen. -->
                <div v-if="item.choice === 'custom' && existingFor(item)" class="note note--warn exists-note" role="note">
                  <span>{{ t('planImport.existsHint', { name: getTranslatedExerciseName(catalogName(existingFor(item))) }) }}</span>
                  <button type="button" class="choice" @click="pickEntry(dIndex, eIndex, existingFor(item))">
                    {{ t('planImport.useExisting', { name: getTranslatedExerciseName(catalogName(existingFor(item))) }) }}
                  </button>
                </div>
                <div class="choice-group" role="group" :aria-label="t('planImport.choiceAria', { name: item.name })">
                  <button
                    v-if="item.weightedEntry"
                    type="button"
                    class="choice"
                    :class="{ active: item.choice === 'catalog' && item.entry === item.weightedEntry }"
                    :aria-pressed="item.choice === 'catalog' && item.entry === item.weightedEntry"
                    @click="pickEntry(dIndex, eIndex, item.weightedEntry, false)"
                  >{{ t('planImport.choiceWithWeight') }}: {{ getTranslatedExerciseName(catalogName(item.weightedEntry)) }}</button>
                  <button
                    v-if="item.entry && !item.plainEntry"
                    type="button"
                    class="choice"
                    :class="{ active: item.choice === 'catalog' }"
                    :aria-pressed="item.choice === 'catalog'"
                    @click="choose(dIndex, eIndex, 'catalog')"
                  >{{ t('planImport.choiceCatalog') }}: {{ getTranslatedExerciseName(catalogName(item.entry)) }}</button>
                  <button
                    v-if="item.plainEntry"
                    type="button"
                    class="choice"
                    :class="{ active: item.choice === 'catalog' && item.entry === item.plainEntry }"
                    :aria-pressed="item.choice === 'catalog' && item.entry === item.plainEntry"
                    @click="pickEntry(dIndex, eIndex, item.plainEntry, false)"
                  >{{ t('planImport.choiceWithoutWeight') }}: {{ getTranslatedExerciseName(catalogName(item.plainEntry)) }}</button>
                  <button
                    type="button"
                    class="choice"
                    :class="{ active: item.choice === 'custom' }"
                    :aria-pressed="item.choice === 'custom'"
                    @click="choose(dIndex, eIndex, 'custom')"
                  >{{ t('planImport.choiceCustom') }}</button>
                  <button
                    type="button"
                    class="choice"
                    :class="{ active: searchKey === rowKey(dIndex, eIndex) }"
                    :aria-expanded="searchKey === rowKey(dIndex, eIndex)"
                    @click="toggleSearch(dIndex, eIndex)"
                  >{{ t('planImport.choiceSearch') }}</button>
                  <button
                    type="button"
                    class="choice"
                    :class="{ active: item.choice === 'skip' }"
                    :aria-pressed="item.choice === 'skip'"
                    @click="choose(dIndex, eIndex, 'skip')"
                  >{{ t('planImport.choiceSkip') }}</button>
                </div>
                <div v-if="searchKey === rowKey(dIndex, eIndex)" class="catalog-search">
                  <input
                    v-model="searchText"
                    type="search"
                    :maxlength="60"
                    :placeholder="t('planImport.searchPlaceholder')"
                    :aria-label="t('planImport.searchAria', { name: item.name })"
                  />
                  <ul v-if="searchResults.length" class="search-results">
                    <li v-for="entry in searchResults" :key="entryKey(entry)">
                      <button type="button" class="choice" @click="pickEntry(dIndex, eIndex, entry)">
                        {{ getTranslatedExerciseName(catalogName(entry)) }}
                      </button>
                    </li>
                  </ul>
                  <p v-else-if="searchText.trim().length >= 2" class="muted small">{{ t('planImport.searchEmpty') }}</p>
                </div>
              </template>
            </li>
          </ul>
        </div>

        <p v-if="stats.startWeights" class="muted small">{{ t('planImport.startWeightNote') }}</p>

        <!-- Workout aus Text: Ziel (aus den Wiederholungen erkannt, änderbar), Name für den Favoriten, Starten oder Favorit -->
        <template v-if="isWorkout">
          <section class="card goal-card" aria-labelledby="wi-goal-title">
            <strong id="wi-goal-title">{{ t('workoutImport.focusTitle') }}</strong>
            <p class="muted small" data-testid="workout-focus-note">{{ detectedGoal && !goalTouched ? t('workoutImport.focusDetected') : (detectedGoal ? '' : t('workoutImport.focusManual')) }}</p>
            <WorkoutGoalPicker :model-value="goalChoice" :goals="GENERATOR_GOALS" :show-error="goalError" hide-question @update:model-value="onGoal" />
          </section>
          <label class="field">
            <span>{{ t('workoutImport.nameLabel') }}</span>
            <input v-model="planName" type="text" :maxlength="FAVORITE_NAME_MAX" />
          </label>
          <p v-if="errorText" class="error" role="alert">{{ errorText }}</p>
          <button type="button" class="btn-primary" :disabled="saving || !stats.exercises" data-testid="workout-start" @click="startNow">
            {{ saving ? t('workoutImport.working') : t('workoutImport.start') }}
          </button>
          <button type="button" class="btn-secondary" :disabled="saving || !stats.exercises" data-testid="workout-favorite" @click="saveAsFavorite">{{ t('workoutImport.saveFavorite') }}</button>
          <button type="button" class="btn-secondary" :disabled="saving" @click="backToText">{{ t('planImport.backToText') }}</button>
        </template>
        <template v-else>
          <label class="field">
            <span>{{ t('planImport.planNameLabel') }}</span>
            <input v-model="planName" type="text" :maxlength="PLAN_LIMITS.maxName" />
          </label>
          <p v-if="errorText" class="error" role="alert">{{ errorText }}</p>
          <button type="button" class="btn-primary" :disabled="saving || !stats.exercises" @click="save">
            {{ saving ? t('planImport.saving') : t('planImport.save') }}
          </button>
          <button type="button" class="btn-secondary" :disabled="saving" @click="backToText">{{ t('planImport.backToText') }}</button>
        </template>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import HeaderBar from '@/components/HeaderBar.vue'
import WorkoutGoalPicker from '@/components/WorkoutGoalPicker.vue'
import { useToastStore } from '@/stores/toastStore'
import { useAiConsentStore } from '@/stores/aiConsentStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { usePlanUserId } from '@/composables/usePlanUserId'
import { useFirebaseAuth } from '@/utils/firebaseAuth'
import { useExerciseTranslation, getEnglishExerciseName } from '@/utils/exerciseTranslation'
import { getMergedSortedExercises } from '@/utils/exerciseList'
import { createTrainingPlan, getTrainingPlans } from '@/utils/trainingPlanStorage'
import { canCreatePlan, PLAN_LIMITS } from '@/utils/trainingPlan'
import { planImportAvailable } from '@/utils/planImportAccess'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { parsePlanText, reportUnmappedTerms } from '@/api/planImport'
import { GENERATOR_GOALS } from '@/utils/workoutGoal'
import { saveFavoriteWorkout, getFavoriteNameValidationError } from '@/utils/workoutFavorites'
import { buildWorkoutBuilderRoute, normalizeBuilderWorkoutType, saveWorkoutBuilderPrefill } from '@/utils/workoutBuilderFlow'
import { createCustomExercise } from '@/api/customExercises'
import {
  buildImportMatcher, buildImportPreview, countImportStats, customExercisesToCreate, detectWorkoutFocus, findDuplicateRows, pickCatalogEntry,
  previewToPlanInput, previewToWorkoutExercises, setExerciseChoice, setExerciseNumbers, suggestCatalogEntries, unmappedTermReports
} from '@/utils/planImport'

// Plan-Import (Absprache Jimmy 11.12.): Text einfügen -> Vorschau -> Plan speichern. Zunächst nur für das Admin-Konto
// (Anzeige hier, Prüfung am Server). Die KI liefert nur die Vorschau; angelegt wird erst nach dem Bestätigen.
const MAX_TEXT = 4000
const { t, te, locale } = useI18n()
const router = useRouter()
const route = useRoute()
const wodTimer = useWodTimerStore()
// Dieselbe Ansicht für „Workout aus Text“ (Absprache Jimmy 15.12.): ein Workout statt eines Plans, mit Wiederholungen,
// Start oder Favorit statt Plan speichern. Das Monatskontingent und alle Schutzregeln des Plan-Imports gelten gleich.
const isWorkout = computed(() => route.name === 'workout-import')
const workoutType = computed(() => normalizeBuilderWorkoutType(route.query?.type))
const FAVORITE_NAME_MAX = 40
// Text für den Modus: Schlüssel unter workoutImport.*, sonst die des Plan-Imports
const tx = (key, params, plural) => {
  const full = isWorkout.value && te(`workoutImport.${key}`) ? `workoutImport.${key}` : `planImport.${key}`
  return plural === undefined ? t(full, params ?? {}) : t(full, params ?? {}, plural)
}
const toast = useToastStore()
const aiConsent = useAiConsentStore()
const subscriptionStore = useSubscriptionStore()
const userId = usePlanUserId()
const { getIdToken } = useFirebaseAuth()
const { getTranslatedExerciseName } = useExerciseTranslation()

const step = ref('input') // 'input' | 'loading' | 'preview'
const text = ref('')
const errorText = ref('')
const preview = ref(null)
const planName = ref('')
const saving = ref(false)
const catalog = ref([])
// Katalogsuche je Zeile (eine gleichzeitig) und schon angelegte eigene Übungen (Name -> ID): bleiben bei einem erneuten Speichern erhalten,
// damit ein zweiter Versuch keine Doppelten anlegt
const searchKey = ref('')
const searchText = ref('')
const createdIds = new Map()
// Zählt die Konto-Wechsel: ein Ergebnis, das nach einem Wechsel (auch A -> Gast -> A) eintrifft, wird verworfen
let epoch = 0

const canCreate = computed(() => canCreatePlan(getTrainingPlans(userId.value)))
const canSubmit = computed(() => step.value === 'input' && (isWorkout.value || canCreate.value) && text.value.trim().length > 0)
const stats = computed(() => countImportStats(preview.value))
const duplicateRows = computed(() => findDuplicateRows(preview.value))
// Sätze aller übernommenen Übungen (ohne weggelassene und doppelte), für die Zusammenfassung
const totalSets = computed(() => {
  if (!preview.value) return 0
  const dup = duplicateRows.value
  return (preview.value.days[0]?.exercises || []).reduce((sum, ex, i) => (ex.choice === 'skip' || dup.has(`0-${i}`) ? sum : sum + (Number(ex.sets) || 0)), 0)
})

// Ziel des Workouts: feste Regel aus den Wiederholungen (utils/planImport.js detectWorkoutFocus), vom Nutzer änderbar
const detectedGoal = computed(() => (isWorkout.value ? detectWorkoutFocus(preview.value) : null))
const goalChoice = ref('')
const goalTouched = ref(false)
const goalError = ref(false)
watch(detectedGoal, (goal) => { if (!goalTouched.value) goalChoice.value = goal || '' })
function onGoal(goal) {
  goalChoice.value = goal
  goalTouched.value = true
  goalError.value = false
}
function onNumbers(dIndex, eIndex, numbers) {
  preview.value = setExerciseNumbers(preview.value, dIndex, eIndex, numbers)
}

// Die Anmeldung wird beim Kaltstart erst nach dem Mounten wiederhergestellt (UID zuerst 'guest'):
// erst entscheiden, wenn ein Konto bekannt ist, und beim Kontowechsel nichts vom alten Konto behalten.
async function loadCatalog(uid) {
  try {
    const list = await getMergedSortedExercises({ locale: String(locale.value || ''), includeRemote: false, userId: uid })
    if (uid === userId.value) catalog.value = list
  } catch {
    if (uid === userId.value) catalog.value = []
  }
}

// Alles vom bisherigen Konto verwerfen (Text, Vorschau, Suche, schon angelegte eigene Übungen)
function resetImportState() {
  epoch += 1
  text.value = ''
  preview.value = null
  planName.value = ''
  errorText.value = ''
  searchKey.value = ''
  searchText.value = ''
  createdIds.clear()
  catalog.value = []
  goalChoice.value = ''
  goalTouched.value = false
  goalError.value = false
  step.value = 'input'
}

// Beide Routen nutzen diese Ansicht: beim Wechsel zwischen Plan- und Workout-Modus nichts vom anderen Modus behalten
watch(isWorkout, () => {
  resetImportState()
  if (userId.value !== 'guest') loadCatalog(userId.value)
})

watch(userId, async (uid, previous) => {
  // Jeder Wechsel (auch über „guest“ beim Abmelden/Anmelden) verwirft die Daten des bisherigen Kontos
  if (previous !== undefined && previous !== uid) resetImportState()
  if (uid === 'guest') return
  if (!planImportAvailable({ uid, isPremium: subscriptionStore.isPremium })) {
    // Auf einem frischen Gerät kennt die App den Plan noch nicht: erst den Server fragen, sonst würde ein Pro-Konto hinausgeworfen.
    try { await subscriptionStore.checkSubscription(null, { force: true }) } catch { /* offline: der gespeicherte Stand gilt */ }
    if (userId.value !== uid) return
    if (!planImportAvailable({ uid, isPremium: subscriptionStore.isPremium })) {
      router.replace({ name: isWorkout.value ? 'dashboard' : 'plans' })
      return
    }
  }
  loadCatalog(uid)
}, { immediate: true })

function goBack() {
  router.push({ name: isWorkout.value ? 'dashboard' : 'plan-new' })
}

const catalogName = (entry) => getEnglishExerciseName(entry)

// Katalogsuche je Zeile (eine gleichzeitig) und Hinweis auf vorhandene Katalogübungen
const matcher = computed(() => buildImportMatcher(catalog.value))
const searchResults = computed(() => (searchKey.value ? suggestCatalogEntries(matcher.value, searchText.value) : []))
const rowKey = (dIndex, eIndex) => `${dIndex}-${eIndex}`
const entryKey = (entry) => String(entry?._id || entry?.exerciseId || entry?.id || getEnglishExerciseName(entry))
const existingFor = (item) => item.entry || item.candidate || null

function toggleSearch(dIndex, eIndex) {
  const key = rowKey(dIndex, eIndex)
  searchKey.value = searchKey.value === key ? '' : key
  searchText.value = ''
}

function pickEntry(dIndex, eIndex, entry, manual = true) {
  preview.value = pickCatalogEntry(preview.value, dIndex, eIndex, entry, { manual })
  searchKey.value = ''
  searchText.value = ''
}
const shownName = (item) => getTranslatedExerciseName(item.entry && item.choice === 'catalog' ? catalogName(item.entry) : item.name)

const ERROR_KEYS = {
  tooShort: 'errorTooShort',
  noPlan: 'errorNoPlan',
  rateLimited: 'errorRateLimited',
  aiUnavailable: 'errorAiUnavailable',
  consent: 'errorConsent',
  notAllowed: 'errorGeneric',
  error: 'errorGeneric'
}

// Datum, ab dem das Monatskontingent wieder gilt (erster Tag des Folgemonats, UTC), in der App-Sprache.
function formatResetDate(iso) {
  const time = new Date(iso).getTime()
  if (!Number.isFinite(time)) return ''
  return new Intl.DateTimeFormat(String(locale.value || 'de'), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(time)
}

async function submit() {
  if (!canSubmit.value) return
  errorText.value = ''
  // Ohne Einwilligung zur KI-Weitergabe nichts senden (Fenster öffnet sich bei Bedarf).
  if (!(await aiConsent.request())) {
    errorText.value = t('planImport.errorConsent')
    return
  }
  const uid = userId.value
  const myEpoch = epoch
  step.value = 'loading'
  const token = await getIdToken().catch(() => null)
  const result = await parsePlanText(text.value, String(locale.value || '').startsWith('en') ? 'en' : 'de', token, isWorkout.value ? 'workout' : 'plan')
  // Wechselt das Konto während der Auswertung, gehört das Ergebnis nicht mehr hierher (Review-Fund 13.12.)
  if (uid !== userId.value || myEpoch !== epoch) return
  if (result.status !== 'ok') {
    if (result.status === 'consent') aiConsent.noteServerRefusal()
    errorText.value = result.status === 'monthlyLimit'
      ? (formatResetDate(result.resetsAt)
        ? tx('errorMonthlyLimit', { limit: result.limit, date: formatResetDate(result.resetsAt) }, result.limit)
        : tx('errorMonthlyLimitNoDate', { limit: result.limit }, result.limit))
      : tx(ERROR_KEYS[result.status] || 'errorGeneric')
    step.value = 'input'
    return
  }
  createdIds.clear()
  searchKey.value = ''
  searchText.value = ''
  preview.value = buildImportPreview(result.plan, catalog.value)
  planName.value = isWorkout.value
    ? t('workoutImport.defaultName')
    : (preview.value.name || t('planImport.defaultName'))
  goalTouched.value = false
  goalError.value = false
  goalChoice.value = detectedGoal.value || ''
  step.value = 'preview'
}

function choose(dayIndex, exIndex, choice) {
  preview.value = setExerciseChoice(preview.value, dayIndex, exIndex, choice)
}

function backToText() {
  errorText.value = ''
  goalChoice.value = ''
  goalTouched.value = false
  goalError.value = false
  searchKey.value = ''
  searchText.value = ''
  createdIds.clear()
  preview.value = null
  step.value = 'input'
}

// Legt die eigenen Übungen der Vorschau an (je Name einmal; schon angelegte bleiben in createdIds). false = das Konto hat
// währenddessen gewechselt: nichts weiter tun. Wirft bei einem Fehler.
async function createMissingCustomExercises(uid, myEpoch) {
  const token = await getIdToken().catch(() => null)
  for (const { key, ...payload } of customExercisesToCreate(preview.value)) {
    if (createdIds.has(key)) continue
    if (uid !== userId.value || myEpoch !== epoch) return false
    const created = await createCustomExercise({ ...payload, userId: uid }, token)
    const id = String(created?._id || '')
    if (!id) throw new Error('custom exercise without id')
    createdIds.set(key, id)
  }
  return uid === userId.value && myEpoch === epoch // Konto gewechselt: nichts unter dem falschen Konto speichern
}

// Workout aus Text: gemeinsamer Anfang von „Jetzt starten“ und „Als Favorit speichern“. Liefert null, wenn nichts zu tun ist.
// Meldet unbekannte Begriffe an die Admin-Liste; ohne Warten, Fehler bleiben folgenlos.
function reportTerms(previewValue) {
  const terms = unmappedTermReports(previewValue)
  if (!terms.length) return
  getIdToken().then((token) => reportUnmappedTerms(terms, token)).catch(() => {})
}

async function prepareWorkout() {
  if (!preview.value) return null
  errorText.value = ''
  if (!stats.value.exercises) { errorText.value = t('planImport.errorEmpty'); return null }
  if (!goalChoice.value) { goalError.value = true; return null }
  const uid = userId.value
  const myEpoch = epoch
  if (!(await createMissingCustomExercises(uid, myEpoch))) return null
  const exercises = previewToWorkoutExercises(preview.value, { createdIds, goal: goalChoice.value })
  if (!exercises.length) { errorText.value = t('planImport.errorEmpty'); return null }
  return { uid, exercises }
}

async function startNow() {
  if (saving.value || wodTimer.noteBlockedWorkoutStart()) return
  saving.value = true
  try {
    const prepared = await prepareWorkout()
    if (!prepared) return
    const type = workoutType.value
    // Wie ein Favorit ohne Speichern: Übungen an den Builder übergeben und automatisch starten. Das Ziel steht fest (Absprache 15.12.)
    if (!saveWorkoutBuilderPrefill({ uid: prepared.uid, type, notes: '', exercises: prepared.exercises })) {
      errorText.value = t('workoutImport.errorStart')
      return
    }
    reportTerms(preview.value)
    await router.push(buildWorkoutBuilderRoute(type, { quick: true, favoriteStart: true, goal: goalChoice.value }))
  } catch {
    errorText.value = t('workoutImport.errorStart')
  } finally {
    saving.value = false
  }
}

async function saveAsFavorite() {
  if (saving.value) return
  const name = String(planName.value || '').replace(/\s+/g, ' ').trim()
  if (getFavoriteNameValidationError(name)) { errorText.value = t('workoutImport.errorFavorite'); return }
  saving.value = true
  try {
    const prepared = await prepareWorkout()
    if (!prepared) return
    const type = workoutType.value
    const result = saveFavoriteWorkout({
      userId: prepared.uid,
      type,
      name,
      workout: { name, type, goal: goalChoice.value, notes: '', exercises: prepared.exercises }
    })
    if (!result.success) {
      errorText.value = result.code === 'LIMIT_REACHED' ? t('workoutImport.favoriteLimit') : t('workoutImport.errorFavorite')
      return
    }
    reportTerms(preview.value)
    toast.show(t('workoutImport.favoriteSaved', { name }), { type: 'success' })
    router.replace({ name: 'dashboard' })
  } catch {
    errorText.value = t('workoutImport.errorStart')
  } finally {
    saving.value = false
  }
}

async function save() {
  if (saving.value || !preview.value) return
  errorText.value = ''
  if (!stats.value.exercises) { errorText.value = t('planImport.errorEmpty'); return }
  if (!canCreatePlan(getTrainingPlans(userId.value))) { errorText.value = t('plans.errorLimit'); return }
  saving.value = true
  const uid = userId.value
  const myEpoch = epoch
  try {
    // Eigene Übungen zuerst anlegen (je Name einmal), damit der Plan ihre IDs kennt. Schon angelegte bleiben bei einem
    // zweiten Versuch erhalten (createdIds).
    if (!(await createMissingCustomExercises(uid, myEpoch))) return
    const input = previewToPlanInput(preview.value, {
      createdIds,
      planName: planName.value,
      dayFallback: (n) => t('plans.custom.dayHeading', { n })
    })
    if (!input.name) input.name = t('planImport.defaultName')
    if (!input.days.length) { errorText.value = t('planImport.errorEmpty'); return }
    const result = createTrainingPlan({ userId: uid, name: input.name, days: input.days })
    if (!result.ok) { errorText.value = result.error === 'limit' ? t('plans.errorLimit') : t('planImport.errorSave'); return }
    reportTerms(preview.value)
    toast.show(t('planImport.saved', { name: result.plan.name }), { type: 'success' })
    if (result.plan.active) router.replace({ name: 'dashboard' })
    else router.replace({ name: 'plan-detail', params: { id: result.plan.id } })
  } catch {
    errorText.value = t('planImport.errorSave')
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.plan-import-view { min-height: 100vh; background: var(--bg); color: var(--fg); padding-bottom: 70px; }
.content { padding: 20px; padding-bottom: 90px; max-width: 920px; margin: 0 auto; display: grid; gap: 12px; }
.back-btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.muted { color: var(--muted); margin: 0; font-size: 0.9rem; }
.small { font-size: 0.8rem; line-height: 1.5; }
.error { color: var(--danger); margin: 0; font-size: 0.9rem; }
.field { display: grid; gap: 6px; font-size: 0.9rem; }
.field input, .text-input { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--card-border); background: var(--bg); color: var(--fg); font: inherit; }
.field input { min-height: 44px; padding: 0 12px; }
.text-input { min-height: 220px; resize: vertical; line-height: 1.5; font-size: 16px; }
.counter { text-align: right; }
.note { border-radius: 12px; padding: 10px 12px; font-size: 0.85rem; line-height: 1.45; border: 1px solid var(--card-border); }
.note--info { background: rgba(94, 200, 255, 0.12); border-color: rgba(94, 200, 255, 0.45); }
.note--warn { background: var(--warning-bg); border-color: var(--warning); }
.day-card { display: grid; gap: 8px; }
.day-title { font-family: var(--font-display); }
.exercise-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
.exercise-row { display: grid; gap: 6px; padding: 10px 0; border-top: 1px solid var(--card-border); }
.exercise-row--skipped .exercise-name { text-decoration: line-through; opacity: 0.6; }
.exercise-main { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.exercise-name { font-weight: 600; }
.tag { font-size: 0.72rem; font-weight: 700; border-radius: 8px; padding: 1px 8px; }
.tag--warn { background: var(--warning-bg); color: var(--warning-text); }
.tag--skip { background: var(--surface-strong); color: var(--muted); }
.hint { margin: 0; }
.exists-note { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; margin: 6px 0; }
.catalog-search { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.catalog-search input { width: 100%; box-sizing: border-box; }
.search-results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.choice-group { display: flex; flex-wrap: wrap; gap: 6px; }
.choice { min-height: 40px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-size: 0.85rem; cursor: pointer; text-align: left; }
.choice.active { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast, #060606); font-weight: 700; }
.exercise-numbers { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.num { display: inline-flex; align-items: center; gap: 6px; font-size: 0.8rem; color: var(--muted); }
.num input { width: 64px; min-height: 40px; padding: 0 8px; border-radius: 10px; border: 1px solid var(--card-border); background: var(--bg); color: var(--fg); font: inherit; font-size: 16px; text-align: center; }
.goal-card { display: grid; gap: 8px; }
.btn-primary { min-height: 52px; border: none; border-radius: 14px; background: var(--accent); color: var(--accent-contrast, #060606); font: inherit; font-weight: 800; cursor: pointer; }
.btn-primary:disabled { opacity: 0.5; cursor: default; }
.btn-secondary { min-height: 48px; border-radius: 14px; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.btn-secondary:disabled { opacity: 0.4; cursor: default; }
</style>
