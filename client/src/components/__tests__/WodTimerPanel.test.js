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
vi.mock('@/stores/restTimerStore', () => ({ useRestTimerStore: () => ({ soundId: 'default' }) }))

import WodTimerPanel from '../WodTimerPanel.vue'
import WodDetailModal from '../WodDetailModal.vue'
import WodDailyRow from '../WodDailyRow.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { getWodById } from '@/data/wods'
import { useWodStore } from '@/stores/wodStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

let env
let timer
const T0 = new Date(2026, 11, 7, 12, 0, 0).getTime()
const panel = async (id) => {
  const w = mount(WodTimerPanel, { ...mountOptions(env), props: { wod: getWodById(id) } })
  await flushPromises()
  return w
}
const tid = (w, id) => w.find(`[data-testid="${id}"]`)

describe('WodTimerPanel (Timer im Workout-Fenster)', () => {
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
  })
  afterEach(() => { timer.clearMemory(); vi.useRealTimers() })

  it('ist schon passend eingestellt: AMRAP 12:00, For time Zeitlimit 15:00, EMOM 12:00, Tabata 9:00 ohne Plus/Minus', async () => {
    expect(tid(await panel('wod-01'), 'wod-timer-preset-time').text()).toBe('12:00')
    expect(tid(await panel('wod-03'), 'wod-timer-preset-time').text()).toBe('15:00')
    expect(tid(await panel('wod-02'), 'wod-timer-preset-time').text()).toBe('12:00')
    const tabata = await panel('wod-04')
    expect(tid(tabata, 'wod-timer-preset-time').text()).toBe('9:00')
    expect(tid(tabata, 'wod-timer-plus').exists()).toBe(false) // Gegenfall: feste Intervalle sind nicht verstellbar
  })

  it('Dauer lässt sich mit Plus/Minus um eine Minute anpassen und wird so gestartet', async () => {
    const w = await panel('wod-01')
    await tid(w, 'wod-timer-minus').trigger('click')
    expect(tid(w, 'wod-timer-preset-time').text()).toBe('11:00')
    await tid(w, 'wod-timer-start').trigger('click')
    expect(timer.durationSec).toBe(11 * 60)
  })

  it('Start: 10 s Vorlauf angezeigt, danach läuft die Zeit rückwärts; Pause hält an, Weiter geht weiter', async () => {
    const w = await panel('wod-01')
    await tid(w, 'wod-timer-start').trigger('click')
    expect(tid(w, 'wod-timer-prep').text()).toBe('10')
    vi.setSystemTime(T0 + 10_000 + 65_000)
    timer.tick()
    await flushPromises()
    expect(tid(w, 'wod-timer-time').text()).toBe('10:55')
    await tid(w, 'wod-timer-pause').trigger('click')
    expect(tid(w, 'wod-timer-paused-note').exists()).toBe(true)
    vi.setSystemTime(T0 + 10_000 + 200_000)
    await tid(w, 'wod-timer-resume').trigger('click')
    expect(tid(w, 'wod-timer-time').text()).toBe('10:55')
  })

  it('EMOM zeigt Minute und Aufgabe der Minute; Tabata zeigt Arbeit/Pause mit Runde und Block', async () => {
    const e = await panel('wod-02')
    await tid(e, 'wod-timer-start').trigger('click')
    vi.setSystemTime(T0 + 10_000 + 61_000)
    timer.tick()
    await flushPromises()
    expect(tid(e, 'wod-timer-emom').text()).toContain('Minute 2 von 12')
    expect(tid(e, 'wod-timer-emom').text()).toContain('Burpee')
    timer.clear()
    vi.setSystemTime(T0)
    const t = await panel('wod-04')
    await tid(t, 'wod-timer-start').trigger('click')
    vi.setSystemTime(T0 + 10_000 + 21_000)
    timer.tick()
    await flushPromises()
    expect(tid(t, 'wod-timer-tabata').text()).toContain('Pause')
    expect(tid(t, 'wod-timer-tabata').text()).toContain('Runde 1 von 8')
    expect(tid(t, 'wod-timer-tabata').text()).toContain('Block 1 von 2')
  })

  it('Beenden fragt nach; "Weiter trainieren" ändert nichts, "Ja, beenden" setzt zurück', async () => {
    const w = await panel('wod-01')
    await tid(w, 'wod-timer-start').trigger('click')
    await tid(w, 'wod-timer-end').trigger('click')
    expect(tid(w, 'wod-timer-confirm').exists()).toBe(true)
    await tid(w, 'wod-timer-confirm-no').trigger('click')
    expect(timer.status).toBe('active')
    await tid(w, 'wod-timer-end').trigger('click')
    await tid(w, 'wod-timer-confirm-yes').trigger('click')
    expect(timer.status).toBe('idle')
    expect(tid(w, 'wod-timer-start').exists()).toBe(true)
  })

  it('For time: "Fertig" hält die Zeit fest und trägt sie im Fenster in die Zeitfelder ein', async () => {
    const m = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-03' } })
    await flushPromises()
    // vorgegeben: Zeitlimit statt leerer Felder
    expect(m.find('[data-testid="wod-minutes"]').element.value).toBe('15')
    await tid(m, 'wod-timer-start').trigger('click')
    vi.setSystemTime(T0 + 10_000 + 431_000)
    timer.tick()
    await flushPromises()
    await tid(m, 'wod-timer-done').trigger('click')
    await flushPromises()
    expect(tid(m, 'wod-timer-final').text()).toBe('7:11')
    expect(m.find('[data-testid="wod-minutes"]').element.value).toBe('7')
    expect(m.find('[data-testid="wod-seconds"]').element.value).toBe('11')
  })

  it('Gegenfall: läuft ein Timer für ein anderes Workout, ist hier kein Start möglich', async () => {
    timer.start('wod-01', 720)
    const w = await panel('wod-03')
    expect(tid(w, 'wod-timer-other').exists()).toBe(true)
    expect(tid(w, 'wod-timer-start').exists()).toBe(false)
  })

  it('Dashboard-Zeile zeigt den laufenden Timer (auch ohne offenes Fenster); Gegenfall: anderes Konto sieht ihn nicht', async () => {
    const row = mount(WodDailyRow, mountOptions(env))
    await flushPromises()
    const today = row.find('[data-testid="wod-row-meta"]').text()
    timer.start('wod-01', 720)
    vi.setSystemTime(T0 + 10_000 + 61_000)
    timer.tick()
    await flushPromises()
    expect(row.find('[data-testid="wod-row-meta"]').text()).toBe('Läuft · 10:59')
    expect(today).not.toContain('Läuft')
    // anderes Konto: Timer des ersten Kontos ist weg
    setActiveUid('uid-b')
    timer.resetForUserChange()
    await flushPromises()
    expect(row.find('[data-testid="wod-row-meta"]').text()).not.toContain('Läuft')
  })

  it('Gegenfall: ein fertiger Timer eines anderen Workouts blockiert nicht für immer – zurücksetzen möglich', async () => {
    timer.start('wod-01', 600)
    timer.finish()
    const w = await panel('wod-03')
    expect(tid(w, 'wod-timer-other').exists()).toBe(true)
    expect(tid(w, 'wod-timer-start').exists()).toBe(false)
    await tid(w, 'wod-timer-other-reset').trigger('click')
    expect(timer.status).toBe('idle')
    expect(tid(w, 'wod-timer-start').exists()).toBe(true)
  })

  it('Gegenfall: Speichern einer Änderung an einem alten Eintrag löscht keinen ungespeicherten Timer-Stand', async () => {
    timer.start('wod-03', 900)
    vi.setSystemTime(T0 + 10_000 + 300_000)
    timer.finish()
    const editLog = { clientId: 'wl_old', wodId: 'wod-03', date: '2026-12-01', timeSeconds: 800, note: '' }
    const m = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-03', editLog } })
    await flushPromises()
    await m.find('.modal-actions .btn.primary').trigger('click')
    await flushPromises()
    expect(timer.status).toBe('done')
  })

  it('Pause im Vorlauf zeigt die Vorlauf-Sekunden, nicht die volle Dauer', async () => {
    const w = await panel('wod-01')
    await tid(w, 'wod-timer-start').trigger('click')
    vi.setSystemTime(T0 + 4_000)
    timer.pause()
    await flushPromises()
    expect(tid(w, 'wod-timer-time').text()).toBe('0:06')
  })

  it('Vorgabe wird nach dem Laden der Einträge neu berechnet (letztes Ergebnis), aber nur wenn der Nutzer nichts geändert hat', async () => {
    let release
    api.listWodLogs.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ status: 'ok', data: [{ clientId: 'wl_a_000001', wodId: 'wod-03', date: '2026-12-01', timeSeconds: 600, rounds: null, note: '', createdAt: 1, updatedAt: 1 }] }) }))
    env = makeEnv()
    const m = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-03' } })
    await flushPromises()
    expect(m.find('[data-testid="wod-minutes"]').element.value).toBe('15') // noch ohne letztes Ergebnis: Zeitlimit
    release()
    await flushPromises()
    expect(m.find('[data-testid="wod-minutes"]').element.value).toBe('10')
    // Gegenfall: Nutzer hat vorher getippt -> bleibt
    api.listWodLogs.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ status: 'ok', data: [{ clientId: 'wl_a_000002', wodId: 'wod-03', date: '2026-12-01', timeSeconds: 600, rounds: null, note: '', createdAt: 1, updatedAt: 1 }] }) }))
    const m2 = mount(WodDetailModal, { ...mountOptions(makeEnv()), props: { modelValue: true, wodId: 'wod-03' } })
    await flushPromises()
    await m2.find('[data-testid="wod-minutes"]').setValue('9')
    release()
    await flushPromises()
    expect(m2.find('[data-testid="wod-minutes"]').element.value).toBe('9')
  })

  it('Gegenfall: endet der Timer eines anderen Workouts, bleiben die Eingaben im offenen Fenster unberührt', async () => {
    const m = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-03' } })
    await flushPromises()
    await m.find('[data-testid="wod-minutes"]').setValue('7')
    timer.start('wod-01', 600)
    timer.finish()
    await flushPromises()
    expect(m.find('[data-testid="wod-minutes"]').element.value).toBe('7')
  })

  it('Wiederherstellen im Panel: Wecker-Texte sind vor dem Wiederherstellen gesetzt, der Ende-Wecker wird geplant', async () => {
    timer.start('wod-01', 720)
    timer.clearMemory()
    const { scheduleRestEndSignal } = await import('@/utils/restEndSignal')
    scheduleRestEndSignal.mockClear()
    await panel('wod-01')
    expect(scheduleRestEndSignal).toHaveBeenCalled()
    expect(scheduleRestEndSignal.mock.calls[0][1].title).toBe('Workout beendet')
  })

  it('For time: "Fertig" gibt es auch pausiert (Zeit übernehmen), aber nicht im pausierten Vorlauf', async () => {
    const w = await panel('wod-03')
    await tid(w, 'wod-timer-start').trigger('click')
    vi.setSystemTime(T0 + 4_000)
    timer.pause()
    await flushPromises()
    expect(tid(w, 'wod-timer-done').exists()).toBe(false) // noch im Vorlauf
    await tid(w, 'wod-timer-resume').trigger('click')
    vi.setSystemTime(T0 + 4_000 + 6_000 + 120_000)
    timer.tick()
    await tid(w, 'wod-timer-pause').trigger('click')
    expect(tid(w, 'wod-timer-done').exists()).toBe(true)
    await tid(w, 'wod-timer-done').trigger('click')
    expect(timer.status).toBe('done')
    expect(timer.finalElapsedMs).toBe(120_000)
  })

  it('Zeitanzeige hat Timer-Semantik ohne automatische Ansage', async () => {
    const w = await panel('wod-01')
    await tid(w, 'wod-timer-start').trigger('click')
    expect(tid(w, 'wod-timer-prep').attributes('role')).toBe('timer')
    expect(tid(w, 'wod-timer-prep').attributes('aria-live')).toBe('off')
  })

  it('„Letztes Mal“ steht beim laufenden Timer unter der Zeit, nicht davor und nicht für ein anderes Workout', async () => {
    const store = useWodStore()
    store.serverLogs = [{ clientId: 'wl_a', wodId: 'wod-03', date: '2026-12-06', timeSeconds: 754, createdAt: '2026-12-06T10:00:00.000Z' }]
    store.recompute()
    store.loaded = true
    store.hydrated = true
    store.lastRefreshAt = Date.now() // frisch geladen: das Einbinden der Zeile startet keinen neuen Abruf
    const idle = await panel('wod-03')
    expect(tid(idle, 'wod-timer-last').exists()).toBe(false) // Gegenfall: vor dem Start keine Zeile (dort stehen die Voreinstellungen)
    timer.start('wod-03', 900)
    vi.setSystemTime(T0 + 20 * 1000) // Vorlauf (10 s) vorbei
    timer.tick()
    const running = await panel('wod-03')
    expect(tid(running, 'wod-timer-last').text()).toBe('Letztes Mal: 12:34')
    timer.clear()
    timer.start('wod-01', 720)
    vi.setSystemTime(T0 + 60 * 1000)
    timer.tick()
    const other = await panel('wod-01')
    expect(tid(other, 'wod-timer-last').exists()).toBe(false) // wod-01 hat keinen früheren Eintrag
  })
})
