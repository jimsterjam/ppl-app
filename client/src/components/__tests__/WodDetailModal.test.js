// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))

import WodDetailModal from '../WodDetailModal.vue'
import { makeEnv, mountOptions, ADMIN_UID } from './wodTestHelpers'
import { useWodStore } from '@/stores/wodStore'
import { useAuthStore } from '@/stores/authStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

let env
async function open(props = {}) {
  const w = mount(WodDetailModal, { ...mountOptions(env), props: { modelValue: true, wodId: 'wod-01', ...props } })
  await flushPromises()
  return w
}
const confirmButton = (w) => w.find('.modal-actions .btn.primary')
const sentLog = () => api.saveWodLog.mock.calls.at(-1)?.[1]

describe('WodDetailModal', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid(ADMIN_UID)
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodLog.mockReset().mockImplementation(async (_t, log) => ({ status: 'ok', data: log }))
    env = makeEnv()
  })

  it('zeigt Name, Format, Übungen mit Mengen (englische Namen) und leichter/schwerer', async () => {
    const w = await open()
    const text = w.text()
    expect(text).toContain('Twelve-Minute Circuit')
    expect(text).toContain('AMRAP · 12 Min')
    expect(text).toContain('8×')
    expect(text).toContain('Burpee')
    expect(text).toContain('Mountain Climber')
    expect(text).toContain('Leichter:')
    expect(text).toContain('Schwerer:')
  })

  it('zeigt das Warm-up passend zu den Übungen (Cardio zuerst); beim Bearbeiten eines alten Eintrags nicht', async () => {
    const w = await open({ wodId: 'wod-01' })
    const warm = w.find('[data-testid="wod-warmup"]')
    expect(warm.exists()).toBe(true)
    expect(warm.text()).toContain('Cardio')
    expect(warm.text()).toContain('Inchworm') // Burpee
    expect(warm.text()).toContain('Bodyweight Squat')
    expect(warm.text()).not.toContain('Hang') // Gegenprobe: keine Vorbereitung für Übungen, die nicht vorkommen
    const edit = await open({ wodId: 'wod-01', editLog: { clientId: 'x', wodId: 'wod-01', date: '2026-12-01' } })
    expect(edit.find('[data-testid="wod-warmup"]').exists()).toBe(false)
  })

  it('AMRAP: Runden mit Plus und Minus, Notiz; "Erledigt" speichert und schließt', async () => {
    const w = await open()
    expect(w.find('[data-testid="wod-rounds-value"]').text()).toBe('–')
    expect(w.find('[data-testid="wod-rounds-minus"]').attributes('disabled')).toBeDefined()
    await w.find('[data-testid="wod-rounds-plus"]').trigger('click')
    await w.find('[data-testid="wod-rounds-plus"]').trigger('click')
    await w.find('[data-testid="wod-rounds-plus"]').trigger('click')
    await w.find('[data-testid="wod-rounds-minus"]').trigger('click')
    expect(w.find('[data-testid="wod-rounds-value"]').text()).toBe('2')
    await w.find('[data-testid="wod-note"]').setValue('Letzte Runde nur bis zu den Burpees')
    await confirmButton(w).trigger('click')
    await flushPromises()
    expect(sentLog()).toMatchObject({ wodId: 'wod-01', rounds: 2, timeSeconds: null, note: 'Letzte Runde nur bis zu den Burpees' })
    expect(sentLog().clientId).toMatch(/^wl_/)
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })

  it('AMRAP ohne Eingabe: nur "erledigt" – Runden bleiben leer (nicht 0)', async () => {
    const w = await open()
    await confirmButton(w).trigger('click')
    await flushPromises()
    expect(sentLog().rounds).toBeNull()
  })

  it('auf Zeit: Zeit in Minuten und Sekunden, keine Runden-Eingabe', async () => {
    const w = await open({ wodId: 'wod-03' })
    expect(w.find('[data-testid="wod-rounds-value"]').exists()).toBe(false)
    await w.find('[data-testid="wod-minutes"]').setValue('12')
    await w.find('[data-testid="wod-seconds"]').setValue('30')
    await confirmButton(w).trigger('click')
    await flushPromises()
    expect(sentLog()).toMatchObject({ wodId: 'wod-03', timeSeconds: 750, rounds: null })
    expect(w.text()).toContain('Zeitlimit 15 Min')
  })

  it('EMOM und Tabata: weder Runden noch Zeit, nur Notiz und "Erledigt"; Minuten bzw. Intervalle werden erklärt', async () => {
    const emom = await open({ wodId: 'wod-02' })
    expect(emom.find('[data-testid="wod-rounds-value"]').exists()).toBe(false)
    expect(emom.find('[data-testid="wod-minutes"]').exists()).toBe(false)
    expect(emom.text()).toContain('Minute 1')
    expect(emom.text()).toContain('Minute 3')
    await confirmButton(emom).trigger('click')
    await flushPromises()
    expect(sentLog()).toMatchObject({ wodId: 'wod-02', rounds: null, timeSeconds: null })
    const tabata = await open({ wodId: 'wod-04' })
    expect(tabata.text()).toContain('8 × 20 s Arbeit, 10 s Pause')
  })

  it('Leiter: Stufen werden erklärt, Übungen ohne Menge', async () => {
    const w = await open({ wodId: 'wod-06' })
    expect(w.text()).toContain('10-8-6-4-2')
    expect(w.text()).toContain('Kettlebell Thruster')
  })

  it('Notizfeld ist auf 500 Zeichen begrenzt und zeigt den Zähler', async () => {
    const w = await open()
    const field = w.find('[data-testid="wod-note"]')
    expect(field.attributes('maxlength')).toBe('500')
    await field.setValue('x'.repeat(40))
    expect(w.text()).toContain('40 / 500')
  })

  it('Bearbeiten: Felder sind vorbelegt, Speichern behält clientId und Datum', async () => {
    const w = await open({ wodId: 'wod-03', editLog: { clientId: 'wl_edit_00001', wodId: 'wod-03', date: '2026-12-02', rounds: null, timeSeconds: 700, note: 'vorher', createdAt: '2026-12-02T10:00:00Z' } })
    expect(w.find('[data-testid="wod-minutes"]').element.value).toBe('11')
    expect(w.find('[data-testid="wod-seconds"]').element.value).toBe('40')
    expect(w.find('[data-testid="wod-note"]').element.value).toBe('vorher')
    expect(confirmButton(w).text()).toBe('Änderungen speichern')
    await w.find('[data-testid="wod-note"]').setValue('nachher')
    await confirmButton(w).trigger('click')
    await flushPromises()
    expect(sentLog()).toMatchObject({ clientId: 'wl_edit_00001', date: '2026-12-02', timeSeconds: 700, note: 'nachher' })
  })

  it('"Letztes Mal" zeigt Datum, Ergebnis und Notiz des vorherigen Eintrags; beim Bearbeiten nicht den eigenen', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [
      { clientId: 'wl_old_000001', wodId: 'wod-01', date: '2026-12-02', rounds: 6, timeSeconds: null, note: 'Letzte Runde nur bis zu den Burpees' }
    ] })
    await useWodStore().refresh({ force: true })
    const w = await open()
    expect(w.find('[data-testid="wod-last"]').text()).toContain('Letztes Mal (02.12.2026): 6 Runden')
    expect(w.find('[data-testid="wod-last"]').text()).toContain('Letzte Runde nur bis zu den Burpees')
    const editing = await open({ editLog: { clientId: 'wl_old_000001', wodId: 'wod-01', date: '2026-12-02', rounds: 6, note: '' } })
    expect(editing.find('[data-testid="wod-last"]').exists()).toBe(false)
  })

  it('Link "Meine WODs" führt zur Übersicht und schließt das Fenster; in der Übersicht selbst ausgeblendet', async () => {
    const w = await open()
    await w.find('[data-testid="wod-history-link"]').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wods')
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([false])
    const inHistory = await open({ hideHistoryLink: true })
    expect(inHistory.find('[data-testid="wod-history-link"]').exists()).toBe(false)
  })

  it('unbekanntes Workout: leeres Fenster ohne Fehler und ohne zu speichern', async () => {
    const w = await open({ wodId: 'gibt-es-nicht' })
    expect(w.find('.wod').exists()).toBe(false)
    await confirmButton(w).trigger('click')
    await flushPromises()
    expect(api.saveWodLog).not.toHaveBeenCalled()
  })

  it('Löschen (Jimmy 14.12.): nur beim Bearbeiten, erst nach Rückfrage; Abbrechen löscht nichts', async () => {
    api.deleteWodLog.mockReset().mockResolvedValue({ status: 'ok' })
    const log = { clientId: 'wl_del_000001', wodId: 'wod-03', date: '2026-12-02', rounds: null, timeSeconds: 700, note: '', createdAt: '2026-12-02T10:00:00Z' }
    // Gegenfall: neuer Eintrag hat keinen Löschen-Link
    const fresh = await open()
    expect(fresh.find('.extra-link').exists()).toBe(false)
    fresh.unmount()

    const w = await open({ wodId: 'wod-03', editLog: log })
    await w.find('.extra-link').trigger('click')
    await flushPromises()
    expect(api.deleteWodLog).not.toHaveBeenCalled()
    const dialogs = w.findAll('.modal-overlay')
    expect(dialogs.length).toBe(2)
    // Abbrechen in der Rückfrage: nichts passiert
    await dialogs[1].find('.btn.secondary').trigger('click')
    await flushPromises()
    expect(api.deleteWodLog).not.toHaveBeenCalled()
    // Bestätigen: Eintrag wird gelöscht, Fenster schließt
    await w.find('.extra-link').trigger('click')
    await flushPromises()
    await w.findAll('.modal-overlay')[1].find('.btn.primary').trigger('click')
    await flushPromises()
    expect(api.deleteWodLog).toHaveBeenCalledWith('token-1', 'wl_del_000001')
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })

  it('Schließen ohne Speichern sendet nichts', async () => {
    const w = await open()
    await w.find('.modal-actions .btn.secondary').trigger('click')
    await flushPromises()
    expect(api.saveWodLog).not.toHaveBeenCalled()
  })

  it('Gegenfall Kontowechsel bei offenem Fenster: nichts wird unter dem neuen Konto gespeichert', async () => {
    const w = await open()
    await w.find('[data-testid="wod-note"]').setValue('Notiz von Konto A')
    // wie in main.js: die aktive Konto-ID wechselt, bevor die Anzeige nachzieht
    setActiveUid('uid-b')
    await confirmButton(w).trigger('click')
    await flushPromises()
    expect(api.saveWodLog).not.toHaveBeenCalled()
    expect(useWodStore().logs.filter((l) => l.note === 'Notiz von Konto A')).toHaveLength(0)
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })

  it('Gegenfall: Wechselt die angezeigte Konto-ID bei offenem Fenster, schließt es und verwirft die Eingaben', async () => {
    // freies Workout: bleibt auch für das andere (Free-)Konto offen, so zeigt der Test, dass die Eingabe wirklich verworfen wird
    const w = await open({ wodId: 'wod-13' })
    await w.find('[data-testid="wod-note"]').setValue('Notiz von Konto A')
    useAuthStore().user = { uid: 'uid-b', emailVerified: true }
    await flushPromises()
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual([false])
    expect(w.find('[data-testid="wod-note"]').element.value).toBe('')
  })
})
