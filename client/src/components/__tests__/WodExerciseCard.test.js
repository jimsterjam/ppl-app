// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: vi.fn(), ensureAudioUnlocked: vi.fn() }))
vi.mock('@/utils/restEndSignal', () => ({ scheduleRestEndSignal: vi.fn().mockResolvedValue('alarm'), cancelRestEndSignal: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/keepAwakeGuard', () => ({ acquireKeepAwake: vi.fn().mockResolvedValue(undefined), releaseKeepAwake: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/stores/timerStore', () => ({ useTimerStore: () => ({ config: { countdownSoundType: 'box-gong' } }) }))
vi.mock('@/stores/restTimerStore', () => ({ useRestTimerStore: () => ({ soundId: 'default', isRunning: false }) }))

// Kein Netz im Test: die Video-Suche der Animation wird nicht wirklich abgefragt
vi.mock('@/utils/assetResolver', async (importOriginal) => ({ ...(await importOriginal()), resolveExerciseMedia: vi.fn().mockResolvedValue(undefined) }))

import WodExerciseCard from '../WodExerciseCard.vue'
import WodDetailModal from '../WodDetailModal.vue'
import WodTimerFullscreen from '../WodTimerFullscreen.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { getWodById } from '@/data/wods'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const tid = (w, id) => w.find(`[data-testid="${id}"]`)
let env

async function mountCard(exerciseId, { lang = 'de', amount = '8×', label = 'Burpee' } = {}) {
  env = makeEnv({ lang })
  const w = mount(WodExerciseCard, { ...mountOptions(env), props: { movement: { exerciseId, exercise: label.toLowerCase() }, amount, label } })
  // Katalog wird asynchron geladen
  await vi.waitFor(() => expect(w.find('[data-testid="wod-ex-desc"]').exists() || w.text().length > 0).toBe(true))
  await flushPromises()
  await flushPromises()
  return w
}

describe('WodExerciseCard (Übung im Fenster der Tages-Workouts)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    document.body.innerHTML = ''
  })

  it('zeigt Bild, Menge, Name, Erklärung auf zwei Zeilen und Equipment; „Erklärung“ klappt Beschreibung und Schritte (Du-Form) auf', async () => {
    const w = await mountCard('1160')
    expect(w.text()).toContain('8×')
    expect(w.text()).toContain('Burpee')
    expect(w.find('img').attributes('src')).toContain('1160')
    const desc = tid(w, 'wod-ex-desc')
    expect(desc.text()).toContain('Burpee ist eine Ganzkörperübung')
    expect(desc.classes()).toContain('wec-desc--clamp')
    expect(tid(w, 'wod-ex-steps').exists()).toBe(false)
    expect(w.text()).toContain('Equipment: Körpergewicht')
    await tid(w, 'wod-ex-toggle').trigger('click')
    expect(tid(w, 'wod-ex-desc').classes()).not.toContain('wec-desc--clamp')
    const steps = tid(w, 'wod-ex-steps')
    expect(steps.findAll('li')).toHaveLength(7)
    expect(steps.text()).toContain('Beginne im Stand')
    expect(steps.text()).not.toMatch(/\bSie\b|\bIhr/) // Gegenfall: nie die Sie-Fassung
    expect(tid(w, 'wod-ex-toggle').text()).toContain('Weniger')
    await tid(w, 'wod-ex-toggle').trigger('click')
    expect(tid(w, 'wod-ex-steps').exists()).toBe(false)
  })

  it('englisch: Beschreibung und Schritte aus dem Katalog', async () => {
    const w = await mountCard('1160', { lang: 'en' })
    expect(tid(w, 'wod-ex-desc').text()).toContain('The burpee is a full-body exercise')
    await tid(w, 'wod-ex-toggle').trigger('click')
    expect(tid(w, 'wod-ex-steps').text()).toContain('Start in a standing position')
    expect(tid(w, 'wod-ex-toggle').text()).toContain('Less')
  })

  it('Plank hat kein Foto: Strichfigur statt Bild, Du-Beschreibung', async () => {
    const w = await mountCard('9019', { amount: '40 s', label: 'Plank' })
    expect(tid(w, 'wod-ex-thumb').find('img').exists()).toBe(false)
    expect(tid(w, 'wod-ex-thumb').find('svg').exists()).toBe(true)
    expect(tid(w, 'wod-ex-desc').text()).toContain('Halteübung')
    expect(tid(w, 'wod-ex-desc').text()).not.toMatch(/Ihr/)
  })

  it('Tippen aufs Bild öffnet die Animation groß und lässt den Text zu; Schließen schließt sie', async () => {
    const w = await mountCard('1160')
    await tid(w, 'wod-ex-thumb').trigger('click')
    await flushPromises()
    // (Teleport ist im Test eingebettet)
    expect(tid(w, 'exercise-media').exists()).toBe(true)
    expect(tid(w, 'wod-ex-steps').exists()).toBe(false) // Gegenfall: das Bild klappt den Text nicht auf
    await tid(w, 'exercise-media-close').trigger('click')
    await flushPromises()
    expect(tid(w, 'exercise-media').exists()).toBe(false)
  })

  it('Gegenfall: unbekannte Übung zeigt Menge und Name, aber kein Bild, keine Erklärung und stürzt nicht ab', async () => {
    const w = await mountCard('4242', { amount: '5×', label: 'Mystery Move' })
    expect(w.text()).toContain('Mystery Move')
    expect(tid(w, 'wod-ex-thumb').exists()).toBe(false)
    expect(tid(w, 'wod-ex-desc').exists()).toBe(false)
    expect(tid(w, 'wod-ex-toggle').exists()).toBe(false)
  })
})

describe('Übungen im Fenster und in der Großansicht des Timers', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    document.body.innerHTML = ''
  })

  it('das Fenster zeigt zu jeder Übung des Workouts eine Karte mit Bild', async () => {
    env = makeEnv()
    const wod = getWodById('wod-01')
    const w = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-01' } })
    await vi.waitFor(() => expect(w.findAll('[data-testid="wod-ex-thumb"]').length).toBe(wod.movements.length))
    expect(w.findAll('[data-testid="wod-ex-card"]')).toHaveLength(wod.movements.length)
  })

  it('EMOM: Karten je Minute (alle Übungen der Minuten)', async () => {
    env = makeEnv()
    const wod = getWodById('wod-02')
    const w = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-02' } })
    await vi.waitFor(() => expect(w.findAll('[data-testid="wod-ex-card"]')).toHaveLength(wod.minutes.flat().length))
  })

  it('Großansicht des Timers: kleines Bild neben jeder Übung, Tippen öffnet die Animation über der Großansicht', async () => {
    env = makeEnv()
    const timer = useWodTimerStore()
    timer.clear()
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-01', 600)
    const wod = getWodById('wod-01')
    await vi.waitFor(() => expect(full.findAll('[data-testid="wod-ex-thumb"]').length).toBe(wod.movements.length))
    await full.findAll('[data-testid="wod-ex-thumb"]')[0].trigger('click')
    await flushPromises()
    expect(tid(full, 'exercise-media').exists()).toBe(true)
    expect(timer.status).toBe('active') // Gegenfall: die Animation beendet den Timer nicht
    timer.clearMemory()
  })
})
