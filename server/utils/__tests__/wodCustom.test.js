import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { validateWodCustomInput, tabataDurationMin, WOD_CUSTOM_LIMITS } from '../wodCustom.js'

const m = (exerciseId, amount) => ({ exerciseId, ...amount })
const amrap = (over = {}) => ({ name: 'Mein Workout', format: 'amrap', durationMin: 10, movements: [m('1160', { reps: 8 }), m('9019', { seconds: 30 })], ...over })

import catalog from '../../data/exercises.js'

describe('Übungskatalog des Servers', () => {
  test('ist geladen (sonst wären nur die 26 festen Übungen im Baukasten speicherbar)', () => {
    assert.ok(Array.isArray(catalog) && catalog.length > 500)
  })
})

describe('validateWodCustomInput', () => {
  test('AMRAP: gültiger Aufbau, Übungsname kommt vom Server, Ergebnisart Runden', () => {
    const { value, error } = validateWodCustomInput(amrap({ movements: [{ exerciseId: '1160', exercise: 'ERFUNDEN', reps: 8 }] }))
    assert.equal(error, undefined)
    assert.equal(value.resultType, 'rounds')
    assert.deepEqual(value.movements, [{ exerciseId: '1160', exercise: 'burpee', reps: 8 }])
  })

  test('Ganze Übungsliste: Katalog-Übungen außerhalb der fertigen Workouts sind erlaubt, Name und Einheit kommen vom Server', () => {
    // 0002 = 45° side bend (Wiederholungen), 3297 = back lever (measureMode time → Sekunden)
    const ok = validateWodCustomInput(amrap({ movements: [{ exerciseId: '0002', exercise: 'ERFUNDEN', reps: 10 }, { exerciseId: '3297', seconds: 20 }] }))
    assert.equal(ok.error, undefined)
    assert.deepEqual(ok.value.movements, [{ exerciseId: '0002', exercise: '45° side bend', reps: 10 }, { exerciseId: '3297', exercise: 'back lever', seconds: 20 }])
  })

  test('Gegenfall: Katalog-Übung mit falscher Einheit (Zeit-Übung mit Wdh., Wdh.-Übung mit Sekunden) oder eigene/erfundene ID wird abgelehnt', () => {
    for (const bad of [[m('3297', { reps: 10 })], [m('0002', { seconds: 30 })], [m('ex_abc', { reps: 5 })], [m('__proto__', { reps: 5 })], [m('x'.repeat(50), { reps: 5 })]]) {
      assert.equal(validateWodCustomInput(amrap({ movements: bad })).error, 'invalid movements')
    }
  })

  test('Name: Steuerzeichen raus, auf 40 Zeichen gekürzt statt abgelehnt; leer = abgelehnt', () => {
    const long = 'x'.repeat(60)
    assert.equal(validateWodCustomInput(amrap({ name: long })).value.name.length, 40)
    assert.equal(validateWodCustomInput(amrap({ name: 'A\u0000B\nC' })).value.name, 'A B C')
    for (const bad of ['', '   ', '\u0000\u0001', null, undefined, 5]) assert.equal(validateWodCustomInput(amrap({ name: bad })).error, 'invalid name')
  })

  test('Gegenfall: unbekannte Übung, falsche Einheit und Mengen außerhalb der Grenzen werden abgelehnt', () => {
    for (const bad of [
      [m('9999', { reps: 8 })], // nicht in der Liste
      [m('1160', { seconds: 30 })], // Burpee zählt Wiederholungen
      [m('9019', { reps: 30 })], // Plank zählt Sekunden
      [m('1160', { reps: 0 })],
      [m('1160', { reps: 201 })],
      [m('9019', { seconds: 4 })],
      [m('2133', { meters: 501 })],
      [m('1160', {})],
      [],
      'kein array',
      Array.from({ length: WOD_CUSTOM_LIMITS.maxMovements + 1 }, () => m('1160', { reps: 5 }))
    ]) {
      assert.equal(validateWodCustomInput(amrap({ movements: bad })).error, 'invalid movements', JSON.stringify(bad).slice(0, 40))
    }
  })

  test('Grenzwerte gelten, eins daneben nicht', () => {
    assert.ok(validateWodCustomInput(amrap({ movements: [m('1160', { reps: 200 })] })).value)
    assert.ok(validateWodCustomInput(amrap({ movements: [m('1160', { reps: 1 })] })).value)
    assert.equal(validateWodCustomInput(amrap({ durationMin: 61 })).error, 'invalid duration')
    assert.equal(validateWodCustomInput(amrap({ durationMin: 0 })).error, 'invalid duration')
    assert.ok(validateWodCustomInput(amrap({ durationMin: 60 })).value)
    assert.ok(validateWodCustomInput(amrap({ durationMin: '12' })).value, 'Zahl als Text wird angenommen')
  })

  test('Auf Zeit: Runden und Zeitlimit nötig, Ergebnisart Zeit', () => {
    const base = { name: 'Z', format: 'forTime', movements: [m('0662', { reps: 10 })] }
    const { value } = validateWodCustomInput({ ...base, rounds: 3, timeCapMin: 15 })
    assert.equal(value.resultType, 'time')
    assert.equal(value.rounds, 3)
    assert.equal(value.timeCapMin, 15)
    assert.equal(validateWodCustomInput({ ...base, rounds: 21, timeCapMin: 15 }).error, 'invalid rounds')
    assert.equal(validateWodCustomInput({ ...base, rounds: 3 }).error, 'invalid time cap')
  })

  test('EMOM: Aufgaben je Minute, höchstens 10 Minuten-Plätze mit je 2 Übungen, Ergebnisart nur erledigt', () => {
    const slot = [m('0549', { reps: 12 })]
    const ok = validateWodCustomInput({ name: 'E', format: 'emom', durationMin: 12, minutes: [slot, [m('0662', { reps: 10 })]] })
    assert.equal(ok.value.resultType, 'none')
    assert.equal(ok.value.minutes.length, 2)
    const tooMany = Array.from({ length: 11 }, () => slot)
    assert.equal(validateWodCustomInput({ name: 'E', format: 'emom', durationMin: 12, minutes: tooMany }).error, 'invalid minutes')
    assert.equal(validateWodCustomInput({ name: 'E', format: 'emom', durationMin: 12, minutes: [[slot[0], slot[0], slot[0]]] }).error, 'invalid minutes')
    assert.equal(validateWodCustomInput({ name: 'E', format: 'emom', durationMin: 12, minutes: [] }).error, 'invalid minutes')
  })

  test('Tabata: nur Übungen ohne Menge, Dauer vom Server berechnet (Client-Wert wird ignoriert)', () => {
    const { value } = validateWodCustomInput({ name: 'T', format: 'tabata', durationMin: 99, movements: [{ exerciseId: '1160', reps: 50 }, { exerciseId: '0514' }] })
    assert.equal(value.durationMin, 9)
    assert.equal(tabataDurationMin(1), 4)
    assert.equal(tabataDurationMin(3), 14)
    assert.deepEqual(value.movements, [{ exerciseId: '1160', exercise: 'burpee' }, { exerciseId: '0514', exercise: 'jump squat' }])
    assert.equal(validateWodCustomInput({ name: 'T', format: 'tabata', movements: Array.from({ length: 7 }, () => ({ exerciseId: '1160' })) }).error, 'invalid movements')
  })

  test('Gegenfall: Format aus der Anfrage, das es nicht gibt, und fremde Felder werden nicht übernommen', () => {
    assert.equal(validateWodCustomInput(amrap({ format: 'ladder' })).error, 'invalid format')
    assert.equal(validateWodCustomInput(null).error, 'invalid name')
    const { value } = validateWodCustomInput(amrap({ userId: 'fremd', resultType: 'time', $set: { a: 1 } }))
    assert.equal(value.userId, undefined)
    assert.equal(value.resultType, 'rounds', 'Ergebnisart kommt aus dem Format, nicht aus dem Body')
    assert.equal(value.$set, undefined)
  })
})
