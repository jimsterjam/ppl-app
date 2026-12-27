// Eigene Workouts aus dem Baukasten (Pro): aus einer gespeicherten Definition ein Workout im Format von data/wods.js bauen,
// Entwürfe anlegen und prüfen. Rein rechnerisch, ohne Speicher und ohne Vue (testbar).
// Der Server prüft alles noch einmal (server/utils/wodCustom.js); dies ist die Vorab-Prüfung für die Anzeige.
import { WOD_AMOUNT_LIMITS, builderExerciseById } from '@/data/wodBuilderExercises'
import '@/utils/wodBuilderCatalog'

export const CUSTOM_WOD_ID = /^cwod_[A-Za-z0-9]{10,40}$/
export const isCustomWodId = (id) => typeof id === 'string' && CUSTOM_WOD_ID.test(id)

export const CUSTOM_LIMITS = Object.freeze({
  nameMax: 40,
  maxPerUser: 30,
  maxMovements: 8,
  maxTabataMovements: 6,
  maxEmomSlots: 10,
  minDurationMin: 1,
  maxDurationMin: 60,
  maxRounds: 20
})

export const CUSTOM_FORMATS = Object.freeze(['amrap', 'emom', 'forTime', 'tabata'])
const RESULT_TYPE = Object.freeze({ amrap: 'rounds', forTime: 'time', emom: 'none', tabata: 'none' })

/** Neue, zufällige ID eines eigenen Workouts ("cwod_" + 16 Zeichen). */
export function newCustomWodId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return `cwod_${Array.from(bytes, (b) => chars[b % chars.length]).join('')}`
}

/** Dauer eines Tabata: Blöcke à 8 × 30 s (4 Min), dazwischen 1 Min Pause (wie der Server rechnet). */
export const tabataDurationMin = (movementCount) => movementCount * 4 + (movementCount - 1)

/** Übung mit Startmenge aus der Baukasten-Liste; null bei unbekannter ID. */
export function newMovement(exerciseId, { withAmount = true } = {}) {
  const ex = builderExerciseById(exerciseId)
  if (!ex) return null
  const movement = { exerciseId: ex.exerciseId, exercise: ex.exercise }
  if (withAmount) movement[ex.unit] = ex.start
  return movement
}

/** Leerer Entwurf für ein Format (Vorgaben passend zu den fertigen Workouts). */
export function emptyDraft(format = 'amrap', wodId = newCustomWodId()) {
  const draft = { wodId, name: '', format, durationMin: 10, timeCapMin: 15, rounds: 3, movements: [], minutes: [] }
  if (format === 'emom') { draft.durationMin = 12; draft.minutes = [[newMovement('0549')], [newMovement('0662')], [newMovement('3533')]] }
  else if (format === 'tabata') draft.movements = [newMovement('1160', { withAmount: false }), newMovement('0514', { withAmount: false })]
  else draft.movements = [newMovement('1160'), newMovement('3533'), newMovement('0630')]
  return draft
}

/** Entwurf aus einer gespeicherten Definition (zum Bearbeiten). */
export function draftFromDefinition(def) {
  return JSON.parse(JSON.stringify({
    wodId: def.wodId, name: def.name, format: def.format,
    durationMin: def.durationMin ?? 10, timeCapMin: def.timeCapMin ?? 15, rounds: def.rounds ?? 3,
    movements: def.movements || [], minutes: def.minutes || []
  }))
}

/** Das, was an den Server geht: nur die Felder des Formats, Übungen nur mit ID und Menge (Namen setzt der Server). */
export function draftToPayload(draft) {
  const clean = (mv) => {
    const ex = builderExerciseById(mv.exerciseId)
    return ex ? { exerciseId: ex.exerciseId, [ex.unit]: mv[ex.unit] } : { exerciseId: mv.exerciseId }
  }
  const payload = { name: String(draft.name || '').trim().slice(0, CUSTOM_LIMITS.nameMax), format: draft.format }
  if (draft.format === 'amrap') { payload.durationMin = draft.durationMin; payload.movements = draft.movements.map(clean) }
  else if (draft.format === 'forTime') { payload.timeCapMin = draft.timeCapMin; payload.rounds = draft.rounds; payload.movements = draft.movements.map(clean) }
  else if (draft.format === 'emom') { payload.durationMin = draft.durationMin; payload.minutes = draft.minutes.map((slot) => slot.map(clean)) }
  else payload.movements = draft.movements.map((mv) => ({ exerciseId: mv.exerciseId }))
  return payload
}

function movementErrors(mv, list) {
  const ex = builderExerciseById(mv?.exerciseId)
  if (!ex) { list.push('exercise'); return }
  if (!ex.unit) return
  const { min, max } = WOD_AMOUNT_LIMITS[ex.unit]
  const n = mv[ex.unit]
  if (!Number.isInteger(n) || n < min || n > max) list.push('amount')
}

/** Fehlende oder ungültige Angaben des Entwurfs (leer = speicherbar). Schlüssel: name, exercises, duration, rounds, amount, exercise. */
export function draftProblems(draft) {
  const problems = []
  if (!String(draft?.name || '').trim()) problems.push('name')
  const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
  const { minDurationMin: lo, maxDurationMin: hi } = CUSTOM_LIMITS
  if (draft.format === 'amrap' || draft.format === 'emom') { if (!inRange(draft.durationMin, lo, hi)) problems.push('duration') }
  if (draft.format === 'forTime') {
    if (!inRange(draft.timeCapMin, lo, hi)) problems.push('duration')
    if (!inRange(draft.rounds, 1, CUSTOM_LIMITS.maxRounds)) problems.push('rounds')
  }
  if (draft.format === 'emom') {
    const slots = draft.minutes || []
    if (!slots.length || slots.length > CUSTOM_LIMITS.maxEmomSlots || slots.some((s) => !s.length)) problems.push('exercises')
    for (const slot of slots) for (const mv of slot) movementErrors(mv, problems)
  } else {
    const list = draft.movements || []
    const max = draft.format === 'tabata' ? CUSTOM_LIMITS.maxTabataMovements : CUSTOM_LIMITS.maxMovements
    if (!list.length || list.length > max) problems.push('exercises')
    if (draft.format !== 'tabata') for (const mv of list) movementErrors(mv, problems)
  }
  return [...new Set(problems)]
}

function equipmentOf(moves) {
  const set = new Set()
  for (const mv of moves) {
    const ex = builderExerciseById(mv.exerciseId)
    if (ex && ex.equipment !== 'none') set.add(ex.equipment)
  }
  return set.size ? [...set] : ['none']
}

/**
 * Gespeicherte Definition (Server) oder Entwurf → Workout im Format von data/wods.js. `custom: true` und `name` statt `key`
 * (Namen der fertigen Workouts kommen aus den Texten, der eigene vom Nutzer).
 */
export function buildCustomWod(def) {
  const resultType = RESULT_TYPE[def.format] || 'none'
  const wod = { id: def.wodId, key: '', custom: true, name: def.name, format: def.format, resultType }
  if (def.format === 'emom') {
    wod.durationMin = def.durationMin
    wod.minutes = def.minutes
    wod.equipment = equipmentOf(def.minutes.flat())
  } else {
    wod.movements = def.movements
    wod.equipment = equipmentOf(def.movements)
    if (def.format === 'amrap') wod.durationMin = def.durationMin
    if (def.format === 'forTime') { wod.timeCapMin = def.timeCapMin; wod.rounds = def.rounds }
    if (def.format === 'tabata') {
      wod.durationMin = tabataDurationMin(def.movements.length)
      wod.tabata = { workSec: 20, restSec: 10, rounds: 8, betweenBlocksSec: 60 }
    }
  }
  return wod
}
