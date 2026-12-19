<template>
  <div class="wods-view">
    <HeaderBar :title="t('wod.historyTitle')" />

    <div class="content">
      <button type="button" class="back-btn" @click="router.push({ name: 'dashboard' })">
        <span aria-hidden="true">←</span> {{ t('common.back') }}
      </button>

      <p v-if="store.locked && !store.logs.length" class="muted" data-testid="wods-locked">{{ t('wod.lockedMessage') }}</p>
      <p v-else-if="store.failed && !store.logs.length" class="muted" data-testid="wods-failed">{{ t('wod.historyLoadFailed') }}</p>
      <p v-else-if="!store.loaded && !store.logs.length" class="muted" data-testid="wods-loading">{{ t('wod.loading') }}</p>
      <div v-else-if="!store.logs.length" class="card empty" data-testid="wods-empty">
        <p class="muted">{{ t('wod.historyEmpty') }}</p>
      </div>

      <template v-else>
        <section class="card" :aria-label="t('wod.progressTitle')">
          <h2 class="card-heading">{{ t('wod.progressTitle') }}</h2>
          <div class="stats">
            <div class="stat"><span class="stat-label">{{ t('wod.statTotal') }}</span><strong>{{ stats.total }}</strong></div>
            <div class="stat"><span class="stat-label">{{ t('wod.statWeek') }}</span><strong>{{ stats.thisWeek }}</strong></div>
            <div class="stat"><span class="stat-label">{{ t('wod.statDistinct') }}</span><strong>{{ stats.distinct }}</strong></div>
            <div class="stat"><span class="stat-label">{{ t('wod.statLast') }}</span><strong class="stat-small">{{ lastText }}</strong></div>
          </div>
        </section>

        <div class="filters" role="group">
          <button v-for="f in filters" :key="f" type="button" class="filter" :class="{ on: filter === f }" :aria-pressed="filter === f" @click="filter = f">
            {{ f === 'all' ? t('wod.filterAll') : t(`wod.formats.${f}.name`) }}
          </button>
        </div>

        <button v-for="row in rows" :key="row.wod.id" type="button" class="card row" :data-testid="`wods-row-${row.wod.id}`" @click="openWod(row.wod)">
          <span class="row-main">
            <span class="row-name">{{ wodDisplayName(row.wod, t) }}</span>
            <span class="muted">{{ t(`wod.formats.${row.wod.format}.name`) }} · {{ t('wod.timesDone', { n: row.count }) }}</span>
          </span>
          <span v-if="row.series.length > 1" class="mini" aria-hidden="true">
            <i v-for="(h, i) in heights(row)" :key="i" :style="{ height: `${Math.round(h * 100)}%` }"></i>
          </span>
          <span class="row-result">
            <strong>{{ bestText(row) }}</strong>
            <small v-if="lastText2(row)">{{ lastText2(row) }}</small>
          </span>
        </button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import HeaderBar from '@/components/HeaderBar.vue'
import { allWods } from '@/utils/customWodRegistry'
import { useWodCustomStore } from '@/stores/wodCustomStore'
import { useAuthStore } from '@/stores/authStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodStore } from '@/stores/wodStore'
import { wodAccessState, wodFullAccess } from '@/utils/wodAccess'
import { barHeights, formatWodDate, formatWodTime, localDateString, overallStats, summarizeByWod } from '@/utils/wodLogs'
import { wodDisplayName, wodResultText } from '@/utils/wodDisplay'

const { t, locale } = useI18n()
const router = useRouter()
const store = useWodStore()
const authStore = useAuthStore()
const subscription = useSubscriptionStore()

const filter = ref('all')
const filters = ['all', 'amrap', 'emom', 'forTime', 'tabata']

const access = computed(() => wodAccessState({ uid: authStore.uid || '', isPremium: subscription.isPremium }))
// Ohne Zugang (anderes Konto, später Free) gibt es diese Seite nicht: zurück zum Start-Tab.
watch(access, (state) => { if (state !== 'enabled') router.replace({ name: 'dashboard' }) }, { immediate: true })

onMounted(() => {
  if (access.value !== 'enabled') return
  store.refresh().catch(() => {})
  if (wodFullAccess({ uid: authStore.uid || '', isPremium: subscription.isPremium })) useWodCustomStore().refresh().catch(() => {})
})

const stats = computed(() => overallStats(store.logs))
const lastText = computed(() => {
  if (!stats.value.lastDate) return '–'
  return stats.value.lastDate === localDateString() ? t('wod.today') : formatWodDate(stats.value.lastDate, locale.value)
})
const summaries = computed(() => summarizeByWod(store.logs, allWods()))
const rows = computed(() => summaries.value.filter((r) => filter.value === 'all' || r.wod.format === filter.value))

const heights = (row) => barHeights(row.series, row.wod.resultType)
function bestText(row) {
  if (row.best === null) return t('wod.resultDone')
  return row.wod.resultType === 'time' ? t('wod.bestTime', { time: formatWodTime(row.best) }) : t('wod.bestRounds', { n: row.best })
}
function lastText2(row) {
  if (row.lastResult === null) return formatWodDate(row.lastDate, locale.value)
  return t('wod.lastResult', { result: wodResultText(row.last, row.wod, t, formatWodTime) })
}
function openWod(wod) { router.push({ name: 'wod-history', params: { id: wod.id } }) }
</script>

<style scoped>
.wods-view { min-height: 100vh; background: var(--bg); color: var(--fg); padding-bottom: 70px; }
.content { padding: 20px; padding-bottom: 90px; max-width: 920px; margin: 0 auto; display: grid; gap: 12px; }
.back-btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.muted { color: var(--muted); margin: 0; font-size: 0.85rem; }
.card-heading { margin: 0 0 10px; font-size: 1rem; }
.stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.stat { display: grid; gap: 2px; padding: 10px 12px; border-radius: 12px; background: var(--card-soft); }
.stat-label { color: var(--muted); font-size: 0.78rem; }
.stat strong { font-size: 1.5rem; font-variant-numeric: tabular-nums; }
.stat .stat-small { font-size: 1.1rem; line-height: 1.9rem; }
.filters { display: flex; gap: 5px; flex-wrap: wrap; }
.filter { min-height: 44px; min-width: 0; padding: 0 9px; border-radius: 999px; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; }
.filter.on { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast, #060606); }
.row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
.row-main { display: grid; gap: 3px; flex: 1; min-width: 0; }
.row-name { font-weight: 700; font-size: 1.02rem; overflow-wrap: anywhere; }
.mini { display: flex; align-items: flex-end; gap: 3px; height: 28px; width: 48px; flex: 0 0 auto; }
.mini i { flex: 1; background: color-mix(in srgb, var(--accent) 65%, var(--surface)); border-radius: 2px 2px 0 0; display: block; }
.row-result { display: grid; justify-items: end; gap: 2px; flex: 0 0 auto; }
.row-result strong { color: var(--accent-text, var(--accent)); font-size: 0.9rem; }
.row-result small { color: var(--muted); font-size: 0.75rem; }
</style>
