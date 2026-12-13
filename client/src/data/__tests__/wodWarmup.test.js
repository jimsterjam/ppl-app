import { describe, it, expect } from 'vitest'
import { WODS, getWodById } from '../wods.js'
import { buildWodWarmup, WARMUP_PREP_BY_EXERCISE, WARMUP_PREP_KEYS, WARMUP_MAX_PREP, WARMUP_CARDIO_MIN } from '../wodWarmup.js'
import { messages } from '@/i18n'

const moves = (w) => [...(w.movements || []), ...(w.minutes || []).flat()]

describe('WOD-Warm-up', () => {
  it('jede Übung jedes Workouts hat eine Vorbereitung (neue Übung ohne Eintrag fällt hier auf)', () => {
    for (const w of WODS) for (const mv of moves(w)) {
      expect(WARMUP_PREP_BY_EXERCISE[mv.exerciseId], `${w.id} ${mv.exercise}`).toBeTruthy()
    }
  })

  it('nur bekannte Vorbereitungen, in DE und EN mit Name, Menge und Anleitung', () => {
    for (const keys of Object.values(WARMUP_PREP_BY_EXERCISE)) keys.forEach((k) => expect(WARMUP_PREP_KEYS).toContain(k))
    for (const loc of ['de', 'en']) {
      for (const k of WARMUP_PREP_KEYS) {
        const p = messages[loc].wod.warmup.prep[k]
        expect(p?.name && p?.amount && p?.how, `${loc} ${k}`).toBeTruthy()
      }
    }
  })

  it('straff: Cardio mindestens 3 Min., höchstens 3 Vorbereitungen ohne Doppelte, mindestens eine', () => {
    for (const w of WODS) {
      const wu = buildWodWarmup(w)
      expect(wu.cardioMin, w.id).toBeGreaterThanOrEqual(3)
      expect(WARMUP_CARDIO_MIN).toBe(3)
      expect(wu.prep.length, w.id).toBeGreaterThan(0)
      expect(wu.prep.length, w.id).toBeLessThanOrEqual(WARMUP_MAX_PREP)
      expect(new Set(wu.prep).size).toBe(wu.prep.length)
    }
  })

  it('passt zum Workout: wod-18 (Jump Squat, Push-up, Mountain Climber) → Squat, Knee Push-up, Climber in dieser Reihenfolge', () => {
    expect(buildWodWarmup(getWodById('wod-18')).prep).toEqual(['squat', 'kneePushUp', 'climber'])
  })

  it('Gewichtshinweis nur bei Workouts mit Gewicht (Gegenprobe: ohne Gerät und Seil nicht)', () => {
    for (const w of WODS) {
      const weighted = w.equipment.some((e) => ['kettlebell', 'dumbbell', 'barbell'].includes(e))
      expect(buildWodWarmup(w).loaded, w.id).toBe(weighted)
    }
    expect(buildWodWarmup(getWodById('wod-11')).loaded).toBe(false)
  })

  it('kein Workout → kein Warm-up', () => {
    expect(buildWodWarmup(null)).toBeNull()
  })
})
