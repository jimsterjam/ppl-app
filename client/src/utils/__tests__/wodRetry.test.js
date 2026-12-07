import { describe, it, expect, vi } from 'vitest'
import { installWodRetry } from '../wodRetry'

function fakeTarget() {
  const handlers = {}
  return {
    handlers,
    addEventListener: (n, f) => { handlers[n] = f },
    removeEventListener: (n) => { delete handlers[n] }
  }
}

describe('installWodRetry', () => {
  it('sendet offene Änderungen bei "online" und beim Zurückkehren in den Vordergrund', () => {
    const store = { hasPending: true, flush: vi.fn().mockResolvedValue(true) }
    const win = fakeTarget()
    const doc = { ...fakeTarget(), visibilityState: 'visible' }
    installWodRetry(store, win, doc)
    win.handlers.online()
    doc.handlers.visibilitychange()
    expect(store.flush).toHaveBeenCalledTimes(2)
  })

  it('Gegenfall: nichts offen oder App im Hintergrund -> kein Senden; Abbau entfernt die Anstöße', () => {
    const store = { hasPending: false, flush: vi.fn() }
    const win = fakeTarget()
    const doc = { ...fakeTarget(), visibilityState: 'hidden' }
    const off = installWodRetry(store, win, doc)
    win.handlers.online()
    store.hasPending = true
    doc.handlers.visibilitychange() // hidden
    expect(store.flush).not.toHaveBeenCalled()
    off()
    expect(win.handlers.online).toBeUndefined()
    expect(doc.handlers.visibilitychange).toBeUndefined()
  })

  it('ein fehlschlagendes Senden wirft nicht', async () => {
    const store = { hasPending: true, flush: vi.fn().mockRejectedValue(new Error('x')) }
    const win = fakeTarget()
    installWodRetry(store, win, { ...fakeTarget(), visibilityState: 'visible' })
    expect(() => win.handlers.online()).not.toThrow()
    await Promise.resolve()
  })
})
