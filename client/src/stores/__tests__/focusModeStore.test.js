// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const signal = vi.hoisted(() => vi.fn())
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: signal, ensureAudioUnlocked: vi.fn() }))

import { useFocusModeStore, TIMER_STATE_MAX_AGE_MS } from '../focusModeStore.js'

// Fokus-Modus (Absprache Jimmy 19.10.): Ansicht minimieren darf den Satz-Timer nicht beenden.
describe('Fokus-Modus: Ansicht und Satz-Timer', () => {
  let store
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-19T10:00:00Z'))
    setActivePinia(createPinia())
    store = useFocusModeStore()
    signal.mockClear()
  })
  afterEach(() => {
    store.close()
    vi.useRealTimers()
  })

  it('öffnen, minimieren und wieder öffnen', () => {
    expect(store.visible).toBe(false)
    store.open()
    expect(store.visible).toBe(true)
    store.minimize()
    expect(store.active).toBe(true)
    expect(store.visible).toBe(false)
    store.expand()
    expect(store.visible).toBe(true)
  })

  it('Minimieren beendet den laufenden Satz-Timer nicht, Schließen schon', () => {
    store.open()
    store.startTimer('1:0', 120)
    store.minimize()
    vi.advanceTimersByTime(40_000) // 10 s Countdown + 30 s Satz
    expect(store.timerRunning).toBe(true)
    expect(Math.round(store.remainingMs / 1000)).toBe(90)
    store.close()
    expect(store.timerStarted).toBe(false)
  })

  it('läuft ab, meldet den Satz einmal und spielt ein Signal', () => {
    store.open()
    store.startTimer('2:1', 10)
    vi.advanceTimersByTime(20_500) // 10 s Countdown + 10 s Satz
    expect(store.timerRunning).toBe(false)
    expect(store.consumeFinished()).toBe('2:1')
    expect(store.consumeFinished()).toBe('')
    const end = signal.mock.calls.filter(([a]) => a.kind === 'rest-end')
    expect(end).toHaveLength(1)
    // Geplantes Satzende als dueAt (Copilot PR 181): kommt die App später zurück, verwirft emitTimerSignal den Ton
    expect(end[0][0].dueAt).toBe(new Date('2026-10-19T10:00:20Z').getTime())
  })

  it('anhalten, weiter und Zeit anpassen', () => {
    store.startTimer('0:0', 60)
    vi.advanceTimersByTime(30_000) // 10 s Countdown + 20 s Satz
    store.pauseTimer()
    expect(store.timerRunning).toBe(false)
    expect(Math.round(store.remainingMs / 1000)).toBe(40)
    store.adjustTimer(15)
    expect(Math.round(store.remainingMs / 1000)).toBe(55)
    vi.advanceTimersByTime(5_000)
    expect(Math.round(store.remainingMs / 1000)).toBe(55)
    store.resumeTimer()
    vi.advanceTimersByTime(5_000)
    expect(Math.round(store.remainingMs / 1000)).toBe(50)
    store.adjustTimer(-300)
    expect(store.remainingMs).toBeGreaterThanOrEqual(1000)
  })

  // Absprache Jimmy 18.12.: vor jedem Zeit-Satz läuft immer ein 10-Sekunden-Countdown.
  describe('10-Sekunden-Countdown vor dem Satz', () => {
    it('startet mit 10 s Countdown, die Satzzeit läuft erst danach', () => {
      store.startTimer('0:0', 60)
      expect(store.inPrep).toBe(true)
      expect(Math.round(store.prepRemainingMs / 1000)).toBe(10)
      expect(Math.round(store.remainingMs / 1000)).toBe(60)
      vi.advanceTimersByTime(4_000)
      expect(Math.round(store.prepRemainingMs / 1000)).toBe(6)
      expect(Math.round(store.remainingMs / 1000)).toBe(60)
      vi.advanceTimersByTime(7_000)
      expect(store.inPrep).toBe(false)
      expect(store.prepRemainingMs).toBe(0)
      expect(Math.round(store.remainingMs / 1000)).toBe(59)
    })

    it('der Satz endet nicht während des Countdowns', () => {
      store.startTimer('0:0', 5)
      vi.advanceTimersByTime(12_000)
      expect(store.timerRunning).toBe(true)
      expect(store.finishedKey).toBe('')
    })

    it('spielt Zähltöne 3-2-1 und das Startsignal, aber kein Satzende zu früh', () => {
      store.startTimer('0:0', 30)
      vi.advanceTimersByTime(10_500)
      const kinds = signal.mock.calls.map(([a]) => a.kind)
      expect(kinds).toEqual(['countdown-3', 'countdown-2', 'countdown-1', 'round-start'])
    })

    it('Pause im Countdown hält den Countdown an und setzt ihn danach fort', () => {
      store.startTimer('0:0', 60)
      vi.advanceTimersByTime(4_000)
      store.pauseTimer()
      expect(store.inPrep).toBe(true)
      expect(Math.round(store.prepRemainingMs / 1000)).toBe(6)
      expect(Math.round(store.remainingMs / 1000)).toBe(60)
      vi.advanceTimersByTime(20_000)
      expect(Math.round(store.prepRemainingMs / 1000)).toBe(6)
      store.resumeTimer()
      vi.advanceTimersByTime(7_000)
      expect(store.inPrep).toBe(false)
      expect(Math.round(store.remainingMs / 1000)).toBe(59)
    })

    it('Zeit anpassen im Countdown ändert nur die Satzzeit', () => {
      store.startTimer('0:0', 60)
      vi.advanceTimersByTime(3_000)
      store.adjustTimer(15)
      expect(Math.round(store.prepRemainingMs / 1000)).toBe(7)
      expect(Math.round(store.remainingMs / 1000)).toBe(75)
      store.adjustTimer(-300)
      expect(store.remainingMs).toBeGreaterThanOrEqual(1000)
      expect(Math.round(store.prepRemainingMs / 1000)).toBe(7)
    })

    it('zurücksetzen löscht den Countdown', () => {
      store.startTimer('0:0', 60)
      store.clearTimer()
      expect(store.inPrep).toBe(false)
      expect(store.timerStarted).toBe(false)
    })
  })
})

// Fund 24.12.: Menüwechsel (Ansicht verlassen) setzte den Satz-Timer zurück.
describe('Fokus-Modus: Satz-Timer überlebt Seitenwechsel und Neustart', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T10:00:00Z'))
    localStorage.clear()
    setActivePinia(createPinia())
  })
  afterEach(async () => {
    useFocusModeStore().close()
    vi.useRealTimers()
    ;(await import('@/utils/userScopedStorage')).__resetUserScopedStorageForTests()
  })

  function startAndSuspend(workoutId = 'w1', key = '0:0', sec = 120) {
    const store = useFocusModeStore()
    store.bindWorkout(workoutId)
    store.open()
    store.startTimer(key, sec)
    store.suspend()
    return store
  }

  it('suspend() behält den laufenden Timer, close() beendet ihn', () => {
    const store = startAndSuspend()
    expect(store.active).toBe(false)
    expect(store.timerStarted).toBe(false)
    vi.advanceTimersByTime(40_000)
    expect(store.restoreTimer('w1')).toBe(true)
    expect(store.remainingMs).toBeGreaterThan(80_000)
    expect(store.remainingMs).toBeLessThanOrEqual(90_000)
    store.close()
    expect(store.timerStarted).toBe(false)
    expect(store.restoreTimer('w1')).toBe(false)
  })

  it('stellt den Timer nach App-Neustart wieder her', () => {
    const first = useFocusModeStore()
    first.bindWorkout('w1')
    first.startTimer('1:2', 120)
    vi.advanceTimersByTime(30_000)
    setActivePinia(createPinia())
    const fresh = useFocusModeStore()
    expect(fresh.restoreTimer('w1')).toBe(true)
    expect(fresh.timerKey).toBe('1:2')
    expect(fresh.timerRunning).toBe(true)
  })

  it('stellt einen pausierten Timer mit gleicher Restzeit wieder her', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startTimer('0:0', 120)
    vi.advanceTimersByTime(40_000)
    store.pauseTimer()
    const left = store.remainingMs
    store.suspend()
    vi.advanceTimersByTime(300_000)
    expect(store.restoreTimer('w1')).toBe(true)
    expect(store.timerRunning).toBe(false)
    expect(store.remainingMs).toBe(left)
  })

  it('wertet einen währenddessen abgelaufenen Timer als beendeten Satz (kein Neustart)', () => {
    startAndSuspend('w1', '1:2', 30)
    vi.advanceTimersByTime(120_000)
    const store = useFocusModeStore()
    expect(store.restoreTimer('w1')).toBe(false)
    expect(store.finishedKey).toBe('1:2')
    expect(store.timerStarted).toBe(false)
    expect(useFocusModeStore().restoreTimer('w1')).toBe(false)
  })

  it('meldet das Satzende per Ton, auch wenn die Ansicht währenddessen weg ist', () => {
    signal.mockClear()
    startAndSuspend('w1', '0:0', 30)
    expect(signal).not.toHaveBeenCalledWith(expect.objectContaining({ kind: 'rest-end' }))
    vi.advanceTimersByTime(45_000)
    expect(signal).toHaveBeenCalledWith(expect.objectContaining({ kind: 'rest-end' }))
  })

  it('kein Ton nach Rückkehr in einen noch laufenden Timer', () => {
    startAndSuspend('w1', '0:0', 30)
    signal.mockClear()
    const store = useFocusModeStore()
    store.restoreTimer('w1')
    vi.advanceTimersByTime(20_000)
    expect(signal).not.toHaveBeenCalledWith(expect.objectContaining({ eventKey: expect.stringMatching(/^set-end-0:0-\d+$/) }))
  })

  it('close() einer anderen Ansicht löscht den gemerkten Timer NICHT (Gegenannahme)', () => {
    const store = startAndSuspend('draft', '0:0', 600)
    store.close() // z. B. abgeschlossenes Workout in der Historie wird geöffnet und verlassen
    expect(store.restoreTimer('draft')).toBe(true)
  })

  it('removeSavedTimer() (Workout abgebrochen) entfernt auch den suspendierten Timer', () => {
    const store = startAndSuspend('draft', '0:0', 600)
    store.removeSavedTimer()
    expect(store.restoreTimer('draft')).toBe(false)
  })

  it('verwirft Timer eines anderen Satzes und eines anderen Workouts', () => {
    startAndSuspend('w1', '1:2', 600)
    expect(useFocusModeStore().restoreTimer('w1', (k) => k === '9:9')).toBe(false)
    startAndSuspend('w1', '1:2', 600)
    expect(useFocusModeStore().restoreTimer('w2')).toBe(false)
  })

  it('verwirft den Timer eines anderen Kontos', async () => {
    const { setActiveUid } = await import('@/utils/userScopedStorage')
    setActiveUid('uid-a')
    startAndSuspend('draft', '0:0', 600)
    setActiveUid('uid-b')
    expect(useFocusModeStore().restoreTimer('draft')).toBe(false)
    // Konto A behält seinen Timer (je Konto ein Eintrag), Konto B hat keinen gelöscht
    setActiveUid('uid-a')
    expect(useFocusModeStore().restoreTimer('draft')).toBe(true)
  })

  it('verwirft einen Timer, der älter als ein Training ist (z. B. pausiert vergessen)', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startTimer('0:0', 600)
    vi.advanceTimersByTime(10_000)
    store.pauseTimer()
    store.suspend()
    vi.advanceTimersByTime(TIMER_STATE_MAX_AGE_MS + 1000)
    expect(store.restoreTimer('w1')).toBe(false)
  })

  it('fremdes Workout/falscher Satz löscht den gemerkten Timer nicht', () => {
    const store = startAndSuspend('w1', '0:0', 600)
    expect(store.restoreTimer('w2')).toBe(false)
    expect(store.restoreTimer('w1', () => false)).toBe(false)
    expect(store.restoreTimer('w1')).toBe(true)
  })
})

// Stoppuhr (Absprache Jimmy 25.12., z. B. Stationary Bike)
describe('Fokus-Modus: Stoppuhr', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-25T10:00:00Z'))
    localStorage.clear()
    setActivePinia(createPinia())
    signal.mockClear()
  })
  afterEach(async () => {
    useFocusModeStore().close()
    vi.useRealTimers()
    ;(await import('@/utils/userScopedStorage')).__resetUserScopedStorageForTests()
  })
  const PREP = 10_000

  it('10-Sekunden-Vorlauf wie bei der Haltezeit, danach zählt die Uhr hoch und endet nie von selbst', () => {
    const store = useFocusModeStore()
    store.startStopwatch('0:0', 0)
    expect(store.timerStarted).toBe(true)
    expect(store.inPrep).toBe(true)
    vi.advanceTimersByTime(4_000)
    expect(Math.round(store.prepRemainingMs / 1000)).toBe(6)
    expect(store.upElapsedMs).toBe(0)
    vi.advanceTimersByTime(PREP)
    expect(store.inPrep).toBe(false)
    vi.advanceTimersByTime(3 * 60 * 60 * 1000)
    expect(store.timerStarted).toBe(true)
    expect(store.finishedKey).toBe('')
    expect(Math.round(store.upElapsedMs / 1000)).toBe(3 * 3600 + 4)
  })

  it('Pause hält die Zeit an, Weiter läuft ab dort weiter', () => {
    const store = useFocusModeStore()
    store.startStopwatch('0:0', 0)
    vi.advanceTimersByTime(PREP + 30_000)
    store.pauseTimer()
    expect(store.timerRunning).toBe(false)
    vi.advanceTimersByTime(60_000)
    expect(Math.round(store.upElapsedMs / 1000)).toBe(30)
    store.resumeTimer()
    vi.advanceTimersByTime(10_000)
    expect(Math.round(store.upElapsedMs / 1000)).toBe(40)
  })

  it('mit Ziel: Zähltöne 3-2-1, am Ziel Endsignal und der Satz ist beendet (wie Dashboard-Timer)', () => {
    const store = useFocusModeStore()
    store.startStopwatch('0:0', 60)
    vi.advanceTimersByTime(PREP + 50_000)
    signal.mockClear()
    expect(store.finishedKey).toBe('')
    vi.advanceTimersByTime(11_000)
    const kinds = signal.mock.calls.map((c) => c[0].kind)
    expect(kinds).toEqual(['countdown-3', 'countdown-2', 'countdown-1', 'session-end'])
    expect(store.finishedKey).toBe('0:0')
    expect(store.durationSec).toBe(60)
    expect(store.countUp).toBe(false)
    expect(store.restoreTimer('w1')).toBe(false) // nichts Gemerktes mehr
  })

  it('Endsignal kommt auch bei Menüwechsel (suspend) zum Ziel (Fund Self-Review)', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startStopwatch('0:0', 60)
    vi.advanceTimersByTime(PREP + 20_000)
    signal.mockClear()
    store.suspend()
    vi.advanceTimersByTime(39_000)
    expect(signal).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2_000)
    expect(signal.mock.calls.map((c) => c[0].kind)).toEqual(['session-end'])
  })

  it('offene Stoppuhr (ohne Ziel) spielt nur den Vorlauf-Ton, kein Endsignal', () => {
    const store = useFocusModeStore()
    store.startStopwatch('0:0', 0)
    vi.advanceTimersByTime(PREP + 600_000)
    expect(signal.mock.calls.map((c) => c[0].kind)).not.toContain('session-end')
    expect(store.finishedKey).toBe('')
  })

  it('Pause im Vorlauf merkt den Rest, Weiter läuft ihn zu Ende (Fund Self-Review)', () => {
    const store = useFocusModeStore()
    store.startStopwatch('0:0', 0)
    vi.advanceTimersByTime(4_000)
    store.pauseTimer()
    vi.advanceTimersByTime(30_000)
    store.resumeTimer()
    expect(store.inPrep).toBe(true)
    expect(Math.round(store.prepRemainingMs / 1000)).toBe(6)
    vi.advanceTimersByTime(6_000 + 5_000)
    expect(store.inPrep).toBe(false)
    expect(Math.round(store.upElapsedMs / 1000)).toBe(5)
  })

  it('Pause im Vorlauf: Vorlauf bleibt aktiv (kein Stopp-Knopf) und übersteht Seitenwechsel (Copilot-Fund)', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startStopwatch('0:0', 0)
    vi.advanceTimersByTime(4_000)
    store.pauseTimer()
    expect(store.inPrep).toBe(true)
    expect(Math.round(store.prepRemainingMs / 1000)).toBe(6)
    store.suspend()
    vi.advanceTimersByTime(60_000)
    expect(store.restoreTimer('w1')).toBe(true)
    expect(store.inPrep).toBe(true)
    expect(Math.round(store.prepRemainingMs / 1000)).toBe(6)
    store.resumeTimer()
    vi.advanceTimersByTime(6_000 + 3_000)
    expect(store.inPrep).toBe(false)
    expect(Math.round(store.upElapsedMs / 1000)).toBe(3)
  })

  it('Ziel lässt sich verschieben, nie unter 10 Sekunden; offene Stoppuhr hat kein Ziel', () => {
    const store = useFocusModeStore()
    store.startStopwatch('0:0', 600)
    store.adjustTimer(-60)
    expect(store.upTargetSec).toBe(540)
    store.adjustTimer(-100_000)
    expect(store.upTargetSec).toBe(10)
    store.clearTimer()
    store.startStopwatch('0:0', 0)
    store.adjustTimer(60)
    expect(store.upTargetSec).toBe(0)
  })

  it('überlebt Seitenwechsel: Zeit läuft während der Abwesenheit weiter', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startStopwatch('0:0', 0)
    vi.advanceTimersByTime(PREP + 20_000)
    store.suspend()
    expect(store.timerStarted).toBe(false)
    vi.advanceTimersByTime(100_000)
    expect(store.restoreTimer('w1')).toBe(true)
    expect(store.countUp).toBe(true)
    expect(store.timerRunning).toBe(true)
    expect(Math.round(store.upElapsedMs / 1000)).toBe(120)
  })

  it('Ziel während der Abwesenheit erreicht: Satz gilt als gemacht (Abschluss über finishedKey), kein Neustart', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startStopwatch('0:0', 60)
    vi.advanceTimersByTime(PREP + 20_000)
    store.suspend()
    vi.advanceTimersByTime(200_000)
    expect(store.restoreTimer('w1')).toBe(false)
    expect(store.finishedKey).toBe('0:0')
    expect(store.durationSec).toBe(60)
    expect(store.timerStarted).toBe(false)
  })

  it('pausierte Stoppuhr behält ihre Zeit über den Seitenwechsel', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startStopwatch('0:0', 0)
    vi.advanceTimersByTime(PREP + 20_000)
    store.pauseTimer()
    store.suspend()
    vi.advanceTimersByTime(100_000)
    expect(store.restoreTimer('w1')).toBe(true)
    expect(store.timerRunning).toBe(false)
    expect(Math.round(store.upElapsedMs / 1000)).toBe(20)
  })

  it('Gegenannahme: anderes Workout, anderer Satz, anderes Konto und zu alt werden nicht übernommen', async () => {
    const { setActiveUid } = await import('@/utils/userScopedStorage')
    setActiveUid('uid-a')
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startStopwatch('0:0', 0)
    store.suspend()
    expect(store.restoreTimer('w2')).toBe(false)
    expect(store.restoreTimer('w1', () => false)).toBe(false)
    setActiveUid('uid-b')
    expect(useFocusModeStore().restoreTimer('w1')).toBe(false)
    setActiveUid('uid-a')
    vi.advanceTimersByTime(TIMER_STATE_MAX_AGE_MS + 1000)
    expect(useFocusModeStore().restoreTimer('w1')).toBe(false)
  })

  it('close() beendet die Stoppuhr und löscht den gemerkten Stand; Haltezeit-Timer bleibt unverändert', () => {
    const store = useFocusModeStore()
    store.bindWorkout('w1')
    store.startStopwatch('0:0', 0)
    store.close()
    expect(store.countUp).toBe(false)
    expect(store.restoreTimer('w1')).toBe(false)
    store.startTimer('0:0', 30)
    expect(store.countUp).toBe(false)
    expect(store.inPrep).toBe(true)
  })
})
