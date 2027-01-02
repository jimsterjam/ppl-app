import { describe, test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { createRecapRouter } from '../../routes/recap.js'
import { __setFocusCatalogForTests } from '../nextSessionFocus.js'

__setFocusCatalogForTests([
  { name: 'Bankdrücken Langhantel', name_en: 'barbell bench press', category: 'Push', equipment: 'Langhantel', aiMetadata: { exerciseType: 'compound' } }
])

const FIRST = new Date('2026-10-02T10:00:00Z')
const NOW = new Date('2027-01-05T10:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const workouts = () => Array.from({ length: 12 }, (_, i) => ({
  date: new Date(FIRST.getTime() + i * 7 * DAY),
  completed: true,
  exercises: [{ name: 'Bench Press', exerciseId: 'ex_bench', setDetails: Array.from({ length: 3 }, () => ({ reps: 5, weight: 60 + Math.floor((i / 11) * 10), done: true })) }]
}))

describe('GET /api/recap', () => {
  let server
  let base
  let state

  const reset = () => { state = { paid: true, first: FIRST, workouts: workouts(), loads: 0, profileLoads: 0, lastQuery: null } }

  before(async () => {
    reset()
    const app = express()
    app.use('/api/recap', createRecapRouter({
      auth: (req, res, next) => {
        const uid = req.headers['x-test-user']
        if (!uid) return res.status(401).json({ error: 'unauthorized' })
        req.auth = { userId: uid }
        next()
      },
      loadProfile: async () => { state.profileLoads++; return { paid: state.paid } },
      loadFirstWorkoutDate: async () => state.first,
      loadWorkouts: async (userId, from, to) => { state.loads++; state.lastQuery = { userId, from, to }; return state.workouts },
      now: () => NOW,
      limiter: (uid) => (uid === 'spammer' ? { allowed: false, retryAfterSec: 42 } : { allowed: true, retryAfterSec: 0 })
    }))
    server = app.listen(0)
    await new Promise((r) => server.once('listening', r))
    base = `http://127.0.0.1:${server.address().port}`
  })
  after(() => server.close())
  beforeEach(reset)

  const get = (user = 'u1') => fetch(`${base}/api/recap`, { headers: user ? { 'x-test-user': user } : {} })

  test('ohne Login 401', async () => {
    assert.equal((await get(null)).status, 401)
  })

  test('Gegenannahme: Free bekommt 403 und es wird nichts geladen', async () => {
    state.paid = false
    const res = await get()
    assert.equal(res.status, 403)
    assert.equal((await res.json()).error, 'pro_required')
    assert.equal(state.loads, 0)
  })

  test('Gegenannahme: Limit überschritten = 429 vor jedem Datenzugriff', async () => {
    const res = await get('spammer')
    assert.equal(res.status, 429)
    assert.equal(res.headers.get('retry-after'), '42')
    assert.equal(state.profileLoads, 0)
    assert.equal(state.loads, 0)
  })

  test('Pro: fälliger Rückblick mit Zahlen, nächster Zeitpunkt, Abfrage nur für das eigene Konto', async () => {
    const body = await (await get('u1')).json()
    assert.deepEqual(body.recaps.map((r) => r.months), [3])
    assert.equal(body.recaps[0].improvement.gainKg, 10)
    assert.equal(body.next.months, 6)
    assert.equal(state.lastQuery.userId, 'u1')
    assert.ok(state.lastQuery.to <= NOW)
  })

  test('ohne Workout: leere Antwort, keine Workouts geladen', async () => {
    state.first = null
    assert.deepEqual(await (await get()).json(), { recaps: [], next: null })
    assert.equal(state.loads, 0)
  })

  test('Zeitpunkt noch nicht erreicht: keine Rückblicke', async () => {
    state.first = new Date(NOW.getTime() - 30 * DAY)
    const body = await (await get()).json()
    assert.deepEqual(body.recaps, [])
    assert.equal(body.next.months, 3)
  })
})
