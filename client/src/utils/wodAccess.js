// Wer sieht "Your Workout of the Day" und wer darf es benutzen? (Absprache 07.12.)
//   'enabled' – Zeile sichtbar und klickbar
//   'locked'  – Zeile sichtbar, ausgegraut, ohne Funktion ("Pro-Funktion")
//   'hidden'  – gar nicht sichtbar
// Der Server prüft den Zugang zusätzlich (nur ADMIN_UIDS); dies ist nur die Sichtbarkeit.
import { isAdminUid } from '@/config/admin'
import { WOD_ACCESS_MODE } from '@/config/features'

/**
 * @param {{ uid?: string, isPremium?: boolean, mode?: 'admin'|'premium' }} input
 * @returns {'enabled'|'locked'|'hidden'}
 */
export function wodAccessState({ uid = '', isPremium = false, mode = WOD_ACCESS_MODE } = {}) {
  if (mode === 'premium') return isPremium ? 'enabled' : 'locked'
  return isAdminUid(uid) ? 'enabled' : 'hidden'
}

/** Einträge nur für freigeschaltete Konten weitergeben (z. B. für Wochenstreifen und Stats); sonst nichts anzeigen. */
export function wodLogsForAccess(state, logs) {
  return state === 'enabled' && Array.isArray(logs) ? logs : []
}
