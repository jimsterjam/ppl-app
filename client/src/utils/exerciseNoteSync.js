// Notizen und weitere Ansichtszustände je Übung liegen in der Workout-Ansicht als parallele Listen (nach Position). Wird eine
// Übung verschoben, müssen diese Listen mitwandern - sonst steht die Notiz plötzlich bei einer anderen Übung (und wird so gespeichert).

/** Verschiebt ein Element in `list` von `from` nach `to` (wie das Verschieben der Übung). Gibt false zurück, wenn nichts passiert. */
export function moveListItem(list, from, to) {
  if (!Array.isArray(list)) return false
  if (!Number.isInteger(from) || !Number.isInteger(to) || from === to) return false
  if (from < 0 || to < 0 || from >= list.length || to >= list.length) return false
  const [item] = list.splice(from, 1)
  list.splice(to, 0, item)
  return true
}

/**
 * Füllt parallele Listen auf die Länge der Übungsliste auf (neue Einträge = `fill`). Nötig nach „Übung hinzufügen“:
 * Sind die Listen kürzer als die Übungen, wandert beim Umsortieren (moveListItem lehnt Positionen außerhalb ab)
 * die Notiz nicht mit und steht danach bei einer anderen Übung.
 */
export function padParallelLists(lists, length, fills = []) {
  (Array.isArray(lists) ? lists : []).forEach((list, i) => {
    if (!Array.isArray(list)) return
    while (list.length < length) list.push(Array.isArray(fills) ? fills[i] : undefined)
  })
}

/** Wendet dieselbe Verschiebung auf mehrere parallele Listen an (Nicht-Listen werden übersprungen). */
export function moveParallelLists(lists, from, to) {
  for (const list of Array.isArray(lists) ? lists : []) moveListItem(list, from, to)
}

/**
 * Schreibt die Live-Notizen (Eingabefelder, nach Position) in die Übungen. Nötig, bevor `workout.value` neu zugewiesen wird:
 * Die Ansicht liest die Notizen dann neu aus den Übungen, und deren `note` ist sonst auf dem Stand des letzten Auto-Saves.
 * Ändert `exercises` direkt und gibt es zurück.
 */
export function syncNotesIntoExercises(exercises, notes) {
  const list = Array.isArray(exercises) ? exercises : []
  if (!Array.isArray(notes)) return list
  list.forEach((exercise, index) => {
    if (exercise && typeof notes[index] === 'string') exercise.note = notes[index]
  })
  return list
}

function identityOf(exercise) {
  const id = String(exercise?.exerciseId || exercise?._id || '').trim()
  return id || `name:${String(exercise?.name || '').trim().toLowerCase()}`
}

/**
 * Übernimmt in `target` (z. B. der wiederhergestellte Ursprungsstand) die aktuellen Notizen aus `source` - je Übung über
 * Kennung bzw. Name, nie über die Position. Übungen ohne Gegenstück behalten ihre Notiz.
 */
export function carryNotesByIdentity(target, source) {
  // Je Kennung eine Liste in Reihenfolge: kommt dieselbe Übung mehrfach vor, passt die n-te zur n-ten.
  const bySource = new Map()
  for (const exercise of Array.isArray(source) ? source : []) {
    if (!exercise || typeof exercise.note !== 'string') continue
    const key = identityOf(exercise)
    if (!bySource.has(key)) bySource.set(key, [])
    bySource.get(key).push(exercise.note)
  }
  return (Array.isArray(target) ? target : []).map((exercise) => {
    const list = exercise ? bySource.get(identityOf(exercise)) : null
    return list && list.length > 0 ? { ...exercise, note: list.shift() } : exercise
  })
}
