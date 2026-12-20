// "Anderes Workout auswählen" bei "Workout des Tages" (Absprache Jimmy 13.12., löst "Anderes vorschlagen" ab): die Wahl aus der
// Liste gilt NUR für den heutigen Tag; morgen gilt wieder der normale Tagesvorschlag (der Zyklus verschiebt sich nicht).
// Gehört zum Konto (readPref/writePref, Schlüssel wod-today-v1:<UID>) und liegt nur auf dem Gerät, der Server ist nicht beteiligt.
import { defineStore } from 'pinia'
import { getWodById } from '@/data/wods'
import { isCustomWodId } from '@/utils/wodCustomBuild'
import { wodDayKey } from '@/utils/wodDaily'
import { getActiveUid, readPref, removePref, writePref } from '@/utils/userScopedStorage'

const KEY = 'wod-today-v1'

export const useWodTodayStore = defineStore('wodToday', {
  state: () => ({ uid: '', day: '', wodId: '' }),
  actions: {
    /** Gespeicherte Wahl des aktiven Kontos laden (nur wenn sie von heute ist und das Workout existiert). */
    hydrate(date = new Date()) {
      let saved = null
      try { saved = JSON.parse(readPref(KEY) || 'null') } catch { saved = null }
      this.uid = getActiveUid()
      if (saved && saved.day === wodDayKey(date) && typeof saved.wodId === 'string' && (getWodById(saved.wodId) || isCustomWodId(saved.wodId))) {
        this.day = saved.day
        this.wodId = saved.wodId
      } else {
        this.day = ''
        this.wodId = ''
      }
    },
    /** Gewähltes Workout für diesen Tag ('' = normaler Vorschlag). Ein anderes Konto oder ein anderer Tag liefert immer ''. */
    pickedFor(date = new Date()) {
      if (this.uid !== getActiveUid()) return ''
      return this.day === wodDayKey(date) ? this.wodId : ''
    },
    /** Dieses Workout für heute festlegen. */
    pick(wodId, date = new Date()) {
      const uid = getActiveUid()
      if (!uid || !getWodById(wodId)) return false
      this.uid = uid
      this.day = wodDayKey(date)
      this.wodId = wodId
      writePref(KEY, JSON.stringify({ day: this.day, wodId }))
      return true
    },
    /** Zurück zum normalen Vorschlag von heute. */
    back() {
      this.day = ''
      this.wodId = ''
      removePref(KEY)
    },
    /** Kontowechsel/Abmelden: nur den Speicher im Arbeitsspeicher leeren (der Stand des Kontos bleibt gespeichert). */
    reset() {
      this.uid = ''
      this.day = ''
      this.wodId = ''
    }
  }
})
