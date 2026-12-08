// Katalog-Eintrag zu einer Übungs-ID der Tages-Workouts (geladen einmal, dann aus dem Zwischenspeicher von loadDefaultExercises).
import { ref, watch, onMounted } from 'vue'
import { loadDefaultExercises } from '@/utils/defaultExercisesLoader'
import { findCatalogExercise } from '@/utils/wodExerciseInfo'

/** @param {() => string} getId */
export function useWodCatalogExercise(getId) {
  const exercise = ref(null)
  let alive = true
  async function load() {
    try {
      const catalog = await loadDefaultExercises()
      if (alive) exercise.value = findCatalogExercise(catalog, getId())
    } catch {
      if (alive) exercise.value = null
    }
  }
  onMounted(load)
  watch(getId, load)
  return { exercise, stop: () => { alive = false } }
}
