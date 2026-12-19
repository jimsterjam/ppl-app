import { describe, it, expect } from 'vitest'
import { wodBuilderHints, emomMaxReps, roundMaxReps, HIGH_FACTOR } from '@/utils/wodBuilderHints'
import { emptyDraft, newMovement } from '@/utils/wodCustomBuild'

const keys = (draft) => wodBuilderHints(draft).map((h) => h.key)

describe('Hinweise im Baukasten (feste Regeln, Grenzen aus den fertigen Workouts)', () => {
  it('Grenzen kommen aus den fertigen Workouts', () => {
    expect(emomMaxReps('0549')).toBe(15) // Kettlebell Swing: höchstens 15 in einer EMOM-Minute (wod-19)
    expect(emomMaxReps('1160')).toBe(6) // Burpee: höchstens 6 (wod-02, wod-09)
    expect(emomMaxReps('9019')).toBe(0) // nicht in einer fertigen EMOM
    expect(roundMaxReps('amrap')).toBeGreaterThan(30)
  })

  it('EMOM: deutlich mehr Wiederholungen als in den fertigen Workouts → Hinweis; Grenzwert und knapp darunter nicht', () => {
    const draft = emptyDraft('emom')
    draft.minutes = [[{ ...newMovement('1160'), reps: 6 * HIGH_FACTOR }]] // genau 9 = Grenze
    draft.durationMin = 10
    expect(keys(draft)).not.toContain('emomHigh')
    draft.minutes = [[{ ...newMovement('1160'), reps: 10 }]]
    expect(keys(draft)).toContain('emomHigh')
    const hint = wodBuilderHints(draft).find((h) => h.key === 'emomHigh')
    expect(hint.params).toEqual({ n: 1, exercise: 'burpee', reps: 10, max: 6 })
  })

  it('Gegenfall: Übung ohne Vergleichswert in einer fertigen EMOM bekommt keinen Mengen-Hinweis', () => {
    const draft = emptyDraft('emom')
    draft.minutes = [[{ ...newMovement('0630'), reps: 200 }]]
    // Mountain Climber ist in einer fertigen EMOM (20), 200 ist weit darüber → Hinweis; Plank hat keinen Vergleich → keiner
    expect(keys(draft)).toContain('emomHigh')
    draft.minutes = [[{ ...newMovement('9019'), seconds: 600 }]]
    expect(keys(draft)).not.toContain('emomHigh')
  })

  it('EMOM: mehr Aufgaben als Minuten → Hinweis', () => {
    const draft = emptyDraft('emom')
    draft.durationMin = 2
    expect(keys(draft)).toContain('emomSlots') // 3 Aufgaben, 2 Minuten
    draft.durationMin = 3
    expect(keys(draft)).not.toContain('emomSlots')
  })

  it('AMRAP: sehr große Runde → Hinweis, übliche Runde nicht', () => {
    const draft = emptyDraft('amrap')
    expect(keys(draft)).not.toContain('roundHigh')
    draft.movements = [{ ...newMovement('1160'), reps: 200 }]
    expect(keys(draft)).toContain('roundHigh')
  })

  it('Tabata hat keine Mengen, daher nie einen Mengen-Hinweis', () => {
    const draft = emptyDraft('tabata')
    expect(keys(draft).filter((k) => k !== 'equipment')).toEqual([])
  })

  it('Equipment: nennt das nötige Gerät, ohne Gerät kein Hinweis', () => {
    const draft = emptyDraft('amrap')
    expect(keys(draft)).not.toContain('equipment')
    draft.movements = [newMovement('0549'), newMovement('0032')]
    const hint = wodBuilderHints(draft).find((h) => h.key === 'equipment')
    expect(hint.type).toBe('info')
    expect(hint.params.list).toEqual(['kettlebell', 'barbell'])
  })

  it('kein Entwurf: keine Hinweise, kein Fehler', () => {
    expect(wodBuilderHints(null)).toEqual([])
  })
})
