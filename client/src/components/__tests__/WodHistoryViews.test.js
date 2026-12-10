// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
// Admin-Modus: prüft den Zustand „hidden“ (Konto ohne Sichtbarkeit). Der Standard (freemium) steht in WodDailyRowFree.test.js und wodAccess.test.js.
vi.mock('@/config/features', async (importOriginal) => ({ ...(await importOriginal()), WOD_ACCESS_MODE: 'admin' }))
// Die Kopfzeile braucht die Firebase-Anmeldung, die es im Test nicht gibt
vi.mock('@/components/HeaderBar.vue', () => ({ default: { props: ['title'], template: '<header class="header-stub">{{ title }}</header>' } }))

import WodHistoryView from '../../views/WodHistoryView.vue'
import WodWorkoutHistoryView from '../../views/WodWorkoutHistoryView.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'
import { localDateString } from '@/utils/wodLogs'

const L = (over) => ({ clientId: 'wl_x', wodId: 'wod-01', date: '2026-12-02', rounds: 6, timeSeconds: null, note: '', createdAt: '2026-12-02T10:00:00Z', ...over })
const today = localDateString()
const LOGS = [
  L({ clientId: 'wl_a_000001', date: '2026-11-09', rounds: 5 }),
  L({ clientId: 'wl_a_000002', date: '2026-11-20', rounds: 7, note: 'Gut gelaufen' }),
  L({ clientId: 'wl_a_000003', date: '2026-12-02', rounds: 6, note: 'Letzte Runde nur bis zu den Burpees' }),
  L({ clientId: 'wl_b_000001', wodId: 'wod-03', date: '2026-12-05', rounds: null, timeSeconds: 760 }),
  L({ clientId: 'wl_b_000002', wodId: 'wod-03', date: today, rounds: null, timeSeconds: 702 }),
  L({ clientId: 'wl_c_000001', wodId: 'wod-02', date: '2026-12-03', rounds: null })
]

let env
async function mountView(component, { route = '/wods', uid = ADMIN_UID } = {}) {
  env = makeEnv({ uid })
  await env.router.push(route)
  const w = mount(component, mountOptions(env))
  await flushPromises()
  return w
}

describe('Meine WODs (Übersicht)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: LOGS })
    api.saveWodLog.mockReset().mockResolvedValue({ status: 'ok', data: {} })
    api.deleteWodLog.mockReset().mockResolvedValue({ status: 'ok', data: { success: true } })
  })

  it('zeigt Kennzahlen und eine Karte je gemachtem Workout (zuletzt gemacht zuerst) mit Bestwert', async () => {
    const w = await mountView(WodHistoryView)
    const text = w.text()
    expect(text).toContain('Mein Fortschritt')
    expect(text).toContain('WODs gesamt')
    const rows = w.findAll('[data-testid^="wods-row-"]')
    expect(rows.map((r) => r.attributes('data-testid'))).toEqual(['wods-row-wod-03', 'wods-row-wod-02', 'wods-row-wod-01'])
    expect(w.find('[data-testid="wods-row-wod-01"]').text()).toContain('Bestwert 7')
    expect(w.find('[data-testid="wods-row-wod-03"]').text()).toContain('Bestzeit 11:42')
    expect(w.find('[data-testid="wods-row-wod-02"]').text()).toContain('erledigt')
    expect(text).toContain('Heute') // zuletzt gemacht: heute
  })

  it('Filter nach Format blendet die anderen aus', async () => {
    const w = await mountView(WodHistoryView)
    const amrap = w.findAll('.filter').find((b) => b.text() === 'AMRAP')
    await amrap.trigger('click')
    expect(w.findAll('[data-testid^="wods-row-"]').map((r) => r.attributes('data-testid'))).toEqual(['wods-row-wod-01'])
    await w.findAll('.filter').find((b) => b.text() === 'Alle').trigger('click')
    expect(w.findAll('[data-testid^="wods-row-"]')).toHaveLength(3)
  })

  it('Tippen auf eine Karte öffnet das Workout', async () => {
    const w = await mountView(WodHistoryView)
    await w.find('[data-testid="wods-row-wod-01"]').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-history')
    expect(env.router.currentRoute.value.params.id).toBe('wod-01')
  })

  it('ohne Einträge: ruhiger Hinweis statt leerer Seite', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [] })
    const w = await mountView(WodHistoryView)
    expect(w.find('[data-testid="wods-empty"]').exists()).toBe(true)
    expect(w.find('[data-testid^="wods-row-"]').exists()).toBe(false)
  })

  it('Laden schlägt fehl und nichts ist lokal gespeichert: Hinweis statt endlosem Laden', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'error' })
    const w = await mountView(WodHistoryView)
    expect(w.find('[data-testid="wods-failed"]').exists()).toBe(true)
  })

  it('Kein Zugang (locked) und nichts lokal: Hinweis statt "Noch keine Einträge"', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'locked' })
    const w = await mountView(WodHistoryView)
    expect(w.find('[data-testid="wods-locked"]').exists()).toBe(true)
    expect(w.find('[data-testid="wods-empty"]').exists()).toBe(false)
  })

  it('Gegenfall: anderes Konto kommt nicht auf die Seite (zurück zum Start-Tab, keine Anfrage)', async () => {
    setActiveUid('anderes-konto')
    await mountView(WodHistoryView, { uid: 'anderes-konto' })
    expect(env.router.currentRoute.value.name).toBe('dashboard')
    expect(api.listWodLogs).not.toHaveBeenCalled()
  })
})

describe('Ein Workout (Verlauf)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: LOGS })
    api.saveWodLog.mockReset().mockImplementation(async (_t, log) => ({ status: 'ok', data: log }))
    api.deleteWodLog.mockReset().mockResolvedValue({ status: 'ok', data: { success: true } })
  })

  it('zeigt Verlauf als Balken und alle Einträge mit Notiz, neueste zuerst', async () => {
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    expect(w.find('[data-testid="wod-chart"]').exists()).toBe(true)
    expect(w.findAll('.bar')).toHaveLength(3)
    const entries = w.findAll('[data-testid^="wod-entry-"]').map((e) => e.attributes('data-testid'))
    expect(entries).toEqual(['wod-entry-wl_a_000003', 'wod-entry-wl_a_000002', 'wod-entry-wl_a_000001'])
    expect(w.text()).toContain('Letzte Runde nur bis zu den Burpees')
    expect(w.text()).toContain('Keine Notiz')
    expect(w.text()).toContain('6 Runden')
  })

  it('Verlauf je Workout: gesperrt/Fehler zeigen Hinweis statt "Noch keine Einträge"', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'locked' })
    let w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    expect(w.find('[data-testid="wod-locked"]').exists()).toBe(true)
    expect(w.find('[data-testid="wod-empty"]').exists()).toBe(false)
    api.listWodLogs.mockResolvedValue({ status: 'error' })
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    expect(w.find('[data-testid="wod-failed"]').exists()).toBe(true)
    expect(w.find('[data-testid="wod-empty"]').exists()).toBe(false)
  })

  it('EMOM-Aufgabe wird nach Minuten gruppiert', async () => {
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-02' })
    expect(w.findAll('.slot-title').length).toBeGreaterThanOrEqual(2)
    expect(w.text()).toContain(env.i18n.global.t('wod.emomRepeat'))
  })

  it('EMOM hat keinen Verlauf-Diagramm (kein Ergebnis), aber Einträge', async () => {
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-02' })
    expect(w.find('[data-testid="wod-chart"]').exists()).toBe(false)
    expect(w.find('[data-testid="wod-entry-wl_c_000001"]').text()).toContain('erledigt')
  })

  it('Löschen: erst Nachfrage, dann wird der Eintrag entfernt und das Löschen gesendet; Abbrechen löscht nichts', async () => {
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    const entry = () => w.find('[data-testid="wod-entry-wl_a_000002"]')
    await entry().find('[data-testid="wod-delete"]').trigger('click')
    expect(entry().text()).toContain('Eintrag wirklich löschen?')
    await entry().findAll('.link').find((b) => b.text() === 'Abbrechen').trigger('click')
    expect(entry().exists()).toBe(true)
    expect(api.deleteWodLog).not.toHaveBeenCalled()
    await entry().find('[data-testid="wod-delete"]').trigger('click')
    await entry().find('[data-testid="wod-delete-yes"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="wod-entry-wl_a_000002"]').exists()).toBe(false)
    expect(api.deleteWodLog).toHaveBeenCalledWith('token-1', 'wl_a_000002')
  })

  it('Bearbeiten öffnet das Fenster mit dem Eintrag; Speichern ändert ihn (gleiche clientId)', async () => {
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    await w.find('[data-testid="wod-entry-wl_a_000002"] [data-testid="wod-edit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="wod-note"]').element.value).toBe('Gut gelaufen')
    await w.find('[data-testid="wod-note"]').setValue('Gut gelaufen, Squats schneller')
    await w.find('.modal-actions .btn.primary').trigger('click')
    await flushPromises()
    expect(api.saveWodLog.mock.calls.at(-1)[1]).toMatchObject({ clientId: 'wl_a_000002', date: '2026-11-20', rounds: 7, note: 'Gut gelaufen, Squats schneller' })
  })

  it('"Nochmal machen" öffnet ein neues Fenster (ohne Bearbeiten, mit "Letztes Mal")', async () => {
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    await w.find('[data-testid="wod-again"]').trigger('click')
    await flushPromises()
    expect(w.find('.wod-modal').exists()).toBe(true)
    expect(w.find('.modal-actions .btn.primary').text()).toBe('Erledigt')
    expect(w.find('[data-testid="wod-last"]').text()).toContain('6 Runden')
    expect(w.find('[data-testid="wod-history-link"]').exists()).toBe(false)
  })

  it('noch nicht gesendete Einträge sind markiert', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'error' })
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    await w.find('[data-testid="wod-again"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="wod-note"]').setValue('offline gemacht')
    await w.find('.modal-actions .btn.primary').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Noch nicht gesendet')
  })

  it('Höchstzahl erreicht: Eintrag bleibt sichtbar mit Hinweis statt "noch nicht gesendet"', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'limit' })
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01' })
    await w.find('[data-testid="wod-again"]').trigger('click')
    await flushPromises()
    await w.find('.modal-actions .btn.primary').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="wod-blocked"]').text()).toContain('Höchstzahl')
    expect(w.text()).not.toContain('Noch nicht gesendet')
  })

  it('unbekanntes Workout: Hinweis; Gegenfall anderes Konto: zurück zum Start-Tab', async () => {
    const w = await mountView(WodWorkoutHistoryView, { route: '/wods/gibt-es-nicht' })
    expect(w.find('[data-testid="wod-not-found"]').exists()).toBe(true)
    setActiveUid('anderes-konto')
    await mountView(WodWorkoutHistoryView, { route: '/wods/wod-01', uid: 'anderes-konto' })
    expect(env.router.currentRoute.value.name).toBe('dashboard')
  })
})
