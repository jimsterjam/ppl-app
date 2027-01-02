<template>
  <!-- Rückblick-Diashow (Pro, Jimmy 02.01.2027): 3-4 Folien aus den echten Workouts, Tippen blättert, ✕ schließt.
       Modal-Muster: Teleport + Scroll-Sperre; Schließen beendet nichts (Workout, Timer laufen unberührt weiter). -->
  <Teleport to="body">
    <div v-if="modelValue && recap" class="rc" :class="{ 'rc--lime': slide === 'workouts' }" role="dialog" aria-modal="true" :aria-label="t('recap.dialogAria')" data-testid="recap-slideshow">
      <div class="rc-top">
        <div class="rc-bar" role="progressbar" :aria-valuemin="1" :aria-valuemax="slides.length" :aria-valuenow="index + 1" :aria-label="t('recap.progressAria', { n: index + 1, total: slides.length })">
          <i v-for="(s, i) in slides" :key="s" :class="{ on: i <= index }"></i>
        </div>
        <div class="rc-head">
          <span class="rc-head-label">{{ t('recap.headerLabel') }}</span>
          <button type="button" class="rc-close" :aria-label="t('recap.close')" data-testid="recap-close" @click="close">✕</button>
        </div>
      </div>

      <!-- Tippen: links zurück, rechts weiter (Fläche unter der Kopfzeile, über dem Knopf unten) -->
      <button v-if="index > 0" type="button" class="rc-tap rc-tap--back" :aria-label="t('recap.back')" data-testid="recap-back" @click="back"></button>
      <button v-if="index < slides.length - 1" type="button" class="rc-tap rc-tap--next" :aria-label="t('recap.next')" data-testid="recap-next" @click="next"></button>

      <div class="rc-body">
        <template v-if="slide === 'start'">
          <p class="rc-kicker">{{ t('recap.startKicker') }}</p>
          <h1 class="rc-title rc-title--big">{{ t('recap.startTitle', { n: recap.months }) }}<span class="rc-dot">.</span></h1>
          <p class="rc-text">{{ t('recap.startPeriod', { start: dateText(recap.periodStart), end: dateText(recap.periodEnd) }) }}</p>
          <p class="rc-text rc-muted">{{ t('recap.startSub') }}</p>
        </template>

        <template v-else-if="slide === 'workouts'">
          <p class="rc-kicker">{{ t('recap.workoutsKicker') }}</p>
          <h1 class="rc-number">{{ recap.workouts }}<span class="rc-dot">.</span></h1>
          <p class="rc-lead">{{ t('recap.workoutsLead', { weeks: recap.totalWeeks }) }}</p>
          <p class="rc-text">{{ t('recap.workoutsActive', { active: recap.activeWeeks, weeks: recap.totalWeeks }) }}</p>
          <!-- Strichliste: je Woche ein Strich, ausgefüllt = trainiert. Klartext steht daneben. -->
          <div class="rc-ticks" aria-hidden="true">
            <i v-for="(flag, i) in recap.weekFlags" :key="i" :class="{ on: flag === 1 }"></i>
          </div>
          <p class="rc-legend">{{ t('recap.ticksLegend') }}</p>
        </template>

        <template v-else-if="slide === 'improvement'">
          <p class="rc-kicker">{{ t('recap.improvementKicker') }}</p>
          <h1 class="rc-title">{{ exerciseName }}<span class="rc-dot">.</span></h1>
          <div class="rc-compare">
            <div>
              <span class="rc-label">{{ t('recap.atStart') }}</span>
              <strong>{{ weight(recap.improvement.startKg) }} {{ t('recap.kg') }}</strong>
            </div>
            <span class="rc-arrow" aria-hidden="true">→</span>
            <div>
              <span class="rc-label">{{ t('recap.latest') }}</span>
              <strong class="rc-accent">{{ weight(recap.improvement.endKg) }} {{ t('recap.kg') }}</strong>
            </div>
          </div>
          <p class="rc-text">{{ t('recap.improvementGain', { kg: weight(recap.improvement.gainKg), reps: recap.improvement.reps }) }}</p>
          <div v-if="chart" class="rc-chart" aria-hidden="true">
            <svg viewBox="0 0 300 80" preserveAspectRatio="none"><polyline :points="chart" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" /></svg>
          </div>
          <p v-if="chart" class="rc-legend">{{ t('recap.chartLegend') }}</p>
        </template>

        <template v-else>
          <svg v-if="recap.positive" class="rc-thumb" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="recap-thumb"><path d="M7 10v11H3V10z" /><path d="M7 10l4-8a2.5 2.5 0 0 1 2.5 2.5V8H20a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 18.7 20H7" /></svg>
          <h1 class="rc-title rc-title--big">{{ t('recap.closingTitle', { n: recap.months }) }}<span class="rc-dot">.</span></h1>
          <p class="rc-text">
            <template v-if="recap.positive">{{ t('recap.closingPositive', { kg: weight(recap.improvement.gainKg), name: exerciseName }) }}</template>
            <template v-else>{{ t('recap.closingNeutral', { workouts: recap.workouts }) }}</template>
          </p>
          <p v-if="nextMonths" class="rc-text rc-muted">{{ t('recap.closingNext', { n: nextMonths }) }}</p>
        </template>
      </div>

      <div class="rc-foot">
        <button v-if="slide === 'start'" type="button" class="rc-cta" data-testid="recap-go" @click="next">{{ t('recap.go') }} <span aria-hidden="true">→</span></button>
        <div v-else-if="slide === 'closing'" class="rc-actions">
          <button type="button" class="rc-cta rc-cta--lime" data-testid="recap-done" @click="close"><span aria-hidden="true">✓</span> {{ t('recap.done') }}</button>
          <button type="button" class="rc-cta rc-cta--ghost" :disabled="sharing" data-testid="recap-share" @click="share">{{ t('recap.share') }} <span aria-hidden="true">↗</span></button>
        </div>
        <p v-else class="rc-hint">{{ t('recap.tapHint') }}</p>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useScrollLock } from '@/composables/useScrollLock'
import { useExerciseTranslation } from '@/utils/exerciseTranslation'
import { formatWeight } from '@/utils/monthlyReportView'
import { buildSlides, chartPoints } from '@/utils/recapState'
import { shareRecap } from '@/utils/recapShare'
import { useToastStore } from '@/stores/toastStore'
import { RECAP_MONTHS } from '@/config/recap'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  recap: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'watched'])

const { t, locale } = useI18n()
const { getTranslatedExerciseName } = useExerciseTranslation()
const { lock, unlock } = useScrollLock()
onBeforeUnmount(unlock)

const toast = useToastStore()
const sharing = ref(false)
const index = ref(0)
const slides = computed(() => buildSlides(props.recap))
const slide = computed(() => slides.value[index.value] || 'start')
const chart = computed(() => chartPoints(props.recap?.improvement?.points))
const exerciseName = computed(() => {
  const name = props.recap?.improvement?.name || ''
  return getTranslatedExerciseName(name) || name
})
// Nächster Zeitpunkt nach diesem Rückblick (nach 12 Monaten kommt keiner mehr)
const nextMonths = computed(() => RECAP_MONTHS.find((m) => m > (props.recap?.months || 0)) || null)

const localeTag = computed(() => (String(locale.value).toLowerCase().startsWith('de') ? 'de-DE' : 'en-US'))
const dateText = (iso) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(localeTag.value, { day: 'numeric', month: 'short' }).format(date)
}
const weight = (value) => formatWeight(value, locale.value)

// Teilen (nur auf Tipp): Bild + Text ins Share-Sheet. Nur Zahlen und Übungsname, kein Name, keine Konto-Daten.
async function share() {
  const recap = props.recap
  if (!recap || sharing.value) return
  sharing.value = true
  try {
    const gain = recap.improvement
    const text = [
      t('recap.shareText', { n: recap.months, workouts: recap.workouts, weeks: recap.totalWeeks }),
      gain ? t('recap.shareTextGain', { kg: weight(gain.gainKg), name: exerciseName.value }) : ''
    ].filter(Boolean).join(' ')
    const result = await shareRecap({
      text,
      title: t('recap.shareTitle'),
      image: {
        title: t('recap.startTitle', { n: recap.months }),
        workouts: recap.workouts,
        workoutsLabel: t('recap.workoutsKicker'),
        activeLine: t('recap.workoutsActive', { active: recap.activeWeeks, weeks: recap.totalWeeks }),
        footer: t('recap.shareFooter'),
        gain: gain ? { name: exerciseName.value, line: t('recap.improvementGain', { kg: weight(gain.gainKg), reps: gain.reps }) } : null
      }
    })
    if (result === 'copied') toast.success(t('recap.copied'))
    else if (result === 'failed') toast.error(t('recap.shareError'))
  } finally {
    sharing.value = false
  }
}

function next() { if (index.value < slides.value.length - 1) index.value += 1 }
function back() { if (index.value > 0) index.value -= 1 }
function close() { emit('update:modelValue', false) }

watch(() => [props.modelValue, props.recap?.months], ([open]) => {
  if (open) { index.value = 0; lock() } else unlock()
}, { immediate: true })

// Die Diashow gilt als angesehen, sobald die letzte Folie erreicht ist (auch wenn sie danach per ✕ geschlossen wird)
watch(slide, (value) => { if (props.modelValue && value === 'closing' && props.recap) emit('watched', props.recap.months) })
</script>

<style scoped>
.rc { position: fixed; inset: 0; z-index: 9100; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); padding: 0 22px calc(env(safe-area-inset-bottom, 0px) + 22px); }
.rc--lime { background: var(--accent); color: var(--accent-contrast, #060606); }
.rc-top { padding-top: calc(env(safe-area-inset-top, 0px) + 14px); position: relative; z-index: 3; }
.rc-bar { display: flex; gap: 4px; }
.rc-bar i { flex: 1; height: 4px; border-radius: 2px; background: color-mix(in srgb, currentColor 22%, transparent); }
.rc-bar i.on { background: var(--accent); }
.rc--lime .rc-bar i { background: color-mix(in srgb, currentColor 25%, transparent); }
.rc--lime .rc-bar i.on { background: currentColor; }
.rc-head { display: flex; align-items: center; justify-content: space-between; min-height: 44px; margin-top: 6px; }
.rc-head-label { font-size: 0.9rem; opacity: 0.7; }
.rc-close { min-width: 44px; min-height: 44px; border: none; background: transparent; color: inherit; font: inherit; font-size: 1.2rem; cursor: pointer; }
.rc-tap { position: absolute; top: 88px; bottom: 96px; border: none; background: transparent; padding: 0; z-index: 1; -webkit-tap-highlight-color: transparent; }
.rc-tap--back { left: 0; width: 30%; }
.rc-tap--next { right: 0; width: 70%; }
.rc-body { flex: 1; display: flex; flex-direction: column; justify-content: flex-start; padding-top: 36px; pointer-events: none; position: relative; z-index: 2; min-height: 0; overflow: hidden; }
.rc-kicker { margin: 0 0 8px; font-size: 1rem; opacity: 0.75; }
/* Schlagzeilen: Zeilenhöhe mit Luft für Umlaut-Punkte (Ü, Ä, Ö), damit sie nicht in die Zeile darüber ragen (Jimmy 02.01.) */
.rc-title { margin: 0; color: inherit; font-size: clamp(2.6rem, 13vw, 3.6rem); line-height: 1.08; letter-spacing: -0.03em; overflow-wrap: anywhere; }
.rc-title--big { font-size: clamp(3rem, 16vw, 4.6rem); }
.rc-number { margin: 0; color: inherit; font-size: clamp(7rem, 42vw, 11rem); line-height: 1; letter-spacing: -0.05em; font-weight: 900; }
.rc-dot { color: var(--accent); }
.rc--lime .rc-dot { color: currentColor; }
.rc-lead { margin: 10px 0 0; font-size: 1.35rem; font-weight: 800; }
.rc-text { margin: 14px 0 0; font-size: 1.1rem; line-height: 1.4; }
.rc-muted { opacity: 0.7; }
.rc-accent { color: var(--accent-text, var(--accent)); }
.rc-compare { display: flex; align-items: center; gap: 14px; margin-top: 28px; }
.rc-compare strong { display: block; font-size: 2.3rem; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.1; }
.rc-label { display: block; font-size: 0.9rem; opacity: 0.7; }
.rc-arrow { color: var(--accent-text, var(--accent)); font-size: 1.8rem; }
.rc-chart { margin-top: 22px; height: 110px; border-radius: 14px; background: var(--surface); padding: 12px; color: var(--accent-text, var(--accent)); }
.rc-chart svg { width: 100%; height: 100%; display: block; }
.rc-legend { margin: 8px 0 0; font-size: 0.9rem; opacity: 0.75; }
.rc-ticks { display: flex; gap: 3px; height: 30px; margin-top: 26px; align-items: flex-end; }
.rc-ticks i { flex: 1; min-width: 2px; max-width: 10px; height: 100%; border-radius: 2px; background: color-mix(in srgb, currentColor 20%, transparent); }
.rc-ticks i.on { background: currentColor; }
.rc-thumb { width: 96px; height: 96px; color: var(--accent-text, var(--accent)); margin-bottom: 18px; }
.rc-foot { position: relative; z-index: 3; min-height: 56px; display: flex; align-items: flex-end; justify-content: center; }
.rc-hint { margin: 0; font-size: 0.9rem; opacity: 0.6; text-align: center; }
.rc-cta { width: 100%; min-height: 56px; border: none; border-radius: 14px; background: var(--bg-elevated, #181921); color: var(--accent-text, var(--accent)); font: inherit; font-weight: 900; font-size: 1.15rem; text-transform: uppercase; letter-spacing: -0.01em; display: flex; justify-content: space-between; align-items: center; padding: 0 20px; cursor: pointer; }
.rc-actions { width: 100%; display: grid; gap: 10px; }
.rc-cta--ghost { background: var(--bg-elevated, #181921); color: var(--fg); min-height: 50px; font-size: 1rem; }
.rc-cta:disabled { opacity: 0.6; }
.rc-cta--lime { background: var(--accent); color: var(--accent-contrast, #060606); justify-content: center; gap: 8px; }
</style>
