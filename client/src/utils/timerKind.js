import { readPref, writePref } from '@/utils/userScopedStorage'

// Art des Satz-Timers bei Zeit-Übungen (Absprache Jimmy 25.12.), je Übung und Konto gemerkt:
//   'hold' - Haltezeit: Countdown mit 10-Sek.-Vorlauf, der Satz endet von selbst (z. B. Plank)
//   'up'   - Stoppuhr zählt hoch, ohne Ziel; du stoppst selbst (z. B. Stationary Bike)
//   'down' - Stoppuhr zählt von einer vorgegebenen Zeit herunter, danach läuft sie als Zusatzzeit weiter
// Standard: Cardio-Übungen 'up', alles andere 'hold' (wie bisher). Nur die Wahl wird gespeichert, keine Server-Daten.
export const TIMER_KINDS = Object.freeze(['hold', 'up', 'down'])
export const TIMER_KIND_PREF = 'focus_timer_kind_v1'
export const STOPWATCH_DEFAULT_TARGET_SECONDS = 20 * 60
export const STOPWATCH_MAX_TARGET_SECONDS = 60 * 60

export const isStopwatchKind = (kind) => kind === 'up' || kind === 'down'

export function timerKindKey(exercise) {
  const id = String(exercise?.exerciseId || exercise?._id || '').trim()
  if (id) return `id:${id}`
  return `name:${String(exercise?.name || '').trim().toLowerCase()}`
}

// Cardio erkennen auch bei Übungen, die nur Kategorie oder englische Muskelgruppe tragen (Pläne, Favoriten, Altdaten).
const isCardio = (exercise) => ['muscleGroup', 'category', 'muscleGroup_en'].some((key) => {
  const v = String(exercise?.[key] || '').trim().toLowerCase()
  return v === 'cardio' || v === 'cardiovascular system'
})

/** Cardio mit Messart Zeit (Ergometer, Laufband ...): nur Stoppuhr, "Halten" und Wdh./kg ergeben dort keinen Sinn (Jim 26.12.). */
export const isStopwatchOnlyExercise = (exercise) => isCardio(exercise) && exercise?.measureMode === 'time'

export function availableTimerKinds(exercise) {
  return isStopwatchOnlyExercise(exercise) ? ['up', 'down'] : [...TIMER_KINDS]
}

export function defaultTimerKind(exercise) {
  return isCardio(exercise) ? 'up' : 'hold'
}

function readMap() {
  try {
    const parsed = JSON.parse(readPref(TIMER_KIND_PREF) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function getTimerKind(exercise) {
  const saved = readMap()[timerKindKey(exercise)]
  return availableTimerKinds(exercise).includes(saved) ? saved : defaultTimerKind(exercise)
}

export function setTimerKind(exercise, kind) {
  if (!availableTimerKinds(exercise).includes(kind)) return
  const map = readMap()
  map[timerKindKey(exercise)] = kind
  // Begrenzen, damit der Speicher nicht unbegrenzt wächst (neueste Einträge bleiben).
  const keys = Object.keys(map)
  if (keys.length > 200) delete map[keys[0]]
  writePref(TIMER_KIND_PREF, JSON.stringify(map))
}

/** Zielzeit beim Herunterzählen: gespeicherte Satzzeit, sonst 20 Min. (die Haltezeit-Vorgabe von 60 s passt nicht). */
export function stopwatchTargetSeconds(row) {
  const sec = Math.round(Number(row?.durationSeconds))
  return Number.isFinite(sec) && sec >= 60 ? Math.min(STOPWATCH_MAX_TARGET_SECONDS, sec) : STOPWATCH_DEFAULT_TARGET_SECONDS
}
