// Reine Logik zu den Ergebnissen der Tages-Workouts ("Your Workout of the Day"): IDs, Datum, Zeitangaben, Verlauf je
// Workout, Kennzahlen. Ohne Netz und ohne Speicher – der Ablauf mit Server und Warteschlange steht in stores/wodStore.js.

/** Eindeutige ID je Eintrag (für das Nachsenden ohne Doppel-Einträge); passt zur Prüfung auf dem Server. */
export function newWodLogClientId(random = Math.random) {
  let hex = ''
  try {
    const bytes = new Uint8Array(8)
    globalThis.crypto.getRandomValues(bytes)
    hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    for (let i = 0; i < 16; i += 1) hex += Math.floor(random() * 16).toString(16)
  }
  return `wl_${hex}`
}

/** Kalendertag des Geräts als YYYY-MM-DD (lokale Zeit, nicht UTC). */
export function localDateString(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 754 -> "12:34"; ab einer Stunde "1:02:03". Ungültig -> "". */
export function formatWodTime(totalSeconds) {
  const n = Number(totalSeconds)
  if (!Number.isFinite(n) || n < 1) return ''
  const s = Math.floor(n)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`
}

/** Minuten und Sekunden aus den Eingabefeldern -> Sekunden; nichts oder 0 eingetragen -> null (kein Ergebnis). */
export function secondsFromMinSec(minutes, seconds) {
  const toInt = (v) => {
    if (v === '' || v === null || v === undefined) return 0
    const n = Math.trunc(Number(v))
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  const total = toInt(minutes) * 60 + Math.min(toInt(seconds), 59)
  return total > 0 ? Math.min(total, 6 * 60 * 60) : null
}

/** Sekunden -> Werte für die Eingabefelder. */
export function minSecFromSeconds(totalSeconds) {
  const n = Math.trunc(Number(totalSeconds))
  if (!Number.isFinite(n) || n < 1) return { minutes: '', seconds: '' }
  return { minutes: Math.floor(n / 60), seconds: n % 60 }
}

/** Ergebnis eines Eintrags passend zur Ergebnisart: Runden (Zahl), Sekunden (Zahl) oder null. */
export function resultValue(log, resultType) {
  if (!log) return null
  if (resultType === 'rounds') return Number.isFinite(log.rounds) ? log.rounds : null
  if (resultType === 'time') return Number.isFinite(log.timeSeconds) ? log.timeSeconds : null
  return null
}

/** Neueste zuerst (Datum, dann Anlegezeit). */
export function sortLogsNewestFirst(logs) {
  return [...(logs || [])].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return String(b.createdAt || '') < String(a.createdAt || '') ? -1 : String(b.createdAt || '') > String(a.createdAt || '') ? 1 : 0
  })
}

/**
 * Kennzahlen je Workout aus den Einträgen. Nur Workouts mit mindestens einem Eintrag. Bester Wert: bei Runden der
 * höchste, bei Zeit der niedrigste (schneller ist besser). Nur Einträge mit eingetragenem Ergebnis zählen für Bestwert
 * und Verlauf; "Durchgänge" zählt alle Einträge.
 * @returns {Array<{ wod, count, last, best, lastResult, series, lastDate }>} zuletzt gemacht zuerst
 */
export function summarizeByWod(logs, wods) {
  const byId = new Map()
  for (const log of logs || []) {
    if (!byId.has(log.wodId)) byId.set(log.wodId, [])
    byId.get(log.wodId).push(log)
  }
  const out = []
  for (const wod of wods || []) {
    const mine = byId.get(wod.id)
    if (!mine?.length) continue
    const newestFirst = sortLogsNewestFirst(mine)
    const withResult = newestFirst
      .map((log) => ({ log, value: resultValue(log, wod.resultType) }))
      .filter((x) => x.value !== null)
    let best = null
    for (const { value } of withResult) {
      if (best === null) best = value
      else best = wod.resultType === 'time' ? Math.min(best, value) : Math.max(best, value)
    }
    out.push({
      wod,
      count: mine.length,
      last: newestFirst[0],
      lastDate: newestFirst[0].date,
      lastResult: resultValue(newestFirst[0], wod.resultType),
      best,
      // älteste zuerst, höchstens die letzten 8 (für das Balkendiagramm)
      series: withResult.map((x) => ({ date: x.log.date, value: x.value })).reverse().slice(-8)
    })
  }
  return out.sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0))
}

/** Montag (lokal) der Woche, in der `date` liegt, als YYYY-MM-DD. */
function weekStart(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const shift = (d.getDay() + 6) % 7 // Montag = 0
  d.setDate(d.getDate() - shift)
  return localDateString(d)
}

/** Kennzahlen der ganzen Liste: gesamt, diese Woche (Mo–So), verschiedene Workouts, letzter Tag. */
export function overallStats(logs, now = new Date()) {
  const list = logs || []
  const start = weekStart(now)
  return {
    total: list.length,
    thisWeek: list.filter((l) => l.date >= start && l.date <= localDateString(now)).length,
    distinct: new Set(list.map((l) => l.wodId)).size,
    lastDate: list.reduce((acc, l) => (l.date > acc ? l.date : acc), '') || null
  }
}

/** Höhe der Balken (0–1) für den Verlauf; bei Zeit sind schnellere (kleinere) Werte höher. */
export function barHeights(series, resultType) {
  const values = (series || []).map((s) => s.value)
  if (!values.length) return []
  if (resultType === 'time') {
    const min = Math.min(...values)
    return values.map((v) => (v > 0 ? Math.max(0.15, min / v) : 0.15))
  }
  const max = Math.max(...values)
  return values.map((v) => (max > 0 ? Math.max(0.15, v / max) : 0.15))
}

/**
 * Serverliste und noch nicht gesendete Änderungen zusammenführen: Server-Stand, darüber die offenen Änderungen
 * (Speichern überschreibt, Löschen entfernt). Ergebnis: neueste zuerst.
 */
export function mergeServerAndPending(serverLogs, pendingOps) {
  const map = new Map()
  for (const log of serverLogs || []) map.set(log.clientId, log)
  for (const op of pendingOps || []) {
    if (op.op === 'save' && op.log) map.set(op.log.clientId, op.log)
    else if (op.op === 'delete') map.delete(op.clientId)
  }
  return sortLogsNewestFirst([...map.values()])
}

/** "2026-12-02" -> Datum in der Sprache der App (ohne Zeitzonenverschiebung). */
export function formatWodDate(dateString, locale = 'de') {
  const [y, m, d] = String(dateString || '').split('-').map(Number)
  if (!y || !m || !d) return String(dateString || '')
  return new Date(y, m - 1, d).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
}
