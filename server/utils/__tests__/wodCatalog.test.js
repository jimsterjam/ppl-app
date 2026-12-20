import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { WODS, FREE_WOD_IDS as CLIENT_FREE_WOD_IDS } from '../../../client/src/data/wods.js'
import { WOD_IDS, WOD_RESULT_TYPE_BY_ID, FREE_WOD_IDS, isFreeWodId, WOD_BUILDER_EXERCISES, isCustomWodId, RESULT_TYPE_BY_FORMAT } from '../wodCatalog.js'
import { WOD_BUILDER_EXERCISES as CLIENT_BUILDER } from '../../../client/src/data/wodBuilderExercises.js'

// Die Inhalte der Tages-Workouts liegen im Client, der Server kennt nur IDs und Ergebnisart. Dieser Test hält
// beide Listen gleich (wie bei den Wiederholungszielen): Wer im Client ein Workout ergänzt oder die Ergebnisart
// ändert, muss auch utils/wodCatalog.js anpassen – sonst lehnt der Server Ergebnisse ab.
describe('WOD-Liste: Client und Server stimmen überein', () => {
  test('gleiche IDs', () => {
    assert.deepEqual([...WOD_IDS].sort(), WODS.map((w) => w.id).sort())
  })

  test('gleiche Ergebnisart je Workout', () => {
    for (const w of WODS) assert.equal(WOD_RESULT_TYPE_BY_ID[w.id], w.resultType, w.id)
  })

  test('nur bekannte Ergebnisarten', () => {
    for (const type of Object.values(WOD_RESULT_TYPE_BY_ID)) assert.ok(['rounds', 'time', 'none'].includes(type))
  })

  test('gleiche freie Workouts, alle existieren, genau drei', () => {
    assert.deepEqual([...FREE_WOD_IDS], [...CLIENT_FREE_WOD_IDS])
    assert.equal(FREE_WOD_IDS.length, 1)
    for (const id of FREE_WOD_IDS) assert.ok(WOD_IDS.includes(id), id)
  })

  test('freie Workouts brauchen kein Gerät (Gegenfall: andere sind nicht frei)', () => {
    for (const w of WODS) {
      assert.equal(isFreeWodId(w.id), FREE_WOD_IDS.includes(w.id))
      if (isFreeWodId(w.id)) assert.deepEqual(w.equipment, ['none'], w.id)
    }
    assert.equal(isFreeWodId('wod-01'), false)
    assert.equal(isFreeWodId(undefined), false)
  })
})

describe('Baukasten: Übungsliste und IDs eigener Workouts', () => {
  test('Server- und Client-Liste stimmen überein (ID, Name, Einheit)', () => {
    assert.deepEqual(
      Object.entries(WOD_BUILDER_EXERCISES).map(([id, x]) => [id, x.name, x.unit]).sort(),
      CLIENT_BUILDER.map((x) => [x.exerciseId, x.exercise, x.unit]).sort()
    )
  })

  test('jede Baukasten-Übung kommt in einem fertigen Workout vor (Bild, Text, Warm-up sind dort schon da)', () => {
    const used = new Set(WODS.flatMap((w) => [...(w.movements || []), ...(w.minutes || []).flat()]).map((m) => m.exerciseId))
    for (const id of Object.keys(WOD_BUILDER_EXERCISES)) assert.ok(used.has(id), id)
  })

  test('IDs eigener Workouts: nur "cwod_" + Zufallszeichen, nie eine feste Workout-ID', () => {
    assert.equal(isCustomWodId('cwod_abcdefghij12'), true)
    for (const bad of ['wod-13', 'cwod_', 'cwod_kurz', 'cwod_ab cd efghij', 'CWOD_abcdefghij12', 'cwod_' + 'a'.repeat(41), '', null, undefined, 42]) {
      assert.equal(isCustomWodId(bad), false, String(bad))
    }
  })

  test('Ergebnisart je Format wie bei den fertigen Workouts', () => {
    for (const w of WODS) assert.equal(RESULT_TYPE_BY_FORMAT[w.format], w.resultType, w.id)
  })
})
