import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { parseDeloadFlag } from '../deloadMark.js'

describe('parseDeloadFlag', () => {
  test('nur echte Booleans sind gültig', () => {
    assert.deepEqual(parseDeloadFlag({ deload: true }), { ok: true, deload: true })
    assert.deepEqual(parseDeloadFlag({ deload: false }), { ok: true, deload: false })
  })
  test('alles andere wird abgelehnt (Gegenprobe)', () => {
    for (const body of [null, undefined, [], 'true', {}, { deload: 'true' }, { deload: 1 }, { deload: null }, { Deload: true }]) {
      assert.deepEqual(parseDeloadFlag(body), { ok: false })
    }
  })
  test('weitere Felder im Body werden nicht übernommen', () => {
    assert.deepEqual(parseDeloadFlag({ deload: true, completed: false, userId: 'x' }), { ok: true, deload: true })
  })
})
