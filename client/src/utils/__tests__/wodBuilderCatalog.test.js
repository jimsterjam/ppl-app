import { describe, it, expect } from 'vitest'
import { builderExerciseById, WOD_BUILDER_EXERCISES } from '@/data/wodBuilderExercises'
import { builderEquipmentOf, catalogBuilderExercise } from '@/utils/wodBuilderCatalog'
import { loadDefaultExercises } from '@/utils/defaultExercisesLoader'
import { resolveBuilderExercise } from '../../../../server/utils/wodCustom.js'

describe('Baukasten: ganze Übungsliste', () => {
  it('Jede Übung der App-Übungsliste ist im Baukasten wählbar und der Server kennt dieselbe Übung mit gleichem Namen und gleicher Einheit', async () => {
    const list = await loadDefaultExercises()
    expect(list.length).toBeGreaterThan(500)
    const problems = []
    for (const ex of list) {
      const id = String(ex.id ?? ex._id).replace(/^ex_/, '')
      const client = builderExerciseById(id)
      const server = resolveBuilderExercise(id)
      if (!client || !server) { problems.push(`${id}: ${client ? 'Server kennt sie nicht' : 'Client kennt sie nicht'}`); continue }
      if (client.exercise !== server.name || client.unit !== server.unit) problems.push(`${id}: ${client.exercise}/${client.unit} ≠ ${server.name}/${server.unit}`)
    }
    expect(problems.slice(0, 10)).toEqual([])
  })

  it('Die 26 Übungen der fertigen Workouts behalten ihre festen Werte (Vorrang vor dem Katalog)', () => {
    for (const fixed of WOD_BUILDER_EXERCISES) expect(builderExerciseById(fixed.exerciseId)).toBe(fixed)
  })

  it('Einheit: Zeit-Übung (measureMode time) = Sekunden, sonst Wiederholungen; unbekannte ID = null', () => {
    expect(catalogBuilderExercise('3297')).toMatchObject({ exercise: 'back lever', unit: 'seconds', start: 30 })
    expect(catalogBuilderExercise('0002')).toMatchObject({ exercise: '45° side bend', unit: 'reps', start: 10, equipment: 'none' })
    expect(catalogBuilderExercise('zzz')).toBeNull()
  })

  it('Equipment: Körpergewicht = ohne, bekannte Geräte wie bei den fertigen Workouts, alles andere = weiteres Equipment', () => {
    expect(builderEquipmentOf('body weight')).toBe('none')
    expect(builderEquipmentOf('ez barbell')).toBe('barbell')
    expect(builderEquipmentOf('dumbbell, exercise ball')).toBe('dumbbell')
    expect(builderEquipmentOf('kettlebell')).toBe('kettlebell')
    expect(builderEquipmentOf('rope')).toBe('rope')
    expect(builderEquipmentOf('cable')).toBe('other')
    expect(builderEquipmentOf('body weight (with resistance band)')).toBe('other')
    expect(builderEquipmentOf('')).toBe('other')
  })
})
