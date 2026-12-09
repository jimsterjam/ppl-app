<template>
  <!-- Animation einer Übung groß, wie in der Übungsliste: Strichfigur-Demo, Video in Schleife oder Foto. Am body, über Fenstern und
       der Großansicht des Timers (z-index 1400). Modal-Muster: Teleport + Scroll-Sperre. -->
  <Teleport to="body">
    <div v-if="exercise" class="media-overlay" role="dialog" aria-modal="true" :aria-label="title" data-testid="exercise-media" @click.self="$emit('close')" @keydown.esc.stop.prevent="$emit('close')">
      <div class="media-content">
        <ExerciseDemo v-if="demo" :demo="demo" :title="title" />
        <video
          v-else-if="isVideo(url) && !videoFailed"
          :src="url"
          class="media-image"
          autoplay
          muted
          loop
          playsinline
          @error="onVideoError"
        ></video>
        <img v-else :src="stillUrl" :alt="title" class="media-image" @error="onMediaImageError" />
        <p class="media-disclaimer">{{ t('exercises.mediaDisclaimer') }}</p>
        <button ref="closeBtn" type="button" class="close-btn" data-testid="exercise-media-close" @click="$emit('close')">{{ t('common.close') }}</button>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ExerciseDemo from '@/components/ExerciseDemo.vue'
import { findExerciseDemo } from '@/utils/exerciseDemo/demos'
import { buildExerciseMediaUrl, getExerciseThumb, resolveExerciseMedia } from '@/utils/assetResolver'
import { exerciseLargeImageUrl } from '@/utils/wodExerciseInfo'
import { MEDIA_PLACEHOLDER, onMediaImageError } from '@/utils/mediaFallback'
import { useScrollLock } from '@/composables/useScrollLock'

const props = defineProps({
  exercise: { type: Object, default: null },
  title: { type: String, default: '' }
})
defineEmits(['close'])

const { t } = useI18n()
const { lock, unlock } = useScrollLock()
const url = ref('')
const closeBtn = ref(null)
const videoFailed = ref(false)
let requestId = 0
let returnFocusTo = null

const demo = computed(() => (props.exercise ? findExerciseDemo(props.exercise) : null))
const isVideo = (value) => typeof value === 'string' && /\.mp4($|[?#])/i.test(value)
// Standbild: nie ein Video (src eines <img>) und nie leer – sonst der Platzhalter statt eines defekten Bildes
const stillUrl = computed(() => {
  const candidate = url.value || exerciseLargeImageUrl(props.exercise)
  return candidate && !isVideo(candidate) ? candidate : MEDIA_PLACEHOLDER
})

watch(() => props.exercise, (exercise) => {
  url.value = ''
  videoFailed.value = false
  if (!exercise) { unlock(); return }
  lock()
  // Tastatur: Fokus ins Fenster (Escape schließt nur die Animation), beim Schließen zurück auf das, was vorher den Fokus hatte
  returnFocusTo = typeof document !== 'undefined' ? document.activeElement : null
  nextTick(() => closeBtn.value?.focus?.())
  if (findExerciseDemo(exercise)) return // Demo statt Video/Foto: keine Anfrage nach nicht vorhandenen Medien
  const id = ++requestId
  const fallback = buildExerciseMediaUrl(exercise, 360, 'mp4')
  url.value = fallback || exerciseLargeImageUrl(exercise) || getExerciseThumb(exercise)
  resolveExerciseMedia(exercise, {
    size: 360,
    fallbackUrl: url.value,
    onResolved: (resolved) => { if (id === requestId) url.value = resolved }
  }).catch(() => {})
}, { immediate: true })

// Kein Video vorhanden oder nicht ladbar: stattdessen das Foto groß zeigen (wie in der Übungsliste)
function onVideoError() {
  requestId += 1
  videoFailed.value = true // auch wenn das „Foto“ selbst ein Video ist: kein zweiter Versuch mit demselben Video
  url.value = exerciseLargeImageUrl(props.exercise)
}

onBeforeUnmount(() => {
  unlock()
  try { if (returnFocusTo && returnFocusTo.isConnected) returnFocusTo.focus() } catch { /* Fokus nicht mehr möglich */ }
})
</script>

<style scoped>
.media-overlay { position: fixed; inset: 0; background: rgba(8, 13, 22, 0.72); z-index: 1400; display: flex; align-items: center; justify-content: center; }
.media-content { background: var(--surface, #0b1220); border: 1px solid var(--card-border, #1f2937); border-radius: 16px; padding: 16px; width: min(90vw, 520px); display: flex; flex-direction: column; gap: 12px; }
.media-image { width: 100%; height: auto; border-radius: 12px; background: #0b1220; border: 1px solid var(--card-border, #1f2937); }
.media-disclaimer { margin: 2px 0 0; color: var(--muted); font-size: 0.78rem; line-height: 1.35; text-align: center; }
.close-btn { min-height: 48px; border-radius: 12px; border: none; background: var(--accent); color: var(--accent-contrast); font: inherit; font-weight: 800; cursor: pointer; }
</style>
