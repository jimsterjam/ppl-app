import { describe, it, expect } from 'vitest'
import { buildCustomWod, draftProblems, draftToPayload, emptyDraft, isCustomWodId, newCustomWodId, newMovement, tabataDurationMin, CUSTOM_LIMITS } from '@/utils/wodCustomBuild'
import { WOD_BUILDER_EXERCISES } from '@/data/wodBuilderExercises'
import { defaultDurationSec, tabataTotalSec } from '@/utils/wodTimerPlan'
import { buildWodWarmup } from '@/data/wodWarmup'

describe('Eigene Workouts: Entwurf, Prüfung, Aufbau', () => {
  it('neue IDs sind gültig und verschieden', () => {
    const a = newCustomWodId()
    expect(isCustomWodId(a)).toBe(true)
    expect(newCustomWodId()).not.toBe(a)
    expect(isCustomWodId('wod-13')).toBe(false)
  })

  it('jeder Vorgabe-Entwurf ist speicherbar, sobald er einen Namen hat', () => {
    for (const format of ['amrap', 'emom', 'forTime', 'tabata']) {
      const draft = emptyDraft(format)
      expect(draftProblems(draft)).toEqual(['name'])
      draft.name = 'Test'
      expect(draftProblems(draft), format).toEqual([])
    }
  })

  it('Prüfung: leerer Name, keine Übung, Menge und Dauer außerhalb der Grenzen', () => {
    const draft = { ...emptyDraft('amrap'), name: '   ' }
    expect(draftProblems(draft)).toContain('name')
    expect(draftProblems({ ...draft, name: 'x', movements: [] })).toContain('exercises')
    expect(draftProblems({ ...draft, name: 'x', durationMin: 61 })).toContain('duration')
    expect(draftProblems({ ...draft, name: 'x', durationMin: 0 })).toContain('duration')
    expect(draftProblems({ ...draft, name: 'x', movements: [{ ...newMovement('1160'), reps: 201 }] })).toContain('amount')
    expect(draftProblems({ ...draft, name: 'x', movements: [{ ...newMovement('1160'), reps: 200 }] })).toEqual([])
    expect(draftProblems({ ...draft, name: 'x', movements: [{ exerciseId: '9999', exercise: 'x', reps: 5 }] })).toContain('exercise')
    const many = Array.from({ length: CUSTOM_LIMITS.maxMovements + 1 }, () => newMovement('1160'))
    expect(draftProblems({ ...draft, name: 'x', movements: many })).toContain('exercises')
  })

  it('Nutzlast für den Server: nur Felder des Formats, ohne Namen der Übungen, Name gekürzt', () => {
    const draft = { ...emptyDraft('forTime'), name: ` ${'x'.repeat(60)} ` }
    const payload = draftToPayload(draft)
    expect(Object.keys(payload).sort()).toEqual(['format', 'movements', 'name', 'rounds', 'timeCapMin'])
    expect(payload.name).toHaveLength(CUSTOM_LIMITS.nameMax)
    expect(payload.movements.every((m) => m.exercise === undefined && m.exerciseId)).toBe(true)
    expect(Object.keys(draftToPayload({ ...emptyDraft('tabata'), name: 'T' })).sort()).toEqual(['format', 'movements', 'name'])
    expect(Object.keys(draftToPayload({ ...emptyDraft('emom'), name: 'E' })).sort()).toEqual(['durationMin', 'format', 'minutes', 'name'])
  })

  it('Aufbau wie ein fertiges Workout: Ergebnisart, Equipment, Tabata-Dauer passt zum Timer', () => {
    const amrap = buildCustomWod({ ...emptyDraft('amrap'), name: 'Mein AMRAP' })
    expect(amrap).toMatchObject({ custom: true, name: 'Mein AMRAP', resultType: 'rounds', equipment: ['none'] })
    expect(buildCustomWod({ ...emptyDraft('forTime'), name: 'Z' }).resultType).toBe('time')
    expect(buildCustomWod({ ...emptyDraft('emom'), name: 'E' }).resultType).toBe('none')
    const kb = buildCustomWod({ ...emptyDraft('amrap'), name: 'K', movements: [newMovement('0549'), newMovement('0652')] })
    expect(kb.equipment).toEqual(['kettlebell', 'pullUpBar'])
    for (let n = 1; n <= CUSTOM_LIMITS.maxTabataMovements; n++) {
      const draft = { ...emptyDraft('tabata'), name: 'T', movements: Array.from({ length: n }, () => newMovement('1160', { withAmount: false })) }
      const wod = buildCustomWod(draft)
      expect(wod.durationMin).toBe(tabataDurationMin(n))
      expect(tabataTotalSec(wod), `${n} Übungen`).toBe(wod.durationMin * 60) // Blockzahl des Timers = Zahl der Übungen
      expect(defaultDurationSec(wod)).toBe(wod.durationMin * 60)
    }
  })

  it('Baukasten-Übungen: jede hat Menge im erlaubten Bereich und Aufwärmzuordnung', () => {
    for (const ex of WOD_BUILDER_EXERCISES) {
      const mv = newMovement(ex.exerciseId)
      expect(mv[ex.unit], ex.exercise).toBeGreaterThan(0)
      expect(buildWodWarmup({ movements: [mv], equipment: [ex.equipment] }).prep.length, ex.exercise).toBeGreaterThan(0)
    }
  })

  it('Gegenfall: unbekannte Übung ergibt kein Movement', () => {
    expect(newMovement('9999')).toBeNull()
  })
})
