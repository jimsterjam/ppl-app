// „Anderes Workout vorschlagen“ bei „Your Workout of the Day“ (Absprache 07.12.): schiebt den Vorschlag NUR für den heutigen Tag
// um einen Platz weiter; morgen gilt wieder der normale Tagesvorschlag (der Zyklus verschiebt sich nicht). Gehört zum Konto
// (readPref/writePref, Schlüssel wod-skip-v1:<UID>) und liegt nur auf dem Gerät, der Server ist nicht beteiligt.
import { defineStore } from 'pinia'
import { WODS } from '@/data/wods'
import { wodDayKey } from '@/utils/wodDaily'
import { getActiveUid, readPref, removePref, writePref } from '@/utils/userScopedStorage'

const KEY = 'wod-skip-v1'

export const useWodSkipStore = defineStore('wodSkip', {
  state: () => ({ uid: '', day: '', offset: 0 }),
  actions: {
    /** Gespeicherte Wahl des aktiven Kontos laden (nur wenn sie von heute ist). */
    hydrate(date = new Date()) {
      let saved = null
      try { saved = JSON.parse(readPref(KEY) || 'null') } catch { saved = null }
      const today = wodDayKey(date)
      const n = WODS.length
      if (saved && saved.day === today && Number.isInteger(saved.offset) && saved.offset > 0 && saved.offset < n) {
        this.uid = getActiveUid()
        this.day = today
        this.offset = saved.offset
      } else {
        this.uid = getActiveUid()
        this.day = ''
        this.offset = 0
      }
    },
    /** Verschiebung für diesen Tag (0 = normaler Vorschlag). Ein anderes Konto oder ein anderer Tag liefert immer 0. */
    offsetFor(date = new Date()) {
      if (this.uid !== getActiveUid()) return 0
      return this.day === wodDayKey(date) ? this.offset : 0
    },
    /** Nächsten Vorschlag zeigen; nach einer vollen Runde wieder der ursprüngliche. `size` = Länge der Vorschlagsliste (Free: nur die freien). */
    skip(date = new Date(), size = WODS.length) {
      const uid = getActiveUid()
      if (!uid) return false
      const current = this.offsetFor(date)
      const next = (current + 1) % Math.max(1, size)
      this.uid = uid
      this.day = wodDayKey(date)
      this.offset = next
      this.persist()
      return true
    },
    /** Zurück zum normalen Vorschlag von heute. */
    back() {
      this.day = ''
      this.offset = 0
      removePref(KEY)
    },
    persist() {
      if (this.offset === 0) { removePref(KEY); return }
      writePref(KEY, JSON.stringify({ day: this.day, offset: this.offset }))
    },
    /** Kontowechsel/Abmelden: nur den Speicher im Arbeitsspeicher leeren (der Stand des Kontos bleibt gespeichert). */
    reset() {
      this.uid = ''
      this.day = ''
      this.offset = 0
    }
  }
})
