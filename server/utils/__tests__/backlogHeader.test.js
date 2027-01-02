// Wiederkehrender Review-Fund (Copilot #229 und weitere, 07./08./09.12.): Das Kopfdatum „Zuletzt aktualisiert“ in
// docs/BACKLOG.md war älter als die jüngsten Einträge darin. Der Test hält beides zusammen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

/**
 * Kopfdatum und neuestes Datum im Text. Erkannt werden JJJJ-MM-TT sowie kurze Daten „TT.MM.“ direkt hinter Stichworten
 * wie „gebaut“, „gemergt“, „Stand“, „Freigegeben“, „Absprache“ (Jahr = Jahr des Kopfdatums). Geplante Daten ohne
 * Stichwort („bis 31.12.“) zählen nicht.
 * @returns {{ header: string|null, newest: string|null }}
 */
export function readBacklogDates(text) {
  const header = (text.match(/Zuletzt aktualisiert:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || null
  const dates = [...text.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((m) => m[1])
  if (header) {
    const year = Number(header.slice(0, 4))
    const headerMonth = Number(header.slice(5, 7))
    for (const m of text.matchAll(/(?:gebaut|gemergt|Stand|Freigegeben|Absprache(?: Jimmy)?)\s+(\d{2})\.(\d{2})\./g)) {
      if (Number(m[1]) >= 1 && Number(m[1]) <= 31 && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
        // Jahreswechsel: ein Monat, der mehr als 6 Monate nach dem Kopfmonat liegt, gehört ins Vorjahr (Kopf Januar, „gebaut 24.12.“)
        const shortYear = Number(m[2]) - headerMonth > 6 ? year - 1 : year
        dates.push(`${shortYear}-${m[2]}-${m[1]}`)
      }
    }
  }
  dates.sort()
  return { header, newest: dates.length ? dates[dates.length - 1] : null }
}

test('docs/BACKLOG.md: Kopfdatum ist nicht älter als das neueste Datum im Text', () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, 'docs/BACKLOG.md'), 'utf8')
  const { header, newest } = readBacklogDates(text)
  assert.ok(header, 'Zeile „Zuletzt aktualisiert: JJJJ-MM-TT“ fehlt im Kopf von docs/BACKLOG.md')
  assert.ok(header >= newest, `Kopfdatum ${header} ist älter als der neueste Eintrag (${newest}): bitte „Zuletzt aktualisiert“ anpassen`)
})

test('Gegenfall: veraltetes Kopfdatum wird erkannt, passendes nicht', () => {
  const stale = readBacklogDates('Zuletzt aktualisiert: 2026-11-28\n- 2026-12-07 – etwas')
  assert.ok(stale.header < stale.newest)
  const fine = readBacklogDates('Zuletzt aktualisiert: 2026-12-07\n- 2026-12-07 – etwas\n- 2026-11-01 – älter')
  assert.ok(fine.header >= fine.newest)
  assert.equal(readBacklogDates('kein Kopf').header, null)
  // Kurzes Datum hinter einem Stichwort zählt (Jahr aus dem Kopf), ein geplantes Datum ohne Stichwort nicht
  const shortStale = readBacklogDates('Zuletzt aktualisiert: 2026-12-07\n| F21 | … gebaut 08.12., PR offen |')
  assert.equal(shortStale.newest, '2026-12-08')
  assert.ok(shortStale.header < shortStale.newest)
  // Jahreswechsel: Kopf im Januar, Eintrag „gebaut 24.12.“ ist vom Vorjahr und nicht neuer als der Kopf
  const newYear = readBacklogDates('Zuletzt aktualisiert: 2027-01-02\n| F21 | … gebaut 24.12., PR offen |')
  assert.equal(newYear.newest, '2027-01-02')
  assert.ok(newYear.header >= newYear.newest)
  const planned = readBacklogDates('Zuletzt aktualisiert: 2026-12-07\n| F9 | Release bis 31.12. geplant |')
  assert.ok(planned.header >= planned.newest)
})
