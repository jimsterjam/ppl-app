import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { claimPlanImportSlot, releasePlanImportSlot, nextPlanImportReset, readPlanImportLimit, PLAN_IMPORT_MONTHLY_LIMIT } from '../planImportQuota.js'

// Minimale Nachbildung von findOneAndUpdate für die drei Update-Formen des Kontingents.
function fakeModel(initial = {}) {
  const profile = { uid: 'u1', planImportUsage: { monthWindowStart: null, count: 0, ...initial } }
  return {
    profile,
    async findOneAndUpdate(filter, update) {
      const usage = profile.planImportUsage
      if (filter.uid !== profile.uid) return null
      const ws = filter['planImportUsage.monthWindowStart']
      const count = filter['planImportUsage.count']
      const sameTime = (a, b) => a && b && new Date(a).getTime() === new Date(b).getTime()
      if (ws && !ws.$ne && !sameTime(usage.monthWindowStart, ws)) return null
      if (ws?.$ne && sameTime(usage.monthWindowStart, ws.$ne)) return null
      if (count?.$lt !== undefined && !(usage.count < count.$lt)) return null
      if (count?.$gt !== undefined && !(usage.count > count.$gt)) return null
      if (update.$inc) usage.count += update.$inc['planImportUsage.count']
      if (update.$set) { usage.monthWindowStart = update.$set['planImportUsage.monthWindowStart']; usage.count = update.$set['planImportUsage.count'] }
      return profile
    }
  }
}
const JAN = new Date('2027-01-15T10:00:00Z')

describe('Plan-Import-Kontingent', () => {
  test('Standard: 30 pro Monat', () => {
    assert.equal(PLAN_IMPORT_MONTHLY_LIMIT, 30)
    assert.equal(readPlanImportLimit({}), 30)
    assert.equal(readPlanImportLimit({ PLAN_IMPORT_MONTHLY_LIMIT: '0' }), 30)
    assert.equal(readPlanImportLimit({ PLAN_IMPORT_MONTHLY_LIMIT: 'abc' }), 30)
    assert.equal(readPlanImportLimit({ PLAN_IMPORT_MONTHLY_LIMIT: '5' }), 5)
  })

  test('der 31. Import im selben Monat wird abgelehnt, der Zähler bleibt bei 30', async () => {
    const model = fakeModel()
    for (let i = 0; i < 30; i += 1) {
      assert.equal((await claimPlanImportSlot({ model, uid: 'u1', now: JAN })).claimed, true, `Import ${i + 1}`)
    }
    assert.equal((await claimPlanImportSlot({ model, uid: 'u1', now: JAN })).claimed, false)
    assert.equal(model.profile.planImportUsage.count, 30)
  })

  test('neuer Monat beginnt wieder bei 1', async () => {
    const model = fakeModel()
    for (let i = 0; i < 30; i += 1) await claimPlanImportSlot({ model, uid: 'u1', now: JAN })
    const feb = new Date('2027-02-01T00:00:01Z')
    assert.equal((await claimPlanImportSlot({ model, uid: 'u1', now: feb })).claimed, true)
    assert.equal(model.profile.planImportUsage.count, 1)
  })

  test('Zurückgeben senkt den Zähler, nie unter 0 und nur im selben Monat', async () => {
    const model = fakeModel()
    const claim = await claimPlanImportSlot({ model, uid: 'u1', now: JAN, limit: 3 })
    await releasePlanImportSlot({ model, uid: 'u1', claim })
    assert.equal(model.profile.planImportUsage.count, 0)
    await releasePlanImportSlot({ model, uid: 'u1', claim })
    assert.equal(model.profile.planImportUsage.count, 0)
    // Gegenannahme: abgelehnter Anspruch gibt nichts zurück
    assert.equal(await releasePlanImportSlot({ model, uid: 'u1', claim: { claimed: false } }), null)
  })

  test('Gegenannahme: ohne Profil ist es kein „erschöpft“, sondern reason no_profile', async () => {
    const model = fakeModel()
    model.exists = async () => null
    model.findOneAndUpdate = async () => null
    const result = await claimPlanImportSlot({ model, uid: 'u1', now: JAN })
    assert.deepEqual(result, { claimed: false, reason: 'no_profile' })
    model.exists = async () => ({ _id: 1 })
    assert.equal((await claimPlanImportSlot({ model, uid: 'u1', now: JAN })).reason, 'limit')
  })

  test('ohne Konto oder mit Limit 0 wird nichts beansprucht', async () => {
    const model = fakeModel()
    assert.equal((await claimPlanImportSlot({ model, uid: '', now: JAN })).claimed, false)
    assert.equal((await claimPlanImportSlot({ model, uid: 'u1', now: JAN, limit: 0 })).claimed, false)
  })

  test('Wiederbeginn: erster Tag des Folgemonats (UTC), auch im Dezember', () => {
    assert.equal(nextPlanImportReset(JAN).toISOString(), '2027-02-01T00:00:00.000Z')
    assert.equal(nextPlanImportReset(new Date('2026-12-31T23:59:59Z')).toISOString(), '2027-01-01T00:00:00.000Z')
  })
})
