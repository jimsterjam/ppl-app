import { describe, it, expect } from 'vitest'
import { WODS, getWodById } from '@/data/wods'
import { clampDurationSec, defaultDurationSec, describeTimer, formatClock, isDurationAdjustable, ringShare, segmentAt, tabataTotalSec, timerDirection } from '../wodTimerPlan'

const AMRAP = getWodById('wod-01')
const EMOM = getWodById('wod-02')
const FOR_TIME = getWodById('wod-03')
const TABATA = getWodById('wod-04')

describe('wodTimerPlan', () => {
  it('Voreinstellung kommt aus dem Workout: Dauer bzw. Time Cap, Tabata aus den Intervallen', () => {
    expect(defaultDurationSec(AMRAP)).toBe(12 * 60)
    expect(defaultDurationSec(EMOM)).toBe(12 * 60)
    expect(defaultDurationSec(FOR_TIME)).toBe(15 * 60)
    expect(defaultDurationSec(TABATA)).toBe(9 * 60) // 2 Blöcke à 4 Min + 1 Min Pause
    expect(tabataTotalSec(TABATA)).toBe(540)
    for (const wod of WODS) expect(defaultDurationSec(wod)).toBeGreaterThan(0)
  })

  it('Richtung: nur For time zählt aufwärts; Anpassen nur wo es passt (nicht bei Tabata)', () => {
    expect(timerDirection(FOR_TIME)).toBe('up')
    for (const w of [AMRAP, EMOM, TABATA]) expect(timerDirection(w)).toBe('down')
    expect(isDurationAdjustable(TABATA)).toBe(false)
    expect(isDurationAdjustable(AMRAP)).toBe(true)
    expect(clampDurationSec(0)).toBe(60)
    expect(clampDurationSec(99 * 60)).toBe(60 * 60)
  })

  it('EMOM: jede Minute ein neuer Abschnitt, die Aufgaben wechseln reihum', () => {
    const slots = EMOM.minutes.length
    expect(segmentAt(EMOM, 720, 0)).toMatchObject({ key: 'minute:0', type: 'minute', minute: 1, minutes: 12, slot: 0 })
    expect(segmentAt(EMOM, 720, 59.9).key).toBe('minute:0')
    expect(segmentAt(EMOM, 720, 60)).toMatchObject({ key: 'minute:1', minute: 2, slot: 1 })
    expect(segmentAt(EMOM, 720, slots * 60).slot).toBe(0) // wieder von vorn
  })

  it('Tabata: Arbeit 20 s, Pause 10 s, 8 Runden, dann Blockpause von 60 s, dann Block 2', () => {
    expect(segmentAt(TABATA, 540, 0)).toMatchObject({ type: 'work', round: 1, block: 1, blocks: 2 })
    expect(segmentAt(TABATA, 540, 20)).toMatchObject({ type: 'rest', round: 1 })
    expect(segmentAt(TABATA, 540, 30)).toMatchObject({ type: 'work', round: 2 })
    expect(segmentAt(TABATA, 540, 239)).toMatchObject({ type: 'rest', round: 8, block: 1 })
    expect(segmentAt(TABATA, 540, 240)).toMatchObject({ type: 'blockRest', block: 1 })
    expect(segmentAt(TABATA, 540, 299).type).toBe('blockRest')
    expect(segmentAt(TABATA, 540, 300)).toMatchObject({ type: 'work', round: 1, block: 2 })
    expect(segmentAt(TABATA, 540, 539)).toMatchObject({ type: 'rest', round: 8, block: 2 })
  })

  it('describeTimer: Vorlauf, Lauf, Pause (Zeit steht), Ende', () => {
    const st = { status: 'active', startedAt: 10_000, pausedAt: null, durationSec: 720 }
    expect(describeTimer(AMRAP, st, 4_000)).toMatchObject({ phase: 'prep', prepRemainingSec: 6 })
    expect(describeTimer(AMRAP, st, 10_000)).toMatchObject({ phase: 'running', elapsedSec: 0, displaySec: 720 })
    expect(describeTimer(AMRAP, st, 70_000)).toMatchObject({ phase: 'running', elapsedSec: 60, remainingSec: 660, displaySec: 660 })
    const paused = { ...st, pausedAt: 70_000 }
    expect(describeTimer(AMRAP, paused, 500_000)).toMatchObject({ phase: 'paused', elapsedSec: 60 })
    expect(describeTimer(AMRAP, st, 10_000 + 720_000)).toMatchObject({ timedOut: true, remainingSec: 0 })
  })

  it('For time: Stoppuhr zeigt die vergangene Zeit; fertiger Stand bleibt stehen', () => {
    const st = { status: 'active', startedAt: 0, pausedAt: null, durationSec: 900 }
    expect(describeTimer(FOR_TIME, st, 125_000)).toMatchObject({ direction: 'up', displaySec: 125 })
    const done = { status: 'done', durationSec: 900, finalElapsedMs: 431_000 }
    expect(describeTimer(FOR_TIME, done, 9e9)).toMatchObject({ phase: 'done', displaySec: 431, timedOut: false })
    expect(describeTimer(FOR_TIME, { ...done, finalElapsedMs: 900_000 }, 0).timedOut).toBe(true)
    // Wie die laufende Anzeige abgerundet: 7:11,9 bleibt 7:11 (springt nach dem Stoppen nicht auf 7:12)
    expect(describeTimer(FOR_TIME, { ...done, finalElapsedMs: 431_900 }, 0).displaySec).toBe(431)
  })

  it('Gegenfall: ohne Timer (idle) ist alles leer; Uhrformat', () => {
    expect(describeTimer(AMRAP, { status: 'idle' }, 1).phase).toBe('idle')
    expect(describeTimer(AMRAP, null, 1).phase).toBe('idle')
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(725)).toBe('12:05')
    expect(formatClock(3725)).toBe('1:02:05')
  })

  it('Ring: Vorlauf zählt 10 s herunter, AMRAP den Rest der Gesamtzeit, EMOM/Tabata den Rest der Phase, For time den vergangenen Anteil', () => {
    const st = (over) => ({ status: 'active', startedAt: 10_000, pausedAt: null, ...over })
    // Vorlauf: 5 s von 10 übrig
    expect(ringShare(AMRAP, describeTimer(AMRAP, st({ durationSec: 720 }), 5_000), 720)).toBeCloseTo(0.5)
    // AMRAP: 180 s von 720 vorbei -> 75 % übrig
    expect(ringShare(AMRAP, describeTimer(AMRAP, st({ durationSec: 720 }), 190_000), 720)).toBeCloseTo(0.75)
    // EMOM: 15 s der Minute vorbei -> 75 %
    expect(ringShare(EMOM, describeTimer(EMOM, st({ durationSec: 720 }), 10_000 + 75_000), 720)).toBeCloseTo(0.75)
    // Tabata: 5 s Arbeit von 20 vorbei -> 75 %; in der Pause (25 s) 5 s von 10 -> 50 %
    expect(ringShare(TABATA, describeTimer(TABATA, st({ durationSec: 540 }), 10_000 + 5_000), 540)).toBeCloseTo(0.75)
    expect(ringShare(TABATA, describeTimer(TABATA, st({ durationSec: 540 }), 10_000 + 25_000), 540)).toBeCloseTo(0.5)
    // For time wächst: 450 s von 900 -> 50 %
    expect(ringShare(FOR_TIME, describeTimer(FOR_TIME, st({ durationSec: 900 }), 10_000 + 450_000), 900)).toBeCloseTo(0.5)
  })

  it('Ring: Pause friert ein, Ende ist voll, ungültige Werte bleiben im Bereich 0..1', () => {
    const paused = { status: 'active', startedAt: 0, pausedAt: 180_000, durationSec: 720 }
    expect(ringShare(AMRAP, describeTimer(AMRAP, paused, 9e9), 720)).toBeCloseTo(0.75)
    expect(ringShare(AMRAP, describeTimer(AMRAP, { status: 'done', durationSec: 720, finalElapsedMs: 720_000 }, 0), 720)).toBe(1)
    // For time: fertig vor dem Zeitlimit -> Ring bleibt beim vergangenen Anteil (431 s von 900), springt nicht auf voll
    expect(ringShare(FOR_TIME, describeTimer(FOR_TIME, { status: 'done', durationSec: 900, finalElapsedMs: 431_000 }, 0), 900)).toBeCloseTo(431 / 900)
    // Zeitlimit erreicht -> voll
    expect(ringShare(FOR_TIME, describeTimer(FOR_TIME, { status: 'done', durationSec: 900, finalElapsedMs: 900_000 }, 0), 900)).toBe(1)
    expect(ringShare(AMRAP, null, 720)).toBe(0)
    const huge = ringShare(FOR_TIME, describeTimer(FOR_TIME, { status: 'active', startedAt: 0, pausedAt: null, durationSec: 900 }, 9e9), 900)
    expect(huge).toBeLessThanOrEqual(1)
    expect(huge).toBeGreaterThanOrEqual(0)
  })
})
