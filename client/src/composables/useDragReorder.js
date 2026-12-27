// Zeilen per Griff umsortieren (Baukasten "Eigenes Workout", Absprache Jimmy 21.12.): Maus, Finger und Stift über
// Pointer Events, ohne Paket. Gezogen wird nur am Griff (touch-action: none am Griff), die Zeile selbst scrollt normal.
// Die Zielzeile wird aus den Rechtecken der Zeilen (data-drag-index) bestimmt, nicht per elementFromPoint, damit die
// gezogene Zeile selbst nicht im Weg ist. Umsortiert wird beim Loslassen (onMove(von, nach)).
// Tastatur/Screenreader: Pfeil hoch/runter am Griff verschiebt um eine Stelle (der Fokus bleibt am Griff).
import { nextTick, onBeforeUnmount, ref } from 'vue'

/**
 * @param {{ listRef: import('vue').Ref<HTMLElement|null>, onMove: (from: number, to: number) => void }} options
 */
export function useDragReorder({ listRef, onMove }) {
  const draggingIndex = ref(null)
  const dropIndex = ref(null)
  const offsetY = ref(0)
  let pointerId = null
  let startY = 0
  // Rechtecke der Zeilen VOR dem Ziehen (die gezogene Zeile wird per transform verschoben und läge sonst immer unter dem Finger)
  let startRects = []
  let startScroll = 0

  const scrollY = () => (typeof window === 'undefined' ? 0 : window.scrollY || 0)
  const EDGE_PX = 90
  const EDGE_STEP = 14

  function rowRects() {
    const root = listRef.value
    if (!root) return []
    return [...root.querySelectorAll('[data-drag-index]')].map((el) => ({ index: Number(el.dataset.dragIndex), rect: el.getBoundingClientRect() }))
  }

  function targetAt(clientY) {
    // Ist die Seite beim Ziehen gescrollt, sind die gemerkten Rechtecke um den Scroll-Weg verschoben
    const shift = scrollY() - startScroll
    const rects = startRects.map((r) => ({ index: r.index, rect: { top: r.rect.top - shift, bottom: r.rect.bottom - shift } }))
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
    startRects = []
  }
  onBeforeUnmount(reset)

  function onPointerDown(event, index) {
    if (draggingIndex.value !== null) reset() // ein hängender alter Zug blockiert nie einen neuen
    if (event.pointerType === 'mouse' && event.button !== 0) return
    pointerId = event.pointerId
    startY = event.clientY
    startRects = rowRects()
    startScroll = scrollY()
    draggingIndex.value = index
    dropIndex.value = index
    offsetY.value = 0
    try { event.currentTarget?.setPointerCapture?.(event.pointerId) } catch { /* ältere WebViews */ }
    event.preventDefault()
  }

  function onPointerMove(event) {
    if (draggingIndex.value === null || event.pointerId !== pointerId) return
    event.preventDefault()
    // Am oberen/unteren Rand der Seite mitscrollen (der Griff sperrt das normale Scrollen mit touch-action: none)
    if (typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
      if (event.clientY < EDGE_PX) window.scrollBy(0, -EDGE_STEP)
      else if (event.clientY > window.innerHeight - EDGE_PX) window.scrollBy(0, EDGE_STEP)
    }
    offsetY.value = event.clientY - startY + (scrollY() - startScroll)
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

  // Auch bei verlorener Erfassung (Fenster geht auf, App im Hintergrund): Zug abbrechen statt hängen zu bleiben
  function onPointerCancel(event) {
    if (pointerId === null || event.pointerId !== pointerId) return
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

  return { draggingIndex, dropIndex, offsetY, reset, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeydown }
}
