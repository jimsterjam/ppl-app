import { describe, it, expect } from 'vitest'
import { showNoPlanNudge } from '../planNudge.js'

describe('showNoPlanNudge', () => {
  const base = { plansLoaded: true, hasAnyPlan: false, dismissed: false, hasDraft: false }

  it('Konto ohne Plan, nicht weggetippt, kein laufendes Workout: Karte wird gezeigt', () => {
    expect(showNoPlanNudge(base)).toBe(true)
  })

  it('Gegenannahmen: Plan vorhanden, weggetippt, laufendes Workout oder Pläne noch nicht geladen -> keine Karte', () => {
    expect(showNoPlanNudge({ ...base, hasAnyPlan: true })).toBe(false)
    expect(showNoPlanNudge({ ...base, dismissed: true })).toBe(false)
    expect(showNoPlanNudge({ ...base, hasDraft: true })).toBe(false)
    expect(showNoPlanNudge({ ...base, plansLoaded: false })).toBe(false)
    expect(showNoPlanNudge()).toBe(false)
  })
})
