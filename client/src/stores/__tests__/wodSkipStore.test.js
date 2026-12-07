import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { WODS } from '@/data/wods'
import { wodForDate, wodForDateWithOffset } from '@/utils/wodDaily'
import { useWodSkipStore } from '../wodSkipStore'
import { __resetUserScopedStorageForTests, readPref, setActiveUid } from '@/utils/userScopedStorage'

const TODAY = new Date(2026, 11, 7, 12, 0, 0)
const TOMORROW = new Date(2026, 11, 8, 12, 0, 0)
let store

describe('wodSkipStore', () => {
  beforeEach(() => {
    const mem = new Map()
    globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
    __resetUserScopedStorageForTests()
    setActiveUid('uid-a')
    setActivePinia(createPinia())
    store = useWodSkipStore()
    store.reset()
  })

  it('Vorschlag um einen Platz weiterschieben, nur für heute; morgen gilt wieder der normale', () => {
    const normal = wodForDate(TODAY)
    expect(wodForDateWithOffset(TODAY, store.offsetFor(TODAY)).id).toBe(normal.id)
    store.skip(TODAY)
    const skipped = wodForDateWithOffset(TODAY, store.offsetFor(TODAY))
    expect(skipped.id).not.toBe(normal.id)
    expect(WODS.indexOf(skipped)).toBe((WODS.indexOf(normal) + 1) % WODS.length)
    // Gegenfall: anderer Tag -> keine Verschiebung, und der Zyklus rutscht nicht weiter
    expect(store.offsetFor(TOMORROW)).toBe(0)
    expect(wodForDateWithOffset(TOMORROW, store.offsetFor(TOMORROW)).id).toBe(wodForDate(TOMORROW).id)
  })

  it('mehrfaches Überspringen geht reihum durch alle Workouts und endet wieder beim ursprünglichen Vorschlag', () => {
    const seen = new Set([wodForDate(TODAY).id])
    for (let i = 0; i < WODS.length - 1; i++) {
      store.skip(TODAY)
      seen.add(wodForDateWithOffset(TODAY, store.offsetFor(TODAY)).id)
    }
    expect(seen.size).toBe(WODS.length)
    store.skip(TODAY)
    expect(store.offsetFor(TODAY)).toBe(0)
    expect(readPref('wod-skip-v1')).toBe(null) // nichts mehr zu merken
  })

  it('wird je Konto gespeichert und beim Start wiederhergestellt', () => {
    store.skip(TODAY)
    store.skip(TODAY)
    expect(readPref('wod-skip-v1')).toContain('"offset":2')
    store.reset()
    expect(store.offsetFor(TODAY)).toBe(0)
    store.hydrate(TODAY)
    expect(store.offsetFor(TODAY)).toBe(2)
  })

  it('Gegenfall: ein anderer Tag oder ein anderes Konto sieht die Wahl nicht', () => {
    store.skip(TODAY)
    store.reset()
    store.hydrate(TOMORROW)
    expect(store.offsetFor(TOMORROW)).toBe(0)
    setActiveUid('uid-b')
    store.hydrate(TODAY)
    expect(store.offsetFor(TODAY)).toBe(0)
    store.skip(TODAY)
    store.skip(TODAY)
    setActiveUid('uid-a')
    // Konto A bekommt seine eigene Wahl (1) zurück, nicht die von Konto B (2): nichts wird vermischt
    store.reset()
    store.hydrate(TODAY)
    expect(store.offsetFor(TODAY)).toBe(1)
  })

  it('Zurück zum Vorschlag von heute; ohne Konto wird nichts geändert; kaputte Daten werden ignoriert', () => {
    store.skip(TODAY)
    store.back()
    expect(store.offsetFor(TODAY)).toBe(0)
    expect(readPref('wod-skip-v1')).toBe(null)
    setActiveUid('')
    expect(store.skip(TODAY)).toBe(false)
    setActiveUid('uid-a')
    globalThis.localStorage.setItem('wod-skip-v1:uid-a', '{kaputt')
    store.hydrate(TODAY)
    expect(store.offsetFor(TODAY)).toBe(0)
    globalThis.localStorage.setItem('wod-skip-v1:uid-a', JSON.stringify({ day: '2026-12-07', offset: 99 }))
    store.hydrate(TODAY)
    expect(store.offsetFor(TODAY)).toBe(0)
  })
})
