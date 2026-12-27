import { describe, it, expect } from 'vitest'
import {
  classifyExercise,
  getRepTarget,
  getWeightSuggestion as rawGetWeightSuggestion,
  getSuggestionForSet,
  getProgressionStatus,
  STRONG_DROP_RATIO,
  hasDeliberateNote,
  normalizeTrainingGoal,
  isExplosiveExercise,
  resolveExerciseGoal,
  toSaveableKg,
  progressionStateSuggestsWeight
} from '../weightSuggestion.js'

const squat = { name: 'Kniebeugen mit der Langhantel', name_en: 'barbell high bar squat', category: 'Legs', equipment: 'Langhantel', aiMetadata: { exerciseType: 'compound' } }
const lateralRaise = { name: 'Seitheben Kurzhanteln', name_en: 'dumbbell lateral raise', category: 'Push', equipment: 'Kurzhanteln', aiMetadata: { exerciseType: 'compound' } }
const crunch = { name: 'Crunch', name_en: 'crunch', category: 'Core', equipment: 'Körpergewicht', aiMetadata: { exerciseType: 'core' } }

// Feste Kraft-Schemata: Steigern erst nach zweimal Schaffen (Absprache Jimmy 21.10.). Diese Tests prüfen die Vorschlags-Berechnung und
// simulieren deshalb eine bereits bestätigte Vorsession; die Bestätigungs-Regel selbst steht in 'Bestätigen vor dem Steigern'.
const getWeightSuggestion = (info, last, goal, options = {}) =>
  rawGetWeightSuggestion(info, last, goal, { previousSessions: [last], ...options })

function session(sets) {
  return { name: squat.name, setDetails: sets }
}

describe('Hinweis „Nur ein Vorschlag“ nur bei genannten Gewichten', () => {
  it('Steigern und Zurück zum letzten Gewicht nennen ein Gewicht', () => {
    expect(progressionStateSuggestsWeight('increase')).toBe(true)
    expect(progressionStateSuggestsWeight('restore')).toBe(true)
  })
  it('Gegenfall: Halten, Knapp dran, Aufbauen, Bestätigen und kein Status zeigen keinen Zusatz', () => {
    for (const state of ['hold', 'close', 'climb', 'confirm', 'rebuild', undefined, null]) {
      expect(progressionStateSuggestsWeight(state)).toBe(false)
    }
  })
})

describe('Vorschlags-Gewichte liegen auf dem speicherbaren 0,25-kg-Raster', () => {
  it('toSaveableKg rundet auf den nächsten 0,25-Schritt', () => {
    expect(toSaveableKg(64.8)).toBe(64.75)
    expect(toSaveableKg(62.5)).toBe(62.5)
    expect(toSaveableKg(62.125)).toBe(62.25)
  })
  it('krummer Ausgangswert (62,3) + 2,5 ergibt keinen krummen Vorschlag; Gegenfall: Wert auf dem Raster bleibt exakt', () => {
    const odd = session([{ reps: 12, weight: 62.3 }, { reps: 12, weight: 62.3 }])
    const ok = session([{ reps: 12, weight: 60 }, { reps: 12, weight: 60 }])
    const a = getWeightSuggestion(squat, odd, 'hypertrophy')?.suggestedWeights
    const b = getWeightSuggestion(squat, ok, 'hypertrophy')?.suggestedWeights
    expect(a?.length).toBeGreaterThan(0)
    for (const w of [...a, ...b]) expect((w * 4) % 1).toBe(0)
    expect(b).toEqual([62.5, 62.5])
  })
})

describe('classifyExercise / getRepTarget', () => {
  it('Grundübung aus dem Katalog', () => {
    expect(classifyExercise(squat)).toBe('compound')
    expect(getRepTarget(squat, 'strength')).toMatchObject({ mode: 'fixed', min: 1, max: 6, target: 5 })
    expect(getRepTarget(squat, 'hypertrophy')).toMatchObject({ mode: 'range', min: 8, max: 12, target: 12 })
  })

  it('Katalog-Fehler: Seitheben wird trotz "compound" als Isolation behandelt', () => {
    expect(classifyExercise(lateralRaise)).toBe('isolation')
    // Isolation im Kraft-Workout = Zubehör -> Bereich 8-12 wie Muskelaufbau
    expect(getRepTarget(lateralRaise, 'strength')).toMatchObject({ mode: 'range', target: 12 })
    expect(getRepTarget(lateralRaise, 'hypertrophy').target).toBe(12)
  })

  it('Rumpfübungen bekommen kein Ziel', () => {
    expect(getRepTarget(crunch, 'hypertrophy')).toBeNull()
  })

  it('unbekanntes Ziel fällt auf Muskelaufbau zurück', () => {
    expect(normalizeTrainingGoal(undefined)).toBe('hypertrophy')
    expect(normalizeTrainingGoal('max_strength')).toBe('strength')
  })
})

describe('getWeightSuggestion', () => {
  it('alle Sätze am Ziel -> Vorschlag pro Satz (+2.5 kg Langhantel)', () => {
    const last = session([{ reps: 5, weight: 60 }, { reps: 5, weight: 60 }, { reps: 5, weight: 60 }])
    expect(getWeightSuggestion(squat, last, 'strength')).toEqual({
      targetReps: 5,
      increment: 2.5,
      baseWeight: 60,
      suggestedWeights: [62.5, 62.5, 62.5],
      backoffSets: 0
    })
  })

  it('ein Satz unter dem Ziel -> kein Vorschlag (keine Senkung)', () => {
    const last = session([{ reps: 5, weight: 60 }, { reps: 5, weight: 60 }, { reps: 4, weight: 60 }])
    expect(getWeightSuggestion(squat, last, 'strength')).toBeNull()
  })

  it('Aufwärmsätze werden ignoriert', () => {
    const last = session([
      { reps: 3, weight: 20, isWarmup: true },
      { reps: 12, weight: 60 },
      { reps: 12, weight: 60 }
    ])
    expect(getWeightSuggestion(squat, last, 'hypertrophy')?.suggestedWeights).toEqual([62.5, 62.5])
  })

  it('Trainingsziel entscheidet: 5 Wdh. reichen bei Kraft, nicht bei Muskelaufbau', () => {
    const last = session([{ reps: 5, weight: 80 }, { reps: 5, weight: 80 }])
    expect(getWeightSuggestion(squat, last, 'strength')).not.toBeNull()
    expect(getWeightSuggestion(squat, last, 'hypertrophy')).toBeNull()
  })

  it('Kurzhanteln: +2 kg', () => {
    const last = { setDetails: [{ reps: 12, weight: 10 }, { reps: 12, weight: 10 }] }
    expect(getWeightSuggestion(lateralRaise, last, 'hypertrophy')?.suggestedWeights).toEqual([12, 12])
  })

  it('unterschiedliche Gewichte in den Arbeitssätzen -> kein Vorschlag', () => {
    const dropped = session([100, 100, 100, 95, 95].map((weight) => ({ reps: 5, weight })))
    const ascending = session([90, 95, 100].map((weight) => ({ reps: 5, weight })))
    expect(getWeightSuggestion(squat, dropped, 'strength')).toBeNull()
    expect(getWeightSuggestion(squat, ascending, 'strength')).toBeNull()
  })

  it('Aufwärmsatz mit anderem Gewicht stört nicht', () => {
    const last = session([{ reps: 5, weight: 60, isWarmup: true }, { reps: 5, weight: 100 }, { reps: 5, weight: 100 }])
    expect(getWeightSuggestion(squat, last, 'strength')?.suggestedWeights).toEqual([102.5, 102.5])
  })

  it('Körpergewicht / 0 kg / Speed-Variante / keine Historie -> kein Vorschlag', () => {
    expect(getWeightSuggestion({ ...squat, equipment: 'Körpergewicht' }, session([{ reps: 10, weight: 0 }]), 'hypertrophy')).toBeNull()
    expect(getWeightSuggestion(squat, session([{ reps: 10, weight: 0 }]), 'hypertrophy')).toBeNull()
    expect(getWeightSuggestion({ ...squat, name_en: 'barbell speed squat' }, session([{ reps: 10, weight: 60 }]), 'hypertrophy')).toBeNull()
    expect(getWeightSuggestion(squat, null, 'hypertrophy')).toBeNull()
    expect(getWeightSuggestion(crunch, session([{ reps: 20, weight: 10 }]), 'hypertrophy')).toBeNull()
  })

  it('5x5-Beispiele: nur alle fünf Sätze mit 5 Wdh. führen zum Vorschlag', () => {
    const at100 = (reps) => session(reps.map((r) => ({ reps: r, weight: 100 })))
    expect(getWeightSuggestion(squat, at100([5, 5, 5, 5, 5]), 'strength')?.suggestedWeights[0]).toBe(102.5)
    expect(getWeightSuggestion(squat, at100([5, 5, 5, 5, 4]), 'strength')).toBeNull()
    expect(getWeightSuggestion(squat, at100([5, 5, 5, 4, 4]), 'strength')).toBeNull()
    expect(getWeightSuggestion(squat, at100([5, 5, 4, 4, 3]), 'strength')).toBeNull()
  })

  it('Satzanzahl spielt keine Rolle: 3x5 nach 5x5 -> trotzdem Vorschlag', () => {
    const three = session([{ reps: 5, weight: 100 }, { reps: 5, weight: 100 }, { reps: 5, weight: 100 }])
    expect(getWeightSuggestion(squat, three, 'strength')?.suggestedWeights).toEqual([102.5, 102.5, 102.5])
  })

  it('nicht abgehakte Sätze (done: false) zählen nicht', () => {
    const last = session([{ reps: 5, weight: 100 }, { reps: 5, weight: 100 }, { reps: 2, weight: 100, done: false }])
    expect(getWeightSuggestion(squat, last, 'strength')?.suggestedWeights).toEqual([102.5, 102.5])
  })

  it('getSuggestionForSet: mehr Sätze als letztes Mal -> letzter Wert', () => {
    const suggestion = { suggestedWeights: [62.5, 65] }
    expect(getSuggestionForSet(suggestion, 0)).toBe(62.5)
    expect(getSuggestionForSet(suggestion, 3)).toBe(65)
    expect(getSuggestionForSet(null, 0)).toBeNull()
  })
})

describe('getProgressionStatus', () => {
  const at100 = (reps) => session(reps.map((r) => ({ reps: r, weight: 100 })))

  it('5/5/5/5/5 -> Steigern mit Vorschlag', () => {
    const s = getProgressionStatus(squat, at100([5, 5, 5, 5, 5]), 'strength', { previousSessions: [at100([5, 5, 5, 5, 5])] })
    expect(s).toMatchObject({ state: 'increase', weight: 100, targetReps: 5, sets: 5 })
    expect(s.suggestion.suggestedWeights[0]).toBe(102.5)
  })

  it('5/5/5/5/4 -> Knapp dran', () => {
    expect(getProgressionStatus(squat, at100([5, 5, 5, 5, 4]), 'strength')).toMatchObject({ state: 'close', missingReps: 1, suggestion: null })
  })

  it('5/5/4/4/3 -> Halten mit 21 von 25', () => {
    expect(getProgressionStatus(squat, at100([5, 5, 4, 4, 3]), 'strength')).toMatchObject({ state: 'hold', totalReps: 21, targetTotal: 25 })
  })

  it('zwei Sätze je 1 Wdh. zu wenig -> Halten, nicht Knapp dran', () => {
    expect(getProgressionStatus(squat, at100([5, 5, 5, 4, 4]), 'strength')?.state).toBe('hold')
  })

  it('unterschiedliche Gewichte / keine Historie / Körpergewicht -> null', () => {
    const mixed = session([100, 100, 95].map((weight) => ({ reps: 5, weight })))
    expect(getProgressionStatus(squat, mixed, 'strength')).toBeNull()
    expect(getProgressionStatus(squat, null, 'strength')).toBeNull()
    expect(getProgressionStatus({ ...squat, equipment: 'Körpergewicht' }, at100([5, 5]), 'strength')).toBeNull()
  })
})

describe('Trainingsart pro Übung', () => {
  it('explosive Übungen werden am Namen erkannt, Fehltreffer nicht', () => {
    expect(isExplosiveExercise({ name: 'Trap Bar Jumps' })).toBe(true)
    expect(isExplosiveExercise({ name_en: 'power clean' })).toBe(true)
    expect(isExplosiveExercise({ name: 'Kettlebell einarmiges Reißen' })).toBe(true)
    expect(isExplosiveExercise({ name_en: 'front squat barbell clean-grip' })).toBe(false)
    expect(isExplosiveExercise({ name_en: 'assisted hanging knee raise with throw down' })).toBe(false)
    expect(isExplosiveExercise({ name_en: 'jump rope' })).toBe(false)
    expect(isExplosiveExercise(squat)).toBe(false)
  })

  it('eigene Wahl > automatisch explosiv > Workout-Ziel', () => {
    expect(resolveExerciseGoal(squat, 'strength')).toBe('strength')
    expect(resolveExerciseGoal(lateralRaise, 'strength', 'hypertrophy')).toBe('hypertrophy')
    expect(resolveExerciseGoal({ name: 'Trap Bar Jumps' }, 'strength')).toBe('explosive')
    expect(resolveExerciseGoal({ name: 'Trap Bar Jumps' }, 'strength', 'strength')).toBe('strength')
    expect(resolveExerciseGoal(squat, 'strength', 'unsinn')).toBe('strength')
  })

  it('explosiv: kein Wiederholungsziel, kein Vorschlag, kein Halten-Text', () => {
    const last = session([{ reps: 3, weight: 30 }, { reps: 3, weight: 30 }])
    expect(getRepTarget(squat, 'explosive')).toBeNull()
    expect(getWeightSuggestion(squat, last, 'explosive')).toBeNull()
    expect(getProgressionStatus(squat, last, 'explosive')).toBeNull()
  })

  it('Isolationsübung im Kraft-Workout auf Muskelaufbau gestellt -> Ziel 12', () => {
    expect(getRepTarget(lateralRaise, resolveExerciseGoal(lateralRaise, 'strength', 'hypertrophy')).target).toBe(12)
  })
})

describe('Zusatzsätze (Back-off) nach den Hauptsätzen', () => {
  const sets = (list) => session(list.map(([reps, weight]) => ({ reps, weight })))

  it('5x5 mit 100 kg + 2x10 mit 80 kg -> Vorschlag nur für die 5 Hauptsätze', () => {
    const s = getWeightSuggestion(squat, sets([[5, 100], [5, 100], [5, 100], [5, 100], [5, 100], [10, 80], [10, 80]]), 'strength')
    expect(s.suggestedWeights).toEqual([102.5, 102.5, 102.5, 102.5, 102.5])
    expect(s.backoffSets).toBe(2)
    expect(getSuggestionForSet(s, 4)).toBe(102.5)
    expect(getSuggestionForSet(s, 5)).toBeNull()
  })

  it('Zusatzsätze egal für Knapp dran / Halten', () => {
    const last = sets([[5, 100], [5, 100], [5, 100], [5, 100], [4, 100], [8, 80], [6, 80]])
    expect(getProgressionStatus(squat, last, 'strength')).toMatchObject({ state: 'close', sets: 5, totalReps: 24 })
  })

  it('kleine Reduzierung (100 -> 95 kg, weniger als 15 %) verhindert den Vorschlag', () => {
    expect(getWeightSuggestion(squat, sets([[5, 100], [5, 100], [5, 100], [5, 95], [5, 95]]), 'strength')).toBeNull()
    expect(getWeightSuggestion(squat, sets([[5, 100], [5, 100], [5, 85]]), 'strength')).not.toBeNull()
  })

  it('ohne Zusatzsätze letztes Mal: mehr Sätze heute bekommen weiter den letzten Wert', () => {
    const s = getWeightSuggestion(squat, sets([[5, 100], [5, 100]]), 'strength')
    expect(s.backoffSets).toBe(0)
    expect(getSuggestionForSet(s, 3)).toBe(102.5)
  })

  it('Pyramide (erster Satz nicht der schwerste) -> weiter kein Vorschlag', () => {
    expect(getWeightSuggestion(squat, sets([[5, 90], [5, 100], [5, 80]]), 'strength')).toBeNull()
  })
})

describe('Schema statt fester Zahl', () => {
  const sets = (reps, weight = 100) => session(reps.map((r) => ({ reps: r, weight })))

  it('Kraft: Schema wird aus den Sessions erkannt (6x1, 4x5, 6x6)', () => {
    expect(getRepTarget(squat, 'strength', { sessions: [sets([1, 1, 1, 1, 1, 1])] }).target).toBe(1)
    expect(getRepTarget(squat, 'strength', { sessions: [sets([5, 5, 5, 5])] }).target).toBe(5)
    expect(getRepTarget(squat, 'strength', { sessions: [sets([6, 6, 6, 6, 6, 6])] }).target).toBe(6)
    // Gleichstand -> höhere Zahl; 7 wird auf 6 begrenzt; alles über 7 ist kein Kraft-Schema
    // (Muskelaufbau-Session) und zählt nicht; ohne Verlauf 5
    expect(getRepTarget(squat, 'strength', { sessions: [sets([5, 5, 4, 4])] }).target).toBe(5)
    expect(getRepTarget(squat, 'strength', { sessions: [sets([7, 7, 7])] }).target).toBe(6)
    expect(getRepTarget(squat, 'strength', { sessions: [sets([8, 8, 8])] }).target).toBe(5)
    expect(getRepTarget(squat, 'strength').target).toBe(5)
  })

  it('Kraft 4x5 geschafft -> mehr Gewicht, 5/5/5/4/3 -> Halten', () => {
    expect(getProgressionStatus(squat, sets([5, 5, 5, 5]), 'strength', { previousSessions: [sets([5, 5, 5, 5])] }).state).toBe('increase')
    expect(getProgressionStatus(squat, sets([5, 5, 5, 4, 3]), 'strength').state).toBe('hold')
  })

  it('Singles (6x1): erst nach zweimal Schaffen mit demselben Gewicht steigern', () => {
    const singles = sets([1, 1, 1, 1, 1, 1], 140)
    expect(getProgressionStatus(squat, singles, 'strength').state).toBe('confirm')
    expect(getProgressionStatus(squat, singles, 'strength', { previousSessions: [sets([1, 1, 1, 1, 1, 1], 140)] }).state).toBe('increase')
    expect(getProgressionStatus(squat, singles, 'strength', { previousSessions: [sets([1, 1, 1, 1, 1, 1], 137.5)] }).state).toBe('confirm')
    // 5x5 braucht keine Bestätigung
    expect(getProgressionStatus(squat, sets([5, 5, 5, 5, 5]), 'strength', { previousSessions: [sets([5, 5, 5, 5, 5])] }).state).toBe('increase')
  })

  it('Muskelaufbau 8-12: klettern, erst bei 12 überall mehr Gewicht', () => {
    const s10 = getProgressionStatus(squat, sets([10, 10, 10], 60), 'hypertrophy')
    expect(s10).toMatchObject({ state: 'climb', minReps: 10, nextReps: 11, max: 12 })
    expect(getProgressionStatus(squat, sets([12, 11, 10], 60), 'hypertrophy').nextReps).toBe(11)
    expect(getProgressionStatus(squat, sets([12, 12, 12], 60), 'hypertrophy').state).toBe('increase')
    // nach einer Steigerung auch unter 8: weiter klettern, nie senken
    expect(getProgressionStatus(squat, sets([7, 7, 6], 62.5), 'hypertrophy')).toMatchObject({ state: 'climb', nextReps: 7 })
    expect(getWeightSuggestion(squat, sets([10, 10, 10], 60), 'hypertrophy')).toBeNull()
  })
})

describe('Trainingsart-passende Historie und 7er-Übergang', () => {
  const sets = (reps, weight = 100, extra = {}) => ({ ...session(reps.map((r) => ({ reps: r, weight }))), ...extra })

  it('Kraft-Session (5x85) zählt nicht für Muskelaufbau (User-Report)', () => {
    const kraft = sets([5, 5, 5], 85, { __workoutGoal: 'strength' })
    expect(getProgressionStatus(squat, kraft, 'hypertrophy')).toBeNull()
    // alte Session ohne Ziel: 5 Wdh. sind für 8-12 unplausibel -> ebenfalls ignoriert
    expect(getProgressionStatus(squat, sets([5, 5, 5], 85), 'hypertrophy')).toBeNull()
    // Muskelaufbau-Session davor wird dann genommen
    const hyp = sets([10, 10, 10], 60, { __workoutGoal: 'hypertrophy' })
    expect(getProgressionStatus(squat, kraft, 'hypertrophy', { previousSessions: [hyp] })).toMatchObject({ state: 'climb', weight: 60 })
  })

  it('Muskelaufbau-Session zählt nicht für das Kraft-Schema', () => {
    const hyp = sets([12, 12, 12], 60, { __workoutGoal: 'hypertrophy' })
    expect(getProgressionStatus(squat, hyp, 'strength')).toBeNull()
    expect(getRepTarget(squat, 'strength', { sessions: [hyp] }).target).toBe(5)
  })

  it('Kraft: 7+ in allen Hauptsätzen -> mehr Gewicht, deutlich über dem Schema', () => {
    const s = getProgressionStatus(squat, sets([7, 7, 8]), 'strength', { previousSessions: [sets([5, 5, 5])] })
    expect(s).toMatchObject({ state: 'increase', aboveScheme: true })
    expect(getProgressionStatus(squat, sets([5, 5, 5]), 'strength', { previousSessions: [sets([5, 5, 5])] }).aboveScheme).toBe(false)
  })

  it('Muskelaufbau unter 8 -> klettern mit Hinweis "unter dem Zielbereich"', () => {
    expect(getProgressionStatus(squat, sets([7, 7, 7], 60), 'hypertrophy')).toMatchObject({ state: 'climb', nextReps: 8, belowRange: true })
    expect(getProgressionStatus(squat, sets([9, 9, 9], 60), 'hypertrophy').belowRange).toBe(false)
  })
})

describe('Bestätigen vor dem Steigern (Absprache Jimmy 21.10.)', () => {
  const at = (reps, weight = 100) => session(reps.map((r) => ({ reps: r, weight })))

  it('5x5 zum ersten Mal geschafft -> festigen, kein Gewichtsvorschlag', () => {
    const s = rawGetWeightSuggestion(squat, at([5, 5, 5, 5, 5]), 'strength')
    expect(s).toBeNull()
    expect(getProgressionStatus(squat, at([5, 5, 5, 5, 5]), 'strength')).toMatchObject({ state: 'confirm', weight: 100, sets: 5, targetReps: 5, suggestion: null })
  })

  it('5x5 mit demselben Gewicht schon in der Session davor geschafft -> Steigern', () => {
    const s = getProgressionStatus(squat, at([5, 5, 5, 5, 5]), 'strength', { previousSessions: [at([5, 5, 5, 5, 5])] })
    expect(s).toMatchObject({ state: 'increase' })
    expect(s.suggestion.suggestedWeights[0]).toBe(102.5)
  })

  it('Vorsession mit anderem Gewicht oder nicht geschafft zählt nicht als Bestätigung', () => {
    expect(getProgressionStatus(squat, at([5, 5, 5, 5, 5]), 'strength', { previousSessions: [at([5, 5, 5, 5, 5], 97.5)] }).state).toBe('confirm')
    expect(getProgressionStatus(squat, at([5, 5, 5, 5, 5]), 'strength', { previousSessions: [at([5, 5, 5, 5, 4])] }).state).toBe('confirm')
  })

  it('deutlich über dem Schema (7+ Wdh. in allen Sätzen) -> sofort steigern, Gewicht war zu leicht', () => {
    expect(getProgressionStatus(squat, at([7, 7, 8]), 'strength').state).toBe('increase')
  })

  it('Muskelaufbau (8-12) bleibt unverändert: alle Sätze 12 -> Steigern', () => {
    expect(getProgressionStatus(squat, at([12, 12, 12], 60), 'hypertrophy').state).toBe('increase')
  })
})

// Fund Jimmy 17.11./19.11.: Nach 75 kg -> 40 kg zeigte der Kasten im nächsten Workout "Steigern auf 42,5 kg". Die Regel steckt jetzt in
// der gemeinsamen Engine (Workout-Kasten, "Nächstes Mal" und Coach-Zustand nutzen sie).
describe('starker Einbruch gegenüber der Einheit davor', () => {
  const wadenpresse = { name: 'Lever Calf Press', name_en: 'lever calf press', category: 'Legs', equipment: 'Maschine', aiMetadata: { exerciseType: 'isolation' } }
  const at = (weight, reps = [12, 12, 12], extra = {}) => ({ setDetails: reps.map((r) => ({ reps: r, weight, done: true })), ...extra })
  const status = (last, previous, options = {}) => getProgressionStatus(wadenpresse, last, 'hypertrophy', { previousSessions: previous, ...options })

  it('Schwelle ist 20 %', () => {
    expect(STRONG_DROP_RATIO).toBe(0.2)
  })

  it('75 -> 40 kg ohne Grund: "restore" mit dem früheren Gewicht, kein Steigerungsvorschlag', () => {
    const s = status(at(40), [at(75)])
    expect(s).toMatchObject({ state: 'restore', weight: 40, previousWeight: 75, suggestion: null })
    expect(rawGetWeightSuggestion(wadenpresse, at(40), 'hypertrophy', { previousSessions: [at(75)] })).toBeNull()
  })

  it('mit Notiz an der Übung, am Satz oder ausdrücklich bewusst: "rebuild" (gleiches Gewicht, dann schrittweise)', () => {
    expect(status(at(40, [12, 12, 12], { note: 'Knie schonen' }), [at(75)]).state).toBe('rebuild')
    expect(status({ setDetails: [{ reps: 12, weight: 40, done: true, notes: 'Erholungswoche' }, { reps: 12, weight: 40, done: true }, { reps: 12, weight: 40, done: true }] }, [at(75)]).state).toBe('rebuild')
    expect(status(at(40), [at(75)], { deliberate: true }).state).toBe('rebuild')
  })

  it('genau 20 % zählt, knapp darunter nicht (dann wie bisher)', () => {
    expect(status(at(80), [at(100)]).state).toBe('restore')
    expect(status(at(81), [at(100)]).state).toBe('increase')
  })

  it('Gegenproben: leere Notiz, deliberate=false oder Truthy ohne true zählen nicht; mehr Gewicht, gleiches Gewicht und ohne Vorgänger sind kein Einbruch', () => {
    expect(status(at(40, [12, 12, 12], { note: '   ' }), [at(75)]).state).toBe('restore')
    expect(status(at(40), [at(75)], { deliberate: 'ja' }).state).toBe('restore')
    expect(hasDeliberateNote({ note: '' })).toBe(false)
    expect(hasDeliberateNote(null)).toBe(false)
    for (const previous of [[at(30)], [at(40)], []]) expect(status(at(40), previous).state).not.toMatch(/restore|rebuild/)
  })

  it('Gegenprobe: Einheit davor mit anderer Trainingsart, Körpergewicht oder Pyramide gilt nicht als Vergleich', () => {
    const strength = at(75, [5, 5, 5], { __workoutGoal: 'strength' })
    expect(status(at(40), [strength]).state).not.toMatch(/restore|rebuild/)
    expect(status(at(40), [{ setDetails: [{ reps: 12, weight: 0, done: true }] }])?.state ?? 'increase').not.toMatch(/restore|rebuild/)
    expect(status(at(40), [{ setDetails: [{ reps: 12, weight: 60, done: true }, { reps: 10, weight: 70, done: true }, { reps: 8, weight: 80, done: true }] }])?.state ?? 'x').not.toMatch(/restore|rebuild/)
  })

  it('Gegenprobe: Übung ohne Gewicht-Ziel (Körpergewicht, Zeit) bekommt keine Einschätzung', () => {
    expect(getProgressionStatus(crunch, at(40), 'hypertrophy', { previousSessions: [at(75)] })).toBeNull()
    expect(getProgressionStatus({ ...wadenpresse, measureMode: 'time' }, at(40), 'hypertrophy', { previousSessions: [at(75)] })).toBeNull()
  })
})

// F16 Etappe 5b: Antwort "Am Limit" beim letzten Satz -> Halten statt Steigern/Bestätigen (wie "Nächstes Mal" auf dem Server).
describe('Antwort zum letzten Satz im Hinweis über den Sätzen', () => {
  const at100 = (reps, answer) => ({ ...session(reps.map((r) => ({ reps: r, weight: 100, done: true }))), ...(answer ? { __athleteAnswer: answer } : {}) })
  const limit = (value) => ({ topic: 'last_set', answer: value })
  const confirmed = [at100([5, 5, 5, 5, 5])]

  it('Ausgangslage: ohne Antwort steigern, beim ersten Schaffen bestätigen', () => {
    expect(getProgressionStatus(squat, at100([5, 5, 5, 5, 5]), 'strength', { previousSessions: confirmed }).state).toBe('increase')
    expect(getProgressionStatus(squat, at100([5, 5, 5, 5, 5]), 'strength').state).toBe('confirm')
  })

  it('am Limit (sauber und wackelig): Steigern wird zum Halten, ohne Vorschlag', () => {
    for (const value of ['limit_clean', 'limit_shaky']) {
      const s = getProgressionStatus(squat, at100([5, 5, 5, 5, 5], limit(value)), 'strength', { previousSessions: confirmed })
      expect(s).toMatchObject({ state: 'hold', heldByAnswer: true, suggestion: null, weight: 100 })
    }
  })

  it('am Limit beim ersten Schaffen (Bestätigen): ebenfalls Halten', () => {
    expect(getProgressionStatus(squat, at100([5, 5, 5, 5, 5], limit('limit_clean')), 'strength')).toMatchObject({ state: 'hold', heldByAnswer: true })
  })

  it('Muskelaufbau (Bereich): oberes Ende überall + am Limit -> Halten', () => {
    const calf = { name: 'Wadenheben', setDetails: [12, 12, 12].map((r) => ({ reps: r, weight: 40, done: true })) }
    expect(getProgressionStatus(lateralRaise, calf, 'hypertrophy').state).toBe('increase')
    expect(getProgressionStatus(lateralRaise, { ...calf, __athleteAnswer: limit('limit_clean') }, 'hypertrophy')).toMatchObject({ state: 'hold', heldByAnswer: true })
  })

  it('Gegenprobe: "leicht", "noch Luft", andere Themen und Antworten ohne Wert ändern nichts', () => {
    for (const a of [limit('easy'), limit('hard_air'), { topic: 'compare', answer: 'shakier' }, { topic: 'intent', answer: 'intended' }, null]) {
      expect(getProgressionStatus(squat, at100([5, 5, 5, 5, 5], a), 'strength', { previousSessions: confirmed }).state).toBe('increase')
    }
  })

  it('Gegenprobe: andere Zustände bleiben (knapp dran, Aufbau) und der starke Einbruch geht vor', () => {
    expect(getProgressionStatus(squat, at100([5, 5, 5, 5, 4], limit('limit_clean')), 'strength').state).toBe('close')
    const drop = getProgressionStatus(squat, { ...session([5, 5, 5, 5, 5].map((r) => ({ reps: r, weight: 70, done: true }))), __athleteAnswer: limit('limit_clean') }, 'strength', { previousSessions: confirmed })
    expect(drop.state).toBe('restore')
  })

  it('Absicht-Antwort (bewusst/musste anpassen) macht aus dem Einbruch "rebuild", "weiß nicht" nicht', () => {
    const weak = (a) => ({ ...session([5, 5, 5, 5, 5].map((r) => ({ reps: r, weight: 70, done: true }))), __athleteAnswer: a })
    expect(getProgressionStatus(squat, weak({ topic: 'intent', answer: 'intended' }), 'strength', { previousSessions: confirmed }).state).toBe('rebuild')
    expect(getProgressionStatus(squat, weak({ topic: 'intent', answer: 'adjusted' }), 'strength', { previousSessions: confirmed }).state).toBe('rebuild')
    expect(getProgressionStatus(squat, weak({ topic: 'intent', answer: 'unsure' }), 'strength', { previousSessions: confirmed }).state).toBe('restore')
  })

  it('der Gewichtsvorschlag für die Sätze folgt: nach "Am Limit" kein höheres Gewicht vorbelegt', () => {
    expect(rawGetWeightSuggestion(squat, at100([5, 5, 5, 5, 5]), 'strength', { previousSessions: confirmed })).toBeTruthy()
    expect(rawGetWeightSuggestion(squat, at100([5, 5, 5, 5, 5], limit('limit_clean')), 'strength', { previousSessions: confirmed })).toBeNull()
  })
})
