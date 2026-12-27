/**
 * useWorkoutExerciseOrdering
 *
 * Umordnen-Modus der Übungen im Workout (WorkoutDetailView). Der Modus selbst (Umschalter, Minimal-Ansicht) ist wie
 * bisher; das Ziehen läuft seit 21.12. (Absprache Jimmy) über den Griff mit useDragReorder, wie im Baukasten
 * „Eigenes Workout“: Maus, Finger und Stift über Pointer Events, angehobene Zeile, Ziel-Linie, Mitscrollen am Rand,
 * Pfeil hoch/runter am Griff für die Tastatur. Die alte Fassung (HTML5-Drag nur am Desktop, Touch-Fallbacks) ist ersetzt.
 *
 * @param {import('vue').Ref} workoutRef - Ref auf das aktuell bearbeitete Workout-Objekt
 *   (workout.value.exercises wird direkt mutiert).
 * @param {{ onMove?: (from: number, to: number) => void }} [options] - onMove: Notizen u. a. liegen in der Ansicht als
 *   Listen nach Position und müssen mitwandern (utils/exerciseNoteSync.js).
 */
import { ref } from 'vue'
import { useDragReorder } from '@/composables/useDragReorder'

export function useWorkoutExerciseOrdering(workoutRef, { onMove } = {}) {
  const isReordering = ref(false)
  const exListRef = ref(null)

  function toggleReorder() {
    isReordering.value = !isReordering.value
    if (!isReordering.value) drag.reset() // ein laufender Zug endet mit dem Modus (zweiter Finger auf „Fertig“)
  }

  function moveExercise(from, to) {
    if (!isReordering.value || from === to) return
    const list = workoutRef.value?.exercises
    if (!Array.isArray(list) || from < 0 || to < 0 || from >= list.length || to >= list.length) return
    const [moved] = list.splice(from, 1)
    list.splice(to, 0, moved)
    if (typeof onMove === 'function') onMove(from, to)
  }

  const drag = useDragReorder({ listRef: exListRef, onMove: moveExercise })

  return {
    isReordering,
    exListRef,
    toggleReorder,
    // Zug-Zustand und Handler für Griff und Zeile (siehe useDragReorder)
    drag,
    moveExercise
  }
}
