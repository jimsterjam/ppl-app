<template>
  <!-- Eine Übung im Fenster der Tages-Workouts (Absprache Jimmy 08.12.): Bild (Tippen = Animation), Menge und Name, Erklärung auf
       zwei Zeilen mit „Erklärung ▾“ (volle Beschreibung und Ausführung in Schritten), Gerät. Daten wie in der Übungsliste. -->
  <li class="wec" data-testid="wod-ex-card">
    <div class="wec-top">
      <WodExerciseThumb :exercise-id="movement.exerciseId" :name="label" size="md" />
      <div class="wec-meta">
        <p class="wec-title"><span class="wec-amount">{{ amount }}</span> {{ label }}</p>
        <p v-if="subline" class="wec-sub">{{ subline }}</p>
      </div>
    </div>
    <template v-if="exercise">
      <p v-if="description" class="wec-desc" :class="{ 'wec-desc--clamp': !open }" data-testid="wod-ex-desc">{{ description }}</p>
      <div v-if="open && steps.length" class="wec-steps" data-testid="wod-ex-steps">
        <p class="wec-steps-title">{{ t('wod.exercise.stepsTitle') }}</p>
        <ol>
          <li v-for="(step, index) in steps" :key="index">{{ step }}</li>
        </ol>
      </div>
      <button v-if="description || steps.length" type="button" class="wec-more" :aria-expanded="open" data-testid="wod-ex-toggle" @click="open = !open">
        {{ open ? t('wod.exercise.less') : t('wod.exercise.more') }} <span aria-hidden="true">{{ open ? '▴' : '▾' }}</span>
      </button>
      <p v-if="equipment" class="wec-equip">{{ t('exercises.equipment') }}: {{ equipment }}</p>
    </template>
  </li>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WodExerciseThumb from '@/components/WodExerciseThumb.vue'
import { useWodCatalogExercise } from '@/composables/useWodCatalogExercise'
import { useExerciseTranslation } from '@/utils/exerciseTranslation'
import { wodExerciseDescription, wodExerciseSteps } from '@/utils/wodExerciseInfo'

const props = defineProps({
  // Übung des Workouts: { exerciseId, exercise (englischer Name) }
  movement: { type: Object, required: true },
  // Menge ("8×", "40 s") und Name, vom Fenster vorbereitet (wodAmountText/wodExerciseLabel)
  amount: { type: String, default: '' },
  label: { type: String, default: '' }
})

const { t, locale } = useI18n()
const { getTranslatedCategory, getTranslatedMuscleGroup, getTranslatedEquipment } = useExerciseTranslation()
const { exercise } = useWodCatalogExercise(() => props.movement.exerciseId)
const open = ref(false)

const description = computed(() => wodExerciseDescription(exercise.value, props.movement.exerciseId, locale.value))
const steps = computed(() => wodExerciseSteps(exercise.value, props.movement.exerciseId, locale.value))
const equipment = computed(() => (exercise.value ? String(getTranslatedEquipment(exercise.value.equipment || '') || '') : ''))
// "Cardio · Quadrizeps" wie in der Übungsliste; gleiche Angaben nur einmal
const subline = computed(() => {
  if (!exercise.value) return ''
  const category = String(getTranslatedCategory(exercise.value.category || '') || '')
  const muscle = String(getTranslatedMuscleGroup(exercise.value.muscleGroup || (exercise.value.muscleGroups?.[0] || '')) || '')
  return [category, muscle].filter((v, i, all) => v && all.indexOf(v) === i).join(' · ')
})
</script>

<style scoped>
.wec { list-style: none; padding: 12px; border-radius: 14px; background: var(--card-soft); margin-bottom: 8px; display: block; }
.wec:last-child { margin-bottom: 0; }
.wec-top { display: flex; align-items: center; gap: 12px; }
.wec-meta { min-width: 0; }
.wec-title { margin: 0; font-weight: 800; font-size: 1.05rem; color: var(--fg-strong, var(--fg)); line-height: 1.3; }
.wec-amount { color: var(--accent-text, var(--accent)); margin-right: 2px; font-variant-numeric: tabular-nums; }
.wec-sub { margin: 2px 0 0; color: var(--muted); font-size: 0.84rem; }
.wec-desc { margin: 8px 0 0; line-height: 1.45; font-size: 0.92rem; }
.wec-desc--clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.wec-steps { margin-top: 8px; padding: 10px 12px; border-radius: 12px; background: rgba(255, 255, 255, 0.04); }
.wec-steps-title { margin: 0 0 4px; font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
.wec-steps ol { margin: 0; padding-left: 20px; font-size: 0.9rem; line-height: 1.45; }
.wec-steps li { margin: 3px 0; list-style: decimal; }
.wec-more { min-height: 44px; padding: 0; border: none; background: none; color: var(--accent-text, var(--accent)); font: inherit; font-weight: 700; font-size: 0.85rem; cursor: pointer; }
.wec-equip { margin: 0; font-size: 0.75rem; color: var(--muted); }
</style>
