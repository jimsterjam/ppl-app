// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const m = vi.hoisted(() => ({
  emit: vi.fn(), unlock: vi.fn(), schedule: vi.fn().mockResolvedValue('alarm'), cancel: vi.fn().mockResolvedValue(undefined),
  acquire: vi.fn().mockResolvedValue(undefined), release: vi.fn().mockResolvedValue(undefined)
}))
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: m.emit, ensureAudioUnlocked: m.unlock }))
vi.mock('@/utils/restEndSignal', () => ({ scheduleRestEndSignal: m.schedule, cancelRestEndSignal: m.cancel }))
vi.mock('@/utils/keepAwakeGuard', () => ({ acquireKeepAwake: m.acquire, releaseKeepAwake: m.release }))
vi.mock('@/stores/timerStore', () => ({ useTimerStore: () => ({ config: { countdownSoundType: 'box-gong' } }) }))
const rest = vi.hoisted(() => ({ isRunning: false, soundId: 'default' }))
vi.mock('@/stores/restTimerStore', () => ({ useRestTimerStore: () => rest }))

import { useWodTimerStore } from '../wodTimerStore'
import { __resetUserScopedStorageForTests, readPref, setActiveUid } from '@/utils/userScopedStorage'

const T0 = 1_000_000
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
const kinds = () => m.emit.mock.calls.map((c) => c[0].kind)
let store

describe('wodTimerStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    const mem = new Map()
    vi.stubGlobal('localStorage', { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) })
    __resetUserScopedStorageForTests()
    setActiveUid('uid-a')
    rest.isRunning = false
    Object.values(m).forEach((fn) => fn.mockClear())
    setActivePinia(createPinia())
    store = useWodTimerStore()
    store.clear()
    Object.values(m).forEach((fn) => fn.mockClear())
  })
  afterEach(() => { store.clearMemory(); vi.useRealTimers() })

  it('Start: 10 s Vorlauf, Wecker für das Ende (Ende = Start + Vorlauf + Dauer), Bildschirm bleibt an, Stand gespeichert', async () => {
    expect(store.start('wod-01', 12 * 60, T0)).toBe(true)
    expect(store.view.phase).toBe('prep')
    expect(store.view.prepRemainingSec).toBe(10)
    await settle()
    expect(m.schedule).toHaveBeenCalledTimes(1)
    expect(m.schedule.mock.calls[0][0]).toBe(T0 + 10_000 + 12 * 60_000)
    expect(m.acquire).toHaveBeenCalledWith('wod-timer')
    expect(readPref('wod-timer-v1')).toContain('wod-01')
  })

  it('Vorlauf: Signal bei 3, 2, 1, dann Startsignal; jedes Signal nur einmal', () => {
    store.start('wod-01', 720, T0)
    for (let ms = 0; ms <= 10_600; ms += 250) store.tick(T0 + ms)
    expect(kinds()).toEqual(['countdown-3', 'countdown-2', 'countdown-1', 'round-start'])
  })

  it('EMOM: zu jeder neuen Minute ein Signal; Ende mit Abschluss-Signal und Zustand "done"', async () => {
    store.start('wod-02', 3 * 60, T0)
    const start = T0 + 10_000
    store.tick(start + 500) // Start
    m.emit.mockClear()
    store.tick(start + 59_000)
    expect(m.emit).not.toHaveBeenCalled()
    store.tick(start + 60_200)
    expect(kinds()).toEqual(['round-start'])
    m.emit.mockClear()
    store.tick(start + 3 * 60_000 + 100)
    await settle()
    expect(kinds()).toContain('session-end')
    expect(store.status).toBe('done')
    expect(store.finalElapsedMs).toBe(3 * 60_000)
    expect(m.cancel).toHaveBeenCalled() // Wecker zurückgenommen, sonst klingelt er zusätzlich
    expect(m.release).toHaveBeenCalledWith('wod-timer')
  })

  it('Tabata: Wechsel Arbeit -> Pause gibt ein leises Signal, Arbeit -> Startsignal', () => {
    store.start('wod-04', 540, T0)
    const start = T0 + 10_000
    store.tick(start + 100)
    m.emit.mockClear()
    store.tick(start + 20_100) // Pause
    store.tick(start + 30_100) // Arbeit
    expect(kinds()).toEqual(['rest-warn', 'round-start'])
  })

  it('Pause: Zeit steht, Wecker zurückgenommen; Weiter: verstrichene Zeit bleibt, Wecker neu für das spätere Ende', async () => {
    store.start('wod-01', 720, T0)
    const start = T0 + 10_000
    store.tick(start + 60_000)
    store.pause(start + 60_000)
    await settle()
    expect(store.view.phase).toBe('paused')
    expect(m.cancel).toHaveBeenCalled()
    store.tick(start + 300_000) // läuft nichts weiter
    expect(store.view.elapsedSec).toBe(60)
    m.schedule.mockClear()
    store.resume(start + 300_000)
    store.tick(start + 300_000)
    await settle()
    expect(store.view.elapsedSec).toBe(60)
    expect(m.schedule.mock.calls[0][0]).toBe(start + 300_000 + 660_000)
  })

  it('For time: "Fertig" hält die Zeit fest (ohne Abschluss-Signal); Zeitlimit beendet mit Signal', () => {
    store.start('wod-03', 15 * 60, T0)
    const start = T0 + 10_000
    store.tick(start + 1_000)
    m.emit.mockClear()
    store.finish(start + 431_000)
    expect(store.status).toBe('done')
    expect(store.finalElapsedMs).toBe(431_000)
    expect(kinds()).not.toContain('session-end')
    store.clear()
    store.start('wod-03', 60, T0)
    store.tick(T0 + 10_000 + 61_000)
    expect(store.status).toBe('done')
    expect(store.finalElapsedMs).toBe(60_000)
    expect(kinds()).toContain('session-end')
  })

  it('Gegenfall: läuft schon ein Timer, startet kein zweiter; ohne Konto startet nichts; Tabata-Dauer bleibt fest', () => {
    expect(store.start('wod-01', 720, T0)).toBe(true)
    expect(store.start('wod-03', 900, T0)).toBe(false)
    store.clear()
    store.start('wod-04', 5 * 60, T0)
    expect(store.durationSec).toBe(540)
    store.clear()
    setActiveUid('')
    expect(store.start('wod-01', 720, T0)).toBe(false)
  })

  it('Wiederherstellen: laufender Timer wird fortgesetzt; war das Ende schon vorbei, wird er still beendet', () => {
    const now = Date.now()
    store.start('wod-01', 600, now)
    store.clearMemory()
    store.hydrate()
    expect(store.status).toBe('active')
    expect(store.wodId).toBe('wod-01')
    // App war zu: nach dem Ende wiederherstellen -> done, ohne Signal
    store.clearMemory()
    vi.setSystemTime(now + 11 * 60_000 + 10_000)
    m.emit.mockClear()
    store.hydrate()
    expect(store.status).toBe('done')
    expect(m.emit).not.toHaveBeenCalled()
  })

  it('Gegenfall Kontowechsel: ein zweites Konto sieht den Timer nicht, der Wecker des ersten wird zurückgenommen', async () => {
    store.start('wod-01', 600, Date.now())
    m.cancel.mockClear()
    setActiveUid('uid-b')
    store.resetForUserChange()
    await settle()
    expect(store.status).toBe('idle')
    expect(m.cancel).toHaveBeenCalled()
    store.hydrate()
    expect(store.status).toBe('idle')
    expect(readPref('wod-timer-v1')).toBe(null)
    // Das erste Konto hat seinen Stand weiter
    setActiveUid('uid-a')
    expect(readPref('wod-timer-v1')).toContain('wod-01')
    store.hydrate()
    expect(store.status).toBe('active')
  })

  it('Abbrechen (clear): Timer weg, Wecker zurückgenommen, gespeicherter Stand gelöscht', async () => {
    store.start('wod-01', 600, T0)
    m.cancel.mockClear()
    store.clear()
    await settle()
    expect(store.status).toBe('idle')
    expect(m.cancel).toHaveBeenCalled()
    expect(readPref('wod-timer-v1')).toBe(null)
  })

  it('Abschnittssignale tragen den Beginn des Abschnitts als Zeitpunkt (sonst würden sie als verspätet verworfen)', () => {
    store.start('wod-04', 540, T0)
    const start = T0 + 10_000
    store.tick(start + 100)
    m.emit.mockClear()
    store.tick(start + 20_100) // Pause beginnt bei 20 s
    store.tick(start + 30_100) // Arbeit beginnt bei 30 s
    const dues = m.emit.mock.calls.map((c) => c[0].dueAt)
    expect(dues).toEqual([start + 20_000, start + 30_000])
    expect(m.emit.mock.calls.every((c) => c[0].dueAt > start)).toBe(true)
  })

  it('Gegenfall Pausentimer: läuft die Satzpause, wird ihr Wecker nicht überschrieben und beim Pausieren nicht zurückgenommen', async () => {
    rest.isRunning = true
    store.start('wod-01', 720, T0)
    expect(m.schedule).not.toHaveBeenCalled()
    store.pause(T0 + 20_000)
    expect(m.cancel).not.toHaveBeenCalled()
    store.clear()
    expect(m.cancel).not.toHaveBeenCalled()
  })

  it('Pause und Weiter im Vorlauf: Ansage 3-2-1 erklingt nicht doppelt', () => {
    store.start('wod-01', 720, T0)
    store.tick(T0 + 7_100) // 3
    store.pause(T0 + 7_200)
    store.resume(T0 + 20_000)
    store.tick(T0 + 20_100)
    const threes = m.emit.mock.calls.filter((c) => c[0].kind === 'countdown-3')
    expect(threes).toHaveLength(1)
  })

  it('Fertig kurz vor dem Zeitlimit gilt nicht als Zeitlimit erreicht', () => {
    store.start('wod-03', 12 * 60, T0)
    store.finish(T0 + 10_000 + 719_700)
    expect(store.view.timedOut).toBe(false)
  })

  it('Gegenfall Satzpause nach dem Start: Pause/Abbruch des Workout-Timers nimmt den Wecker der Satzpause nicht zurück', async () => {
    store.start('wod-01', 720, T0)
    rest.isRunning = true // Satzpause hat den Wecker inzwischen übernommen
    m.cancel.mockClear()
    store.pause(T0 + 20_000)
    expect(m.cancel).not.toHaveBeenCalled()
  })

  it('Hintergrund: beim Verlassen der App wird der Ende-Wecker frisch gesetzt (falls eine Satzpause ihn ersetzt hat)', async () => {
    store.start('wod-01', 720, T0)
    await settle()
    m.schedule.mockClear()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(m.schedule).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  })

  it('Abbrechen und sofort neu starten: die alte Stornierung wird vor dem neuen Planen fertig (nie danach)', async () => {
    const order = []
    let releaseCancel
    m.cancel.mockImplementationOnce(() => new Promise((resolve) => { releaseCancel = () => { order.push('cancel-done'); resolve() } }))
    m.schedule.mockImplementation(async () => { order.push('schedule'); return 'alarm' })
    store.start('wod-01', 720, T0)
    await settle()
    order.length = 0
    store.clear() // Stornierung hängt noch
    store.start('wod-03', 900, T0 + 1000)
    await settle()
    expect(order).toEqual([]) // Planen wartet auf die Stornierung
    releaseCancel()
    await settle()
    expect(order).toEqual(['cancel-done', 'schedule'])
  })

  it('Sperre für neue Workouts: nur solange der Timer dieses Kontos läuft (auch im Vorlauf und pausiert), nicht danach', () => {
    expect(store.blocksWorkoutStart()).toBe(false) // Leerlauf
    expect(store.noteBlockedWorkoutStart()).toBe(false)
    expect(store.startBlockedTick).toBe(0)
    store.start('wod-03', 15 * 60, T0)
    expect(store.blocksWorkoutStart()).toBe(true) // Vorlauf
    store.pause(T0 + 60_000)
    expect(store.blocksWorkoutStart()).toBe(true) // pausiert
    expect(store.noteBlockedWorkoutStart()).toBe(true)
    expect(store.startBlockedTick).toBe(1)
    store.resume(T0 + 90_000)
    store.finish(T0 + 5 * 60_000)
    expect(store.status).toBe('done')
    expect(store.blocksWorkoutStart()).toBe(false) // Gegenfall: fertig, Ergebnis steht noch aus – kein Wecker mehr offen
    expect(store.noteBlockedWorkoutStart()).toBe(false)
    expect(store.startBlockedTick).toBe(1)
  })

  it('Gegenfall: ein Timer eines anderen Kontos sperrt nicht (auch wenn die Sperre vorher schon gelesen wurde)', () => {
    store.start('wod-03', 15 * 60, T0)
    expect(store.blocksWorkoutStart()).toBe(true) // gelesen, solange Konto A aktiv ist
    setActiveUid('uid-b')
    expect(store.blocksWorkoutStart()).toBe(false)
    expect(store.noteBlockedWorkoutStart()).toBe(false)
  })
})

