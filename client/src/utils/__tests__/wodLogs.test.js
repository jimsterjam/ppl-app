import { describe, it, expect } from 'vitest'
import {
  barHeights, formatWodDate, formatWodTime, localDateString, mergeServerAndPending, minSecFromSeconds, newWodLogClientId,
  overallStats, resultValue, secondsFromMinSec, sortLogsNewestFirst, summarizeByWod
} from '../wodLogs'
import { WODS } from '@/data/wods'

const log = (over = {}) => ({ clientId: `wl_${Math.random().toString(16).slice(2, 12)}`, wodId: 'wod-01', date: '2026-12-02', rounds: 6, timeSeconds: null, note: '', createdAt: '2026-12-02T10:00:00Z', ...over })

describe('wodLogs: IDs, Datum, Zeit', () => {
  it('Client-ID passt zur Prüfung auf dem Server und ist jedes Mal neu', () => {
    const a = newWodLogClientId()
    expect(a).toMatch(/^wl_[A-Za-z0-9_-]{8,61}$/)
    expect(newWodLogClientId()).not.toBe(a)
  })

  it('lokales Datum (nicht UTC)', () => {
    expect(localDateString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(localDateString(new Date(2026, 11, 7, 0, 1))).toBe('2026-12-07')
  })

  it('Zeit formatieren', () => {
    expect(formatWodTime(754)).toBe('12:34')
    expect(formatWodTime(59)).toBe('0:59')
    expect(formatWodTime(3723)).toBe('1:02:03')
    expect(formatWodTime(0)).toBe('')
    expect(formatWodTime('x')).toBe('')
  })

  it('Minuten/Sekunden <-> Sekunden; nichts oder 0 = kein Ergebnis; Sekunden über 59 werden begrenzt', () => {
    expect(secondsFromMinSec(12, 30)).toBe(750)
    expect(secondsFromMinSec('', '45')).toBe(45)
    expect(secondsFromMinSec('', '')).toBeNull()
    expect(secondsFromMinSec(0, 0)).toBeNull()
    expect(secondsFromMinSec(1, 99)).toBe(119)
    expect(secondsFromMinSec(-3, -4)).toBeNull()
    expect(secondsFromMinSec(9999, 0)).toBe(6 * 3600)
    expect(minSecFromSeconds(750)).toEqual({ minutes: 12, seconds: 30 })
    expect(minSecFromSeconds(null)).toEqual({ minutes: '', seconds: '' })
  })

  it('Datum in der Landessprache ohne Zeitzonenverschiebung', () => {
    expect(formatWodDate('2026-12-02', 'de')).toBe('02.12.2026')
    expect(formatWodDate('kaputt', 'de')).toBe('kaputt')
  })
})

describe('wodLogs: Verlauf und Kennzahlen', () => {
  it('Ergebnis passt zur Ergebnisart', () => {
    expect(resultValue(log({ rounds: 6 }), 'rounds')).toBe(6)
    expect(resultValue(log({ rounds: 6 }), 'time')).toBeNull()
    expect(resultValue(log({ rounds: null, timeSeconds: 700 }), 'time')).toBe(700)
    expect(resultValue(log(), 'none')).toBeNull()
  })

  it('neueste zuerst (Datum, dann Anlegezeit)', () => {
    const a = log({ clientId: 'a', date: '2026-12-01' })
    const b = log({ clientId: 'b', date: '2026-12-05' })
    const c = log({ clientId: 'c', date: '2026-12-05', createdAt: '2026-12-05T18:00:00Z' })
    expect(sortLogsNewestFirst([a, b, c]).map((l) => l.clientId)).toEqual(['c', 'b', 'a'])
  })

  it('Bestwert: bei Runden der höchste, bei Zeit der niedrigste; Einträge ohne Ergebnis zählen nur als Durchgang', () => {
    const logs = [
      log({ clientId: '1', wodId: 'wod-01', date: '2026-11-09', rounds: 5 }),
      log({ clientId: '2', wodId: 'wod-01', date: '2026-11-20', rounds: 7 }),
      log({ clientId: '3', wodId: 'wod-01', date: '2026-12-02', rounds: 6 }),
      log({ clientId: '4', wodId: 'wod-01', date: '2026-12-03', rounds: null }),
      log({ clientId: '5', wodId: 'wod-03', date: '2026-12-05', rounds: null, timeSeconds: 760 }),
      log({ clientId: '6', wodId: 'wod-03', date: '2026-12-06', rounds: null, timeSeconds: 702 })
    ]
    const sums = summarizeByWod(logs, WODS)
    const amrap = sums.find((s) => s.wod.id === 'wod-01')
    expect(amrap.count).toBe(4)
    expect(amrap.best).toBe(7)
    expect(amrap.lastResult).toBeNull() // jüngster Eintrag ohne Ergebnis
    expect(amrap.series.map((p) => p.value)).toEqual([5, 7, 6])
    const time = sums.find((s) => s.wod.id === 'wod-03')
    expect(time.best).toBe(702)
    expect(time.lastResult).toBe(702)
    // zuletzt gemacht zuerst, nicht gemachte Workouts fehlen
    expect(sums.map((s) => s.wod.id)).toEqual(['wod-03', 'wod-01'])
  })

  it('Verlauf zeigt höchstens die letzten 8 Werte (älteste zuerst)', () => {
    const logs = Array.from({ length: 12 }, (_, i) => log({ clientId: `x${i}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, rounds: i }))
    const s = summarizeByWod(logs, WODS)[0]
    expect(s.series).toHaveLength(8)
    expect(s.series[0].value).toBe(4)
    expect(s.series[7].value).toBe(11)
  })

  it('Gesamtzahlen: diese Woche = Montag bis heute, andere Wochen zählen nicht', () => {
    const now = new Date(2026, 11, 9, 12) // Mittwoch, 09.12.2026 (Woche ab Mo 07.12.)
    const logs = [
      log({ date: '2026-12-06' }), // Sonntag davor
      log({ date: '2026-12-07' }),
      log({ date: '2026-12-09', wodId: 'wod-03' }),
      log({ date: '2026-12-10', wodId: 'wod-05' }) // Zukunft: nicht "bis heute"
    ]
    const s = overallStats(logs, now)
    expect(s.total).toBe(4)
    expect(s.thisWeek).toBe(2)
    expect(s.distinct).toBe(3)
    expect(s.lastDate).toBe('2026-12-10')
    expect(overallStats([], now)).toEqual({ total: 0, thisWeek: 0, distinct: 0, lastDate: null })
  })

  it('Balkenhöhen: bei Runden höher = mehr, bei Zeit schneller = höher; nie unter 15 %', () => {
    expect(barHeights([{ value: 5 }, { value: 10 }], 'rounds')).toEqual([0.5, 1])
    const t = barHeights([{ value: 800 }, { value: 400 }], 'time')
    expect(t[1]).toBe(1)
    expect(t[0]).toBe(0.5)
    expect(barHeights([{ value: 1 }, { value: 100 }], 'rounds')[0]).toBe(0.15)
    expect(barHeights([], 'rounds')).toEqual([])
  })

  it('Serverstand und offene Änderungen zusammenführen: Speichern überschreibt, Löschen entfernt', () => {
    const server = [log({ clientId: 's1', date: '2026-12-01', note: 'alt' }), log({ clientId: 's2', date: '2026-12-02' })]
    const pending = [
      { op: 'save', log: log({ clientId: 's1', date: '2026-12-01', note: 'neu' }) },
      { op: 'save', log: log({ clientId: 'n1', date: '2026-12-05' }) },
      { op: 'delete', clientId: 's2' }
    ]
    const merged = mergeServerAndPending(server, pending)
    expect(merged.map((l) => l.clientId)).toEqual(['n1', 's1'])
    expect(merged.find((l) => l.clientId === 's1').note).toBe('neu')
  })
})
