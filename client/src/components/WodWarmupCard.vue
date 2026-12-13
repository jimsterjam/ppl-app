<template>
  <details v-if="warmup" class="wu" open data-testid="wod-warmup">
    <summary class="wu-head">
      <span class="wu-title">{{ t('wod.warmup.title') }} <small>· {{ t('wod.warmup.optional') }}</small></span>
      <span class="wu-time">{{ t('wod.warmup.summary', { n: warmup.totalMin }) }}</span>
    </summary>
    <p class="wu-hint">{{ t('wod.warmup.intro') }}</p>
    <ol class="wu-steps">
      <li class="wu-step" data-testid="wod-warmup-cardio">
        <span class="wu-amount">{{ t('wod.warmup.cardioAmount', { n: warmup.cardioMin }) }}</span>
        <span class="wu-text"><strong>{{ t('wod.warmup.cardioName', { n: warmup.cardioMin }) }}</strong><small>{{ t('wod.warmup.cardioHow') }}</small></span>
      </li>
    </ol>
    <template v-if="warmup.prep.length">
      <p class="wu-hint">{{ t('wod.warmup.prepIntro') }}</p>
      <ol class="wu-steps">
        <li v-for="key in warmup.prep" :key="key" class="wu-step" data-testid="wod-warmup-prep">
          <span class="wu-amount">{{ t(`wod.warmup.prep.${key}.amount`) }}</span>
          <span class="wu-text"><strong>{{ t(`wod.warmup.prep.${key}.name`) }}</strong><small>{{ t(`wod.warmup.prep.${key}.how`) }}</small></span>
        </li>
      </ol>
    </template>
    <p v-if="warmup.loaded" class="wu-hint" data-testid="wod-warmup-loaded">{{ t('wod.warmup.loaded') }}</p>
  </details>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildWodWarmup } from '@/data/wodWarmup'

const props = defineProps({ wod: { type: Object, default: null } })
const { t } = useI18n()
const warmup = computed(() => buildWodWarmup(props.wod))
</script>

<style scoped>
.wu { border: 1.5px solid color-mix(in srgb, var(--accent) 55%, transparent); border-radius: 14px; padding: 4px 12px 10px; background: var(--card-soft, transparent); text-align: left; }
.wu-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; font-weight: 800; font-size: 0.95rem; }
.wu-title small { color: var(--muted); font-weight: 600; font-size: 0.78rem; }
.wu-time { color: var(--accent-text, var(--accent)); font-weight: 700; font-size: 0.82rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
.wu-hint { margin: 6px 0 4px; font-size: 0.78rem; color: var(--muted); line-height: 1.4; }
.wu-steps { margin: 0; padding: 0; list-style: none; }
.wu-step { display: flex; gap: 10px; padding: 8px 0; border-top: 1px solid var(--card-border); }
.wu-step:first-child { border-top: 0; }
.wu-amount { flex: 0 0 auto; min-width: 5.2em; max-width: 7em; color: var(--accent-text, var(--accent)); font-weight: 700; font-size: 0.85rem; font-variant-numeric: tabular-nums; }
.wu-text { display: grid; gap: 2px; font-size: 0.9rem; }
.wu-text small { color: var(--muted); font-size: 0.78rem; line-height: 1.4; }
</style>
