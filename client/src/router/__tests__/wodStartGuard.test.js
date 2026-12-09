// Läuft das Workout des Tages, startet kein neues Workout (Absprache Jimmy 09.12.)
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, createWebHistory: () => actual.createMemoryHistory() }
})
vi.mock('@/utils/firebaseAuth', () => ({
  useFirebaseAuth: () => { throw new Error('Firebase not initialized') },
  isEffectivelyEmailVerified: () => false
}))
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: vi.fn(), ensureAudioUnlocked: vi.fn() }))
vi.mock('@/utils/restEndSignal', () => ({ scheduleRestEndSignal: vi.fn().mockResolvedValue('alarm'), cancelRestEndSignal: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/keepAwakeGuard', () => ({ acquireKeepAwake: vi.fn().mockResolvedValue(undefined), releaseKeepAwake: vi.fn().mockResolvedValue(undefined) }))

import { useWodTimerStore } from '@/stores/wodTimerStore'
import { WORKOUT_START_ROUTES } from '@/utils/wodStartGuard'
import { __resetUserScopedStorageForTests, setActiveUid } from '@/utils/userScopedStorage'

let router
let timer

beforeEach(async () => {
  const mem = new Map()
  vi.stubGlobal('localStorage', { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) })
  __resetUserScopedStorageForTests()
  setActiveUid('uid-a')
  setActivePinia(createPinia())
  timer = useWodTimerStore()
  timer.clear()
  ;({ default: router } = await import('../index.js'))
  await router.push('/privacy') // von einer bekannten Seite aus starten
})

describe('Sperre neuer Workouts beim laufenden Workout des Tages', () => {
  it('die Sperre gilt für den Builder und den Schnell-Generator', () => {
    expect(WORKOUT_START_ROUTES).toEqual(['workout-builder', 'quick-workout-generator'])
  })

  it('läuft der Timer, bleibt die Navigation auf der aktuellen Seite und der Hinweis wird ausgelöst', async () => {
    timer.start('wod-03', 900)
    for (const name of WORKOUT_START_ROUTES) {
      const before = timer.startBlockedTick
      await router.push({ name })
      expect(router.currentRoute.value.name).toBe('privacy')
      expect(timer.startBlockedTick).toBe(before + 1)
    }
  })

  it('Gegenfall: ohne laufenden Timer wird nichts gesperrt und kein Hinweis ausgelöst', async () => {
    await router.push({ name: 'workout-builder' })
    expect(timer.startBlockedTick).toBe(0)
  })

  it('Gegenfall: andere Seiten (Statistik, Entwurf fortsetzen) sind bei laufendem Timer nicht betroffen', async () => {
    timer.start('wod-03', 900)
    await router.push({ name: 'legal' })
    expect(router.currentRoute.value.name).toBe('legal')
    await router.push({ name: 'workout-detail', params: { id: 'abc' } })
    expect(timer.startBlockedTick).toBe(0)
  })
})
