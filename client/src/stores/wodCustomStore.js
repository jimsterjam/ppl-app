// Eigene Workouts aus dem Baukasten (Pro). Der Server ist die Quelle (api/wodCustom.js); der zuletzt geladene Stand liegt je
// Konto im Gerätespeicher (utils/customWodRegistry.js, Schlüssel wod-custom-v1:<UID>), damit Timer, Verlauf und Statistik die
// Workouts auch offline finden. Speichern und Löschen brauchen bewusst Netz (kein Warteschlangen-Zustand für Definitionen):
// geht es schief, bleibt der Entwurf im Baukasten stehen und der Nutzer sieht die Meldung.
import { defineStore } from 'pinia'
import { deleteWodCustom, listWodCustom, saveWodCustom } from '@/api/wodCustom'
import { createAccountGuard } from '@/utils/accountGuard'
import { getAuthToken } from '@/utils/authToken'
import { customWodDefinitions, getCustomWod, resetCustomWodRegistry, setCustomWodDefinitions } from '@/utils/customWodRegistry'
import { draftToPayload } from '@/utils/wodCustomBuild'
import { getActiveUid } from '@/utils/userScopedStorage'
import { useWodStore } from '@/stores/wodStore'

const MIN_REFRESH_INTERVAL_MS = 2 * 60 * 1000
let epoch = 0
let refreshing = null

export const useWodCustomStore = defineStore('wodCustom', {
  state: () => ({ loaded: false, failed: false, lastRefreshAt: 0 }),
  getters: {
    /** Eigene Workouts des aktiven Kontos (Definitionen vom Server, älteste zuerst). */
    definitions: () => customWodDefinitions()
  },
  actions: {
    /** Vom Server laden. @returns {Promise<boolean>} geladen? */
    async refresh({ force = false } = {}) {
      if (!getActiveUid()) return false
      if (refreshing) return refreshing
      if (!force && this.loaded && Date.now() - this.lastRefreshAt < MIN_REFRESH_INTERVAL_MS) return true
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return this.loaded
      const myEpoch = epoch
      const guard = createAccountGuard()
      const request = (async () => {
        try {
          const token = await getAuthToken().catch(() => null)
          if (myEpoch !== epoch || !guard.isStillActive() || !guard.tokenMatches(token)) return false
          const res = await listWodCustom(token)
          if (myEpoch !== epoch || !guard.isStillActive()) return false
          if (res.status !== 'ok' || !Array.isArray(res.data)) {
            // Kein Pro (403) oder Fehler: der zuletzt gespeicherte Stand bleibt stehen
            if (!this.loaded) this.failed = res.status !== 'locked' && !customWodDefinitions().length
            return false
          }
          setCustomWodDefinitions(res.data)
          this.loaded = true
          this.failed = false
          this.lastRefreshAt = Date.now()
          return true
        } finally {
          if (refreshing === request) refreshing = null
        }
      })()
      refreshing = request
      return request
    },
    /**
     * Entwurf speichern (neu oder geändert, nach wodId).
     * @returns {Promise<{ status: 'ok', wod: object } | { status: 'locked'|'invalid'|'limit'|'formatLocked'|'rate_limited'|'error'|'account' }>}
     */
    async save(draft) {
      const uid = getActiveUid()
      if (!uid) return { status: 'account' }
      const guard = createAccountGuard()
      const token = await getAuthToken().catch(() => null)
      if (!guard.isStillActive() || !guard.tokenMatches(token)) return { status: 'account' }
      const res = await saveWodCustom(token, draft.wodId, draftToPayload(draft))
      if (!guard.isStillActive()) return { status: 'account' }
      if (res.status !== 'ok' || !res.data?.wodId) return { status: res.status === 'ok' ? 'error' : res.status }
      const rest = customWodDefinitions().filter((d) => d.wodId !== res.data.wodId)
      // Neue am Ende, geänderte an ihrer Stelle (Reihenfolge wie vom Server: älteste zuerst)
      const index = customWodDefinitions().findIndex((d) => d.wodId === res.data.wodId)
      const next = index >= 0 ? [...rest.slice(0, index), res.data, ...rest.slice(index)] : [...rest, res.data]
      setCustomWodDefinitions(next)
      return { status: 'ok', wod: getCustomWod(res.data.wodId) }
    },
    /** Löschen (der Server löscht die Ergebnisse dazu mit). @returns {Promise<'ok'|'locked'|'rate_limited'|'error'|'account'>} */
    async remove(wodId) {
      const uid = getActiveUid()
      if (!uid) return 'account'
      const guard = createAccountGuard()
      const token = await getAuthToken().catch(() => null)
      if (!guard.isStillActive() || !guard.tokenMatches(token)) return 'account'
      const res = await deleteWodCustom(token, wodId)
      if (!guard.isStillActive()) return 'account'
      if (res.status !== 'ok' && res.status !== 'not_found') return res.status
      setCustomWodDefinitions(customWodDefinitions().filter((d) => d.wodId !== wodId))
      useWodStore().dropWod(wodId)
      return 'ok'
    },
    /** Kontowechsel/Abmelden: Arbeitsspeicher leeren (der Stand des Kontos bleibt unter seiner UID im Gerätespeicher). */
    reset() {
      epoch += 1
      refreshing = null
      this.loaded = false
      this.failed = false
      this.lastRefreshAt = 0
      resetCustomWodRegistry()
    }
  }
})
