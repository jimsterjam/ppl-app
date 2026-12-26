<template>
  <!-- Strichliste (Signal-Design): jeder Strich = 1, der fünfte geht quer durch die vier davor.
       Reine Zierde neben einem Klartext ("3 von 4 Trainings"): für Screenreader ausgeblendet. -->
  <svg v-if="lines.length" class="tally" :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" aria-hidden="true" focusable="false">
    <line v-for="(l, i) in lines" :key="i" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" />
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  count: { type: Number, default: 0 },
  height: { type: Number, default: 22 }
})

const STEP = 7 // Abstand der Striche
const GROUP_GAP = 12 // Abstand zwischen Fünfergruppen
const PAD = 5

const safeCount = computed(() => Math.max(0, Math.min(60, Math.floor(Number(props.count) || 0))))

const lines = computed(() => {
  const out = []
  const top = PAD
  const bottom = props.height - PAD
  let x = PAD
  let remaining = safeCount.value
  while (remaining > 0) {
    const inGroup = Math.min(5, remaining)
    const startX = x
    for (let k = 0; k < Math.min(inGroup, 4); k++) {
      out.push({ x1: x + k * STEP, y1: top, x2: x + k * STEP, y2: bottom })
    }
    if (inGroup === 5) {
      // Fünfter Strich: quer durch die vier davor
      out.push({ x1: startX - 3, y1: bottom - 3, x2: startX + 3 * STEP + 3, y2: top + 3 })
    }
    x += (inGroup === 5 ? 3 * STEP : (inGroup - 1) * STEP) + GROUP_GAP
    remaining -= inGroup
  }
  return out
})

const width = computed(() => {
  const maxX = lines.value.reduce((m, l) => Math.max(m, l.x1, l.x2), 0)
  return maxX + PAD + 3
})
</script>

<style scoped>
.tally { flex: 0 0 auto; stroke: var(--accent-text, var(--accent)); stroke-width: 3; stroke-linecap: round; }
</style>
