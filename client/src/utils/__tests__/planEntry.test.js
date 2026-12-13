import { describe, it, expect } from 'vitest'
import { planEntryTarget } from '../planEntry.js'

describe('planEntryTarget', () => {
  it('ohne Plan: „Trainingsplan anlegen“ führt zu Neuer Plan', () => {
    expect(planEntryTarget(false)).toEqual({ route: 'plan-new', labelKey: 'dashboard.createPlan' })
  })
  it('mit Plan: „Meine Trainingspläne“ führt zur Planliste (Gegenannahme: nie zu Neuer Plan)', () => {
    expect(planEntryTarget(true)).toEqual({ route: 'plans', labelKey: 'dashboard.myPlans' })
    expect(planEntryTarget(undefined).route).toBe('plan-new')
  })
})
