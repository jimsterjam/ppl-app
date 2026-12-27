// Erkennt beim Speichern, ob ein normales Workout vermutlich ein Deload war (Absprache Jimmy 21.12.: erkennen und NACHFRAGEN,
// nie automatisch markieren). Die Schwellen sind Ableitungen aus den Expertenangaben (Volumen −30 bis 50 %, Last etwa −10 %,
// Bell et al. 2022/2023), keine Studienwerte.
import { findLastSessionExercise } from '@/utils/lastSessionLookup'

export const DELOAD_DETECT_VOLUME_DROP = 0.3
export const DELOAD_DETECT_TOP_WEIGHT_DROP = 0.1
export const DELOAD_DETECT_MIN_EXERCISES = 2

function workingSets(exercise) {
  const rows = Array.isArray(exercise?.setDetails) ? exercise.setDetails : []
  return rows.filter((set) => set && !set.isWarmup && set.done !== false && ((Number(set.reps) || 0) > 0))
}

function stats(exercise) {
  const rows = workingSets(exercise)
  if (!rows.length) return null
  let volume = 0
  let top = 0
  for (const set of rows) {
    const weight = Number(set.weight) || 0
    volume += (Number(set.reps) || 0) * (weight > 0 ? weight : 1)
    if (weight > top) top = weight
  }
  return { volume, top }
}

/** Übung gilt als deutlich leichter: Volumen mindestens 30 % niedriger ODER schwerster Satz mindestens 10 % niedriger. */
export function isExerciseMuchLighter(current, previous) {
  const a = stats(current)
  const b = stats(previous)
  if (!a || !b || b.volume <= 0) return false
  if (a.volume <= b.volume * (1 - DELOAD_DETECT_VOLUME_DROP)) return true
  return b.top > 0 && a.top <= b.top * (1 - DELOAD_DETECT_TOP_WEIGHT_DROP)
}

/**
 * @param {object} workout laufendes Workout
 * @param {Array} history normale, abgeschlossene Einheiten (neueste zuerst, ohne Deload - prepareHistoryCandidates)
 * @returns {boolean} true, wenn bei mindestens zwei vergleichbaren Übungen die Mehrheit deutlich leichter ist
 */
export function looksLikeDeload(workout, history = []) {
  if (!workout || workout.deload === true) return false
  const exercises = Array.isArray(workout.exercises) ? workout.exercises : []
  let compared = 0
  let lighter = 0
  for (const exercise of exercises) {
    if (!stats(exercise)) continue
    const previous = findLastSessionExercise(exercise, history)
    if (!previous) continue
    compared += 1
    if (isExerciseMuchLighter(exercise, previous)) lighter += 1
  }
  return compared >= DELOAD_DETECT_MIN_EXERCISES && lighter > compared / 2
}
