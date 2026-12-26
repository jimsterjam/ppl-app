<template>
  <!-- "Dein Workout des Tages": schmale Zeile unter der Karte "Heute" (Absprache 07.12.), öffnet die Seite "Workout des Tages" (Absprache 13.12.). Sichtbarkeit: utils/wodAccess.js -->
  <template v-if="access === 'enabled' && wod">
    <!-- Signal-Design (Mockup „Heute“): ohne Plan für heute die große Lime-Karte mit Name, Umfang und Start-Taste -->
    <section v-if="primary" class="wod-card" data-testid="wod-card" :data-wod-id="wod.id" :aria-labelledby="`wod-card-name-${wod.id}`">
      <p class="wod-card-eyebrow">{{ t('wod.title') }} · {{ scopeText }}</p>
      <h3 :id="`wod-card-name-${wod.id}`" class="wod-card-name">{{ nameText }}</h3>
      <button type="button" class="wod-card-start" data-testid="wod-card-start" @click="onRowClick">
        <span>{{ timerLine || t('plans.startShort') }}</span>
        <ChevronRight aria-hidden="true" />
      </button>
    </section>
    <button v-else type="button" class="wod-row" :aria-label="t('wod.rowAria')" data-testid="wod-row" :data-wod-id="wod.id" @click="onRowClick">
      <span class="wod-ico" aria-hidden="true"><RunningManIcon :size="22" /></span>
      <span class="wod-text">
        <span class="wod-line">
          <span class="wod-name">{{ t('wod.title') }}</span>
          <span v-show="timerLine" class="wod-meta" :class="{ 'wod-meta--live': timerLine }" data-testid="wod-row-meta">{{ timerLine }}</span>
        </span>
      </span>
      <ChevronRight class="wod-chev" aria-hidden="true" />
    </button>
  </template>
</template>

<script setup>
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight } from 'lucide-vue-next'
import RunningManIcon from '@/components/RunningManIcon.vue'
import { useRouter } from 'vue-router'
import { useWodAccess } from '@/composables/useWodAccess'
import { useTodayWod } from '@/composables/useTodayWod'
import { useWodStore } from '@/stores/wodStore'
import { useWodCustomStore } from '@/stores/wodCustomStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { formatClock } from '@/utils/wodTimerPlan'
import { wodDisplayName, wodScopeText } from '@/utils/wodDisplay'

defineProps({
  // Signal-Design: ohne Plan-Karte ist das Workout des Tages die Hauptfläche (Lime)
  primary: { type: Boolean, default: false }
})

const { t } = useI18n()
const router = useRouter()
const { access, fullAccess } = useWodAccess()
const store = useWodStore()
const customStore = useWodCustomStore()
const timer = useWodTimerStore()
const todayStore = useWodTodayStore()

const { wod, timerShown } = useTodayWod()
// Läuft der Timer, führt die Zeile zurück in die Großansicht statt auf die Seite
function onRowClick() {
  if (timerShown.value && timer.status === 'active') timer.expand()
  else router.push({ name: 'wod-today' })
}

const nameText = computed(() => wodDisplayName(wod.value, t))
const scopeText = computed(() => (wod.value ? wodScopeText(wod.value, t) : ''))

// Läuft ein Timer (auch bei geschlossener Seite): Stand direkt in der Zeile, Tippen führt zurück
const timerLine = computed(() => {
  if (access.value !== 'enabled' || !timerShown.value) return ''
  // Fertig, aber noch nicht gespeichert: die Zeile sagt es (sonst weiß man nicht, dass ein Ergebnis wartet)
  if (timer.status === 'done') return t('wod.timer.rowDone')
  if (timer.status !== 'active') return ''
  const v = timer.view
  if (v.phase === 'prep') return t('wod.timer.rowPrep')
  const time = formatClock(v.displaySec)
  return v.phase === 'paused' ? t('wod.timer.rowPaused', { time }) : t('wod.timer.rowRunning', { time })
})

// Nur für freigeschaltete Konten laden (und offene Änderungen nachsenden); sonst gar keine Anfrage.
watch(access, (state) => {
  if (state !== 'enabled') return
  store.refresh().catch(() => {})
  // Eigene Workouts (Pro) laden; aus dem Gerätespeicher stehen sie sofort bereit (Registry), der Server bringt Änderungen von anderen Geräten
  if (fullAccess.value) customStore.refresh().catch(() => {})
  timer.setAlarmTexts({ title: t('wod.timer.alarmTitle'), body: t('wod.timer.alarmBody'), stopLabel: t('wod.timer.alarmStop') })
  timer.hydrate()
  todayStore.hydrate()
}, { immediate: true })
</script>

<style scoped>
.wod-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  /* Wächst mit der Bildschirmhöhe (Wunsch Jimmy 07.12.: nicht gequetscht): 64px auf kleinen, bis 76px auf großen iPhones */
  min-height: clamp(64px, 8dvh, 76px);
  padding: 10px 12px;
  margin: 0;
  border-radius: var(--card-radius);
  border: 1px solid var(--card-border);
  background: var(--card-bg);
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
  flex-shrink: 0;
}
.wod-ico {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  color: var(--accent-text, var(--accent));
}
.wod-text { display: grid; gap: 0; min-width: 0; flex: 1; }
.wod-line { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.wod-name { flex: 1 1 auto; min-width: 0; font-size: 1.05rem; font-weight: 700; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wod-meta { flex: 0 0 auto; font-size: 0.74rem; color: var(--muted); white-space: nowrap; }
.wod-meta--live { color: var(--accent-text, var(--accent)); font-weight: 700; font-variant-numeric: tabular-nums; }
.wod-chev { flex: 0 0 auto; width: 22px; height: 22px; color: var(--muted); }

/* Große Hauptkarte (Signal-Design): Lime-Fläche mit Name und Start-Taste */
.wod-card {
  display: grid;
  gap: 4px;
  padding: 14px;
  border-radius: var(--card-radius);
  background: var(--accent);
  color: var(--accent-contrast, #060606);
  flex-shrink: 0;
}
.wod-card-eyebrow { margin: 0; font-size: 0.85rem; font-weight: 700; color: var(--accent-contrast, #060606); }
.wod-card-name {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.6rem;
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1.05;
  text-transform: uppercase;
  color: var(--accent-contrast, #060606);
  overflow-wrap: anywhere;
}
.wod-card-start {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  margin-top: 8px;
  padding: 0 16px;
  border: none;
  border-radius: 10px;
  background: var(--accent-contrast, #060606);
  color: var(--accent);
  font: inherit;
  font-size: 1.05rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.wod-card-start svg { width: 22px; height: 22px; }
</style>
