import { describe, it, expect } from 'vitest'
import { wodAccessState } from '../wodAccess'
import { ADMIN_UIDS } from '@/config/admin'

describe('wodAccessState', () => {
  const admin = ADMIN_UIDS[0]
  it('Modus admin: Admin-Konto sieht und nutzt es, alle anderen sehen nichts (auch Premium)', () => {
    expect(wodAccessState({ uid: admin, mode: 'admin' })).toBe('enabled')
    expect(wodAccessState({ uid: 'anderes-konto', isPremium: true, mode: 'admin' })).toBe('hidden')
    expect(wodAccessState({ uid: '', mode: 'admin' })).toBe('hidden')
    expect(wodAccessState({ mode: 'admin' })).toBe('hidden')
  })
  it('Modus premium: Premium nutzt es, Free sieht es ausgegraut', () => {
    expect(wodAccessState({ uid: 'x', isPremium: true, mode: 'premium' })).toBe('enabled')
    expect(wodAccessState({ uid: 'x', isPremium: false, mode: 'premium' })).toBe('locked')
  })
  it('Standard ist im Moment der Admin-Modus', () => {
    expect(wodAccessState({ uid: 'anderes-konto', isPremium: true })).toBe('hidden')
    expect(wodAccessState({ uid: admin })).toBe('enabled')
  })
})
