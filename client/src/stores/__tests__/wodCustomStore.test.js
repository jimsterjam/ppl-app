// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const api = vi.hoisted(() => ({ listWodCustom: vi.fn(), saveWodCustom: vi.fn(), deleteWodCustom: vi.fn() }))
vi.mock('@/api/wodCustom', () => api)
vi.mock('@/api/wodLogs', () => ({ listWodLogs: vi.fn().mockResolvedValue({ status: 'ok', data: [] }), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))

import { useWodCustomStore } from '@/stores/wodCustomStore'
import { useWodStore } from '@/stores/wodStore'
import { getWodById } from '@/data/wods'
import { customWods, resetCustomWodRegistry } from '@/utils/customWodRegistry'
import { emptyDraft } from '@/utils/wodCustomBuild'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const def = (over = {}) => ({ wodId: 'cwod_abcdefghij12', name: 'Mein AMRAP', format: 'amrap', resultType: 'rounds', durationMin: 10, movements: [{ exerciseId: '1160', exercise: 'burpee', reps: 8 }], ...over })

describe('Speicher für eigene Workouts', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActivePinia(createPinia())
    setActiveUid('konto-a')
    resetCustomWodRegistry()
    api.listWodCustom.mockReset()
    api.saveWodCustom.mockReset()
    api.deleteWodCustom.mockReset()
  })

  it('Laden vom Server: Workout ist über getWodById auffindbar und bleibt im Gerätespeicher des Kontos', async () => {
    api.listWodCustom.mockResolvedValue({ status: 'ok', data: [def()] })
    const store = useWodCustomStore()
    expect(getWodById('cwod_abcdefghij12')).toBeNull()
    expect(await store.refresh({ force: true })).toBe(true)
    const wod = getWodById('cwod_abcdefghij12')
    expect(wod).toMatchObject({ custom: true, name: 'Mein AMRAP', resultType: 'rounds' })
    // Kaltstart: Arbeitsspeicher weg, Gerätespeicher des Kontos liefert das Workout wieder
    resetCustomWodRegistry()
    expect(getWodById('cwod_abcdefghij12')?.name).toBe('Mein AMRAP')
  })

  it('Gegenfall: ein zweites Konto auf demselben Gerät sieht die Workouts des ersten nicht', async () => {
    api.listWodCustom.mockResolvedValue({ status: 'ok', data: [def()] })
    await useWodCustomStore().refresh({ force: true })
    setActiveUid('konto-b')
    expect(getWodById('cwod_abcdefghij12')).toBeNull()
    expect(customWods()).toEqual([])
    setActiveUid('konto-a')
    expect(getWodById('cwod_abcdefghij12')).not.toBeNull()
  })

  it('Gegenfall: Server antwortet mit Fehler, der gespeicherte Stand bleibt stehen', async () => {
    api.listWodCustom.mockResolvedValueOnce({ status: 'ok', data: [def()] })
    const store = useWodCustomStore()
    await store.refresh({ force: true })
    api.listWodCustom.mockResolvedValueOnce({ status: 'error' })
    expect(await store.refresh({ force: true })).toBe(false)
    expect(customWods()).toHaveLength(1)
  })

  it('Speichern: schickt nur ID und Menge der Übungen (keine Namen), danach ist das Workout da; Änderung ersetzt statt zu verdoppeln', async () => {
    api.saveWodCustom.mockImplementation(async (_t, id, payload) => ({ status: 'ok', data: { wodId: id, resultType: 'rounds', ...payload, movements: payload.movements.map((m) => ({ ...m, exercise: 'burpee' })) } }))
    const store = useWodCustomStore()
    const draft = { ...emptyDraft('amrap', 'cwod_abcdefghij12'), name: 'Neu' }
    const res = await store.save(draft)
    expect(res.status).toBe('ok')
    const [, id, payload] = api.saveWodCustom.mock.calls[0]
    expect(id).toBe('cwod_abcdefghij12')
    expect(JSON.stringify(payload)).not.toContain('"exercise"')
    expect(customWods()).toHaveLength(1)
    await store.save({ ...draft, name: 'Geändert' })
    expect(customWods()).toHaveLength(1)
    expect(getWodById('cwod_abcdefghij12').name).toBe('Geändert')
  })

  it('Gegenfall: Server lehnt ab (403, 400, 409, Netz): nichts wird lokal angelegt, Status kommt zurück', async () => {
    const store = useWodCustomStore()
    const draft = { ...emptyDraft('amrap', 'cwod_abcdefghij12'), name: 'X' }
    for (const status of ['locked', 'invalid', 'limit', 'error', 'rate_limited']) {
      api.saveWodCustom.mockResolvedValueOnce({ status })
      expect((await store.save(draft)).status).toBe(status)
    }
    expect(customWods()).toEqual([])
  })

  it('Gegenfall: Konto wechselt während des Speicherns, das Workout landet nicht beim neuen Konto', async () => {
    api.saveWodCustom.mockImplementation(async (_t, id, payload) => {
      setActiveUid('konto-b')
      return { status: 'ok', data: { wodId: id, resultType: 'rounds', ...payload, movements: [] } }
    })
    const res = await useWodCustomStore().save({ ...emptyDraft('amrap', 'cwod_abcdefghij12'), name: 'X' })
    expect(res.status).toBe('account')
    expect(customWods()).toEqual([])
  })

  it('Löschen: Workout und seine lokalen Ergebnisse sind weg; bei Fehler bleibt alles', async () => {
    api.listWodCustom.mockResolvedValue({ status: 'ok', data: [def()] })
    const store = useWodCustomStore()
    await store.refresh({ force: true })
    const wodStore = useWodStore()
    wodStore.hydrate()
    wodStore.serverLogs = [{ clientId: 'wl_1', wodId: 'cwod_abcdefghij12', date: '2026-12-19', rounds: 3 }, { clientId: 'wl_2', wodId: 'wod-13', date: '2026-12-19', rounds: 4 }]
    wodStore.recompute()
    api.deleteWodCustom.mockResolvedValueOnce({ status: 'error' })
    expect(await store.remove('cwod_abcdefghij12')).toBe('error')
    expect(customWods()).toHaveLength(1)
    expect(wodStore.logs).toHaveLength(2)
    api.deleteWodCustom.mockResolvedValueOnce({ status: 'ok', data: { success: true } })
    expect(await store.remove('cwod_abcdefghij12')).toBe('ok')
    expect(customWods()).toEqual([])
    expect(wodStore.logs.map((l) => l.clientId)).toEqual(['wl_2'])
  })
})
