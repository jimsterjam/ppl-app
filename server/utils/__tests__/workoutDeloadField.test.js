import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const { default: Workout } = await import(join(__dirname, '../../models/Workout.js'))

// Nur ein echtes `true` markiert ein Deload (Setter statt Validator: nie das Speichern stoppen).
describe('Workout.deload', () => {
  const make = (deload) => new Workout({ userId: 'u1', type: 'push', name: 'Test', date: new Date(), exercises: [], deload })
  test('true bleibt true', () => assert.equal(make(true).deload, true))
  test('Fehlendes Feld ist false', () => assert.equal(make(undefined).deload, false))
  for (const value of ['true', 1, 'yes', {}, null, 'deload']) {
    test(`${JSON.stringify(value)} zählt nicht als Deload`, () => assert.equal(make(value).deload, false))
  }
})
