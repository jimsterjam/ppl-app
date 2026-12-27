// Pro-Kauf (RevenueCat, PR 254): Kaufseite, Abo-Karte und Kaufknöpfe. Der Sandbox-Test lief am 17./19.12. erfolgreich.
// PRO_PURCHASE_ADMIN_ONLY (Jimmy 20.12.): solange true, sehen NUR Admin-Konten (config/admin.js) den Kauf. Seit 27.12. false:
// Apple prüft den Kauf mit einem normalen Konto, ohne Kauf in der App gäbe es eine Ablehnung. Notfall-Aus: PRO_PURCHASE_ENABLED.
// Der Server unabhängig davon: Pro gibt es nur über den Webhook eines echten Kaufs.
import { isAdminUid } from '@/config/admin'

export const PRO_PURCHASE_ENABLED = true
export const PRO_PURCHASE_ADMIN_ONLY = false

/** Reine Regel (testbar mit beiden Schaltern): Aus-Schalter zuerst, dann optional nur Admin-Konten. */
export function purchaseVisibleRule({ enabled, adminOnly, uid }) {
  if (!enabled) return false
  if (!uid) return false // ohne angemeldetes Konto gibt es keinen Kauf (RevenueCat braucht die UID)
  return adminOnly ? isAdminUid(uid) : true
}

/** Darf dieses Konto den Pro-Kauf in der App sehen? */
export function proPurchaseVisibleFor(uid) {
  return purchaseVisibleRule({ enabled: PRO_PURCHASE_ENABLED, adminOnly: PRO_PURCHASE_ADMIN_ONLY, uid })
}

// "Your Workout of the Day" (Absprache 07.12.): Wer sieht die Funktion?
//   'admin'   – nur Konten aus config/admin.js (ADMIN_UIDS); alle anderen sehen nichts
//   'freemium' – jedes angemeldete Konto sieht die Funktion: freie Workouts für alle, der Rest mit Pro (Absprache 10.12.)
// Achtung: Nur die Sichtbarkeit in der App. Der Server lässt die freien Workouts (FREE_WOD_IDS) für jedes angemeldete Konto zu.
export const WOD_ACCESS_MODE = 'freemium'
