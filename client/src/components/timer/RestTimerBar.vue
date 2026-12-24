<template>
  <!-- Pausentimer zwischen Sätzen (stores/restTimerStore.js).
       Standard: groß in der Mitte (Vollbild-Overlay), aus ~2 m lesbar (User-Report 2026-10-01).
       "Verkleinern" bzw. Einstellung "Leiste" -> kompakte Leiste unten über der Navigation; die
       Pause läuft dabei unverändert weiter. Läuft gleichzeitig ein Intervall-Timer (oben), wird
       die Leiste kompakter gezeigt. -->
  <Teleport to="body">
    <div
      v-if="showOverlay"
      class="rest-overlay"
      :class="{ finished: rest.showFinished, ending: isEnding, 'with-next': !!nextSet && !rest.showFinished }"
      role="dialog"
      aria-modal="true"
      :aria-label="t('restTimer.overlayAria')"
    >
      <div class="ro-inner">
        <template v-if="rest.showFinished">
          <p class="ro-finished">{{ t('restTimer.finished') }}</p>
          <p v-if="nextSet" class="ro-next">
            <span class="ro-next-name">{{ nextSet.name }}</span>
            <span class="ro-next-detail">{{ nextSetDetail }}</span>
          </p>
          <button type="button" class="ro-btn ro-primary" @click="rest.clear()">{{ t('restTimer.continue') }}</button>
        </template>

        <template v-else>
          <p class="ro-label">{{ t('restTimer.label') }}</p>
          <!-- Medienlautstärke auf 0 (Lauter-Tasten): Gong und 3-2-1 wären nicht zu hören (Absprache Jimmy 12.11.) -->
          <p v-if="rest.mediaMuted" class="ro-muted" role="status">{{ t('restTimer.mediaMuted') }}</p>
          <div class="ro-ring" role="timer" aria-live="off">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle class="ro-ring-track" cx="50" cy="50" r="46" />
              <circle
                class="ro-ring-progress"
                cx="50"
                cy="50"
                r="46"
                :stroke-dasharray="RING_LENGTH"
                :stroke-dashoffset="ringOffset"
              />
            </svg>
            <span class="ro-time" :class="{ long: timeText.length > 4 }">{{ timeText }}</span>
          </div>

          <div v-if="nextSet" class="ro-next ro-next-edit">
            <span class="ro-next-label">{{ t('restTimer.nextSet') }}</span>
            <span class="ro-next-name">{{ nextSet.name }} · {{ t('restTimer.setNumber', { n: nextSet.setNumber }) }}</span>
            <!-- Vor dem Satz noch anpassbar (z. B. wenn der letzte Satz zu schwer war). -->
            <div v-if="nextSet.mode && nextSet.mode !== 'time'" class="ro-adjust">
              <span class="ro-adjust-label">{{ t('focus.reps') }}</span>
              <button type="button" class="ro-adjust-btn" :aria-label="t('focus.repsMinusAria')" v-bind="spinBind('reps', -1)">−</button>
              <span class="ro-adjust-value">{{ nextRepsText }}</span>
              <button type="button" class="ro-adjust-btn" :aria-label="t('focus.repsPlusAria')" v-bind="spinBind('reps', 1)">+</button>
            </div>
            <div v-if="nextSet.mode === 'weight'" class="ro-adjust">
              <span class="ro-adjust-label">{{ t('focus.weight') }}</span>
              <button type="button" class="ro-adjust-btn" :aria-label="t('focus.weightMinusAria')" v-bind="spinBind('weight', -1)">−</button>
              <span class="ro-adjust-value">{{ nextWeightText }}<small>kg</small></span>
              <button type="button" class="ro-adjust-btn" :aria-label="t('focus.weightPlusAria')" v-bind="spinBind('weight', 1)">+</button>
            </div>
            <div v-if="nextSet.mode === 'time' || nextSet.mode === 'repsTime'" class="ro-adjust">
              <span class="ro-adjust-label">{{ t('focus.holdTime') }}</span>
              <button type="button" class="ro-adjust-btn" :aria-label="t('focus.minusSecAria')" @click="emit('adjust-next', 'durationSeconds', -15)">−</button>
              <span class="ro-adjust-value">{{ nextSet.durationSeconds || 60 }}<small>s</small></span>
              <button type="button" class="ro-adjust-btn" :aria-label="t('focus.plusSecAria')" @click="emit('adjust-next', 'durationSeconds', 15)">+</button>
            </div>
          </div>

          <div class="ro-actions">
            <button type="button" class="ro-btn" :aria-label="t('restTimer.minusAria')" @click="rest.adjust(-REST_STEP_SECONDS)">{{ t('restTimer.minusLabel') }}</button>
            <button type="button" class="ro-btn" :aria-label="t('restTimer.plusAria')" @click="rest.adjust(REST_STEP_SECONDS)">{{ t('restTimer.plusLabel') }}</button>
          </div>
          <button type="button" class="ro-btn ro-primary" @click="rest.skip()">{{ t('restTimer.skip') }}</button>
          <!-- Aus Versehen abgehakt (Absprache Jimmy 05.11.): Haken zurücknehmen, Pause beenden, zurück zu diesem Satz. -->
          <button v-if="canUndo" type="button" class="ro-link" @click="emit('undo-last-set')">{{ t('restTimer.undoLastSet') }}</button>

          <!-- Dauer angepasst: für diese Übung merken (auch im Favoriten, siehe exercise.restSeconds). -->
          <button
            v-if="rest.isAdjusted && !remembered"
            type="button"
            class="ro-link"
            @click="remember"
          >{{ t('restTimer.remember', { time: formatRest(rest.durationSec * 1000) }) }}</button>
        </template>

        <button type="button" class="ro-link ro-minimize" @click="minimizeOverlay">{{ t('restTimer.minimize') }}</button>
      </div>
    </div>

    <div
      v-else-if="rest.isVisible && !hideMinimized"
      class="rest-bar"
      :class="{ compact: compact, finished: rest.showFinished, 'has-expand': rest.fullscreen && !rest.showFinished }"
      role="timer"
      aria-live="polite"
    >
      <template v-if="rest.showFinished">
        <span class="rest-label">{{ t('restTimer.finished') }}</span>
        <button type="button" class="rest-btn" @click="rest.clear()">{{ t('common.close') }}</button>
      </template>
      <template v-else>
        <button
          v-if="rest.fullscreen"
          type="button"
          class="rest-expand"
          :aria-label="t('restTimer.expandAria')"
          :title="t('restTimer.expandAria')"
          @click="rest.expand()"
        >⤢</button>
        <p v-if="rest.mediaMuted" class="rest-muted" role="status">{{ t('restTimer.mediaMuted') }}</p>
        <div class="rest-info">
          <span class="rest-label">{{ t('restTimer.label') }}<template v-if="rest.exerciseName"> · {{ rest.exerciseName }}</template></span>
          <span class="rest-time">{{ timeText }}</span>
        </div>
        <div class="rest-actions">
          <button type="button" class="rest-btn" :aria-label="t('restTimer.minusAria')" @click="rest.adjust(-REST_STEP_SECONDS)">{{ t('restTimer.minusLabel') }}</button>
          <button type="button" class="rest-btn" :aria-label="t('restTimer.plusAria')" @click="rest.adjust(REST_STEP_SECONDS)">{{ t('restTimer.plusLabel') }}</button>
          <button type="button" class="rest-btn skip" @click="rest.skip()">{{ t('restTimer.skip') }}</button>
        </div>
        <button
          v-if="rest.isAdjusted && !remembered"
          type="button"
          class="rest-remember"
          @click="remember"
        >{{ t('restTimer.remember', { time: formatRest(rest.durationSec * 1000) }) }}</button>
      </template>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRestTimerStore } from '@/stores/restTimerStore'
import { useTimerStore } from '@/stores/timerStore'
import { formatRest, REST_ENDING_MS, REST_STEP_SECONDS } from '@/utils/restTimerRules'
import { useScrollLock } from '@/composables/useScrollLock'

const props = defineProps({
  // Nächster offener Arbeitssatz: { name, setNumber, reps, weight } oder null (WorkoutDetailView).
  nextSet: { type: Object, default: null },
  // Fokus-Modus aktiv: Die Großansicht erzwingt das Pausen-Vollbild, minimiert zeigt der Fokus-Modus seine eigene Leiste.
  forceFull: { type: Boolean, default: false },
  hideMinimized: { type: Boolean, default: false },
  // Der Satz, der diese Pause gestartet hat, ist im geöffneten Workout noch vorhanden und abgehakt (entscheidet WorkoutDetailView).
  canUndo: { type: Boolean, default: false }
})
const emit = defineEmits(['remember', 'minimize', 'adjust-next', 'spin-next', 'undo-last-set'])
const { t, locale } = useI18n()
const rest = useRestTimerStore()
const timerStore = useTimerStore()

// Umfang des Fortschrittsrings (r = 46 im viewBox 0..100).
const RING_LENGTH = 2 * Math.PI * 46
// Letzte Sekunden farblich hervorheben - auch aus Entfernung erkennbar.

// Intervall-Timer aktiv (große Leiste oben) -> Pause kompakter.
const compact = computed(() => timerStore.isActive && timerStore.miniVisible)

const showOverlay = computed(() => rest.isVisible && !rest.minimized && (rest.fullscreen || props.forceFull))

const timeText = computed(() => formatRest(rest.remainingMs))
const isEnding = computed(() => rest.isRunning && rest.remainingMs <= REST_ENDING_MS)
const ringOffset = computed(() => {
  const total = (rest.durationSec || 0) * 1000
  const share = total > 0 ? Math.min(1, Math.max(0, rest.remainingMs / total)) : 0
  return RING_LENGTH * (1 - share)
})

const nextRepsText = computed(() => (Number(props.nextSet?.reps) > 0 ? String(props.nextSet.reps) : '–'))
const nextWeightText = computed(() => (Number(props.nextSet?.weight) > 0 ? String(props.nextSet.weight) : '–'))

const nextSetDetail = computed(() => {
  const next = props.nextSet
  if (!next) return ''
  const parts = [t('restTimer.setNumber', { n: next.setNumber })]
  const reps = Number(next.reps) || 0
  const weight = Number(next.weight) || 0
  if (reps > 0 && weight > 0) {
    parts.push(t('restTimer.setTarget', { reps, weight: weight.toLocaleString(locale.value) }))
  } else if (reps > 0) {
    parts.push(t('restTimer.setTargetReps', { reps }))
  }
  return parts.join(' · ')
})

const remembered = ref(false)
watch(() => rest.baseSec, () => { remembered.value = false })

// Gedrückt halten wiederholt und beschleunigt (wie in der Großansicht); Tastatur: einzelner Schritt.
function spinBind(field, direction) {
  return {
    onPointerdown: (e) => { e.preventDefault(); emit('spin-next', field, direction, true) },
    onPointerup: () => emit('spin-next', field, direction, false),
    onPointerleave: () => emit('spin-next', field, direction, false),
    onPointercancel: () => emit('spin-next', field, direction, false),
    onKeydown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); emit('adjust-next', field, direction) }
    }
  }
}
function stopAllSpins() {
  for (const field of ['reps', 'weight']) emit('spin-next', field, 1, false)
}
onMounted(() => window.addEventListener('pointerup', stopAllSpins))
onBeforeUnmount(() => { window.removeEventListener('pointerup', stopAllSpins); stopAllSpins() })

function minimizeOverlay() {
  rest.minimize()
  emit('minimize')
}

function remember() {
  emit('remember', { exIndex: rest.exIndex, seconds: rest.durationSec })
  remembered.value = true
}

// Modal-Muster: Hintergrund nicht scrollbar, solange das Vollbild offen ist. Schließen/Verkleinern
// beendet die Pause nicht.
const { lock, unlock } = useScrollLock()
watch(() => showOverlay.value, (open) => (open ? lock() : unlock()), { immediate: true })
onBeforeUnmount(unlock)
</script>

<style scoped>
/* --- Vollbild ------------------------------------------------------------------------------ */
.rest-overlay {
  position: fixed;
  inset: 0;
  /* Über Bottom-Navigation (1200) und Leiste, unter Fenstern (AppModal 1300). */
  z-index: 1290;
  display: flex;
  align-items: safe center;
  justify-content: center;
  padding: calc(env(safe-area-inset-top, 0px) + 16px) 20px calc(env(safe-area-inset-bottom, 0px) + 16px);
  background: color-mix(in srgb, var(--bg, #08090b) 94%, transparent);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  color: var(--fg);
  overflow-y: auto;
  --ro-color: var(--accent);
}
.rest-overlay.ending { --ro-color: #ff9f1a; }
.rest-overlay.finished {
  --ro-color: #2fbf71;
  /* Vollbild-Hintergrund: bleibt wie auf allen Seiten (Kartenfarbe färbt nur die Flächen). */
  background: color-mix(in srgb, #2fbf71 35%, var(--bg, #08090b));
}
.ro-inner {
  width: 100%;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  text-align: center;
}
.ro-label {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}
/* Hinweis Medienlautstärke aus: Warnfarben aus style.css (hell/dunkel), Text in normaler Schriftfarbe. */
.ro-muted,
.rest-muted {
  margin: 0;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--warning);
  background: var(--warning-bg);
  color: var(--fg);
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.35;
  text-align: center;
  max-width: 34ch;
}
.rest-muted { flex-basis: 100%; max-width: none; font-size: 0.82rem; text-align: left; }
.ro-ring {
  position: relative;
  width: min(86vw, 380px);
  aspect-ratio: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.ro-ring svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.ro-ring-track { fill: none; stroke: var(--card-border, rgba(255, 255, 255, 0.12)); stroke-width: 4; }
.ro-ring-progress {
  fill: none;
  stroke: var(--ro-color);
  stroke-width: 4;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.25s linear, stroke 0.3s ease;
}
/* ~130 px auf einem 393-pt-iPhone: Ziffern rund 1,5 cm hoch - aus ca. 2 m gut lesbar. */
.ro-time {
  position: relative;
  font-size: clamp(88px, 33vw, 150px);
  font-weight: 800;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  color: var(--ro-color);
  transition: color 0.3s ease;
}
.ro-time.long { font-size: clamp(72px, 25vw, 120px); }
.ro-finished {
  margin: 0;
  font-size: clamp(2.2rem, 11vw, 3.4rem);
  font-weight: 800;
  line-height: 1.15;
  color: var(--fg);
}
.ro-next {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ro-next-label { font-size: 0.95rem; color: var(--muted); }
.ro-next-name { font-size: 1.35rem; font-weight: 700; }
.ro-next-detail { font-size: 1.2rem; font-variant-numeric: tabular-nums; }
.ro-next-edit { width: 100%; gap: 8px; }
.ro-adjust { display: grid; grid-template-columns: 1fr 52px minmax(72px, auto) 52px; align-items: center; gap: 8px; }
.ro-adjust-label { text-align: left; color: var(--muted); font-size: 0.95rem; }
.ro-adjust-value { text-align: center; font-size: 1.7rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.ro-adjust-value small { margin-left: 4px; font-size: 0.9rem; font-weight: 600; color: var(--muted); }
.ro-adjust-btn {
  min-width: 0;
  min-height: 52px;
  padding: 0;
  border-radius: 14px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-size: 1.6rem;
  cursor: pointer;
}
.ro-adjust-btn:active { background: color-mix(in srgb, var(--accent) 22%, var(--surface)); }
/* Mit anpassbarem nächsten Satz: Ring und Zeit kleiner, damit alles auf den Bildschirm passt. */
.rest-overlay.with-next .ro-ring { width: min(56vw, 230px); }
.rest-overlay.with-next .ro-time { font-size: clamp(56px, 20vw, 88px); }
.rest-overlay.with-next .ro-time.long { font-size: clamp(48px, 16vw, 72px); }
.rest-overlay.with-next .ro-inner { gap: 10px; }
.ro-actions { display: flex; gap: 12px; width: 100%; }
.ro-actions .ro-btn { flex: 1; }
.ro-btn {
  min-width: 0;
  min-height: 60px;
  width: 100%;
  padding: 0 16px;
  border-radius: 16px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-size: 1.4rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.ro-primary {
  border-color: transparent;
  background: var(--ro-color);
  color: #0b0c0f;
}
.ro-link {
  min-width: 0;
  min-height: 44px;
  padding: 0 12px;
  border: none;
  background: transparent;
  color: var(--accent-text);
  font: inherit;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
}
.ro-minimize { color: var(--muted); }
/* Niedrige Displays (z. B. iPhone SE): Ring etwas kleiner, damit alles ohne Scrollen passt. */
@media (max-height: 700px) {
  .ro-ring { width: min(70vw, 300px); }
  .ro-time { font-size: clamp(80px, 27vw, 130px); }
  .ro-btn { min-height: 52px; }
  .ro-inner { gap: 10px; }
}

/* --- Leiste (verkleinert bzw. Einstellung "Leiste") ------------------------------------------ */
.rest-bar {
  position: fixed;
  left: 10px;
  right: 10px;
  /* Über der Bottom-Navigation (siehe BottomNav.vue), unter Fenstern (AppModal z-index 1300). */
  bottom: max(calc(env(safe-area-inset-bottom, 0px) + 78px), calc(var(--native-tab-bar-clearance, 0px) + 8px));
  z-index: 1250;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 12px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  background: color-mix(in srgb, var(--tone-panel, var(--bg-panel, #0c0d10)) 94%, var(--accent) 6%);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
  color: var(--fg);
}
.rest-bar.finished {
  background: color-mix(in srgb, var(--accent) 22%, var(--tone-panel, var(--bg-panel, #0c0d10)));
}
.rest-info { display: flex; flex-direction: column; min-width: 0; }
.rest-label {
  font-size: 0.78rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 55vw;
}
.rest-bar.finished .rest-label { font-size: 1rem; font-weight: 700; color: var(--fg); }
.rest-time {
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
/* Button-Reihe darf in sich umbrechen und nie breiter als die Leiste werden (schmale Displays, deutsche Beschriftung). */
.rest-actions { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; max-width: 100%; }
.rest-btn {
  flex: 0 0 auto;
  white-space: nowrap;
  min-width: 0;
  min-height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.rest-btn.skip { border-color: color-mix(in srgb, var(--accent) 55%, transparent); }
.rest-remember {
  flex-basis: 100%;
  min-width: 0;
  min-height: 0;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--accent-text);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.rest-expand {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 44px;
  height: 44px;
  min-width: 0;
  min-height: 0;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
}
.rest-bar.has-expand { padding-right: 58px; }
.rest-bar.compact { padding: 6px 10px; }
.rest-bar.compact.has-expand { padding-right: 50px; }
.rest-bar.compact .rest-expand { top: 4px; right: 4px; width: 36px; height: 36px; font-size: 1.2rem; }
.rest-bar.compact .rest-time { font-size: 1.3rem; }
.rest-bar.compact .rest-btn { min-height: 32px; padding: 0 8px; }
</style>
