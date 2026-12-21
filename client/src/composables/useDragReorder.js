// Zeilen per Griff umsortieren (Baukasten "Eigenes Workout", Absprache Jimmy 21.12.): Maus, Finger und Stift über
// Pointer Events, ohne Paket. Gezogen wird nur am Griff (touch-action: none am Griff), die Zeile selbst scrollt normal.
// Die Zielzeile wird aus den Rechtecken der Zeilen (data-drag-index) bestimmt, nicht per elementFromPoint, damit die
// gezogene Zeile selbst nicht im Weg ist. Umsortiert wird beim Loslassen (onMove(von, nach)).
// Tastatur/Screenreader: Pfeil hoch/runter am Griff verschiebt um eine Stelle (der Fokus bleibt am Griff).
import { nextTick, ref } from 'vue'

/**
 * @param {{ listRef: import('vue').Ref<HTMLElement|null>, onMove: (from: number, to: number) => void }} options
 */
export function useDragReorder({ listRef, onMove }) {
  const draggingIndex = ref(null)
  const dropIndex = ref(null)
  const offsetY = ref(0)
  let pointerId = null
  let startY = 0

  function rowRects() {
    const root = listRef.value
    if (!root) return []
    return [...root.querySelectorAll('[data-drag-index]')].map((el) => ({ index: Number(el.dataset.dragIndex), rect: el.getBoundingClientRect() }))
  }

  function targetAt(clientY) {
    const rects = rowRects()
    if (!rects.length) return null
    if (clientY <= rects[0].rect.top) return rects[0].index
    const last = rects[rects.length - 1]
    if (clientY >= last.rect.bottom) return last.index
    const hit = rects.find((r) => clientY >= r.rect.top && clientY <= r.rect.bottom)
    return hit ? hit.index : dropIndex.value
  }

  function reset() {
    draggingIndex.value = null
    dropIndex.value = null
    offsetY.value = 0
    pointerId = null
  }

  function onPointerDown(event, index) {
    if (draggingIndex.value !== null) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    pointerId = event.pointerId
    startY = event.clientY
    draggingIndex.value = index
    dropIndex.value = index
    offsetY.value = 0
    try { event.currentTarget?.setPointerCapture?.(event.pointerId) } catch { /* ältere WebViews */ }
    event.preventDefault()
  }

  function onPointerMove(event) {
    if (draggingIndex.value === null || event.pointerId !== pointerId) return
    event.preventDefault()
    offsetY.value = event.clientY - startY
    const target = targetAt(event.clientY)
    if (target !== null) dropIndex.value = target
  }

  function onPointerUp(event) {
    if (draggingIndex.value === null || event.pointerId !== pointerId) return
    const from = draggingIndex.value
    const to = dropIndex.value
    reset()
    if (to !== null && to !== from) onMove(from, to)
  }

  function onPointerCancel(event) {
    if (event.pointerId !== pointerId) return
    reset()
  }

  async function onKeydown(event, index, count) {
    const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!delta) return
    event.preventDefault()
    const to = index + delta
    if (to < 0 || to >= count) return
    const root = listRef.value
    onMove(index, to)
    await nextTick()
    root?.querySelector(`[data-drag-handle="${to}"]`)?.focus()
  }

  return { draggingIndex, dropIndex, offsetY, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeydown }
}
