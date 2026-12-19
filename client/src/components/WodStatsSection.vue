<template>
  <!-- Stats-Tab: Ergebnisse des „Workouts des Tages“ (Absprache Jimmy 08.12.). Nur für freigeschaltete Konten; die volle Liste steht auf „Meine WODs“. -->
  <section v-if="access === 'enabled' && (knownLogs.length || store.loaded)" class="wod-stats" :aria-label="t('wod.statsTitle')" data-testid="wod-stats">
    <div class="wod-stats-head">
      <h2 class="wod-stats-title">{{ t('wod.statsTitle') }}</h2>
      <button v-if="knownLogs.length" type="button" class="wod-stats-all" data-testid="wod-stats-all" @click="router.push({ name: 'wods' })">{{ t('wod.statsAll') }}<ChevronRight :size="16" aria-hidden="true" /></button>
    </div>

    <p v-if="!knownLogs.length" class="wod-stats-empty" data-testid="wod-stats-empty">{{ t('wod.historyEmpty') }}</p>
    <template v-else>
      <div class="wod-stats-numbers">
        <div class="wod-stat"><span>{{ t('wod.statTotal') }}</span><strong>{{ stats.total }}</strong></div>
        <div class="wod-stat"><span>{{ t('wod.statWeek') }}</span><strong>{{ stats.thisWeek }}</strong></div>
        <div class="wod-stat"><span>{{ t('wod.statDistinct') }}</span><strong>{{ stats.distinct }}</strong></div>
      </div>
      <ul class="wod-stats-list">
        <li v-for="row in recent" :key="row.log.clientId || `${row.log.wodId}-${row.log.date}-${row.log.createdAt}`" class="wod-stats-row" data-testid="wod-stats-row">
          <span class="wod-stats-main">
            <span class="wod-stats-name">{{ row.name }}</span>
            <span class="wod-stats-sub">{{ row.format }} · {{ row.date }}</span>
          </span>
          <span class="wod-stats-res">
            <strong>{{ row.result }}</strong>
            <small v-if="row.best">{{ row.best }}</small>
          </span>
          <button v-if="row.canEdit" type="button" class="wod-stats-edit" data-testid="wod-stats-edit" :aria-label="t('wod.editAria', { name: row.name })" @click="emit('edit', row.log)"><Pencil :size="16" aria-hidden="true" /></button>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup>
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ChevronRight, Pencil } from 'lucide-vue-next'
import { useWodAccess } from '@/composables/useWodAccess'
import { allWods } from '@/utils/customWodRegistry'
import { useAuthStore } from '@/stores/authStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodCustomStore } from '@/stores/wodCustomStore'
import { useWodStore } from '@/stores/wodStore'
import { wodAccessState, wodFullAccess } from '@/utils/wodAccess'
import { formatWodDate, formatWodTime, localDateString, overallStats, sortLogsNewestFirst, summarizeByWod } from '@/utils/wodLogs'
import { wodDisplayName, wodResultText } from '@/utils/wodDisplay'

const emit = defineEmits(['edit'])
const { t, locale } = useI18n()
const wodAccess = useWodAccess()
const router = useRouter()
const store = useWodStore()
const authStore = useAuthStore()
const subscription = useSubscriptionStore()

const access = computed(() => wodAccessState({ uid: authStore.uid || '', isPremium: subscription.isPremium }))
const customStore = useWodCustomStore()
// Laden beim Öffnen und bei Konto- oder Zugangswechsel (der Speicher wird beim Wechsel geleert)
watch([access, () => authStore.uid], ([state]) => { if (state === 'enabled') { store.refresh().catch(() => {}); if (wodFullAccess({ uid: authStore.uid || '', isPremium: subscription.isPremium })) customStore.refresh().catch(() => {}) } }, { immediate: true })

const wodById = computed(() => new Map(allWods().map((w) => [w.id, w])))
// Zahlen und Liste aus derselben Menge: Einträge zu einem inzwischen unbekannten Workout zählen nirgends
const knownLogs = computed(() => store.logs.filter((log) => wodById.value.has(log.wodId)))
const stats = computed(() => overallStats(knownLogs.value))
const bestById = computed(() => new Map(summarizeByWod(knownLogs.value, allWods()).map((r) => [r.wod.id, r.best])))

// Die drei zuletzt eingetragenen Ergebnisse, neueste zuerst; Einträge zu einem inzwischen unbekannten Workout fallen weg
const recent = computed(() => sortLogsNewestFirst(knownLogs.value)
  .slice(0, 3)
  .map((log) => {
    const wod = wodById.value.get(log.wodId)
    const best = bestById.value.get(wod.id)
    const own = wod.resultType === 'time' ? log.timeSeconds : log.rounds
    const hasResult = Number.isFinite(own)
    let bestText = ''
    // Bestwert nur, wenn er sich vom Ergebnis dieser Zeile unterscheidet (sonst steht dieselbe Zahl doppelt da)
    if (best !== null && best !== undefined && hasResult && best !== own) {
      bestText = wod.resultType === 'time' ? t('wod.bestTime', { time: formatWodTime(best) }) : t('wod.bestRounds', { n: best })
    }
    return {
      log,
      name: wodDisplayName(wod, t),
      format: t(`wod.formats.${wod.format}.name`),
      date: log.date === localDateString() ? t('wod.today') : formatWodDate(log.date, locale.value),
      result: wodResultText(log, wod, t, formatWodTime),
      best: bestText,
      // Korrigieren nur für Workouts, die das Konto nutzen darf (gesperrte zeigen keine Übungen)
      canEdit: wodAccess.canUse(wod.id)
    }
  }))
</script>

<style scoped>
.wod-stats { padding: 14px; border-radius: var(--card-radius); border: 1px solid var(--card-border); background: var(--card-bg); display: grid; gap: 10px; }
.wod-stats-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wod-stats-title { margin: 0; font-size: 1rem; }
.wod-stats-all { display: inline-flex; align-items: center; gap: 2px; min-height: 44px; padding: 0 4px; border: 0; background: none; color: var(--accent-text, var(--accent)); font: inherit; font-weight: 700; font-size: 0.85rem; cursor: pointer; }
.wod-stats-empty { margin: 0; color: var(--muted); font-size: 0.85rem; }
.wod-stats-numbers { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.wod-stat { display: grid; gap: 2px; padding: 8px; border-radius: 12px; background: var(--card-soft); text-align: center; }
.wod-stat span { color: var(--muted); font-size: 0.7rem; }
.wod-stat strong { font-size: 1.2rem; font-variant-numeric: tabular-nums; }
.wod-stats-list { list-style: none; margin: 0; padding: 0; }
.wod-stats-row { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-top: 1px solid var(--line-soft, rgba(255, 255, 255, 0.09)); }
.wod-stats-main { display: grid; gap: 1px; flex: 1; min-width: 0; }
.wod-stats-name { font-weight: 700; font-size: 0.95rem; overflow-wrap: anywhere; }
.wod-stats-sub { color: var(--muted); font-size: 0.78rem; }
.wod-stats-edit { flex: 0 0 auto; display: grid; place-items: center; width: 44px; height: 44px; margin: -8px -8px -8px 0; border: 0; background: none; color: var(--muted); cursor: pointer; }
.wod-stats-res { display: grid; justify-items: end; gap: 1px; flex: 0 0 auto; }
.wod-stats-res strong { color: var(--accent-text, var(--accent)); font-size: 1.02rem; }
.wod-stats-res small { color: var(--muted); font-size: 0.72rem; }
</style>
