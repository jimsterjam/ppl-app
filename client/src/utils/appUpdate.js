// Update-Hinweis (Jimmy 29.12.): reine Regeln, ob und wie die App auf eine neue Version hinweist.
// Version-Vergleich = server/utils/appUpdate.js (per Test abgeglichen).

export const UPDATE_DISMISS_PREF = 'update-hint-dismissed'
/** „Später“ gilt für diese Store-Version so lange; danach (oder bei einer neueren Version) fragt die App wieder. */
export const UPDATE_REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000
export const APP_STORE_URL = 'itms-apps://apps.apple.com/app/id6808702632'

export function parseVersion(value) {
  const text = String(value ?? '').trim()
  if (!/^\d{1,4}(\.\d{1,4}){0,2}$/.test(text)) return null
  const parts = text.split('.').map(Number)
  while (parts.length < 3) parts.push(0)
  return parts
}

/** -1, 0, 1 oder null, wenn eine Version ungültig ist (dann gibt es nie einen Hinweis oder Zwang). */
export function compareVersions(a, b) {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  if (!pa || !pb) return null
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1
  }
  return 0
}

export function encodeDismissal(version, atMs) {
  return `${version}|${atMs}`
}

export function isDismissed(raw, latest, nowMs) {
  const [version, at] = String(raw || '').split('|')
  const atMs = Number(at)
  if (!version || version !== latest || !Number.isFinite(atMs)) return false
  return nowMs - atMs < UPDATE_REMIND_AFTER_MS && nowMs >= atMs
}

/**
 * @returns {'force'|'optional'|'wait'|'none'}
 *  - force: installierte Version unter der Mindestversion (Vollbild, nicht schließbar)
 *  - optional: im Store liegt eine neuere Version (Fenster mit „Später“)
 *  - wait: später entscheiden (andere Seite, Anmeldung/Einführung/Neuerungen noch offen)
 * Beides nur auf dem Dashboard, nie mitten im Training. Ohne gültige Angaben nie ein Hinweis.
 */
export function updateDecision({ installed, latest, min, dismissedRaw, nowMs, authenticated, routeName, settled }) {
  if (!parseVersion(installed)) return 'none'
  const mustUpdate = compareVersions(installed, min) === -1
  const canUpdate = compareVersions(installed, latest) === -1
  if (!mustUpdate && !canUpdate) return 'none'
  if (!authenticated || routeName !== 'dashboard') return 'wait'
  if (mustUpdate) return 'force'
  if (!settled) return 'wait'
  return isDismissed(dismissedRaw, latest, nowMs) ? 'none' : 'optional'
}
