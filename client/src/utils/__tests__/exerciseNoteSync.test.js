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

import { markInheritedNotes, isInheritedNote, effectiveNote, collectInheritedNotes, restoreInheritedNotes } from '../exerciseNoteSync.js'
import { normalizeWorkoutForSave } from '../workoutDetailSaveFlow.js'

describe('Notizen vom letzten Workout', () => {
  const source = [
    { name: 'Squat', note: 'Knie vorsichtig', setDetails: [{ reps: 5, weight: 100 }] },
    { name: 'Bench', note: '', setDetails: [] },
    { name: 'Row', setDetails: [] }
  ]
  const save = (workout, exerciseNotes, extra = {}) =>
    normalizeWorkoutForSave({ workout, exerciseNotes, sessionStopwatchStore: null, userId: 'u', ...extra })

  it('markiert nur Übungen mit echter Notiz und ändert das Original nicht', () => {
    const marked = markInheritedNotes(source)
    expect(marked.map(isInheritedNote)).toEqual([true, false, false])
    expect(source[0].noteFromPrevious).toBeUndefined()
  })

  it('unangetastet: Notiz fehlt im gespeicherten Workout und in der Zusammenfassung', () => {
    const exercises = markInheritedNotes(source)
    const out = save({ exercises }, exercises.map((e) => e.note || ''))
    expect(out.exercises.map((e) => e.note)).toEqual(['', '', ''])
    expect(out.notes || '').not.toContain('Knie')
    expect(out.exercises[0]).not.toHaveProperty('noteFromPrevious')
  })

  it('bearbeitet (Markierung entfällt): Notiz bleibt', () => {
    const exercises = markInheritedNotes(source)
    delete exercises[0].noteFromPrevious
    const out = save({ exercises }, ['Knie ok heute', '', ''])
    expect(out.exercises[0].note).toBe('Knie ok heute')
    expect(out.notes).toContain('Knie ok heute')
  })

  it('selbst gelöscht (Markierung entfällt, Text leer): bleibt leer', () => {
    const exercises = markInheritedNotes(source)
    delete exercises[0].noteFromPrevious
    expect(save({ exercises }, ['', '', '']).exercises[0].note).toBe('')
  })

  it('Gegenfall: eine Notiz OHNE Markierung (frisch geschrieben) bleibt immer', () => {
    const exercises = [{ name: 'Squat', note: '', setDetails: [] }]
    expect(save({ exercises }, ['neu geschrieben']).exercises[0].note).toBe('neu geschrieben')
  })

  it('Favorit anpassen: Notizen des Favoriten bleiben erhalten', () => {
    const exercises = markInheritedNotes(source)
    const out = save({ exercises }, exercises.map((e) => e.note || ''), { keepInheritedNotes: true })
    expect(out.exercises[0].note).toBe('Knie vorsichtig')
  })

  it('Favorit aktualisieren behält unangetastete Notizen, das gespeicherte Workout nicht', () => {
    const exercises = markInheritedNotes(source)
    const live = exercises.map((e) => e.note || '')
    const out = save({ exercises }, live)
    const inherited = collectInheritedNotes(exercises, live)
    expect(inherited).toEqual(['Knie vorsichtig', null, null])
    expect(restoreInheritedNotes(out.exercises, inherited).map((e) => e.note)).toEqual(['Knie vorsichtig', '', ''])
    expect(out.exercises[0].note).toBe('')
  })

  it('Notiz „zählt“ im Kurz-Check erst, wenn sie angefasst wurde', () => {
    const [marked] = markInheritedNotes(source)
    expect(effectiveNote(marked, 'Knie vorsichtig')).toBe('')
    expect(effectiveNote({ ...marked, noteFromPrevious: undefined }, 'neu')).toBe('neu')
  })

  it('Umsortieren: die Markierung wandert mit der Übung (liegt an ihr, nicht an der Position)', () => {
    const exercises = markInheritedNotes(source)
    const workout = ref({ exercises })
    const ordering = useWorkoutExerciseOrdering(workout, { onMove: () => {} })
    ordering.toggleReorder()
    ordering.moveExercise(0, 2)
    expect(workout.value.exercises.map((e) => [e.name, isInheritedNote(e)])).toEqual([['Bench', false], ['Row', false], ['Squat', true]])
  })
})

import { readFileSync } from 'node:fs'
describe('Startwege markieren alte Notizen (Quelltext-Wache, kein UI-Test)', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
  it('„Erneut starten“ und Favoriten-Start rufen markInheritedNotes auf', () => {
    expect(read('../../components/RecentWorkouts.vue')).toContain('markInheritedNotes(exercises)')
    expect(read('../../components/WorkoutBuilder.vue')).toMatch(/markInheritedNotes\(buildSelectedExercisePayload\(\)\)/)
  })
  it('Favorit anpassen markiert nicht', () => {
    expect(read('../../components/WorkoutBuilder.vue')).toContain("favoriteAdjust || '') !== '1'")
  })
})
