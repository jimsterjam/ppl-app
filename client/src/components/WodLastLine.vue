<template>
  <!-- „Letztes Mal: 12:34 · Bestzeit 11:58“ beim laufenden Timer (Absprache Jimmy 08.12.); ohne früheres Ergebnis keine Zeile -->
  <p v-if="text" class="wod-last" data-testid="wod-timer-last">{{ text }}</p>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWodStore } from '@/stores/wodStore'
import { formatWodTime, summarizeByWod } from '@/utils/wodLogs'
import { wodResultText } from '@/utils/wodDisplay'

const props = defineProps({ wod: { type: Object, default: null } })
const { t } = useI18n()
const store = useWodStore()
// Die Großansicht kann nach einem App-Start vor dem Dashboard erscheinen: Einträge laden (begrenzt auf alle 2 Minuten, offene Änderungen werden nachgesendet)
onMounted(() => { store.refresh().catch(() => {}) })

const text = computed(() => {
  const wod = props.wod
  if (!wod) return ''
  const row = summarizeByWod(store.logsFor(wod.id), [wod])[0]
  if (!row) return ''
  const result = wodResultText(row.last, wod, t, formatWodTime)
  // Bestwert nur zeigen, wenn er sich vom letzten Ergebnis unterscheidet (sonst steht dieselbe Zahl doppelt da)
  if (row.best === null || row.best === row.lastResult) return t('wod.timer.lastLine', { result })
  const best = wod.resultType === 'time' ? t('wod.bestTime', { time: formatWodTime(row.best) }) : t('wod.bestRounds', { n: row.best })
  return t('wod.timer.lastLineBest', { result, best })
})
</script>

<style scoped>
.wod-last { margin: 0; padding: 5px 12px; border-radius: 999px; background: var(--card-soft); color: var(--muted); font-size: 0.82rem; justify-self: center; text-align: center; }
</style>
