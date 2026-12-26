<template>
  <!-- Fokus-Modus (Absprache Jimmy 19.10.): Großansicht für den aktuellen Satz; die Pause zeigt der Pausentimer
       (RestTimerBar, ebenfalls groß). Modal-Muster: Teleport + Scroll-Sperre; Minimieren beendet nichts. -->
  <Teleport to="body">
    <div v-if="focus.visible && current" class="fm" role="dialog" aria-modal="true" :aria-label="t('focus.dialogAria')">
      <div class="fm-top">
        <span class="fm-clock" aria-hidden="true">{{ clockText }}</span>
        <button type="button" class="fm-chip" :aria-label="t('focus.overviewAria')" @click="focus.minimize()">
          <span aria-hidden="true">⌄</span> {{ t('focus.overview') }}
        </button>
      </div>

      <div class="fm-body">
        <p class="fm-kicker">{{ t('focus.exerciseOf', { n: current.exPos, total: current.exCount }) }}</p>
        <h2 class="fm-name">{{ current.name }}</h2>
        <div class="fm-dots" aria-hidden="true">
          <i v-for="n in current.setTotal" :key="n" :class="{ done: n < current.setNumber, cur: n === current.setNumber }"></i>
        </div>
        <p class="fm-hint">
          <template v-if="current.isWarmup">{{ t('focus.warmupSetOf', { n: current.setNumber, total: current.setTotal }) }}</template>
          <template v-else>{{ t('focus.setOf', { n: current.setNumber, total: current.setTotal }) }}<template v-if="hintText"> · {{ hintText }}</template></template>
        </p>
        <p v-if="current.isWarmup" class="fm-warm-note">{{ t('focus.warmupNote') }}</p>

        <!-- Wiederholungen (Kraft und Wiederholungen in fester Zeit) - bei fester Zeit VOR dem Ring, damit sie sichtbar und änderbar bleiben -->
        <div v-if="current.mode === 'repsTime'" class="fm-step">
          <p class="fm-step-label">{{ t('focus.reps') }}</p>
          <div class="fm-step-row">
            <button type="button" class="fm-step-btn" :aria-label="t('focus.repsMinusAria')" v-bind="spinBind('reps', -1)">−</button>
            <span class="fm-step-value">{{ repsText }}</span>
            <button type="button" class="fm-step-btn" :aria-label="t('focus.repsPlusAria')" v-bind="spinBind('reps', 1)">+</button>
          </div>
        </div>

        <!-- Zeit halten / Wiederholungen in fester Zeit: Satz-Timer -->
        <template v-if="current.mode !== 'weight'">
          <!-- Art des Timers (nur Zeit-Übungen, vor dem Start): Halten / Hoch / Runter (Begriffe wie im Dashboard-Timer) -->
          <div v-if="current.mode === 'time' && !timerStarted" class="fm-kind" role="radiogroup" :aria-label="t('focus.kindAria')">
            <button
              v-for="opt in kindOptions"
              :key="opt.value"
              type="button"
              role="radio"
              class="fm-kind-btn"
              :class="{ on: kind === opt.value }"
              :aria-checked="kind === opt.value"
              @click="emit('kind', opt.value)"
            >{{ t(opt.label) }}</button>
          </div>
          <!-- Stoppuhr (z. B. Stationary Bike) -->
          <template v-if="isStopwatch">
            <div class="fm-ring" role="timer" aria-live="off">
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle class="fm-ring-track" cx="50" cy="50" r="46" />
                <circle v-if="current.timerKind === 'down'" class="fm-ring-progress" cx="50" cy="50" r="46" :stroke-dasharray="RING_LENGTH" :stroke-dashoffset="swRingOffset" />
              </svg>
              <div class="fm-ring-text">
                <span class="fm-ring-time">{{ inPrep ? timerText : swText }}</span>
                <span class="fm-ring-label">{{ swLabel }}</span>
              </div>
            </div>
            <!-- Zielzeit wie im Dashboard-Timer: Minuten und Sekunden -->
            <div v-if="current.timerKind === 'down' && !timerStarted" class="fm-target">
              <button type="button" class="fm-target-field" :aria-label="t('timer.minutes')" @click="openTargetPicker('minutes')">
                <span class="fm-target-label">{{ t('timer.minutes') }}</span>
                <b>{{ targetMinutes }}</b>
              </button>
              <button type="button" class="fm-target-field" :aria-label="t('timer.seconds')" @click="openTargetPicker('seconds')">
                <span class="fm-target-label">{{ t('timer.seconds') }}</span>
                <b>{{ targetSecondsPart }}</b>
              </button>
            </div>
          </template>
          <template v-else>
          <div class="fm-ring" :class="{ 'fm-ring--compact': current.mode === 'repsTime' }" role="timer" aria-live="off">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle class="fm-ring-track" cx="50" cy="50" r="46" />
              <circle class="fm-ring-progress" cx="50" cy="50" r="46" :stroke-dasharray="RING_LENGTH" :stroke-dashoffset="ringOffset" />
            </svg>
            <div class="fm-ring-text">
              <span class="fm-ring-time">{{ timerText }}</span>
              <span class="fm-ring-label">{{ inPrep ? t('focus.getReady') : timerStarted ? t('focus.remaining') : t('focus.holdTime') }}</span>
            </div>
          </div>
          <div class="fm-row">
            <button type="button" class="fm-btn" :aria-label="t('focus.minusSecAria')" @click="adjustSeconds(-15)">{{ t('restTimer.minusLabel') }}</button>
            <button type="button" class="fm-btn" :aria-label="t('focus.plusSecAria')" @click="adjustSeconds(15)">{{ t('restTimer.plusLabel') }}</button>
          </div>
          </template>
        </template>

        <!-- Kraftsatz: Wiederholungen und Gewicht als Drehräder (Absprache Jimmy 21.12.) - große Gewichtssprünge in einem Wisch -->
        <div v-if="current.mode === 'weight'" class="fm-step fm-wheels">
          <div class="fm-wheels-labels" aria-hidden="true">
            <span class="fm-wl-reps">{{ t('focus.repsShort') }}</span>
            <span class="fm-wl-weight">{{ t('focus.weightKg') }}</span>
          </div>
          <div class="fm-wheels-row">
            <div class="fm-wband" aria-hidden="true"></div>
            <ScrollWheel class="fm-w-reps" :model-value="repsValue" :options="repsOptions" :label="t('focus.reps')" @update:model-value="onRepsWheel" />
            <ScrollWheel class="fm-w-whole" align="end" :model-value="weightWhole" :options="wholeOptions" :label="t('focus.weightWholeAria')" @update:model-value="onWholeWheel" />
            <span class="fm-wsep" aria-hidden="true">{{ t('focus.decimalSep') }}</span>
            <ScrollWheel class="fm-w-dec" align="start" :model-value="weightDec" :options="DEC_OPTIONS" :label="t('focus.weightDecimalAria')" :format="decLabel" @update:model-value="onDecWheel" />
          </div>
        </div>
      </div>

      <!-- Aufwärmsatz: kein Timer - abhaken oder überspringen. -->
      <div v-if="current.isWarmup" class="fm-actions">
        <button type="button" class="fm-cta" @click="emit('done', {})">
          <span aria-hidden="true">✓</span> {{ t('focus.warmupDone') }}
        </button>
        <button type="button" class="fm-btn fm-btn-wide" @click="emit('skip')">{{ t('focus.warmupSkip') }}</button>
      </div>
      <div v-else class="fm-actions">
        <!-- "Start" nur beim ersten Satz einer Übung; ab Satz 2 läuft der Timer von selbst los (siehe Watcher). -->
        <button v-if="current.mode !== 'weight' && !timerStarted && current.setNumber <= 1" type="button" class="fm-cta" @click="startTimer">
          {{ t('focus.start') }}
        </button>
        <template v-else-if="current.mode !== 'weight' && timerStarted">
          <button type="button" class="fm-btn fm-btn-wide" @click="toggleTimer">
            {{ focus.timerRunning ? t('focus.pause') : t('focus.resumeTimer') }}
          </button>
        </template>
        <!-- Stoppuhr: stoppen und speichern (Herunterzählen endet am Ziel von selbst) -->
        <button v-if="isStopwatch && timerStarted" type="button" class="fm-cta" @click="emit('done', { stopwatch: true })">
          <span aria-hidden="true">✓</span> {{ t('focus.stopSave') }}
        </button>
        <button
          v-else-if="current.mode === 'weight' || current.mode === 'repsTime' || timerStarted"
          type="button"
          class="fm-cta"
          :class="{ outline: current.mode === 'time' }"
          @click="emit('done', { early: current.mode === 'time' })"
        >
          <span aria-hidden="true">✓</span> {{ current.mode === 'time' ? t('focus.earlyDone') : t('focus.done') }}
        </button>
      </div>
    </div>

    <!-- Minimiert: große, gut lesbare Leiste, Tippen öffnet die Großansicht. Läuft eine Pause, zeigt die App
         stattdessen immer die Pausen-Leiste (RestTimerBar.vue, mit −15/+15/Überspringen), damit sie überall gleich aussieht. -->
    <button v-if="focus.active && focus.minimized && !rest.isVisible" type="button" class="fm-mini" :aria-label="t('focus.openAria')" @click="emit('open')">
      <span class="fm-mini-time">{{ miniTime }}</span>
      <span class="fm-mini-text">
        <b>{{ miniTitle }}</b>
        <span v-if="miniSub">{{ miniSub }}</span>
      </span>
      <span class="fm-mini-go" aria-hidden="true"><Maximize2 class="fm-mini-go-icon" /></span>
    </button>
    <NumberPicker
      :visible="pickerVisible"
      :value="pickerValue"
      :min="0"
      :max="pickerField === 'minutes' ? 60 : 59"
      :step="1"
      :title="pickerField === 'minutes' ? t('timer.minutes') : t('timer.seconds')"
      :confirm-text="t('common.done')"
      :cancel-text="t('common.cancel')"
      @update:value="pickerValue = $event"
      @confirm="onTargetPicked"
      @cancel="pickerVisible = false"
    />
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFocusModeStore } from '@/stores/focusModeStore'
import { useRestTimerStore } from '@/stores/restTimerStore'
import { useTransitionTimerStore } from '@/stores/transitionTimerStore'
import { useSessionStopwatchStore } from '@/stores/sessionStopwatch'
import { Maximize2 } from 'lucide-vue-next'
import { formatRest } from '@/utils/restTimerRules'
import { useScrollLock } from '@/composables/useScrollLock'
import ScrollWheel from '@/components/ScrollWheel.vue'
import NumberPicker from '@/components/NumberPicker.vue'
import { isStopwatchKind, stopwatchTargetSeconds } from '@/utils/timerKind'

// current: { key, exPos, exCount, name, setNumber, setTotal, mode, row, targetText, durationTarget, isWarmup } oder null
// (isWarmup: Aufwärmsatz - Nummer/Anzahl zählen nur Aufwärmsätze, kein Timer)
const props = defineProps({
  current: { type: Object, default: null }
})
const emit = defineEmits(['done', 'skip', 'adjust', 'spin', 'set', 'open', 'kind'])
const { t } = useI18n()
const focus = useFocusModeStore()
const rest = useRestTimerStore()
const transition = useTransitionTimerStore()
const stopwatch = useSessionStopwatchStore()

const RING_LENGTH = 2 * Math.PI * 46

const clockText = computed(() => formatRest(stopwatch.elapsedMs))

const row = computed(() => props.current?.row || null)
const isOwnTimer = computed(() => !!props.current && focus.timerKey === props.current.key)
const timerStarted = computed(() => isOwnTimer.value && focus.timerStarted)
// Stoppuhr (Cardio): Art kommt aus der Übung (current.timerKind), gemerkt je Übung und Konto.
const KIND_OPTIONS = [
  { value: 'hold', label: 'focus.kindHold' },
  { value: 'up', label: 'timer.directionUp' },
  { value: 'down', label: 'timer.directionDown' }
]
const kindOptions = computed(() => KIND_OPTIONS.filter((o) => !props.current?.timerKinds || props.current.timerKinds.includes(o.value)))
const kind = computed(() => props.current?.timerKind || 'hold')
const isStopwatch = computed(() => props.current?.mode === 'time' && isStopwatchKind(kind.value))
const swTarget = computed(() => (timerStarted.value && focus.countUp ? focus.upTargetSec : kind.value === 'down' ? stopwatchTargetSeconds(row.value) : 0))
const swElapsedMs = computed(() => (timerStarted.value && focus.countUp ? focus.upElapsedMs : 0))
const swText = computed(() => {
  if (swTarget.value > 0) return formatRest(Math.ceil((swTarget.value * 1000 - swElapsedMs.value) / 1000) * 1000)
  return formatRest(Math.floor(swElapsedMs.value / 1000) * 1000)
})
const swTargetText = computed(() => formatRest(swTarget.value * 1000))
const swLabel = computed(() => {
  if (inPrep.value) return t('focus.getReady')
  if (swTarget.value > 0) return timerStarted.value ? t('focus.remainingOf', { time: swTargetText.value }) : t('focus.stopwatchTarget')
  return timerStarted.value ? (focus.timerRunning ? t('focus.stopwatchRunning') : t('focus.stopwatchPaused')) : t('focus.stopwatch')
})
const swRingOffset = computed(() => {
  if (!swTarget.value) return 0
  const share = Math.min(1, Math.max(0, 1 - swElapsedMs.value / (swTarget.value * 1000)))
  return RING_LENGTH * (1 - share)
})
// Zielzeit in Minuten und Sekunden (wie im Dashboard-Timer), Auswahl über das gleiche Drehrad
const targetMinutes = computed(() => Math.floor(swTarget.value / 60))
const targetSecondsPart = computed(() => swTarget.value % 60)
const pickerVisible = ref(false)
const pickerField = ref('minutes')
const pickerValue = ref(0)
function openTargetPicker(field) {
  pickerField.value = field
  pickerValue.value = field === 'minutes' ? targetMinutes.value : targetSecondsPart.value
  pickerVisible.value = true
}
function onTargetPicked(value) {
  const v = Math.max(0, Math.round(Number(value) || 0))
  const total = pickerField.value === 'minutes' ? v * 60 + targetSecondsPart.value : targetMinutes.value * 60 + v
  pickerVisible.value = false
  emit('set', 'durationSeconds', total)
}

const plannedSeconds = computed(() => {
  const sec = Number(row.value?.durationSeconds)
  return Number.isFinite(sec) && sec > 0 ? sec : 60
})
// Countdown vor dem Satz (10 s): große Zahl statt der Satzzeit.
const inPrep = computed(() => timerStarted.value && focus.inPrep)
const timerText = computed(() => {
  if (inPrep.value) return String(Math.ceil(focus.prepRemainingMs / 1000))
  if (isStopwatch.value && timerStarted.value) return swText.value
  if (timerStarted.value) return formatRest(Math.ceil(focus.remainingMs / 1000) * 1000)
  return formatRest(plannedSeconds.value * 1000)
})
const ringOffset = computed(() => {
  if (!timerStarted.value || inPrep.value) return 0
  const total = Math.max(1, focus.durationSec) * 1000
  const share = Math.min(1, Math.max(0, focus.remainingMs / total))
  return RING_LENGTH * (1 - share)
})

const hintText = computed(() => {
  const cur = props.current
  if (!cur) return ''
  if (isStopwatch.value) return kind.value === 'down' ? t('focus.targetTime', { time: formatRest(stopwatchTargetSeconds(row.value) * 1000) }) : ''
  if (cur.mode === 'time') return t('focus.targetSeconds', { seconds: plannedSeconds.value })
  if (cur.mode === 'repsTime') return t('focus.targetTime', { time: formatRest(plannedSeconds.value * 1000) })
  return cur.targetText ? t('focus.targetReps', { range: cur.targetText }) : ''
})

const repsText = computed(() => {
  const v = Number(row.value?.reps)
  return Number.isFinite(v) && v > 0 ? String(v) : '–'
})

// Drehräder (Kraftsatz): Wdh. 1–100 (mehr nur, wenn schon so gespeichert), Gewicht ganze kg + 0,25er-Schritte.
const DEC_OPTIONS = [0, 0.25, 0.5, 0.75]
const decLabel = (v) => String(Math.round(v * 100)).padStart(2, '0')
function rangeTo(max) { return Array.from({ length: max + 1 }, (_, i) => i) }
const repsValue = computed(() => {
  const v = Math.round(Number(row.value?.reps))
  return Number.isFinite(v) && v > 0 ? Math.min(500, v) : 1
})
// Listen nur neu bauen, wenn ein gespeicherter Wert über den Standardbereich hinausgeht (sonst bliebe das Rad bei jedem Schritt neu).
const repsMax = computed(() => Math.max(100, repsValue.value))
const repsOptions = computed(() => Array.from({ length: repsMax.value }, (_, i) => i + 1))
// Nur die ANZEIGE rundet auf den nächsten 0,25-Schritt; der gespeicherte Wert bleibt, bis jemand ein Rad dreht.
const weightQuarter = computed(() => {
  const v = Number(row.value?.weight)
  return Number.isFinite(v) && v > 0 ? Math.min(1000, Math.round(v * 4) / 4) : 0
})
const weightWhole = computed(() => Math.floor(weightQuarter.value))
const weightDec = computed(() => weightQuarter.value - weightWhole.value)
const wholeMax = computed(() => Math.max(500, weightWhole.value))
const wholeOptions = computed(() => rangeTo(wholeMax.value))
function emitWeight(whole, dec) {
  emit('set', 'weight', Math.min(1000, Number((whole + dec).toFixed(2))))
}
const onRepsWheel = (v) => emit('set', 'reps', v)
// Ganze kg drehen: den genauen Rest (z. B. 62,3 -> ,05 über der Anzeige 62,25) behalten statt ihn wegzurunden.
const weightExact = computed(() => {
  const v = Number(row.value?.weight)
  return Number.isFinite(v) && v > 0 ? Math.min(1000, v) : 0
})
const onWholeWheel = (v) => emitWeight(v, weightDec.value + (weightExact.value - weightQuarter.value))
const onDecWheel = (d) => emitWeight(weightWhole.value, d)

// Nur bei geöffneter Großansicht (FocusMode ist im Workout immer eingehängt): Was die Räder zeigen, ist auch gespeichert.
// Leeres Wdh.-Feld -> Ziel (wie das Plus bisher). Das Gewicht wird hier NIE angefasst: Nachkommawerte (z. B. 62,3) bleiben
// exakt gespeichert, auch wenn das Rad den nächsten 0,25-Schritt anzeigt (Jim 21.12.).
watch([() => props.current?.key, () => focus.visible], () => {
  const cur = props.current
  if (!focus.visible || !cur || cur.mode !== 'weight') return
  if (!(Number(cur.row?.reps) > 0)) emit('adjust', 'reps', 1)
}, { immediate: true })

// Gedrückt halten wiederholt und beschleunigt (wie die Pfeile in der Übersicht); Tastatur: einzelner Schritt.
function spinBind(field, direction) {
  return {
    onPointerdown: (e) => { e.preventDefault(); emit('spin', field, direction, true) },
    onPointerup: () => emit('spin', field, direction, false),
    onPointerleave: () => emit('spin', field, direction, false),
    onPointercancel: () => emit('spin', field, direction, false),
    onKeydown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); emit('adjust', field, direction) }
    }
  }
}
function stopAllSpins() {
  emit('spin', 'reps', 1, false)
}
onMounted(() => window.addEventListener('pointerup', stopAllSpins))
onBeforeUnmount(() => { window.removeEventListener('pointerup', stopAllSpins); stopAllSpins() })

function startTimer() {
  if (!props.current) return
  if (isStopwatch.value) {
    focus.startStopwatch(props.current.key, kind.value === 'down' ? stopwatchTargetSeconds(row.value) : 0)
    return
  }
  focus.startTimer(props.current.key, plannedSeconds.value)
}
function toggleTimer() {
  if (focus.timerRunning) focus.pauseTimer()
  else focus.resumeTimer()
}
function adjustSeconds(delta) {
  if (timerStarted.value) {
    focus.adjustTimer(delta)
  } else {
    emit('adjust', 'durationSeconds', delta)
  }
}

// Ab Satz 2 einer Zeitübung startet der Satz-Timer sofort, sobald die Ansicht sichtbar ist und keine Pause bzw. kein
// Übergang mehr läuft (auch wenn die Pause übersprungen wurde). Pro Satz nur einmal, damit ein abgelaufener
// Timer (Wiederholungen in fester Zeit) nicht von selbst neu startet.
let autoStartedKey = ''
watch([() => props.current?.key, () => focus.visible, () => rest.isVisible, () => transition.isActive], () => {
  const cur = props.current
  if (!cur || cur.isWarmup || cur.mode === 'weight' || cur.setNumber <= 1) return
  if (!focus.visible || rest.isVisible || transition.isActive) return
  if (autoStartedKey === cur.key || isOwnTimer.value) return
  autoStartedKey = cur.key
  startTimer()
}, { immediate: true })

// Minimierte Leiste: Pause hat Vorrang, dann der Satz-Timer, sonst der aktuelle Satz.
const miniTime = computed(() => {
  if (transition.isActive) return formatRest(Math.floor(transition.elapsedMs / 1000) * 1000)
  if (timerStarted.value) return timerText.value
  return props.current ? `${props.current.setNumber}/${props.current.setTotal}` : ''
})
const miniTitle = computed(() => {
  if (transition.isActive) return t('transition.label')
  if (inPrep.value) return t('focus.miniPrep')
  if (timerStarted.value) return isStopwatch.value ? t('focus.miniStopwatch') : t('focus.miniHold')
  if (props.current?.isWarmup) return t('focus.miniWarmup', { n: props.current.setNumber })
  return t('focus.miniSet', { n: props.current?.setNumber || 1 })
})
const miniSub = computed(() => props.current?.name || '')

const { lock, unlock } = useScrollLock()
watch(() => focus.visible, (open) => (open ? lock() : unlock()), { immediate: true })
onBeforeUnmount(unlock)
</script>

<style scoped>
.fm {
  position: fixed;
  inset: 0;
  /* Unter dem großen Pausen-Fenster (1290), über Navigation und Leisten. */
  z-index: 1280;
  display: flex;
  flex-direction: column;
  padding: calc(env(safe-area-inset-top, 0px) + 14px) 18px calc(env(safe-area-inset-bottom, 0px) + 18px);
  background: var(--bg, #08090b);
  color: var(--fg);
  overflow-y: auto;
}
.fm-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.fm-clock { font-size: 1.05rem; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--muted); }
.fm-chip {
  min-width: 0;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
}
/* Body scrollt selbst: bei kleinen Displays läuft der Inhalt nicht mehr über die Knöpfe unten (Wiederholungen bei fester Zeit). */
.fm-body { flex: 1 1 auto; display: flex; flex-direction: column; gap: 4px; min-height: 0; overflow-y: auto; }
.fm-actions { flex: 0 0 auto; }
.fm-kicker { margin: 4px 0 0; color: var(--muted); font-size: 0.85rem; letter-spacing: 0.08em; text-transform: uppercase; }
.fm-name { margin: 2px 0 6px; font-size: 1.9rem; line-height: 1.12; font-weight: 800; overflow-wrap: anywhere; }
.fm-dots { display: flex; gap: 8px; margin: 6px 0 4px; }
.fm-dots i { flex: 1; height: 8px; border-radius: 4px; background: var(--line-strong, rgba(128, 128, 128, 0.3)); }
.fm-dots i.done { background: var(--accent); }
.fm-dots i.cur { background: color-mix(in srgb, var(--accent) 45%, transparent); outline: 2px solid var(--accent); }
.fm-hint { margin: 2px 0 8px; color: var(--muted); font-size: 1.02rem; }
.fm-warm-note { margin: 0 0 6px; color: var(--muted); font-size: 0.9rem; }

.fm-step { margin-top: 10px; padding: 12px; border-radius: 22px; border: 1px solid var(--card-border); background: var(--bg-panel, var(--surface)); }
.fm-step-label { margin: 0 0 6px; text-align: center; color: var(--muted); font-size: 0.9rem; }
.fm-step-row { display: grid; grid-template-columns: 68px 1fr 68px; align-items: center; gap: 8px; }
.fm-step-value { text-align: center; font-size: 3.4rem; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; }
.fm-step-btn {
  min-width: 0;
  min-height: 68px;
  padding: 0;
  border-radius: 18px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-size: 2.2rem;
  font-weight: 500;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.fm-step-btn:active { background: color-mix(in srgb, var(--accent) 22%, var(--surface)); }

.fm-wheels { padding: 8px 12px 6px; }
.fm-wheels-labels { display: grid; grid-template-columns: 1fr 2.4fr; gap: 10px; text-align: center; color: var(--muted); font-size: 0.9rem; }
.fm-wheels-row { position: relative; display: grid; grid-template-columns: 1fr 1.1fr auto 0.8fr; align-items: center; column-gap: 4px; }
.fm-wheels-row > .fm-w-reps { margin-right: 10px; }
.fm-wsep { font-size: 2.1rem; font-weight: 800; line-height: 1; position: relative; z-index: 1; margin: 0 -1px; }
/* Band hinter den Rädern: markiert die gewählte Zeile (80 px Polster = 2 Einträge à 40 px). */
.fm-wband { position: absolute; left: 0; right: 0; top: 80px; height: 40px; border-radius: 10px; background: color-mix(in srgb, var(--fg) 8%, transparent); pointer-events: none; }
.fm-ring { position: relative; width: min(84vw, 44vh, 360px); aspect-ratio: 1; margin: 10px auto 8px; }
.fm-ring--compact { width: min(44vw, 180px); margin-top: 6px; }
.fm-ring--compact .fm-ring-time { font-size: 2.6rem; }
.fm-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.fm-ring-track { fill: none; stroke: var(--line-strong, rgba(128, 128, 128, 0.3)); stroke-width: 6; }
.fm-ring-progress { fill: none; stroke: var(--accent); stroke-width: 6; stroke-linecap: round; transition: stroke-dashoffset 0.25s linear; }
.fm-ring-text { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.fm-ring-time { font-size: clamp(3.6rem, 17vw, 5.6rem); font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; }
.fm-ring-label { color: var(--muted); font-size: 1.05rem; }
.fm-row { display: flex; gap: 10px; }

.fm-btn {
  flex: 1;
  min-width: 0;
  min-height: 56px;
  padding: 0 12px;
  border-radius: 16px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-size: 1.15rem;
  font-weight: 700;
  cursor: pointer;
}
.fm-btn-wide { width: 100%; flex: 0 0 auto; }
.fm-kind { display: flex; gap: 6px; padding: 4px; border-radius: 14px; border: 1px solid var(--card-border); background: var(--surface); margin: 4px 0 6px; }
.fm-kind-btn { flex: 1; min-height: 44px; padding: 0 6px; border: 0; border-radius: 10px; background: transparent; color: var(--fg); font: inherit; font-size: 0.95rem; font-weight: 700; cursor: pointer; }
.fm-kind-btn.on { background: var(--accent); color: var(--accent-contrast, #060606); }
.fm-target { display: flex; justify-content: center; gap: 12px; margin: 4px 0 6px; }
.fm-target-field { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 110px; min-height: 64px; padding: 8px 14px; border-radius: 14px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; cursor: pointer; }
.fm-target-field b { font-size: 1.6rem; font-variant-numeric: tabular-nums; }
.fm-target-label { color: var(--muted); font-size: 0.9rem; font-weight: 600; }
.fm-chips { display: flex; justify-content: center; gap: 8px; margin: 4px 0 6px; }
.fm-chip-btn { min-height: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 700; cursor: pointer; }
.fm-chip-btn.on { border-color: var(--accent); color: var(--accent); }
.fm-chip-btn:disabled { opacity: 0.5; cursor: default; }
.fm-actions { display: flex; flex-direction: column; gap: 10px; padding-top: 12px; }
.fm-cta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  min-height: 76px;
  border: none;
  border-radius: 20px;
  background: linear-gradient(120deg, var(--accent), var(--accent-strong));
  color: var(--accent-contrast, #060606);
  font: inherit;
  font-size: 1.5rem;
  font-weight: 800;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.fm-cta.outline { background: transparent; color: var(--fg); border: 2px solid var(--accent); }
.fm-cta:active { transform: scale(0.99); }

.fm-mini {
  position: fixed;
  left: 10px;
  right: 10px;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 78px);
  z-index: 1250;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 72px;
  padding: 10px 12px;
  border-radius: 20px;
  border: 1.5px solid var(--accent);
  background: color-mix(in srgb, var(--bg-panel, #0c0d10) 92%, var(--accent) 8%);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.fm-mini-time { font-size: 2rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.fm-mini-text { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
.fm-mini-text b { font-size: 1rem; }
.fm-mini-text span { color: var(--muted); font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fm-mini-go { flex: 0 0 auto; display: grid; place-items: center; width: 60px; height: 60px; border-radius: 16px; background: var(--accent); color: var(--accent-contrast, #060606); }
.fm-mini-go-icon { width: 30px; height: 30px; stroke-width: 2.6; }

@media (max-height: 700px) {
  .fm-step-value { font-size: 2.8rem; }
  .fm-step-btn { min-height: 58px; }
  .fm-cta { min-height: 64px; font-size: 1.3rem; }
  .fm-ring-time { font-size: clamp(3rem, 14vw, 4.4rem); }
}
</style>
