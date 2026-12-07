// Tages-Auswahl für "Your Workout of the Day": allein aus dem Kalendertag des Geräts (lokale
// Zeit), ohne Server und ohne Netz. Aus Jahr/Monat/Tag wird eine Tageszahl gebildet – so springt
// das Workout um Mitternacht lokaler Zeit und Sommer-/Winterzeit verschiebt nichts.
import { WODS } from '@/data/wods'

export function wodDayNumber(date = new Date()) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000)
}

export function wodForDate(date = new Date(), list = WODS) {
  const n = list.length
  if (!n) return null
  const index = ((wodDayNumber(date) % n) + n) % n
  return list[index]
}

/** Tagesvorschlag, um `offset` Plätze weitergeschoben („Anderes vorschlagen“, siehe stores/wodSkipStore.js). */
export function wodForDateWithOffset(date = new Date(), offset = 0, list = WODS) {
  const n = list.length
  if (!n) return null
  const index = ((((wodDayNumber(date) + (Number(offset) || 0)) % n) + n) % n)
  return list[index]
}

/** Kalendertag in lokaler Zeit als "2026-12-07" (so wechselt die Wahl um Mitternacht). */
export function wodDayKey(date = new Date()) {
  const pad = (v) => String(v).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
