<template>
  <!-- Großansicht des Workout-Timers (Absprache 07.12.): öffnet sich beim Start, wie der Fokus-Modus beim Workout. „Übersicht“ minimiert
       sie (der Timer läuft weiter, die Dashboard-Zeile zeigt „Läuft · 10:59“ und führt zurück hierher). Modal-Muster: Teleport + Scroll-Sperre. -->
  <Teleport to="body">
    <div v-if="visible" class="ft" :class="phaseClass" role="dialog" aria-modal="true" :aria-label="t('wod.timer.fullscreenAria')" data-testid="wod-timer-full" @keydown.esc="timer.minimize()">
      <div class="ft-top">
        <span class="ft-name">{{ name }}</span>
        <button ref="minimizeBtn" type="button" class="ft-chip" :aria-label="t('focus.overviewAria')" data-testid="wod-timer-full-minimize" @click="timer.minimize()">
          <span aria-hidden="true">⌄</span> {{ t('focus.overview') }}
        </button>
      </div>

      <div class="ft-body">
        <p class="ft-label" data-testid="wod-timer-full-label">{{ label }}</p>
        <!-- Ring ringsherum um die Zeit, wie beim Pausentimer (Absprache 07.12.) -->
        <div class="ft-ring" role="timer" aria-live="off" data-testid="wod-timer-full-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle class="ft-ring-track" cx="50" cy="50" r="46" />
            <circle class="ft-ring-progress" cx="50" cy="50" r="46" :stroke-dasharray="RING_LENGTH" :stroke-dashoffset="ringOffset" />
          </svg>
          <span class="ft-time" data-testid="wod-timer-full-time">{{ bigText }}</span>
        </div>
        <p v-if="subText" class="ft-sub">{{ subText }}</p>
        <WodLastLine v-if="view.phase === 'running' || view.phase === 'paused'" :wod="wod" />

        <div v-if="seg && seg.type === 'minute'" class="ft-now" data-testid="wod-timer-full-emom">
          <p class="ft-now-title">{{ t('wod.timer.minuteOf', { n: seg.minute, total: seg.minutes }) }}</p>
          <ul class="ft-list">
            <li v-for="mv in slotMovements" :key="mv.exerciseId"><WodExerciseThumb :exercise-id="mv.exerciseId" :name="exLabel(mv)" size="sm" external @open="openMedia" /><span><strong>{{ amount(mv) }}</strong> {{ exLabel(mv) }}</span></li>
          </ul>
        </div>
        <div v-else-if="seg && wod.format === 'tabata'" class="ft-now" data-testid="wod-timer-full-tabata">
          <p class="ft-now-title">{{ t(`wod.timer.tabata.${seg.type}`) }}</p>
          <p v-if="seg.type !== 'blockRest'" class="ft-sub">{{ t('wod.timer.tabata.round', { n: seg.round, total: seg.rounds }) }} · {{ t('wod.timer.tabata.block', { n: seg.block, total: seg.blocks }) }}</p>
          <p v-else class="ft-sub">{{ t('wod.timer.tabata.nextBlock', { n: seg.block + 1 }) }}</p>
        </div>

        <!-- Aufgabe immer sichtbar: man trainiert mit dem Blick auf die Großansicht -->
        <section v-if="wod.format !== 'emom'" class="ft-task" :aria-label="t('wod.taskTitle')">
          <ul class="ft-list">
            <li v-for="mv in wod.movements" :key="mv.exerciseId"><WodExerciseThumb :exercise-id="mv.exerciseId" :name="exLabel(mv)" size="sm" external @open="openMedia" /><span><strong>{{ amount(mv) }}</strong> {{ exLabel(mv) }}</span></li>
          </ul>
          <p v-if="wod.ladder" class="ft-note">{{ t('wod.ladderHint', { steps: wod.ladder.join('-') }) }}</p>
        </section>
      </div>

      <ExerciseMediaOverlay v-if="media" :exercise="media.exercise" :title="media.name" @close="media = null" />

      <div v-if="askEnd" class="ft-confirm" role="alertdialog" :aria-label="t('wod.timer.endConfirm')" data-testid="wod-timer-full-confirm">
        <p>{{ t('wod.timer.endConfirm') }}</p>
        <div class="ft-actions">
          <button type="button" class="ft-btn" data-testid="wod-timer-full-confirm-no" @click="askEnd = false">{{ t('wod.timer.endKeep') }}</button>
          <button type="button" class="ft-btn ft-btn--danger" data-testid="wod-timer-full-confirm-yes" @click="endNow">{{ t('wod.timer.endYes') }}</button>
        </div>
      </div>
      <div v-else class="ft-actions">
        <template v-if="view.phase === 'done'">
          <button type="button" class="ft-btn ft-btn--primary" data-testid="wod-timer-full-result" @click="enterResult">{{ t('wod.timer.enterResult') }}</button>
          <button type="button" class="ft-btn ft-btn--ghost" data-testid="wod-timer-full-reset" @click="askEnd = true">{{ t('wod.timer.reset') }}</button>
        </template>
        <template v-else>
          <button v-if="wod.format === 'forTime' && canFinish" type="button" class="ft-btn ft-btn--primary" data-testid="wod-timer-full-done" @click="timer.finish()">{{ t('wod.timer.finished') }}</button>
          <button v-if="view.phase === 'paused'" type="button" class="ft-btn ft-btn--primary" data-testid="wod-timer-full-resume" @click="timer.resume()">{{ t('wod.timer.resume') }}</button>
          <button v-else type="button" class="ft-btn" data-testid="wod-timer-full-pause" @click="timer.pause()">{{ t('wod.timer.pause') }}</button>
          <button type="button" class="ft-btn ft-btn--ghost" data-testid="wod-timer-full-end" @click="askEnd = true">{{ t('wod.timer.end') }}</button>
        </template>
      </div>
    </div>
  </Teleport>

  <!-- „Ergebnis eintragen“: das normale Fenster mit den vorbelegten Feldern -->
  <WodDetailModal v-if="enabled && timer.wodId" v-model="showDetail" :wod-id="timer.wodId" />
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WodDetailModal from '@/components/WodDetailModal.vue'
import ExerciseMediaOverlay from '@/components/ExerciseMediaOverlay.vue'
import WodExerciseThumb from '@/components/WodExerciseThumb.vue'
import WodLastLine from '@/components/WodLastLine.vue'
import { useAuthStore } from '@/stores/authStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useScrollLock } from '@/composables/useScrollLock'
import { canUseWod, wodAccessState } from '@/utils/wodAccess'
import { formatClock, ringShare } from '@/utils/wodTimerPlan'
import { wodAmountText, wodDisplayName, wodExerciseLabel } from '@/utils/wodDisplay'

const { t } = useI18n()
const timer = useWodTimerStore()
const authStore = useAuthStore()
const subscription = useSubscriptionStore()
const { lock, unlock } = useScrollLock()

// Umfang des Fortschrittsrings (r = 46 im viewBox 0..100), wie beim Pausentimer
const RING_LENGTH = 2 * Math.PI * 46
const askEnd = ref(false)
// Animation einer Übung (Tippen aufs Bildchen): hier gehalten statt im Bildchen, weil die Übungen mit der Minute wechseln können (EMOM)
const media = ref(null)
function openMedia(payload) { if (payload?.exercise) media.value = payload }
const minimizeBtn = ref(null)
const showDetail = ref(false)

// Nur für freigeschaltete Konten (wie die Dashboard-Zeile); der Timer gehört ohnehin zum Konto
// Zusätzlich muss das Workout des Timers für das Konto nutzbar sein (Pro-Workout nach Wechsel zu Free bleibt zu, Review-Fund 11.12.)
const enabled = computed(() => {
  const input = { uid: authStore.uid || '', isPremium: subscription.isPremium }
  return wodAccessState(input) === 'enabled' && (!timer.wodId || canUseWod(timer.wodId, input))
})
const wod = computed(() => timer.wod)
const view = computed(() => timer.view)
const visible = computed(() => enabled.value && timer.expanded && timer.status !== 'idle' && !!wod.value)
const seg = computed(() => view.value.segment)
const name = computed(() => (wod.value ? wodDisplayName(wod.value, t) : ''))
const amount = (mv) => wodAmountText(mv, t)
const exLabel = (mv) => wodExerciseLabel(mv.exercise)
const slotMovements = computed(() => (wod.value?.format === 'emom' && seg.value ? wod.value.minutes?.[seg.value.slot] || [] : []))
// Fertig auch pausiert, aber nicht im (pausierten) Vorlauf
const canFinish = computed(() => view.value.phase === 'running' || (view.value.phase === 'paused' && !view.value.prepRemainingSec))

const phaseClass = computed(() => ({
  'ft--prep': view.value.phase === 'prep',
  'ft--paused': view.value.phase === 'paused',
  'ft--done': view.value.phase === 'done',
  // Arbeit/Pause-Farbe gilt auch pausiert (die Phase bleibt stehen, nur der Ring wird gedämpft)
  'ft--work': seg.value?.type === 'work' && (view.value.phase === 'running' || view.value.phase === 'paused'),
  'ft--rest': (seg.value?.type === 'rest' || seg.value?.type === 'blockRest') && (view.value.phase === 'running' || view.value.phase === 'paused')
}))

// EMOM und Tabata: die große Zahl zählt bis zum nächsten Wechsel (Minute bzw. Arbeit/Pause), die Gesamtzeit steht darunter
const stepped = computed(() => (wod.value?.format === 'emom' || wod.value?.format === 'tabata') && !!seg.value && (view.value.phase === 'running' || view.value.phase === 'paused'))
const ringOffset = computed(() => RING_LENGTH * (1 - ringShare(wod.value, view.value, timer.durationSec)))
const label = computed(() => {
  const phase = view.value.phase
  if (phase === 'prep') return t('wod.timer.getReady')
  if (phase === 'paused') return t('wod.timer.paused')
  if (stepped.value) return wod.value.format === 'emom' ? t('wod.timer.thisMinute') : t('wod.timer.thisPhase')
  if (phase === 'done') return view.value.timedOut && wod.value?.format === 'forTime' ? t('wod.timer.capReached') : t('wod.timer.doneTitle')
  return view.value.direction === 'up' ? t('wod.timer.elapsedLabel') : t('wod.timer.remainingLabel')
})
const bigText = computed(() => {
  const v = view.value
  if (v.phase === 'prep') return String(v.prepRemainingSec)
  if (v.phase === 'done') return formatClock(v.direction === 'up' ? v.elapsedSec : timer.durationSec)
  if (stepped.value) return formatClock(Math.ceil(seg.value.untilNextSec))
  return formatClock(v.displaySec)
})
const subText = computed(() => {
  const v = view.value
  if (v.phase === 'prep' || v.phase === 'done') {
    if (v.phase !== 'done') return ''
    const w = wod.value
    if (w?.format === 'forTime') return v.timedOut ? t('wod.timer.doneCap', { time: formatClock(v.elapsedSec) }) : t('wod.timer.doneForTime', { time: formatClock(v.elapsedSec) })
    return w?.format === 'amrap' ? t('wod.timer.doneAmrap') : t('wod.timer.doneGeneric')
  }
  if (stepped.value) return t('wod.timer.totalLeft', { time: formatClock(v.remainingSec) })
  return v.direction === 'up' ? t('wod.timer.timeCap', { time: formatClock(timer.durationSec) }) : t('wod.timer.elapsed', { time: formatClock(v.elapsedSec) })
})

function endNow() { askEnd.value = false; timer.clear() }
// „Ergebnis eintragen“: Großansicht minimieren und das Fenster öffnen
function enterResult() {
  timer.minimize()
  showDetail.value = true
}

// aria-modal allein sperrt den Hintergrund nicht: Seite und Navigation werden für Tastatur und VoiceOver inert gesetzt, solange die
// Großansicht offen ist. Nur diese zwei Bereiche (nicht #app): Satzpausen-Fenster und Meldungen liegen daneben und bleiben bedienbar.
const INERT_SELECTOR = '#app .route-view, #app .app-nav'
function setBackgroundInert(on) {
  if (typeof document === 'undefined') return
  document.querySelectorAll(INERT_SELECTOR).forEach((el) => (on ? el.setAttribute('inert', '') : el.removeAttribute('inert')))
}

// Beim Öffnen den Fokus in die Ansicht holen (VoiceOver/Tastatur bleiben nicht auf dem verdeckten Start-Knopf) und beim Schließen
// zurückgeben
let returnFocusTo = null
watch(visible, (open) => {
  if (open) {
    returnFocusTo = typeof document !== 'undefined' ? document.activeElement : null
    lock()
    setBackgroundInert(true)
    nextTick(() => minimizeBtn.value?.focus?.())
  } else {
    unlock()
    setBackgroundInert(false)
    askEnd.value = false
    media.value = null
    const target = returnFocusTo
    returnFocusTo = null
    if (target && typeof document !== 'undefined' && document.contains(target)) nextTick(() => target.focus?.())
  }
}, { immediate: true })
onBeforeUnmount(() => { unlock(); setBackgroundInert(false) })
</script>

<style scoped>
.ft {
  position: fixed;
  inset: 0;
  /* Unter dem großen Pausen-Fenster (1290), über Navigation und Leisten – wie der Fokus-Modus */
  z-index: 1285;
  display: flex;
  flex-direction: column;
  padding: calc(env(safe-area-inset-top, 0px) + 14px) 18px calc(env(safe-area-inset-bottom, 0px) + 18px);
  background: var(--bg, #08090b);
  color: var(--fg);
  overflow-y: auto;
}
.ft--work { background: color-mix(in srgb, var(--accent) 14%, var(--bg, #08090b)); }
.ft--rest { background: color-mix(in srgb, var(--muted) 12%, var(--bg, #08090b)); }
.ft--paused .ft-time { opacity: 0.55; }
.ft-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.ft-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; color: var(--muted); }
.ft-chip { flex: 0 0 auto; min-height: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-size: 1rem; font-weight: 600; cursor: pointer; }
.ft-body { flex: 1 1 auto; display: grid; align-content: start; justify-items: center; gap: 10px; text-align: center; padding-top: 8px; }
.ft-label { margin: 0; font-size: 0.85rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
.ft-ring { position: relative; width: min(68vw, 280px); aspect-ratio: 1; display: flex; align-items: center; justify-content: center; }
.ft-ring svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
.ft-ring-track { fill: none; stroke: var(--card-border, rgba(255, 255, 255, 0.12)); stroke-width: 4; }
.ft-ring-progress { fill: none; stroke: var(--accent); stroke-width: 4; stroke-linecap: round; transition: stroke-dashoffset 0.25s linear, stroke 0.3s ease; }
.ft--rest .ft-ring-progress { stroke: var(--muted); }
.ft--paused .ft-ring-progress { opacity: 0.55; }
.ft-time { position: relative; font-size: clamp(56px, 18vw, 88px); font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
.ft-sub { margin: 0; font-size: 0.9rem; color: var(--muted); line-height: 1.4; }
.ft-now { width: 100%; padding: 12px 14px; border-radius: 14px; background: color-mix(in srgb, var(--accent) 10%, transparent); text-align: left; }
.ft-now-title { margin: 0 0 6px; font-size: 1.15rem; font-weight: 800; }
.ft-task { width: 100%; padding: 6px 14px; border-radius: 14px; background: var(--card-soft); text-align: left; }
.ft-list { margin: 0; padding: 0; list-style: none; font-size: 1.05rem; }
.ft-list li { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid color-mix(in srgb, var(--card-border) 60%, transparent); }
.ft-list li:last-child { border-bottom: none; }
.ft-list strong { color: var(--accent-text, var(--accent)); font-variant-numeric: tabular-nums; margin-right: 6px; }
.ft-note { margin: 0 0 6px; font-size: 0.82rem; color: var(--muted); }
.ft-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
.ft-btn { flex: 1 1 130px; min-height: 56px; padding: 0 16px; border-radius: 14px; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-size: 1.05rem; font-weight: 700; cursor: pointer; }
.ft-btn--primary { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast); }
.ft-btn--ghost { color: var(--muted); }
.ft-btn--danger { border-color: var(--danger-text, var(--danger)); color: var(--danger-text, var(--danger)); }
.ft-confirm { margin-top: 14px; display: grid; gap: 8px; padding: 12px; border-radius: 14px; border: 1px solid var(--card-border); }
.ft-confirm p { margin: 0; text-align: center; }
</style>
