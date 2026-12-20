import { describe, it, expect } from 'vitest'
import { createI18nInstance } from '@/i18n'
import { WODS, getWodById } from '@/data/wods'
import { wodPreviewText } from '@/utils/wodPreview'

const i18n = createI18nInstance()
i18n.global.locale.value = 'de'
const t = i18n.global.t

describe('Kurzinhalt eines Workouts (Liste)', () => {
  it('AMRAP: Menge und Name je Übung', () => {
    expect(wodPreviewText(getWodById('wod-13'), t)).toBe('15× Star Jump · 8× Push-up · 16× Mountain Climber')
  })
  it('Sekunden und Meter statt Wiederholungen', () => {
    expect(wodPreviewText(getWodById('wod-15'), t)).toContain('30 s Wall Sit')
    expect(wodPreviewText(getWodById('wod-14'), t)).toContain('20 m Farmers Walk')
  })
  it('EMOM: je Minute eine Aufgabe', () => {
    expect(wodPreviewText(getWodById('wod-18'), t)).toBe('Min 1: 12× Jump Squat · Min 2: 10× Push-up · Min 3: 20× Mountain Climber')
  })
  it('Tabata: Übungen und Arbeits-/Pausenzeit', () => {
    expect(wodPreviewText(getWodById('wod-28'), t)).toBe('Star Jump / Jump Squat · 20 s Belastung, 10 s Pause')
  })
  it('Leiter: Stufen vor den Übungen', () => {
    expect(wodPreviewText(getWodById('wod-06'), t)).toMatch(/^Leiter 10-8-6-4-2: /)
  })
  it('jedes Workout hat einen nicht leeren Kurzinhalt ohne fehlende Texte', () => {
    for (const wod of WODS) {
      const text = wodPreviewText(wod, t)
      expect(text.length, wod.id).toBeGreaterThan(5)
      expect(text, wod.id).not.toMatch(/wod\.|undefined|NaN/)
    }
  })
})
