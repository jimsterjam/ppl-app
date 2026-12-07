import { describe, it, expect } from 'vitest'
import { createI18nInstance } from '@/i18n'
import { WODS } from '@/data/wods'
import { wodAmountText, wodChips, wodExerciseLabel, wodMetaLine, wodResultText, wodShortMetaLine } from '../wodDisplay'
import { formatWodTime } from '../wodLogs'

function tFor(lang) {
  const i18n = createI18nInstance()
  i18n.global.locale.value = lang
  return (key, params, plural) => (plural === undefined ? i18n.global.t(key, params || {}) : i18n.global.t(key, params || {}, plural))
}

describe('wodDisplay', () => {
  it('Übungsnamen englisch, Wörter groß', () => {
    expect(wodExerciseLabel('push-up')).toBe('Push-up')
    expect(wodExerciseLabel('3/4 sit-up')).toBe('3/4 Sit-up')
    expect(wodExerciseLabel('kettlebell goblet squat')).toBe('Kettlebell Goblet Squat')
  })

  it('Mengen', () => {
    const t = tFor('de')
    expect(wodAmountText({ reps: 8 }, t)).toBe('8×')
    expect(wodAmountText({ seconds: 40 }, t)).toBe('40 s')
    expect(wodAmountText({ meters: 40 }, t)).toBe('40 m')
    expect(wodAmountText({}, t)).toBe('')
  })

  it('Kurzzeile und Chips für jedes Workout in beiden Sprachen ohne fehlende Texte', () => {
    for (const lang of ['de', 'en']) {
      const t = tFor(lang)
      for (const w of WODS) {
        const line = wodMetaLine(w, t)
        expect(line, `${lang} ${w.id}`).not.toMatch(/wod\./) // ein fehlender Schlüssel würde als Schlüssel erscheinen
        expect(wodChips(w, t).every((c) => c.text && !c.text.includes('wod.'))).toBe(true)
      }
    }
  })

  it('Beispiele: AMRAP, Leiter, Runden, Gerätelisten', () => {
    const t = tFor('de')
    expect(wodMetaLine(WODS.find((w) => w.id === 'wod-01'), t)).toBe('AMRAP · 12 Min · Kein Gerät')
    expect(wodMetaLine(WODS.find((w) => w.id === 'wod-06'), t)).toBe('For time · Leiter 10-8-6-4-2 · Kettlebell')
    expect(wodMetaLine(WODS.find((w) => w.id === 'wod-10'), t)).toBe('For time · 4 Runden · Kettlebell + Klimmzugstange')
    expect(wodChips(WODS.find((w) => w.id === 'wod-03'), t).map((c) => c.text)).toEqual(['For time · 4 Runden', 'Zeitlimit 15 Min', 'Kein Gerät'])
  })

  it('Ergebnistext je Ergebnisart', () => {
    const t = tFor('de')
    const amrap = WODS.find((w) => w.id === 'wod-01')
    const time = WODS.find((w) => w.id === 'wod-03')
    const emom = WODS.find((w) => w.id === 'wod-02')
    expect(wodResultText({ rounds: 1 }, amrap, t, formatWodTime)).toBe('1 Runde')
    expect(wodResultText({ rounds: 6 }, amrap, t, formatWodTime)).toBe('6 Runden')
    expect(wodResultText({ timeSeconds: 754 }, time, t, formatWodTime)).toBe('12:34')
    expect(wodResultText({}, emom, t, formatWodTime)).toBe('erledigt')
    expect(wodResultText({ rounds: null }, amrap, t, formatWodTime)).toBe('erledigt')
  })

  it('Kurzform für die Dashboard-Zeile: Format und Umfang, ohne Gerät (passt in eine Zeile)', () => {
    const t = tFor('de')
    const wod = WODS.find((w) => w.id === 'wod-01')
    expect(wodShortMetaLine(wod, t)).toBe('AMRAP · 12 Min')
    // Gegenfall: die lange Form enthält weiterhin das Gerät
    expect(wodMetaLine(wod, t)).toContain('Kein Gerät')
    expect(wodShortMetaLine(WODS.find((w) => w.ladder), t)).toBe('For time · Leiter 10→2')
    for (const w of WODS) expect(wodShortMetaLine(w, t).length).toBeLessThanOrEqual(22)
  })
})
