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
import WodExerciseThumb from '../WodExerciseThumb.vue'
import ExerciseMediaOverlay from '../ExerciseMediaOverlay.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { getWodById } from '@/data/wods'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const tid = (w, id) => w.find(`[data-testid="${id}"]`)
let env

async function mountCard(exerciseId, { lang = 'de', amount = '8×', label = 'Burpee' } = {}) {
  env = makeEnv({ lang })
  const w = mount(WodExerciseCard, { ...mountOptions(env), props: { movement: { exerciseId, exercise: label.toLowerCase() }, amount, label } })
  // Katalog wird asynchron geladen: erst wenn der Platzhalter fürs Bild verschwunden ist (auch bei unbekannter Übung), stehen die Ergebnisse fest
  await vi.waitFor(() => expect(w.find('[data-testid="wod-ex-thumb-loading"]').exists()).toBe(false))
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

describe('Animation der Übung (Overlay): Tastatur, Platzhalter, Wechsel der Minute', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    document.body.innerHTML = ''
  })
  const sample = { id: '9999', _id: 'ex_9999', name_en: 'sample', thumbnailStaticUrl: '/exercises/static/180/9999.jpg' }

  it('Escape schließt nur die Animation und stoppt das Ereignis (das Fenster darunter bleibt offen); Fokus kommt zurück', async () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const w = mount(ExerciseMediaOverlay, { props: { exercise: sample, title: 'Sample' }, attachTo: document.body, global: { plugins: [makeEnv().i18n], stubs: { teleport: true } } })
    await flushPromises()
    expect(document.activeElement?.getAttribute('data-testid')).toBe('exercise-media-close') // Fokus im Fenster
    const outer = vi.fn()
    window.addEventListener('keydown', outer) // wie das Fenster darunter (AppModal hört am window zu)
    await tid(w, 'exercise-media').trigger('keydown', { key: 'Escape' })
    expect(w.emitted('close')).toHaveLength(1)
    expect(outer).not.toHaveBeenCalled() // Gegenfall: Escape erreicht das darunterliegende Fenster nicht
    window.removeEventListener('keydown', outer)
    w.unmount()
    expect(document.activeElement).toBe(opener) // Fokus zurück auf den Auslöser
  })

  it('Gegenfall: eine andere Taste schließt nichts', async () => {
    const w = mount(ExerciseMediaOverlay, { props: { exercise: sample, title: 'Sample' }, global: { plugins: [makeEnv().i18n], stubs: { teleport: true } } })
    await flushPromises()
    await tid(w, 'exercise-media').trigger('keydown', { key: 'a' })
    expect(w.emitted('close')).toBeUndefined()
  })

  it('nur Video vorhanden und nicht ladbar: Platzhalter statt leerem Bild oder erneutem Video', async () => {
    const onlyVideo = { id: '9998', _id: 'ex_9998', name_en: 'only video', mediaUrl: '/clip.mp4' }
    const w = mount(ExerciseMediaOverlay, { props: { exercise: onlyVideo, title: 'Only video' }, global: { plugins: [makeEnv().i18n], stubs: { teleport: true } } })
    await flushPromises()
    const video = w.find('video')
    if (video.exists()) await video.trigger('error')
    await flushPromises()
    expect(w.find('video').exists()).toBe(false)
    expect(w.find('img').attributes('src')).toBe('/exercises/play.svg')
  })

  it('Bildchen mit „external“ meldet nur „open“ und mountet selbst keine Animation', async () => {
    const env = makeEnv()
    const w = mount(WodExerciseThumb, { ...mountOptions(env), props: { exerciseId: '1160', name: 'Burpee', external: true } })
    await vi.waitFor(() => expect(tid(w, 'wod-ex-thumb').exists()).toBe(true))
    await tid(w, 'wod-ex-thumb').trigger('click')
    expect(w.emitted('open')).toHaveLength(1)
    expect(w.emitted('open')[0][0].name).toBe('Burpee')
    expect(tid(w, 'exercise-media').exists()).toBe(false)
  })

  it('EMOM: die Animation bleibt offen, wenn die nächste Minute andere Übungen zeigt', async () => {
    const env = makeEnv()
    const timer = useWodTimerStore()
    timer.clear()
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-02', 720)
    timer.startedAt -= 15_000 // Vorlauf (10 s) vorbei: Minute 1 läuft
    timer.tick()
    await vi.waitFor(() => expect(full.findAll('[data-testid="wod-ex-thumb"]').length).toBeGreaterThan(0))
    await full.findAll('[data-testid="wod-ex-thumb"]')[0].trigger('click')
    await flushPromises()
    expect(tid(full, 'exercise-media').exists()).toBe(true)
    const before = full.find('[data-testid="wod-timer-full-emom"]').text()
    timer.startedAt -= 70_000 // eine Minute weiter
    timer.tick()
    await flushPromises()
    expect(full.find('[data-testid="wod-timer-full-emom"]').text()).not.toBe(before) // die Minute hat gewechselt
    expect(tid(full, 'exercise-media').exists()).toBe(true) // Gegenfall zum Fehler: die Animation schließt sich nicht von allein
    timer.minimize()
    await flushPromises()
    expect(tid(full, 'exercise-media').exists()).toBe(false) // beim Minimieren der Großansicht schließt sie mit
    timer.clearMemory()
  })
})
