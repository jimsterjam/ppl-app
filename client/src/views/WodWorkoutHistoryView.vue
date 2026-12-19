<template>
  <div class="wod-history">
    <HeaderBar :title="wod ? wodDisplayName(wod, t) : t('wod.historyTitle')" />

    <div class="content">
      <button type="button" class="back-btn" @click="router.push({ name: 'wods' })">
        <span aria-hidden="true">←</span> {{ t('common.back') }}
      </button>

      <p v-if="!wod" class="muted" data-testid="wod-not-found">{{ t('wod.notFound') }}</p>

      <template v-else>
        <ul class="chips">
          <li v-for="chip in chips" :key="chip.text" class="chip" :class="{ accent: chip.accent }">{{ chip.text }}</li>
          <li class="chip">{{ t('wod.timesDone', { n: entries.length }) }}</li>
        </ul>

        <section v-if="wod.resultType !== 'none' && series.length" class="card" data-testid="wod-chart">
          <h2 class="card-heading">{{ t('wod.chartTitle') }}<small>{{ t(wod.resultType === 'time' ? 'wod.chartHintTime' : 'wod.chartHintRounds') }}</small></h2>
          <div class="chart">
            <div v-for="(point, i) in series" :key="i" class="bar" :class="{ latest: i === series.length - 1 }">
              <i :style="{ height: `${Math.round(heights[i] * 80)}px` }"></i>
              <span>{{ valueText(point.value) }}</span>
            </div>
          </div>
          <div class="dates"><span v-for="(point, i) in series" :key="i">{{ shortDate(point.date) }}</span></div>
        </section>

        <section class="card">
          <h2 class="card-heading">{{ t('wod.entriesTitle') }}<small>{{ t('wod.newestFirst') }}</small></h2>
          <p v-if="!entries.length && store.locked" class="muted" data-testid="wod-locked">{{ t('wod.lockedMessage') }}</p>
          <p v-else-if="!entries.length && store.failed" class="muted" data-testid="wod-failed">{{ t('wod.historyLoadFailed') }}</p>
          <p v-else-if="!entries.length && !store.loaded" class="muted" data-testid="wod-loading">{{ t('wod.loading') }}</p>
          <p v-else-if="!entries.length" class="muted" data-testid="wod-empty">{{ t('wod.historyEmpty') }}</p>
          <article v-for="log in entries" :key="log.clientId" class="entry" :data-testid="`wod-entry-${log.clientId}`">
            <div class="entry-head">
              <span>{{ formatWodDate(log.date, locale) }}</span>
              <strong>{{ resultText(log) }}</strong>
            </div>
            <p v-if="log.note" class="entry-note">{{ log.note }}</p>
            <p v-else class="muted">{{ t('wod.noNote') }}</p>
            <p v-if="syncState(log) === 'blocked'" class="muted small" data-testid="wod-blocked">{{ t('wod.limitNote') }}</p>
            <p v-else-if="syncState(log) === 'pending'" class="muted small">{{ t('wod.pendingNote') }}</p>
            <div class="entry-actions">
              <template v-if="confirmId === log.clientId">
                <span class="muted">{{ t('wod.deleteConfirm') }}</span>
                <button type="button" class="link danger" data-testid="wod-delete-yes" @click="doDelete(log)">{{ t('wod.deleteYes') }}</button>
                <button type="button" class="link" @click="confirmId = ''">{{ t('common.cancel') }}</button>
              </template>
              <template v-else>
                <button v-if="usable" type="button" class="link" data-testid="wod-edit" @click="startEdit(log)">{{ t('wod.edit') }}</button>
                <button type="button" class="link" data-testid="wod-delete" @click="confirmId = log.clientId">{{ t('wod.delete') }}</button>
              </template>
            </div>
          </article>
        </section>

        <section v-if="usable" class="card">
          <h2 class="card-heading">{{ t('wod.taskTitle') }}<small>{{ chips[0]?.text }}</small></h2>
          <ul class="list">
            <template v-if="wod.format === 'emom'">
              <template v-for="(slot, index) in wod.minutes" :key="index">
                <li class="slot-title">{{ t('wod.emomSlot', { n: index + 1 }) }}</li>
                <li v-for="mv in slot" :key="mv.exerciseId"><span class="amount">{{ amount(mv) }}</span>{{ label(mv) }}</li>
              </template>
              <li class="slot-note">{{ t('wod.emomRepeat') }}</li>
            </template>
            <template v-else>
              <li v-for="mv in wod.movements" :key="mv.exerciseId"><span class="amount">{{ amount(mv) }}</span>{{ label(mv) }}</li>
            </template>
          </ul>
        </section>

        <button v-if="usable" type="button" class="cta" data-testid="wod-again" @click="startNew">{{ t('wod.doAgain') }}</button>
      </template>
    </div>

    <WodDetailModal v-model="showModal" :wod-id="wod?.id || ''" :edit-log="editLog" hide-history-link @saved="editLog = null" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import HeaderBar from '@/components/HeaderBar.vue'
import WodDetailModal from '@/components/WodDetailModal.vue'
import { getWodById } from '@/data/wods'
import { useAuthStore } from '@/stores/authStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodStore } from '@/stores/wodStore'
import { canUseWod, wodAccessState } from '@/utils/wodAccess'
import { barHeights, formatWodDate, formatWodTime, sortLogsNewestFirst, summarizeByWod } from '@/utils/wodLogs'
import { wodAmountText, wodChips, wodDisplayName, wodExerciseLabel, wodResultText } from '@/utils/wodDisplay'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const store = useWodStore()
const authStore = useAuthStore()
const subscription = useSubscriptionStore()

const wod = computed(() => getWodById(String(route.params.id || '')))
// Gesperrtes Workout (z. B. nach Wechsel von Pro zu Free): Verlauf bleibt lesbar, aber keine Übungen und kein Neustart
const usable = computed(() => Boolean(wod.value) && canUseWod(wod.value.id, { uid: authStore.uid || '', isPremium: subscription.isPremium }))
const access = computed(() => wodAccessState({ uid: authStore.uid || '', isPremium: subscription.isPremium }))
watch(access, (state) => { if (state !== 'enabled') router.replace({ name: 'dashboard' }) }, { immediate: true })
onMounted(() => { if (access.value === 'enabled') store.refresh().catch(() => {}) })

const chips = computed(() => (wod.value ? wodChips(wod.value, t) : []))
const entries = computed(() => (wod.value ? sortLogsNewestFirst(store.logsFor(wod.value.id)) : []))
const summary = computed(() => (wod.value ? summarizeByWod(entries.value, [wod.value])[0] || null : null))
const series = computed(() => summary.value?.series || [])
const heights = computed(() => barHeights(series.value, wod.value?.resultType))

const amount = (mv) => wodAmountText(mv, t)
const label = (mv) => wodExerciseLabel(mv.exercise)
const resultText = (log) => wodResultText(log, wod.value, t, formatWodTime)
const valueText = (value) => (wod.value?.resultType === 'time' ? formatWodTime(value) : String(value))
function shortDate(d) {
  const [, m, day] = String(d).split('-')
  return `${day}.${m}.`
}
const syncState = (log) => store.syncState(log.clientId)

const showModal = ref(false)
const editLog = ref(null)
const confirmId = ref('')
function startEdit(log) { editLog.value = log; showModal.value = true }
function startNew() { editLog.value = null; showModal.value = true }
function doDelete(log) {
  store.remove(log.clientId)
  confirmId.value = ''
}
</script>

<style scoped>
.wod-history { min-height: 100vh; background: var(--bg); color: var(--fg); padding-bottom: 70px; }
.content { padding: 20px; padding-bottom: 150px; max-width: 920px; margin: 0 auto; display: grid; gap: 12px; }
.back-btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.muted { color: var(--muted); margin: 0; font-size: 0.85rem; }
.small { font-size: 0.75rem; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.chip { font-size: 0.78rem; font-weight: 700; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--card-border); }
.chip.accent { border-color: var(--accent); color: var(--accent-text, var(--accent)); }
.card-heading { margin: 0 0 10px; font-size: 1rem; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.card-heading small { color: var(--muted); font-size: 0.75rem; font-weight: 500; }
.chart { display: flex; align-items: flex-end; gap: 10px; min-height: 100px; padding: 0 4px; border-bottom: 1px solid var(--card-border); }
.bar { flex: 1; display: grid; justify-items: center; gap: 3px; font-size: 0.72rem; color: var(--muted); }
.bar i { display: block; width: 100%; background: color-mix(in srgb, var(--accent) 70%, var(--surface)); border-radius: 5px 5px 0 0; }
.bar.latest i { background: var(--accent); }
.dates { display: flex; gap: 10px; padding: 4px; font-size: 0.7rem; color: var(--muted); }
.dates span { flex: 1; text-align: center; }
.entry { padding: 11px 0; border-top: 1px solid color-mix(in srgb, var(--card-border) 70%, transparent); display: grid; gap: 4px; }
.entry:first-of-type { border-top: none; padding-top: 0; }
.entry-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 0.85rem; }
.entry-head strong { color: var(--accent-text, var(--accent)); font-size: 1rem; }
.entry-note { margin: 0; font-size: 0.92rem; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; }
.entry-actions { display: flex; align-items: center; gap: 4px 14px; flex-wrap: wrap; }
.link { min-height: 44px; padding: 0; border: none; background: transparent; color: var(--muted); font: inherit; font-size: 0.85rem; text-decoration: underline; cursor: pointer; }
.link.danger { color: #ff6b6b; }
.list { margin: 0; padding: 0; list-style: none; }
.list li { display: flex; gap: 10px; padding: 9px 0; border-bottom: 1px solid color-mix(in srgb, var(--card-border) 60%, transparent); }
.list li:last-child { border-bottom: none; }
.slot-title { padding: 8px 0 2px; font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); font-weight: 700; border-bottom: none; }
.slot-note { font-size: 0.82rem; color: var(--muted); border-bottom: none; }
.amount { flex: 0 0 3.4em; color: var(--accent-text, var(--accent)); font-weight: 700; font-variant-numeric: tabular-nums; }
.cta { position: fixed; left: 16px; right: 16px; bottom: calc(88px + env(safe-area-inset-bottom, 0px)); min-height: 52px; border: none; border-radius: 14px; background: linear-gradient(120deg, var(--accent), var(--accent-strong, var(--accent))); color: var(--accent-contrast, #060606); font: inherit; font-weight: 800; cursor: pointer; z-index: 20; max-width: 880px; margin: 0 auto; box-shadow: 0 8px 24px rgba(0,0,0,0.45); }
</style>
