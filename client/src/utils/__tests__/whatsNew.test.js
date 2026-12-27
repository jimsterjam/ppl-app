import { describe, it, expect } from 'vitest'
import { whatsNewDecision, proPromoVisible } from '../whatsNew'
import { ADMIN_UIDS } from '@/config/admin'

const base = { authenticated: true, uid: 'u1', statusReady: true, onboardingCompleted: true, seenId: null, currentId: 'v1', routeName: 'dashboard' }

describe('whatsNewDecision', () => {
  it('zeigt die Seite einem bestehenden Konto auf dem Dashboard', () => {
    expect(whatsNewDecision(base)).toBe('show')
  })
  it('zeigt sie nicht ein zweites Mal', () => {
    expect(whatsNewDecision({ ...base, seenId: 'v1' })).toBe('none')
  })
  it('zeigt sie nach einer neuen ID wieder', () => {
    expect(whatsNewDecision({ ...base, seenId: 'v0' })).toBe('show')
  })
  it('unbekannter Onboarding-Status (Netzwerkfehler) wird nie als „neues Konto“ gewertet', () => {
    expect(whatsNewDecision({ ...base, onboardingCompleted: false, statusKnown: false })).toBe('wait')
  })
  it('wartet, solange Anmeldung oder Onboarding-Status fehlen', () => {
    expect(whatsNewDecision({ ...base, authenticated: false })).toBe('wait')
    expect(whatsNewDecision({ ...base, uid: '' })).toBe('wait')
    expect(whatsNewDecision({ ...base, statusReady: false })).toBe('wait')
  })
  it('zeigt sie nie mitten im Workout (nicht auf dem Dashboard), merkt sich aber nichts', () => {
    expect(whatsNewDecision({ ...base, routeName: 'workout' })).toBe('wait')
  })
  it('neues Konto im Einführungsflow: als gesehen markieren statt anzeigen', () => {
    expect(whatsNewDecision({ ...base, onboardingCompleted: false })).toBe('mark')
    expect(whatsNewDecision({ ...base, onboardingCompleted: false, routeName: 'welcome' })).toBe('mark')
  })
})

describe('proPromoVisible', () => {
  it('Free-Konto sieht die Werbung, wenn der Kauf sichtbar ist', () => {
    expect(proPromoVisible({ purchaseVisible: true, isPremium: false, uid: 'u1' })).toBe(true)
  })
  it('Konto mit Pro sieht sie nicht', () => {
    expect(proPromoVisible({ purchaseVisible: true, isPremium: true, uid: 'u1' })).toBe(false)
  })
  it('ohne sichtbaren Kauf nie, auch nicht für Admin', () => {
    expect(proPromoVisible({ purchaseVisible: false, isPremium: false, uid: 'u1' })).toBe(false)
    expect(proPromoVisible({ purchaseVisible: false, isPremium: false, uid: ADMIN_UIDS[0] })).toBe(false)
  })
  it('Admin-Konto sieht sie auch mit Pro (zum Testen)', () => {
    expect(proPromoVisible({ purchaseVisible: true, isPremium: true, uid: ADMIN_UIDS[0] })).toBe(true)
  })
})
