import { sanitizeWorkoutGoal } from './workoutGoal'
import { sanitizePlanRef } from './trainingPlan'

const VALID_WORKOUT_TYPES = new Set(['push', 'pull', 'legs', 'fullbody'])

export const QUICK_PREFILL_KEY = 'quick_workout_prefill'
export const DETAIL_DRAFT_KEY = 'workout_detail_draft'

/**
 * Returns a user-scoped sessionStorage key for the workout detail draft.
 * Using a UID-suffix prevents cross-user draft leakage on shared devices or
 * after account switches. Falls back to the legacy key when uid is unknown.
 */
export function getDetailDraftKey(uid) {
  const cleanUid = String(uid || '').trim()
  return cleanUid ? `workout_detail_draft_${cleanUid}` : DETAIL_DRAFT_KEY
}

export function normalizeBuilderWorkoutType(value) {
  const normalized = String(value || '').trim().toLowerCase()
  return VALID_WORKOUT_TYPES.has(normalized) ? normalized : 'push'
}

export function buildWorkoutBuilderRoute(type, options = {}) {
  const query = {
    type: normalizeBuilderWorkoutType(type)
  }

  if (options.quick === true) {
    query.quick = '1'
  }
  if (options.favoriteStart === true) {
    query.favoriteStart = '1'
  }
  if (options.favoriteAdjust === true) {
    query.favoriteAdjust = '1'
  }
  // Ziel des neuen Workouts (im Dashboard abgefragt) bis zur Erstellung im Builder durchreichen.
  const goal = sanitizeWorkoutGoal(options.goal)
  if (goal) {
    query.goal = goal
  }
  // Deload-Favorit: das Workout startet direkt als Deload (Sätze und Gewichte sind im Favoriten schon umgerechnet).
  if (options.deload === true) {
    query.deload = '1'
  }
  // Trainingsplan, aus dem das Workout gestartet wird (Plan und Tag) - wird am Workout gespeichert.
  const planId = sanitizePlanRef(options.planId)
  const planDayId = sanitizePlanRef(options.planDayId)
  if (planId && planDayId) {
    query.planId = planId
    query.planDayId = planDayId
  }

  return {
    name: 'workout-builder',
    query
  }
}

export function saveWorkoutBuilderPrefill(prefill) {
  try {
    sessionStorage.setItem(QUICK_PREFILL_KEY, JSON.stringify(prefill || {}))
    return true
  } catch {
    return false
  }
}

export function consumeWorkoutBuilderPrefill() {
  try {
    const raw = sessionStorage.getItem(QUICK_PREFILL_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    sessionStorage.removeItem(QUICK_PREFILL_KEY)
    return parsed
  } catch {
    return null
  }
}

export function readWorkoutBuilderRouteState(routeQuery = {}) {
  return {
    type: normalizeBuilderWorkoutType(routeQuery?.type),
    quick: String(routeQuery?.quick || '') === '1',
    favoriteStart: String(routeQuery?.favoriteStart || '') === '1',
    favoriteAdjust: String(routeQuery?.favoriteAdjust || '') === '1',
    goal: sanitizeWorkoutGoal(routeQuery?.goal),
    deload: String(routeQuery?.deload || '') === '1',
    planId: sanitizePlanRef(routeQuery?.planId),
    planDayId: sanitizePlanRef(routeQuery?.planDayId)
  }
}