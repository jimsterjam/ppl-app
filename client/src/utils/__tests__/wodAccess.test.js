import { describe, it, expect } from 'vitest'
import { wodAccessState, wodFullAccess, canUseWod, wodSuggestionList, wodLogsForAccess } from '../wodAccess'
import { ADMIN_UIDS } from '@/config/admin'
import { FREE_WODS, FREE_WOD_IDS, WODS } from '@/data/wods'

const admin = ADMIN_UIDS[0]
const PRO_ONLY = WODS.find((w) => !FREE_WOD_IDS.includes(w.id))

describe('wodAccessState', () => {
  it('Modus admin: Admin-Konto sieht und nutzt es, alle anderen sehen nichts (auch Premium)', () => {
    expect(wodAccessState({ uid: admin, mode: 'admin' })).toBe('enabled')
    expect(wodAccessState({ uid: 'anderes-konto', isPremium: true, mode: 'admin' })).toBe('hidden')
    expect(wodAccessState({ uid: '', mode: 'admin' })).toBe('hidden')
  })
  it('Modus freemium: jedes angemeldete Konto sieht es, ohne Anmeldung nichts', () => {
    expect(wodAccessState({ uid: 'x', mode: 'freemium' })).toBe('enabled')
    expect(wodAccessState({ uid: 'x', isPremium: true, mode: 'freemium' })).toBe('enabled')
    expect(wodAccessState({ uid: '', mode: 'freemium' })).toBe('hidden')
  })
  it('Standard ist freemium', () => {
    expect(wodAccessState({ uid: 'irgendein-konto' })).toBe('enabled')
  })
})

describe('Umfang: frei oder alles', () => {
  it('genau ein festes, kostenloses Workout ohne Equipment', () => {
    expect(FREE_WODS).toHaveLength(1)
    expect(FREE_WODS.every((w) => w && w.equipment.length === 1 && w.equipment[0] === 'none')).toBe(true)
  })
  it('Free-Konto: nur die freien, Vorschlagsliste = die freien', () => {
    expect(wodFullAccess({ uid: 'x', isPremium: false })).toBe(false)
    for (const id of FREE_WOD_IDS) expect(canUseWod(id, { uid: 'x' })).toBe(true)
    expect(canUseWod(PRO_ONLY.id, { uid: 'x' })).toBe(false)
    expect(wodSuggestionList({ uid: 'x' })).toBe(FREE_WODS)
  })
  it('Gegenfall: Pro und Admin dürfen alles, ohne Konto nichts Gesperrtes', () => {
    expect(canUseWod(PRO_ONLY.id, { uid: 'x', isPremium: true })).toBe(true)
    expect(canUseWod(PRO_ONLY.id, { uid: admin })).toBe(true)
    expect(wodSuggestionList({ uid: 'x', isPremium: true })).toBe(WODS)
    expect(wodFullAccess({ uid: '', isPremium: true })).toBe(false)
    expect(canUseWod(PRO_ONLY.id, {})).toBe(false)
  })
})

describe('wodLogsForAccess', () => {
  const logs = [{ clientId: 'wl_1' }]
  it('nur bei freigeschaltetem Konto', () => {
    expect(wodLogsForAccess('enabled', logs)).toBe(logs)
  })
  it('sonst leer', () => {
    expect(wodLogsForAccess('hidden', logs)).toEqual([])
    expect(wodLogsForAccess('enabled', null)).toEqual([])
    expect(wodLogsForAccess('enabled', undefined)).toEqual([])
  })
})
