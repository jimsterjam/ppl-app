<template>
  <AppModal
    :model-value="modelValue"
    :title="wod ? name : ''"
    :confirm-text="editLog ? t('wod.saveEdit') : t('wod.save')"
    :cancel-text="t('common.close')"
    type="info"
    modal-class="wod-modal"
    :close-on-confirm="false"
    @update:model-value="$emit('update:modelValue', $event)"
    @confirm="save"
  >
    <div v-if="wod" class="wod">
      <button v-if="!hideHistoryLink" type="button" class="wod-link" data-testid="wod-history-link" @click="openHistory">{{ t('wod.myWods') }} ›</button>

      <ul class="wod-chips">
        <li v-for="chip in chips" :key="chip.text" class="wod-chip" :class="{ accent: chip.accent }">{{ chip.text }}</li>
      </ul>
      <p class="wod-explain">{{ t(`wod.formats.${wod.format}.explain`) }}</p>

      <!-- Anderes Workout vorschlagen (nur beim heutigen Vorschlag, nicht bei Verlauf/Bearbeiten) -->
      <div v-if="allowSkip && !editLog" class="wod-skip">
        <button type="button" class="wod-skip-btn" :disabled="skipBlocked" data-testid="wod-skip" @click="skipToday">↻ {{ t('wod.skip.button') }}</button>
        <button v-if="skipOffset !== 0" type="button" class="wod-skip-back" :disabled="skipBlocked" data-testid="wod-skip-back" @click="skipStore.back()">{{ t('wod.skip.back') }}</button>
        <p v-if="skipBlocked" class="wod-hint" data-testid="wod-skip-blocked">{{ t('wod.skip.blocked') }}</p>
      </div>

      <!-- Warm-up passend zu den Übungen (Absprache 13.12.); nicht beim Bearbeiten eines alten Eintrags -->
      <WodWarmupCard v-if="!editLog" :wod="wod" />

      <!-- Timer: schon passend zum Workout eingestellt (Absprache 07.12.) -->
      <WodTimerPanel :wod="wod" />

      <!-- Aufgabe: je Format etwas anders (Minuten bei EMOM, Stufen bei der Leiter, Intervalle bei Tabata) -->
      <section class="wod-task" :aria-label="t('wod.taskTitle')">
        <template v-if="wod.format === 'emom'">
          <div v-for="(slot, index) in wod.minutes" :key="index" class="wod-slot">
            <p class="wod-slot-title">{{ t('wod.emomSlot', { n: index + 1 }) }}</p>
            <ul class="wod-cards">
              <WodExerciseCard v-for="mv in slot" :key="mv.exerciseId" :movement="mv" :amount="amount(mv)" :label="label(mv)" />
            </ul>
          </div>
          <p class="wod-note-line">{{ t('wod.emomRepeat') }}</p>
        </template>
        <template v-else>
          <ul class="wod-cards">
            <WodExerciseCard v-for="mv in wod.movements" :key="mv.exerciseId" :movement="mv" :amount="amount(mv)" :label="label(mv)" />
          </ul>
          <p v-if="wod.ladder" class="wod-note-line">{{ t('wod.ladderHint', { steps: wod.ladder.join('-') }) }}</p>
          <template v-if="wod.format === 'tabata'">
            <p class="wod-note-line">{{ t('wod.tabataRound', { rounds: wod.tabata.rounds, work: wod.tabata.workSec, rest: wod.tabata.restSec }) }}</p>
            <p class="wod-note-line">{{ t('wod.tabataBetween', { n: wod.tabata.betweenBlocksSec }) }}</p>
          </template>
        </template>
      </section>

      <p class="wod-scale"><strong>{{ t('wod.easierLabel') }}:</strong> {{ t(`wod.items.${wod.key}.easier`) }}</p>
      <p class="wod-scale"><strong>{{ t('wod.harderLabel') }}:</strong> {{ t(`wod.items.${wod.key}.harder`) }}</p>

      <p v-if="lastLine" class="wod-last" data-testid="wod-last">{{ lastLine }}<template v-if="last?.note"><br>„{{ last.note }}“</template></p>

      <!-- Ergebnis: Runden (AMRAP) oder Zeit (auf Zeit); bei EMOM/Tabata nur "Erledigt" -->
      <div v-if="wod.resultType === 'rounds'" class="wod-field">
        <p class="wod-label">{{ t('wod.roundsLabel') }}</p>
        <div class="wod-stepper">
          <button type="button" class="wod-step" :aria-label="t('wod.roundsMinusAria')" :disabled="rounds === null || rounds <= 0" data-testid="wod-rounds-minus" @click="changeRounds(-1)">−</button>
          <p class="wod-stepper-value" role="status" aria-live="polite"><strong data-testid="wod-rounds-value">{{ rounds === null ? '–' : rounds }}</strong><small>{{ t('wod.roundsUnit') }}</small></p>
          <button type="button" class="wod-step" :aria-label="t('wod.roundsPlusAria')" :disabled="rounds !== null && rounds >= 999" data-testid="wod-rounds-plus" @click="changeRounds(1)">+</button>
        </div>
        <p class="wod-hint">{{ t('wod.roundsNoteHint') }}</p>
      </div>
      <div v-else-if="wod.resultType === 'time'" class="wod-field">
        <p class="wod-label">{{ t('wod.timeLabel') }}</p>
        <div class="wod-time">
          <label class="wod-time-box"><input v-model="minutes" type="number" inputmode="numeric" min="0" max="99" data-testid="wod-minutes" :aria-label="t('wod.minutesLabel')"><small>{{ t('wod.minutesLabel') }}</small></label>
          <span class="wod-colon" aria-hidden="true">:</span>
          <label class="wod-time-box"><input v-model="seconds" type="number" inputmode="numeric" min="0" max="59" data-testid="wod-seconds" :aria-label="t('wod.secondsLabel')"><small>{{ t('wod.secondsLabel') }}</small></label>
        </div>
      </div>

      <div class="wod-field">
        <label class="wod-label" for="wod-note">{{ t('wod.noteLabel') }}</label>
        <textarea id="wod-note" v-model="note" class="wod-textarea" rows="3" maxlength="500" :placeholder="t('wod.notePlaceholder')" data-testid="wod-note"></textarea>
        <p class="wod-counter">{{ t('wod.noteCount', { n: note.length }) }}</p>
        <p class="wod-hint">{{ t('wod.noteTip') }}</p>
      </div>
    </div>
  </AppModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import AppModal from '@/components/AppModal.vue'
import WodTimerPanel from '@/components/WodTimerPanel.vue'
import WodExerciseCard from '@/components/WodExerciseCard.vue'
import WodWarmupCard from '@/components/WodWarmupCard.vue'
import { getWodById } from '@/data/wods'
import { useWodStore } from '@/stores/wodStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodSkipStore } from '@/stores/wodSkipStore'
import { useToastStore } from '@/stores/toastStore'
import { useAuthStore } from '@/stores/authStore'
import { useWodAccess } from '@/composables/useWodAccess'
import { getActiveUid } from '@/utils/userScopedStorage'
import { defaultDurationSec } from '@/utils/wodTimerPlan'
import { formatWodDate, formatWodTime, minSecFromSeconds, secondsFromMinSec } from '@/utils/wodLogs'
import { wodAmountText, wodChips, wodExerciseLabel, wodResultText } from '@/utils/wodDisplay'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  wodId: { type: String, default: '' },
  // Bestehender Eintrag, der geändert wird (sonst: neuer Eintrag für heute)
  editLog: { type: Object, default: null },
  // true: Link "Meine WODs" ausblenden (wenn das Fenster schon aus dieser Ansicht kommt)
  hideHistoryLink: { type: Boolean, default: false },
  // true: "Anderes vorschlagen" anbieten (nur das Fenster der Dashboard-Zeile, nicht Verlauf/Bearbeiten)
  allowSkip: { type: Boolean, default: false },
  // Tag, für den der Vorschlag gilt (die Zeile reicht ihren Tag durch, damit Zeile und Fenster nie verschiedene Tage meinen)
  skipDate: { type: Date, default: null }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const { t, locale } = useI18n()
const router = useRouter()
const store = useWodStore()
const timer = useWodTimerStore()
const skipStore = useWodSkipStore()
const toast = useToastStore()
const authStore = useAuthStore()
// Konto, zu dem das Fenster beim Öffnen gehörte: wechselt das Konto bei offenem Fenster, wird nichts gespeichert (Notiz des alten
// Kontos darf nie unter dem neuen landen)
const ownerUid = ref('')

const wodAccess = useWodAccess()
// Gesperrte Workouts (Pro) zeigen nie Übungen, Ablauf oder Timer – auch nicht über alte Links oder den Verlauf (Absprache 10.12.)
const wod = computed(() => (wodAccess.canUse(props.wodId) ? getWodById(props.wodId) : null))
const name = computed(() => (wod.value ? t(`wod.items.${wod.value.key}.name`) : ''))
const chips = computed(() => (wod.value ? wodChips(wod.value, t) : []))
const amount = (mv) => wodAmountText(mv, t)
const label = (mv) => wodExerciseLabel(mv.exercise)

const rounds = ref(null)
const minutes = ref('')
const seconds = ref('')
const note = ref('')

const fieldsSnapshot = () => JSON.stringify([rounds.value, minutes.value, seconds.value, note.value])

// Beim Öffnen die Felder füllen (bearbeiten) oder leeren (neuer Eintrag)
watch(() => [props.modelValue, props.wodId, props.editLog?.clientId], ([open]) => {
  if (!open) return
  ownerUid.value = getActiveUid()
  const log = props.editLog
  rounds.value = Number.isFinite(log?.rounds) ? log.rounds : null
  const ms = minSecFromSeconds(log?.timeSeconds)
  minutes.value = ms.minutes
  seconds.value = ms.seconds
  note.value = String(log?.note || '')
  let snapshot = ''
  if (!log) { applyPresets(); snapshot = fieldsSnapshot() }
  // Kam das letzte Ergebnis erst jetzt vom Server: Vorgaben nochmals berechnen, aber nur wenn der Nutzer noch nichts geändert hat
  store.refresh().then(() => {
    if (!log && props.modelValue && snapshot && fieldsSnapshot() === snapshot) applyPresets()
  }).catch(() => {})
}, { immediate: true })


// Ergebnisfelder bei einem neuen Eintrag nie leer lassen (Absprache 07.12.: Unerfahrene wissen sonst nicht, was sie eintragen sollen):
// gemessene Zeit des Timers, sonst das letzte Ergebnis, sonst das Zeitlimit; Runden: das letzte Ergebnis.
function applyPresets() {
  const w = wod.value
  if (!w) return
  if (w.resultType === 'time') {
    const fromTimer = timer.status === 'done' && timer.wodId === w.id && timer.uid === getActiveUid() ? Math.floor(timer.finalElapsedMs / 1000) : null
    const lastSec = store.lastFor(w.id, '')?.timeSeconds
    const sec = fromTimer ?? (Number.isFinite(lastSec) ? lastSec : defaultDurationSec(w))
    const ms = minSecFromSeconds(sec)
    minutes.value = ms.minutes
    seconds.value = ms.seconds
  } else if (w.resultType === 'rounds') {
    const lastRounds = store.lastFor(w.id, '')?.rounds
    rounds.value = Number.isFinite(lastRounds) ? lastRounds : null
  }
}

// Stoppt der Timer bei "Fertig"/Zeitlimit, trägt er die Zeit in das offene Fenster ein (neuer Eintrag)
watch(() => timer.status, (now) => {
  // Nur der Timer dieses Workouts: endet ein anderer, bleiben die Eingaben hier unberührt
  if (now === 'done' && props.modelValue && !props.editLog && timer.wodId === wod.value?.id) applyPresets()
})

const last = computed(() => (wod.value ? store.lastFor(wod.value.id, props.editLog?.clientId || '') : null))
const lastLine = computed(() => {
  if (!last.value || !wod.value) return ''
  const date = formatWodDate(last.value.date, locale.value)
  return t('wod.lastTime', { date, result: wodResultText(last.value, wod.value, t, formatWodTime) })
})

function changeRounds(delta) {
  const next = (rounds.value ?? 0) + delta
  rounds.value = Math.max(0, Math.min(999, next))
}

function close() { emit('update:modelValue', false) }

// Anderes Workout vorschlagen: gesperrt, solange ein Timer läuft oder sein Ergebnis noch offen ist (sonst verschwände das Workout)
const skipBlocked = computed(() => timer.status !== 'idle')
const skipDay = () => props.skipDate || new Date()
const skipOffset = computed(() => skipStore.offsetFor(skipDay()))
function skipToday() {
  if (skipBlocked.value) return
  skipStore.skip(skipDay(), wodAccess.suggestionList.value.length)
}

// Der Start des Timers öffnet die Großansicht: das Fenster macht Platz (der Timer läuft weiter)
watch(() => timer.expanded, (open) => { if (open && props.modelValue) close() })

function save() {
  if (!wod.value) return
  const saved = store.save({
    clientId: props.editLog?.clientId,
    wodId: wod.value.id,
    date: props.editLog?.date,
    rounds: wod.value.resultType === 'rounds' ? rounds.value : null,
    timeSeconds: wod.value.resultType === 'time' ? secondsFromMinSec(minutes.value, seconds.value) : null,
    note: note.value
  }, { expectUid: ownerUid.value })
  if (saved) toast.show(t('wod.saved'), { type: 'success', duration: 2000 })
  // Ein fertiger Timer dieses Workouts ist damit abgeholt
  if (saved && !props.editLog && timer.status === 'done' && timer.wodId === wod.value.id) timer.clear()
  emit('saved', saved)
  close()
}

// Konto gewechselt (Abmelden/Anmelden) bei offenem Fenster: schließen und Eingaben verwerfen
watch(() => authStore.uid, (now, before) => {
  if (!props.modelValue || now === before) return
  note.value = ''
  rounds.value = null
  minutes.value = ''
  seconds.value = ''
  close()
})

function openHistory() {
  close()
  router.push({ name: 'wods' })
}
</script>

<style scoped>
.wod { display: grid; gap: 12px; text-align: left; }
.wod-link { justify-self: end; min-height: 44px; padding: 0 4px; border: none; background: transparent; color: var(--accent-text, var(--accent)); font: inherit; font-weight: 700; font-size: 0.9rem; cursor: pointer; margin-bottom: -10px; }
.wod-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.wod-chip { font-size: 0.78rem; font-weight: 700; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--card-border); color: var(--fg); }
.wod-chip.accent { border-color: var(--accent); color: var(--accent-text, var(--accent)); }
.wod-explain { margin: 0; color: var(--muted); font-size: 0.85rem; line-height: 1.45; }
.wod-task { display: grid; gap: 8px; }
.wod-cards { margin: 0; padding: 0; list-style: none; }
.wod-amount { flex: 0 0 3.4em; color: var(--accent-text, var(--accent)); font-weight: 700; font-variant-numeric: tabular-nums; }
.wod-slot-title { margin: 6px 0 0; font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
.wod-note-line { margin: 0 0 6px; font-size: 0.82rem; color: var(--muted); line-height: 1.4; }
.wod-skip { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.wod-skip-btn, .wod-skip-back { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-weight: 700; font-size: 0.9rem; cursor: pointer; }
.wod-skip-back { border-color: transparent; color: var(--muted); text-decoration: underline; font-weight: 600; }
.wod-skip-btn:disabled, .wod-skip-back:disabled { opacity: 0.4; cursor: default; }
.wod-scale { margin: 0; font-size: 0.85rem; color: var(--muted); line-height: 1.45; }
.wod-scale strong { color: var(--fg); }
.wod-last { margin: 0; padding: 9px 11px; border-radius: 12px; border: 1px dashed var(--card-border); font-size: 0.85rem; line-height: 1.45; }
.wod-field { display: grid; gap: 6px; }
.wod-label { margin: 0; font-size: 0.85rem; color: var(--muted); }
.wod-hint { margin: 0; font-size: 0.78rem; color: var(--muted); line-height: 1.4; }
.wod-stepper { display: flex; align-items: center; justify-content: center; gap: 26px; }
.wod-step { width: 48px; height: 48px; min-height: 48px; padding: 0; border-radius: 50%; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-size: 1.5rem; font-weight: 700; cursor: pointer; }
.wod-step:disabled { opacity: 0.35; cursor: default; }
.wod-stepper-value { margin: 0; display: grid; justify-items: center; min-width: 64px; }
.wod-stepper-value strong { font-size: 2rem; line-height: 1.1; font-variant-numeric: tabular-nums; }
.wod-stepper-value small { color: var(--muted); font-size: 0.78rem; }
.wod-time { display: flex; align-items: center; justify-content: center; gap: 10px; }
.wod-time-box { display: grid; justify-items: center; gap: 2px; }
.wod-time-box input { width: 88px; min-height: 52px; text-align: center; font: inherit; font-size: 1.6rem; font-weight: 700; border-radius: 12px; border: 1px solid var(--card-border); background: var(--card-soft); color: var(--fg); }
.wod-time-box small { color: var(--muted); font-size: 0.72rem; }
.wod-colon { font-size: 1.5rem; font-weight: 700; padding-bottom: 14px; }
.wod-textarea { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--card-border); background: var(--card-soft); color: var(--fg); font: inherit; font-size: 0.95rem; resize: vertical; min-height: 64px; }
.wod-counter { margin: 0; text-align: right; font-size: 0.72rem; color: var(--muted); }
</style>
