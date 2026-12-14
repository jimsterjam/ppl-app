import { describe, it, expect } from 'vitest'
import {
  buildImportMatcher, matchImportedExercise, buildImportPreview, countImportStats, setExerciseChoice,
  customExercisesToCreate, previewToPlanInput, findWeightedVariant, findDuplicateRows, suggestCatalogEntries, pickCatalogEntry, HINT_MIN_SCORE, nameTokens, SIMILAR_MIN_SCORE, IMPORT_ALIASES
} from '../planImport.js'
import rawCatalog from '../../data/default-exercises.json'
import { curateDefaultExercises } from '../exerciseCuration.js'
import { normalizeDefaultExercises } from '../normalizeDefaultExercises.js'
import { normalizePlanExercises, createPlan, sanitizeStartWeight } from '../trainingPlan.js'
import { planImportAvailable } from '../planImportAccess.js'

const CATALOG = [
  { _id: 'ex_1', id: '1', name: 'Bankdrücken', name_en: 'bench press barbell', muscleGroup: 'Brust', category: 'push' },
  { _id: 'ex_2', id: '2', name: 'Schulterdrücken', name_en: 'overhead press', muscleGroup: 'Schultern', category: 'push' },
  { _id: 'ex_3', id: '3', name: 'Schrägbankdrücken', name_en: 'dumbbell incline bench press', muscleGroup: 'Brust', category: 'push' },
  { _id: 'ex_4', id: '4', name: 'Kniebeuge', name_en: 'full squat', muscleGroup: 'Beine', category: 'legs' },
  { _id: 'ex_5', id: '5', name: 'Plank', name_en: 'plank', muscleGroup: 'Bauch', category: 'push', measureMode: 'time' },
  { _id: 'ex_6', id: '6', name: 'Kabel Gesichtszug', name_en: 'cable face pull', muscleGroup: 'Schultern', category: 'pull' },
  { _id: 'ex_7', id: '7', name: 'Rudern', name_en: 'barbell bent over row', muscleGroup: 'Rücken', category: 'pull' }
]
const matcher = buildImportMatcher(CATALOG)

const serverPlan = (extra = {}) => ({
  name: 'PPL',
  weeksDetected: false,
  weightsInPercent: false,
  cut: { days: 0, dayLabels: [], exercises: 0, exerciseNames: [] },
  days: [{
    label: 'Push',
    cutExercises: 0,
    exercises: [
      { name: 'Bench Press Barbell', sets: 4, weightKg: 60, muscleGroup: 'chest', timed: false },
      { name: 'Incline Dumbbell Press', sets: 3, weightKg: null, muscleGroup: 'chest', timed: false },
      { name: 'Cable Crossover Special', sets: 3, weightKg: 20, muscleGroup: 'chest', timed: false },
      { name: 'Plank', sets: 3, weightKg: 10, muscleGroup: 'abs', timed: true }
    ]
  }],
  ...extra
})

describe('nameTokens', () => {
  it('Abkürzungen ausgeschrieben, Mehrzahl entfernt, Füllwörter raus', () => {
    expect([...nameTokens('Incline DB Presses with the BB')].sort()).toEqual(['barbell', 'dumbbell', 'incline', 'press'].sort())
    expect([...nameTokens('RDL')].sort()).toEqual(['deadlift', 'romanian'])
  })
})

describe('matchImportedExercise', () => {
  it('Name aus dem Katalog (auch andere Wortreihenfolge) ist ein exakter Treffer', () => {
    expect(matchImportedExercise(matcher, 'Bench Press Barbell').status).toBe('exact')
    expect(matchImportedExercise(matcher, 'barbell bench press').entry._id).toBe('ex_1')
  })

  it('ähnlicher Name wird vorgeschlagen, nicht still übernommen', () => {
    const m = matchImportedExercise(matcher, 'Incline Dumbbell Press')
    expect(m.status).toBe('similar')
    expect(m.entry._id).toBe('ex_3')
    expect(m.score).toBeGreaterThanOrEqual(SIMILAR_MIN_SCORE)
  })

  it('Gegenannahme: andere Übung mit gleichem Wort (Dumbbell Curl vs. Barbell Row) wird NICHT zugeordnet', () => {
    expect(matchImportedExercise(matcher, 'Dumbbell Curl').status).toBe('unknown')
    expect(matchImportedExercise(matcher, 'Barbell Curl').status).toBe('unknown')
    expect(matchImportedExercise(matcher, 'Leg Press').status).toBe('unknown')
  })

  it('leerer oder fehlender Name ist unbekannt, nie ein Fehler', () => {
    for (const name of ['', '   ', null, undefined, '???']) {
      expect(matchImportedExercise(matcher, name)).toEqual({ status: 'unknown', entry: null, score: 0, candidate: null })
    }
  })

  it('leerer Katalog: alles unbekannt', () => {
    expect(matchImportedExercise(buildImportMatcher([]), 'Bench Press').status).toBe('unknown')
    expect(matchImportedExercise(buildImportMatcher(null), 'Bench Press').status).toBe('unknown')
  })
})

describe('buildImportPreview und Wahl', () => {
  it('Standard-Wahl: exakt und ähnlich = Katalog, unbekannt = eigene Übung', () => {
    const preview = buildImportPreview(serverPlan(), CATALOG)
    expect(preview.days[0].exercises.map((e) => [e.match, e.choice])).toEqual([
      ['exact', 'catalog'], ['similar', 'catalog'], ['unknown', 'custom'], ['exact', 'catalog']
    ])
  })

  it('Hinweise des Servers (mehrere Wochen, Prozent, Kürzungen) kommen in der Vorschau an', () => {
    const preview = buildImportPreview(serverPlan({
      weeksDetected: true, weightsInPercent: true,
      cut: { days: 2, dayLabels: ['A', 'B'], exercises: 1, exerciseNames: ['X'] }
    }), CATALOG)
    expect(preview.weeksDetected).toBe(true)
    expect(preview.weightsInPercent).toBe(true)
    expect(preview.cut).toEqual({ days: 2, dayLabels: ['A', 'B'], exercises: 1, exerciseNames: ['X'] })
  })

  it('kaputte Serverantwort ergibt eine leere Vorschau statt eines Fehlers', () => {
    for (const bad of [null, undefined, {}, { days: 'x' }, { days: [null, { exercises: null }] }]) {
      expect(() => buildImportPreview(bad, CATALOG)).not.toThrow()
    }
    expect(buildImportPreview(null, CATALOG).days).toEqual([])
  })

  it('Wahl ändern: weglassen, eigene Übung; Katalog nur, wenn es einen Eintrag gibt; Vorschau bleibt unverändert', () => {
    const preview = buildImportPreview(serverPlan(), CATALOG)
    const skipped = setExerciseChoice(preview, 0, 1, 'skip')
    expect(skipped.days[0].exercises[1].choice).toBe('skip')
    expect(preview.days[0].exercises[1].choice).toBe('catalog')
    // unbekannte Übung hat keinen Katalogeintrag: 'catalog' wird abgelehnt
    expect(setExerciseChoice(preview, 0, 2, 'catalog').days[0].exercises[2].choice).toBe('custom')
    // ungültige Wahl wird ignoriert
    expect(setExerciseChoice(preview, 0, 0, 'delete-everything').days[0].exercises[0].choice).toBe('catalog')
  })

  it('Zahlen für die Vorschau', () => {
    const preview = setExerciseChoice(buildImportPreview(serverPlan(), CATALOG), 0, 1, 'skip')
    expect(countImportStats(preview)).toEqual({ days: 1, exercises: 3, duplicates: 0, similar: 1, custom: 1, skipped: 1, startWeights: 2 })
  })
})

describe('previewToPlanInput', () => {
  const build = (preview, options) => previewToPlanInput(preview, options)

  it('Katalog-Übung: englischer Katalogname, ID, Muskelgruppe, Startgewicht', () => {
    const input = build(buildImportPreview(serverPlan(), CATALOG), { createdIds: new Map([['cable crossover special', 'custom_9']]) })
    const [bench, incline, custom, plank] = input.days[0].exercises
    expect(bench).toMatchObject({ exerciseId: 'ex_1', name: 'bench press barbell', muscleGroup: 'Brust', sets: 4, startWeight: 60 })
    expect(incline).toMatchObject({ exerciseId: 'ex_3', name: 'dumbbell incline bench press' })
    expect('startWeight' in incline).toBe(false)
    expect(custom).toMatchObject({ exerciseId: 'custom_9', name: 'Cable Crossover Special', startWeight: 20 })
    // Zeit-Übung bekommt nie ein Startgewicht, auch wenn die KI eines geliefert hat
    expect(plank.measureMode).toBe('time')
    expect('startWeight' in plank).toBe(false)
  })

  it('weggelassene Übungen fehlen, ein Tag ohne Übungen entfällt', () => {
    let preview = buildImportPreview(serverPlan(), CATALOG)
    for (let i = 0; i < 4; i += 1) preview = setExerciseChoice(preview, 0, i, 'skip')
    expect(build(preview).days).toEqual([])
    preview = setExerciseChoice(buildImportPreview(serverPlan(), CATALOG), 0, 0, 'skip')
    expect(build(preview, { createdIds: new Map([['cable crossover special', 'c1']]) }).days[0].exercises.map((e) => e.exerciseId)).toEqual(['ex_3', 'c1', 'ex_5'])
  })

  it('dieselbe Übung zweimal in einem Tag landet nur einmal im Plan (erste bleibt), an anderen Tagen bleibt sie erlaubt', () => {
    const plan = serverPlan({ days: [
      { label: 'A', exercises: [{ name: 'Bench Press Barbell', sets: 3 }, { name: 'Bench Press Barbell', sets: 5 }] },
      { label: 'B', exercises: [{ name: 'Bench Press Barbell', sets: 3 }] }
    ] })
    const input = build(buildImportPreview(plan, CATALOG))
    expect(input.days[0].exercises.map((e) => e.exerciseId)).toEqual(['ex_1'])
    expect(input.days[0].exercises[0].sets).toBe(3)
    expect(input.days[1].exercises.map((e) => e.exerciseId)).toEqual(['ex_1'])
  })

  it('eigene Übung ohne angelegte ID wird nicht in den Plan geschrieben (nie eine Übung ohne ID)', () => {
    const input = build(buildImportPreview(serverPlan(), CATALOG), { createdIds: new Map() })
    expect(input.days[0].exercises.map((e) => e.exerciseId)).toEqual(['ex_1', 'ex_3', 'ex_5'])
  })

  it('Tagesart aus den Kategorien, Tagesname-Ersatz und Planname', () => {
    const preview = buildImportPreview(serverPlan({ days: [{ label: '', exercises: [{ name: 'Bench Press Barbell', sets: 3 }, { name: 'Overhead Press', sets: 3 }] }] }), CATALOG)
    const input = build(preview, { planName: '  Mein Plan  ', dayFallback: (n) => `Tag ${n}` })
    expect(input.name).toBe('Mein Plan')
    expect(input.days[0]).toMatchObject({ label: 'Tag 1', type: 'push', goal: 'hypertrophy' })
  })

  it('Ergebnis lässt sich als Plan anlegen und behält das Startgewicht (Gegenprobe: Prozent/Text wird nie zum Gewicht)', () => {
    const input = build(buildImportPreview(serverPlan(), CATALOG), { createdIds: new Map([['cable crossover special', 'c1']]) })
    const plan = createPlan(input)
    expect(plan.days[0].exercises[0].startWeight).toBe(60)
    expect(plan.days[0].exercises.find((e) => e.exerciseId === 'ex_5').startWeight).toBeUndefined()
  })

  it('höchstens 7 Tage und 12 Übungen je Tag, auch wenn die Vorschau mehr enthält', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ label: `D${i}`, exercises: Array.from({ length: 15 }, (_, j) => ({ name: `Move ${j}`, sets: 3 })) }))
    const createdIds = new Map(Array.from({ length: 15 }, (_, j) => [`move ${j}`, `c${j}`]))
    const plan = createPlan(build(buildImportPreview(serverPlan({ days: many }), CATALOG), { createdIds }))
    expect(plan.days).toHaveLength(7)
    expect(plan.days[0].exercises).toHaveLength(12)
  })
})

describe('customExercisesToCreate', () => {
  it('je Name einmal, nur Wahl "eigene Übung", Zeit-Übungen mit Messart', () => {
    const plan = serverPlan()
    plan.days.push({ label: 'B', exercises: [{ name: 'cable crossover special', sets: 3 }, { name: 'Hold Thing', sets: 3, timed: true }] })
    const list = customExercisesToCreate(buildImportPreview(plan, CATALOG))
    expect(list.map((c) => c.key)).toEqual(['cable crossover special', 'hold thing'])
    expect(list[1].measureMode).toBe('time')
    expect(list[0]).toMatchObject({ name: 'Cable Crossover Special', muscleGroup: 'chest' })
    expect('measureMode' in list[0]).toBe(false)
  })

  it('weggelassene unbekannte Übungen werden nicht angelegt; Name auf 60 Zeichen gekürzt', () => {
    const long = 'L'.repeat(90)
    const preview = buildImportPreview(serverPlan({ days: [{ label: 'A', exercises: [{ name: long, sets: 3 }, { name: 'Other Thing', sets: 3 }] }] }), CATALOG)
    expect(customExercisesToCreate(preview)[0].name).toHaveLength(60)
    expect(customExercisesToCreate(setExerciseChoice(setExerciseChoice(preview, 0, 0, 'skip'), 0, 1, 'skip'))).toEqual([])
  })
})

describe('Startgewicht im Plan', () => {
  it('gleiche Regel wie am Server: > 0 und <= 500, auf 0,5 gerundet, sonst kein Feld', () => {
    expect(sanitizeStartWeight(60)).toBe(60)
    expect(sanitizeStartWeight('62,3')).toBe(62.5)
    for (const bad of [0, -1, 501, 'viel', NaN, Infinity, null, undefined, {}, true]) expect(sanitizeStartWeight(bad)).toBeNull()
  })

  it('normalizePlanExercises: Zeit-Übungen und ungültige Werte bekommen kein Feld, ältere Pläne bleiben gleich', () => {
    const base = { exerciseId: 'ex_1', name: 'x', muscleGroup: '', sets: 3 }
    const out = normalizePlanExercises([
      { ...base, startWeight: 40 },
      { ...base, startWeight: 40, measureMode: 'time' },
      { ...base, startWeight: 'abc' },
      { ...base }
    ])
    expect(out[0].startWeight).toBe(40)
    expect('startWeight' in out[1]).toBe(false)
    expect('startWeight' in out[2]).toBe(false)
    expect('startWeight' in out[3]).toBe(false)
  })
})

describe('Doppelte Übung am selben Tag (Review-Fund 13.12.)', () => {
  const day = (...names) => ({ label: 'A', exercises: names.map((name) => ({ name, sets: 3, weightKg: null, muscleGroup: 'chest', timed: false })) })

  it('zweite Zeile wird markiert, Zähler und gespeicherter Plan stimmen überein', () => {
    const preview = buildImportPreview({ days: [day('Bench Press Barbell', 'Bench Press Barbell', 'Plank'), day('Bench Press Barbell')] }, CATALOG)
    expect([...findDuplicateRows(preview)]).toEqual(['0-1'])
    const stats = countImportStats(preview)
    expect(stats.duplicates).toBe(1)
    expect(stats.exercises).toBe(3)
    const saved = previewToPlanInput(preview).days
    expect(saved.flatMap((d) => d.exercises)).toHaveLength(stats.exercises)
  })

  it('Gegenannahme: weggelassene Zeile ist kein Duplikat, andere Tage und verschiedene Übungen auch nicht', () => {
    let preview = buildImportPreview({ days: [day('Bench Press Barbell', 'Bench Press Barbell')] }, CATALOG)
    preview = setExerciseChoice(preview, 0, 0, 'skip')
    expect(findDuplicateRows(preview).size).toBe(0)
    expect(countImportStats(preview).exercises).toBe(1)
    expect(findDuplicateRows(buildImportPreview({ days: [day('Bench Press Barbell', 'Plank')] }, CATALOG)).size).toBe(0)
  })

  it('eigene Übung mit demselben Namen zweimal: ebenfalls markiert', () => {
    const preview = buildImportPreview({ days: [day('Zottman Thing', 'zottman thing')] }, CATALOG)
    expect([...findDuplicateRows(preview)]).toEqual(['0-1'])
  })
})

describe('Dubletten vermeiden (Absprache Jimmy 11.12.)', () => {
  it('unbekannte Übung mit entferntem Treffer bekommt einen Kandidaten für den Hinweis, ohne Vorschlag', () => {
    const result = matchImportedExercise(matcher, 'Bent Row')
    expect(result.status).toBe('unknown')
    expect(result.candidate?.name_en).toBe('barbell bent over row')
    expect(matchImportedExercise(matcher, 'Zottman Thing').candidate).toBeNull()
    expect(HINT_MIN_SCORE).toBeLessThan(0.6)
  })

  it('Katalogsuche: Namensteil zuerst, kurze oder leere Eingabe liefert nichts', () => {
    expect(suggestCatalogEntries(matcher, 'bench').map((e) => e._id)).toEqual(['ex_1', 'ex_3'])
    expect(suggestCatalogEntries(matcher, 'face')[0]._id).toBe('ex_6')
    expect(suggestCatalogEntries(matcher, 'b')).toEqual([])
    expect(suggestCatalogEntries(matcher, '')).toEqual([])
    expect(suggestCatalogEntries(matcher, 'xyzzy')).toEqual([])
    expect(suggestCatalogEntries(matcher, 'bench', 1)).toHaveLength(1)
  })

  it('pickCatalogEntry setzt die Wahl auf den Katalog und markiert sie als bewusst; ohne Eintrag passiert nichts', () => {
    const preview = buildImportPreview(serverPlan(), CATALOG)
    const unknownIndex = preview.days[0].exercises.findIndex((e) => e.match === 'unknown')
    expect(preview.days[0].exercises[unknownIndex].choice).toBe('custom')
    const picked = pickCatalogEntry(preview, 0, unknownIndex, CATALOG[5])
    expect(picked.days[0].exercises[unknownIndex]).toMatchObject({ choice: 'catalog', picked: true })
    expect(picked.days[0].exercises[unknownIndex].entry._id).toBe('ex_6')
    expect(preview.days[0].exercises[unknownIndex].choice).toBe('custom') // Original unverändert
    expect(pickCatalogEntry(preview, 0, unknownIndex, null)).toBe(preview)
    expect(pickCatalogEntry(preview, 0, unknownIndex, {})).toBe(preview)
    // gewählte Übung landet mit Katalog-ID im Plan, es wird keine eigene angelegt
    expect(customExercisesToCreate(picked).map((c) => c.name)).not.toContain(preview.days[0].exercises[unknownIndex].name)
  })
})

describe('Zusatzgewicht: Variante "weighted" vorschlagen (Fund Jimmy 12.12.)', () => {
  const WCAT = [
    { _id: 'p1', id: 'p1', name: 'Klimmzug', name_en: 'pull-up', muscleGroup: 'Rücken', category: 'pull' },
    { _id: 'p2', id: 'p2', name: 'Klimmzug mit Gewicht', name_en: 'weighted pull-up', muscleGroup: 'Rücken', category: 'pull' },
    { _id: 'p3', id: 'p3', name: 'Dip', name_en: 'chest dip', muscleGroup: 'Brust', category: 'push' },
    { _id: 'p4', id: 'p4', name: 'Plank', name_en: 'plank', muscleGroup: 'Bauch', category: 'push', measureMode: 'time' },
    { _id: 'p5', id: 'p5', name: 'Gewichtete Plank', name_en: 'weighted front plank', muscleGroup: 'Bauch', category: 'push' }
  ]
  const plan = (name, extra = {}) => ({ days: [{ label: 'A', exercises: [{ name, sets: 3, weightKg: 25, muscleGroup: 'back', timed: false, ...extra }] }] })
  const first = (name, extra, cat = WCAT) => buildImportPreview(plan(name, extra), cat).days[0].exercises[0]

  it('Pull-Ups mit 25 kg -> Weighted Pull-Up als Vorschlag, ohne Zusatzgewicht bleibt wählbar', () => {
    const ex = first('Pull-Ups')
    expect(ex.entry._id).toBe('p2')
    expect(ex.plainEntry._id).toBe('p1')
    expect(ex.weightedEntry._id).toBe('p2')
    expect(ex.match).toBe('similar')
    expect(ex.choice).toBe('catalog')
  })

  it('Gegenannahme: ohne Gewicht (oder Gewicht 0/null) bleibt es bei Pull-Up', () => {
    for (const weightKg of [null, 0, undefined]) {
      const ex = first('Pull-Ups', { weightKg })
      expect(ex.entry._id).toBe('p1')
      expect(ex.plainEntry).toBeNull()
    }
  })

  it('Gegenannahme: Übung, die schon "weighted" heißt, oder ohne Variante bleibt unverändert; Zeitübung mit Gewichtsangabe nicht', () => {
    expect(first('Weighted Pull-Up').entry._id).toBe('p2')
    expect(first('Weighted Pull-Up').plainEntry).toBeNull()
    expect(first('Chest Dip').entry._id).toBe('p3')
    expect(first('Chest Dip').plainEntry).toBeNull()
    expect(first('Plank', { timed: true }).entry._id).toBe('p4')
  })

  it('findWeightedVariant: nur die Variante mit denselben übrigen Wörtern', () => {
    const matcher = buildImportMatcher(WCAT)
    expect(findWeightedVariant(matcher, WCAT[0])?._id).toBe('p2')
    expect(findWeightedVariant(matcher, WCAT[1])).toBeNull()
    expect(findWeightedVariant(matcher, WCAT[2])).toBeNull()
    expect(findWeightedVariant(matcher, null)).toBeNull()
  })

  it('beim Wechsel auf "ohne Zusatzgewicht" landet die einfache Übung im Plan', () => {
    const preview = buildImportPreview(plan('Pull-Ups'), WCAT)
    const plain = pickCatalogEntry(preview, 0, 0, preview.days[0].exercises[0].plainEntry, { manual: false })
    expect(previewToPlanInput(plain).days[0].exercises[0].exerciseId).toBe('p1')
    expect(previewToPlanInput(preview).days[0].exercises[0].exerciseId).toBe('p2')
  })
})

describe('planImportAvailable', () => {
  it('Admin-Konto: ja; kein Konto, anderes Konto, Gast ohne Pro: nein', () => {
    expect(planImportAvailable({ uid: '6zCFJN4TH3eqm470FiLgGBG337r2' })).toBe(true)
    for (const uid of ['', undefined, 'guest', 'someone-else', ' 6zCFJN4TH3eqm470FiLgGBG337r2']) {
      expect(planImportAvailable({ uid })).toBe(false)
    }
    expect(planImportAvailable()).toBe(false)
  })
  it('Pro-Konto: ja; Gegenannahme: Free, Gast und kein Konto bleiben draußen, auch mit isPremium nur für echte Konten', () => {
    expect(planImportAvailable({ uid: 'u1', isPremium: true })).toBe(true)
    expect(planImportAvailable({ uid: 'u1', isPremium: false })).toBe(false)
    expect(planImportAvailable({ uid: 'u1', isPremium: 'yes' })).toBe(false)
    expect(planImportAvailable({ uid: 'guest', isPremium: true })).toBe(false)
    expect(planImportAvailable({ uid: '', isPremium: true })).toBe(false)
    expect(planImportAvailable({ isPremium: true })).toBe(false)
  })
})

describe('Alias-Tabelle gegen den echten Katalog', () => {
  const real = normalizeDefaultExercises(curateDefaultExercises(rawCatalog, { enableCuration: true, enableExoticFilter: true }))
  const realMatcher = buildImportMatcher(real)

  it('jedes Ziel der Alias-Tabelle gibt es im Katalog, und das Alias wird als Vorschlag (nicht als exakt) zugeordnet', () => {
    for (const [alias, target] of Object.entries(IMPORT_ALIASES)) {
      const result = matchImportedExercise(realMatcher, alias)
      expect(result.entry, `${alias} -> ${target}`).toBeTruthy()
      expect(['exact', 'similar']).toContain(result.status)
      expect(String(result.entry.name_en || result.entry.name).toLowerCase(), alias).toBe(target.toLowerCase())
    }
  })

  it('echter Katalog: Pull-Ups mit 25 kg -> Weighted Pull-Up, ohne Gewicht -> Pull-Up', () => {
    const run = (weightKg) => buildImportPreview({ days: [{ label: 'A', exercises: [{ name: 'Pull-Ups', sets: 3, weightKg, muscleGroup: 'back', timed: false }] }] }, real).days[0].exercises[0]
    expect(run(25).entry.name_en).toBe('weighted pull-up')
    expect(run(25).plainEntry.name_en).toBe('pull-up')
    expect(run(null).entry.name_en).toBe('pull-up')
  })

  it('gängige Plan-Namen finden eine sinnvolle Übung', () => {
    const pick = (name) => matchImportedExercise(realMatcher, name).entry?.name_en
    expect(pick('Back Squat')).toBe('barbell high bar squat')
    expect(pick('Tricep Pushdown')).toBe('cable pushdown')
    expect(pick('Lat Pulldown')).toBe('lat pulldown wide grip')
    expect(pick('Barbell Row')).toBe('barbell bent over row')
    expect(pick('Deadlift')).toBe('barbell deadlift')
    expect(pick('DB Shoulder Press')).toBe('dumbbell seated shoulder press')
  })

  it('Gegenannahme: Übungen ohne Katalogeintrag bleiben unbekannt (Face Pull, Hip Thrust mit Langhantel)', () => {
    expect(matchImportedExercise(realMatcher, 'Face Pull').status).toBe('unknown')
    expect(matchImportedExercise(realMatcher, 'Zottman Curl With Mars Rover').status).toBe('unknown')
  })
})
