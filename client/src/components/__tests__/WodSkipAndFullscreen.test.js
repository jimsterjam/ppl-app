// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: vi.fn(), ensureAudioUnlocked: vi.fn() }))
vi.mock('@/utils/restEndSignal', () => ({ scheduleRestEndSignal: vi.fn().mockResolvedValue('alarm'), cancelRestEndSignal: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/keepAwakeGuard', () => ({ acquireKeepAwake: vi.fn().mockResolvedValue(undefined), releaseKeepAwake: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/stores/timerStore', () => ({ useTimerStore: () => ({ config: { countdownSoundType: 'box-gong' } }) }))
vi.mock('@/stores/restTimerStore', () => ({ useRestTimerStore: () => ({ soundId: 'default', isRunning: false }) }))

import WodDailyRow from '../WodDailyRow.vue'
import WodDetailModal from '../WodDetailModal.vue'
import WodTimerFullscreen from '../WodTimerFullscreen.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { wodForDate, wodForDateWithOffset } from '@/utils/wodDaily'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodSkipStore } from '@/stores/wodSkipStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const T0 = new Date(2026, 11, 7, 12, 0, 0).getTime()
const tid = (w, id) => w.find(`[data-testid="${id}"]`)
let env
let timer

describe('Anderes Workout vorschlagen und Großansicht des Timers', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodLog.mockReset().mockImplementation(async (_t, log) => ({ status: 'ok', data: log }))
    env = makeEnv()
    timer = useWodTimerStore()
    timer.clear()
    useWodSkipStore().reset()
  })
  afterEach(() => { timer.clearMemory(); vi.useRealTimers(); document.body.innerHTML = '' })

  it('Skip: ändert das Workout der Zeile, Zurück stellt den Vorschlag von heute wieder her', async () => {
    const row = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const normal = wodForDate(new Date())
    const nameOf = (w) => env.i18n.global.t(`wod.items.${w.key}.name`)
    expect(row.text()).toContain(nameOf(normal))
    await tid(row, 'wod-row').trigger('click')
    await flushPromises()
    await tid(row, 'wod-skip').trigger('click')
    await flushPromises()
    const next = wodForDateWithOffset(new Date(), 1)
    expect(row.text()).toContain(nameOf(next))
    expect(row.text()).not.toContain(nameOf(normal))
    await tid(row, 'wod-skip-back').trigger('click')
    await flushPromises()
    expect(row.text()).toContain(nameOf(normal))
    expect(tid(row, 'wod-skip-back').exists()).toBe(false)
  })

  it('Gegenfall: gesperrt, solange ein Timer läuft oder sein Ergebnis offen ist; ohne allow-skip oder beim Bearbeiten gar nicht da', async () => {
    const m = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-01', allowSkip: true } })
    await flushPromises()
    expect(tid(m, 'wod-skip').attributes('disabled')).toBeUndefined()
    timer.start('wod-01', 600)
    timer.minimize() // Großansicht schließt das Fenster, hier nur der Zustand
    await flushPromises()
    expect(tid(m, 'wod-skip').attributes('disabled')).toBeDefined()
    expect(tid(m, 'wod-skip-blocked').exists()).toBe(true)
    timer.finish()
    await flushPromises()
    expect(tid(m, 'wod-skip').attributes('disabled')).toBeDefined() // fertig, aber nicht gespeichert
    // ohne allow-skip (Verlauf) und beim Bearbeiten: kein Knopf
    const history = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-01' } })
    await flushPromises()
    expect(tid(history, 'wod-skip').exists()).toBe(false)
    const edit = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-01', allowSkip: true, editLog: { clientId: 'wl_x', wodId: 'wod-01', date: '2026-12-01', rounds: 5, note: '' } } })
    await flushPromises()
    expect(tid(edit, 'wod-skip').exists()).toBe(false)
  })

  it('Start des Timers öffnet die Großansicht (Fenster macht Platz); Übersicht minimiert, der Timer läuft weiter', async () => {
    const full = mount(WodTimerFullscreen, mountOptions(env))
    const row = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const id = wodForDate(new Date()).id
    await tid(row, 'wod-row').trigger('click')
    await flushPromises()
    expect(row.find('.wod-modal').exists()).toBe(true)
    timer.start(id, 600)
    await flushPromises()
    expect(tid(full, 'wod-timer-full').exists()).toBe(true)
    expect(row.find('.wod-modal').exists()).toBe(false)
    expect(tid(full, 'wod-timer-full-time').text()).not.toBe('')
    await tid(full, 'wod-timer-full-minimize').trigger('click')
    expect(tid(full, 'wod-timer-full').exists()).toBe(false)
    expect(timer.status).toBe('active')
    // Zeile zeigt den Stand; Tippen führt zurück in die Großansicht statt ins Fenster
    expect(tid(row, 'wod-row-meta').text()).toContain('Gleich')
    await tid(row, 'wod-row').trigger('click')
    await flushPromises()
    expect(tid(full, 'wod-timer-full').exists()).toBe(true)
    expect(row.find('.wod-modal').exists()).toBe(false)
  })

  it('Großansicht: Vorlauf, Lauf mit Aufgabe, Pause/Weiter; EMOM zeigt die Aufgabe der Minute, Tabata die Phase', async () => {
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-02', 12 * 60)
    await flushPromises()
    expect(tid(full, 'wod-timer-full-time').text()).toBe('10')
    vi.setSystemTime(T0 + 10_000 + 61_000)
    timer.tick()
    await flushPromises()
    expect(tid(full, 'wod-timer-full-emom').text()).toContain('Minute 2 von 12')
    // große Zahl = Rest der Minute (61 s vergangen -> 59 s), Gesamtzeit darunter
    expect(tid(full, 'wod-timer-full-time').text()).toBe('0:59')
    expect(full.text()).toContain('Gesamt verbleibend: 10:59')
    await tid(full, 'wod-timer-full-pause').trigger('click')
    expect(tid(full, 'wod-timer-full-label').text()).toBe('Pausiert')
    await tid(full, 'wod-timer-full-resume').trigger('click')
    timer.clear()
    vi.setSystemTime(T0)
    timer.start('wod-04', 540)
    vi.setSystemTime(T0 + 10_000 + 5_000)
    timer.tick()
    await flushPromises()
    expect(full.find('.ft').classes()).toContain('ft--work')
    vi.setSystemTime(T0 + 10_000 + 25_000)
    timer.tick()
    await flushPromises()
    expect(full.find('.ft').classes()).toContain('ft--rest')
    expect(tid(full, 'wod-timer-full-tabata').text()).toContain('Runde 1 von 8')
    expect(tid(full, 'wod-timer-full-time').text()).toBe('0:05') // Rest der Pause (Pause 20-30 s, 25 s vergangen)
  })

  it('For time: Aufgabe sichtbar, Fertig (auch pausiert, nicht im Vorlauf), Ergebnis eintragen öffnet das Fenster mit der Zeit', async () => {
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-03', 900)
    await flushPromises()
    expect(tid(full, 'wod-timer-full-done').exists()).toBe(false) // Gegenfall: im Vorlauf kein „Fertig“
    vi.setSystemTime(T0 + 10_000 + 60_000)
    timer.tick()
    await flushPromises()
    expect(full.text()).toContain('Push-up') // Aufgabe immer sichtbar
    await tid(full, 'wod-timer-full-pause').trigger('click')
    expect(tid(full, 'wod-timer-full-done').exists()).toBe(true) // auch pausiert
    await tid(full, 'wod-timer-full-resume').trigger('click')
    vi.setSystemTime(T0 + 10_000 + 431_000)
    timer.tick()
    await flushPromises()
    await tid(full, 'wod-timer-full-done').trigger('click')
    await flushPromises()
    expect(tid(full, 'wod-timer-full-time').text()).toBe('7:11')
    await tid(full, 'wod-timer-full-result').trigger('click')
    await flushPromises()
    expect(tid(full, 'wod-timer-full').exists()).toBe(false) // Großansicht minimiert
    expect(full.find('.wod-modal').exists()).toBe(true)
    expect(full.find('[data-testid="wod-minutes"]').element.value).toBe('7')
    expect(full.find('[data-testid="wod-seconds"]').element.value).toBe('11')
  })

  it('Beenden in der Großansicht fragt nach', async () => {
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-01', 600)
    await flushPromises()
    await tid(full, 'wod-timer-full-end').trigger('click')
    expect(tid(full, 'wod-timer-full-confirm').exists()).toBe(true)
    await tid(full, 'wod-timer-full-confirm-no').trigger('click')
    expect(timer.status).toBe('active')
    await tid(full, 'wod-timer-full-end').trigger('click')
    await tid(full, 'wod-timer-full-confirm-yes').trigger('click')
    expect(timer.status).toBe('idle')
    expect(tid(full, 'wod-timer-full').exists()).toBe(false)
  })

  it('Gegenfall: Konto ohne Freischaltung sieht keine Großansicht', async () => {
    timer.start('wod-01', 600)
    setActiveUid('someone-else')
    const other = makeEnv({ uid: 'someone-else' })
    const full = mount(WodTimerFullscreen, mountOptions(other))
    await flushPromises()
    expect(tid(full, 'wod-timer-full').exists()).toBe(false)
  })
})
