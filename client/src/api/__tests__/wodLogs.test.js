import { describe, it, expect, beforeEach, vi } from 'vitest'

const request = vi.hoisted(() => vi.fn())
vi.mock('../http', () => ({ createResourceApi: () => ({ request }) }))

import { deleteWodLog, listWodLogs, saveWodLog } from '../wodLogs'

const reply = (status, data = {}) => request.mockResolvedValue({ status, data })

describe('api/wodLogs: Antworten des Servers -> Status', () => {
  beforeEach(() => { request.mockClear(); request.mockImplementation(async () => ({ status: 200, data: {} })) })

  it('Erfolg liefert die Daten', async () => {
    reply(200, [{ clientId: 'wl_x' }])
    expect(await listWodLogs('t')).toEqual({ status: 'ok', data: [{ clientId: 'wl_x' }] })
    reply(201, { clientId: 'wl_y' })
    expect(await saveWodLog('t', { clientId: 'wl_y' })).toEqual({ status: 'ok', data: { clientId: 'wl_y' } })
  })

  it('403 = locked, 400 = invalid, 409 = limit (nicht als Netzfehler behandeln), 429 = rate_limited', async () => {
    reply(403); expect((await saveWodLog('t', {})).status).toBe('locked')
    reply(400); expect((await saveWodLog('t', {})).status).toBe('invalid')
    reply(409, { code: 'LIMIT_REACHED' }); expect((await saveWodLog('t', {})).status).toBe('limit')
    reply(429); expect((await saveWodLog('t', {})).status).toBe('rate_limited')
  })

  it('404 heißt nur beim Löschen "schon weg"; beim Speichern und Laden ist es ein Fehler (Eintrag darf nicht verworfen werden)', async () => {
    reply(404)
    expect((await deleteWodLog('t', 'wl_x')).status).toBe('not_found')
    expect((await saveWodLog('t', {})).status).toBe('error')
    expect((await listWodLogs('t')).status).toBe('error')
  })

  it('401 und 503 sind Fehler zum späteren Wiederholen', async () => {
    reply(401); expect((await listWodLogs('t')).status).toBe('error')
    reply(503); expect((await listWodLogs('t')).status).toBe('error')
  })

  it('Netzfehler werfen nie, sondern ergeben "error"', async () => {
    request.mockImplementation(() => { throw new Error('Network Error') })
    expect((await listWodLogs('t')).status).toBe('error')
    expect((await saveWodLog('t', {})).status).toBe('error')
    expect((await deleteWodLog('t', 'wl_x')).status).toBe('error')
  })

  it('sendet das Token und die ID codiert', async () => {
    reply(200)
    await deleteWodLog('abc', 'wl_a/b')
    expect(request.mock.calls[0][0]).toMatchObject({ method: 'delete', url: '/wl_a%2Fb', headers: { Authorization: 'Bearer abc' } })
  })
})
