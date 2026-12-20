// Deload-Workout (Absprache Jimmy 18.12.): bewusst leichte Einheit zur Erholung. Der Nutzer schaltet sie im Workout ein;
// die App rechnet die geplanten Sätze und Gewichte um. Die Regel ist von Jimmy anhand von vier Beispielen festgelegt
// (Test: utils/__tests__/deloadWorkout.test.js), nicht aus einer einzelnen Studie abgeleitet:
//   - Sätze: 60 % (aufgerundet), Wiederholungen bleiben gleich (5 -> 3, 4 -> 3, 3 -> 2, 2 -> 2, 1 -> 1)
//   - Gewicht: 82 % des Arbeitsgewichts, gerundet auf 5 kg ab 60 kg, darunter auf 2,5 kg (Kurzhanteln/Kettlebell: 2 kg)
//   - Körpergewichtsübungen mit Zusatzlast ("Weighted ..."): Zusatzlast halbiert, gerundet auf 2,5 kg
//   - Zusatzübungen (Isolation, siehe classifyExercise) entfallen
// Quellenlage und Einordnung: docs/BACKLOG.md (Deload). Der Hinweis im Workout nennt RPE 5-6, höchstens 7.
import { classifyExercise, incrementFor, isNoLoadExercise } from '@/utils/weightSuggestion'

export const DELOAD_SET_RATIO = 0.6
export const DELOAD_LOAD_RATIO = 0.82
export const DELOAD_ADDED_LOAD_RATIO = 0.5
// Ab diesem (neuen) Gewicht rechnet die App in 5-kg-Schritten (Scheiben), darunter in 2,5 kg.
export const DELOAD_COARSE_STEP_FROM_KG = 60

const SMALL_STEP_KG = 2.5

function lower(value) {
  return String(value || '').trim().toLowerCase()
}

/** Körpergewichtsübung mit Zusatzlast (z. B. Weighted Pull-Up): das eingetragene Gewicht ist die Zusatzlast. */
export function isAddedLoadExercise(info = {}) {
  if ([lower(info.equipment), lower(info.equipment_en)].some((eq) => eq === 'weighted' || eq === 'gewichtet')) return true
  return /^(weighted|gewichtet)\b/.test(lower(info.name_en)) || /^(weighted|gewichtet)\b/.test(lower(info.name))
}

function roundToNearest(value, step) {
  return Math.round(value / step + 1e-9) * step
}

function clean(value) {
  return Math.round(value * 100) / 100
}

/** Anzahl Arbeitssätze im Deload: 60 % aufgerundet, mindestens 1 (bei 0 bleibt 0). */
export function deloadSetCount(count) {
  const n = Math.floor(Number(count) || 0)
  if (n <= 0) return 0
  return Math.max(1, Math.ceil(n * DELOAD_SET_RATIO - 1e-9))
}

/**
 * Deload-Gewicht. addedLoad: Zusatzlast halbieren (2,5 kg); sonst 82 % mit 5-kg- bzw. 2,5-kg-Schritt.
 * smallStep: Kurzhanteln/Kettlebell (2-kg-Schritt statt 2,5/5 kg).
 */
export function deloadWeight(weight, { addedLoad = false, smallStep = 0 } = {}) {
  const w = Number(weight)
  if (!(w > 0)) return null
  if (addedLoad) return clean(roundToNearest(w * DELOAD_ADDED_LOAD_RATIO, SMALL_STEP_KG))
  const raw = w * DELOAD_LOAD_RATIO
  const step = smallStep > 0 ? smallStep : (raw >= DELOAD_COARSE_STEP_FROM_KG ? 5 : SMALL_STEP_KG)
  const rounded = roundToNearest(raw, step)
  return clean(rounded > 0 ? rounded : step)
}

function smallStepFor(info) {
  return incrementFor(info) === 2 ? 2 : 0
}

/**
 * Rechnet die Übungen eines Workouts in ein Deload um (reine Funktion, ändert die Eingabe nicht).
 * @param {Array} exercises Übungen mit setDetails
 * @param {(exercise:object, index:number)=>object} infoFor Katalog-Info je Übung (name, equipment, category, aiMetadata ...)
 * @returns {{ exercises: Array, removed: string[] }}
 */
export function buildDeloadExercises(exercises, infoFor = () => ({})) {
  const list = Array.isArray(exercises) ? exercises : []
  const keep = list.map((ex, index) => classifyExercise({ ...infoFor(ex, index), name: infoFor(ex, index)?.name || ex?.name }) !== 'isolation')
  // Nur Zusatzübungen im Workout: nichts entfernen (sonst bliebe ein leeres Workout).
  const removeAll = !keep.some(Boolean)
  const kept = []
  const removed = []
  list.forEach((ex, index) => {
    if (!removeAll && !keep[index]) {
      removed.push(ex?.name || '')
      return
    }
    const info = infoFor(ex, index) || {}
    const rows = Array.isArray(ex?.setDetails) ? ex.setDetails : []
    const working = rows.filter((row) => row && !row.isWarmup)
    const target = deloadSetCount(working.length)
    const noLoad = isNoLoadExercise(info) && !isAddedLoadExercise(info)
    const opts = { addedLoad: isAddedLoadExercise(info), smallStep: smallStepFor(info) }
    let seen = 0
    const nextRows = []
    for (const row of rows) {
      if (!row) continue
      if (!row.isWarmup) {
        seen += 1
        if (seen > target) continue
      }
      const next = { ...row }
      // Satz noch nicht abgehakt: Fortschritt eines früheren Versuchs nicht übernehmen.
      delete next.done
      if (!noLoad) next.weight = Number(row.weight) > 0 ? deloadWeight(row.weight, opts) : row.weight
      nextRows.push(next)
    }
    const firstWorking = nextRows.find((row) => !row.isWarmup)
    kept.push({
      ...ex,
      setDetails: nextRows,
      sets: nextRows.filter((row) => !row.isWarmup).length || ex?.sets,
      ...(firstWorking && !noLoad && Number(firstWorking.weight) > 0 ? { weight: firstWorking.weight } : {})
    })
  })
  return { exercises: kept, removed }
}
