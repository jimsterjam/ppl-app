import { describe, it, expect, vi, beforeEach } from 'vitest'

const share = vi.hoisted(() => ({ canShare: vi.fn(), share: vi.fn() }))
const image = vi.hoisted(() => ({ generateRecapShareImage: vi.fn() }))
vi.mock('@capacitor/share', () => ({ Share: share }))
vi.mock('@/utils/recapShareImage', () => image)

import { shareRecap } from '../recapShare'

const args = { text: 'Text', title: 'Titel', image: { title: '3 Monate' } }
beforeEach(() => {
  share.canShare.mockReset().mockResolvedValue({ value: true })
  share.share.mockReset().mockResolvedValue({})
  image.generateRecapShareImage.mockReset().mockResolvedValue('file:///x.png')
  Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue() }, configurable: true })
})

describe('Rückblick teilen', () => {
  it('teilt Text und Bild über das Share-Sheet', async () => {
    expect(await shareRecap(args)).toBe('shared')
    expect(share.share).toHaveBeenCalledWith(expect.objectContaining({ text: 'Text', files: ['file:///x.png'] }))
  })
  it('Gegenannahme: Bild fehlgeschlagen = nur Text, kein Fehler', async () => {
    image.generateRecapShareImage.mockResolvedValue(null)
    expect(await shareRecap(args)).toBe('shared')
    expect(share.share.mock.calls[0][0].files).toBeUndefined()
  })
  it('Gegenannahme: Abbruch im Share-Sheet ist kein Fehler und kopiert nichts', async () => {
    share.share.mockRejectedValue(new Error('Share canceled'))
    expect(await shareRecap(args)).toBe('cancelled')
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled()
  })
  it('kein Share-Sheet (Web): Text in die Zwischenablage, Bild wird nicht erzeugt', async () => {
    share.canShare.mockResolvedValue({ value: false })
    expect(await shareRecap(args)).toBe('copied')
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Text')
    expect(image.generateRecapShareImage).not.toHaveBeenCalled()
  })
  it('anderer Fehler im Share-Sheet: Zwischenablage als Ersatz; ohne beides failed', async () => {
    share.share.mockRejectedValue(new Error('kaputt'))
    expect(await shareRecap(args)).toBe('copied')
    navigator.clipboard.writeText.mockRejectedValue(new Error('nein'))
    expect(await shareRecap(args)).toBe('failed')
  })
})
