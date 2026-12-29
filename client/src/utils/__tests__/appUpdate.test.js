import { describe, it, expect } from 'vitest'
import { compareVersions, parseVersion, isDismissed, encodeDismissal, updateDecision, UPDATE_REMIND_AFTER_MS } from '../appUpdate'
import { compareVersions as serverCompare, parseVersion as serverParse } from '../../../../server/utils/appUpdate.js'

const NOW = 1_800_000_000_000
const base = { installed: '1.0.1', latest: '1.1.0', min: null, dismissedRaw: '', nowMs: NOW, authenticated: true, routeName: 'dashboard', settled: true }

describe('Versionsvergleich (Client = Server)', () => {
  const cases = ['1.0', '1.0.0', '1.0.9', '1.0.10', '1.10', '2', 'abc', '', '1.0-beta', '1.2.3.4', null, undefined]
  it('liefert für alle Paare dasselbe wie der Server', () => {
    for (const a of cases) for (const b of cases) expect(compareVersions(a, b)).toBe(serverCompare(a, b))
    for (const a of cases) expect(parseVersion(a)).toEqual(serverParse(a))
  })
  it('vergleicht Zahlen, nicht Text', () => {
    expect(compareVersions('1.0.9', '1.0.10')).toBe(-1)
    expect(compareVersions('1.0', '1.0.0')).toBe(0)
  })
})

describe('updateDecision', () => {
  it('neuere Store-Version: Hinweis auf dem Dashboard', () => {
    expect(updateDecision(base)).toBe('optional')
  })
  it('gleiche oder ältere Store-Version: nichts (Gegenfall)', () => {
    expect(updateDecision({ ...base, latest: '1.0.1' })).toBe('none')
    expect(updateDecision({ ...base, latest: '1.0.0' })).toBe('none')
  })
  it('keine Angaben oder ungültige Angaben: nie ein Hinweis, nie ein Zwang', () => {
    expect(updateDecision({ ...base, latest: null })).toBe('none')
    expect(updateDecision({ ...base, latest: 'x', min: 'y' })).toBe('none')
    expect(updateDecision({ ...base, installed: '' })).toBe('none')
    expect(updateDecision({ ...base, installed: 'dev', min: '9.0' })).toBe('none')
  })
  it('nicht auf dem Dashboard (z. B. im Training) oder abgemeldet: warten', () => {
    expect(updateDecision({ ...base, routeName: 'workout' })).toBe('wait')
    expect(updateDecision({ ...base, authenticated: false })).toBe('wait')
    expect(updateDecision({ ...base, min: '1.0.5', routeName: 'workout' })).toBe('wait')
  })
  it('Einführung oder Neuerungen-Seite noch offen: Hinweis wartet', () => {
    expect(updateDecision({ ...base, settled: false })).toBe('wait')
  })
  it('Mindestversion über der installierten: Pflicht, auch wenn „Später“ gewählt wurde', () => {
    const dismissed = encodeDismissal('1.1.0', NOW - 1000)
    expect(updateDecision({ ...base, min: '1.0.5', dismissedRaw: dismissed })).toBe('force')
    expect(updateDecision({ ...base, min: '1.0.5', settled: false })).toBe('force')
  })
  it('Mindestversion gleich oder unter der installierten: keine Pflicht', () => {
    expect(updateDecision({ ...base, min: '1.0.1', latest: null })).toBe('none')
    expect(updateDecision({ ...base, min: '1.0.0', latest: null })).toBe('none')
  })
  it('Pflicht auch ohne Store-Antwort (Mindestversion kommt vom Server)', () => {
    expect(updateDecision({ ...base, min: '2.0', latest: null })).toBe('force')
  })
})

describe('„Später“', () => {
  it('gilt 7 Tage für genau diese Store-Version', () => {
    const raw = encodeDismissal('1.1.0', NOW)
    expect(isDismissed(raw, '1.1.0', NOW + UPDATE_REMIND_AFTER_MS - 1)).toBe(true)
    expect(isDismissed(raw, '1.1.0', NOW + UPDATE_REMIND_AFTER_MS)).toBe(false)
  })
  it('eine neuere Store-Version fragt sofort wieder (Gegenfall)', () => {
    const raw = encodeDismissal('1.1.0', NOW)
    expect(isDismissed(raw, '1.2.0', NOW + 1000)).toBe(false)
    expect(updateDecision({ ...base, latest: '1.2.0', dismissedRaw: raw })).toBe('optional')
  })
  it('kaputter oder leerer Wert blendet nichts aus', () => {
    expect(isDismissed('', '1.1.0', NOW)).toBe(false)
    expect(isDismissed('1.1.0|abc', '1.1.0', NOW)).toBe(false)
    expect(isDismissed(encodeDismissal('1.1.0', NOW + 10_000_000), '1.1.0', NOW)).toBe(false) // Uhr zurückgestellt
  })
})
