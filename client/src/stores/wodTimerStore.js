// Timer für "Your Workout of the Day" (Absprache 07.12.): Vorlauf 10 s, dann je nach Format Countdown, Stoppuhr, EMOM-Minuten
// oder Tabata-Intervalle; Pause erlaubt. Die Zeit wird aus Zeitstempeln gerechnet (nicht gezählt), damit sie bei geschlossenem
// Fenster und im Hintergrund stimmt. Am Ende klingelt - wie beim Pausentimer - der Wecker bzw. die Ersatz-Mitteilung
// (utils/restEndSignal.js), wenn die App nicht vorn ist. Gehört zum Konto: ein zweites Konto sieht den Timer nicht.
import { defineStore } from 'pinia'
import { getWodById } from '@/data/wods'
import { useTimerStore } from '@/stores/timerStore'
import { useRestTimerStore } from '@/stores/restTimerStore'
import { emitTimerSignal, ensureAudioUnlocked } from '@/utils/timerAudio'
import { acquireKeepAwake, releaseKeepAwake } from '@/utils/keepAwakeGuard'
import { alarmSoundFile } from '@/utils/restMelodies'
import { cancelRestEndSignal, scheduleRestEndSignal } from '@/utils/restEndSignal'
import { belongsToActiveAccount, getActiveUid, readPref, removePref, writePref } from '@/utils/userScopedStorage'
import { clampDurationSec, defaultDurationSec, describeTimer, isDurationAdjustable, PREP_SEC, timerDirection } from '@/utils/wodTimerPlan'

const KEY = 'wod-timer-v1'
const TICK_MS = 250
const KEEP_AWAKE_TAG = 'wod-timer'
// Ein gespeicherter Timer, der so lange zurückliegt, wird nicht mehr fortgesetzt
const MAX_AGE_MS = 24 * 60 * 60 * 1000

let tickHandle = null
let lastSegmentKey = null
// Schon gespielte Signale dieses Laufs: der Takt kommt mehrmals pro Sekunde, jedes Signal darf nur einmal erklingen
const played = new Set()

function emptyState() {
  return { status: 'idle', uid: '', wodId: '', durationSec: 0, startedAt: 0, pausedAt: null, finalElapsedMs: 0, savedAt: 0 }
}

function soundConfig() {
  let type = 'box-gong'
  try { type = String(useTimerStore().config?.countdownSoundType ?? 'box-gong') } catch {}
  return { enabled: type !== 'none', type: type === 'none' ? 'box-gong' : type }
}

export const useWodTimerStore = defineStore('wodTimer', {
  state: () => ({ ...emptyState(), nowMs: Date.now(), alarmTexts: { title: '', body: '', stopLabel: '' } }),
  getters: {
    wod: (s) => (s.wodId ? getWodById(s.wodId) : null),
    isActive: (s) => s.status === 'active',
    view() {
      const wod = this.wod
      if (!wod) return describeTimer(null, null, this.nowMs)
      return describeTimer(wod, this, this.nowMs)
    }
  },
  actions: {
    persist() {
      if (this.status === 'idle') { removePref(KEY); return }
      writePref(KEY, JSON.stringify({
        status: this.status, uid: this.uid, wodId: this.wodId, durationSec: this.durationSec,
        startedAt: this.startedAt, pausedAt: this.pausedAt, finalElapsedMs: this.finalElapsedMs, savedAt: Date.now()
      }))
    },
    /** Gespeicherten Stand des aktiven Kontos laden (beim Öffnen der Zeile/des Fensters). Wirft nie. */
    hydrate() {
      if (this.status !== 'idle' && this.uid && this.uid === getActiveUid()) { this.resumeTicking(); return }
      let saved = null
      try { saved = JSON.parse(readPref(KEY) || 'null') } catch { saved = null }
      if (!saved || !getWodById(saved.wodId) || !belongsToActiveAccount(saved) || !['active', 'done'].includes(saved.status)) {
        if (this.status !== 'idle') this.clearMemory()
        return
      }
      if (Date.now() - (Number(saved.savedAt) || 0) > MAX_AGE_MS) { removePref(KEY); return }
      Object.assign(this, emptyState(), {
        status: saved.status, uid: String(saved.uid || getActiveUid() || ''), wodId: saved.wodId,
        durationSec: Number(saved.durationSec) || defaultDurationSec(getWodById(saved.wodId)),
        startedAt: Number(saved.startedAt) || 0, pausedAt: Number.isFinite(saved.pausedAt) ? saved.pausedAt : null,
        finalElapsedMs: Number(saved.finalElapsedMs) || 0, savedAt: Number(saved.savedAt) || 0
      })
      this.nowMs = Date.now()
      lastSegmentKey = null
      played.clear()
      if (this.status === 'active') {
        // Läuft die Zeit schon über das Ende hinaus (App war zu): ohne Ton beenden
        if (!this.pausedAt && this.nowMs >= this.startedAt + this.durationSec * 1000) { this.finishInternal(false); return }
        // Segment ohne Ton als "schon gehört" merken
        const seg = this.view.segment
        lastSegmentKey = seg ? seg.key : null
        this.resumeTicking()
      }
    },
    /** Voreinstellung vor dem Start: Dauer ändern (nur im Leerlauf und nur wo es passt). */
    presetFor(wodId) {
      const wod = getWodById(wodId)
      return wod ? defaultDurationSec(wod) : 0
    },
    adjustPreset(wodId, currentSec, deltaMin) {
      const wod = getWodById(wodId)
      if (!wod || !isDurationAdjustable(wod)) return currentSec
      return clampDurationSec(currentSec + deltaMin * 60)
    },
    setAlarmTexts(texts) {
      this.alarmTexts = { title: String(texts?.title || ''), body: String(texts?.body || ''), stopLabel: String(texts?.stopLabel || '') }
    },
    /** Timer für dieses Workout starten (10 s Vorlauf). false: es läuft schon ein anderer oder es gibt kein Konto. */
    start(wodId, durationSec, now = Date.now()) {
      const wod = getWodById(wodId)
      const uid = getActiveUid()
      if (!wod || !uid) return false
      if (this.status === 'active') return false
      ensureAudioUnlocked()
      Object.assign(this, emptyState(), {
        status: 'active', uid, wodId: wod.id,
        durationSec: isDurationAdjustable(wod) ? clampDurationSec(durationSec || defaultDurationSec(wod)) : defaultDurationSec(wod),
        startedAt: now + PREP_SEC * 1000, pausedAt: null, savedAt: now
      })
      this.nowMs = now
      lastSegmentKey = null
      played.clear()
      this.persist()
      this.resumeTicking()
      this.scheduleEnd()
      return true
    },
    pause(now = Date.now()) {
      if (this.status !== 'active' || this.pausedAt) return
      this.tick(now)
      if (this.status !== 'active') return
      this.pausedAt = now
      this.nowMs = now
      this.stopTicking()
      cancelRestEndSignal().catch(() => {})
      this.persist()
    },
    resume(now = Date.now()) {
      if (this.status !== 'active' || !this.pausedAt) return
      ensureAudioUnlocked()
      // Die Pause verschiebt den Start; so bleibt die verstrichene Zeit stehen
      this.startedAt += now - this.pausedAt
      this.pausedAt = null
      this.nowMs = now
      this.persist()
      this.resumeTicking()
      this.scheduleEnd()
    },
    /** "Fertig" (For time) oder Ende: Stand festhalten. */
    finish(now = Date.now()) {
      if (this.status !== 'active') return
      this.nowMs = now
      this.finishInternal(false, now)
    },
    finishInternal(withSignal, now = Date.now()) {
      const total = this.durationSec * 1000
      const at = this.pausedAt ?? now
      const elapsed = Math.max(0, Math.min(total, at - this.startedAt))
      if (withSignal && !played.has(`wodt:end:${this.startedAt}`)) {
        played.add(`wodt:end:${this.startedAt}`)
        const sound = soundConfig()
        emitTimerSignal({
          eventKey: `wodt:end:${this.startedAt}`, soundEnabled: sound.enabled, soundType: sound.type, kind: 'session-end',
          dueAt: this.startedAt + total
        })
      }
      this.status = 'done'
      this.finalElapsedMs = elapsed
      this.pausedAt = null
      this.stopTicking()
      cancelRestEndSignal().catch(() => {})
      releaseKeepAwake(KEEP_AWAKE_TAG).catch(() => {})
      this.persist()
    },
    /** Abbrechen bzw. nach "Fertig" wieder freigeben (Timer zurücksetzen). */
    clear() {
      const wasActive = this.status !== 'idle'
      this.clearMemory()
      removePref(KEY)
      if (wasActive) cancelRestEndSignal().catch(() => {})
    },
    clearMemory() {
      this.stopTicking()
      Object.assign(this, emptyState())
      lastSegmentKey = null
      played.clear()
      releaseKeepAwake(KEEP_AWAKE_TAG).catch(() => {})
    },
    /** Kontowechsel/Abmelden: Timer des bisherigen Kontos beenden (Wecker zurücknehmen), gespeicherten Stand NICHT anfassen. */
    resetForUserChange() {
      const wasActive = this.status === 'active'
      this.clearMemory()
      if (wasActive) cancelRestEndSignal().catch(() => {})
    },
    scheduleEnd() {
      const wod = this.wod
      if (!wod || this.status !== 'active' || this.pausedAt) return
      let soundId = null
      try { soundId = useRestTimerStore().soundId } catch {}
      scheduleRestEndSignal(this.startedAt + this.durationSec * 1000, {
        title: this.alarmTexts.title, body: this.alarmTexts.body, stopLabel: this.alarmTexts.stopLabel,
        alarmSound: soundId ? alarmSoundFile(soundId) : null
      }).catch(() => {})
      acquireKeepAwake(KEEP_AWAKE_TAG).catch(() => {})
    },
    resumeTicking() {
      if (tickHandle || this.status !== 'active' || this.pausedAt) return
      acquireKeepAwake(KEEP_AWAKE_TAG).catch(() => {})
      tickHandle = setInterval(() => this.tick(), TICK_MS)
    },
    stopTicking() {
      if (tickHandle) clearInterval(tickHandle)
      tickHandle = null
    },
    /** Takt: Anzeige aktualisieren und Töne für Vorlauf, Abschnittswechsel, letzte Sekunden und Ende auslösen. */
    tick(now = Date.now()) {
      if (this.status !== 'active' || this.pausedAt) return
      this.nowMs = now
      const wod = this.wod
      if (!wod) return
      const sound = soundConfig()
      const play = (eventKey, kind, dueAt) => {
        if (played.has(eventKey)) return
        played.add(eventKey)
        emitTimerSignal({ eventKey, soundEnabled: sound.enabled, soundType: sound.type, kind, dueAt })
      }
      const view = describeTimer(wod, this, now)

      if (view.phase === 'prep') {
        const n = view.prepRemainingSec
        if (n >= 1 && n <= 3) play(`wodt:prep:${this.startedAt}:${n}`, `countdown-${n}`, this.startedAt - n * 1000)
        return
      }
      if (view.timedOut) { this.finishInternal(true, now); return }

      const seg = view.segment
      if (seg && seg.key !== lastSegmentKey) {
        const first = lastSegmentKey === null
        lastSegmentKey = seg.key
        const kind = seg.type === 'rest' || seg.type === 'blockRest' ? 'rest-warn' : 'round-start'
        // Beim Start (erstes Segment): Startpfiff; bei Abschnittswechsel: je nach Art
        play(`wodt:seg:${this.startedAt}:${seg.key}`, first ? 'round-start' : kind, this.startedAt)
      }
      // Letzte drei Sekunden bei Countdown-Formaten (bei For time zählt die Stoppuhr aufwärts: keine Ansage)
      if (timerDirection(wod) === 'down') {
        const n = view.remainingSec
        if (n >= 1 && n <= 3) play(`wodt:cd:${this.startedAt}:${n}`, `countdown-${n}`, view.endAt - n * 1000)
      }
    }
  }
})
