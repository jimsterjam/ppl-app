import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { compareVersions, parseVersion, readMinVersion, createStoreVersionLookup } from '../appUpdate.js'

const okFetch = (version, counter = { n: 0 }) => async () => {
  counter.n += 1
  return { ok: true, json: async () => ({ results: [{ version }] }) }
}

describe('Versionen vergleichen', () => {
  test('numerisch statt als Text', () => {
    assert.equal(compareVersions('1.0.9', '1.0.10'), -1)
    assert.equal(compareVersions('1.10', '1.9'), 1)
    assert.equal(compareVersions('1.0', '1.0.0'), 0)
  })
  test('ungültige Angaben ergeben null, nie eine Entscheidung', () => {
    assert.equal(compareVersions('abc', '1.0'), null)
    assert.equal(compareVersions('', '1.0'), null)
    assert.equal(compareVersions('1.0-beta', '1.0'), null)
    assert.equal(parseVersion('1.2.3.4'), null)
  })
})

describe('Mindestversion aus der Umgebung', () => {
  test('gültig wird übernommen, leer oder kaputt = keine Pflicht', () => {
    assert.equal(readMinVersion({ APP_MIN_VERSION: ' 1.2 ' }), '1.2')
    assert.equal(readMinVersion({}), null)
    assert.equal(readMinVersion({ APP_MIN_VERSION: 'latest' }), null)
  })
})

describe('Store-Version', () => {
  test('liefert die Version und fragt Apple höchstens einmal pro Stunde', async () => {
    const counter = { n: 0 }
    let t = 0
    const get = createStoreVersionLookup({ fetchImpl: okFetch('1.2.0', counter), now: () => t })
    assert.equal(await get(), '1.2.0')
    t += 59 * 60 * 1000
    assert.equal(await get(), '1.2.0')
    assert.equal(counter.n, 1)
    t += 2 * 60 * 1000
    await get()
    assert.equal(counter.n, 2)
  })
  test('Fehler, kaputte Antwort oder Netzwerkausfall ergeben null (nie einen Zwang)', async () => {
    for (const fetchImpl of [
      async () => ({ ok: false }),
      async () => ({ ok: true, json: async () => ({ results: [] }) }),
      async () => ({ ok: true, json: async () => ({ results: [{ version: 'x' }] }) }),
      async () => { throw new Error('offline') }
    ]) {
      assert.equal(await createStoreVersionLookup({ fetchImpl })(), null)
    }
  })
  test('nach einem Fehler wird nach 5 Minuten neu versucht, nicht erst nach einer Stunde', async () => {
    let t = 0
    let fail = true
    const fetchImpl = async () => { if (fail) throw new Error('x'); return { ok: true, json: async () => ({ results: [{ version: '2.0' }] }) } }
    const get = createStoreVersionLookup({ fetchImpl, now: () => t })
    assert.equal(await get(), null)
    fail = false
    t += 6 * 60 * 1000
    assert.equal(await get(), '2.0')
  })
})
