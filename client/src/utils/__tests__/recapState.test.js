import { describe, it, expect } from 'vitest'
import { buildSlides, chartPoints, markDone, markOffered, offerTarget, overlayAllowed, parseRecapState, pendingTarget, serializeRecapState } from '../recapState'

const recap = (months, extra = {}) => ({ months, improvement: null, positive: false, ...extra })

describe('Rückblick-Zustand je Konto', () => {
  it('liest nur bekannte Zeitpunkte und Werte; kaputte Daten ergeben leeren Zustand', () => {
    expect(parseRecapState('{"3":"pending","6":"done","9":"done","12":"hack"}')).toEqual({ 3: 'pending', 6: 'done' })
    expect(parseRecapState('kein json')).toEqual({})
    expect(parseRecapState(null)).toEqual({})
    expect(parseRecapState(serializeRecapState({ 3: 'done', 12: 'pending', 5: 'pending' }))).toEqual({ 3: 'done', 12: 'pending' })
  })

  it('Overlay: der neueste noch nie angebotene Rückblick', () => {
    const list = [recap(3), recap(6)]
    expect(offerTarget(list, {}).months).toBe(6)
    expect(offerTarget(list, { 6: 'pending' }).months).toBe(3)
    expect(offerTarget(list, { 3: 'done', 6: 'pending' })).toBe(null)
    expect(offerTarget([], {})).toBe(null)
  })

  it('Gegenannahme: ein schon angebotener Rückblick wird nicht nochmal von selbst angeboten (auch nicht bei "pending")', () => {
    expect(offerTarget([recap(3)], { 3: 'pending' })).toBe(null)
    expect(offerTarget([recap(3)], { 3: 'done' })).toBe(null)
  })

  it('"!": nur für Rückblicke mit Zustand pending, der neueste zuerst', () => {
    expect(pendingTarget([recap(3), recap(6)], { 3: 'pending', 6: 'pending' }).months).toBe(6)
    expect(pendingTarget([recap(3)], { 3: 'done' })).toBe(null)
    expect(pendingTarget([recap(3)], {})).toBe(null)
  })

  it('angeboten: wird pending, ältere noch nie angebotene gelten als erledigt (kein zweiter Hinweis)', () => {
    const state = markOffered({}, [recap(3), recap(6)], 6)
    expect(state).toEqual({ 3: 'done', 6: 'pending' })
    expect(pendingTarget([recap(3), recap(6)], state).months).toBe(6)
  })

  it('Gegenannahme: ein angesehener Rückblick wird durch erneutes Anbieten nicht wieder pending', () => {
    expect(markOffered({ 3: 'done' }, [recap(3)], 3)).toEqual({ 3: 'done' })
    expect(markOffered({ 3: 'pending', 6: 'pending' }, [recap(3), recap(6)], 6)).toEqual({ 3: 'pending', 6: 'pending' })
  })

  it('angesehen: kein "!" mehr', () => {
    expect(markDone({ 3: 'pending' }, 3)).toEqual({ 3: 'done' })
  })
})

describe('Overlay darf nur erscheinen, wenn alles passt', () => {
  const ok = { premium: true, loaded: true, whatsNewOpen: false, hasDraft: false, onDashboard: true }
  it('alles erfüllt: ja', () => expect(overlayAllowed(ok)).toBe(true))
  it.each([
    ['ohne Pro', { premium: false }],
    ['Liste noch nicht geladen', { loaded: false }],
    ['Neuerungen-Seite offen', { whatsNewOpen: true }],
    ['laufendes Workout', { hasDraft: true }],
    ['nicht auf dem Dashboard', { onDashboard: false }]
  ])('Gegenannahme: %s = nein', (_, override) => expect(overlayAllowed({ ...ok, ...override })).toBe(false))
})

describe('Folien', () => {
  it('Start, Workouts, (Verbesserung), Abschluss: ohne Verbesserung entfällt die Folie', () => {
    expect(buildSlides(recap(3))).toEqual(['start', 'workouts', 'closing'])
    expect(buildSlides(recap(3, { improvement: { name: 'Bench Press' }, positive: true }))).toEqual(['start', 'workouts', 'improvement', 'closing'])
    expect(buildSlides(null)).toEqual([])
  })

  it('Kurve: Punkte je Woche in die Fläche; gleichbleibend = Linie in der Mitte; zu wenig Punkte = nichts', () => {
    const rising = chartPoints([{ week: 0, kg: 60 }, { week: 6, kg: 65 }, { week: 12, kg: 70 }]).split(' ')
    expect(rising).toHaveLength(3)
    const ys = rising.map((p) => Number(p.split(',')[1]))
    expect(ys[0]).toBeGreaterThan(ys[2])
    expect(chartPoints([{ week: 0, kg: 60 }, { week: 5, kg: 60 }])).toBe('6,40 294,40')
    expect(chartPoints([{ week: 0, kg: 60 }])).toBe('')
    expect(chartPoints(undefined)).toBe('')
  })
})
