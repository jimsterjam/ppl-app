import { describe, it, expect } from 'vitest'
import { buildDeloadExercises, deloadSetCount, deloadWeight, isAddedLoadExercise } from '../deloadWorkout.js'

const sets = (count, weight, reps = 5) => Array.from({ length: count }, () => ({ reps, weight }))
const infoOf = (extra = {}) => ({ category: 'Legs', aiMetadata: { exerciseType: 'compound' }, equipment: 'Langhantel', ...extra })

// Vorgabe Jimmy 18.12. (Chat): genau diese vier Beispiele müssen herauskommen.
describe('Deload: die vier Beispiele von Jimmy', () => {
  const cases = [
    ['Squat', infoOf(), 100, 80],
    ['Bench Press', infoOf({ category: 'Push' }), 90, 75],
    ['Weighted Pull-Up', infoOf({ category: 'Pull', equipment: 'weighted' }), 30, 15],
    ['Overhead Press', infoOf({ category: 'Push' }), 45, 37.5]
  ]
  for (const [name, info, normal, deload] of cases) {
    it(`${name}: 5 x 5 @ ${normal} -> 3 x 5 @ ${deload}`, () => {
      const { exercises } = buildDeloadExercises([{ name, setDetails: sets(5, normal) }], () => ({ ...info, name }))
      const rows = exercises[0].setDetails
      expect(rows).toHaveLength(3)
      expect(rows.every((row) => row.reps === 5 && row.weight === deload)).toBe(true)
    })
  }
})

describe('deloadSetCount', () => {
  it('60 % aufgerundet, mindestens 1', () => {
    expect([5, 4, 3, 2, 1, 0].map(deloadSetCount)).toEqual([3, 3, 2, 2, 1, 0])
  })
})

describe('deloadWeight', () => {
  it('82 %, 5 kg ab 60 kg (neues Gewicht), darunter 2,5 kg', () => {
    expect(deloadWeight(100)).toBe(80)
    expect(deloadWeight(90)).toBe(75)
    expect(deloadWeight(45)).toBe(37.5)
    expect(deloadWeight(20)).toBe(17.5)
  })
  it('Gegenprobe: ohne Rundung auf 5 kg ergäbe 90 kg nur 72,5 kg', () => {
    expect(deloadWeight(90)).not.toBe(72.5)
  })
  it('Zusatzlast wird halbiert (2,5 kg)', () => {
    expect(deloadWeight(30, { addedLoad: true })).toBe(15)
    expect(deloadWeight(12.5, { addedLoad: true })).toBe(7.5)
  })
  it('Kurzhanteln: 2-kg-Schritt', () => {
    expect(deloadWeight(24, { smallStep: 2 })).toBe(20)
  })
  it('kein Gewicht -> null (nichts erfinden)', () => {
    expect(deloadWeight(0)).toBeNull()
    expect(deloadWeight('')).toBeNull()
    expect(deloadWeight(null)).toBeNull()
  })
})

describe('buildDeloadExercises', () => {
  it('lässt die Eingabe unverändert', () => {
    const input = [{ name: 'Squat', setDetails: sets(5, 100) }]
    buildDeloadExercises(input, () => infoOf())
    expect(input[0].setDetails).toHaveLength(5)
    expect(input[0].setDetails[0].weight).toBe(100)
  })

  it('Zusatzübungen (Isolation) entfallen, Grundübungen bleiben', () => {
    const exercises = [
      { name: 'Bench Press', setDetails: sets(5, 90) },
      { name: 'Biceps Curl', setDetails: sets(3, 20, 10) }
    ]
    const infoFor = (ex) => (ex.name === 'Biceps Curl'
      ? { name: ex.name, name_en: 'biceps curl', category: 'Pull', equipment: 'Kurzhanteln', aiMetadata: { exerciseType: 'isolation' } }
      : { name: ex.name, name_en: 'bench press', category: 'Push', equipment: 'Langhantel', aiMetadata: { exerciseType: 'compound' } })
    const result = buildDeloadExercises(exercises, infoFor)
    expect(result.exercises.map((ex) => ex.name)).toEqual(['Bench Press'])
    expect(result.removed).toEqual(['Biceps Curl'])
  })

  it('Gegenprobe: nur Zusatzübungen im Workout -> nichts wird entfernt', () => {
    const exercises = [{ name: 'Biceps Curl', setDetails: sets(3, 20, 10) }]
    const result = buildDeloadExercises(exercises, () => ({ name: 'Biceps Curl', name_en: 'biceps curl', category: 'Pull', equipment: 'Kurzhanteln', aiMetadata: { exerciseType: 'isolation' } }))
    expect(result.exercises).toHaveLength(1)
    expect(result.removed).toEqual([])
  })

  it('Aufwärmsätze bleiben, nur Arbeitssätze werden weniger; Häkchen werden zurückgesetzt', () => {
    const rows = [{ reps: 5, weight: 40, isWarmup: true }, ...sets(5, 100).map((row) => ({ ...row, done: true }))]
    const { exercises } = buildDeloadExercises([{ name: 'Squat', setDetails: rows }], () => infoOf())
    const out = exercises[0].setDetails
    expect(out.filter((row) => row.isWarmup)).toHaveLength(1)
    expect(out.filter((row) => !row.isWarmup)).toHaveLength(3)
    expect(out.some((row) => 'done' in row)).toBe(false)
  })

  it('Körpergewichtsübung ohne Zusatzlast: nur weniger Sätze, Gewicht bleibt', () => {
    const rows = sets(4, 0, 12).map((row) => ({ ...row, weight: null }))
    const { exercises } = buildDeloadExercises([{ name: 'Push-Up', setDetails: rows }], () => ({ name: 'Push-Up', category: 'Push', equipment: 'Körpergewicht', aiMetadata: { exerciseType: 'compound' } }))
    expect(exercises[0].setDetails).toHaveLength(3)
    expect(exercises[0].setDetails.every((row) => row.weight == null)).toBe(true)
  })

  it('leere Gewichte werden nicht erfunden', () => {
    const rows = sets(5, null)
    const { exercises } = buildDeloadExercises([{ name: 'Squat', setDetails: rows }], () => infoOf())
    expect(exercises[0].setDetails.every((row) => row.weight == null)).toBe(true)
  })
})

describe('isAddedLoadExercise', () => {
  it('erkennt Weighted-Übungen, nicht normale', () => {
    expect(isAddedLoadExercise({ equipment: 'weighted' })).toBe(true)
    expect(isAddedLoadExercise({ name: 'Weighted Pull-Up' })).toBe(true)
    expect(isAddedLoadExercise({ name: 'Pull-Up', equipment: 'Körpergewicht' })).toBe(false)
    expect(isAddedLoadExercise({ name: 'Bench Press', equipment: 'Langhantel' })).toBe(false)
  })
})
