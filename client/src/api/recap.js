import { createResourceApi } from './http'
import { logger } from '@/utils/logger'

const api = createResourceApi('recap', { timeout: Number.parseInt(import.meta.env.VITE_COACH_TIMEOUT_MS || '', 10) || 20000 })

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/** Wirft nie. { status: 'ok', data: { recaps, next } } | { status: 'locked' } | { status: 'rate_limited' } | { status: 'error' } */
export async function fetchRecap(token) {
  try {
    const res = await api.request({
      url: '/',
      method: 'get',
      headers: authHeaders(token),
      validateStatus: (status) => (status >= 200 && status < 300) || [401, 403, 429].includes(status)
    })
    if (res.status === 403) return { status: 'locked' }
    if (res.status === 429) return { status: 'rate_limited' }
    if (res.status === 401) return { status: 'error' }
    return { status: 'ok', data: res.data || {} }
  } catch (error) {
    logger.warn('[recap] Anfrage fehlgeschlagen', { message: error?.message })
    return { status: 'error' }
  }
}
