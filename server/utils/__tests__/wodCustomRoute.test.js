import { describe, test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { createWodCustomRouter } from '../../routes/wodCustom.js'
import { WOD_CUSTOM_LIMITS } from '../wodCustom.js'

function memoryStore() {
  const rows = new Map() // `${userId}:${wodId}` -> doc
  const removedLogs = []
  let tick = 0
  return {
    rows,
    removedLogs,
    async list(userId) { return [...rows.values()].filter((d) => d.userId === userId).sort((a, b) => a.createdAt - b.createdAt) },
    async count(userId) { return [...rows.values()].filter((d) => d.userId === userId).length },
    async exists(userId, wodId) { return rows.has(`${userId}:${wodId}`) },
    async removeOnly(userId, wodId) { rows.delete(`${userId}:${wodId}`) },
    async resultTypeOf(userId, wodId) { return rows.get(`${userId}:${wodId}`)?.resultType ?? null },
    async upsert(userId, wodId, value) {
      const key = `${userId}:${wodId}`
      const prev = rows.get(key)
      const doc = { userId, wodId, ...value, createdAt: prev?.createdAt ?? ++tick, updatedAt: ++tick }
      rows.set(key, doc)
      return doc
    },
    async remove(userId, wodId) {
      const key = `${userId}:${wodId}`
      const doc = rows.get(key) || null
      if (doc) { rows.delete(key); removedLogs.push(`${userId}:${wodId}`) }
      return doc
    }
  }
}

const ID = (n) => `cwod_test${String(n).padStart(8, '0')}`
const body = (over = {}) => ({ name: 'Mein Burner', format: 'amrap', durationMin: 10, movements: [{ exerciseId: '1160', reps: 8 }], ...over })

describe('/api/wod-custom', () => {
  let server
  let base
  let store

  before(async () => {
    store = memoryStore()
    const app = express()
    app.use(express.json())
    app.use('/api/wod-custom', createWodCustomRouter({
      auth: (req, res, next) => {
        const uid = req.headers['x-test-user']
        if (!uid) return res.status(401).json({ error: 'unauthorized' })
        req.auth = { userId: uid }
        next()
      },
      fullAccess: async (userId) => userId !== 'free1',
      store,
      limiter: () => ({ allowed: true, retryAfterSec: 0 })
    }))
    server = app.listen(0)
    await new Promise((r) => server.once('listening', r))
    base = `http://127.0.0.1:${server.address().port}/api/wod-custom`
  })
  after(() => new Promise((r) => server.close(r)))
  beforeEach(() => { store.rows.clear(); store.removedLogs.length = 0 })

  const call = (method, url, { user = 'pro1', data } = {}) =>
    fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
      body: data ? JSON.stringify(data) : undefined
    })

  test('ohne Login: 401', async () => {
    assert.equal((await call('GET', base, { user: null })).status, 401)
    assert.equal((await call('PUT', `${base}/${ID(1)}`, { user: null, data: body() })).status, 401)
    assert.equal((await call('DELETE', `${base}/${ID(1)}`, { user: null })).status, 401)
  })

  test('Anlegen: 201 mit bereinigtem Workout, ohne userId und interne Felder; Ändern: 200 ohne Doppel-Eintrag', async () => {
    const created = await call('PUT', `${base}/${ID(1)}`, { data: body({ name: 'A\u0000B', movements: [{ exerciseId: '1160', exercise: 'ERFUNDEN', reps: 8 }] }) })
    assert.equal(created.status, 201)
    const json = await created.json()
    assert.equal(json.name, 'A B')
    assert.equal(json.resultType, 'rounds')
    assert.equal(json.movements[0].exercise, 'burpee')
    assert.equal(json.userId, undefined)
    assert.equal(json._id, undefined)
    const changed = await call('PUT', `${base}/${ID(1)}`, { data: body({ name: 'Neu', format: 'amrap', durationMin: 12, movements: [{ exerciseId: '1160', reps: 5 }, { exerciseId: '0514', reps: 6 }] }) })
    assert.equal(changed.status, 200)
    const list = await (await call('GET', base)).json()
    assert.equal(list.length, 1)
    assert.equal(list[0].name, 'Neu')
    assert.equal(list[0].format, 'amrap')
    assert.equal(list[0].durationMin, 12)
  })

  test('Gegenfall: Free-Konto darf nichts anlegen oder ändern (403 PRO_REQUIRED), aber die eigene Liste lesen und löschen', async () => {
    const put = await call('PUT', `${base}/${ID(2)}`, { user: 'free1', data: body() })
    assert.equal(put.status, 403)
    assert.equal((await put.json()).code, 'PRO_REQUIRED')
    assert.equal(store.rows.size, 0)
    // Workout aus früherer Pro-Zeit
    store.rows.set(`free1:${ID(3)}`, { userId: 'free1', wodId: ID(3), name: 'Alt', format: 'amrap', resultType: 'rounds', createdAt: 1, updatedAt: 1 })
    assert.equal((await (await call('GET', base, { user: 'free1' })).json()).length, 1)
    assert.equal((await call('PUT', `${base}/${ID(3)}`, { user: 'free1', data: body() })).status, 403)
    assert.equal((await call('DELETE', `${base}/${ID(3)}`, { user: 'free1' })).status, 200)
  })

  test('Ungültige Eingaben: 400, nichts gespeichert', async () => {
    for (const bad of [body({ name: '' }), body({ format: 'x' }), body({ movements: [{ exerciseId: '0000', reps: 3 }] }), body({ durationMin: 99 })]) {
      assert.equal((await call('PUT', `${base}/${ID(4)}`, { data: bad })).status, 400)
    }
    for (const badId of ['wod-13', 'cwod_kurz', 'abc']) assert.equal((await call('PUT', `${base}/${badId}`, { data: body() })).status, 400, badId)
    assert.equal(store.rows.size, 0)
  })

  test('Grenze: ab dem 31. Workout 409, Ändern eines vorhandenen geht weiter', async () => {
    for (let i = 0; i < WOD_CUSTOM_LIMITS.maxPerUser; i++) assert.equal((await call('PUT', `${base}/${ID(100 + i)}`, { data: body() })).status, 201)
    const over = await call('PUT', `${base}/${ID(999)}`, { data: body() })
    assert.equal(over.status, 409)
    assert.equal((await over.json()).code, 'LIMIT_REACHED')
    assert.equal((await call('PUT', `${base}/${ID(100)}`, { data: body({ name: 'Geändert' }) })).status, 200)
    assert.equal(store.rows.size, WOD_CUSTOM_LIMITS.maxPerUser)
  })

  test('Gegenfall: fremdes Konto sieht, ändert und löscht meine Workouts nicht', async () => {
    await call('PUT', `${base}/${ID(5)}`, { data: body() })
    assert.equal((await (await call('GET', base, { user: 'pro2' })).json()).length, 0)
    assert.equal((await call('DELETE', `${base}/${ID(5)}`, { user: 'pro2' })).status, 404)
    // gleiche ID bei einem anderen Konto legt ein eigenes an, überschreibt meines nicht
    await call('PUT', `${base}/${ID(5)}`, { user: 'pro2', data: body({ name: 'Fremd' }) })
    assert.equal((await (await call('GET', base)).json())[0].name, 'Mein Burner')
    assert.equal(store.rows.size, 2)
  })

  test('Löschen: 200, danach 404; die Ergebnisse dazu werden mit gelöscht', async () => {
    await call('PUT', `${base}/${ID(6)}`, { data: body() })
    assert.equal((await call('DELETE', `${base}/${ID(6)}`)).status, 200)
    assert.deepEqual(store.removedLogs, [`pro1:${ID(6)}`])
    assert.equal((await call('DELETE', `${base}/${ID(6)}`)).status, 404)
  })

  test('Gegenfall: Ergebnisart eines vorhandenen Workouts lässt sich nicht ändern (409), gleiche Art schon', async () => {
    await call('PUT', `${base}/${ID(7)}`, { data: body() })
    const res = await call('PUT', `${base}/${ID(7)}`, { data: { name: 'Mein Burner', format: 'forTime', timeCapMin: 10, rounds: 3, movements: [{ exerciseId: '1160', reps: 8 }] } })
    assert.equal(res.status, 409)
    assert.equal((await res.json()).code, 'FORMAT_LOCKED')
    assert.equal(store.rows.get(`pro1:${ID(7)}`).format, 'amrap')
    // EMOM -> Tabata behält die Ergebnisart "ohne" und bleibt erlaubt
    await call('PUT', `${base}/${ID(8)}`, { data: { name: 'E', format: 'emom', durationMin: 4, minutes: [[{ exerciseId: '1160', reps: 8 }]] } })
    const ok = await call('PUT', `${base}/${ID(8)}`, { data: { name: 'E', format: 'tabata', movements: [{ exerciseId: '1160' }] } })
    assert.equal(ok.status, 200)
  })

  test('Gegenfall: Free bekommt auch bei ungültigem Body 403 (Zugang wird vor der Prüfung geprüft)', async () => {
    const res = await call('PUT', `${base}/${ID(9)}`, { user: 'free1', data: { name: 5 } })
    assert.equal(res.status, 403)
  })

  test('Gegenfall: Zwei Geräte legen gleichzeitig das 31. Workout an → das überzählige wird zurückgenommen (409)', async () => {
    for (let i = 0; i < WOD_CUSTOM_LIMITS.maxPerUser - 1; i++) await call('PUT', `${base}/${ID(100 + i)}`, { data: body() })
    const realCount = store.count
    let calls = 0
    // Vorprüfung sieht 29, beim Nachzählen ist das Konkurrenz-Workout schon da
    store.count = async (userId) => { calls++; if (calls === 1) return WOD_CUSTOM_LIMITS.maxPerUser - 1; return (await realCount(userId)) + 1 }
    const res = await call('PUT', `${base}/${ID(200)}`, { data: body() })
    store.count = realCount
    assert.equal(res.status, 409)
    assert.equal(store.rows.has(`pro1:${ID(200)}`), false)
  })
})
