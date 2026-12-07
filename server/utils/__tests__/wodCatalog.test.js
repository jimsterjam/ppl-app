import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { WODS } from '../../../client/src/data/wods.js'
import { WOD_IDS, WOD_RESULT_TYPE_BY_ID } from '../wodCatalog.js'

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
})
