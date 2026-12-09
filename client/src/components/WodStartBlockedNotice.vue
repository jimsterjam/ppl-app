<template>
  <!-- Ohne eigene Oberfläche: zeigt den Hinweis, wenn ein neues Workout starten wollte, während das Workout des Tages läuft -->
  <span v-if="false" />
</template>

<script setup>
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToastStore } from '@/stores/toastStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'

const { t } = useI18n()
const toast = useToastStore()
const timer = useWodTimerStore()

watch(() => timer.startBlockedTick, () => {
  toast.warning(t('wod.timer.blocksWorkout'), { duration: 5000 })
})
</script>
