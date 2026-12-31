import { describe, test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { normalizeTerm, sanitizeTermReports, TERM_LIMITS } from '../unmappedTerms.js'
import { createPlanImportRouter } from '../../routes/planImport.js'

describe('unmappedTerms', () => {
  test('normalizeTerm: klein, Steuerzeichen und < > raus, gekürzt, ohne Buchstaben unbrauchbar', () => {
    assert.equal(normalizeTerm('  Bänkdrücken\u0000  <b>Spezial</b> '), 'bänkdrücken b spezial /b')
    assert.equal(normalizeTerm('x'.repeat(200)).length, TERM_LIMITS.maxTerm)
    assert.equal(normalizeTerm('123 --- 😀'), '')
    assert.equal(normalizeTerm(42), '')
    assert.equal(normalizeTerm(null), '')
  })

  test('sanitizeTermReports: höchstens 30, je Name einmal, Katalog-ID nur aus festem Muster', () => {
    const terms = Array.from({ length: 50 }, (_, i) => ({ name: `Übung ${String.fromCharCode(97 + (i % 26))}${i}` }))
    assert.equal(sanitizeTermReports({ terms }).length, TERM_LIMITS.maxPerReport)
    const out = sanitizeTermReports({ terms: [
      { name: 'Butterfly', targetId: 'ex_12-A' },
      { name: 'BUTTERFLY', targetId: 'ex_99' },
      { name: 'Seilzug', targetId: '../etc/passwd' },
      { name: 'Kabel', targetId: { $ne: 1 } },
      { name: '1234' },
      'kein Objekt'
    ] })
    assert.deepEqual(out, [
      { term: 'butterfly', targetId: 'ex_12-A' },
      { term: 'seilzug', targetId: null },
      { term: 'kabel', targetId: null }
    ])
  })

  test('sanitizeTermReports: ungültiger Body liefert eine leere Liste', () => {
    assert.deepEqual(sanitizeTermReports(undefined), [])
    assert.deepEqual(sanitizeTermReports({ terms: 'x' }), [])
  })
})

describe('POST /api/plan-import/terms', () => {
  let server
  let base
  let recorded
  let termLimit
  let failRecord

  before(async () => {
    const app = express()
    app.use(express.json())
    app.use('/api/plan-import', createPlanImportRouter({
      auth: (req, res, next) => {
        const uid = req.headers['x-test-user']
        if (!uid) return res.status(401).json({ error: 'unauthorized' })
        req.auth = { userId: uid }
        next()
      },
      access: async (uid) => uid === 'pro1',
      recordTerms: async (reports) => { if (failRecord) throw new Error('db down'); recorded.push(reports) },
      termLimiter: () => termLimit
    }))
    await new Promise((resolve) => { server = app.listen(0, resolve) })
    base = `http://127.0.0.1:${server.address().port}`
  })
  after(() => server.close())
  beforeEach(() => { recorded = []; termLimit = { allowed: true }; failRecord = false })

  const post = (body, user = 'pro1') => fetch(`${base}/api/plan-import/terms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
    body: JSON.stringify(body)
  })

  test('Pro-Konto: 204, bereinigte Begriffe werden gespeichert (ohne Konto-Bezug)', async () => {
    const res = await post({ terms: [{ name: 'Butterfly', targetId: 'ex_1' }], uid: 'fremd', extra: 'x' })
    assert.equal(res.status, 204)
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(recorded, [[{ term: 'butterfly', targetId: 'ex_1' }]])
  })

  test('Gegenannahme: Free-Konto -> 403, ohne Anmeldung -> 401, nichts gespeichert', async () => {
    assert.equal((await post({ terms: [{ name: 'Butterfly' }] }, 'free1')).status, 403)
    assert.equal((await post({ terms: [{ name: 'Butterfly' }] }, null)).status, 401)
    assert.equal(recorded.length, 0)
  })

  test('nur unbrauchbare Begriffe: 204, nichts gespeichert; Limit überschritten: 429', async () => {
    assert.equal((await post({ terms: [{ name: '123' }] })).status, 204)
    assert.equal(recorded.length, 0)
    termLimit = { allowed: false }
    assert.equal((await post({ terms: [{ name: 'Butterfly' }] })).status, 429)
    assert.equal(recorded.length, 0)
  })

  test('Speicherfehler bleibt ohne Folgen für die Antwort (204)', async () => {
    failRecord = true
    assert.equal((await post({ terms: [{ name: 'Butterfly' }] })).status, 204)
  })
})
