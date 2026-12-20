// In-App-Kauf für Pro (RevenueCat, Absprache Jimmy 11.12.2026). Der öffentliche iOS-Schlüssel steckt absichtlich in der
// App (RevenueCat nennt ihn "public SDK key", er ist kein Geheimnis); er kommt beim Bauen aus VITE_REVENUECAT_IOS_KEY.
// Ohne Schlüssel gibt es keinen Kauf-Knopf, die App läuft sonst unverändert.
export const REVENUECAT_IOS_KEY = String(import.meta.env.VITE_REVENUECAT_IOS_KEY || '').trim()

// Produkt-IDs wie in App Store Connect und in server/utils/revenueCat.js (PRO_PRODUCTS).
export const PRO_PRODUCT_IDS = Object.freeze({ monthly: 'fbe_pro_monthly', yearly: 'fbe_pro_yearly' })

// Entitlement in RevenueCat, das beide Produkte freischalten (Einrichtung: docs/PRO-ABO-EINRICHTUNG.md).
export const PRO_ENTITLEMENT_ID = 'pro'

// Apple-Standard-Nutzungsbedingungen (Pflichtlink auf der Kaufseite, solange wir keine eigenen AGB haben).
export const TERMS_OF_USE_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'
// Apple-Seite, auf der Abos verwaltet und gekündigt werden.
export const MANAGE_SUBSCRIPTIONS_URL = 'itms-apps://apps.apple.com/account/subscriptions'
