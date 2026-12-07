import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { validateWodLogInput, WOD_LOG_LIMITS } from '../wodLog.js'
import { TEXT_LIMITS } from '../textLimits.js'

const NOW = () => new Date('2026-12-07T10:00:00Z')
const base = { clientId: 'wl_abcdef123456', wodId: 'wod-01', date: '2026-12-07' }
const check = (over = {}) => validateWodLogInput({ ...base, ...over }, { now: NOW })

describe('validateWodLogInput', () => {
  test('gültiger Eintrag (AMRAP mit Runden und Notiz)', () => {
    const r = check({ rounds: 6, note: 'Letzte Runde nur bis zu den Burpees' })
    assert.deepEqual(r.value, { ...base, rounds: 6, timeSeconds: null, note: 'Letzte Runde nur bis zu den Burpees' })
  })

  test('auf Zeit: Zeit wird übernommen, Runden verworfen', () => {
    const r = check({ wodId: 'wod-03', timeSeconds: 754, rounds: 5 })
    assert.equal(r.value.timeSeconds, 754)
    assert.equal(r.value.rounds, null)
  })

  test('Gegenfall: AMRAP ignoriert eine Zeit, EMOM/Tabata ignorieren Runden und Zeit', () => {
    assert.equal(check({ timeSeconds: 600 }).value.timeSeconds, null)
    const emom = check({ wodId: 'wod-02', rounds: 5, timeSeconds: 600 })
    assert.equal(emom.value.rounds, null)
    assert.equal(emom.value.timeSeconds, null)
  })

  test('Ergebnis ist optional (nur "erledigt")', () => {
    const r = check()
    assert.equal(r.value.rounds, null)
    assert.equal(r.value.note, '')
  })

  test('Zahlen: Strings werden gelesen, Kommazahlen abgeschnitten, Unsinn und negative Werte verworfen, Obergrenzen gelten', () => {
    assert.equal(check({ rounds: '7' }).value.rounds, 7)
    assert.equal(check({ rounds: 6.9 }).value.rounds, 6)
    assert.equal(check({ rounds: 0 }).value.rounds, 0)
    assert.equal(check({ rounds: -2 }).value.rounds, null)
    assert.equal(check({ rounds: 'viele' }).value.rounds, null)
    assert.equal(check({ rounds: 5000 }).value.rounds, WOD_LOG_LIMITS.maxRounds)
    assert.equal(check({ wodId: 'wod-03', timeSeconds: 0 }).value.timeSeconds, null)
    assert.equal(check({ wodId: 'wod-03', timeSeconds: 10 ** 9 }).value.timeSeconds, WOD_LOG_LIMITS.maxTimeSeconds)
  })

  test('Notiz: Steuerzeichen raus, auf die Grenze gekürzt statt abgelehnt, Zeilenumbruch bleibt', () => {
    const r = check({ note: `Zeile 1\nZeile 2\u0000\u0007${'x'.repeat(TEXT_LIMITS.wodNote + 50)}` })
    assert.ok(r.value.note.startsWith('Zeile 1\nZeile 2'))
    assert.equal(Array.from(r.value.note).length, TEXT_LIMITS.wodNote)
    // eslint-disable-next-line no-control-regex -- Der Test prüft gerade, dass Steuerzeichen entfernt wurden.
    assert.ok(!/[\u0000-\u0008]/.test(r.value.note))
  })

  test('Pflichtfelder: clientId, wodId aus der Liste, Datum', () => {
    assert.equal(check({ clientId: 'kurz' }).error, 'invalid clientId')
    assert.equal(check({ clientId: 'ungültig mit leerzeichen' }).error, 'invalid clientId')
    assert.equal(check({ clientId: undefined }).error, 'invalid clientId')
    assert.equal(check({ wodId: 'wod-99' }).error, 'invalid wodId')
    assert.equal(check({ wodId: '__proto__' }).error, 'invalid wodId')
    assert.equal(check({ wodId: 'toString' }).error, 'invalid wodId')
    assert.equal(check({ date: '07.12.2026' }).error, 'invalid date')
    assert.equal(check({ date: '2026-02-30' }).error, 'invalid date')
  })

  test('Datum: nicht vor Einführung, höchstens einen Tag in der Zukunft', () => {
    assert.equal(check({ date: '2025-12-31' }).error, 'date out of range')
    assert.equal(check({ date: '2026-12-08' }).value.date, '2026-12-08')
    assert.equal(check({ date: '2026-12-09' }).error, 'date out of range')
  })

  test('kein oder falscher Body ergibt einen Fehler statt eines Absturzes', () => {
    assert.equal(validateWodLogInput(undefined, { now: NOW }).error, 'invalid clientId')
    assert.equal(validateWodLogInput('text', { now: NOW }).error, 'invalid clientId')
    assert.equal(validateWodLogInput([], { now: NOW }).error, 'invalid clientId')
  })
})
