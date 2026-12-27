// @vitest-environment happy-dom
// Umordnen im Workout per Griff (Absprache Jimmy 21.12.): Verdrahtung von useWorkoutExerciseOrdering + useDragReorder
// mit einer kleinen Host-Komponente (WorkoutDetailView ist zu groß zum Mounten). happy-dom rechnet kein Layout: jede
// Zeile bekommt ein festes Rechteck (100 px hoch) samt gesetztem translateY, wie im Browser.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { useWorkoutExerciseOrdering } from '@/composables/useWorkoutExerciseOrdering'
import { moveParallelLists } from '@/utils/exerciseNoteSync'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const Host = defineComponent({
  props: { names: { type: Array, required: true }, notes: { type: Array, required: true } },
  setup(props) {
    const workout = ref({ exercises: props.names.map((name) => ({ name })) })
    const { isReordering, exListRef, toggleReorder, drag } = useWorkoutExerciseOrdering(workout, { onMove: (from, to) => moveParallelLists([props.notes], from, to) })
    return { workout, isReordering, exListRef, toggleReorder, drag }
  },
  template: `<div ref="exListRef">
    <button data-testid="toggle" @click="toggleReorder">Modus</button>
    <div v-for="(ex, i) in workout.exercises" :key="ex.name" class="ex-item" :data-drag-index="isReordering ? i : null"
      :style="isReordering && drag.draggingIndex.value === i ? { transform: 'translateY(' + drag.offsetY.value + 'px)' } : null">
      <button v-if="isReordering" class="handle" :data-drag-handle="i"
        @pointerdown="drag.onPointerDown($event, i)" @pointermove="drag.onPointerMove" @pointerup="drag.onPointerUp"
        @pointercancel="drag.onPointerCancel" @lostpointercapture="drag.onPointerCancel"
        @keydown="drag.onKeydown($event, i, workout.exercises.length)">≡</button>
      <span class="name">{{ ex.name }}</span>
    </div></div>`
})

describe('Workout: Reihenfolge per Griff', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      const i = this.dataset?.dragIndex
      const shift = Number(/translateY\((-?[\d.]+)px\)/.exec(this.style?.transform || '')?.[1] || 0)
      const top = i === undefined ? 0 : Number(i) * 100 + shift
      return { top, bottom: top + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: top, toJSON() {} }
    })
  })
  afterEach(() => vi.restoreAllMocks())

  async function open() {
    const notes = ['Knie vorsichtig', '', 'Rücken gerade']
    const w = mount(Host, { props: { names: ['Squat', 'Bench', 'Row'], notes } })
    await w.find('[data-testid="toggle"]').trigger('click')
    return { w, notes }
  }
  const names = (w) => w.findAll('.name').map((n) => n.text())
  async function dragTo(w, from, y, end = 'pointerup') {
    const g = w.findAll('.handle')[from]
    await g.trigger('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientY: from * 100 + 50 })
    await g.trigger('pointermove', { pointerId: 1, pointerType: 'touch', clientY: from * 100 + 50 + (y - from * 100 - 50) / 2 })
    await flushPromises()
    await g.trigger('pointermove', { pointerId: 1, pointerType: 'touch', clientY: y })
    await g.trigger(end, { pointerId: 1, pointerType: 'touch', clientY: y })
    await flushPromises()
  }

  it('Ziehen nach unten auf eine mittlere Stelle: Übung UND Notiz wandern zusammen', async () => {
    const { w, notes } = await open()
    await dragTo(w, 0, 150)
    expect(names(w)).toEqual(['Bench', 'Squat', 'Row'])
    expect(notes).toEqual(['', 'Knie vorsichtig', 'Rücken gerade'])
  })

  it('Ziehen nach oben an den Anfang der Liste, danach Abbruch', async () => {
    const { w, notes } = await open()
    await dragTo(w, 2, -30)
    expect(names(w)).toEqual(['Row', 'Squat', 'Bench'])
    expect(notes).toEqual(['Rücken gerade', 'Knie vorsichtig', ''])
    await dragTo(w, 0, 250, 'pointercancel')
    expect(names(w)).toEqual(['Row', 'Squat', 'Bench'])
  })

  it('Tastatur: Pfeil runter am Griff verschiebt um eine Stelle (mit Notiz)', async () => {
    const { w, notes } = await open()
    await w.findAll('.handle')[0].trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(names(w)).toEqual(['Bench', 'Squat', 'Row'])
    expect(notes).toEqual(['', 'Knie vorsichtig', 'Rücken gerade'])
  })

  it('Gegenfall: ohne Umordnen-Modus gibt es keine Griffe und nichts lässt sich verschieben', async () => {
    const notes = ['a', 'b', 'c']
    const w = mount(Host, { props: { names: ['Squat', 'Bench', 'Row'], notes } })
    expect(w.findAll('.handle')).toHaveLength(0)
    expect(w.findAll('[data-drag-index]')).toHaveLength(0)
    w.vm.drag.onKeydown({ key: 'ArrowDown', preventDefault() {} }, 0, 3)
    await flushPromises()
    expect(names(w)).toEqual(['Squat', 'Bench', 'Row'])
    expect(notes).toEqual(['a', 'b', 'c'])
  })
  it('Modus beenden während eines Zugs setzt den Zug zurück', async () => {
    const { w } = await open()
    const handle = w.findAll('.handle')[1]
    await handle.trigger('pointerdown', { pointerId: 1, clientY: 150, button: 0, isPrimary: true })
    expect(w.vm.drag.draggingIndex.value).toBe(1)
    await w.find('[data-testid="toggle"]').trigger('click')
    expect(w.vm.drag.draggingIndex.value).toBe(null)
  })

  // Die Tests oben mounten nur einen Host. Diese Prüfung hält die echten Vorlagen fest: Fehlt ein Attribut,
  // das Code oder Ziehen abfragt, fällt es hier auf (Fund Self-Review PR 270: data-ex-index war weggefallen).
  it('echte Vorlagen tragen die Attribute, die abgefragt werden', () => {
    const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
    const detail = read('../../views/WorkoutDetailView.vue')
    expect(detail).toContain(':data-ex-index="i"')
    expect(detail).toContain(':data-drag-index="isReordering ? i : null"')
    expect(detail).toContain('data-drag-handle')
    const builder = read('../WorkoutBuilder.vue')
    expect(builder).toContain(':data-drag-handle="index"')
    expect(builder).toContain(':data-drag-index="index"')
  })
})
