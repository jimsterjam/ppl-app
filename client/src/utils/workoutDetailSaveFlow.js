import { sanitizeWorkoutGoal } from './workoutGoal'
import { buildWorkoutNotesSummary } from './workoutNotes'
import { sanitizeExerciseTrainingType } from './weightSuggestion'
import { sanitizeCustomRest } from './restTimerRules'
import { sanitizeWarmup } from './warmupPlan'
import { markOpenSetsNotDone } from './saveReview'
import { measureModeField } from './measureMode'
import { sanitizePlanRef } from './trainingPlan'
import { sanitizeWorkoutOrigin } from './favoriteAsk'
import { isInheritedNote } from './exerciseNoteSync'

export function getExercisesMissingNotes(exercises = [], getNote) {
  const missing = []
  ;(Array.isArray(exercises) ? exercises : []).forEach((ex, idx) => {
    const hasLoggedSets = Array.isArray(ex?.setDetails) && ex.setDetails.length > 0
    if (!hasLoggedSets) return
    const note = typeof getNote === 'function' ? getNote(idx) : ''
    if (!String(note || '').trim()) {
      missing.push(ex?.name || `Übung ${idx + 1}`)
    }
  })
  return missing
}

export function resolveFinalDurationMinutes({ workout, sessionStopwatchStore }) {
  const timerElapsedSeconds = Math.max(0, Math.round((Number(sessionStopwatchStore?.elapsedMs) || 0) / 1000))
  const timerDurationMinutes = timerElapsedSeconds > 0 ? Math.max(1, Math.round(timerElapsedSeconds / 60)) : 0
  const existingDuration = Number(workout?.duration) || 0
  return timerDurationMinutes > 0 ? timerDurationMinutes : existingDuration
}

// Nur im Entwurf gebrauchte Felder an Sätzen (z. B. erledigter Aufwärmsatz in der Großansicht) gehören nicht
// ins gespeicherte Workout.
export function stripDraftFlags(setDetails) {
  return (Array.isArray(setDetails) ? setDetails : []).map((row) => {
    if (!row || typeof row !== 'object' || !('warmupHandled' in row)) return row
    const { warmupHandled: _warmupHandled, ...rest } = row
    return rest
  })
}

export function normalizeWorkoutForSave({ workout, exerciseNotes, sessionStopwatchStore, userId, trackingActive = false, keepInheritedNotes = false }) {
  const w = workout || {}
  const exercises = (w.exercises || []).map((ex, idx) => {
    const firstWorkingSet = (ex.setDetails || []).find(s => !s.isWarmup)
    return {
      exerciseId: ex.exerciseId,
      name: ex.name,
      muscleGroup: ex.muscleGroup,
      reps: firstWorkingSet?.reps ?? ex.reps ?? 10,
      weight: firstWorkingSet?.weight ?? ex.weight ?? 0,
      // Laufendes Workout: nicht abgehakte Arbeitssätze werden als "nicht gemacht" (done:false) gespeichert.
      setDetails: stripDraftFlags(trackingActive ? markOpenSetsNotDone(ex.setDetails) : (ex.setDetails || [])),
      ...measureModeField(ex.measureMode),
      // Eigene Trainingsart der Übung (siehe weightSuggestion.js resolveExerciseGoal) - nur wenn gewählt.
      ...(sanitizeExerciseTrainingType(ex.trainingType) ? { trainingType: ex.trainingType } : {}),
      // Übungswechsel (Monatsbericht): ursprüngliche Übung und Geltungsbereich - nur wenn getauscht wurde.
      ...(ex.replacedFrom ? { replacedFrom: ex.replacedFrom, ...(['today', 'plan'].includes(ex.replacedScope) ? { replacedScope: ex.replacedScope } : {}) } : {}),
      // Vom Nutzer gemerkte Pausendauer (Pausentimer) - nur wenn gesetzt.
      ...(sanitizeCustomRest(ex.restSeconds) ? { restSeconds: ex.restSeconds } : {}),
      // Notiz vom letzten Workout, vom Nutzer nicht angefasst: gehört nicht ins neue Workout (nur beim Favorit-Anpassen bleibt sie).
      note: !keepInheritedNotes && isInheritedNote(ex)
        ? ''
        : Array.isArray(exerciseNotes) && typeof exerciseNotes[idx] !== 'undefined'
          ? exerciseNotes[idx]
          : (typeof ex.note === 'string' ? ex.note : '')
    }
  })

  const normalized = {
    name: w.name,
    type: w.type,
    date: w.date,
    userId: userId || undefined,
    duration: resolveFinalDurationMinutes({ workout: w, sessionStopwatchStore }),
    completed: true,
    _isDraft: false,
    isDraft: false,
    exercises,
    // Optionales, pro Session erfasstes Körpergewicht (siehe WorkoutDetailView.vue). Null-
    // Annahmen-Prinzip: nur ein tatsächlich eingegebener Zahlenwert wird durchgereicht, sonst
    // null - niemals geschätzt oder aus anderen Feldern abgeleitet.
    athleteBodyweightKg: (typeof w.athleteBodyweightKg === 'number' && Number.isFinite(w.athleteBodyweightKg))
      ? w.athleteBodyweightKg
      : null,
    // Ziel des Workouts (beim Erstellen abgefragt, siehe utils/workoutGoal.js) - null bei alten
    // Workouts ohne Ziel.
    goal: sanitizeWorkoutGoal(w.goal),
    // Deload-Workout (vom Nutzer im Workout eingeschaltet, siehe utils/deloadWorkout.js) - nur ein echtes true zählt.
    deload: w.deload === true,
    // Trainingsplan, aus dem das Workout gestartet wurde (nur beide zusammen) - null bei Workouts ohne Plan.
    planId: sanitizePlanRef(w.planId) && sanitizePlanRef(w.planDayId) ? sanitizePlanRef(w.planId) : null,
    planDayId: sanitizePlanRef(w.planId) && sanitizePlanRef(w.planDayId) ? sanitizePlanRef(w.planDayId) : null,
    // Warm-up-Karte: je Schritt abgehakt oder nicht (siehe utils/warmupPlan.js) - null bei Workouts ohne Karte.
    warmup: sanitizeWarmup(w.warmup),
    // Herkunft (selbst zusammengestellt/generiert/Favorit/Plan, siehe utils/favoriteAsk.js) - null bei älteren Workouts.
    origin: sanitizeWorkoutOrigin(w.origin)
  }

  normalized.notes = buildWorkoutNotesSummary(normalized.exercises)
  return normalized
}
