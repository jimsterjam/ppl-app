// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ExerciseDemo from '../ExerciseDemo.vue'
import { EXERCISE_DEMOS } from '@/utils/exerciseDemo/demos'
import { buildFrame, layout } from '@/utils/exerciseDemo/engine'

const plank = EXERCISE_DEMOS.find((d) => d.id === '9019')
const tuck = EXERCISE_DEMOS.find((d) => d.id === '9013')
const hang = EXERCISE_DEMOS.find((d) => d.id === '9022')
const clean = EXERCISE_DEMOS.find((d) => d.id === '9009')

let rafCallbacks
let nextRafId
let cancelSpy

let motionListeners = []
let motionState = { on: false }

function setReducedMotion(on) {
  motionState = { on }
  motionListeners = []
  const query = {
    get matches() { return motionState.on },
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (type, fn) => { if (type === 'change') motionListeners.push(fn) },
    removeEventListener: (type, fn) => { motionListeners = motionListeners.filter((f) => f !== fn) }
  }
  vi.stubGlobal('matchMedia', () => query)
  window.matchMedia = globalThis.matchMedia
}

// iOS-Einstellung "Bewegung reduzieren" bei offener Demo umstellen
async function switchReducedMotion(on) {
  motionState.on = on
  motionListeners.forEach((fn) => fn())
  await nextTick()
}

// Zeit von Hand vorrücken: ruft den zuletzt registrierten Rückruf mit der gewünschten Zeit auf
async function advanceTo(ms) {
  const entries = [...rafCallbacks.entries()]
  rafCallbacks.clear()
  for (const [, cb] of entries) cb(ms)
  await nextTick()
}

beforeEach(() => {
  rafCallbacks = new Map()
  nextRafId = 1
  cancelSpy = vi.fn((id) => rafCallbacks.delete(id))
  vi.stubGlobal('requestAnimationFrame', (cb) => { const id = nextRafId++; rafCallbacks.set(id, cb); return id })
  vi.stubGlobal('cancelAnimationFrame', cancelSpy)
  window.requestAnimationFrame = globalThis.requestAnimationFrame
  window.cancelAnimationFrame = globalThis.cancelAnimationFrame
  setReducedMotion(false)
})
afterEach(() => { vi.unstubAllGlobals() })

describe('ExerciseDemo', () => {
  it('zeichnet eine Grafik mit Übungsnamen als zugänglichem Namen', () => {
    const w = mount(ExerciseDemo, { props: { demo: plank, title: 'plank' } })
    const svg = w.find('svg')
    expect(svg.exists()).toBe(true)
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toBe('plank')
    expect(w.findAll('line.limb').length).toBeGreaterThanOrEqual(10) // 5 hintere + 6 vordere Segmente
    expect(w.find('circle.head').exists()).toBe(true)
    // Hinweistext kommt vom umgebenden Dialog, nicht von der Komponente
    expect(w.text()).toBe('')
  })

  it('statische Übung: keine Animation, Leuchten dauerhaft', async () => {
    const w = mount(ExerciseDemo, { props: { demo: plank, title: 'plank' } })
    await nextTick()
    expect(rafCallbacks.size).toBe(0)
    expect(w.find('.ed-halo').classes()).toContain('on')
  })

  it('animierte Übung: bewegt sich, Leuchten nur in der Haltephase', async () => {
    const w = mount(ExerciseDemo, { props: { demo: tuck, title: 'tuck planche' } })
    expect(rafCallbacks.size).toBe(1)
    await advanceTo(1000)                    // Beginn (Zeit 0), Start ruht
    const startLine = w.findAll('line.limb:not(.far)')[1].attributes('x2') // Hüfte -> Knie
    expect(w.find('.ed-halo').classes()).not.toContain('on')
    await advanceTo(1000 + 1000 + 1500 + 1000) // mitten in der Haltephase (1,0 + 1,5 + 1,0 s)
    expect(w.find('.ed-halo').classes()).toContain('on')
    const holdLine = w.findAll('line.limb:not(.far)')[1].attributes('x2')
    expect(holdLine).not.toBe(startLine)      // Figur hat sich bewegt
    await advanceTo(1000 + 5600)              // Rückweg (5,3..6,6 s): nicht mehr halten
    expect(w.find('.ed-halo').classes()).not.toContain('on')
  })

  it('läuft weiter (nächstes Bild angefordert), solange die Komponente da ist', async () => {
    mount(ExerciseDemo, { props: { demo: hang, title: 'dead hang' } })
    await advanceTo(0)
    expect(rafCallbacks.size).toBe(1)
    await advanceTo(16)
    expect(rafCallbacks.size).toBe(1)
  })

  it('beim Entfernen wird die Animation gestoppt', async () => {
    const w = mount(ExerciseDemo, { props: { demo: tuck, title: 'tuck planche' } })
    await advanceTo(0)
    w.unmount()
    expect(cancelSpy).toHaveBeenCalled()
    expect(rafCallbacks.size).toBe(0)
  })

  it('Gegenprobe: "Bewegung reduzieren" zeigt nur das Ruhebild der Haltung, keine Animation', async () => {
    setReducedMotion(true)
    const w = mount(ExerciseDemo, { props: { demo: tuck, title: 'tuck planche' } })
    await nextTick()
    expect(rafCallbacks.size).toBe(0)
    expect(w.find('.ed-halo').classes()).toContain('on')
    const x = w.findAll('line.limb:not(.far)')[1].attributes('x2')
    await advanceTo(5000)
    expect(w.findAll('line.limb:not(.far)')[1].attributes('x2')).toBe(x)
  })

  it('erstes Bild einer animierten Übung ist der Start, nicht die Endhaltung (kein Sprung beim Öffnen)', () => {
    const w = mount(ExerciseDemo, { props: { demo: tuck, title: 'tuck planche' } })
    expect(w.find('.ed-halo').classes()).not.toContain('on')
  })

  it('Review 28.11.: "Bewegung reduzieren" bei offener Demo einschalten stoppt die Animation sofort, ausschalten startet sie', async () => {
    const w = mount(ExerciseDemo, { props: { demo: tuck, title: 'tuck planche' } })
    expect(rafCallbacks.size).toBe(1)
    await switchReducedMotion(true)
    expect(rafCallbacks.size).toBe(0)
    expect(w.find('.ed-halo').classes()).toContain('on') // Ruhebild
    await switchReducedMotion(false)
    expect(rafCallbacks.size).toBe(1)
    expect(w.find('.ed-halo').classes()).not.toContain('on') // wieder am Anfang des Ablaufs
  })

  it('beim Entfernen wird auch die Beobachtung der Einstellung beendet', () => {
    const w = mount(ExerciseDemo, { props: { demo: tuck, title: 'tuck planche' } })
    expect(motionListeners.length).toBe(1)
    w.unmount()
    expect(motionListeners.length).toBe(0)
  })

  it('Standbild (still): keine Animation, Endhaltung, dekorativ, ohne unsichtbare Teile', async () => {
    const w = mount(ExerciseDemo, { props: { demo: hang, title: 'dead hang', still: true } })
    await nextTick()
    expect(rafCallbacks.size).toBe(0)
    const svg = w.find('svg')
    expect(svg.classes()).toContain('is-still')
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.attributes('role')).toBeUndefined()
    expect(svg.attributes('aria-label')).toBeUndefined()
    const vb = svg.attributes('viewBox').split(' ').map(Number)
    expect(vb[2]).toBe(vb[3])
    // nichts, was CSS verstecken müsste: kein Leuchten, keine Gelenkpunkte, keine Kiste/Wand
    for (const sel of ['.ed-halo', '.joint', '.box', '.wall']) expect(w.find(sel).exists(), sel).toBe(false)
    // gezeichnet wird genau die Endhaltung (t = 1), nicht der Anfang
    const expected = buildFrame(hang, layout(hang), 1, false)
    const first = w.findAll('line.limb:not(.far)')[0].attributes()
    expect(Number(first.x1)).toBeCloseTo(expected.near[0].x1, 5)
    expect(Number(first.y2)).toBeCloseTo(expected.near[0].y2, 5)
    const start = buildFrame(hang, layout(hang), 0, false)
    expect(Math.abs(expected.near[1].x2 - start.near[1].x2)).toBeGreaterThan(1) // Anfang und Ende unterscheiden sich
    const knee = w.findAll('line.limb:not(.far)')[1].attributes()
    expect(Number(knee.x2)).toBeCloseTo(expected.near[1].x2, 5)
  })

  it('Gegenprobe: ohne still bleibt der volle Zeichenbereich und die Animation läuft', async () => {
    const w = mount(ExerciseDemo, { props: { demo: tuck, title: 'tuck planche' } })
    expect(w.find('svg').classes()).not.toContain('is-still')
    expect(w.find('svg').attributes('viewBox')).toMatch(/^0 0 320 \d+$/)
    expect(rafCallbacks.size).toBe(1)
  })

  it('Standbild: nur die Hantelscheibe als Szenenteil; Stangenenden und Kiste entfallen (Gegenprobe Hang ohne Scheibe)', () => {
    const c = mount(ExerciseDemo, { props: { demo: clean, title: 'clean', still: true } })
    expect(c.findAll('circle.plate').length).toBe(1)
    expect(c.find('circle.plate-hub').exists()).toBe(true)
    const h = mount(ExerciseDemo, { props: { demo: hang, title: 'dead hang', still: true } })
    for (const sel of ['circle.plate', 'circle.bar-end', 'rect.box']) expect(h.find(sel).exists(), sel).toBe(false)
    // nicht im Standbild: laufend sind Stangenende und Kiste dabei
    const live = mount(ExerciseDemo, { props: { demo: hang, title: 'dead hang' } })
    expect(live.find('circle.bar-end').exists()).toBe(true)
    expect(live.find('rect.box').exists()).toBe(true)
  })

  it('Review: Standbild und "Bewegung reduzieren" zeigen beim Clean den Fang (restT), nicht den Start, ohne Leuchten', async () => {
    setReducedMotion(true)
    const w = mount(ExerciseDemo, { props: { demo: clean, title: 'clean' } })
    await nextTick()
    expect(rafCallbacks.size).toBe(0)
    expect(w.find('.ed-halo').classes()).not.toContain('on')
    const lay = layout(clean)
    const catchFrame = buildFrame(clean, lay, 6 / 10, false)
    const startFrame = buildFrame(clean, lay, 0, false)
    const plate = w.find('circle.plate')
    expect(Number(plate.attributes('cy'))).toBeCloseTo(catchFrame.scene.circles.find((c) => c.cls === 'plate').cy, 3)
    expect(Math.abs(catchFrame.scene.circles.find((c) => c.cls === 'plate').cy - startFrame.scene.circles.find((c) => c.cls === 'plate').cy)).toBeGreaterThan(30)
    const s = mount(ExerciseDemo, { props: { demo: clean, title: 'clean', still: true } })
    expect(Number(s.find('circle.plate').attributes('cy'))).toBeCloseTo(catchFrame.scene.circles.find((c) => c.cls === 'plate').cy, 3)
  })

  it('Wechsel der Demo startet neu und zeigt die neue Übung', async () => {
    const w = mount(ExerciseDemo, { props: { demo: plank, title: 'plank' } })
    expect(w.find('.box').exists()).toBe(false)
    await w.setProps({ demo: hang, title: 'dead hang' })
    await nextTick()
    expect(w.find('.box').exists()).toBe(true) // Kiste nur beim Dead Hang
    expect(rafCallbacks.size).toBe(1)
  })
})
