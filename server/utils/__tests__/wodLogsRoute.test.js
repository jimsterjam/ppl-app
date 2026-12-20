import { describe, test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { createWodLogsRouter, createFullAccessCheck } from '../../routes/wodLogs.js'
import { WOD_LOG_LIMITS } from '../wodLog.js'
import { FREE_WOD_IDS } from '../wodCatalog.js'

const NOW = new Date('2026-12-07T10:00:00Z')

function memoryStore() {
  const rows = new Map() // `${userId}:${clientId}` -> doc
  let tick = 0
  return {
    rows,
    async list(userId, { wodId } = {}) {
      return [...rows.values()].filter((d) => d.userId === userId && (!wodId || d.wodId === wodId))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
    },
    async count(userId) { return [...rows.values()].filter((d) => d.userId === userId).length },
    async exists(userId, clientId) { return rows.has(`${userId}:${clientId}`) },
    async upsert(userId, value) {
      const key = `${userId}:${value.clientId}`
      const prev = rows.get(key)
      const doc = { ...prev, userId, ...value, createdAt: prev?.createdAt ?? ++tick, updatedAt: ++tick }
      rows.set(key, doc)
      return doc
    },
    async remove(userId, clientId) {
      const key = `${userId}:${clientId}`
      const doc = rows.get(key) || null
      rows.delete(key)
      return doc
    },
    // eigene Workouts (Baukasten): `${userId}:${wodId}` -> Ergebnisart
    customTypes: new Map(),
    async customResultType(userId, wodId) { return this.customTypes.get(`${userId}:${wodId}`) || null }
  }
}

describe('/api/wod-logs', () => {
  let server
  let base
  let store
  let limitDecision

  before(async () => {
    store = memoryStore()
    limitDecision = { allowed: true, retryAfterSec: 0 }
    const app = express()
    app.use(express.json())
    app.use('/api/wod-logs', createWodLogsRouter({
      auth: (req, res, next) => {
        const uid = req.headers['x-test-user']
        if (!uid) return res.status(401).json({ error: 'unauthorized' })
        req.auth = { userId: uid }
        next()
      },
      // 'free1' hat nur Free-Zugang, alle anderen vollen Zugang (Admin oder Pro)
      fullAccess: async (userId) => userId !== 'free1',
      store,
      now: () => NOW,
      limiter: () => limitDecision
    }))
    server = app.listen(0)
    await new Promise((r) => server.once('listening', r))
    base = `http://127.0.0.1:${server.address().port}/api/wod-logs`
  })

  after(() => new Promise((r) => server.close(r)))
  beforeEach(() => { store.rows.clear(); limitDecision = { allowed: true, retryAfterSec: 0 } })

  const call = (method, url, { user = 'u1', body } = {}) =>
    fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
      body: body ? JSON.stringify(body) : undefined
    })

  const entry = (over = {}) => ({ clientId: 'wl_abcdef123456', wodId: 'wod-01', date: '2026-12-07', rounds: 6, note: 'ok', ...over })

  test('ohne Login: 401, kein Zugriff auf die Daten', async () => {
    assert.equal((await call('GET', base, { user: null })).status, 401)
    assert.equal((await call('POST', base, { user: null, body: entry() })).status, 401)
    assert.equal(store.rows.size, 0)
  })

  test('Gegenfall: Free-Konto darf kein Pro-Workout speichern oder dazu laden: 403, nichts gespeichert', async () => {
    assert.equal(FREE_WOD_IDS.includes('wod-01'), false)
    const post = await call('POST', base, { user: 'free1', body: entry({ wodId: 'wod-01' }) })
    assert.equal(post.status, 403)
    assert.equal((await post.json()).code, 'PRO_REQUIRED')
    assert.equal((await call('GET', `${base}?wodId=wod-01`, { user: 'free1' })).status, 403)
    assert.equal(store.rows.size, 0)
  })

  test('Free-Konto: alle freien Workouts gehen (speichern, laden, löschen), die ganze Liste des Kontos ist lesbar', async () => {
    for (const id of FREE_WOD_IDS) {
      const clientId = `wl_free_${id.replace('-', '')}`
      assert.equal((await call('POST', base, { user: 'free1', body: entry({ clientId, wodId: id, rounds: 3, timeSeconds: undefined }) })).status, 201, id)
      assert.equal((await call('GET', `${base}?wodId=${id}`, { user: 'free1' })).status, 200, id)
    }
    const all = await (await call('GET', base, { user: 'free1' })).json()
    assert.equal(all.length, FREE_WOD_IDS.length)
    assert.equal((await call('DELETE', `${base}/wl_free_wod13`, { user: 'free1' })).status, 200)
  })

  test('Konto mit vollem Zugang darf auch Pro-Workouts speichern', async () => {
    assert.equal((await call('POST', base, { body: entry({ wodId: 'wod-01' }) })).status, 201)
  })

  test('Anlegen: 201 und der bereinigte Eintrag kommt zurück', async () => {
    const res = await call('POST', base, { body: entry({ note: 'Zeile\u0000 1' }) })
    assert.equal(res.status, 201)
    const json = await res.json()
    assert.equal(json.wodId, 'wod-01')
    assert.equal(json.rounds, 6)
    assert.equal(json.note, 'Zeile 1')
    assert.equal(json.userId, undefined, 'userId darf nicht nach außen')
    assert.equal(json._id, undefined)
  })

  test('Idempotent: gleicher Eintrag nochmal gesendet ergibt 200 und keinen Doppel-Eintrag; Änderung der Notiz wird übernommen', async () => {
    assert.equal((await call('POST', base, { body: entry() })).status, 201)
    const again = await call('POST', base, { body: entry({ note: 'Neue Notiz', rounds: 7 }) })
    assert.equal(again.status, 200)
    const list = await (await call('GET', base)).json()
    assert.equal(list.length, 1)
    assert.equal(list[0].note, 'Neue Notiz')
    assert.equal(list[0].rounds, 7)
  })

  test('Ungültige Eingaben: 400 mit Grund, nichts gespeichert', async () => {
    for (const bad of [entry({ wodId: 'wod-99' }), entry({ clientId: 'x' }), entry({ date: 'gestern' }), entry({ date: '2026-12-20' })]) {
      assert.equal((await call('POST', base, { body: bad })).status, 400)
    }
    assert.equal(store.rows.size, 0)
  })

  test('Ergebnis passt nicht zur Ergebnisart: wird still verworfen, Eintrag bleibt', async () => {
    const res = await call('POST', base, { body: entry({ wodId: 'wod-02', rounds: 9, timeSeconds: 400 }) })
    assert.equal(res.status, 201)
    const json = await res.json()
    assert.equal(json.rounds, null)
    assert.equal(json.timeSeconds, null)
  })

  test('Liste: nur eigene Einträge, neueste zuerst, Filter nach Workout, ungültiger Filter 400', async () => {
    await call('POST', base, { body: entry({ clientId: 'wl_aaaaaaaa01', date: '2026-12-01' }) })
    await call('POST', base, { body: entry({ clientId: 'wl_aaaaaaaa02', date: '2026-12-05', wodId: 'wod-03', rounds: undefined, timeSeconds: 700 }) })
    await call('POST', base, { user: 'u2', body: entry({ clientId: 'wl_bbbbbbbb01', date: '2026-12-06' }) })
    const mine = await (await call('GET', base)).json()
    assert.deepEqual(mine.map((x) => x.clientId), ['wl_aaaaaaaa02', 'wl_aaaaaaaa01'])
    const filtered = await (await call('GET', `${base}?wodId=wod-01`)).json()
    assert.deepEqual(filtered.map((x) => x.clientId), ['wl_aaaaaaaa01'])
    assert.equal((await call('GET', `${base}?wodId=nope`)).status, 400)
  })

  test('Gegenfall: ein anderes Konto sieht, ändert und löscht fremde Einträge nicht', async () => {
    await call('POST', base, { user: 'u1', body: entry() })
    assert.deepEqual(await (await call('GET', base, { user: 'u2' })).json(), [])
    assert.equal((await call('DELETE', `${base}/wl_abcdef123456`, { user: 'u2' })).status, 404)
    assert.equal(store.rows.size, 1)
    // gleiche clientId bei anderem Konto legt einen eigenen Eintrag an und überschreibt nichts
    const other = await call('POST', base, { user: 'u2', body: entry({ note: 'fremd' }) })
    assert.equal(other.status, 201)
    assert.equal(store.rows.get('u1:wl_abcdef123456').note, 'ok')
  })

  test('Löschen: eigener Eintrag weg, danach 404', async () => {
    await call('POST', base, { body: entry() })
    assert.equal((await call('DELETE', `${base}/wl_abcdef123456`)).status, 200)
    assert.equal((await call('DELETE', `${base}/wl_abcdef123456`)).status, 404)
  })

  test('Obergrenze je Konto: neuer Eintrag 409, Ändern eines vorhandenen geht weiter', async () => {
    const originalCount = store.count
    store.count = async () => WOD_LOG_LIMITS.maxLogsPerUser
    await call('POST', base, { body: entry() }) // würde neu angelegt: abgelehnt
    assert.equal(store.rows.size, 0)
    store.count = originalCount
    await call('POST', base, { body: entry() })
    store.count = async () => WOD_LOG_LIMITS.maxLogsPerUser
    assert.equal((await call('POST', base, { body: entry({ note: 'geändert' }) })).status, 200)
    store.count = originalCount
  })

  test('Gleichzeitiges Senden derselben clientId (eindeutiger Index schlägt an): zweiter Versuch gelingt, kein Fehler', async () => {
    const originalUpsert = store.upsert
    let calls = 0
    store.upsert = async (userId, value) => {
      calls++
      if (calls === 1) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
      return originalUpsert(userId, value)
    }
    const res = await call('POST', base, { body: entry() })
    store.upsert = originalUpsert
    assert.equal(res.status, 201)
    assert.equal(calls, 2)
    assert.equal(store.rows.size, 1)
  })

  test('Gegenfall: ein anderer Datenbankfehler wird nicht verschluckt (500, keine Details nach außen)', async () => {
    const originalUpsert = store.upsert
    store.upsert = async () => { throw new Error('geheime Verbindungsdaten') }
    const res = await call('POST', base, { body: entry() })
    store.upsert = originalUpsert
    assert.equal(res.status, 500)
    assert.ok(!JSON.stringify(await res.json()).includes('geheime'))
  })

  test('zu viele Anfragen: 429 mit Retry-After bei Lesen, Schreiben und Löschen, ohne Datenbankzugriff', async () => {
    await call('POST', base, { body: entry() })
    let touched = 0
    for (const m of ['list', 'count', 'exists', 'upsert', 'remove']) {
      const original = store[m]
      store[m] = async (...args) => { touched++; return original(...args) }
    }
    limitDecision = { allowed: false, retryAfterSec: 30 }
    for (const [method, url, body] of [
      ['GET', base, undefined],
      ['POST', base, entry({ clientId: 'wl_zzzzzzzz99' })],
      ['DELETE', `${base}/wl_abcdef123456`, undefined]
    ]) {
      const res = await call(method, url, { body })
      assert.equal(res.status, 429, method)
      assert.equal(res.headers.get('retry-after'), '30', method)
    }
    assert.equal(touched, 0, 'bei gesperrtem Konto darf nichts aus der Datenbank gelesen oder geschrieben werden')
    assert.equal(store.rows.size, 1)
  })
  describe('eigene Workouts (Baukasten)', () => {
    const CUSTOM = 'cwod_abcdefghij12'
    beforeEach(() => { store.customTypes.clear(); store.customTypes.set(`u1:${CUSTOM}`, 'rounds') })

    test('Konto mit vollem Zugang: Ergebnis zu eigenem AMRAP wird gespeichert, Runden bleiben erhalten', async () => {
      const res = await call('POST', base, { body: entry({ wodId: CUSTOM, rounds: 5 }) })
      assert.equal(res.status, 201)
      assert.equal((await res.json()).rounds, 5)
      assert.equal((await call('GET', `${base}?wodId=${CUSTOM}`)).status, 200)
    })

    test('Ergebnisart kommt vom eigenen Workout: Zeit bei einem AMRAP wird verworfen', async () => {
      const res = await call('POST', base, { body: entry({ wodId: CUSTOM, rounds: 4, timeSeconds: 300 }) })
      const json = await res.json()
      assert.equal(json.rounds, 4)
      assert.equal(json.timeSeconds, null)
    })

    test('Gegenfall: unbekanntes eigenes Workout und das eines anderen Kontos werden abgelehnt (400, nichts gespeichert)', async () => {
      assert.equal((await call('POST', base, { body: entry({ wodId: 'cwod_zzzzzzzzzz99' }) })).status, 400)
      assert.equal((await call('POST', base, { user: 'u2', body: entry({ wodId: CUSTOM }) })).status, 400)
      assert.equal(store.rows.size, 0)
    })

    test('Gegenfall: Free-Konto bekommt für ein eigenes Workout 403, auch wenn es das Workout hätte', async () => {
      store.customTypes.set(`free1:${CUSTOM}`, 'rounds')
      const res = await call('POST', base, { user: 'free1', body: entry({ wodId: CUSTOM }) })
      assert.equal(res.status, 403)
      assert.equal((await call('GET', `${base}?wodId=${CUSTOM}`, { user: 'free1' })).status, 403)
      assert.equal(store.rows.size, 0)
    })

    test('Gegenfall: eine eigene ID, die einem festen Workout ähnelt, ist keine gültige wodId', async () => {
      assert.equal((await call('POST', base, { body: entry({ wodId: 'cwod_' }) })).status, 400)
      assert.equal((await call('POST', base, { body: entry({ wodId: 'wod-99' }) })).status, 400)
    })
  })
})

// Datenschutz: Konto-Export und Konto-Löschung müssen den neuen Speicher mit abdecken (account.js hängt an der Datenbank,
// deshalb hier nur als Quelltext-Prüfung).
describe('Konto-Export und -Löschung kennen WodLog', () => {
  const src = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../routes/account.js'), 'utf8')
  test('Export liest WodLog des Nutzers und liefert wodLogs', () => {
    assert.match(src, /WodLog\.find\(\{ userId: tokenUid \}\)/)
    assert.match(src, /monthlyReports,\s*\n\s*wodLogs,\s*\n\s*wodCustom\s*\n\s*\};/)
  })
  test('Löschung entfernt WodLog des Nutzers', () => {
    assert.match(src, /WodLog\.deleteMany\(\{ userId: tokenUid \}\)/)
  })
  test('Export und Löschung kennen auch eigene Workouts (WodCustom)', () => {
    assert.match(src, /WodCustom\.find\(\{ userId: tokenUid \}\)/)
    assert.match(src, /WodCustom\.deleteMany\(\{ userId: tokenUid \}\)/)
  })
  test('Löschbericht enthält wodLogs von Anfang an (auch wenn das Löschen fehlschlägt)', () => {
    assert.match(src, /monthlyReports: 0,\s*\n\s*wodLogs: 0,\s*\n\s*wodCustom: 0\s*\n\s*\}/)
  })
})

describe('Voller Zugang (Admin oder bezahlter Plan)', () => {
  const env = { ADMIN_UIDS: 'admin1, admin2', NODE_ENV: 'production' }
  const plans = { free1: 'free', pro1: 'pro', elite1: 'elite', odd1: 'kaputt' }
  const check = createFullAccessCheck({ loadPlan: async (id) => plans[id], env })

  test('Admin-UID, Pro und Elite ja', async () => {
    assert.equal(await check('admin1'), true)
    assert.equal(await check('admin2'), true)
    assert.equal(await check('pro1'), true)
    assert.equal(await check('elite1'), true)
  })

  test('Gegenfall: Free, fehlendes Profil, unbekannter Plan, leere UID nein', async () => {
    assert.equal(await check('free1'), false)
    assert.equal(await check('ohneProfil'), false)
    assert.equal(await check('odd1'), false)
    assert.equal(await check(''), false)
    assert.equal(await check(undefined), false)
  })

  test('ADMIN_UIDS nicht gesetzt: niemand ist Admin (Gegenfall, nie offen)', async () => {
    const noAdmin = createFullAccessCheck({ loadPlan: async () => 'free', env: { NODE_ENV: 'production' } })
    assert.equal(await noAdmin('admin1'), false)
  })

  test('Test-Überschreibung des Plans (SUBSCRIPTION_FORCE_PLAN) gilt in Produktion nicht', async () => {
    const forced = createFullAccessCheck({ loadPlan: async () => 'free', env: { NODE_ENV: 'production', SUBSCRIPTION_FORCE_PLAN: 'pro' } })
    assert.equal(await forced('free1'), false)
  })
})
