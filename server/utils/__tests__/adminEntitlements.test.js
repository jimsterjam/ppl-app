import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { resolvePlan, planWithAdminAccess, isAdminUser } from '../entitlements.js'

const env = { ADMIN_UIDS: 'admin1, admin2', NODE_ENV: 'production' }

describe('Admin-Konten haben immer Pro (Regression: abgelaufenes Sandbox-Abo setzte Admin auf free)', () => {
  test('Admin mit gespeichertem Plan free gilt als bezahlt (Monatsberichte, KI-Kontingent)', () => {
    assert.equal(resolvePlan('free', 'admin1', env).paid, true)
    assert.equal(resolvePlan('free', 'admin2', env).plan, 'pro')
  })
  test('Gegenfall: anderes Konto bleibt free', () => {
    assert.equal(resolvePlan('free', 'user9', env).paid, false)
    assert.equal(planWithAdminAccess('free', 'user9', env), 'free')
  })
  test('Gegenfall: ADMIN_UIDS fehlt oder leer, niemand ist Admin; ohne UID auch nicht', () => {
    for (const e of [{}, { ADMIN_UIDS: '' }, { ADMIN_UIDS: ' , ' }]) {
      assert.equal(isAdminUser('admin1', e), false)
      assert.equal(resolvePlan('free', 'admin1', e).paid, false)
    }
    assert.equal(isAdminUser('', env), false)
    assert.equal(resolvePlan('free', '', env).paid, false)
  })
  test('Elite bleibt Elite', () => {
    assert.equal(planWithAdminAccess('elite', 'admin1', env), 'elite')
  })
})
