// Dauer-Cardio (Ergometer, Laufband, Stepper, Laufen, Seilspringen) trägt die Messart "Zeit" (Jim 26.12.):
// Stoppuhr statt Wdh. + kg. Gegenprobe: Sprung-/Burpee-Übungen bleiben bei Wiederholungen.
import { describe, it, expect } from 'vitest'
import { loadDefaultExercises } from '@/utils/defaultExercisesLoader'
import { buildAddedExercise } from '@/utils/measureMode'

const TIMED = ['stationary bike walk', 'stationary bike run v. 3', 'walk elliptical cross trainer', 'walking on incline treadmill', 'walking on stepmill', 'ski ergometer', 'hands bike', 'cycle cross trainer', 'run', 'run (equipment)', 'short stride run', 'jump rope']
const REPS = ['burpee', 'jack burpee', 'mountain climber', 'star jump (male)', 'skater hops']

describe('Katalog: Messart "Zeit" für Dauer-Cardio', () => {
  it('Cardio-Geräte und Laufen haben measureMode "time"', async () => {
    const byName = new Map((await loadDefaultExercises()).map((e) => [e.name_en, e]))
    for (const name of TIMED) {
      expect(byName.get(name), name).toBeTruthy()
      expect(byName.get(name).measureMode, name).toBe('time')
    }
  })

  it('Gegenprobe: Burpees und Sprünge bleiben bei Wdh. + kg', async () => {
    const byName = new Map((await loadDefaultExercises()).map((e) => [e.name_en, e]))
    for (const name of REPS) {
      const entry = byName.get(name)
      expect(entry, name).toBeTruthy()
      expect(entry.measureMode, name).toBeUndefined()
    }
  })

  it('im Workout hinzugefügt: Zeit statt Wdh. + kg', async () => {
    const entry = (await loadDefaultExercises()).find((e) => e.name_en === 'stationary bike walk')
    const ex = buildAddedExercise(entry, { exerciseId: entry._id, name: entry.name_en })
    expect(ex.measureMode).toBe('time')
    expect(ex.setDetails[0]).toEqual({ reps: null, weight: null, durationSeconds: null })
  })
})
