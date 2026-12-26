// Pro-Kauf (RevenueCat, PR 254): Kaufseite, Abo-Karte und Kaufknöpfe. Der Sandbox-Test lief am 17./19.12. erfolgreich.
// PRO_PURCHASE_ADMIN_ONLY (Jimmy 20.12.): solange true, sehen NUR Admin-Konten (config/admin.js) den Kauf. Für die
// Veröffentlichung auf false setzen (Apple prüft den Kauf mit einem normalen Konto, ohne Kauf in der App gäbe es eine Ablehnung).
// Der Server unabhängig davon: Pro gibt es nur über den Webhook eines echten Kaufs.
import { isAdminUid } from '@/config/admin'

export const PRO_PURCHASE_ENABLED = true
export const PRO_PURCHASE_ADMIN_ONLY = false

/** Darf dieses Konto den Pro-Kauf in der App sehen? (reine Regel, getestet) */
export function proPurchaseVisibleFor(uid) {
  if (!PRO_PURCHASE_ENABLED) return false
  return PRO_PURCHASE_ADMIN_ONLY ? isAdminUid(uid) : true
}

// "Your Workout of the Day" (Absprache 07.12.): Wer sieht die Funktion?
//   'admin'   – nur Konten aus config/admin.js (ADMIN_UIDS); alle anderen sehen nichts
//   'freemium' – jedes angemeldete Konto sieht die Funktion: freie Workouts für alle, der Rest mit Pro (Absprache 10.12.)
// Achtung: Nur die Sichtbarkeit in der App. Der Server lässt die freien Workouts (FREE_WOD_IDS) für jedes angemeldete Konto zu.
export const WOD_ACCESS_MODE = 'freemium'
