import { createResourceApi } from './http'
import { logger } from '@/utils/logger'
import { AI_CONSENT_TEXT_VERSION } from '@/config/aiConsentVersion'

// Plan-Import (Server: routes/planImport.js): Text -> Vorschau. Wirft nie, sondern liefert einen Status:
// { status: 'ok', plan } | 'consent' (KI-Einwilligung fehlt) | 'notAllowed' (Konto nicht freigeschaltet) | 'tooShort' |
// 'noPlan' (die KI fand keinen Trainingsplan) | 'rateLimited' | 'monthlyLimit' (30 pro Monat, `resetsAt` = ISO-Datum) | 'aiUnavailable' | 'error' (Netz, Serverfehler)
// Die KI braucht beim Wecken des Relays bis zu etwa einer Minute, deshalb der lange Timeout.
const api = createResourceApi('plan-import', { timeout: 90000 })

const OK_STATUS = (status) => (status >= 200 && status < 300) || [400, 401, 403, 422, 429, 502, 503].includes(status)

// mode: 'plan' (Standard) oder 'workout' (Workout aus Text: ein Tag, mit Wiederholungen)
export async function parsePlanText(text, language, token, mode = 'plan') {
  try {
    const res = await api.request({
      url: '/parse',
      method: 'post',
      data: { text, language, ...(mode === 'workout' ? { mode: 'workout' } : {}) },
      params: { consentVersion: AI_CONSENT_TEXT_VERSION },
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      validateStatus: OK_STATUS
    })
    const code = res.data?.code
    if (res.status === 403) return { status: code === 'AI_CONSENT_REQUIRED' ? 'consent' : 'notAllowed' }
    if (res.status === 400) return { status: 'tooShort' }
    if (res.status === 422) return { status: 'noPlan' }
    if (res.status === 429 && code === 'PLAN_IMPORT_LIMIT') {
      return { status: 'monthlyLimit', limit: Number(res.data?.limit) || 30, resetsAt: String(res.data?.resetsAt || '') }
    }
    if (res.status === 429) return { status: 'rateLimited' }
    if (res.status === 502 || res.status === 503) return { status: 'aiUnavailable' }
    if (res.status === 401) return { status: 'error' }
    return res.data?.plan ? { status: 'ok', plan: res.data.plan } : { status: 'error' }
  } catch (error) {
    logger.warn('[planImport] Anfrage fehlgeschlagen', error?.message)
    return { status: 'error' }
  }
}

// Meldet unbekannte Übungsbegriffe (Server: POST /terms). Bewusst ohne Warteschlange: geht die Meldung verloren (offline,
// Fehler), ist das unkritisch. Wirft nie.
export async function reportUnmappedTerms(terms, token) {
  if (!Array.isArray(terms) || !terms.length || !token) return
  try {
    await api.request({
      url: '/terms',
      method: 'post',
      data: { terms },
      timeout: 10000,
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true
    })
  } catch (error) {
    logger.warn('[planImport] Begriffe nicht gemeldet', error?.message)
  }
}
