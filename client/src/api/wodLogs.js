import { createResourceApi } from './http'
import { logger } from '@/utils/logger'

// Ergebnisse der Tages-Workouts ("Your Workout of the Day", Server: routes/wodLogs.js). Wirft nie.
// { status: 'ok', data } | 'locked' (kein Zugang) | 'invalid' (Server lehnt den Inhalt ab: nicht erneut senden) |
// 'limit' (Höchstzahl an Einträgen erreicht: nicht in einer Schleife wiederholen) | 'not_found' (nur beim Löschen: schon weg) |
// 'rate_limited' | 'error' (Netz, Serverfehler, 404 bei Laden/Speichern: später erneut versuchen)
const api = createResourceApi('wod-logs')

const OK_STATUS = (status) => (status >= 200 && status < 300) || [400, 401, 403, 404, 409, 429, 503].includes(status)

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function call(method, url, token, data) {
  try {
    const res = await api.request({ url, method, data, headers: authHeaders(token), validateStatus: OK_STATUS })
    if (res.status === 403) return { status: 'locked' }
    if (res.status === 400) return { status: 'invalid' }
    // 404 heißt nur beim Löschen "schon weg"; bei Laden/Speichern ist es ein Fehler (z. B. Server noch ohne die Route beim Ausrollen)
    if (res.status === 404) return method === 'delete' ? { status: 'not_found' } : { status: 'error' }
    if (res.status === 409) return { status: 'limit' }
    if (res.status === 429) return { status: 'rate_limited' }
    if (res.status === 401 || res.status === 503) return { status: 'error' }
    return { status: 'ok', data: res.data }
  } catch (error) {
    logger.warn('[wodLogs] Anfrage fehlgeschlagen', { url, message: error?.message })
    return { status: 'error' }
  }
}

export const listWodLogs = (token) => call('get', '', token)
export const saveWodLog = (token, log) => call('post', '', token, log)
export const deleteWodLog = (token, clientId) => call('delete', `/${encodeURIComponent(clientId)}`, token)
