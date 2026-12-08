import { describe, it, expect } from 'vitest'
import catalog from '@/data/default-exercises.json'
import { WODS } from '@/data/wods'
import { WOD_EXERCISE_TEXTS_DE, getWodExerciseTextDe } from '../wodExerciseTexts'
import { findCatalogExercise } from '@/utils/wodExerciseInfo'

const wodIds = [...new Set(WODS.flatMap((w) => [...(w.movements || []), ...(w.minutes || []).flat()]).map((m) => m.exerciseId))]
// "Sie" als Anrede (Imperativ "Beginnen Sie", "Ihre/Ihren/Ihnen"); das Pronomen "sie" kleingeschrieben ist erlaubt
const SIE = /\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres|Ihnen)\b/
// In Beschreibungen ist ein Satzanfang "Sie trainiert …" (= die Übung) richtig; geprüft werden dort nur Ihr-Formen und Imperative
const IHR = /\b(Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres|Ihnen)\b/
const SIE_IMPERATIVE = /\b[a-zäöüß]+en Sie\b/i

describe('Du-Texte der Übungen der Tages-Workouts', () => {
  it('jede Übung eines Workouts hat Du-Schritte, und es gibt keine überzähligen Einträge', () => {
    expect(wodIds.length).toBeGreaterThan(0)
    for (const id of wodIds) {
      const texts = getWodExerciseTextDe(id)
      expect(texts, `Übung ${id} fehlt`).toBeTruthy()
      expect(texts.steps.length, `Übung ${id} ohne Schritte`).toBeGreaterThan(0)
    }
    expect(Object.keys(WOD_EXERCISE_TEXTS_DE).sort()).toEqual([...wodIds].sort())
  })

  it('jede Übung gibt es im Katalog, mit gleich vielen Schritten wie die englische Fassung', () => {
    for (const id of wodIds) {
      const ex = findCatalogExercise(catalog, id)
      expect(ex, `Katalog ohne ${id}`).toBeTruthy()
      const en = Array.isArray(ex.instructions_en) ? ex.instructions_en : []
      expect(WOD_EXERCISE_TEXTS_DE[id].steps.length, `Schrittzahl ${id}`).toBe(en.length)
    }
  })

  it('Gegenfall Sie-Form: keine Anrede mit „Sie/Ihr“ in Schritten oder Beschreibungen, keine leeren Texte', () => {
    for (const [id, texts] of Object.entries(WOD_EXERCISE_TEXTS_DE)) {
      for (const step of texts.steps) {
        expect(step.trim().length, `leerer Schritt ${id}`).toBeGreaterThan(10)
        expect(SIE.test(step), `Sie-Form in ${id}: ${step}`).toBe(false)
        expect(SIE_IMPERATIVE.test(step), `Imperativ mit Sie in ${id}: ${step}`).toBe(false)
      }
      if (texts.description) {
        expect(IHR.test(texts.description), `Ihr-Form in Beschreibung ${id}`).toBe(false)
        expect(SIE_IMPERATIVE.test(texts.description)).toBe(false)
      }
    }
  })

  it('wo der Katalog die Beschreibung in Sie-Form hat, gibt es eine Du-Fassung', () => {
    for (const id of wodIds) {
      const ex = findCatalogExercise(catalog, id)
      const description = ex.description || ''
      if (SIE.test(description) || SIE_IMPERATIVE.test(description)) {
        expect(WOD_EXERCISE_TEXTS_DE[id].description, `Du-Beschreibung ${id}`).toBeTruthy()
      }
    }
  })
})
