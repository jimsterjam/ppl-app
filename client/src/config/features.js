// Pro-Kauf ist in Version 1 ausgeblendet: Es gibt noch keine echten In-App-Käufe (StoreKit),
// und Apple verlangt sie für digitale Abos. Erst auf true setzen, wenn Kauf + serverseitige
// Prüfung existieren (Server: ALLOW_MOCK_UPGRADE bleibt nur für Entwicklung).
export const PRO_PURCHASE_ENABLED = false

// "Your Workout of the Day" (Absprache 07.12.): Wer sieht die Funktion?
//   'admin'   – nur Konten aus config/admin.js (ADMIN_UIDS); alle anderen sehen nichts
//   'freemium' – jedes angemeldete Konto sieht die Funktion: freie Workouts für alle, der Rest mit Pro (Absprache 10.12.)
// Achtung: Nur die Sichtbarkeit in der App. Der Server lässt die freien Workouts (FREE_WOD_IDS) für jedes angemeldete Konto zu.
export const WOD_ACCESS_MODE = 'freemium'
