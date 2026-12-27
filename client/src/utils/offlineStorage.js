/**
 * Offline Storage mit Dexie.js (IndexedDB)
 * 
 * Ermöglicht lokales Speichern von Workouts und Exercises für Offline-Nutzung.
 * Sync Queue speichert Änderungen die gemacht wurden während Offline.
 * 
 * @module offlineStorage
 */

import Dexie from 'dexie'
import { logger } from './logger'
import { normalizeDefaultExercises } from './normalizeDefaultExercises'
import { ensureWorkoutNotes } from './workoutNotes'

export const OFFLINE_WORKOUTS_UPDATED_EVENT = 'offline-workouts-updated'
// Eigenes, dediziertes Event (statt OFFLINE_WORKOUTS_UPDATED_EVENT zweckzuentfremden) für den
// Fall "KI-Feedback wurde (neu) generiert" - ausgelöst in PostWorkoutSummary.vue (Feedback direkt
// nach Workout-Abschluss) und AIFeedbackHistory.vue (manuelles "Jetzt generieren"), damit JEDE
// gemountete Instanz von AIFeedbackHistory.vue (auch eine bereits vor dem Ereignis gemountete,
// die kein onMounted-Refresh mehr durchläuft) automatisch aktualisiert - siehe User-Report
// "Feedback-Verlauf aktualisiert sich nicht automatisch".
export const AI_FEEDBACK_UPDATED_EVENT = 'ai-feedback-updated'
// Ein Workout wurde gelöscht (z.B. in den Stats) - detail: { workoutId }. Der Feedback-Verlauf
// entfernt den zugehörigen Eintrag daraufhin sofort (AIFeedbackHistory.vue).
export const WORKOUT_DELETED_EVENT = 'workout-deleted'
const MAX_OFFLINE_WORKOUTS = 400
const DELETED_WORKOUT_TOMBSTONES_KEY = 'deleted_workout_ids_v1'

// Dexie Database Instance
export const db = new Dexie('PPLAppDB')

// Database Schema (Version 1)
// Nutzt .filter() statt .where('synced') für Queries, daher kein Index auf synced nötig
db.version(1).stores({
  workouts: '_id, userId, date, type, completed, createdAt',
  exercises: '_id, category, name, muscleGroup',
  syncQueue: '++id, action, entityType, timestamp, retryCount',
  metadata: 'key'
})

db.version(2).stores({
  // customExercises: vom User selbst angelegte Übungen, nur für ihn sichtbar.
  // userId indiziert, damit getAllCustomExercisesOffline() effizient filtern kann.
  customExercises: '_id, userId, muscleGroup, createdAt'
})

// Datenbank öffnen
db.open().catch(err => {
  logger.error('❌ Offline Storage - Failed to open database:', err)
})

function emitOfflineWorkoutsUpdated(detail = {}) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  try {
    window.dispatchEvent(new CustomEvent(OFFLINE_WORKOUTS_UPDATED_EVENT, { detail }))
  } catch (error) {
    logger.warn('⚠️ Offline Storage - Event dispatch failed:', error)
  }
}

function readDeletedWorkoutTombstones() {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(DELETED_WORKOUT_TOMBSTONES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeDeletedWorkoutTombstones(map) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(DELETED_WORKOUT_TOMBSTONES_KEY, JSON.stringify(map || {}))
  } catch {}
}

export function markWorkoutDeleted(id) {
  const normalizedId = String(id || '').trim()
  if (!normalizedId) return
  const next = readDeletedWorkoutTombstones()
  next[normalizedId] = Date.now()
  writeDeletedWorkoutTombstones(next)
}

// ── Neue Funktion, in src/utils/offlineStorage.js einfügen ────────────────────
// (z.B. direkt nach markWorkoutDeleted/isWorkoutDeleted/filterDeletedWorkouts,
// da sie ebenfalls db.syncQueue anfasst)

/**
 * Entfernt ausstehende 'create'-Sync-Queue-Einträge für eine Workout-ID
 * (typischerweise eine temporäre ID wie 'draft-xxx' oder 'offline_xxx').
 * Verhindert, dass ein bereits vom User gelöschter Draft durch einen noch
 * ausstehenden Sync-Job erneut auf dem Server angelegt wird.
 *
 * @param {string} workoutId - temporäre oder finale Workout-ID
 * @returns {Promise<number>} Anzahl entfernter Queue-Einträge
 */
  export async function purgePendingCreateQueueForWorkoutId(workoutId) {
    const id = String(workoutId || '').trim()
    if (!id) return 0
    try {
      const all = await db.syncQueue.toArray()
      const removeIds = all
        .filter((item) => {
          if (!item || item.synced === true || item.failed === true) return false
          if (item.entityType !== 'workout' || item.action !== 'create') return false
          return String(item?.data?._id || '').trim() === id
        })
        .map((item) => item.id)

      if (removeIds.length) {
        await db.syncQueue.bulkDelete(removeIds)
        logger.debug('🧹 Offline Storage - Pending create queue entries removed', { workoutId: id, removed: removeIds.length })
      }
      return removeIds.length
    } catch (err) {
      logger.warn('⚠️ Offline Storage - pending create queue cleanup failed', { workoutId: id, message: err?.message || err })
      return 0
    }
  }

/**
 * Entfernt Tombstones für IDs die vom Server bestätigt wurden.
 * Wenn der Server ein Workout zurückgibt, ist es definitiv nicht gelöscht.
 * @param {string[]} ids
 */
export function clearWorkoutTombstones(ids = []) {
  const toRemove = (ids || []).map(id => String(id || '').trim()).filter(Boolean)
  if (!toRemove.length) return
  const map = readDeletedWorkoutTombstones()
  let changed = false
  for (const id of toRemove) {
    if (Object.prototype.hasOwnProperty.call(map, id)) {
      delete map[id]
      changed = true
    }
  }
  if (changed) writeDeletedWorkoutTombstones(map)
}

export function isWorkoutDeleted(id) {
  const normalizedId = String(id || '').trim()
  if (!normalizedId) return false
  const map = readDeletedWorkoutTombstones()
  const entry = map[normalizedId]
  if (!entry) return false
  if (typeof entry === 'object' && entry !== null) {
    return Boolean(entry?.timestamp || entry?.deletedAt || entry?.value || true)
  }
  return true
}

export function filterDeletedWorkouts(list = []) {
  const items = Array.isArray(list) ? list : []
  return items.filter((item) => !isWorkoutDeleted(item?._id || item?.id || item?.workoutId))
}

async function enforceWorkoutHistoryLimit() {
  try {
    const all = await db.workouts.toArray()
    const nonDrafts = all.filter(item => !(item?._isDraft))
    if (nonDrafts.length <= MAX_OFFLINE_WORKOUTS) return
    const sorted = [...nonDrafts].sort((a, b) => {
      const aDate = new Date(a.updatedAt || a.date || a.createdAt || a._syncedAt || 0).getTime()
      const bDate = new Date(b.updatedAt || b.date || b.createdAt || b._syncedAt || 0).getTime()
      return bDate - aDate
    })
    const stale = sorted.slice(MAX_OFFLINE_WORKOUTS)
    const staleIds = stale.map(item => item._id).filter(Boolean)
    if (staleIds.length === 0) return
    await db.workouts.bulkDelete(staleIds)
    emitOfflineWorkoutsUpdated({ type: 'trim', removed: staleIds.length })
  } catch (error) {
    logger.warn('⚠️ Offline Storage - Konnte Verlaufslimit nicht anwenden:', error)
  }
}

// ============================================================================
// WORKOUTS - Offline Storage
// ============================================================================

/**
 * Sanitize object für IndexedDB (entfernt nicht-klonierbare Properties)
 * @param {any} obj - Zu bereinigendes Objekt
 * @returns {any} Bereinigtes Objekt
 */
function sanitizeForIndexedDB(obj) {
  if (obj === null || obj === undefined) return obj
  
  // Primitive Typen direkt zurückgeben
  if (typeof obj !== 'object') return obj
  
  // Arrays rekursiv bereinigen
  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeForIndexedDB(item))
  }
  
  // Date-Objekte als ISO String speichern
  if (obj instanceof Date) {
    return obj.toISOString()
  }
  
  // Plain Object: Nur eigene enumerable Properties übernehmen
  const sanitized = {}
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const value = obj[key]
      
      // Skip Funktionen und Symbole
      if (typeof value === 'function' || typeof value === 'symbol') {
        continue
      }
      
      // Rekursiv für verschachtelte Objekte
      sanitized[key] = sanitizeForIndexedDB(value)
    }
  }
  
  return sanitized
}

/**
 * Speichert ein Workout lokal
 * @param {Object} workout - Workout Objekt
 * @returns {Promise<string>} Workout ID
 */
export async function saveWorkoutOffline(workout) {
  // Kurzer Retry bei transienten IndexedDB-Abbrüchen (iOS/Safari ist hier empfindlich).
  const RETRIES = 2
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      // Sanitize workout vor dem Speichern (entfernt Vue Proxies, Funktionen, etc.)
      const cleanWorkout = sanitizeForIndexedDB(workout)
      ensureWorkoutNotes(cleanWorkout)
      // Draft-Workouts niemals in die Sync-Queue aufnehmen
      if (cleanWorkout._isDraft) {
        await db.workouts.put({
          ...cleanWorkout,
          _syncedAt: Date.now()
        })
        logger.debug('💾 Offline Storage - Draft gespeichert (kein Sync!):', cleanWorkout._id)
        emitOfflineWorkoutsUpdated({ type: 'draft-save', id: cleanWorkout._id })
        return cleanWorkout._id
      }
      // Normale Workouts wie gehabt speichern
      await db.workouts.put({
        ...cleanWorkout,
        _syncedAt: Date.now()
      })
      logger.debug('💾 Offline Storage - Workout gespeichert:', cleanWorkout._id)
      emitOfflineWorkoutsUpdated({ type: 'save', id: cleanWorkout._id })

      // WICHTIG: Drafts nicht global löschen.
      // Das führte zu Race-Conditions, bei denen neue Drafts im Dashboard kurz verschwanden.
      await enforceWorkoutHistoryLimit()
      return cleanWorkout._id
    } catch (error) {
      const isRetryable = error?.name === 'AbortError' || error?.name === 'UnknownError'
      if (isRetryable && attempt < RETRIES) {
        logger.warn('⚠️ Offline Storage - Retry nach transientem IndexedDB-Fehler', {
          attempt: attempt + 1,
          error: error?.name || 'unknown'
        })
        await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)))
        continue
      }
      logger.error('❌ Offline Storage - Fehler beim Speichern:', error, workout)
      throw error
    }
  }
}

/**
 * Lädt ein Workout aus dem Offline Storage
 * @param {string} id - Workout ID
 * @returns {Promise<Object|null>} Workout oder null
 */
export async function getWorkoutOffline(id) {
  try {
    if (isWorkoutDeleted(id)) return null
    const workout = await db.workouts.get(id)
    if (workout) {
      logger.debug('📦 Offline Storage - Workout geladen:', id)
      return workout
    }
    return null
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Laden:', error)
    return null
  }
}

/**
 * Lädt alle Workouts aus dem Offline Storage
 * @param {Object} filters - Optional: { userId, type, completed }
 * @returns {Promise<Array>} Array von Workouts
 */
export async function getAllWorkoutsOffline(filters = {}) {
  try {
    let query = db.workouts.toCollection()
    
    // Filter anwenden
    if (filters.userId) {
      query = query.filter(w => w.userId === filters.userId)
    }
    if (filters.type) {
      query = query.filter(w => w.type === filters.type)
    }
    if (typeof filters.completed === 'boolean') {
      query = query.filter(w => w.completed === filters.completed)
    }
    
    const workouts = filterDeletedWorkouts(await query.toArray())
    logger.debug('📦 Offline Storage - Workouts geladen:', workouts.length)
    return workouts
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Laden aller Workouts:', error)
    return []
  }
}

/**
 * Löscht ein Workout aus dem Offline Storage
 * @param {string} id - Workout ID
 * @returns {Promise<void>}
 */
export async function deleteWorkoutOffline(id) {
  try {
    markWorkoutDeleted(id)
    await db.workouts.delete(id)
    logger.debug('🗑️ Offline Storage - Workout gelöscht:', id)
    emitOfflineWorkoutsUpdated({ type: 'delete', id })
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Löschen:', error)
    throw error
  }
}

/**
 * Cached mehrere Workouts gleichzeitig (Bulk Insert)
 * @param {Array} workouts - Array von Workouts
 * @returns {Promise<number>} Anzahl gespeicherter Workouts
 */
export async function cacheWorkouts(workouts) {
  try {
    // Bestimme IDs mit ausstehenden Delete-Queue-Einträgen, um Re-Insert zu verhindern
    let pendingDeleteIds = new Set()
    try {
      const allQueue = await db.syncQueue.toArray()
      allQueue
        .filter(item => item.action === 'delete' && item.entityType === 'workout' && !item.synced && item.failed !== true)
        .forEach(item => {
          const id = String(item?.data?._id || '').trim()
          if (id) pendingDeleteIds.add(id)
        })
    } catch {}

    // Sanitize alle Workouts — schließt tombstoned UND Queue-pending-deletes aus
    const cleanWorkouts = filterDeletedWorkouts(workouts)
      .filter(w => !pendingDeleteIds.has(String(w?._id || '').trim()))
      .map(w => {
        const sanitized = sanitizeForIndexedDB(w)
        ensureWorkoutNotes(sanitized)
        return sanitized
      })
    
    const workoutsWithTimestamp = cleanWorkouts.map(w => ({
      ...w,
      _syncedAt: Date.now()
    }))

    // Draft-Status aus bestehenden IndexedDB-Einträgen preservieren.
    // Der Server kennt _isDraft nicht (Mongoose-Schema stript es) → bulkPut
    // würde aktive Drafts überschreiben. Falls ein Workout lokal als Draft
    // markiert ist und der neue Eintrag nicht explizit completed=true hat,
    // behalten wir den Draft-Status bei.
    let existingById = new Map()
    try {
      const ids = workoutsWithTimestamp.map(w => w._id).filter(Boolean)
      if (ids.length) {
        const existing = await db.workouts.bulkGet(ids)
        existing.forEach((e) => { if (e?._id) existingById.set(String(e._id), e) })
      }
    } catch {}
    const workoutsToStore = workoutsWithTimestamp.map(w => {
      const existing = existingById.get(String(w._id || ''))
      if (existing?._isDraft === true && w.completed !== true) {
        return { ...w, _isDraft: true, isDraft: true, completed: false }
      }
      return w
    })

    await db.workouts.bulkPut(workoutsToStore)
    logger.debug('💾 Offline Storage - Workouts cached:', cleanWorkouts.length, '(von', workouts.length, 'nach Tombstone/Queue-Filter)')
    emitOfflineWorkoutsUpdated({ type: 'cache', count: cleanWorkouts.length })
    await enforceWorkoutHistoryLimit()
    return cleanWorkouts.length
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Cachen:', error)
    return 0
  }
}

/**
 * Löscht lokale Workouts die weder auf dem Server vorhanden noch offline erstellt sind.
 * Dient zur Bereinigung nach Server-Fetch (Fix #3: fehlende bidirektionale Sync).
 * @param {string[]} serverIds - Array aller _id-Strings aus dem API-Response
 * @param {string} userId - Aktive User-ID (nur eigene Workouts bereinigen)
 * @returns {Promise<number>} Anzahl entfernter Einträge
 */
export async function purgeServerDeletedWorkouts(serverIds = [], userId = '') {
  try {
    const serverIdSet = new Set((serverIds || []).map(id => String(id || '').trim()).filter(Boolean))
    if (!serverIdSet.size) return 0

    let query = db.workouts.toCollection()
    if (userId) query = query.filter(w => w.userId === userId)
    const localWorkouts = await query.toArray()

    const toRemove = localWorkouts.filter(w => {
      const id = String(w?._id || '').trim()
      if (!id) return false
      // Niemals offline-erstellte oder Draft-Workouts entfernen — die sind noch nicht synced
      if (w?._offlineCreated || w?._isDraft || w?.isDraft) return false
      // Temp-IDs ebenfalls behalten: diese sind lokal erstellt und ggf. noch nicht im Backend.
      if (id.startsWith('offline_') || id.startsWith('draft-')) return false
      // Entfernen wenn nicht mehr auf dem Server vorhanden
      return !serverIdSet.has(id)
    })

    if (!toRemove.length) return 0

    for (const w of toRemove) {
      markWorkoutDeleted(w._id)
      await db.workouts.delete(w._id)
    }
    logger.debug('🧹 Offline Storage - Server-seitig gelöschte Workouts bereinigt:', toRemove.map(w => w._id))
    if (toRemove.length) emitOfflineWorkoutsUpdated({ type: 'purge', removed: toRemove.length })
    return toRemove.length
  } catch (error) {
    logger.warn('⚠️ Offline Storage - purgeServerDeletedWorkouts fehlgeschlagen:', error)
    return 0
  }
}

// ============================================================================
// EXERCISES - Offline Storage
// ============================================================================

/**
 * Speichert eine Exercise lokal
 * @param {Object} exercise - Exercise Objekt
 * @returns {Promise<string>} Exercise ID
 */
export async function saveExerciseOffline(exercise) {
  try {
    // Sanitize exercise vor dem Speichern
    const cleanExercise = sanitizeForIndexedDB(exercise)
    
    await db.exercises.put({
      ...cleanExercise,
      _syncedAt: Date.now()
    })
    logger.debug('💾 Offline Storage - Exercise gespeichert:', cleanExercise._id)
    return cleanExercise._id
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Speichern Exercise:', error)
    throw error
  }
}

/**
 * Lädt eine Exercise aus dem Offline Storage
 * @param {string} id - Exercise ID
 * @returns {Promise<Object|null>} Exercise oder null
 */
export async function getExerciseOffline(id) {
  try {
    const exercise = await db.exercises.get(id)
    return exercise || null
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Laden Exercise:', error)
    return null
  }
}

/**
 * Lädt alle Exercises aus dem Offline Storage
 * @param {Object} filters - Optional: { category }
 * @returns {Promise<Array>} Array von Exercises
 */
export async function getAllExercisesOffline(filters = {}) {
  try {
    let query = db.exercises.toCollection()
    
    if (filters.category) {
      // Case-insensitive Filterung für bessere Kompatibilität
      const targetCategory = filters.category.toLowerCase()
      query = query.filter(ex => {
        const exCategory = (ex.category || '').toLowerCase()
        return exCategory === targetCategory
      })
    }
    
    const exercises = await query.toArray()
    logger.debug('📦 Offline Storage - Exercises geladen:', exercises.length, filters.category ? `(filtered: ${filters.category})` : '')
    return exercises
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Laden aller Exercises:', error)
    return []
  }
}

/**
 * Cached mehrere Exercises gleichzeitig (Bulk Insert)
 * @param {Array} exercises - Array von Exercises
 * @returns {Promise<number>} Anzahl gespeicherter Exercises
 */
export async function cacheExercises(exercises) {
  try {
    // Sanitize alle Exercises
    const cleanExercises = exercises.map(ex => sanitizeForIndexedDB(ex))
    
    const exercisesWithTimestamp = cleanExercises.map(ex => ({
      ...ex,
      _syncedAt: Date.now()
    }))
    await db.exercises.bulkPut(exercisesWithTimestamp)
    logger.debug('💾 Offline Storage - Exercises cached:', exercises.length)
    return exercises.length
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Cachen Exercises:', error)
    return 0
  }
}

// ============================================================================
// CUSTOM EXERCISES - Vom User selbst angelegte, nur für ihn sichtbare Übungen
// ============================================================================
 
/**
 * Erzeugt eine neue lokale ID für eine eigene Übung.
 * Analog zu 'draft-' / 'offline_' Präfixen bei Workouts, damit sie sich
 * eindeutig von Server-IDs (Mongo ObjectId) und Default-Übungen unterscheidet.
 * @returns {string}
 */
export function generateCustomExerciseId() {
  return `custom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}
 
/**
 * Speichert eine eigene Übung lokal.
 * @param {Object} exercise - { _id?, userId, name, muscleGroup, notes? }
 * @returns {Promise<string>} Exercise ID
 */
export async function saveCustomExerciseOffline(exercise) {
  try {
    const cleanExercise = sanitizeForIndexedDB(exercise)
    if (!cleanExercise._id) {
      cleanExercise._id = generateCustomExerciseId()
    }
    if (!cleanExercise.createdAt) {
      cleanExercise.createdAt = Date.now()
    }
    await db.customExercises.put({
      ...cleanExercise,
      _isCustom: true,
      _syncedAt: Date.now()
    })
    logger.debug('💾 Offline Storage - Eigene Übung gespeichert:', cleanExercise._id)
    emitOfflineWorkoutsUpdated({ type: 'custom-exercise-save', id: cleanExercise._id })
    return cleanExercise._id
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Speichern eigener Übung:', error)
    throw error
  }
}
 
/**
 * Lädt alle eigenen Übungen eines Users aus dem Offline Storage.
 * @param {Object} filters - { userId } (empfohlen, um fremde Übungen auszuschließen)
 * @returns {Promise<Array>}
 */
export async function getAllCustomExercisesOffline(filters = {}) {
  try {
    let query = db.customExercises.toCollection()
    if (filters.userId) {
      query = query.filter(ex => ex.userId === filters.userId)
    }
    const exercises = await query.toArray()
    logger.debug('📦 Offline Storage - Eigene Übungen geladen:', exercises.length)
    return exercises
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Laden eigener Übungen:', error)
    return []
  }
}
 
/**
 * Löscht eine eigene Übung aus dem Offline Storage.
 * @param {string} id - Exercise ID
 * @returns {Promise<void>}
 */
export async function deleteCustomExerciseOffline(id) {
  try {
    await db.customExercises.delete(id)
    logger.debug('🗑️ Offline Storage - Eigene Übung gelöscht:', id)
    emitOfflineWorkoutsUpdated({ type: 'custom-exercise-delete', id })
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Löschen eigener Übung:', error)
    throw error
  }
}
 
/**
 * Cached mehrere eigene Übungen gleichzeitig (nach Server-Sync).
 * @param {Array} exercises
 * @returns {Promise<number>}
 */
export async function cacheCustomExercises(exercises) {
  try {
    const cleanExercises = (Array.isArray(exercises) ? exercises : []).map(ex => ({
      ...sanitizeForIndexedDB(ex),
      _isCustom: true,
      _syncedAt: Date.now()
    }))
    await db.customExercises.bulkPut(cleanExercises)
    if (cleanExercises.length) emitOfflineWorkoutsUpdated({ type: 'custom-exercise-cache', count: cleanExercises.length })
    logger.debug('💾 Offline Storage - Eigene Übungen cached:', cleanExercises.length)
    return cleanExercises.length
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Cachen eigener Übungen:', error)
    return 0
  }
}

// Seed-Version der Standard-Übungen (siehe initializeDefaultExercises()) - MUSS bei jeder
// inhaltlichen Änderung an client/src/data/default-exercises.json (Übungen zusammengeführt,
// hinzugefügt oder entfernt) hochgezählt werden. Ohne diese Versionierung würde eine bereits
// installierte App ihre einmal in IndexedDB geseedeten Default-Übungen NIE wieder aktualisieren
// (siehe Bug-Report: die drei "Full Squat"-Dubletten blieben nach der Bereinigung in
// default-exercises.json auf bereits installierten Geräten trotzdem in der Übungssuche stehen,
// weil getMergedSortedExercises() die frischen JSON-Daten mit dieser IndexedDB-Kopie mischt).
// v2: Full-Squat-Dubletten (ids 0043/1461) zu einer Übung (id 1462, "Full Squat") zusammengeführt,
//     Snatch/Clean/Clean and Jerk (ids 9009-9011) ergänzt.
// v3: Dubletten-Bereinigung (30.09.): 1731 in 0296 zusammengeführt, gleich benannte Varianten
//     eindeutig benannt (z.B. Brustpresse Scheiben/Steckgewicht), alte Namen als "aliases".
// v4: 3533 "quads (bodyweight squat)" heißt jetzt "bodyweight squat" (Suche nach Squat mit Körpergewicht-Filter), alte Namen als "aliases".
// v5: Calisthenics-Übungen (ids 9012-9018) ergänzt, damit bestehende Installationen sie erhalten.
// v6: Halteübungen (Planche, Front Lever, L-Sit, Side Plank …) tragen jetzt measureMode "time".
// v7: Calisthenics-Halteübungen (ids 9019-9030: Plank, Hollow/Arch Body Hold, Dead Hang, Back-Lever-Stufen …) ergänzt.
// v8: Dauer-Cardio (Ergometer, Laufband, Stepper, Laufen, Seilspringen) trägt measureMode "time" (Stoppuhr statt Wdh. + kg).
const DEFAULT_EXERCISES_SEED_VERSION = 8
const DEFAULT_EXERCISES_SEED_VERSION_KEY = 'default_exercises_seed_version'

/**
 * Initialisiert bzw. aktualisiert die Datenbank mit Standard-Übungen.
 * Wird bei jedem App-Start aufgerufen (siehe App.vue) - lädt beim allerersten Start komplett,
 * danach nur noch, wenn sich DEFAULT_EXERCISES_SEED_VERSION geändert hat (neue
 * default-exercises.json seit dem letzten Start). Ersetzt/ergänzt dabei gezielt nur die zuvor
 * selbst geseedeten Default-Einträge (_isDefault:true) per _id - eigene Übungen des Nutzers
 * (separate Tabelle db.customExercises) und über die Remote-API gecachte Übungen (eigener
 * _id-Namensraum, kein _isDefault-Flag) bleiben unberührt. Entfernte Default-Übungen (z.B.
 * zusammengeführte Dubletten) werden aus der lokalen Tabelle gelöscht, statt als Karteileichen
 * stehen zu bleiben.
 * @returns {Promise<boolean>} True wenn Übungen (neu) geladen/aktualisiert wurden
 */
export async function initializeDefaultExercises() {
  try {
    const count = await db.exercises.count()
    const storedVersion = await getMetadata(DEFAULT_EXERCISES_SEED_VERSION_KEY)
    if (count > 0 && storedVersion === DEFAULT_EXERCISES_SEED_VERSION) {
      logger.debug('✅ Exercises bereits vorhanden und aktuell:', count, 'seed v' + storedVersion)
      return false
    }

    logger.info(count > 0
      ? `📥 Standard-Übungen veraltet (Seed v${storedVersion ?? 'unbekannt'} -> v${DEFAULT_EXERCISES_SEED_VERSION}), aktualisiere...`
      : '📥 Lade Standard-Übungen...')

    // Lade Standard-Übungen (bundled import primary, fetch fallback)
    let exercises = []
    try {
      const { loadDefaultExercises } = await import('@/utils/defaultExercisesLoader')
      exercises = await loadDefaultExercises()
    } catch {
      const response = await fetch('/data/default-exercises.json')
      if (!response.ok) throw new Error('Default exercises nicht verfügbar')
      exercises = normalizeDefaultExercises(await response.json())
    }
    if (!Array.isArray(exercises) || exercises.length === 0) {
      throw new Error('Keine Übungen geladen')
    }

    // Generiere IDs für die Übungen
    const exercisesWithIds = exercises.map((ex, idx) => ({
      _id: ex._id || (ex.id ? `ex_${ex.id}` : `default_${idx + 1}`),
      ...ex,
      _isDefault: true,
      _syncedAt: Date.now()
    }))

    // Vorher bereits vorhandene Default-Einträge ermitteln, um entfernte/zusammengeführte
    // Übungen (z.B. die alten Full-Squat-Dubletten) gezielt löschen zu können - nur Zeilen mit
    // _isDefault===true kommen dafür in Frage, alles andere in der Tabelle bleibt unangetastet.
    const existingDefaultIds = count > 0
      ? await db.exercises.filter(ex => ex?._isDefault === true).primaryKeys()
      : []
    const freshIds = new Set(exercisesWithIds.map(ex => ex._id))
    const staleIds = existingDefaultIds.filter(id => !freshIds.has(id))

    // bulkPut statt bulkAdd: überschreibt bestehende Einträge mit gleicher _id (aktualisiert
    // Inhalte wie Namen/Beschreibungen), legt neue an - im Gegensatz zu bulkAdd kein Fehler bei
    // bereits vorhandener _id, was hier beim erneuten Durchlauf (Versionswechsel) genau richtig ist.
    await db.exercises.bulkPut(exercisesWithIds)
    if (staleIds.length > 0) {
      await db.exercises.bulkDelete(staleIds)
      logger.info(`🗑️ ${staleIds.length} veraltete Standard-Übung(en) entfernt`, staleIds)
    }

    await setMetadata(DEFAULT_EXERCISES_SEED_VERSION_KEY, DEFAULT_EXERCISES_SEED_VERSION)

    logger.info(`✅ ${exercisesWithIds.length} Standard-Übungen geladen/aktualisiert!`)
    return true
  } catch (error) {
    logger.error('❌ Fehler beim Laden der Standard-Übungen:', error)
    return false
  }
}

// ============================================================================
// SYNC QUEUE - Offline Changes
// ============================================================================

/**
 * Fügt eine Aktion zur Sync Queue hinzu
 * @param {string} action - 'create', 'update', 'delete'
 * @param {string} entityType - 'workout', 'exercise'
 * @param {Object} data - Die zu synchronisierenden Daten
 * @returns {Promise<number>} Queue Item ID
 */
export async function queueAction(action, entityType, data) {
  try {
    // Sanitize data vor dem Speichern (entfernt Vue Proxies, Funktionen, etc.)
    const cleanData = sanitizeForIndexedDB(data)
    // Draft-Workouts niemals in die Sync-Queue aufnehmen
    if (entityType === 'workout' && cleanData._isDraft) {
      logger.debug('📝 Sync Queue - Draft-Workout NICHT zur Queue hinzugefügt')
      return null
    }
    const id = await db.syncQueue.add({
      action,
      entityType,
      data: cleanData,
      timestamp: Date.now(),
      synced: false,
      retryCount: 0,
      error: null
    })
    logger.debug('📝 Sync Queue - Action hinzugefügt:', action, entityType, id)
    return id
  } catch (error) {
    logger.error('❌ Sync Queue - Fehler beim Hinzufügen:', error, data)
    throw error
  }
}

/**
 * Holt alle ungesyncten Actions aus der Queue
 * @returns {Promise<Array>} Array von Sync Queue Items
 */
export async function getPendingSyncActions() {
  try {
    // .filter() statt .where() weil synced möglicherweise keinen Index hat
    const all = await db.syncQueue.toArray()
    const pending = all
      .filter(action => !action.synced && action.failed !== true)
      .sort((a, b) => a.timestamp - b.timestamp)
    
    logger.debug('📋 Sync Queue - Pending Actions:', pending.length)
    return pending
  } catch (error) {
    logger.error('❌ Sync Queue - Fehler beim Laden:', error)
    return []
  }
}

/**
 * Markiert eine Action als synchronisiert
 * @param {number} id - Queue Item ID
 * @returns {Promise<void>}
 */
export async function markActionSynced(id) {
  try {
    await db.syncQueue.update(id, { 
      synced: true, 
      syncedAt: Date.now() 
    })
    logger.debug('✅ Sync Queue - Action als synced markiert:', id)
  } catch (error) {
    logger.error('❌ Sync Queue - Fehler beim Markieren:', error)
  }
}

/**
 * Markiert eine Action als dauerhaft fehlgeschlagen (wird nicht weiter retried)
 * @param {number} id - Queue Item ID
 * @param {string} reason - Fehlergrund
 * @returns {Promise<void>}
 */
export async function markActionFailed(id, reason = 'max-retries-reached', options = {}) {
  const terminal = options?.terminal === true
  try {
    await db.syncQueue.update(id, {
      failed: true,
      failedAt: Date.now(),
      failReason: reason,
      failedTerminal: terminal
    })
    logger.warn('🚫 Sync Queue - Action als failed markiert:', id, reason)
  } catch (error) {
    logger.error('❌ Sync Queue - Fehler beim Markieren als failed:', error)
  }
}

/**
 * Erhöht den Retry Counter für eine fehlgeschlagene Action
 * @param {number} id - Queue Item ID
 * @param {string} error - Error Message
 * @returns {Promise<void>}
 */
export async function incrementRetryCount(id, error) {
  try {
    let nextCount = 0
    await db.syncQueue.where('id').equals(id).modify((item) => {
      const current = Number(item.retryCount || 0)
      nextCount = current + 1
      item.retryCount = nextCount
      item.error = error
      item.lastRetry = Date.now()
    })
    if (nextCount > 0) {
      logger.warn('⚠️ Sync Queue - Retry Count erhöht:', id, 'Count:', nextCount)
    }
    return nextCount
  } catch (error) {
    logger.error('❌ Sync Queue - Fehler beim Retry Count:', error)
    return 0
  }
}

/**
 * Ergänzt die userId in einem bestehenden Sync-Queue-Eintrag (falls fehlt)
 * @param {number} id - Queue Item ID
 * @param {string} userId - User ID
 * @returns {Promise<boolean>} true wenn aktualisiert
 */
export async function backfillQueueActionUserId(id, userId) {
  const normalizedUserId = String(userId || '').trim()
  if (!normalizedUserId) return false
  try {
    const existing = await db.syncQueue.get(id)
    if (!existing || !existing.data || typeof existing.data !== 'object') return false
    const current = String(existing.data.userId || '').trim()
    if (current) return false

    await db.syncQueue.update(id, {
      data: {
        ...existing.data,
        userId: normalizedUserId
      }
    })
    logger.info('🛠️ Sync Queue - userId nachgetragen', { id, userId: normalizedUserId })
    return true
  } catch (error) {
    logger.warn('⚠️ Sync Queue - Konnte userId nicht nachtragen', { id, error: error?.message || error })
    return false
  }
}

/**
 * Löscht bereits synchronisierte Actions (und optional terminal failed Items)
 * @param {{includeFailedTerminal?: boolean, maxRetryAttempts?: number}} options
 * @returns {Promise<number>} Anzahl gelöschter Items
 */
export async function clearSyncedActions(options = {}) {
  const includeFailedTerminal = options?.includeFailedTerminal === true
  const maxRetryAttempts = Math.max(0, Number(options?.maxRetryAttempts || 0))
  try {
    // .filter() statt .where() weil synced möglicherweise keinen Index hat
    const all = await db.syncQueue.toArray()
    const syncedIds = all
      .filter((action) => {
        if (action.synced === true) return true
        if (!includeFailedTerminal) return false
        if (action.failed !== true) return false
        if (action.failedTerminal !== true) return false
        if (maxRetryAttempts <= 0) return true
        return Number(action.retryCount || 0) >= maxRetryAttempts
      })
      .map(action => action.id)
    
    await db.syncQueue.bulkDelete(syncedIds)
    
    logger.debug('🧹 Sync Queue - Synced Actions gelöscht:', syncedIds.length)
    return syncedIds.length
  } catch (error) {
    logger.error('❌ Sync Queue - Fehler beim Cleanup:', error)
    return 0
  }
}

/**
 * Zählt Pending Actions für UI Badge
 * @returns {Promise<number>} Anzahl pending Actions
 */
export async function countPendingActions() {
  try {
    // .filter() statt .where() weil synced möglicherweise keinen Index hat
    // (funktioniert auch mit Version 1 Schema ohne synced Index)
    const actions = await db.syncQueue.toArray()
    const count = actions.filter(action => !action.synced).length
    
    return count
  } catch (error) {
    logger.error('❌ Sync Queue - Fehler beim Zählen:', error)
    return 0
  }
}

// ============================================================================
// METADATA - App State
// ============================================================================

/**
 * Speichert Metadata (z.B. letzter Sync Timestamp)
 * @param {string} key - Metadata Key
 * @param {any} value - Metadata Value
 * @returns {Promise<void>}
 */
export async function setMetadata(key, value) {
  try {
    await db.metadata.put({ key, value, updatedAt: Date.now() })
    logger.debug('💾 Metadata - Gespeichert:', key, value)
  } catch (error) {
    logger.error('❌ Metadata - Fehler beim Speichern:', error)
  }
}

/**
 * Lädt Metadata
 * @param {string} key - Metadata Key
 * @returns {Promise<any>} Metadata Value oder null
 */
export async function getMetadata(key) {
  try {
    const item = await db.metadata.get(key)
    return item?.value || null
  } catch (error) {
    logger.error('❌ Metadata - Fehler beim Laden:', error)
    return null
  }
}

export async function deleteMetadata(key) {
  try {
    await db.metadata.delete(key)
  } catch {}
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Prüft ob die App online ist
 * Macht einen echten API-Test statt nur navigator.onLine
 * @returns {boolean} True wenn online
 */
export function isOnline() {
  // Prüfe zuerst navigator.onLine (schneller Check)
  if (!navigator.onLine) {
    return false
  }
  
  // Wenn navigator sagt Online, aber Localhost nicht erreichbar ist,
  // sind wir trotzdem "offline" für die App
  // Aber wir können nicht synchron testen, also verlassen wir uns auf navigator.onLine
  return true
}

/**
 * Löscht alle Offline-Daten (Danger Zone!)
 * @returns {Promise<void>}
 */
export async function clearAllOfflineData() {
  try {
    await db.workouts.clear()
    await db.exercises.clear()
    await db.syncQueue.clear()
    await db.metadata.clear()
    logger.warn('⚠️ Offline Storage - Alle Daten gelöscht!')
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler beim Löschen:', error)
    throw error
  }
}

/**
 * Gibt Statistiken über den Offline Storage zurück
 * @returns {Promise<Object>} Stats Objekt
 */
export async function getStorageStats() {
  try {
    // .filter() für pendingSync weil synced möglicherweise keinen Index hat
    const allSyncActions = await db.syncQueue.toArray()
    const pendingCount = allSyncActions.filter(action => !action.synced).length
    
    const stats = {
      workouts: await db.workouts.count(),
      exercises: await db.exercises.count(),
      pendingSync: pendingCount,
      totalSync: await db.syncQueue.count(),
      lastSync: await getMetadata('lastSyncTimestamp')
    }
    
    logger.debug('📊 Offline Storage - Stats:', stats)
    return stats
  } catch (error) {
    logger.error('❌ Offline Storage - Fehler bei Stats:', error)
    return {
      workouts: 0,
      exercises: 0,
      pendingSync: 0,
      totalSync: 0,
      lastSync: null
    }
  }
}

// Export Database für direkten Zugriff (falls nötig)
export default db
