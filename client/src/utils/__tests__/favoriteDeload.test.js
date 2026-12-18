import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../logger', () => ({
  logger: { debug: vi.fn(), warn: vi.fn(), info: vi.fn(), error: vi.fn() }
}))

import { saveFavoriteWorkout, updateFavoriteWorkout, getFavoritesByType, buildStartedFavoriteWorkout } from '../workoutFavorites.js'

const store = {}
vi.stubGlobal('localStorage', {
  getItem: (k) => store[k] ?? null,
  setItem: (k, v) => { store[k] = String(v) },
  removeItem: (k) => { delete store[k] }
})
beforeEach(() => { for (const k of Object.keys(store)) delete store[k] })

const workout = (extra = {}) => ({
  name: 'Push Deload', type: 'push', ...extra,
  exercises: [{ name: 'Bench Press', setDetails: [{ reps: 5, weight: 75 }, { reps: 5, weight: 75 }, { reps: 5, weight: 75 }] }]
})

describe('Deload-Favorit', () => {
  it('speichert die Markierung und die umgerechneten Sätze', () => {
    expect(saveFavoriteWorkout({ userId: 'u1', type: 'push', name: 'Push Deload', workout: workout({ deload: true }) }).success).toBe(true)
    const [favorite] = getFavoritesByType('u1', 'push')
    expect(favorite.workout.deload).toBe(true)
    expect(favorite.workout.exercises[0].setDetails).toHaveLength(3)
    expect(favorite.workout.exercises[0].setDetails[0].weight).toBe(75)
  })

  it('Gegenprobe: ein normaler Favorit ist kein Deload', () => {
    saveFavoriteWorkout({ userId: 'u1', type: 'push', name: 'Push', workout: workout({ deload: 'true' }) })
    expect(getFavoritesByType('u1', 'push')[0].workout.deload).toBe(false)
  })

  it('ein Update ohne Angabe löscht die Markierung nicht', () => {
    saveFavoriteWorkout({ userId: 'u1', type: 'push', name: 'Push Deload', workout: workout({ deload: true }) })
    const id = getFavoritesByType('u1', 'push')[0].id
    const { deload: _deload, ...withoutField } = workout()
    expect(updateFavoriteWorkout({ userId: 'u1', type: 'push', id, name: 'Push Deload', workout: withoutField }).success).toBe(true)
    expect(getFavoritesByType('u1', 'push')[0].workout.deload).toBe(true)
  })

  it('"Favorit aktualisieren" mit einem normalen Workout setzt die Markierung ausdrücklich zurück', () => {
    saveFavoriteWorkout({ userId: 'u1', type: 'push', name: 'Push Deload', workout: workout({ deload: true }) })
    const id = getFavoritesByType('u1', 'push')[0].id
    updateFavoriteWorkout({ userId: 'u1', type: 'push', id, name: 'Push Deload', workout: buildStartedFavoriteWorkout(workout({ deload: false })) })
    expect(getFavoritesByType('u1', 'push')[0].workout.deload).toBe(false)
  })

  it('buildStartedFavoriteWorkout übernimmt Deload nur bei echtem true', () => {
    expect(buildStartedFavoriteWorkout(workout({ deload: true })).deload).toBe(true)
    expect(buildStartedFavoriteWorkout(workout({ deload: 1 })).deload).toBe(false)
    expect(buildStartedFavoriteWorkout(workout()).deload).toBe(false)
  })
})
