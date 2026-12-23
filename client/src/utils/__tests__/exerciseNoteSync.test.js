import { describe, it, expect } from 'vitest'
import { padParallelLists, moveListItem, moveParallelLists, syncNotesIntoExercises, carryNotesByIdentity } from '../exerciseNoteSync.js'
import { useWorkoutExerciseOrdering } from '../../composables/useWorkoutExerciseOrdering.js'
import { ref } from 'vue'

describe('Notizen wandern mit der Übung', () => {
  it('moveListItem verschiebt wie das Verschieben der Übung', () => {
    const list = ['a', 'b', 'c']
    expect(moveListItem(list, 0, 2)).toBe(true)
    expect(list).toEqual(['b', 'c', 'a'])
  })

  it('ungültige Verschiebungen ändern nichts', () => {
    const list = ['a', 'b']
    for (const [from, to] of [[0, 0], [-1, 1], [0, 5], [null, 1], [0.5, 1]]) expect(moveListItem(list, from, to)).toBe(false)
    expect(list).toEqual(['a', 'b'])
    expect(moveListItem(null, 0, 1)).toBe(false)
  })

  it('Umsortieren im Composable (Ziehen und Tastatur laufen über moveExercise): Übungen UND Notizen werden gemeinsam verschoben', () => {
    const exercises = [{ name: 'Squat' }, { name: 'Bench' }, { name: 'Row' }]
    const notes = ['Knie vorsichtig', '', 'Rücken gerade']
    const workout = ref({ exercises })
    const ordering = useWorkoutExerciseOrdering(workout, { onMove: (from, to) => moveParallelLists([notes], from, to) })
    ordering.toggleReorder()
    ordering.moveExercise(0, 2)
    expect(workout.value.exercises.map((ex) => ex.name)).toEqual(['Bench', 'Row', 'Squat'])
    expect(notes).toEqual(['', 'Rücken gerade', 'Knie vorsichtig'])
  })

  it('Gegenprobe: außerhalb des Umordnen-Modus ändert nichts die Reihenfolge', () => {
    const workout = ref({ exercises: [{ name: 'Squat' }, { name: 'Bench' }] })
    const ordering = useWorkoutExerciseOrdering(workout)
    ordering.moveExercise(0, 1)
    expect(workout.value.exercises.map((ex) => ex.name)).toEqual(['Squat', 'Bench'])
  })

  it('Gegenprobe: ohne onMove (alter Stand) blieben die Notizen an ihrer Position', () => {
    const exercises = [{ name: 'Squat' }, { name: 'Bench' }]
    const notes = ['Knie vorsichtig', '']
    const workout = ref({ exercises })
    const ordering = useWorkoutExerciseOrdering(workout)
    ordering.toggleReorder()
    ordering.moveExercise(0, 1)
    expect(workout.value.exercises.map((ex) => ex.name)).toEqual(['Bench', 'Squat'])
    expect(notes).toEqual(['Knie vorsichtig', '']) // Notiz steht jetzt bei "Bench": genau der Fehler
  })
})

describe('syncNotesIntoExercises', () => {
  it('schreibt die Live-Notizen in die Übungen, nur echte Texte', () => {
    const exercises = [{ name: 'A', note: 'alt' }, { name: 'B', note: 'alt' }, { name: 'C', note: 'alt' }]
    syncNotesIntoExercises(exercises, ['neu', undefined, ''])
    expect(exercises.map((ex) => ex.note)).toEqual(['neu', 'alt', ''])
  })
  it('ohne Notizliste bleibt alles', () => {
    const exercises = [{ name: 'A', note: 'x' }]
    expect(syncNotesIntoExercises(exercises, null)[0].note).toBe('x')
  })
})

describe('carryNotesByIdentity', () => {
  it('Notizen folgen der Übung (Kennung/Name), nicht der Position', () => {
    const restored = [{ exerciseId: 'e1', name: 'Squat', note: 'alt' }, { exerciseId: 'e2', name: 'Curl', note: 'Curl alt' }, { exerciseId: 'e3', name: 'Row', note: 'Row alt' }]
    const current = [{ exerciseId: 'e3', name: 'Row', note: 'Row neu' }, { exerciseId: 'e1', name: 'Squat', note: 'Squat neu' }]
    expect(carryNotesByIdentity(restored, current).map((ex) => ex.note)).toEqual(['Squat neu', 'Curl alt', 'Row neu'])
  })

  it('dieselbe Übung doppelt: Notizen bleiben je Vorkommen getrennt', () => {
    const restored = [{ exerciseId: 'b', name: 'Bench Press', note: '' }, { exerciseId: 'b', name: 'Bench Press', note: '' }]
    const current = [{ exerciseId: 'b', name: 'Bench Press', note: 'warm-up' }, { exerciseId: 'b', name: 'Bench Press', note: 'heavy' }]
    expect(carryNotesByIdentity(restored, current).map((ex) => ex.note)).toEqual(['warm-up', 'heavy'])
  })
})

describe('Übung hinzufügen: keine fremde Notiz', () => {
  it('ohne Auffüllen wandert die Notiz beim Umsortieren NICHT mit (Fehlerbild)', () => {
    const notes = ['Notiz A', '']
    const workout = ref({ exercises: [{ name: 'A' }, { name: 'B' }, { name: 'Neu', note: '' }] })
    const ordering = useWorkoutExerciseOrdering(workout, { onMove: (from, to) => moveParallelLists([notes], from, to) })
    ordering.toggleReorder()
    ordering.moveExercise(0, 2)
    expect(notes).toEqual(['Notiz A', ''])
  })

  it('mit Auffüllen bleibt die Notiz bei ihrer Übung, die neue Übung hat keine', () => {
    const notes = ['Notiz A', '']
    const shown = [true, false]
    const exercises = [{ name: 'A' }, { name: 'B' }]
    const workout = ref({ exercises })
    workout.value.exercises.push({ name: 'Neu', note: '' })
    padParallelLists([notes, shown], 3, ['', false])
    expect(notes).toEqual(['Notiz A', '', ''])
    expect(shown).toEqual([true, false, false])
    const ordering = useWorkoutExerciseOrdering(workout, { onMove: (from, to) => moveParallelLists([notes, shown], from, to) })
    ordering.toggleReorder()
    ordering.moveExercise(0, 2)
    expect(workout.value.exercises.map((e) => e.name)).toEqual(['B', 'Neu', 'A'])
    expect(notes).toEqual(['', '', 'Notiz A'])
    expect(syncNotesIntoExercises(workout.value.exercises, notes).map((e) => e.note || '')).toEqual(['', '', 'Notiz A'])
  })

  it('füllt nie mit Werten anderer Übungen auf und kürzt nichts', () => {
    const notes = ['x', 'y', 'z']
    padParallelLists([notes, null], 2, [''])
    expect(notes).toEqual(['x', 'y', 'z'])
  })
})
