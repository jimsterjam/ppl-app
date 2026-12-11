// Wer sieht den Plan-Import? (Absprache Jimmy 11.12.): zunächst nur das Admin-Konto. Der Server prüft den Zugang
// zusätzlich (routes/planImport.js, ADMIN_UIDS); dies ist nur die Anzeige. Später kommen bezahlte Konten dazu - dann hier
// `isPremium` auswerten (wie utils/wodAccess.js wodFullAccess).
import { isAdminUid } from '@/config/admin'

export function planImportAvailable({ uid = '' } = {}) {
  return isAdminUid(uid)
}
