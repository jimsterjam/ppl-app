// Hinweise im Baukasten "Eigenes Workout" (Absprache 19.12.): feste Regeln statt KI, nur Empfehlungen, sie blockieren nie.
// Alle Grenzen stammen aus den fertigen Workouts (keine erfundenen Zahlen): Was dort am meisten vorkommt, gilt als
// „üblich“; deutlich darüber (mehr als das 1,5-Fache) kommt ein Hinweis. Rein rechnerisch, ohne Vue und Speicher.
import { WODS } from '@/data/wods'
import { builderExerciseById } from '@/data/wodBuilderExercises'
import '@/utils/wodBuilderCatalog'

export const HIGH_FACTOR = 1.5

const repsOf = (mv) => (Number.isFinite(mv?.reps) ? mv.reps : 0)

// Höchste Wiederholungszahl je Übung in einer EMOM-Minute der fertigen Workouts
const emomMaxByExercise = new Map()
// Höchste Wiederholungssumme einer Runde der fertigen AMRAP bzw. Auf-Zeit-Workouts (ohne Leiter)
const roundMaxByFormat = { amrap: 0, forTime: 0 }
for (const wod of WODS) {
  if (wod.format === 'emom') {
    for (const slot of wod.minutes) {
      for (const mv of slot) emomMaxByExercise.set(mv.exerciseId, Math.max(emomMaxByExercise.get(mv.exerciseId) || 0, repsOf(mv)))
    }
  } else if ((wod.format === 'amrap' || wod.format === 'forTime') && !wod.ladder) {
    const total = wod.movements.reduce((sum, mv) => sum + repsOf(mv), 0)
    roundMaxByFormat[wod.format] = Math.max(roundMaxByFormat[wod.format], total)
  }
}
export const emomMaxReps = (exerciseId) => emomMaxByExercise.get(exerciseId) || 0
export const roundMaxReps = (format) => roundMaxByFormat[format] || 0

/**
 * Hinweise zu einem Entwurf.
 * @returns {Array<{ type: 'warn'|'info', key: string, params: object }>}
 *   key: emomHigh (Min, Übung, Wdh, Höchstwert), emomSlots (mehr Aufgaben als Minuten), roundHigh (Summe, Höchstwert), equipment (Liste)
 */
export function wodBuilderHints(draft) {
  const hints = []
  if (!draft) return hints
  const all = draft.format === 'emom' ? (draft.minutes || []).flat() : (draft.movements || [])

  if (draft.format === 'emom') {
    ;(draft.minutes || []).forEach((slot, index) => {
      for (const mv of slot) {
        const max = emomMaxReps(mv.exerciseId)
        if (max && repsOf(mv) > max * HIGH_FACTOR) hints.push({ type: 'warn', key: 'emomHigh', params: { n: index + 1, exercise: mv.exercise, reps: repsOf(mv), max } })
      }
    })
    const slots = (draft.minutes || []).length
    if (slots > draft.durationMin) hints.push({ type: 'warn', key: 'emomSlots', params: { slots, minutes: draft.durationMin } })
  } else if (draft.format === 'amrap' || draft.format === 'forTime') {
    const total = (draft.movements || []).reduce((sum, mv) => sum + repsOf(mv), 0)
    const max = roundMaxReps(draft.format)
    if (max && total > max * HIGH_FACTOR) hints.push({ type: 'warn', key: 'roundHigh', params: { total, max } })
  }

  const gear = []
  for (const mv of all) {
    const ex = builderExerciseById(mv.exerciseId)
    if (ex && ex.equipment !== 'none' && !gear.includes(ex.equipment)) gear.push(ex.equipment)
  }
  if (gear.length) hints.push({ type: 'info', key: 'equipment', params: { list: gear } })
  return hints
}
