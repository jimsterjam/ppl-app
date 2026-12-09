<template>
  <!-- Timer im Fenster "Your Workout of the Day" (Absprache 07.12.): schon passend zum Workout eingestellt, 10 s Vorlauf,
       Start / Pause / Beenden. Läuft weiter, wenn das Fenster geschlossen wird (Speicher: stores/wodTimerStore.js). -->
  <section class="wt" :aria-label="t('wod.timer.title')" data-testid="wod-timer">
    <template v-if="!mine">
      <p class="wt-hint" data-testid="wod-timer-other">{{ otherRunning ? t('wod.timer.otherRunning') : t('wod.timer.otherDone') }}</p>
      <button v-if="!otherRunning" type="button" class="wt-btn" data-testid="wod-timer-other-reset" @click="timer.clear()">{{ t('wod.timer.reset') }}</button>
    </template>

    <template v-else-if="phase === 'idle'">
      <p class="wt-preset" data-testid="wod-timer-preset">{{ presetText }}</p>
      <div v-if="adjustable" class="wt-adjust">
        <button type="button" class="wt-step" :aria-label="t('wod.timer.minusAria')" :disabled="presetSec <= 60" data-testid="wod-timer-minus" @click="adjust(-1)">−</button>
        <p class="wt-big" role="status" aria-live="polite" data-testid="wod-timer-preset-time">{{ clock(presetSec) }}</p>
        <button type="button" class="wt-step" :aria-label="t('wod.timer.plusAria')" :disabled="presetSec >= 3600" data-testid="wod-timer-plus" @click="adjust(1)">+</button>
      </div>
      <p v-else class="wt-big" data-testid="wod-timer-preset-time">{{ clock(presetSec) }}</p>
      <p class="wt-hint">{{ t('wod.timer.prepHint', { n: prepSec }) }}</p>
      <button type="button" class="wt-btn wt-btn--primary" data-testid="wod-timer-start" @click="start">{{ t('wod.timer.start') }}</button>
    </template>

    <template v-else-if="phase === 'prep'">
      <p class="wt-label">{{ t('wod.timer.getReady') }}</p>
      <p class="wt-big wt-big--xl" role="timer" aria-live="off" data-testid="wod-timer-prep">{{ view.prepRemainingSec }}</p>
      <div class="wt-actions">
        <button type="button" class="wt-btn" data-testid="wod-timer-pause" @click="timer.pause()">{{ t('wod.timer.pause') }}</button>
        <button type="button" class="wt-btn wt-btn--ghost" data-testid="wod-timer-end" @click="askEnd = true">{{ t('wod.timer.end') }}</button>
      </div>
    </template>

    <template v-else-if="phase === 'running' || phase === 'paused'">
      <p class="wt-label">{{ phaseLabel }}</p>
      <p class="wt-big wt-big--xl" :class="{ 'wt-big--paused': phase === 'paused' }" role="timer" aria-live="off" data-testid="wod-timer-time">{{ clock(view.displaySec) }}</p>
      <p v-if="view.direction === 'up'" class="wt-hint">{{ t('wod.timer.timeCap', { time: clock(timer.durationSec) }) }}</p>
      <p v-else class="wt-hint">{{ t('wod.timer.elapsed', { time: clock(view.elapsedSec) }) }}</p>
      <WodLastLine :wod="wod" />

      <!-- EMOM: Minute und Aufgabe der Minute -->
      <div v-if="seg && seg.type === 'minute'" class="wt-now" data-testid="wod-timer-emom">
        <p class="wt-now-title">{{ t('wod.timer.minuteOf', { n: seg.minute, total: seg.minutes }) }}</p>
        <ul class="wt-now-list">
          <li v-for="mv in slotMovements" :key="mv.exerciseId"><strong>{{ amount(mv) }}</strong> {{ label(mv) }}</li>
        </ul>
      </div>
      <!-- Tabata: Arbeit/Pause, Runde, Block -->
      <div v-else-if="seg && wod.format === 'tabata'" class="wt-now" data-testid="wod-timer-tabata">
        <p class="wt-now-title">{{ t(`wod.timer.tabata.${seg.type}`) }}</p>
        <p v-if="seg.type !== 'blockRest'" class="wt-hint">{{ t('wod.timer.tabata.round', { n: seg.round, total: seg.rounds }) }} · {{ t('wod.timer.tabata.block', { n: seg.block, total: seg.blocks }) }}</p>
        <p v-else class="wt-hint">{{ t('wod.timer.tabata.nextBlock', { n: seg.block + 1 }) }}</p>
      </div>

      <p v-if="phase === 'paused'" class="wt-hint" data-testid="wod-timer-paused-note">{{ t('wod.timer.pausedNote') }}</p>

      <div v-if="!askEnd" class="wt-actions">
        <button v-if="wod.format === 'forTime' && (phase === 'running' || (phase === 'paused' && !view.prepRemainingSec))" type="button" class="wt-btn wt-btn--primary" data-testid="wod-timer-done" @click="timer.finish()">{{ t('wod.timer.finished') }}</button>
        <button v-if="phase === 'running'" type="button" class="wt-btn" data-testid="wod-timer-pause" @click="timer.pause()">{{ t('wod.timer.pause') }}</button>
        <button v-else type="button" class="wt-btn wt-btn--primary" data-testid="wod-timer-resume" @click="timer.resume()">{{ t('wod.timer.resume') }}</button>
        <button type="button" class="wt-btn wt-btn--ghost" data-testid="wod-timer-end" @click="askEnd = true">{{ t('wod.timer.end') }}</button>
      </div>
    </template>

    <template v-else-if="phase === 'done'">
      <p class="wt-label">{{ view.timedOut && wod.format === 'forTime' ? t('wod.timer.capReached') : t('wod.timer.doneTitle') }}</p>
      <p class="wt-big wt-big--xl" data-testid="wod-timer-final">{{ clock(finalSec) }}</p>
      <p class="wt-hint" data-testid="wod-timer-done-text">{{ doneText }}</p>
      <div class="wt-actions">
        <button type="button" class="wt-btn" data-testid="wod-timer-reset" @click="timer.clear()">{{ t('wod.timer.reset') }}</button>
      </div>
    </template>

    <!-- Beenden: erst Nachfrage (die Zeit geht verloren) -->
    <div v-if="askEnd && (phase === 'prep' || phase === 'running' || phase === 'paused')" class="wt-confirm" role="alertdialog" :aria-label="t('wod.timer.endConfirm')" data-testid="wod-timer-confirm">
      <p>{{ t('wod.timer.endConfirm') }}</p>
      <div class="wt-actions">
        <button type="button" class="wt-btn" data-testid="wod-timer-confirm-no" @click="askEnd = false">{{ t('wod.timer.endKeep') }}</button>
        <button type="button" class="wt-btn wt-btn--danger" data-testid="wod-timer-confirm-yes" @click="endNow">{{ t('wod.timer.endYes') }}</button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WodLastLine from '@/components/WodLastLine.vue'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { defaultDurationSec, formatClock, isDurationAdjustable, PREP_SEC } from '@/utils/wodTimerPlan'
import { wodAmountText, wodExerciseLabel } from '@/utils/wodDisplay'

const props = defineProps({ wod: { type: Object, required: true } })
const { t } = useI18n()
const timer = useWodTimerStore()

const prepSec = PREP_SEC
const askEnd = ref(false)
const presetSec = ref(defaultDurationSec(props.wod))
watch(() => props.wod?.id, () => { presetSec.value = defaultDurationSec(props.wod); askEnd.value = false })

const mine = computed(() => timer.status === 'idle' || timer.wodId === props.wod.id)
const otherRunning = computed(() => !mine.value && timer.status === 'active')
const view = computed(() => (timer.status !== 'idle' && timer.wodId === props.wod.id ? timer.view : { phase: 'idle', direction: 'down', displaySec: 0, elapsedSec: 0, prepRemainingSec: 0, segment: null, timedOut: false }))
const phase = computed(() => (mine.value ? view.value.phase : 'idle'))
const seg = computed(() => view.value.segment)
const adjustable = computed(() => isDurationAdjustable(props.wod))
const clock = (sec) => formatClock(sec)
const amount = (mv) => wodAmountText(mv, t)
const label = (mv) => wodExerciseLabel(mv.exercise)
const finalSec = computed(() => (view.value.direction === 'up' ? view.value.elapsedSec : timer.durationSec))
const slotMovements = computed(() => (props.wod.format === 'emom' && seg.value ? props.wod.minutes?.[seg.value.slot] || [] : []))

const presetText = computed(() => {
  const w = props.wod
  if (w.format === 'forTime') return t('wod.timer.presetStopwatch')
  if (w.format === 'emom') return t('wod.timer.presetEmom', { minutes: Math.round(presetSec.value / 60) })
  if (w.format === 'tabata') return t('wod.timer.presetTabata', { work: w.tabata.workSec, rest: w.tabata.restSec, rounds: w.tabata.rounds })
  return t('wod.timer.presetCountdown')
})
const phaseLabel = computed(() => (phase.value === 'paused' ? t('wod.timer.paused') : view.value.direction === 'up' ? t('wod.timer.elapsedLabel') : t('wod.timer.remainingLabel')))
const doneText = computed(() => {
  const w = props.wod
  if (w.format === 'forTime') return view.value.timedOut ? t('wod.timer.doneCap', { time: clock(finalSec.value) }) : t('wod.timer.doneForTime', { time: clock(finalSec.value) })
  if (w.format === 'amrap') return t('wod.timer.doneAmrap')
  return t('wod.timer.doneGeneric')
})

function adjust(deltaMin) { presetSec.value = timer.adjustPreset(props.wod.id, presetSec.value, deltaMin) }
function start() {
  timer.setAlarmTexts({ title: t('wod.timer.alarmTitle'), body: t('wod.timer.alarmBody'), stopLabel: t('wod.timer.alarmStop') })
  timer.start(props.wod.id, presetSec.value)
}
function endNow() { askEnd.value = false; timer.clear() }
watch(phase, (now) => { if (now === 'idle' || now === 'done') askEnd.value = false })

onMounted(() => {
  // Erst die Texte, dann wiederherstellen: ein wiederhergestellter Timer plant seinen Ende-Wecker mit diesen Texten
  timer.setAlarmTexts({ title: t('wod.timer.alarmTitle'), body: t('wod.timer.alarmBody'), stopLabel: t('wod.timer.alarmStop') })
  timer.hydrate()
})
</script>

<style scoped>
.wt { display: grid; gap: 8px; justify-items: center; text-align: center; padding: 14px; border-radius: 14px; border: 1px solid var(--card-border); background: var(--card-soft); }
.wt-preset { margin: 0; font-size: 0.85rem; color: var(--muted); }
.wt-label { margin: 0; font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
.wt-big { margin: 0; font-size: 2.2rem; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; }
.wt-big--xl { font-size: 3.4rem; }
.wt-big--paused { opacity: 0.55; }
.wt-hint { margin: 0; font-size: 0.78rem; color: var(--muted); line-height: 1.4; }
.wt-adjust { display: flex; align-items: center; justify-content: center; gap: 22px; }
.wt-step { width: 48px; height: 48px; min-height: 48px; padding: 0; border-radius: 50%; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-size: 1.5rem; font-weight: 700; cursor: pointer; }
.wt-step:disabled { opacity: 0.35; cursor: default; }
.wt-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; width: 100%; }
.wt-btn { flex: 1 1 120px; min-height: 48px; padding: 0 16px; border-radius: 12px; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-weight: 700; cursor: pointer; }
.wt-btn--primary { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast); }
.wt-btn--ghost { color: var(--muted); }
.wt-btn--danger { border-color: var(--danger-text, var(--danger)); color: var(--danger-text, var(--danger)); }
.wt-now { width: 100%; padding: 8px 10px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 10%, transparent); text-align: left; }
.wt-now-title { margin: 0 0 4px; font-weight: 700; }
.wt-now-list { margin: 0; padding: 0; list-style: none; font-size: 0.95rem; }
.wt-confirm { width: 100%; display: grid; gap: 8px; padding: 10px; border-radius: 12px; border: 1px solid var(--card-border); }
.wt-confirm p { margin: 0; font-size: 0.9rem; }
</style>
