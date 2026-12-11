// Wer sieht "Your Workout of the Day" und was darf er davon benutzen? (Absprachen 07.12. und 10.12.)
//   'enabled' – Zeile sichtbar und klickbar
//   'hidden'  – gar nicht sichtbar
// Umfang (nur bei 'enabled'): volles Konto (Admin oder Pro) = alle Workouts; sonst nur die freien (FREE_WOD_IDS in
// data/wods.js). Gesperrte Workouts erscheinen nur mit Titel in der Liste, ohne Übungen und Ablauf.
// Der Server prüft den Umfang zusätzlich (routes/wodLogs.js); dies ist nur die Anzeige.
import { isAdminUid } from '@/config/admin'
import { WOD_ACCESS_MODE } from '@/config/features'
import { FREE_WODS, WODS, isFreeWod } from '@/data/wods'

/**
 * @param {{ uid?: string, isPremium?: boolean, mode?: 'admin'|'freemium' }} input
 * @returns {'enabled'|'hidden'}
 */
export function wodAccessState({ uid = '', isPremium = false, mode = WOD_ACCESS_MODE } = {}) {
  if (mode === 'freemium') return uid ? 'enabled' : 'hidden'
  return isAdminUid(uid) ? 'enabled' : 'hidden'
}

/** Alle Workouts nutzbar? Admin oder Pro; alle anderen nur die freien. */
export function wodFullAccess({ uid = '', isPremium = false } = {}) {
  return Boolean(uid) && (isAdminUid(uid) || Boolean(isPremium))
}

/** Darf dieses Konto dieses Workout starten? (frei, oder voller Zugang) */
export function canUseWod(wodId, access = {}) {
  return isFreeWod(wodId) || wodFullAccess(access)
}

/** Workouts, aus denen der Tagesvorschlag gewählt wird: alle bei vollem Zugang, sonst nur die freien. */
export function wodSuggestionList(access = {}) {
  return wodFullAccess(access) ? WODS : FREE_WODS
}

/** Einträge nur für freigeschaltete Konten weitergeben (z. B. für Wochenstreifen und Stats); sonst nichts anzeigen. */
export function wodLogsForAccess(state, logs) {
  return state === 'enabled' && Array.isArray(logs) ? logs : []
}
