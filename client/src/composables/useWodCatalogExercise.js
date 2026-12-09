// Katalog-Eintrag zu einer Übungs-ID der Tages-Workouts (geladen einmal, dann aus dem Zwischenspeicher von loadDefaultExercises).
import { ref, watch, onBeforeUnmount, onMounted } from 'vue'
import { loadDefaultExercises } from '@/utils/defaultExercisesLoader'
import { findCatalogExercise } from '@/utils/wodExerciseInfo'

/** @param {() => string} getId */
export function useWodCatalogExercise(getId) {
  const exercise = ref(null)
  // false, bis der Katalog geladen ist (oder das Laden fehlschlug): so kann die Oberfläche den Platz für das Bild freihalten
  const loaded = ref(false)
  let alive = true
  async function load() {
    try {
      const catalog = await loadDefaultExercises()
      if (alive) exercise.value = findCatalogExercise(catalog, getId())
    } catch {
      if (alive) exercise.value = null
    }
    if (alive) loaded.value = true
  }
  onMounted(load)
  watch(getId, load)
  onBeforeUnmount(() => { alive = false })
  return { exercise, loaded }
}
