import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))

import { useWodStore } from '../wodStore'
import { __resetUserScopedStorageForTests, readPref, setActiveUid } from '@/utils/userScopedStorage'

const entry = (over = {}) => ({ wodId: 'wod-01', date: '2026-12-02', rounds: 6, timeSeconds: null, note: 'ok', ...over })
const flushAll = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }

let store
function freshStore() {
  setActivePinia(createPinia())
  store = useWodStore()
  store.reset()
  return store
}

describe('wodStore', () => {
  beforeEach(() => {
    const mem = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k)
    })
    __resetUserScopedStorageForTests()
    setActiveUid('uid-a')
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodLog.mockReset().mockImplementation(async (_t, log) => ({ status: 'ok', data: { ...log, userId: undefined } }))
    api.deleteWodLog.mockReset().mockResolvedValue({ status: 'ok', data: { success: true } })
    freshStore()
  })

  it('Speichern: sofort lokal sichtbar, wird gesendet und danach als Serverstand geführt', async () => {
    const saved = store.save(entry())
    expect(saved.clientId).toMatch(/^wl_/)
    expect(store.logs).toHaveLength(1)
    expect(store.pending).toHaveLength(1) // noch nicht bestätigt
    await flushAll()
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
    expect(api.saveWodLog.mock.calls[0][1]).toMatchObject({ wodId: 'wod-01', rounds: 6, note: 'ok', clientId: saved.clientId })
    expect(store.pending).toHaveLength(0)
    expect(store.serverLogs.map((l) => l.clientId)).toEqual([saved.clientId])
    expect(store.logs).toHaveLength(1)
  })

  it('Ändern desselben Eintrags (gleiche clientId): nur ein Eintrag, nur ein offener Auftrag, createdAt bleibt', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'error' }) // Netz weg: bleibt offen
    const first = store.save(entry())
    const second = store.save({ ...entry({ note: 'neu', rounds: 7 }), clientId: first.clientId })
    expect(store.logs).toHaveLength(1)
    expect(store.logs[0]).toMatchObject({ note: 'neu', rounds: 7, createdAt: first.createdAt })
    expect(store.pending).toHaveLength(1)
    expect(second.clientId).toBe(first.clientId)
  })

  it('Netzfehler: Eintrag bleibt erhalten und wird beim nächsten Laden nachgeschickt (ohne Doppel-Eintrag)', async () => {
    api.saveWodLog.mockResolvedValueOnce({ status: 'error' })
    const saved = store.save(entry())
    await flushAll()
    expect(store.pending).toHaveLength(1)
    expect(readPref('wod-pending-v1')).toContain(saved.clientId)
    // später online
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [{ ...saved }] })
    await store.refresh({ force: true })
    expect(api.saveWodLog).toHaveBeenCalledTimes(2)
    expect(api.saveWodLog.mock.calls[1][1].clientId).toBe(saved.clientId)
    expect(store.pending).toHaveLength(0)
    expect(store.logs).toHaveLength(1)
  })

  it('Der Server lehnt den Inhalt ab ("invalid"): Auftrag wird verworfen statt endlos wiederholt', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'invalid' })
    store.save(entry())
    await flushAll()
    expect(store.pending).toHaveLength(0)
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
  })

  it('Kein Zugang ("locked"): Auftrag bleibt, Funktion meldet gesperrt, kein erneuter Versuch in einer Schleife', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'locked' })
    store.save(entry())
    await flushAll()
    expect(store.locked).toBe(true)
    expect(store.pending).toHaveLength(1)
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
  })

  it('Löschen: sofort weg, Löschauftrag wird gesendet; "nicht gefunden" gilt als erledigt', async () => {
    const saved = store.save(entry())
    await flushAll()
    api.deleteWodLog.mockResolvedValue({ status: 'not_found' })
    store.remove(saved.clientId)
    expect(store.logs).toHaveLength(0)
    await flushAll()
    expect(api.deleteWodLog).toHaveBeenCalledWith('token-1', saved.clientId)
    expect(store.pending).toHaveLength(0)
    expect(store.serverLogs).toHaveLength(0)
  })

  it('Löschen eines noch nicht gesendeten Eintrags: der Speicherauftrag entfällt, es bleibt nur das Löschen', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'error' })
    const saved = store.save(entry())
    api.deleteWodLog.mockResolvedValue({ status: 'error' })
    store.remove(saved.clientId)
    expect(store.pending.map((p) => p.op)).toEqual(['delete'])
    expect(store.logs).toHaveLength(0)
  })

  it('Laden: Serverstand und offene Änderungen werden zusammengeführt (Änderung überschreibt, Löschen entfernt)', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'error' })
    api.deleteWodLog.mockResolvedValue({ status: 'error' })
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [
      { clientId: 'wl_server_aaa1', wodId: 'wod-01', date: '2026-12-01', rounds: 5, timeSeconds: null, note: 'alt' },
      { clientId: 'wl_server_bbb2', wodId: 'wod-03', date: '2026-12-02', rounds: null, timeSeconds: 700, note: '' }
    ] })
    store.save({ ...entry({ note: 'bearbeitet', date: '2026-12-01', rounds: 5 }), clientId: 'wl_server_aaa1' })
    store.remove('wl_server_bbb2')
    await store.refresh({ force: true })
    expect(store.logs.map((l) => l.clientId)).toEqual(['wl_server_aaa1'])
    expect(store.logs[0].note).toBe('bearbeitet')
    expect(store.lastFor('wod-01').rounds).toBe(5)
    expect(store.lastFor('wod-01', 'wl_server_aaa1')).toBeNull()
  })

  it('Laden schlägt fehl und es gibt nichts Lokales: failed; mit lokalem Stand bleibt die Liste sichtbar', async () => {
    api.listWodLogs.mockResolvedValue({ status: 'error' })
    await store.refresh({ force: true })
    expect(store.failed).toBe(true)
    api.saveWodLog.mockResolvedValue({ status: 'error' })
    store.save(entry())
    await store.refresh({ force: true })
    expect(store.logs).toHaveLength(1)
  })

  it('Gegenfall Kontowechsel: ein zweites Konto sieht nichts vom ersten und sendet dessen offene Änderungen nicht', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'error' })
    store.save(entry({ note: 'nur Konto A' }))
    expect(store.pending).toHaveLength(1)

    store.reset()
    setActiveUid('uid-b')
    store.hydrate()
    expect(store.logs).toHaveLength(0)
    expect(store.pending).toHaveLength(0)
    api.saveWodLog.mockClear()
    await store.flush()
    expect(api.saveWodLog).not.toHaveBeenCalled()

    // zurück zu Konto A: die offene Änderung ist noch da
    store.reset()
    setActiveUid('uid-a')
    store.hydrate()
    expect(store.pending).toHaveLength(1)
    expect(store.logs[0].note).toBe('nur Konto A')
  })

  it('Gegenfall: späte Antwort des alten Kontos landet nicht beim neuen Konto', async () => {
    let resolveList
    api.listWodLogs.mockReturnValueOnce(new Promise((r) => { resolveList = r }))
    const pendingRefresh = store.refresh({ force: true })
    await flushAll()
    store.reset()
    setActiveUid('uid-b')
    resolveList({ status: 'ok', data: [{ clientId: 'wl_fremd_0001', wodId: 'wod-01', date: '2026-12-01', rounds: 9, timeSeconds: null, note: 'Konto A' }] })
    await pendingRefresh
    store.hydrate()
    expect(store.logs).toHaveLength(0)
    expect(readPref('wod-logs-v1', 'uid-b')).toBeNull()
  })

  it('ohne angemeldetes Konto wird nichts gespeichert', () => {
    setActiveUid('')
    freshStore()
    expect(store.save(entry())).toBeNull()
    expect(store.remove('wl_irgendwas1')).toBe(false)
    expect(store.logs).toHaveLength(0)
  })
})
