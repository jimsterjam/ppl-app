import { describe, it, expect, vi, beforeEach } from 'vitest'
import { reactive, isReactive } from 'vue'
import { createPurchases, trialDaysOf } from '../purchases.js'

const intro = (over = {}) => ({ price: 0, periodUnit: 'DAY', periodNumberOfUnits: 7, cycles: 1, ...over })
const pkg = (identifier, price, introPrice = null) => ({ identifier: `$rc_${identifier}`, product: { identifier, priceString: `${price} €`, price, currencyCode: 'EUR', introPrice } })

let plugin
let eligibility
function make(over = {}) {
  return createPurchases({ loadPlugin: async () => ({ plugin }), platform: () => 'ios', apiKey: 'appl_key', ...over })
}

beforeEach(() => {
  eligibility = { fbe_pro_monthly: { status: 2 }, fbe_pro_yearly: { status: 2 } }
  plugin = {
    configure: vi.fn().mockResolvedValue(undefined),
    logIn: vi.fn().mockResolvedValue({}),
    logOut: vi.fn().mockResolvedValue({}),
    getOfferings: vi.fn().mockResolvedValue({ current: { availablePackages: [pkg('fbe_pro_monthly', 3.99, intro()), pkg('fbe_pro_yearly', 29.99, intro())] } }),
    checkTrialOrIntroductoryPriceEligibility: vi.fn().mockImplementation(async () => eligibility),
    purchasePackage: vi.fn().mockResolvedValue({}),
    restorePurchases: vi.fn().mockResolvedValue({})
  }
})

describe('Verfügbarkeit', () => {
  it('nur iOS mit Schlüssel; im Web oder ohne Schlüssel gibt es keinen Kauf und das Plugin wird nie geladen', async () => {
    const load = vi.fn()
    expect(make({ platform: () => 'web', loadPlugin: load }).isAvailable()).toBe(false)
    expect(make({ apiKey: '', loadPlugin: load }).isAvailable()).toBe(false)
    expect(make().isAvailable()).toBe(true)
    await expect(make({ platform: () => 'web', loadPlugin: load }).loadPackages('u1')).rejects.toThrow('purchases-unavailable')
    expect(load).not.toHaveBeenCalled()
  })
  it('ohne Konto kein Kauf', async () => {
    await expect(make().purchase('', { raw: {} })).rejects.toThrow('purchases-no-user')
    expect(plugin.configure).not.toHaveBeenCalled()
  })
})

describe('Konto-Zuordnung', () => {
  it('einrichten mit der Firebase-UID, bei anderem Konto anmelden, nach Abmelden neues Konto per logIn', async () => {
    const p = make()
    await p.restore('u1')
    await p.restore('u1')
    expect(plugin.configure).toHaveBeenCalledTimes(1)
    expect(plugin.configure).toHaveBeenCalledWith({ apiKey: 'appl_key', appUserID: 'u1' })
    await p.restore('u2')
    expect(plugin.logIn).toHaveBeenCalledWith({ appUserID: 'u2' })
    await p.signOut()
    expect(plugin.logOut).toHaveBeenCalledTimes(1)
    await p.restore('u3')
    expect(plugin.configure).toHaveBeenCalledTimes(1)
    expect(plugin.logIn).toHaveBeenLastCalledWith({ appUserID: 'u3' })
  })
  it('Abmelden ohne vorherigen Kauf-Aufruf lädt das Plugin nicht', async () => {
    const load = vi.fn()
    await make({ loadPlugin: load }).signOut()
    expect(load).not.toHaveBeenCalled()
  })
})

describe('Preise und Testphase', () => {
  it('echte Store-Preise und 7 Tage gratis, wenn der Store den Anspruch bestätigt', async () => {
    const { monthly, yearly } = await make().loadPackages('u1')
    expect(yearly).toMatchObject({ cycle: 'yearly', productId: 'fbe_pro_yearly', priceString: '29.99 €', price: 29.99, trialDays: 7 })
    expect(monthly).toMatchObject({ cycle: 'monthly', productId: 'fbe_pro_monthly', trialDays: 7 })
  })
  it('Gegenannahme: nicht berechtigt (Testphase schon genutzt) oder unbekannt -> keine Testphase versprechen', async () => {
    eligibility = { fbe_pro_monthly: { status: 1 }, fbe_pro_yearly: { status: 0 } }
    const { monthly, yearly } = await make().loadPackages('u1')
    expect(monthly.trialDays).toBeNull()
    expect(yearly.trialDays).toBeNull()
  })
  it('Gegenannahme: Anspruchsprüfung schlägt fehl -> keine Testphase, Preise trotzdem da', async () => {
    plugin.checkTrialOrIntroductoryPriceEligibility.mockRejectedValue(new Error('offline'))
    const { yearly } = await make().loadPackages('u1')
    expect(yearly.trialDays).toBeNull()
    expect(yearly.priceString).toBe('29.99 €')
  })
  it('Gegenannahme: fehlendes Produkt oder kein aktuelles Angebot -> null statt Absturz', async () => {
    plugin.getOfferings.mockResolvedValue({ current: null })
    expect(await make().loadPackages('u1')).toEqual({ monthly: null, yearly: null })
  })
  it('trialDaysOf: nur kostenlose Einführungsangebote; Wochen/Monate umgerechnet', () => {
    expect(trialDaysOf({ introPrice: intro() })).toBe(7)
    expect(trialDaysOf({ introPrice: intro({ periodUnit: 'WEEK', periodNumberOfUnits: 1 }) })).toBe(7)
    expect(trialDaysOf({ introPrice: intro({ periodUnit: 'MONTH', periodNumberOfUnits: 1 }) })).toBe(30)
    expect(trialDaysOf({ introPrice: intro({ price: 0.99 }) })).toBeNull() // bezahlter Einführungspreis ist keine Gratis-Testphase
    expect(trialDaysOf({ introPrice: null })).toBeNull()
    expect(trialDaysOf({ introPrice: intro({ periodUnit: 'ABC' }) })).toBeNull()
    expect(trialDaysOf(null)).toBeNull()
  })
})

describe('Kaufen und Wiederherstellen', () => {
  it('gekauft: Plugin bekommt das Paket', async () => {
    const p = make()
    const { yearly } = await p.loadPackages('u1')
    expect(await p.purchase('u1', yearly)).toBe('purchased')
    expect(plugin.purchasePackage).toHaveBeenCalledWith({ aPackage: yearly.raw })
  })
  it('Regression: ein Paket aus Vue-State (reaktiver Proxy) geht als schlichtes Objekt an die native Brücke', async () => {
    const p = make()
    const { yearly } = await p.loadPackages('u1')
    const fromState = reactive({ ...yearly })
    expect(isReactive(fromState.raw)).toBe(true)
    await p.purchase('u1', fromState)
    const sent = plugin.purchasePackage.mock.calls[0][0].aPackage
    expect(isReactive(sent)).toBe(false)
    expect(sent).toEqual(yearly.raw)
  })
  it('Wiederherstellen meldet, ob RevenueCat Pro kennt (true / false / null bei unklarer Antwort)', async () => {
    plugin.restorePurchases.mockResolvedValueOnce({ customerInfo: { entitlements: { active: { pro: {} } } } })
    expect(await make().restore('u1')).toBe(true)
    plugin.restorePurchases.mockResolvedValueOnce({ customerInfo: { entitlements: { active: {} } } })
    expect(await make().restore('u1')).toBe(false)
    plugin.restorePurchases.mockResolvedValueOnce({})
    expect(await make().restore('u1')).toBe(null)
  })
  it('Regression: zwei gleichzeitige Aufrufe richten das SDK nur EINMAL ein', async () => {
    const p = make()
    await Promise.all([p.loadPackages('u1'), p.restore('u1'), p.loadPackages('u1')])
    expect(plugin.configure).toHaveBeenCalledTimes(1)
  })
  it('Regression (Copilot): Konto-Wechsel überholt keinen laufenden Aufruf, Abmelden trifft nie den neu angemeldeten Nutzer', async () => {
    const calls = []
    let release
    plugin.configure.mockImplementation(async ({ appUserID }) => { calls.push(`configure:${appUserID}`) })
    plugin.logIn.mockImplementation(async ({ appUserID }) => { calls.push(`logIn:${appUserID}`) })
    plugin.logOut.mockImplementation(async () => { calls.push('logOut') })
    plugin.getOfferings.mockImplementation(async () => { calls.push('offerings:start'); await new Promise((r) => { release = r }); calls.push('offerings:end'); return { current: { availablePackages: [] } } })
    plugin.restorePurchases.mockImplementation(async () => { calls.push('restore'); return {} })
    const p = make()
    const first = p.loadPackages('u1')
    await vi.waitFor(() => expect(calls).toContain('offerings:start'))
    const out = p.signOut()
    const second = p.restore('u2')
    release()
    await Promise.all([first, out, second])
    expect(calls).toEqual(['configure:u1', 'offerings:start', 'offerings:end', 'logOut', 'logIn:u2', 'restore'])
  })
  it('Abbruch durch die Person ist kein Fehler (userCancelled oder Code 1)', async () => {
    plugin.purchasePackage.mockRejectedValueOnce({ userCancelled: true })
    expect(await make().purchase('u1', { raw: {} })).toBe('cancelled')
    plugin.purchasePackage.mockRejectedValueOnce({ code: '1' })
    expect(await make().purchase('u1', { raw: {} })).toBe('cancelled')
  })
  it('Gegenannahme: jeder andere Fehler wird weitergegeben', async () => {
    plugin.purchasePackage.mockRejectedValueOnce({ code: '5', message: 'Store problem' })
    await expect(make().purchase('u1', { raw: {} })).rejects.toMatchObject({ code: '5' })
  })
})
