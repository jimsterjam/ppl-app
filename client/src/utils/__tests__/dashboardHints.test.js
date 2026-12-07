import { describe, it, expect } from 'vitest'
import { showFirstUseHint } from '../dashboardHints'

describe('showFirstUseHint', () => {
  it('Neueinsteiger ohne Plan sehen die Hinweiszeile', () => {
    expect(showFirstUseHint({ isFirstUse: true, hasTodayPlan: false })).toBe(true)
  })

  it('Gegenfall: mit Plan entfällt sie (die Karte „Heute“ erklärt es)', () => {
    expect(showFirstUseHint({ isFirstUse: true, hasTodayPlan: true })).toBe(false)
  })

  it('Gegenfall: wer schon trainiert hat, sieht sie nie – mit oder ohne Plan', () => {
    expect(showFirstUseHint({ isFirstUse: false, hasTodayPlan: false })).toBe(false)
    expect(showFirstUseHint({ isFirstUse: false, hasTodayPlan: true })).toBe(false)
  })

  it('fehlende Angaben zeigen nichts', () => {
    expect(showFirstUseHint()).toBe(false)
    expect(showFirstUseHint({})).toBe(false)
  })
})
