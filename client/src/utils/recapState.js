// Rückblick-Diashow: welcher Rückblick wird angeboten, wann erscheint das "!" (reine Regeln, ohne Vue, testbar).
//
// Zustand je Zeitpunkt (3/6/12 Monate), gespeichert je Konto:
//   fehlt      = noch nie angeboten  -> Overlay beim nächsten Betreten des Dashboards
//   'pending'  = Overlay war da, "Später" oder nicht angesehen -> kleines "!" im Dashboard
//   'done'     = angesehen (oder durch einen neueren Rückblick überholt) -> kein Hinweis mehr
import { RECAP_MONTHS } from '@/config/recap'

const VALID = new Set(['pending', 'done'])

export function parseRecapState(raw) {
  try {
    const parsed = JSON.parse(raw || '{}')
    const state = {}
    for (const months of RECAP_MONTHS) {
      const value = parsed?.[months]
      if (VALID.has(value)) state[months] = value
    }
    return state
  } catch {
    return {}
  }
}

export function serializeRecapState(state) {
  return JSON.stringify(parseRecapState(JSON.stringify(state || {})))
}

const newestFirst = (recaps) => [...(Array.isArray(recaps) ? recaps : [])].sort((a, b) => b.months - a.months)

/** Der Rückblick fürs Overlay: der neueste, der noch nie angeboten wurde. null = nichts anzubieten. */
export function offerTarget(recaps, state) {
  return newestFirst(recaps).find((recap) => !state?.[recap.months]) || null
}

/** Der Rückblick hinter dem "!": der neueste mit Zustand 'pending'. null = kein "!". */
export function pendingTarget(recaps, state) {
  return newestFirst(recaps).find((recap) => state?.[recap.months] === 'pending') || null
}

/**
 * Overlay wird angeboten: dieser Rückblick wird 'pending', ältere, noch nie angebotene gelten als erledigt
 * (sie bleiben in der Statistik abrufbar, aber das Dashboard drängt nicht mit mehreren Hinweisen).
 */
export function markOffered(state, recaps, months) {
  const next = { ...state }
  for (const recap of recaps || []) {
    if (recap.months < months && !next[recap.months]) next[recap.months] = 'done'
  }
  if (next[months] !== 'done') next[months] = 'pending'
  return next
}

export function markDone(state, months) {
  return { ...state, [months]: 'done' }
}

/** Darf das Overlay jetzt von selbst erscheinen? Nie mitten im Workout, nie über der Neuerungen-Seite, nur mit Pro. */
export function overlayAllowed({ premium, loaded, whatsNewOpen, hasDraft, onDashboard }) {
  return !!(premium && loaded && onDashboard && !whatsNewOpen && !hasDraft)
}

/** Folien eines Rückblicks. Eine Folie ohne Daten entfällt (keine leeren Folien). */
export function buildSlides(recap) {
  if (!recap) return []
  const slides = ['start', 'workouts']
  if (recap.improvement) slides.push('improvement')
  slides.push('closing')
  return slides
}

/** Punkte der Kurve als SVG-Polyline ("x,y x,y"). Gleichbleibendes Gewicht ergibt eine Linie in der Mitte. */
export function chartPoints(points, { width = 300, height = 80, pad = 6 } = {}) {
  const list = Array.isArray(points) ? points : []
  if (list.length < 2) return ''
  const weeks = list.map((p) => p.week)
  const kgs = list.map((p) => p.kg)
  const minW = Math.min(...weeks)
  const maxW = Math.max(...weeks)
  const minK = Math.min(...kgs)
  const maxK = Math.max(...kgs)
  const spanW = maxW - minW || 1
  const spanK = maxK - minK
  return list
    .map((p) => {
      const x = pad + ((p.week - minW) / spanW) * (width - pad * 2)
      const y = spanK === 0 ? height / 2 : height - pad - ((p.kg - minK) / spanK) * (height - pad * 2)
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`
    })
    .join(' ')
}
