import { describe, it, expect, vi } from 'vitest'

vi.mock('@/api/http', () => ({ resolveServerMediaUrl: (u) => u }))

import { exerciseLargeImageUrl, exerciseThumbUrl, findCatalogExercise, normalizeCatalogId, wodExerciseDescription, wodExerciseSteps } from '../wodExerciseInfo'

const catalog = [
  { _id: 'ex_1160', id: '1160', name_en: 'burpee', description: 'Der Burpee ist …', description_en: 'The burpee is …', instructions: ['Beginnen Sie …'], instructions_en: ['Start standing.', 'Squat.'], thumbnailStaticUrl: '/exercises/static/180/1160.jpg', imageUrl: '/exercises/360/1160.gif' },
  { _id: 'ex_9019', id: '9019', name_en: 'plank', description: 'Die Plank …', description_en: 'The plank …' },
  { _id: 'x', id: '7', name_en: 'ohne Bild', imageUrl: '/exercises/360/0007.gif', mediaUrl: '/clip.mp4' }
]

describe('wodExerciseInfo', () => {
  it('IDs werden vereinheitlicht und im Katalog gefunden', () => {
    expect(normalizeCatalogId('ex_1160')).toBe('1160')
    expect(normalizeCatalogId(7)).toBe('0007')
    expect(findCatalogExercise(catalog, '1160')?.name_en).toBe('burpee')
    expect(findCatalogExercise(catalog, '0007')?.name_en).toBe('ohne Bild')
    expect(findCatalogExercise(catalog, '4242')).toBe(null) // Gegenfall: unbekannt
    expect(findCatalogExercise(null, '1160')).toBe(null)
  })

  it('Vorschaubild: statisches Bild, nie ein GIF (wie in der Übungsliste)', () => {
    expect(exerciseThumbUrl(catalog[0])).toBe('/exercises/static/180/1160.jpg')
    expect(exerciseThumbUrl(catalog[2])).toBe('/clip.mp4') // GIF wird übersprungen
    expect(exerciseThumbUrl(catalog[1])).toBe('') // Plank: kein Bild (dort kommt die Strichfigur)
    expect(exerciseLargeImageUrl(catalog[0])).toBe('/exercises/static/180/1160.jpg')
    expect(exerciseThumbUrl(null)).toBe('')
  })

  it('Beschreibung: deutsch mit Du-Fassung, wo es sie gibt; englisch aus dem Katalog', () => {
    expect(wodExerciseDescription(catalog[0], '1160', 'de')).toBe('Der Burpee ist …')
    expect(wodExerciseDescription(catalog[1], '9019', 'de')).toContain('Halteübung') // Du-Fassung aus data/wodExerciseTexts.js
    expect(wodExerciseDescription(catalog[0], '1160', 'en')).toBe('The burpee is …')
    expect(wodExerciseDescription(null, '1160', 'de')).toBe('')
  })

  it('Schritte: deutsch nur aus der Du-Liste (nie die Sie-Fassung des Katalogs), englisch aus dem Katalog', () => {
    const de = wodExerciseSteps(catalog[0], '1160', 'de')
    expect(de.length).toBe(7)
    expect(de.join(' ')).not.toMatch(/\bSie\b/)
    expect(wodExerciseSteps(catalog[0], '1160', 'en')).toEqual(['Start standing.', 'Squat.'])
    // Gegenfall: Übung ohne Du-Liste zeigt deutsch lieber nichts als die Sie-Fassung
    expect(wodExerciseSteps({ instructions: ['Beginnen Sie …'] }, '4242', 'de')).toEqual([])
  })
})
