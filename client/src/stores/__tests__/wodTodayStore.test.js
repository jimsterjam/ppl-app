// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useWodTodayStore } from '../wodTodayStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const DAY = new Date(2026, 11, 13, 12)
const NEXT_DAY = new Date(2026, 11, 14, 12)

describe('wodTodayStore (Auswahl für heute)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('konto-a')
    setActivePinia(createPinia())
  })

  it('gilt für heute, Gegenfall: morgen gilt wieder der normale Vorschlag', () => {
    const s = useWodTodayStore()
    expect(s.pick('wod-05', DAY)).toBe(true)
    expect(s.pickedFor(DAY)).toBe('wod-05')
    expect(s.pickedFor(NEXT_DAY)).toBe('')
  })

  it('übersteht einen Neustart (hydrate), aber nur am selben Tag', () => {
    useWodTodayStore().pick('wod-05', DAY)
    setActivePinia(createPinia())
    const s = useWodTodayStore()
    s.hydrate(DAY)
    expect(s.pickedFor(DAY)).toBe('wod-05')
    setActivePinia(createPinia())
    const later = useWodTodayStore()
    later.hydrate(NEXT_DAY)
    expect(later.pickedFor(NEXT_DAY)).toBe('')
  })

  it('Gegenfall: ein zweites Konto sieht die Auswahl des ersten nicht', () => {
    useWodTodayStore().pick('wod-05', DAY)
    setActiveUid('konto-b')
    expect(useWodTodayStore().pickedFor(DAY)).toBe('')
    const s = useWodTodayStore()
    s.hydrate(DAY)
    expect(s.pickedFor(DAY)).toBe('')
    setActiveUid('konto-a')
    s.hydrate(DAY)
    expect(s.pickedFor(DAY)).toBe('wod-05')
  })

  it('Gegenfall: unbekanntes Workout und fehlendes Konto werden nicht gespeichert', () => {
    const s = useWodTodayStore()
    expect(s.pick('gibt-es-nicht', DAY)).toBe(false)
    setActiveUid('')
    expect(s.pick('wod-05', DAY)).toBe(false)
    expect(s.pickedFor(DAY)).toBe('')
  })

  it('back() stellt den Vorschlag wieder her und löscht den Speicher', () => {
    const s = useWodTodayStore()
    s.pick('wod-05', DAY)
    s.back()
    expect(s.pickedFor(DAY)).toBe('')
    s.hydrate(DAY)
    expect(s.pickedFor(DAY)).toBe('')
  })

  it('Gegenfall: kaputter Speicher oder unbekannte ID beim Laden wird ignoriert', () => {
    const s = useWodTodayStore()
    s.pick('wod-05', DAY)
    const key = Object.keys(localStorage).find((k) => k.startsWith('wod-today-v1'))
    localStorage.setItem(key, '{kaputt')
    s.hydrate(DAY)
    expect(s.pickedFor(DAY)).toBe('')
    localStorage.setItem(key, JSON.stringify({ day: '2026-12-13', wodId: 'xx' }))
    s.hydrate(DAY)
    expect(s.pickedFor(DAY)).toBe('')
  })
})
