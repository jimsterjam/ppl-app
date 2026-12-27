import { isAdminUid } from '@/config/admin'

/**
 * Soll die Neuerungen-Seite jetzt erscheinen? Reine Regel (testbar):
 *  - 'wait': noch nicht entscheidbar (nicht angemeldet, Status unklar, nicht auf dem Dashboard)
 *  - 'none': dieses Konto hat sie schon gesehen
 *  - 'mark': neues Konto mitten im Einführungsflow: gilt als gesehen, es bekommt die Neuerungen nicht obendrauf
 *  - 'show': anzeigen
 * Nie mitten im Workout oder Timer: nur auf dem Dashboard.
 */
export function whatsNewDecision({ authenticated, uid, statusReady, statusKnown = true, onboardingCompleted, seenId, currentId, routeName }) {
  if (!authenticated || !uid || !statusReady) return 'wait'
  if (seenId === currentId) return 'none'
  // „Nicht abgeschlossen“ zählt nur, wenn es wirklich bekannt ist (nicht der Standardwert nach einem Netzwerkfehler)
  if (!onboardingCompleted) return statusKnown ? 'mark' : 'wait'
  if (routeName !== 'dashboard') return 'wait'
  return 'show'
}

/** Pro-Werbung (Block auf der Neuerungen-Seite, Dashboard-Zeile): Kauf sichtbar und noch kein Pro. Admin-Konten sehen sie zum Testen immer (Jimmy 27.12.). */
export function proPromoVisible({ purchaseVisible, isPremium, uid }) {
  if (!purchaseVisible) return false
  return !isPremium || isAdminUid(uid)
}
