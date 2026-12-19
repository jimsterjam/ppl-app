// Ergebnisse der Tages-Workouts ("Your Workout of the Day"). Server ist die Quelle (api/wodLogs.js), lokal liegen je Konto
//   - der zuletzt geladene Serverstand (damit "Letztes Mal" auch offline da ist) und
//   - noch nicht gesendete Änderungen (Speichern/Löschen), die später nachgeschickt werden.
// Alles über utils/userScopedStorage.js (Schlüssel <name>:<UID>): ein zweites Konto auf demselben Gerät sieht nichts vom
// ersten, und Änderungen tragen die UID (belongsToActiveAccount). Kein KI-Aufruf, kein Einfluss auf Workouts/Statistik.
import { defineStore } from 'pinia'
import { deleteWodLog, listWodLogs, saveWodLog } from '@/api/wodLogs'
import { getAuthToken } from '@/utils/authToken'
import { isFreeWod } from '@/data/wods'
import { createAccountGuard } from '@/utils/accountGuard'
import { belongsToActiveAccount, getActiveUid, readPref, writePref } from '@/utils/userScopedStorage'
import { mergeServerAndPending, newWodLogClientId, localDateString } from '@/utils/wodLogs'

const SERVER_KEY = 'wod-logs-v1'
const PENDING_KEY = 'wod-pending-v1'
const MIN_REFRESH_INTERVAL_MS = 2 * 60 * 1000

// Zählt Kontowechsel: Antworten einer vor dem Wechsel gestarteten Anfrage gehören zum alten Konto und werden verworfen.
let epoch = 0
let flushing = null
let refreshing = null

function readJson(base) {
  try {
    const raw = readPref(base)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.trunc(Number(v)) : null)

export const useWodStore = defineStore('wod', {
  state: () => ({
    // Serverstand (zuletzt geladen) und offene Änderungen; `logs` = beides zusammen, neueste zuerst
    serverLogs: [],
    pending: [],
    logs: [],
    hydrated: false,
    // Beim ersten Laden nach dem Start einmal erneut versuchen, was wegen der Höchstzahl blockiert war
    retryBlocked: false,
    // Zählt Änderungen am Serverstand durch das Senden (Speichern/Löschen bestätigt): eine ältere Ladeantwort darf sie nicht überschreiben
    serverVersion: 0,
    loaded: false,
    failed: false,
    locked: false,
    lastRefreshAt: 0
  }),
  getters: {
    hasPending: (s) => s.pending.length > 0,
    /** 'blocked' (Server: Höchstzahl erreicht), 'pending' (noch nicht gesendet) oder '' (gesendet) */
    syncState: (s) => (clientId) => {
      const op = s.pending.find((p) => p.op === 'save' && p.log?.clientId === clientId)
      return op ? (op.blocked ? 'blocked' : 'pending') : ''
    },
    logsFor: (s) => (wodId) => s.logs.filter((l) => l.wodId === wodId),
    /** Neuester Eintrag zu einem Workout (für "Letztes Mal"); `exceptClientId` überspringt den, der gerade bearbeitet wird. */
    lastFor: (s) => (wodId, exceptClientId = '') => s.logs.find((l) => l.wodId === wodId && l.clientId !== exceptClientId) || null
  },
  actions: {
    recompute() {
      this.logs = mergeServerAndPending(this.serverLogs, this.pending)
    },
    persist() {
      writePref(SERVER_KEY, JSON.stringify(this.serverLogs))
      writePref(PENDING_KEY, JSON.stringify(this.pending))
    },
    /** Lokalen Stand des aktiven Kontos lesen (einmal je Konto). */
    hydrate() {
      if (this.hydrated) return
      this.hydrated = true
      this.retryBlocked = true
      this.serverLogs = readJson(SERVER_KEY)
      this.pending = readJson(PENDING_KEY).filter(belongsToActiveAccount)
      this.recompute()
    },
    /** Vom Server laden und offene Änderungen nachschicken. @returns {Promise<boolean>} Liste geladen? */
    async refresh({ force = false } = {}) {
      this.hydrate()
      if (!getActiveUid()) return false
      if (refreshing) return refreshing
      if (!force && this.loaded && Date.now() - this.lastRefreshAt < MIN_REFRESH_INTERVAL_MS) {
        this.flush()
        return true
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!this.loaded) this.failed = !this.logs.length
        return this.loaded
      }
      const myEpoch = epoch
      const guard = createAccountGuard()
      const request = (async () => {
        try {
          if (this.retryBlocked) {
            this.retryBlocked = false
            if (this.pending.some((p) => p.blocked)) {
              this.pending = this.pending.map((p) => (p.blocked ? { ...p, blocked: undefined } : p))
              this.persist()
            }
          }
          // Erst offene Änderungen senden, damit die Serverliste sie schon enthält und nichts zurückspringt.
          await this.flush()
          if (myEpoch !== epoch) return false
          const token = await getAuthToken().catch(() => null)
          if (myEpoch !== epoch || !guard.isStillActive() || !guard.tokenMatches(token)) return false
          const versionAtStart = this.serverVersion
          const res = await listWodLogs(token)
          if (myEpoch !== epoch || !guard.isStillActive()) return false
          if (res.status === 'locked') { this.locked = true; return false }
          if (res.status !== 'ok' || !Array.isArray(res.data)) {
            if (!this.loaded) this.failed = !this.logs.length
            return false
          }
          // Hat das Senden während der Anfrage den Serverstand verändert (Speichern/Löschen bestätigt), ist die Antwort veraltet:
          // verwerfen, beim nächsten Laden kommt der aktuelle Stand (sonst erscheinen gelöschte Einträge wieder).
          if (this.serverVersion !== versionAtStart) { this.lastRefreshAt = 0; return false }
          this.serverLogs = res.data
          this.loaded = true
          this.failed = false
          this.locked = false
          this.lastRefreshAt = Date.now()
          this.recompute()
          this.persist()
          return true
        } finally {
          if (refreshing === request) refreshing = null
        }
      })()
      refreshing = request
      return request
    },
    /**
     * Eintrag speichern (neu oder geändert, nach clientId). Sofort lokal sichtbar; das Senden läuft im Hintergrund
     * und wird bei Netzproblemen später wiederholt.
     * `expectUid`: Konto, zu dem das Fenster beim Öffnen gehörte – ist inzwischen ein anderes angemeldet, wird nichts gespeichert.
     * @returns {object|null} der gespeicherte Eintrag (null, wenn kein Konto angemeldet ist oder das Konto gewechselt hat)
     */
    save(input, { expectUid = '' } = {}) {
      this.hydrate()
      const uid = getActiveUid()
      if (!uid || !input?.wodId) return null
      if (expectUid && expectUid !== uid) return null
      const now = new Date().toISOString()
      const existing = input.clientId ? this.logs.find((l) => l.clientId === input.clientId) : null
      const log = {
        clientId: input.clientId || newWodLogClientId(),
        wodId: String(input.wodId),
        date: input.date || localDateString(),
        rounds: num(input.rounds),
        timeSeconds: num(input.timeSeconds),
        note: String(input.note ?? '').slice(0, 500).trim(),
        createdAt: existing?.createdAt || now,
        updatedAt: now
      }
      this.pending = [...this.pending.filter((op) => !(op.op === 'save' && op.log?.clientId === log.clientId) && !(op.op === 'delete' && op.clientId === log.clientId)), { op: 'save', uid, log }]
      this.recompute()
      this.persist()
      this.flush()
      return log
    },
    /** Eintrag löschen (sofort weg, Löschen wird nachgeschickt). */
    remove(clientId) {
      this.hydrate()
      const uid = getActiveUid()
      if (!uid || !clientId) return false
      const id = String(clientId)
      this.pending = [...this.pending.filter((op) => !(op.op === 'save' && op.log?.clientId === id) && !(op.op === 'delete' && op.clientId === id)), { op: 'delete', uid, clientId: id }]
      this.recompute()
      this.persist()
      this.flush()
      return true
    },
    /** Offene Änderungen der Reihe nach senden. Bei Netzfehlern bleiben sie erhalten (nächster Versuch beim nächsten Laden). */
    async flush() {
      this.hydrate()
      if (flushing) return flushing
      if (!this.pending.some((p) => !p.blocked) || !getActiveUid()) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      const myEpoch = epoch
      const guard = createAccountGuard()
      const run = (async () => {
        try {
          // Läuft, bis nichts Sendbares mehr in der Warteschlange ist (auch Aufträge, die während eines Requests dazukommen).
          // Jeder Auftrag wird pro Lauf höchstens einmal versucht; bei Netzfehlern endet der Lauf (kein sofortiger Wiederholungskreislauf).
          const tried = new Set()
          for (;;) {
            const op = this.pending.find((p) => !p.blocked && !tried.has(p))
            if (!op) return
            tried.add(op)
            if (myEpoch !== epoch || !guard.isStillActive()) return
            if (!belongsToActiveAccount(op)) { this.dropOp(op); continue }
            const token = await getAuthToken().catch(() => null)
            if (myEpoch !== epoch || !guard.isStillActive() || !guard.tokenMatches(token)) return
            const res = op.op === 'delete' ? await deleteWodLog(token, op.clientId) : await saveWodLog(token, op.log)
            if (myEpoch !== epoch || !guard.isStillActive()) return
            if (res.status === 'locked') {
              // 403 gilt je Workout: ein Pro-Workout, das dieses Konto nicht nutzen darf (z. B. nach Wechsel zu Free), kann nie
              // gesendet werden. Auftrag verwerfen, damit er die übrigen nicht blockiert. Bei freien Workouts bleibt es beim Kontosperre.
              if (op.op === 'save' && op.log?.wodId && !isFreeWod(op.log.wodId)) { this.dropOp(op); this.recompute(); this.persist(); continue }
              this.locked = true
              return
            }
            if (res.status === 'rate_limited' || res.status === 'error') return // später erneut
            if (res.status === 'limit') {
              // Höchstzahl an Einträgen erreicht: Eintrag bleibt lokal (mit Hinweis), wird aber nicht in einer Schleife wiederholt
              this.pending = this.pending.map((p) => (p === op ? { ...p, blocked: 'limit' } : p))
              this.persist()
              continue
            }
            // ok, not_found (Löschen: schon weg) oder invalid (Server lehnt ab: nicht endlos wiederholen): Auftrag erledigt
            if (res.status === 'ok' && op.op === 'save') {
              const saved = res.data && res.data.clientId ? res.data : op.log
              this.serverLogs = [...this.serverLogs.filter((l) => l.clientId !== saved.clientId), saved]
              this.serverVersion += 1
            } else if (op.op === 'delete') {
              this.serverLogs = this.serverLogs.filter((l) => l.clientId !== op.clientId)
              this.serverVersion += 1
            }
            this.dropOp(op)
            this.recompute()
            this.persist()
          }
        } finally {
          if (flushing === run) flushing = null
        }
      })()
      flushing = run
      return run
    },
    dropOp(op) {
      this.pending = this.pending.filter((p) => p !== op)
    },
    /** Ein eigenes Workout wurde gelöscht (der Server löscht seine Ergebnisse mit): Einträge und offene Änderungen dazu lokal entfernen. */
    dropWod(wodId) {
      this.hydrate()
      this.serverLogs = this.serverLogs.filter((l) => l.wodId !== wodId)
      this.pending = this.pending.filter((op) => (op.op === 'save' ? op.log?.wodId !== wodId : true))
      this.serverVersion += 1
      this.recompute()
      this.persist()
    },
    /** Kontowechsel/Abmelden: Arbeitsspeicher leeren (die Daten des Kontos bleiben unter seiner UID im Gerätespeicher). */
    reset() {
      epoch += 1
      flushing = null
      refreshing = null
      this.serverLogs = []
      this.pending = []
      this.logs = []
      this.hydrated = false
      this.retryBlocked = false
      this.serverVersion = 0
      this.loaded = false
      this.failed = false
      this.locked = false
      this.lastRefreshAt = 0
    }
  }
})
