// Rendert den Rückblick als teilbares Bild (Canvas -> PNG) für das native Share-Sheet (Jimmy 02.01.2027, wie beim
// KI-Feedback: utils/feedbackShareImage.js). Das Bild enthält nur Zahlen und den Übungsnamen aus dem Rückblick, keinen
// Namen und keine Konto-Daten. Bewusst ohne das "fbe"-Zeichen: es hat feste Buchstabenabstände an drei Stellen der App
// (CLAUDE.md), ein Canvas-Nachbau wäre eine vierte. Die Marke steht als Text "Form Beats Ego".
//
// Reine Rendering-Funktion ohne i18n: alle Texte kommen fertig vom Aufrufer. Wirft nie: jeder Fehler führt zu null,
// der Aufrufer teilt dann nur den Text.
import { logger } from '@/utils/logger'

const W = 1080
const H = 1920
const COLORS = { bg: '#111214', panel: '#0c0d10', fg: '#ffffff', muted: '#c7cde3', accent: '#d7ff1f' }
const DISPLAY = "'FBE Display', 'Inter', sans-serif"
const THUMB_PATHS = ['M7 10v11H3V10z', 'M7 10l4-8a2.5 2.5 0 0 1 2.5 2.5V8H20a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 18.7 20H7']

async function ensureFont() {
  try {
    if (typeof document === 'undefined' || !document.fonts?.load) return
    await Promise.race([
      document.fonts.load("900 100px 'FBE Display'"),
      new Promise((resolve) => setTimeout(resolve, 2000))
    ])
  } catch (err) {
    logger.debug('[recapShareImage] Schrift nicht geladen, Ersatz', err?.message)
  }
}

function wrap(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && current) { lines.push(current); current = word } else current = test
  }
  if (current) lines.push(current)
  return lines
}

/** Schrift so verkleinern, dass der Text in die Breite passt (lange Übungsnamen). */
function fit(ctx, text, maxWidth, start, weight = 900) {
  let size = start
  ctx.font = `${weight} ${size}px ${DISPLAY}`
  while (size > 40 && ctx.measureText(text).width > maxWidth) { size -= 4; ctx.font = `${weight} ${size}px ${DISPLAY}` }
  return size
}

/**
 * @param {object} texts - fertige Texte: title ("3 Monate"), workouts (Zahl), workoutsLabel, activeLine, footer,
 *   optional gain: { name, line } (nur bei echter Steigerung; dann mit Daumen hoch)
 * @returns {Promise<string|null>} file://-URI des PNGs oder null
 */
export async function generateRecapShareImage(texts) {
  try {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    await ensureFont()

    const gradient = ctx.createLinearGradient(0, 0, 0, H)
    gradient.addColorStop(0, COLORS.bg)
    gradient.addColorStop(1, COLORS.panel)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, W, H)
    ctx.textBaseline = 'alphabetic'
    const x = 90
    const maxWidth = W - x * 2

    // Titel "3 MONATE."
    const title = String(texts.title || '').toUpperCase()
    const titleSize = fit(ctx, title, maxWidth - 60, 190)
    ctx.fillStyle = COLORS.fg
    ctx.fillText(title, x, 300)
    const dotX = x + ctx.measureText(title).width
    ctx.fillStyle = COLORS.accent
    ctx.fillText('.', dotX, 300)

    // Große Zahl (Workouts)
    ctx.fillStyle = COLORS.accent
    ctx.font = `900 420px ${DISPLAY}`
    ctx.fillText(String(texts.workouts ?? ''), x - 10, 780)
    ctx.fillStyle = COLORS.fg
    ctx.font = `800 64px ${DISPLAY}`
    ctx.fillText(String(texts.workoutsLabel || ''), x, 880)
    ctx.fillStyle = COLORS.muted
    ctx.font = `500 44px ${DISPLAY}`
    let y = 960
    for (const line of wrap(ctx, texts.activeLine, maxWidth).slice(0, 2)) { ctx.fillText(line, x, y); y += 60 }

    // Steigerung mit Daumen hoch (nur bei echter Steigerung)
    if (texts.gain) {
      y = Math.max(y + 90, 1130)
      ctx.save()
      ctx.translate(x, y - 20)
      ctx.scale(6, 6)
      ctx.strokeStyle = COLORS.accent
      ctx.lineWidth = 1.8
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (const d of THUMB_PATHS) ctx.stroke(new Path2D(d))
      ctx.restore()
      // Übungsname: bis zu drei Zeilen (lange Namen wie „Barbell Seated Behind Head Military Press“)
      ctx.fillStyle = COLORS.fg
      ctx.font = `900 76px ${DISPLAY}`
      const nameLines = wrap(ctx, String(texts.gain.name || '').toUpperCase(), maxWidth).slice(0, 3)
      let ny = y + 215
      for (const line of nameLines) { ctx.fillText(line, x, ny); ny += 88 }
      ctx.fillStyle = COLORS.accent
      ctx.font = `800 64px ${DISPLAY}`
      ctx.fillText(String(texts.gain.line || ''), x, ny + 10)
    }

    // Footer
    ctx.fillStyle = COLORS.muted
    ctx.font = `700 40px ${DISPLAY}`
    ctx.fillText(String(texts.footer || ''), x, H - 110)

    const base64 = canvas.toDataURL('image/png').split(',')[1]
    if (!base64) return null
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const fileName = `recap-share-${Date.now()}.png`
    await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache, recursive: true })
    const { uri } = await Filesystem.getUri({ path: fileName, directory: Directory.Cache })
    return uri || null
  } catch (err) {
    logger.warn('[recapShareImage] Erzeugung fehlgeschlagen', err?.message || err)
    return null
  }
}
