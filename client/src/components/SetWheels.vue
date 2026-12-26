<template>
  <!-- Wiederholungen und/oder Gewicht des (nächsten) Satzes als Drehräder (Absprache Jimmy 21.12./25.12.): Pausen- und
       Übergangsansicht sowie "Wdh. in fester Zeit" in der Großansicht. Die Räder der Großansicht für Kraftsätze
       (FocusMode.vue) sind gleich gebaut. Gewicht: ganze kg + 0,25er-Schritte. Gesendet wird nur, wenn jemand ein Rad
       bewegt; angezeigt wird der nächste 0,25-Schritt, gespeichert bleibt der genaue Wert bis dahin. -->
  <div class="sets-wheels" :class="{ 'sets-wheels--reps-only': !showWeight }">
    <div class="sw-labels" aria-hidden="true">
      <span v-if="showReps">{{ t('focus.repsShort') }}</span>
      <span v-if="showWeight">{{ t('focus.weightKg') }}</span>
    </div>
    <div class="sw-row">
      <div class="sw-band" aria-hidden="true"></div>
      <ScrollWheel v-if="showReps" class="sw-reps" :rows="rows" :model-value="repsValue" :options="repsOptions" :label="t('focus.reps')" @update:model-value="(v) => emit('set', 'reps', v)" />
      <template v-if="showWeight">
        <ScrollWheel class="sw-whole" align="end" :rows="rows" :model-value="weightWhole" :options="wholeOptions" :label="t('focus.weightWholeAria')" @update:model-value="onWhole" />
        <span class="sw-sep" aria-hidden="true">{{ t('focus.decimalSep') }}</span>
        <ScrollWheel class="sw-dec" align="start" :rows="rows" :model-value="weightDec" :options="DEC_OPTIONS" :label="t('focus.weightDecimalAria')" :format="decLabel" @update:model-value="onDec" />
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ScrollWheel from '@/components/ScrollWheel.vue'

const props = defineProps({
  reps: { type: [Number, String], default: 0 },
  weight: { type: [Number, String], default: 0 },
  showReps: { type: Boolean, default: true },
  showWeight: { type: Boolean, default: true },
  rows: { type: Number, default: 3 },
  // Wechselt der Satz, ändert sich dieser Schlüssel (leeres Wdh.-Feld wird dann auf das Ziel gesetzt).
  setKey: { type: String, default: '' }
})
// 'set': gewählter Wert; 'prefill-reps': leeres Wdh.-Feld soll auf das Ziel gesetzt werden (wie das Plus bisher).
const emit = defineEmits(['set', 'prefill-reps'])
const { t } = useI18n()

const DEC_OPTIONS = [0, 0.25, 0.5, 0.75]
const decLabel = (v) => String(Math.round(v * 100)).padStart(2, '0')

const repsValue = computed(() => {
  const v = Math.round(Number(props.reps))
  return Number.isFinite(v) && v > 0 ? Math.min(500, v) : 1
})
const repsMax = computed(() => Math.max(100, repsValue.value))
const repsOptions = computed(() => Array.from({ length: repsMax.value }, (_, i) => i + 1))

const weightExact = computed(() => {
  const v = Number(props.weight)
  return Number.isFinite(v) && v > 0 ? Math.min(1000, v) : 0
})
// Nur die ANZEIGE rundet auf den nächsten 0,25-Schritt; gespeichert bleibt der genaue Wert, bis jemand ein Rad dreht.
const weightQuarter = computed(() => Math.round(weightExact.value * 4) / 4)
const weightWhole = computed(() => Math.floor(weightQuarter.value))
const weightDec = computed(() => weightQuarter.value - weightWhole.value)
const wholeMax = computed(() => Math.max(500, weightWhole.value))
const wholeOptions = computed(() => Array.from({ length: wholeMax.value + 1 }, (_, i) => i))

function emitWeight(whole, dec) {
  emit('set', 'weight', Math.min(1000, Number((whole + dec).toFixed(2))))
}
// Ganze kg drehen: den genauen Rest (z. B. 62,3 -> ,05 über der Anzeige 62,25) behalten statt ihn wegzurunden.
const onWhole = (v) => emitWeight(v, weightDec.value + (weightExact.value - weightQuarter.value))
const onDec = (d) => emitWeight(weightWhole.value, d)

watch(() => props.setKey, () => {
  if (props.showReps && !(Number(props.reps) > 0)) emit('prefill-reps')
}, { immediate: true })
</script>

<style scoped>
.sets-wheels { width: 100%; }
.sw-labels { display: grid; grid-template-columns: 1fr 1.1fr auto 0.8fr; column-gap: 4px; text-align: center; color: var(--muted); font-size: 0.9rem; }
.sw-labels > :first-child { margin-right: 10px; }
.sw-labels > :last-child { grid-column: 2 / 5; }
.sets-wheels--reps-only .sw-labels { grid-template-columns: 1fr; }
.sets-wheels--reps-only .sw-labels > :first-child { margin-right: 0; }
.sw-row { position: relative; display: grid; grid-template-columns: 1fr 1.1fr auto 0.8fr; align-items: center; column-gap: 4px; }
.sets-wheels--reps-only .sw-row { grid-template-columns: 1fr; }
.sw-row > .sw-reps { margin-right: 10px; }
.sets-wheels--reps-only .sw-row > .sw-reps { margin-right: 0; }
.sw-sep { font-size: 1.8rem; font-weight: 800; line-height: 1; position: relative; z-index: 1; margin: 0 -1px; }
/* Band hinter den Rädern: markiert die mittlere Zeile (Polster = Zeilen davor, 40 px je Zeile). */
.sw-band { position: absolute; left: 0; right: 0; top: calc((v-bind(rows) - 1) / 2 * 40px); height: 40px; border-radius: 10px; background: color-mix(in srgb, var(--fg) 8%, transparent); pointer-events: none; }
</style>
