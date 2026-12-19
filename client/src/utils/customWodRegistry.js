// Eigene Workouts des aktiven Kontos als Nachschlageliste für getWodById (data/wods.js). Liegt je Konto im Gerätespeicher
// (Schlüssel wod-custom-v1:<UID>, Stand des Servers beim letzten Laden), damit Timer, Verlauf und Statistik auch offline
// und beim Kaltstart das Workout finden. Der Server bleibt die Quelle (stores/wodCustomStore.js).
import { ref } from 'vue'
import { WODS, setCustomWodResolver } from '@/data/wods'
import { buildCustomWod } from '@/utils/wodCustomBuild'
import { getActiveUid, readPref, writePref } from '@/utils/userScopedStorage'

const KEY = 'wod-custom-v1'
// Zählt Änderungen; Berechnungen, die ein Workout nachschlagen, laufen dann neu
const version = ref(0)
let cache = { uid: null, defs: [], wods: new Map() }

function readDefs() {
  try {
    const parsed = JSON.parse(readPref(KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function safeBuild(def) {
  try { return buildCustomWod(def) } catch { return null }
}

function index(defs) {
  const wods = new Map()
  for (const def of defs) {
    const wod = def && typeof def.wodId === 'string' ? safeBuild(def) : null
    if (wod) wods.set(def.wodId, wod)
  }
  return wods
}

function ensure() {
  const uid = getActiveUid() || ''
  if (cache.uid !== uid) {
    const defs = uid ? readDefs() : []
    cache = { uid, defs, wods: index(defs) }
  }
  return cache
}

/** Definitionen des aktiven Kontos (wie vom Server). */
export function customWodDefinitions() {
  version.value // eslint-disable-line no-unused-expressions -- Abhängigkeit für Berechnungen
  return ensure().defs
}

/** Alle eigenen Workouts des aktiven Kontos im Format von data/wods.js. */
export function customWods() {
  version.value // eslint-disable-line no-unused-expressions
  return [...ensure().wods.values()]
}

/** Fertige und eigene Workouts des aktiven Kontos (für Statistik und Verlauf). */
export function allWods() {
  return [...WODS, ...customWods()]
}

export function getCustomWod(id) {
  version.value // eslint-disable-line no-unused-expressions
  return ensure().wods.get(id) || null
}

/** Liste des aktiven Kontos ersetzen und speichern (nach dem Laden vom Server oder einer bestätigten Änderung). */
export function setCustomWodDefinitions(defs) {
  const uid = getActiveUid() || ''
  const list = Array.isArray(defs) ? defs : []
  cache = { uid, defs: list, wods: index(list) }
  if (uid) writePref(KEY, JSON.stringify(list))
  version.value += 1
}

/** Kontowechsel/Abmelden: Arbeitsspeicher verwerfen (der Stand des Kontos bleibt unter seiner UID gespeichert). */
export function resetCustomWodRegistry() {
  cache = { uid: null, defs: [], wods: new Map() }
  version.value += 1
}

setCustomWodResolver(getCustomWod)
