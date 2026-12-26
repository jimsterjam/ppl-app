// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
// Admin-Modus: prüft den Zustand „hidden“ (Konto ohne Sichtbarkeit). Der Standard (freemium) steht in WodDailyRowFree.test.js und wodAccess.test.js.
vi.mock('@/config/features', async (importOriginal) => ({ ...(await importOriginal()), WOD_ACCESS_MODE: 'admin' }))
vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: vi.fn(), ensureAudioUnlocked: vi.fn() }))
vi.mock('@/utils/restEndSignal', () => ({ scheduleRestEndSignal: vi.fn().mockResolvedValue('alarm'), cancelRestEndSignal: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/utils/keepAwakeGuard', () => ({ acquireKeepAwake: vi.fn().mockResolvedValue(undefined), releaseKeepAwake: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/stores/timerStore', () => ({ useTimerStore: () => ({ config: { countdownSoundType: 'box-gong' } }) }))
vi.mock('@/stores/restTimerStore', () => ({ useRestTimerStore: () => ({ soundId: 'default', isRunning: false }) }))

import WeekStrip from '../WeekStrip.vue'
import WodStatsSection from '../WodStatsSection.vue'
import WodLastLine from '../WodLastLine.vue'
import WodTimerFullscreen from '../WodTimerFullscreen.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { getWodById } from '@/data/wods'
import { useWodStore } from '@/stores/wodStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { localDateString } from '@/utils/wodLogs'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const tid = (w, id) => w.find(`[data-testid="${id}"]`)
const ymd = (offsetDays) => { const d = new Date(); d.setDate(d.getDate() + offsetDays); return localDateString(d) }
let n = 0
const log = (wodId, date, extra = {}) => ({ clientId: `wl_${n++}`, wodId, date, createdAt: `${date}T10:00:00.000Z`, rounds: null, timeSeconds: null, ...extra })

function seed(env, logs, { loaded = true } = {}) {
  const store = useWodStore()
  api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: logs })
  store.serverLogs = logs
  store.recompute()
  store.loaded = loaded
  store.hydrated = true
  if (loaded) store.lastRefreshAt = Date.now() // frisch geladen: ein erneutes refresh() geht nicht noch einmal zum Server
  return store
}

beforeEach(() => {
  localStorage.clear()
  __resetUserScopedStorageForTests()
  setActiveUid(ADMIN_UID)
  api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
})

describe('WeekStrip: Workout des Tages (Variante B)', () => {
  const mountStrip = (props) => mount(WeekStrip, { ...mountOptions(makeEnv()), props: { caption: 'x', ...props } })

  it('Tag nur mit Workout des Tages: zweite Farbe mit Blitz; Tag mit beidem: zweigeteilt mit Haken; Workout allein: Haken wie bisher', () => {
    // Montag dieser Woche = Workout, Dienstag = nur WOD, Mittwoch = beides (die Tage kommen aus buildWeekDays, nicht aus dem Datum von heute)
    const start = new Date(); start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    const day = (i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d }
    const w = mountStrip({ workouts: [{ date: day(0).toISOString() }, { date: day(2).toISOString() }], wodLogs: [{ date: localDateString(day(1)) }, { date: localDateString(day(2)) }] })
    const cells = w.findAll('.week-day')
    expect(cells[0].classes()).toContain('done')
    expect(cells[0].classes()).not.toContain('wod')
    expect(cells[1].classes()).toContain('wod')
    expect(cells[1].classes()).not.toContain('done')
    expect(cells[1].find('svg').exists()).toBe(true) // Blitz
    expect(cells[2].classes()).toContain('both')
    expect(cells[2].find('.week-dot').text()).toBe('✓')
    // Lesbar ohne Farbe
    expect(cells[0].attributes('aria-label')).toContain('Workout')
    expect(cells[1].attributes('aria-label')).toBe(`${cells[1].find('.week-label').text()}: Workout des Tages`)
    expect(cells[2].attributes('aria-label')).toContain('Workout und Workout des Tages')
    expect(cells[3].attributes('aria-label')).toBe(cells[3].find('.week-label').text())
  })

  it('Gegenfall: ohne WOD-Einträge sieht der Streifen aus wie bisher', () => {
    const w = mountStrip({ workouts: [{ date: new Date().toISOString() }] })
    expect(w.findAll('.week-day.wod, .week-day.both')).toHaveLength(0)
    expect(w.find('.week-dot svg').exists()).toBe(false)
  })

  it('Englisch: Text für den Screenreader', () => {
    const env = makeEnv({ lang: 'en' })
    const start = new Date(); start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    const w = mount(WeekStrip, { ...mountOptions(env), props: { caption: 'x', wodLogs: [{ date: localDateString(start) }] } })
    expect(w.findAll('.week-day')[0].attributes('aria-label')).toMatch(/workout of the day/)
  })
})

describe('Stats-Abschnitt „Workouts des Tages“', () => {
  it('zeigt Kennzahlen und die drei neuesten Ergebnisse mit Bestwert; „Alle ansehen“ führt zu „Meine WODs“', async () => {
    const env = makeEnv()
    seed(env, [
      log('wod-03', ymd(0), { timeSeconds: 754 }),
      log('wod-03', ymd(-1), { timeSeconds: 700 }),
      log('wod-01', ymd(-2), { rounds: 6 }),
      log('wod-01', ymd(-3), { rounds: 5 }),
      log('wod-06', ymd(-30), { timeSeconds: 900 })
    ])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    expect(tid(w, 'wod-stats').exists()).toBe(true)
    const rows = w.findAll('[data-testid="wod-stats-row"]')
    expect(rows).toHaveLength(3) // nur die drei neuesten
    expect(rows[0].text()).toContain('12:34')
    expect(rows[0].text()).toContain('Bestzeit 11:40') // schnellster Wert dieses Workouts
    expect(rows[0].text()).toContain('Heute')
    expect(rows[2].text()).toContain('6 Runden')
    expect(w.text()).toContain('5') // Gesamt
    const push = vi.spyOn(env.router, 'push')
    await tid(w, 'wod-stats-all').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'wods' })
  })

  it('Gegenfall: Konto ohne WOD-Zugang sieht den Abschnitt nicht, auch wenn Einträge im Speicher liegen', async () => {
    const env = makeEnv({ uid: 'anderes-konto' })
    seed(env, [log('wod-03', ymd(0), { timeSeconds: 754 })])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    expect(tid(w, 'wod-stats').exists()).toBe(false)
    expect(api.listWodLogs).not.toHaveBeenCalled() // gar keine Anfrage
  })

  it('geladen, aber noch kein Eintrag: Hinweis statt leerer Liste, ohne „Alle ansehen“', async () => {
    const env = makeEnv()
    seed(env, [])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    expect(tid(w, 'wod-stats-empty').exists()).toBe(true)
    expect(tid(w, 'wod-stats-all').exists()).toBe(false)
  })

  it('Gegenfall: noch nicht geladen und keine Einträge: nichts anzeigen (kein Aufblitzen)', async () => {
    const env = makeEnv()
    const store = seed(env, [], { loaded: false })
    vi.spyOn(store, 'refresh').mockResolvedValue(false) // Antwort bleibt aus (kein hängender Abruf, der andere Tests stört)
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    expect(tid(w, 'wod-stats').exists()).toBe(false)
  })

  it('Eintrag ohne Ergebnis („erledigt“) zeigt keinen Bestwert', async () => {
    const env = makeEnv()
    seed(env, [log('wod-03', ymd(0)), log('wod-03', ymd(-1), { timeSeconds: 700 })])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    const rows = w.findAll('[data-testid="wod-stats-row"]')
    expect(rows[0].text()).toContain('erledigt')
    expect(rows[0].text()).not.toContain('Bestzeit')
    expect(rows[1].text()).toContain('11:40')
  })
})

describe('„Letztes Mal“ beim laufenden Timer', () => {
  const mountLast = (env, wodId) => mount(WodLastLine, { ...mountOptions(env), props: { wod: getWodById(wodId) } })

  it('For time: letzte Zeit und Bestzeit', () => {
    const env = makeEnv()
    seed(env, [log('wod-03', ymd(-1), { timeSeconds: 754 }), log('wod-03', ymd(-5), { timeSeconds: 718 })])
    const w = mountLast(env, 'wod-03')
    expect(tid(w, 'wod-timer-last').text()).toBe('Letztes Mal: 12:34 · Bestzeit 11:58')
  })

  it('Runden; bei gleichem Bestwert steht die Zahl nicht doppelt da', () => {
    const env = makeEnv()
    seed(env, [log('wod-01', ymd(-1), { rounds: 6 }), log('wod-01', ymd(-8), { rounds: 5 })])
    expect(tid(mountLast(env, 'wod-01'), 'wod-timer-last').text()).toBe('Letztes Mal: 6 Runden')
    seed(env, [log('wod-01', ymd(-1), { rounds: 5 }), log('wod-01', ymd(-8), { rounds: 7 })])
    expect(tid(mountLast(env, 'wod-01'), 'wod-timer-last').text()).toBe('Letztes Mal: 5 Runden · Bestwert 7')
  })

  it('Englisch', () => {
    const env = makeEnv({ lang: 'en' })
    seed(env, [log('wod-03', ymd(-1), { timeSeconds: 754 }), log('wod-03', ymd(-5), { timeSeconds: 718 })])
    expect(tid(mountLast(env, 'wod-03'), 'wod-timer-last').text()).toBe('Last time: 12:34 · Best time 11:58')
  })

  it('Gegenfall: ohne frühere Ergebnisse dieses Workouts keine Zeile (auch wenn andere Workouts Einträge haben)', () => {
    const env = makeEnv()
    seed(env, [log('wod-01', ymd(-1), { rounds: 6 })])
    expect(tid(mountLast(env, 'wod-03'), 'wod-timer-last').exists()).toBe(false)
    seed(env, [])
    expect(tid(mountLast(env, 'wod-03'), 'wod-timer-last').exists()).toBe(false)
  })
})

describe('Stats-Abschnitt: Bestwert steht nur, wenn er vom Ergebnis der Zeile abweicht', () => {
  it('die schnellste Zeit zeigt keinen zweiten „Bestzeit“-Text, die langsamere schon', async () => {
    const env = makeEnv()
    seed(env, [log('wod-03', ymd(0), { timeSeconds: 700 }), log('wod-03', ymd(-1), { timeSeconds: 754 })])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    const rows = w.findAll('[data-testid="wod-stats-row"]')
    expect(rows[0].text()).toContain('11:40')
    expect(rows[0].text()).not.toContain('Bestzeit')
    expect(rows[1].text()).toContain('Bestzeit 11:40')
  })
})

describe('Großansicht: „Letztes Mal“ erst, wenn die Zeit läuft (wie im Fenster)', () => {
  it('nicht im Vorlauf, ja bei laufender Zeit', async () => {
    const env = makeEnv()
    const store = seed(env, [log('wod-03', ymd(-1), { timeSeconds: 754 })])
    expect(store.loaded).toBe(true)
    const timer = useWodTimerStore()
    timer.clear()
    const full = mount(WodTimerFullscreen, mountOptions(env))
    timer.start('wod-03', 900)
    await flushPromises()
    expect(tid(full, 'wod-timer-last').exists()).toBe(false) // Vorlauf
    timer.startedAt -= 15_000
    timer.tick()
    await flushPromises()
    expect(tid(full, 'wod-timer-last').text()).toBe('Letztes Mal: 12:34')
    timer.clearMemory()
  })
})

describe('Stats-Abschnitt: gleiche Menge für Zahlen und Liste', () => {
  it('Eintrag zu einem unbekannten Workout zählt weder in den Zahlen noch erscheint er in der Liste', async () => {
    const env = makeEnv()
    seed(env, [log('wod-03', ymd(0), { timeSeconds: 700 }), log('wod-99', ymd(0), { timeSeconds: 100 })])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    expect(w.findAll('[data-testid="wod-stats-row"]')).toHaveLength(1)
    const numbers = w.findAll('.wod-stat strong').map((n) => n.text())
    expect(numbers[0]).toBe('1') // gesamt: nur das bekannte
    expect(numbers[2]).toBe('1') // verschiedene
  })

  it('nur Einträge zu unbekannten Workouts: Hinweis „noch keine Einträge“, kein „Alle ansehen“', async () => {
    const env = makeEnv()
    seed(env, [log('wod-99', ymd(0), { timeSeconds: 100 })])
    const w = mount(WodStatsSection, mountOptions(env))
    await flushPromises()
    expect(tid(w, 'wod-stats-empty').exists()).toBe(true)
    expect(tid(w, 'wod-stats-all').exists()).toBe(false)
  })
})

describe('„Letztes Mal“ lädt die Einträge selbst', () => {
  it('beim Einbinden wird der Speicher aktualisiert (Großansicht kann nach dem App-Start vor dem Dashboard erscheinen)', () => {
    const env = makeEnv()
    const store = seed(env, [], { loaded: false })
    const refresh = vi.spyOn(store, 'refresh').mockResolvedValue(true)
    mount(WodLastLine, { ...mountOptions(env), props: { wod: getWodById('wod-03') } })
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
