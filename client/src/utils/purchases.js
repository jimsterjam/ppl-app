// Kaufen, Wiederherstellen und Preise aus dem App Store über RevenueCat. Der SERVER entscheidet, wer Pro hat (Webhook,
// server/routes/revenueCatWebhook.js); dieses Modul löst nur den Kauf aus und liest die echten Preise des Stores.
//
// Das Plugin wird erst beim ersten Gebrauch geladen und nur unter iOS mit Schlüssel (sonst gibt es keinen Kauf). Plugins
// sind Proxys und dürfen nie aus einer async-Funktion zurückgegeben oder mit `await` verarbeitet werden (siehe
// utils/capacitorPlugin.js): darum wrapPlugin.
import { Capacitor } from '@capacitor/core'
import { wrapPlugin } from '@/utils/capacitorPlugin'
import { logger } from '@/utils/logger'
import { REVENUECAT_IOS_KEY, PRO_PRODUCT_IDS, PRO_ENTITLEMENT_ID } from '@/config/purchases'

// Werte aus @revenuecat/purchases-typescript-internal-esm (PURCHASES_ERROR_CODE / INTRO_ELIGIBILITY_STATUS), hier als Zahlen,
// damit der Test ohne das Plugin läuft.
const ERROR_PURCHASE_CANCELLED = '1'
const INTRO_ELIGIBLE = 2

async function defaultLoadPlugin() {
  const mod = await import('@revenuecat/purchases-capacitor')
  return wrapPlugin(mod.Purchases)
}

/** Tage einer kostenlosen Testphase aus dem Store-Produkt; null, wenn es keine kostenlose gibt. */
export function trialDaysOf(product) {
  const intro = product?.introPrice
  if (!intro || Number(intro.price) !== 0) return null
  const units = Number(intro.periodNumberOfUnits)
  if (!Number.isFinite(units) || units <= 0) return null
  const perUnit = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 }[String(intro.periodUnit || '').toUpperCase()]
  return perUnit ? units * (Number(intro.cycles) > 0 ? Number(intro.cycles) : 1) * perUnit : null
}

function describePackage(pkg, cycle, eligibleIds) {
  if (!pkg?.product) return null
  const product = pkg.product
  const trialDays = eligibleIds.has(product.identifier) ? trialDaysOf(product) : null
  return {
    cycle,
    productId: product.identifier,
    priceString: String(product.priceString || ''),
    price: Number(product.price) || 0,
    currencyCode: product.currencyCode || '',
    trialDays,
    raw: pkg
  }
}

export function createPurchases({ loadPlugin = defaultLoadPlugin, platform = () => Capacitor.getPlatform(), apiKey = REVENUECAT_IOS_KEY } = {}) {
  let configured = false // SDK ist eingerichtet (einmal pro App-Start)
  let currentUid = null // Konto, dem das SDK gerade zugeordnet ist

  /** Kaufen gibt es nur in der iOS-App und nur mit Schlüssel. */
  function isAvailable() {
    return platform() === 'ios' && Boolean(apiKey)
  }

  // Jede Operation läuft ganz nacheinander (eine Kette): Einrichten/Konto wechseln UND der eigentliche Aufruf (Preise,
  // Kauf, Wiederherstellen, Abmelden). Sonst könnte ein zweites Konto sich anmelden, während ein Aufruf des ersten noch läuft
  // (falsche Zuordnung), oder ein Abmelden den frisch angemeldeten Nutzer wieder abmelden.
  let chain = Promise.resolve()
  let queued = 0 // Schritte in der Kette (noch nicht fertig)
  function serialized(step) {
    queued += 1
    const run = chain.then(step)
    chain = run.catch(() => {}).finally(() => { queued -= 1 })
    return run
  }

  /** Führt `operation(plugin)` für das Konto `uid` aus, nachdem das SDK diesem Konto zugeordnet ist. */
  function withAccount(uid, operation) {
    if (!isAvailable()) return Promise.reject(new Error('purchases-unavailable'))
    if (!uid) return Promise.reject(new Error('purchases-no-user'))
    return serialized(async () => {
      const { plugin } = await loadPlugin()
      if (!configured) {
        // appUserID = Firebase-UID: so ordnet der Webhook den Kauf dem Konto zu.
        await plugin.configure({ apiKey, appUserID: uid })
        configured = true
      } else if (currentUid !== uid) {
        await plugin.logIn({ appUserID: uid })
      }
      currentUid = uid
      return operation(plugin)
    })
  }

  /** Beim Abmelden: Kauf-Zuordnung der App lösen, damit ein zweites Konto auf dem Gerät nichts erbt. */
  async function signOut() {
    // Nichts eingerichtet und nichts unterwegs: das Plugin gar nicht erst laden.
    if (!configured && queued === 0) return
    try {
      await serialized(async () => {
        if (!configured || currentUid === null) return
        const { plugin } = await loadPlugin()
        currentUid = null
        await plugin.logOut()
      })
    } catch (error) {
      logger.warn('[purchases] Abmelden fehlgeschlagen', error?.message)
    }
  }

  /** @returns {Promise<{ monthly: object|null, yearly: object|null }>} echte Preise des Stores (lokale Währung) */
  function loadPackages(uid) {
    return withAccount(uid, loadPackagesFor)
  }
  async function loadPackagesFor(plugin) {
    const offerings = await plugin.getOfferings()
    const current = offerings?.current
    const productIds = Object.values(PRO_PRODUCT_IDS)
    // Anspruch auf die kostenlose Testphase vom Store prüfen lassen; im Zweifel keine Testphase versprechen.
    let eligibleIds = new Set()
    try {
      const result = await plugin.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: productIds })
      eligibleIds = new Set(productIds.filter((id) => Number(result?.[id]?.status) === INTRO_ELIGIBLE))
    } catch (error) {
      logger.warn('[purchases] Testphasen-Anspruch nicht lesbar', error?.message)
    }
    const find = (id) => (current?.availablePackages || []).find((pkg) => pkg?.product?.identifier === id)
    return {
      monthly: describePackage(find(PRO_PRODUCT_IDS.monthly), 'monthly', eligibleIds),
      yearly: describePackage(find(PRO_PRODUCT_IDS.yearly), 'yearly', eligibleIds)
    }
  }

  /** @returns {Promise<'purchased'|'cancelled'>} 'purchased' heißt nur: Apple hat bezahlt; Pro schaltet der Server frei. */
  function purchase(uid, described) {
    return withAccount(uid, (plugin) => purchaseWith(plugin, described))
  }
  async function purchaseWith(plugin, described) {
    try {
      // Als schlichtes Objekt übergeben: kommt das Paket aus Vue-State (reaktiver Proxy), erkennt die native Brücke es nicht
      // als Objekt ("Must provide aPackage parameter", gefunden im Sandbox-Test 17.12.).
      await plugin.purchasePackage({ aPackage: JSON.parse(JSON.stringify(described.raw)) })
      return 'purchased'
    } catch (error) {
      if (error?.userCancelled === true || String(error?.code) === ERROR_PURCHASE_CANCELLED) return 'cancelled'
      throw error
    }
  }

  /**
   * Käufe auf diesem Apple-Konto neu zuordnen (neues Gerät, Neuinstallation).
   * @returns {Promise<boolean|null>} true = RevenueCat meldet Pro, false = nichts zu holen, null = Antwort unklar
   */
  function restore(uid) {
    return withAccount(uid, restoreWith)
  }
  async function restoreWith(plugin) {
    const result = await plugin.restorePurchases()
    const entitlements = result?.customerInfo?.entitlements?.active
    return entitlements && typeof entitlements === 'object' ? Boolean(entitlements[PRO_ENTITLEMENT_ID]) : null
  }

  return { isAvailable, loadPackages, purchase, restore, signOut }
}

export const purchases = createPurchases()
