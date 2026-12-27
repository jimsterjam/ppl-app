<template>
  <div
    ref="el"
    class="sw"
    :class="`sw--${align}`"
    :style="{ '--sw-rows': rows }"
    role="listbox"
    tabindex="0"
    :aria-label="label"
    :aria-activedescendant="`${uid}-${modelValue}`"
    @scroll.passive="onScroll"
    @keydown="onKey"
  >
    <div class="sw-pad" aria-hidden="true"></div>
    <button
      v-for="option in options"
      :id="`${uid}-${option}`"
      :key="option"
      type="button"
      tabindex="-1"
      role="option"
      class="sw-item"
      :class="{ 'is-on': option === modelValue }"
      :aria-selected="option === modelValue ? 'true' : 'false'"
      @click="choose(option)"
    >{{ format(option) }}</button>
    <div class="sw-pad" aria-hidden="true"></div>
  </div>
</template>

<script setup>
// Ein Drehrad für eine Zahlenliste (Wiederholungen und Gewicht: Großansicht mit 5 Zeilen, Pause/Übergang kompakt mit 3, Absprache Jimmy 21.12./25.12.): wischen oder
// antippen, Pfeiltasten auf dem fokussierten Rad. Ohne Abhängigkeit; Einrasten über CSS scroll-snap.
// Gleiche Bauart wie TimeWheelPicker.vue. Gesendet wird nur, wenn der Nutzer das Rad bewegt hat.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Number, required: true },
  options: { type: Array, required: true },
  label: { type: String, required: true },
  format: { type: Function, default: (v) => String(v) },
  align: { type: String, default: 'center' },
  // Sichtbare Zeilen (ungerade): 5 in der Großansicht, 3 in der kompakten Pausen-/Übergangsansicht.
  rows: { type: Number, default: 5 }
})
const emit = defineEmits(['update:modelValue'])

const el = ref(null)
const uid = `sw-${Math.random().toString(36).slice(2, 8)}`
// Höhe eines Eintrags aus dem DOM (globale Knopf-Mindesthöhe, siehe TimeWheelPicker); ITEM_PX nur ohne Layout.
const ITEM_PX = 40
let timer = null

// Zeilenabstand aus dem DOM, gemittelt über die ganze Liste: bei Zoom/Schriftgröße (Zoom-Regler) ist eine Zeile nicht
// genau 40 px hoch, und ein gerundeter Einzelwert (offsetHeight) würde sich bei Zeile 39 um etliche Pixel verschieben.
function itemPx() {
  const items = el.value?.querySelectorAll('.sw-item')
  if (items && items.length > 1) {
    const pitch = (items[items.length - 1].offsetTop - items[0].offsetTop) / (items.length - 1)
    if (pitch > 0) return pitch
  }
  const h = items?.[0]?.offsetHeight
  return h > 0 ? h : ITEM_PX
}
function indexOfValue(v) {
  return Math.max(0, props.options.indexOf(v))
}
// Eigene Scrolls (Nachziehen, Antippen) lösen Scroll-Ereignisse aus: für kurze Zeit ignorieren, sonst entsteht eine Schleife
// aus Nachziehen -> Ereignis -> Nachziehen und ein Tipp wird mitten in der Animation abgebrochen.
let ignoreUntil = 0
function scrollRaw(top, smooth) {
  if (!el.value) return
  ignoreUntil = Date.now() + (smooth ? 450 : 150)
  el.value.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' })
}
function scrollToValue(v, smooth = false) {
  scrollRaw(indexOfValue(v) * itemPx(), smooth)
}
function valueUnderBand() {
  if (!el.value) return props.modelValue
  const i = Math.min(props.options.length - 1, Math.max(0, Math.round(el.value.scrollTop / itemPx())))
  return props.options[i]
}
// Fund iPhone 21.12.: ein Rad blieb um einige Pixel neben der Zeile stehen (Wert stimmte, Einrasten nicht). Nach dem
// Stillstand daher immer genau auf die Zeile des gewählten Werts nachziehen, auch wenn der Wert gleich bleibt.
function alignToValue(v) {
  if (!el.value) return
  const target = indexOfValue(v) * itemPx()
  if (Math.abs(el.value.scrollTop - target) > 1.5) scrollRaw(target, false)
}
function settle() {
  clearTimeout(timer)
  timer = null
  const v = valueUnderBand()
  if (v !== props.modelValue) emit('update:modelValue', v)
  else alignToValue(v)
}
function onScroll() {
  if (Date.now() < ignoreUntil) return
  clearTimeout(timer)
  timer = setTimeout(settle, 90)
}
function choose(v) {
  if (v !== props.modelValue) emit('update:modelValue', v)
  scrollToValue(v, true)
}
function onKey(event) {
  const i = props.options.indexOf(props.modelValue)
  let next = null
  if (event.key === 'ArrowUp') next = props.options[Math.max(0, i - 1)]
  if (event.key === 'ArrowDown') next = props.options[Math.min(props.options.length - 1, i + 1)]
  if (next === null) return
  event.preventDefault()
  choose(next)
}

// Wert von außen geändert (anderer Satz, Vorbelegung): Rad nachführen, ohne den Nutzer mitten im Wischen zu stören.
function syncToValue(v) {
  nextTick(() => (valueUnderBand() !== v ? scrollToValue(v) : alignToValue(v)))
}
watch(() => props.modelValue, (v) => {
  if (timer) return
  // Kurz nach einem eigenen Scroll (Start, Tipp-Animation) nicht dazwischenfunken, danach aber sicher nachführen
  // (z. B. wenn die Vorbelegung des Wdh.-Felds knapp nach dem Einhängen eintrifft).
  const wait = ignoreUntil - Date.now()
  if (wait > 0) setTimeout(() => { if (!timer) syncToValue(props.modelValue) }, wait + 20)
  else syncToValue(v)
})
watch(() => props.options, () => nextTick(() => scrollToValue(props.modelValue)))

onMounted(async () => {
  await nextTick()
  scrollToValue(props.modelValue)
  // Schrift/Layout können sich nach dem Einhängen noch ändern (Eintragshöhe): einmal nachziehen.
  window.requestAnimationFrame?.(() => alignToValue(props.modelValue))
  document.fonts?.ready?.then(() => alignToValue(props.modelValue)).catch(() => {})
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<style scoped>
.sw {
  height: calc(var(--sw-rows, 5) * 40px);
  overflow-y: auto;
  scroll-snap-type: y mandatory;
  scrollbar-width: none;
  overscroll-behavior: contain;
  touch-action: pan-y;
  position: relative;
  z-index: 1;
  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 30%, #000 70%, transparent);
  mask-image: linear-gradient(to bottom, transparent, #000 30%, #000 70%, transparent);
}
.sw::-webkit-scrollbar { display: none; }
.sw:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sw-pad { height: calc((var(--sw-rows, 5) - 1) / 2 * 40px); }
.sw-item {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 40px;
  min-height: 0; /* globale Knopf-Mindesthöhe (48 px) hier aus: Band, Polster und Rechnung gehen von 40 px aus */
  padding: 0;
  margin: 0;
  border: none;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 1.4rem;
  font-variant-numeric: tabular-nums;
  scroll-snap-align: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.sw-item.is-on { color: var(--fg); font-size: 2.1rem; font-weight: 800; }
/* Gewicht: ganze kg rechtsbündig, Nachkomma linksbündig, damit "62,50" direkt zusammensteht. */
.sw--end .sw-item { text-align: right; padding-right: 2px; }
.sw--start .sw-item { text-align: left; padding-left: 2px; }
</style>
