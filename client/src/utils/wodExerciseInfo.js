// Übungsinfos für die Tages-Workouts: Bild, Animation und Erklärung kommen wie in der Übungsliste aus dem Katalog
// (default-exercises.json). Die deutschen Ausführungs-Schritte stehen in der Du-Form in data/wodExerciseTexts.js
// (der Katalog hat sie nur als "Sie"). Rein rechnerisch, ohne Oberfläche.
import { getWodExerciseTextDe } from '@/data/wodExerciseTexts'
import { resolveServerMediaUrl } from '@/api/http'

/** "ex_1160", 1160, "1160" -> "1160" (Zahlen auf 4 Stellen) */
export function normalizeCatalogId(value) {
  const text = String(value ?? '').trim().replace(/^ex_/, '')
  return /^\d+$/.test(text) ? text.padStart(4, '0') : text
}

/** Eintrag zur Katalog-ID aus der geladenen Übungsliste. */
export function findCatalogExercise(catalog, exerciseId) {
  const wanted = normalizeCatalogId(exerciseId)
  if (!wanted || !Array.isArray(catalog)) return null
  return catalog.find((ex) => [ex?._id, ex?.id, ex?.exerciseId].some((v) => v != null && normalizeCatalogId(v) === wanted)) || null
}

const isGif = (url) => /\.gif($|[?#])/i.test(url)

/** Vorschaubild wie in der Übungsliste (kein GIF, sonst das statische Bild). */
export function exerciseThumbUrl(ex) {
  if (!ex) return ''
  const imageUrl = typeof ex.imageUrl === 'string' ? resolveServerMediaUrl(ex.imageUrl) : ''
  const mediaUrl = typeof ex.mediaUrl === 'string' ? ex.mediaUrl : ''
  return ex.thumbnailStaticUrl || ex.thumbnailUrl || (isGif(imageUrl) ? '' : imageUrl) || (isGif(mediaUrl) ? '' : mediaUrl) || ''
}

/** Großes Standbild (Ersatz, wenn die Animation nicht lädt). */
export function exerciseLargeImageUrl(ex) {
  if (!ex) return ''
  const imageUrl = typeof ex.imageUrl === 'string' ? resolveServerMediaUrl(ex.imageUrl) : ''
  const mediaUrl = typeof ex.mediaUrl === 'string' ? ex.mediaUrl : ''
  return (isGif(imageUrl) ? '' : imageUrl) || ex.thumbnailStaticUrl || ex.thumbnailUrl || (isGif(mediaUrl) ? '' : mediaUrl) || ''
}

const toList = (value) => {
  if (Array.isArray(value)) return value.map((s) => String(s || '').trim()).filter(Boolean)
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

const isGerman = (locale) => String(locale || '').toLowerCase().startsWith('de')

/** Beschreibung: deutsch in der Du-Form, wo der Katalog „Sie“ hat (data/wodExerciseTexts.js), sonst wie in der Übungsliste. */
export function wodExerciseDescription(exercise, exerciseId, locale) {
  if (!exercise) return ''
  if (isGerman(locale)) return getWodExerciseTextDe(exerciseId)?.description || exercise.description || exercise.description_en || ''
  return exercise.description_en || exercise.description || ''
}

/** Ausführung in Schritten: deutsch nur aus der Du-Liste (nie die Sie-Fassung aus dem Katalog), englisch aus dem Katalog. */
export function wodExerciseSteps(exercise, exerciseId, locale) {
  if (isGerman(locale)) return getWodExerciseTextDe(exerciseId)?.steps || []
  return toList(exercise?.instructions_en || exercise?.instructions)
}
