// Rückblick-Diashow (Pro): Rückblicke vom Server (api/recap.js), Zustand je Konto im Konto-Speicher
// (utils/userScopedStorage.js). Regeln in utils/recapState.js.
import { defineStore } from 'pinia'
import { fetchRecap } from '@/api/recap'
import { getAuthToken } from '@/utils/authToken'
import { readPref, writePref } from '@/utils/userScopedStorage'
import { RECAP_STATE_PREF } from '@/config/recap'
import { markDone, markOffered, offerTarget, parseRecapState, pendingTarget, serializeRecapState } from '@/utils/recapState'

const MIN_REFRESH_INTERVAL_MS = 10 * 60 * 1000

let inFlight = null
// Zählt Kontowechsel: Antworten einer vor dem Wechsel gestarteten Anfrage gehören zum alten Konto und werden verworfen.
let epoch = 0

export const useRecapStore = defineStore('recap', {
  state: () => ({
    recaps: [],
    next: null,
    loaded: false,
    lastRefreshAt: 0,
    // Zählt Änderungen des gespeicherten Zustands, damit Getter neu rechnen (localStorage ist nicht reaktiv)
    stateVersion: 0,
    // Dashboard: welcher Rückblick gerade im Overlay bzw. in der Diashow offen ist (null = zu)
    overlayMonths: null,
    slideshowMonths: null
  }),
  getters: {
    state(s) {
      void s.stateVersion
      return parseRecapState(readPref(RECAP_STATE_PREF))
    },
    /** Rückblick fürs Overlay (noch nie angeboten) */
    offer() {
      return offerTarget(this.recaps, this.state)
    },
    /** Rückblick hinter dem "!" */
    pending() {
      return pendingTarget(this.recaps, this.state)
    },
    overlayRecap() {
      return this.recaps.find((r) => r.months === this.overlayMonths) || null
    },
    slideshowRecap() {
      return this.recaps.find((r) => r.months === this.slideshowMonths) || null
    }
  },
  actions: {
    /** Nur für Pro aufrufen. @returns {Promise<boolean>} Liste vorhanden? */
    async refresh({ force = false } = {}) {
      if (inFlight) return inFlight
      if (!force && this.loaded && Date.now() - this.lastRefreshAt < MIN_REFRESH_INTERVAL_MS) return true
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return this.loaded
      const myEpoch = epoch
      const request = (async () => {
        try {
          const token = await getAuthToken().catch(() => null)
          const res = await fetchRecap(token)
          if (myEpoch !== epoch) return this.loaded
          if (res.status !== 'ok') return this.loaded
          this.recaps = Array.isArray(res.data?.recaps) ? res.data.recaps : []
          this.next = res.data?.next || null
          this.loaded = true
          this.lastRefreshAt = Date.now()
          return true
        } finally {
          if (inFlight === request) inFlight = null
        }
      })()
      inFlight = request
      return request
    },
    writeState(state) {
      writePref(RECAP_STATE_PREF, serializeRecapState(state))
      this.stateVersion += 1
    },
    /** Das Overlay wird angezeigt: dieser Rückblick gilt als angeboten (erscheint nie ein zweites Mal von selbst). */
    markOffered(months) {
      this.writeState(markOffered(this.state, this.recaps, months))
    },
    /** Diashow angesehen: kein "!" mehr für diesen Rückblick. */
    markWatched(months) {
      this.writeState(markDone(this.state, months))
    },
    openOverlay(months) { this.overlayMonths = months },
    closeOverlay() { this.overlayMonths = null },
    openSlideshow(months) { this.slideshowMonths = months; this.overlayMonths = null },
    closeSlideshow() { this.slideshowMonths = null },
    /** Anderes Konto oder Abmeldung: nichts vom Vorgänger behalten. */
    reset() {
      epoch += 1
      inFlight = null
      this.recaps = []
      this.next = null
      this.loaded = false
      this.lastRefreshAt = 0
      this.overlayMonths = null
      this.slideshowMonths = null
      this.stateVersion += 1
    }
  }
})
