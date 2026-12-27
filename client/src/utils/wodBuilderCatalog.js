// Katalog-Anbindung des Baukastens (Absprache Jimmy 20.12.): jede Übung der Übungsliste ist wählbar, nicht nur die der
// fertigen Workouts. Regeln (der Server rechnet gleich, Test wodBuilderCatalog.test.js):
//   Name       = name_en des Katalogs (englisch, wie überall)
//   Einheit    = Sekunden bei measureMode 'time', sonst Wiederholungen
//   Equipment  = Körpergewicht → 'none', Kettlebell/Kurzhantel/Langhantel/Seil wie bei den fertigen Workouts, alles
//                andere (Kabel, Geräte, Bänder …) → 'other'
// Hinweis: Client (Picker) und Server filtern den Katalog mit eigenen Schaltern (VITE_EXERCISE_CURATION_*, EXERCISE_CURATION_*);
// stehen sie unterschiedlich, kann der Picker Übungen zeigen, die der Server ablehnt (400). Standard: beide gleich (Test).
// Die 26 Übungen der fertigen Workouts behalten ihre festen Werte (data/wodBuilderExercises.js, haben Vorrang).
import rawCatalog from '@/data/default-exercises.json'
import { setBuilderCatalogResolver } from '@/data/wodBuilderExercises'

export function builderEquipmentOf(equipmentEn) {
  const s = String(equipmentEn || '').toLowerCase().trim()
  if (s === 'body weight') return 'none'
  if (s.includes('kettlebell')) return 'kettlebell'
  if (s.includes('dumbbell')) return 'dumbbell'
  if (s.includes('barbell')) return 'barbell'
  if (s === 'rope') return 'rope'
  return 'other'
}

let byId = null
const cache = new Map()

function catalogEntry(id) {
  if (!byId) byId = new Map((Array.isArray(rawCatalog) ? rawCatalog : []).map((e) => [String(e.id), e]))
  return byId.get(String(id)) || null
}

export function catalogBuilderExercise(id) {
  const key = String(id || '')
  if (cache.has(key)) return cache.get(key)
  const entry = catalogEntry(key)
  let result = null
  const name = entry && typeof entry.name_en === 'string' ? entry.name_en.trim() : ''
  if (name) {
    const seconds = entry.measureMode === 'time'
    result = Object.freeze({
      exerciseId: key,
      exercise: name,
      unit: seconds ? 'seconds' : 'reps',
      equipment: builderEquipmentOf(entry.equipment_en),
      start: seconds ? 30 : 10
    })
  }
  cache.set(key, result)
  return result
}

setBuilderCatalogResolver(catalogBuilderExercise)
