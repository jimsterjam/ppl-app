import { describe, it, expect } from 'vitest'
import { buildWorkoutBuilderRoute, readWorkoutBuilderRouteState } from '../workoutBuilderFlow.js'

describe('Builder-Route: Deload-Favorit', () => {
  it('Deload wird nur bei echtem true in die Route geschrieben und gelesen', () => {
    expect(buildWorkoutBuilderRoute('push', { deload: true }).query.deload).toBe('1')
    for (const value of [false, undefined, 'true', 1, null]) {
      expect(buildWorkoutBuilderRoute('push', { deload: value }).query.deload).toBeUndefined()
    }
    expect(readWorkoutBuilderRouteState({ type: 'push', deload: '1' }).deload).toBe(true)
    for (const value of [undefined, '0', 'true', '', 'deload']) {
      expect(readWorkoutBuilderRouteState({ type: 'push', deload: value }).deload).toBe(false)
    }
  })
})
