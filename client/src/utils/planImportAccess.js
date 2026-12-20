// Wer sieht den Plan-Import? Das Admin-Konto und Konten mit Pro (Jimmy 14.12.). Der Server prüft den Zugang zusätzlich
// (routes/planImport.js: ADMIN_UIDS oder bezahlter Plan); dies ist nur die Anzeige. Ein Gast bekommt nie Zugang.
import { isAdminUid } from '@/config/admin'

export function planImportAvailable({ uid = '', isPremium = false } = {}) {
  if (isAdminUid(uid)) return true
  return isPremium === true && Boolean(uid) && uid !== 'guest'
}
