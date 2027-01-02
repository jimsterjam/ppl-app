import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addMonthsUtc,
  buildProgressRecap,
  buildRecapOverview,
  recapMilestones,
  recapWindow,
  RECAP_MIN_SESSIONS
} from '../progressRecap.js'
import { __setFocusCatalogForTests } from '../nextSessionFocus.js'

__setFocusCatalogForTests([
  { name: 'Bankdrücken Langhantel', name_en: 'barbell bench press', category: 'Push', equipment: 'Langhantel', aiMetadata: { exerciseType: 'compound' } }
])

const FIRST = new Date('2026-10-02T10:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const at = (days) => new Date(FIRST.getTime() + days * DAY)
const sets = (weight, reps = 5, count = 3) => Array.from({ length: count }, () => ({ reps, weight, done: true }))
const bench = (weight, reps = 5) => ({ name: 'Bench Press', exerciseId: 'ex_bench', setDetails: sets(weight, reps) })
const workout = (days, exercises, extra = {}) => ({ date: at(days), completed: true, exercises, ...extra })
// 12 Einheiten über 3 Monate, Bankdrücken 60 -> 70 kg
const progressing = () => Array.from({ length: 12 }, (_, i) => workout(i * 7, [bench(60 + Math.floor((i / 11) * 10))]))

describe('Zeiträume (erstes Workout + N Kalendermonate)', () => {
  test('addMonthsUtc rechnet in Kalendermonaten und kürzt am Monatsende', () => {
    assert.equal(addMonthsUtc('2026-10-02T10:00:00Z', 3).toISOString(), '2027-01-02T10:00:00.000Z')
    assert.equal(addMonthsUtc('2026-11-30T10:00:00Z', 3).toISOString(), '2027-02-28T10:00:00.000Z')
    assert.equal(addMonthsUtc('2026-10-02T10:00:00Z', 12).toISOString(), '2027-10-02T10:00:00.000Z')
  })

  test('recapWindow: nur 3, 6 und 12 Monate', () => {
    assert.ok(recapWindow(FIRST, 3))
    assert.equal(recapWindow(FIRST, 4), null)
    assert.equal(recapWindow(null, 3), null)
  })

  test('recapMilestones: vor Ablauf nichts fällig, danach der Reihe nach', () => {
    assert.deepEqual(recapMilestones(FIRST, new Date('2027-01-01T10:00:00Z')).due, [])
    assert.equal(recapMilestones(FIRST, new Date('2027-01-01T10:00:00Z')).next.months, 3)
    assert.deepEqual(recapMilestones(FIRST, new Date('2027-01-02T10:00:00Z')).due, [3])
    assert.equal(recapMilestones(FIRST, new Date('2027-01-02T10:00:00Z')).next.months, 6)
    assert.deepEqual(recapMilestones(FIRST, new Date('2027-04-03T00:00:00Z')).due, [3, 6])
    const all = recapMilestones(FIRST, new Date('2027-10-03T00:00:00Z'))
    assert.deepEqual(all.due, [3, 6, 12])
    assert.equal(all.next, null)
  })
})

describe('buildProgressRecap: Zahlen nur aus echten Workouts', () => {
  test('zählt Einheiten und aktive Wochen', () => {
    const recap = buildProgressRecap(progressing(), { firstWorkoutDate: FIRST, months: 3 })
    assert.equal(recap.workouts, 12)
    assert.equal(recap.activeWeeks, 12)
    assert.equal(recap.totalWeeks, 13)
    assert.equal(recap.weekFlags.length, 13)
    assert.equal(recap.weekFlags.reduce((a, b) => a + b, 0), recap.activeWeeks)
    assert.deepEqual(recap.weekFlags.slice(0, 12), Array(12).fill(1))
    assert.equal(recap.weekFlags[12], 0)
    assert.equal(recap.periodStart, FIRST.toISOString())
    assert.equal(recap.periodEnd, '2027-01-02T10:00:00.000Z')
  })

  test('größte Verbesserung: schwerstes Gewicht erste 2 gegen letzte 2 Einheiten', () => {
    const recap = buildProgressRecap(progressing(), { firstWorkoutDate: FIRST, months: 3 })
    assert.equal(recap.positive, true)
    assert.equal(recap.improvement.name, 'Bench Press')
    assert.equal(recap.improvement.startKg, 60)
    assert.equal(recap.improvement.endKg, 70)
    assert.equal(recap.improvement.gainKg, 10)
    assert.equal(recap.improvement.reps, 5)
    assert.ok(recap.improvement.points.length >= 2)
    assert.equal(recap.improvement.points[0].kg, 60)
    assert.equal(recap.improvement.points.at(-1).kg, 70)
  })

  test('Gegenannahme: gleichbleibendes Gewicht = keine Verbesserung, kein Daumen', () => {
    const flat = Array.from({ length: 12 }, (_, i) => workout(i * 7, [bench(60)]))
    const recap = buildProgressRecap(flat, { firstWorkoutDate: FIRST, months: 3 })
    assert.equal(recap.workouts, 12)
    assert.equal(recap.improvement, null)
    assert.equal(recap.positive, false)
  })

  test('Gegenannahme: weniger Gewicht am Ende = keine Verbesserung', () => {
    const down = Array.from({ length: 12 }, (_, i) => workout(i * 7, [bench(70 - i)]))
    assert.equal(buildProgressRecap(down, { firstWorkoutDate: FIRST, months: 3 }).improvement, null)
  })

  test('Gegenannahme: weniger als 4 Einheiten der Übung = kein Vergleich', () => {
    const list = [
      ...Array.from({ length: 8 }, (_, i) => workout(i * 7, [{ name: 'Squat', exerciseId: 'ex_squat', setDetails: sets(100) }])),
      workout(60, [bench(60)]), workout(67, [bench(62)]), workout(74, [bench(65)])
    ]
    assert.equal(buildProgressRecap(list, { firstWorkoutDate: FIRST, months: 3 }).improvement, null)
  })

  test('Gegenannahme: Deload-Workouts zählen als Einheit, aber nicht als Vergleichswert', () => {
    const list = progressing()
    // die letzten beiden (schwersten) Einheiten sind Deload: dürfen das Endgewicht nicht bestimmen
    list[10] = workout(70, [bench(50)], { deload: true })
    list[11] = workout(77, [bench(50)], { deload: true })
    const recap = buildProgressRecap(list, { firstWorkoutDate: FIRST, months: 3 })
    assert.equal(recap.workouts, 12)
    assert.ok(recap.improvement.endKg < 70)
  })

  test('Gegenannahme: Aufwärmsätze und nicht abgehakte Sätze zählen nicht', () => {
    const list = progressing()
    list[11] = workout(77, [{ name: 'Bench Press', exerciseId: 'ex_bench', setDetails: [
      { reps: 5, weight: 100, isWarmup: true, done: true },
      { reps: 5, weight: 100, done: false },
      ...sets(70)
    ] }])
    assert.equal(buildProgressRecap(list, { firstWorkoutDate: FIRST, months: 3 }).improvement.endKg, 70)
  })

  test('Gegenannahme: Workouts außerhalb des Zeitraums und nicht abgeschlossene zählen nicht', () => {
    const list = [
      ...progressing(),
      workout(-5, [bench(200)]),
      workout(120, [bench(200)]),
      { date: at(30), completed: false, exercises: [bench(300)] }
    ]
    const recap = buildProgressRecap(list, { firstWorkoutDate: FIRST, months: 3 })
    assert.equal(recap.workouts, 12)
    assert.equal(recap.improvement.endKg, 70)
  })

  test('zu wenig Daten: unter Mindestzahl kein Rückblick', () => {
    const few = progressing().slice(0, RECAP_MIN_SESSIONS - 1)
    assert.equal(buildProgressRecap(few, { firstWorkoutDate: FIRST, months: 3 }), null)
    assert.ok(buildProgressRecap(progressing().slice(0, RECAP_MIN_SESSIONS), { firstWorkoutDate: FIRST, months: 3 }))
  })

  test('Übungen ohne Gewicht (Körpergewicht) ergeben keine Verbesserung', () => {
    const list = Array.from({ length: 12 }, (_, i) => workout(i * 7, [{ name: 'Pull Up', exerciseId: 'ex_pull', setDetails: sets(0, 5 + i) }]))
    const recap = buildProgressRecap(list, { firstWorkoutDate: FIRST, months: 3 })
    assert.equal(recap.workouts, 12)
    assert.equal(recap.improvement, null)
  })

  test('Übung mit dem größten relativen Gewinn gewinnt', () => {
    const list = Array.from({ length: 12 }, (_, i) => workout(i * 7, [
      bench(60 + Math.floor((i / 11) * 6)), // +6 kg = 10 %
      { name: 'Squat', exerciseId: 'ex_squat', setDetails: sets(100 + Math.floor((i / 11) * 20)) } // +20 kg = 20 %
    ]))
    assert.equal(buildProgressRecap(list, { firstWorkoutDate: FIRST, months: 3 }).improvement.name, 'Squat')
  })

  test('Gegenannahme: kein erstes Workout oder ungültiger Zeitraum = null', () => {
    assert.equal(buildProgressRecap(progressing(), { firstWorkoutDate: null, months: 3 }), null)
    assert.equal(buildProgressRecap(progressing(), { firstWorkoutDate: FIRST, months: 5 }), null)
  })
})

describe('buildRecapOverview', () => {
  test('liefert nur fällige Rückblicke mit genug Daten und den nächsten Zeitpunkt', () => {
    const now = new Date('2027-01-05T00:00:00Z')
    const overview = buildRecapOverview(progressing(), { firstWorkoutDate: FIRST, now })
    assert.deepEqual(overview.recaps.map((r) => r.months), [3])
    assert.equal(overview.next.months, 6)
  })

  test('noch nichts fällig: leere Liste, 3 Monate als nächster', () => {
    const overview = buildRecapOverview(progressing(), { firstWorkoutDate: FIRST, now: new Date('2026-12-20T00:00:00Z') })
    assert.deepEqual(overview.recaps, [])
    assert.equal(overview.next.months, 3)
  })

  test('fällig, aber zu wenig Daten: kein Rückblick', () => {
    const overview = buildRecapOverview(progressing().slice(0, 3), { firstWorkoutDate: FIRST, now: new Date('2027-01-05T00:00:00Z') })
    assert.deepEqual(overview.recaps, [])
  })
})
