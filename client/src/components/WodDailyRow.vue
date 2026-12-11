<template>
  <!-- "Your Workout of the Day": schmale Zeile unter der Karte "Heute" (Absprache 07.12.). Sichtbarkeit: utils/wodAccess.js -->
  <template v-if="access === 'enabled' && wod">
    <button type="button" class="wod-row" :aria-label="t('wod.rowAria', { name })" data-testid="wod-row" @click="onRowClick">
      <span class="wod-ico" aria-hidden="true"><Zap :size="20" /></span>
      <span class="wod-text">
        <span class="wod-eyebrow">{{ t('wod.title') }}</span>
        <span class="wod-line">
          <span class="wod-name">{{ name }}</span>
          <span class="wod-meta" :class="{ 'wod-meta--live': timerLine }" data-testid="wod-row-meta">{{ timerLine || meta }}</span>
        </span>
      </span>
      <ChevronRight class="wod-chev" aria-hidden="true" />
    </button>
    <!-- Liste aller Workouts: Free sieht dort die freien und die gesperrten (nur Titel, Absprache 10.12.) -->
    <button v-if="access === 'enabled'" type="button" class="wod-all" data-testid="wod-all-link" @click="router.push({ name: 'wod-list' })">
      <span class="wod-all-label">{{ t('wod.list.openAll') }}</span>
      <span v-if="!fullAccess" class="wod-lock"><Lock :size="13" aria-hidden="true" /> {{ t('wod.list.proCount', { n: lockedCount }) }}</span>
      <ChevronRight class="wod-chev" aria-hidden="true" />
    </button>

    <WodDetailModal v-if="access === 'enabled'" v-model="show" :wod-id="wod.id" allow-skip :skip-date="today" />
  </template>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight, Lock, Zap } from 'lucide-vue-next'
import WodDetailModal from '@/components/WodDetailModal.vue'
import { useRouter } from 'vue-router'
import { useWodAccess } from '@/composables/useWodAccess'
import { WODS, FREE_WODS } from '@/data/wods'
import { useWodStore } from '@/stores/wodStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodSkipStore } from '@/stores/wodSkipStore'
import { formatClock } from '@/utils/wodTimerPlan'
import { wodForDateWithOffset } from '@/utils/wodDaily'

const { t } = useI18n()
const router = useRouter()
const { access, fullAccess, suggestionList, canUse } = useWodAccess()
const lockedCount = WODS.length - FREE_WODS.length
const store = useWodStore()
const timer = useWodTimerStore()
const skipStore = useWodSkipStore()

const show = ref(false)
const today = ref(new Date())
// Ein Timer zu einem gesperrten Workout (Pro, Konto jetzt Free) wird nicht angezeigt: die Zeile zeigt den normalen Vorschlag
// Läuft ein Timer oder wartet sein Ergebnis noch (auch über Mitternacht hinaus), zeigt und öffnet die Zeile dieses Workout statt des heutigen:
// so bleibt „Ergebnis eintragen“ bzw. „Zurücksetzen“ erreichbar
const timerShown = computed(() => timer.status !== 'idle' && !!timer.wod && canUse(timer.wod.id))
const wod = computed(() => (timerShown.value ? timer.wod : wodForDateWithOffset(today.value, skipStore.offsetFor(today.value), suggestionList.value)))
const name = computed(() => (wod.value ? t(`wod.items.${wod.value.key}.name`) : ''))
// Läuft der Timer, führt die Zeile zurück in die Großansicht statt ins Fenster
function onRowClick() {
  if (timerShown.value && timer.status === 'active') timer.expand()
  else show.value = true
}

// Läuft ein Timer (auch bei geschlossenem Fenster): Stand direkt in der Zeile, Tippen führt zurück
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
// Nur das Format („AMRAP“, „For time“ …): so bleibt für den Namen Platz (längster Name: 21 Zeichen); Umfang und Gerät stehen im Fenster
const meta = computed(() => (wod.value ? t(`wod.formats.${wod.value.format}.name`) : ''))

// Nach Mitternacht (App im Hintergrund) beim Zurückkehren auf das neue Tages-Workout wechseln – ein offenes Fenster bleibt.
function refreshDay() {
  if (document.visibilityState === 'hidden' || show.value) return
  const now = new Date()
  if (now.toDateString() !== today.value.toDateString()) today.value = now
}

let dayTimer = null
onMounted(() => {
  document.addEventListener('visibilitychange', refreshDay)
  // Bleibt die App über Mitternacht offen, wechselt die Zeile von allein (einmal pro Minute prüfen)
  dayTimer = setInterval(refreshDay, 60 * 1000)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', refreshDay)
  if (dayTimer) clearInterval(dayTimer)
})
// Ein bei offenem Fenster übersprungener Tageswechsel wird nach dem Schließen nachgeholt (das offene Fenster bleibt unverändert)
watch(show, (open) => { if (!open) refreshDay() })

// Nur für freigeschaltete Konten laden (und offene Änderungen nachsenden); sonst gar keine Anfrage.
watch(access, (state) => {
  if (state !== 'enabled') return
  store.refresh().catch(() => {})
  timer.setAlarmTexts({ title: t('wod.timer.alarmTitle'), body: t('wod.timer.alarmBody'), stopLabel: t('wod.timer.alarmStop') })
  timer.hydrate()
  skipStore.hydrate()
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
.wod-all { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 8px 12px; margin: 8px 0 0; border-radius: var(--card-radius); border: 1px solid var(--card-border); background: var(--card-bg); color: var(--fg); font: inherit; text-align: left; cursor: pointer; flex-shrink: 0; }
.wod-all-label { flex: 1 1 auto; min-width: 0; font-weight: 700; font-size: 0.92rem; }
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
.wod-eyebrow { font-size: 0.64rem; letter-spacing: 0.09em; text-transform: uppercase; color: var(--accent-text, var(--accent)); font-weight: 700; }
.wod-name { flex: 1 1 auto; min-width: 0; font-size: 1.05rem; font-weight: 700; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wod-meta { flex: 0 0 auto; font-size: 0.74rem; color: var(--muted); white-space: nowrap; }
.wod-meta--live { color: var(--accent-text, var(--accent)); font-weight: 700; font-variant-numeric: tabular-nums; }
.wod-chev { flex: 0 0 auto; width: 22px; height: 22px; color: var(--muted); }
.wod-lock { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 4px; padding: 4px 9px; border-radius: 999px; border: 1px solid var(--card-border); font-size: 0.72rem; font-weight: 700; color: var(--muted); }
</style>
