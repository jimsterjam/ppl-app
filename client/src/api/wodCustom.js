import { createResourceApi } from './http'
import { logger } from '@/utils/logger'

// Eigene Workouts aus dem Baukasten (Pro, Server: routes/wodCustom.js). Wirft nie.
// { status: 'ok', data } | 'locked' (kein Pro) | 'invalid' (Server lehnt den Inhalt ab) | 'limit' (Höchstzahl erreicht) |
// 'not_found' (nur beim Löschen: schon weg) | 'rate_limited' | 'error' (Netz, Serverfehler: später erneut versuchen)
const api = createResourceApi('wod-custom')

const OK_STATUS = (status) => (status >= 200 && status < 300) || [400, 401, 403, 404, 409, 429, 503].includes(status)

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function call(method, url, token, data) {
  try {
    const res = await api.request({ url, method, data, headers: authHeaders(token), validateStatus: OK_STATUS })
    if (res.status === 403) return { status: 'locked' }
    if (res.status === 400) return { status: 'invalid' }
    if (res.status === 404) return method === 'delete' ? { status: 'not_found' } : { status: 'error' }
    if (res.status === 409) return { status: res.data?.code === 'FORMAT_LOCKED' ? 'formatLocked' : 'limit' }
    if (res.status === 429) return { status: 'rate_limited' }
    if (res.status === 401 || res.status === 503) return { status: 'error' }
    return { status: 'ok', data: res.data }
  } catch (error) {
    logger.warn('[wodCustom] Anfrage fehlgeschlagen', { url, message: error?.message })
    return { status: 'error' }
  }
}

export const listWodCustom = (token) => call('get', '', token)
export const saveWodCustom = (token, wodId, payload) => call('put', `/${encodeURIComponent(wodId)}`, token, payload)
export const deleteWodCustom = (token, wodId) => call('delete', `/${encodeURIComponent(wodId)}`, token)
