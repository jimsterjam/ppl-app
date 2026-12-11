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
    store.save(entry({ wodId: 'wod-13' })) // freies Workout: 403 heißt wirklich „Konto gesperrt“
    await flushAll()
    expect(store.locked).toBe(true)
    expect(store.pending).toHaveLength(1)
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
  })

  it('403 bei einem Pro-Workout, das das Konto nicht nutzen darf: nur dieser Auftrag fällt weg, spätere freie Einträge werden trotzdem gesendet', async () => {
    api.saveWodLog.mockImplementation(async (_t, log) => (log.wodId === 'wod-01' ? { status: 'locked' } : { status: 'ok', data: log }))
    store.save(entry({ wodId: 'wod-01' }))
    const free = store.save(entry({ wodId: 'wod-13' }))
    await flushAll()
    expect(store.locked).toBe(false)
    expect(store.pending).toHaveLength(0)
    expect(store.serverLogs.map((l) => l.clientId)).toEqual([free.clientId])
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

  it('Höchstzahl erreicht ("limit"): Eintrag bleibt lokal mit Hinweis, wird nicht in einer Schleife wiederholt, nur einmal nach dem Start erneut versucht', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'limit' })
    const saved = store.save(entry())
    await flushAll()
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
    expect(store.syncState(saved.clientId)).toBe('blocked')
    expect(store.logs).toHaveLength(1)
    // weitere Läufe senden den blockierten Eintrag nicht erneut
    await store.flush()
    await store.refresh({ force: true })
    expect(api.saveWodLog).toHaveBeenCalledTimes(2) // erster refresh nach dem Start versucht einmal erneut ...
    await store.refresh({ force: true })
    await store.flush()
    expect(api.saveWodLog).toHaveBeenCalledTimes(2) // ... danach nicht mehr
    expect(store.syncState(saved.clientId)).toBe('blocked')
  })

  it('Ein erneut gespeicherter (geänderter) blockierter Eintrag wird wieder normal gesendet', async () => {
    api.saveWodLog.mockResolvedValueOnce({ status: 'limit' })
    const saved = store.save(entry())
    await flushAll()
    expect(store.syncState(saved.clientId)).toBe('blocked')
    store.save({ ...entry({ note: 'geändert' }), clientId: saved.clientId })
    await flushAll()
    expect(api.saveWodLog).toHaveBeenCalledTimes(2)
    expect(store.syncState(saved.clientId)).toBe('')
  })

  it('Auftrag, der während eines laufenden Sendens dazukommt, wird im selben Lauf gesendet (nicht erst beim nächsten Laden)', async () => {
    let releaseFirst
    api.saveWodLog.mockImplementationOnce(() => new Promise((r) => { releaseFirst = () => r({ status: 'ok', data: {} }) }))
    store.save(entry({ note: 'erster' }))
    await flushAll()
    const second = store.save(entry({ note: 'zweiter', date: '2026-12-03' }))
    releaseFirst()
    await flushAll()
    expect(api.saveWodLog).toHaveBeenCalledTimes(2)
    expect(api.saveWodLog.mock.calls[1][1].clientId).toBe(second.clientId)
    expect(store.pending).toHaveLength(0)
  })

  it('Netzfehler beenden den Lauf (kein sofortiger Wiederholungskreislauf)', async () => {
    api.saveWodLog.mockResolvedValue({ status: 'error' })
    store.save(entry({ note: 'a' }))
    store.save(entry({ note: 'b', date: '2026-12-03' }))
    await flushAll()
    expect(api.saveWodLog).toHaveBeenCalledTimes(1)
    expect(store.pending).toHaveLength(2)
  })

  it('Gegenfall Kontowechsel: Speichern für ein Konto, das nicht mehr aktiv ist, wird abgelehnt', () => {
    expect(store.save(entry(), { expectUid: 'uid-a' })).not.toBeNull()
    setActiveUid('uid-b')
    expect(store.save(entry({ note: 'von Konto A' }), { expectUid: 'uid-a' })).toBeNull()
    expect(store.logs.filter((l) => l.note === 'von Konto A')).toHaveLength(0)
  })
  it('Gegenfall veraltete Antwort: ein während des Ladens bestätigtes Löschen wird von der älteren Ladeantwort nicht rückgängig gemacht', async () => {
    const first = store.save(entry())
    await flushAll()
    expect(store.serverLogs).toHaveLength(1)
    let release
    api.listWodLogs.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ status: 'ok', data: [{ ...first }] }) }))
    const loading = store.refresh({ force: true })
    await flushAll()
    store.remove(first.clientId) // Löschen wird bestätigt, während die alte Liste noch unterwegs ist
    await flushAll()
    expect(store.serverLogs).toHaveLength(0)
    release()
    await loading
    expect(store.serverLogs).toHaveLength(0) // der gelöschte Eintrag erscheint nicht wieder
    expect(store.logs).toHaveLength(0)
    // beim nächsten Laden kommt der aktuelle Stand
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [] })
    await store.refresh({ force: true })
    expect(store.loaded).toBe(true)
  })

  it('Gegenfall: ohne Änderung während des Ladens wird die Antwort normal übernommen', async () => {
    const other = { ...entry({ note: 'x' }), clientId: 'wl_ab12', createdAt: 1, updatedAt: 1 }
    api.listWodLogs.mockResolvedValue({ status: 'ok', data: [other] })
    await store.refresh({ force: true })
    expect(store.serverLogs.map((l) => l.clientId)).toEqual(['wl_ab12'])
  })
})
