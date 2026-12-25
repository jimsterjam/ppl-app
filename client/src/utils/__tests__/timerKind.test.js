// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { getTimerKind, setTimerKind, defaultTimerKind, stopwatchTargetSeconds, STOPWATCH_DEFAULT_TARGET_SECONDS } from '../timerKind.js'
import { setActiveUid, __resetUserScopedStorageForTests } from '../userScopedStorage.js'

describe('Timer-Art je Übung (Stoppuhr)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('uid-a')
  })

  it('Cardio startet als Stoppuhr (hochzählen), alles andere wie bisher als Haltezeit', () => {
    expect(defaultTimerKind({ muscleGroup: 'Cardio' })).toBe('up')
    expect(getTimerKind({ exerciseId: 'bike', muscleGroup: 'Cardio' })).toBe('up')
    expect(getTimerKind({ exerciseId: 'plank', muscleGroup: 'Core' })).toBe('hold')
  })

  it('merkt die Wahl je Übung', () => {
    setTimerKind({ exerciseId: 'bike', muscleGroup: 'Cardio' }, 'down')
    expect(getTimerKind({ exerciseId: 'bike', muscleGroup: 'Cardio' })).toBe('down')
    expect(getTimerKind({ exerciseId: 'row', muscleGroup: 'Cardio' })).toBe('up')
  })

  it('Gegenannahme: zweites Konto sieht die Wahl des ersten nicht; ungültige Werte werden ignoriert', () => {
    setTimerKind({ exerciseId: 'bike', muscleGroup: 'Cardio' }, 'down')
    setActiveUid('uid-b')
    expect(getTimerKind({ exerciseId: 'bike', muscleGroup: 'Cardio' })).toBe('up')
    setTimerKind({ exerciseId: 'bike', muscleGroup: 'Cardio' }, 'unsinn')
    expect(getTimerKind({ exerciseId: 'bike', muscleGroup: 'Cardio' })).toBe('up')
  })

  it('Zielzeit: gespeicherte Satzzeit ab 1 Minute, sonst 20 Minuten', () => {
    expect(stopwatchTargetSeconds({ durationSeconds: 900 })).toBe(900)
    expect(stopwatchTargetSeconds({ durationSeconds: 45 })).toBe(STOPWATCH_DEFAULT_TARGET_SECONDS)
    expect(stopwatchTargetSeconds({ durationSeconds: null })).toBe(STOPWATCH_DEFAULT_TARGET_SECONDS)
    expect(stopwatchTargetSeconds({ durationSeconds: 99999 })).toBe(3600)
  })
})
