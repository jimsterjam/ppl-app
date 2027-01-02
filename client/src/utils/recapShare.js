// Rückblick teilen (Jimmy 02.01.2027): natives Share-Sheet mit Bild (Instagram & Co. erscheinen als Ziele) und Text.
// Nur auf Tipp des Nutzers. Ohne Share-Sheet (Web) oder bei einem Fehler: Text in die Zwischenablage.
// @returns {Promise<'shared'|'cancelled'|'copied'|'failed'>}
import { Share } from '@capacitor/share'
import { generateRecapShareImage } from '@/utils/recapShareImage'
import { logger } from '@/utils/logger'

async function copyText(text) {
  try {
    if (!navigator?.clipboard?.writeText) return false
    await navigator.clipboard.writeText(text)
    return true
  } catch (err) {
    logger.warn('[recapShare] Zwischenablage fehlgeschlagen', err?.message)
    return false
  }
}

export async function shareRecap({ text, title, image }) {
  let canShare = false
  try {
    canShare = Boolean((await Share.canShare())?.value)
  } catch (err) {
    logger.debug('[recapShare] canShare fehlgeschlagen', err?.message)
  }
  if (!canShare) return (await copyText(text)) ? 'copied' : 'failed'

  // Bild ist nur ein Zusatz: schlägt es fehl, wird der Text allein geteilt
  const imageUri = await generateRecapShareImage(image).catch(() => null)
  try {
    await Share.share({ title, text, ...(imageUri ? { files: [imageUri] } : {}), dialogTitle: title })
    return 'shared'
  } catch (err) {
    // Share-Sheet abgebrochen: kein Fehler
    if (/cancel/i.test(String(err?.message || ''))) return 'cancelled'
    logger.warn('[recapShare] Teilen fehlgeschlagen', err?.message)
    return (await copyText(text)) ? 'copied' : 'failed'
  }
}
