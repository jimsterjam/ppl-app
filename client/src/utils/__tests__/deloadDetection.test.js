import { describe, it, expect } from 'vitest'
import { looksLikeDeload, isExerciseMuchLighter } from '../deloadDetection.js'

const ex = (name, sets) => ({ exerciseId: name, name, setDetails: sets.map(([reps, weight]) => ({ reps, weight, done: true })) })
const hist = [{ completed: true, exercises: [ex('Squat', [[5, 100], [5, 100], [5, 100], [5, 100], [5, 100]]), ex('Bench', [[5, 90], [5, 90], [5, 90]])] }]

describe('looksLikeDeload', () => {
  it('erkennt Jims Beispiel (3×5 mit 80 statt 5×5 mit 100, Bench 75 statt 90)', () => {
    const w = { exercises: [ex('Squat', [[5, 80], [5, 80], [5, 80]]), ex('Bench', [[5, 75], [5, 75]])] }
    expect(looksLikeDeload(w, hist)).toBe(true)
  })
  it('Gegenprobe: gleiches Workout wie zuvor ist kein Deload', () => {
    expect(looksLikeDeload({ exercises: hist[0].exercises }, hist)).toBe(false)
  })
  it('Gegenprobe: nur eine leichtere Übung von zweien reicht nicht', () => {
    const w = { exercises: [ex('Squat', [[5, 80], [5, 80], [5, 80]]), ex('Bench', [[5, 90], [5, 90], [5, 90]])] }
    expect(looksLikeDeload(w, hist)).toBe(false)
  })
  it('Gegenprobe: nur eine vergleichbare Übung fragt nie', () => {
    expect(looksLikeDeload({ exercises: [ex('Squat', [[5, 60]])] }, hist)).toBe(false)
  })
  it('Gegenprobe: ohne Historie oder schon als Deload markiert: nein', () => {
    const w = { exercises: [ex('Squat', [[5, 60]]), ex('Bench', [[5, 40]])] }
    expect(looksLikeDeload(w, [])).toBe(false)
    expect(looksLikeDeload({ ...w, deload: true }, hist)).toBe(false)
  })
  it('Gegenprobe: nicht abgehakte Sätze und Aufwärmsätze zählen nicht', () => {
    const w = { exercises: [{ ...ex('Squat', [[5, 60]]), setDetails: [{ reps: 5, weight: 60, done: false }] }, ex('Bench', [[5, 40]])] }
    expect(looksLikeDeload(w, hist)).toBe(false)
  })
  it('Grenzen: genau 30 % Volumen bzw. 10 % Gewicht zählen, knapp darüber nicht', () => {
    const prev = ex('A', [[10, 100]])
    expect(isExerciseMuchLighter(ex('A', [[7, 100]]), prev)).toBe(true)
    expect(isExerciseMuchLighter(ex('A', [[8, 100]]), prev)).toBe(false)
    expect(isExerciseMuchLighter(ex('A', [[10, 90]]), prev)).toBe(true)
    expect(isExerciseMuchLighter(ex('A', [[10, 91]]), prev)).toBe(false)
  })
})
