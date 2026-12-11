import { describe, test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { createRevenueCatWebhookRouter } from '../../routes/revenueCatWebhook.js'

const NOW = 1_800_000_000_000
const body = (over = {}) => ({ api_version: '1.0', event: { id: 'e1', type: 'INITIAL_PURCHASE', app_user_id: 'uid1', product_id: 'fbe_pro_monthly', period_type: 'NORMAL', event_timestamp_ms: NOW, expiration_at_ms: NOW + 86400000, ...over } })

describe('POST /api/revenuecat/webhook', () => {
  let server, base, applied, secret, storeFails
  before(async () => {
    const app = express()
    app.use(express.json())
    app.use('/api/revenuecat', createRevenueCatWebhookRouter({
      env: { get REVENUECAT_WEBHOOK_AUTH() { return secret } },
      store: {
        async applySet(r) { if (storeFails) throw new Error('db down'); applied.push(r); return true },
        async applyRevoke(r) { applied.push(r); return true }
      }
    }))
    await new Promise((resolve) => { server = app.listen(0, resolve) })
    base = `http://127.0.0.1:${server.address().port}/api/revenuecat/webhook`
  })
  after(() => server.close())
  beforeEach(() => { applied = []; secret = 'geheim'; storeFails = false })

  const post = (payload, auth = 'geheim') => fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth === null ? {} : { authorization: auth }) }, body: JSON.stringify(payload) })

  test('gültiger Aufruf setzt Pro', async () => {
    const res = await post(body())
    assert.equal(res.status, 200)
    assert.equal(applied.length, 1)
    assert.equal(applied[0].subscription.plan, 'pro')
  })

  test('Gegenannahme: falsches oder fehlendes Geheimnis ändert nichts (401)', async () => {
    assert.equal((await post(body(), 'falsch')).status, 401)
    assert.equal((await post(body(), null)).status, 401)
    assert.equal((await post(body(), '')).status, 401)
    assert.equal(applied.length, 0)
  })

  test('Gegenannahme: Geheimnis auf dem Server nicht gesetzt -> 503, auch mit leerem Header, nichts passiert', async () => {
    secret = ''
    assert.equal((await post(body(), '')).status, 503)
    assert.equal((await post(body(), 'geheim')).status, 503)
    assert.equal(applied.length, 0)
  })

  test('ignorierte Ereignisse bekommen 200, damit RevenueCat nicht wiederholt', async () => {
    const res = await post(body({ type: 'TEST' }))
    assert.equal(res.status, 200)
    assert.equal(applied.length, 0)
  })

  test('Datenbankfehler -> 500, damit RevenueCat die Zustellung wiederholt', async () => {
    storeFails = true
    assert.equal((await post(body())).status, 500)
  })

  test('Body ohne Ereignis wird ignoriert', async () => {
    assert.equal((await post({})).status, 200)
    assert.equal(applied.length, 0)
  })
})
