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
import WodTimerFullscreen from '../WodTimerFullscreen.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { getWodById } from '@/data/wods'
import { wodForDate } from '@/utils/wodDaily'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const T0 = new Date(2026, 11, 7, 12, 0, 0).getTime()
const tid = (w, id) => w.find(`[data-testid="${id}"]`)
let env
let timer

describe('Großansicht des Timers und Dashboard-Zeile', () => {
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
    useWodTodayStore().reset()
  })
  afterEach(() => { timer.clearMemory(); vi.useRealTimers(); document.body.innerHTML = '' })

  it('Start des Timers öffnet die Großansicht (Fenster macht Platz); Übersicht minimiert, der Timer läuft weiter', async () => {
    const full = mount(WodTimerFullscreen, mountOptions(env))
    const row = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const id = wodForDate(new Date()).id
    timer.start(id, 600)
    await flushPromises()
    expect(tid(full, 'wod-timer-full').exists()).toBe(true)
    expect(tid(full, 'wod-timer-full-time').text()).not.toBe('')
    await tid(full, 'wod-timer-full-minimize').trigger('click')
    expect(tid(full, 'wod-timer-full').exists()).toBe(false)
    expect(timer.status).toBe('active')
    // Zeile zeigt den Stand; Tippen führt zurück in die Großansicht statt ins Fenster
    expect(tid(row, 'wod-row-meta').text()).toContain('Gleich')
    await tid(row, 'wod-row').trigger('click')
    await flushPromises()
    expect(tid(full, 'wod-timer-full').exists()).toBe(true)
    expect(env.router.currentRoute.value.name).toBe('dashboard') // Gegenfall: keine Seite, die Großansicht öffnet sich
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

  it('Fertig, aber Ergebnis offen: die Zeile sagt es und bleibt bei diesem Workout (auch nach Mitternacht erreichbar); Zurücksetzen fragt nach', async () => {
    const row = mount(WodDailyRow, mountOptions(env))
    const full = mount(WodTimerFullscreen, mountOptions(env))
    await flushPromises()
    const todayId = wodForDate(new Date()).id
    const other = todayId === 'wod-01' ? 'wod-02' : 'wod-01'
    const nameOf = (id) => env.i18n.global.t(`wod.items.${getWodById(id).key}.name`)
    // Timer des Vortags (anderes Workout) ist fertig, das Ergebnis noch nicht gespeichert
    timer.start(other, 600)
    timer.finish()
    timer.minimize()
    await flushPromises()
    expect(row.find('[data-testid="wod-row"]').attributes('data-wod-id')).toBe(other)
    expect(row.text()).not.toContain(nameOf(todayId))
    expect(tid(row, 'wod-row-meta').text()).toBe('Fertig · Ergebnis eintragen')
    await tid(row, 'wod-row').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-today') // Ergebnis eintragen / Zurücksetzen erreichbar (Seite zeigt das Workout des Timers)
    timer.clear()
    // Gegenfall: ohne offenen Timer zeigt die Zeile wieder das heutige Workout
    await flushPromises()
    expect(row.find('[data-testid="wod-row"]').attributes('data-wod-id')).toBe(todayId)
    timer.start(todayId, 600)
    timer.finish()
    await flushPromises()
    await tid(full, 'wod-timer-full-reset').trigger('click')
    expect(tid(full, 'wod-timer-full-confirm').exists()).toBe(true)
    expect(timer.status).toBe('done') // noch nichts verloren
    await tid(full, 'wod-timer-full-confirm-yes').trigger('click')
    expect(timer.status).toBe('idle')
  })

  it('Großansicht sperrt Seite und Navigation für Tastatur/VoiceOver (inert) und gibt Fokus und Bedienbarkeit beim Minimieren zurück', async () => {
    document.body.innerHTML = '<div id="app"><div class="route-view"><button id="starter">Start</button></div><div class="app-nav"></div><div class="toast-host"></div></div>'
    const starter = document.getElementById('starter')
    starter.focus()
    const full = mount(WodTimerFullscreen, { ...mountOptions(env), attachTo: document.body })
    timer.start('wod-01', 600)
    await flushPromises()
    expect(document.querySelector('.route-view').hasAttribute('inert')).toBe(true)
    expect(document.querySelector('.app-nav').hasAttribute('inert')).toBe(true)
    // Gegenfall: Meldungen und der Rest der App bleiben bedienbar
    expect(document.querySelector('.toast-host').hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(tid(full, 'wod-timer-full-minimize').element)
    await tid(full, 'wod-timer-full-minimize').trigger('click')
    await flushPromises()
    expect(document.querySelector('.route-view').hasAttribute('inert')).toBe(false)
    expect(document.querySelector('.app-nav').hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(starter)
    full.unmount()
  })

  it('Großansicht: Ring läuft ringsherum um die Zeit (Rest der Phase), Pause friert ihn ein', async () => {
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-02', 12 * 60)
    await flushPromises()
    const L = 2 * Math.PI * 46
    const offset = () => Number(full.find('.ft-ring-progress').attributes('stroke-dashoffset'))
    expect(tid(full, 'wod-timer-full-ring').attributes('role')).toBe('timer')
    expect(offset()).toBeCloseTo(0, 1) // Vorlauf: Ring noch voll
    vi.setSystemTime(T0 + 10_000 + 15_000) // 15 s der ersten Minute vorbei -> 75 % übrig
    timer.tick()
    await flushPromises()
    expect(offset()).toBeCloseTo(L * 0.25, 1)
    await tid(full, 'wod-timer-full-pause').trigger('click')
    vi.setSystemTime(T0 + 10_000 + 40_000)
    timer.tick()
    await flushPromises()
    expect(offset()).toBeCloseTo(L * 0.25, 1) // Gegenfall: pausiert bewegt sich nichts
  })

  it('Tabata pausiert in der Pause: Farbe bleibt (grau), nur gedämpft; Gegenfall: im Vorlauf weder Arbeit noch Pause', async () => {
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-04', 540)
    await flushPromises()
    expect(full.find('.ft').classes()).not.toContain('ft--rest')
    expect(full.find('.ft').classes()).not.toContain('ft--work')
    vi.setSystemTime(T0 + 10_000 + 25_000) // Pause (20-30 s)
    timer.tick()
    await flushPromises()
    await tid(full, 'wod-timer-full-pause').trigger('click')
    expect(full.find('.ft').classes()).toContain('ft--rest')
    expect(full.find('.ft').classes()).toContain('ft--paused')
  })
})
