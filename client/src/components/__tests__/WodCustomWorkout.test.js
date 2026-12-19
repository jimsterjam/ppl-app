// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
const customApi = vi.hoisted(() => ({ listWodCustom: vi.fn(), saveWodCustom: vi.fn(), deleteWodCustom: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/api/wodCustom', () => customApi)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/components/HeaderBar.vue', () => ({ default: { props: ['title'], template: '<header class="header-stub">{{ title }}</header>' } }))

import WodTodayView from '../../views/WodTodayView.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { getWodById } from '@/data/wods'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { resetCustomWodRegistry, setCustomWodDefinitions } from '@/utils/customWodRegistry'
import { defaultDurationSec, segmentAt } from '@/utils/wodTimerPlan'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const ID = 'cwod_abcdefghij12'
const DEFS = {
  amrap: { wodId: ID, name: 'Mein Burner', format: 'amrap', resultType: 'rounds', durationMin: 10, movements: [{ exerciseId: '1160', exercise: 'burpee', reps: 8 }, { exerciseId: '9019', exercise: 'plank', seconds: 30 }] },
  emom: { wodId: ID, name: 'Mein EMOM', format: 'emom', resultType: 'none', durationMin: 6, minutes: [[{ exerciseId: '0549', exercise: 'kettlebell swing', reps: 12 }], [{ exerciseId: '0662', exercise: 'push-up', reps: 10 }]] },
  tabata: { wodId: ID, name: 'Mein Tabata', format: 'tabata', resultType: 'none', durationMin: 9, movements: [{ exerciseId: '1160', exercise: 'burpee' }, { exerciseId: '0514', exercise: 'jump squat' }] },
  forTime: { wodId: ID, name: 'Meine Zeit', format: 'forTime', resultType: 'time', rounds: 3, timeCapMin: 12, movements: [{ exerciseId: '0662', exercise: 'push-up', reps: 10 }] }
}

let timer
async function openToday(def = DEFS.amrap, { pro = true } = {}) {
  const env = makeEnv({ uid: 'irgendein-konto' })
  if (pro) useSubscriptionStore().subscription.plan = 'pro'
  setCustomWodDefinitions([def])
  timer = useWodTimerStore()
  timer.clear()
  useWodTodayStore().pick(def.wodId)
  const w = mount(WodTodayView, mountOptions(env))
  await flushPromises()
  return { env, w }
}

describe('Eigenes Workout im Alltag (Anzeige, Timer, Ergebnis)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('irgendein-konto')
    resetCustomWodRegistry()
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodLog.mockReset().mockImplementation(async (_t, log) => ({ status: 'ok', data: log }))
    customApi.listWodCustom.mockReset().mockResolvedValue({ status: 'ok', data: [] })
  })
  afterEach(() => { timer?.clearMemory(); document.body.innerHTML = '' })

  it('Seite „Workout des Tages“ zeigt Name und Übungen des eigenen Workouts, aber kein „Leichter/Schwerer“ der fertigen', async () => {
    const { w } = await openToday()
    expect(w.find('[data-testid="wod-today-name"]').text()).toBe('Mein Burner')
    expect(w.text()).toContain('8×')
    expect(w.text()).toContain('Burpee')
    expect(w.text()).toContain('30 s')
    expect(w.find('.wod-scale').exists()).toBe(false)
    expect(w.text()).not.toContain('wod.items')
  })

  it('Ergebnis speichern: Runden werden unter der ID des eigenen Workouts gesendet', async () => {
    const { w } = await openToday()
    await w.find('[data-testid="wod-rounds-plus"]').trigger('click')
    await w.find('[data-testid="wod-today-save"]').trigger('click')
    await flushPromises()
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
    expect(api.saveWodLog.mock.calls[0][1]).toMatchObject({ wodId: ID, rounds: 1 })
  })

  it('Pro-Konto bekommt nach dem Speichern keinen „Das war 1 von 30“-Hinweis', async () => {
    const { w } = await openToday()
    await w.find('[data-testid="wod-today-save"]').trigger('click')
    await flushPromises()
    expect(w.find('.wod-after-free-modal').exists()).toBe(false)
  })

  it('Gegenfall: Konto ohne Pro sieht ein eigenes Workout nicht, es gilt der Tagesvorschlag', async () => {
    const { w } = await openToday(DEFS.amrap, { pro: false })
    expect(w.find('[data-testid="wod-today-name"]').text()).not.toBe('Mein Burner')
    expect(w.text()).not.toContain('Mein Burner')
  })

  it('Timer: läuft mit der eigenen Dauer; Zeit-Format nutzt das Zeitlimit; Tabata die berechnete Dauer', () => {
    for (const [key, def] of Object.entries(DEFS)) {
      setCustomWodDefinitions([def])
      const wod = getWodById(ID)
      expect(wod, key).toMatchObject({ custom: true })
      expect(defaultDurationSec(wod), key).toBeGreaterThan(0)
    }
    setCustomWodDefinitions([DEFS.forTime])
    expect(defaultDurationSec(getWodById(ID))).toBe(12 * 60)
    setCustomWodDefinitions([DEFS.tabata])
    expect(defaultDurationSec(getWodById(ID))).toBe(9 * 60)
  })

  it('EMOM: jede Minute die nächste Aufgabe, danach reihum', () => {
    setCustomWodDefinitions([DEFS.emom])
    const wod = getWodById(ID)
    expect(segmentAt(wod, 360, 0).slot).toBe(0)
    expect(segmentAt(wod, 360, 61).slot).toBe(1)
    expect(segmentAt(wod, 360, 125).slot).toBe(0)
  })

  it('Timer startet für ein eigenes Workout und der Stand überlebt einen Neustart (Registry aus dem Gerätespeicher)', () => {
    setCustomWodDefinitions([DEFS.amrap])
    const store = useWodTimerStore(makeEnv({ uid: 'irgendein-konto' }).pinia)
    expect(store.start(ID, 600)).toBe(true)
    expect(store.wod?.name).toBe('Mein Burner')
    // Kaltstart: Arbeitsspeicher von Registry und Timer weg, nur der Gerätespeicher des Kontos bleibt
    resetCustomWodRegistry()
    store.clearMemory()
    store.hydrate()
    expect(store.status).toBe('active')
    expect(store.wod?.name).toBe('Mein Burner')
    store.clear()
  })

  it('Gegenfall: ist das eigene Workout nicht mehr da, wird ein gespeicherter Timer dazu verworfen', () => {
    setCustomWodDefinitions([DEFS.amrap])
    const store = useWodTimerStore(makeEnv({ uid: 'irgendein-konto' }).pinia)
    store.start(ID, 600)
    store.clearMemory()
    setCustomWodDefinitions([])
    store.hydrate()
    expect(store.status).toBe('idle')
  })
})
