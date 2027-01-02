<template>
  <!-- Kleines "!" in der Dashboard-Kopfzeile (Jimmy 02.01.2027): nur da, wenn ein Rückblick wartet (Overlay mit "Später"
       geschlossen). Kein Platz im Dashboard; ein Tipp bringt das Overlay zurück, nicht gleich die Diashow. -->
  <button v-if="visible" type="button" class="bang" :aria-label="t('recap.bangAria')" data-testid="recap-bang" @click="store.openOverlay(store.pending.months)">!</button>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRecapStore } from '@/stores/recapStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'

const { t } = useI18n()
const store = useRecapStore()
const subscriptionStore = useSubscriptionStore()
const visible = computed(() => subscriptionStore.isPremium && !!store.pending)
</script>

<style scoped>
.bang { flex: 0 0 auto; width: 36px; height: 36px; min-height: 36px; padding: 0; border: none; border-radius: 50%; background: var(--accent); color: var(--accent-contrast, #060606); font: inherit; font-weight: 900; font-size: 1.15rem; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; margin-right: 8px; }
</style>
