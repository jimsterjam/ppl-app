<template>
  <!-- Vorschaubild einer Übung der Tages-Workouts; Tippen öffnet die Animation (wie in der Übungsliste). Ohne Katalog-Eintrag: kein Bild. -->
  <span class="wet-wrap">
    <!-- Platz für das Bild bleibt frei, bis der Katalog geladen ist (kein Springen des Textes) -->
    <span v-if="!loaded" class="wet wet--ghost" :class="`wet--${size}`" aria-hidden="true" data-testid="wod-ex-thumb-loading"></span>
    <button
      v-else-if="exercise"
      type="button"
      class="wet"
      :class="[`wet--${size}`, { 'wet--demo': !!demo }]"
      :aria-label="t('wod.exercise.openMedia', { name })"
      data-testid="wod-ex-thumb"
      @click.stop="onOpen"
    >
      <ExerciseDemo v-if="demo" :demo="demo" still :title="name" />
      <img v-else-if="thumb" :src="thumb" :alt="name" loading="lazy" decoding="async" @error="onMediaImageError" />
      <span class="wet-play" aria-hidden="true">▶</span>
    </button>
    <ExerciseMediaOverlay v-if="open && !external" :exercise="exercise" :title="name" @close="open = false" />
  </span>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ExerciseDemo from '@/components/ExerciseDemo.vue'
import ExerciseMediaOverlay from '@/components/ExerciseMediaOverlay.vue'
import { useWodCatalogExercise } from '@/composables/useWodCatalogExercise'
import { findExerciseDemo } from '@/utils/exerciseDemo/demos'
import { exerciseThumbUrl } from '@/utils/wodExerciseInfo'
import { onMediaImageError } from '@/utils/mediaFallback'

const props = defineProps({
  exerciseId: { type: String, required: true },
  // Englischer Name (Übungsnamen sind in der App immer englisch)
  name: { type: String, default: '' },
  // md: 64 px (Karte im Fenster), sm: 44 px (Großansicht des Timers)
  size: { type: String, default: 'md' },
  // true: die Animation öffnet der Aufrufer (Ereignis „open“), nicht diese Komponente. Nötig, wo die Liste der Übungen wechselt
  // (Großansicht, EMOM: die Übung verschwindet mit der Minute und würde die offene Animation mit sich nehmen).
  external: { type: Boolean, default: false }
})
const emit = defineEmits(['open'])

const { t } = useI18n()
const { exercise, loaded } = useWodCatalogExercise(() => props.exerciseId)
const open = ref(false)
function onOpen() {
  if (props.external) emit('open', { exercise: exercise.value, name: props.name })
  else open.value = true
}
const demo = computed(() => (exercise.value ? findExerciseDemo(exercise.value) : null))
const thumb = computed(() => exerciseThumbUrl(exercise.value))
</script>

<style scoped>
.wet-wrap { display: contents; }
.wet { position: relative; flex: 0 0 auto; padding: 6px; border-radius: 10px; border: 1px solid var(--card-border); background: var(--surface); cursor: pointer; display: block; overflow: hidden; }
.wet--md { width: 64px; height: 64px; }
.wet--sm { width: 44px; height: 44px; padding: 4px; border-radius: 8px; }
.wet--demo { padding: 4px; }
.wet--ghost { cursor: default; background: transparent; border-color: transparent; }
.wet img { width: 100%; height: 100%; object-fit: contain; display: block; border-radius: 4px; }
.wet:active { transform: scale(0.94); }
.wet-play { position: absolute; right: 3px; bottom: 3px; width: 18px; height: 18px; border-radius: 50%; background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 8px; display: grid; place-items: center; }
.wet--sm .wet-play { width: 14px; height: 14px; font-size: 6px; right: 2px; bottom: 2px; }
</style>
