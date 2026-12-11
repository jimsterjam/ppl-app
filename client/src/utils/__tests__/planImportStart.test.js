import { describe, it, expect } from 'vitest'
import { buildTemplateExercise } from '../planFromTemplate.js'
import { buildDayStartFavorite } from '../planProgress.js'

describe('buildTemplateExercise mit Startgewicht', () => {
  const entry = { _id: 'ex_1', name: 'Bankdrücken', name_en: 'bench press barbell', muscleGroup: 'Brust' }

  it('ohne Startgewicht wie bisher: 10 Wdh., 0 kg', () => {
    const ex = buildTemplateExercise(entry, 3)
    expect(ex.weight).toBe(0)
    expect(ex.setDetails).toEqual([{ reps: 10, weight: 0 }, { reps: 10, weight: 0 }, { reps: 10, weight: 0 }])
  })

  it('Startgewicht ist in allen Sätzen vorbelegt', () => {
    const ex = buildTemplateExercise(entry, 2, 62.5)
    expect(ex.weight).toBe(62.5)
    expect(ex.setDetails).toEqual([{ reps: 10, weight: 62.5 }, { reps: 10, weight: 62.5 }])
  })

  it('Gegenannahme: Zeit-Übungen und ungültige Werte bekommen kein Gewicht', () => {
    const timed = buildTemplateExercise({ ...entry, measureMode: 'time' }, 2, 20)
    expect(timed.weight).toBe(0)
    expect(timed.setDetails).toEqual([{ reps: null, weight: null, durationSeconds: null }, { reps: null, weight: null, durationSeconds: null }])
    for (const bad of [0, -3, 900, 'x', null, undefined]) {
      expect(buildTemplateExercise(entry, 1, bad).setDetails[0].weight).toBe(0)
    }
  })
})

describe('Plan-Tag starten mit Startgewicht', () => {
  const catalog = [{ _id: 'ex_1', name: 'Bankdrücken', name_en: 'bench press barbell', muscleGroup: 'Brust' }]
  const info = (exercises) => ({
    hasWorkout: true,
    plan: { name: 'Plan' },
    favorite: null,
    day: { label: 'Push', type: 'push', goal: 'hypertrophy', exercises }
  })

  it('Katalog-Übung und eigene Übung (nicht im Katalog) tragen das Startgewicht', () => {
    const start = buildDayStartFavorite(info([
      { exerciseId: 'ex_1', name: 'bench press barbell', muscleGroup: 'Brust', sets: 2, startWeight: 60 },
      { exerciseId: 'custom_1', name: 'Own Lift', muscleGroup: 'chest', sets: 1, startWeight: 15 },
      { exerciseId: 'ex_1', name: 'bench press barbell', muscleGroup: 'Brust', sets: 1 }
    ]), catalog)
    const [a, b, c] = start.workout.exercises
    expect(a.setDetails.map((s) => s.weight)).toEqual([60, 60])
    expect(b.setDetails.map((s) => s.weight)).toEqual([15])
    expect(c.setDetails.map((s) => s.weight)).toEqual([0])
  })
})
