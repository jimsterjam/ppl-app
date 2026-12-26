import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { emitTimerSignal, ensureAudioUnlocked } from '@/utils/timerAudio'
import { belongsToActiveAccount, getActiveUid } from '@/utils/userScopedStorage'

// Fokus-Modus im laufenden Workout (Absprache Jimmy 19.10.): Großansicht, die Satz für Satz durch das Workout führt.
// Dieser Store hält nur den Zustand der Ansicht (aktiv/minimiert) und den Satz-Timer für Zeitübungen
// (z. B. Plank 120 s). Die Pause zwischen den Sätzen bleibt im restTimerStore.
// Vor jedem Zeit-Satz läuft immer ein 10-Sekunden-Countdown (Absprache Jimmy 18.12.), damit man sich in Position
// bringen kann. Die Satzzeit beginnt erst danach.
export const PREP_SECONDS = 10
// Satz-Timer überlebt Seitenwechsel und App-Neustart (Fund 24.12.: Timer sprang beim Menüwechsel auf Start zurück).
const TIMER_STATE_BASE = 'ppl_focus_set_timer_v1'
// Pausierter/gemerkter Timer älter als ein Training gehört zu einem anderen Workout.
export const TIMER_STATE_MAX_AGE_MS = 6 * 60 * 60 * 1000
// Je Konto ein eigener Eintrag (Absprache: Zustände gehören zum Konto, nicht zum Gerät).
const timerStateKey = () => `${TIMER_STATE_BASE}:${getActiveUid() || ''}`

export const useFocusModeStore = defineStore('focusMode', () => {
  const active = ref(false)
  const minimized = ref(false)

  // Satz-Timer (Zeitübungen): gehört zu genau einem Satz (`timerKey` = "exIndex:rowIndex").
  const timerKey = ref('')
  const durationSec = ref(0)
  const endsAt = ref(0)
  const startsAt = ref(0)
  const pausedPrepMs = ref(0)
  let lastPrepSecond = null
  const pausedRemainingMs = ref(0)
  const finishedKey = ref('')
  // Stoppuhr (Absprache Jimmy 25.12., z. B. Stationary Bike): zählt hoch, ohne Vorlauf und ohne automatisches Satzende.
  // `upTargetSec` > 0 = Herunterzählen mit Ziel (der Satz endet am Ziel von selbst), 0 = offen hochzählen.
  const countUp = ref(false)
  const upTargetSec = ref(0)
  const upAccumMs = ref(0)
  const upStartedAt = ref(0)
  let lastUpCueSecond = null
  const nowMs = ref(Date.now())
  let tickId = null

  const visible = computed(() => active.value && !minimized.value)
  const timerRunning = computed(() => endsAt.value > 0 || upStartedAt.value > 0)
  const timerStarted = computed(() => endsAt.value > 0 || pausedRemainingMs.value > 0 || countUp.value)
  const upElapsedMs = computed(() => upAccumMs.value + (upStartedAt.value > 0 ? Math.max(0, nowMs.value - upStartedAt.value) : 0))
  // Restzeit des Countdowns vor dem Satz (0, sobald der Satz läuft).
  const prepRemainingMs = computed(() => {
    // Stoppuhr: Vorlauf = Zeit bis zum (späteren) Startzeitpunkt der Uhr
    if (countUp.value) {
      if (upStartedAt.value <= 0) return pausedPrepMs.value // pausiert im Vorlauf
      return upStartedAt.value > nowMs.value ? upStartedAt.value - nowMs.value : 0
    }
    if (endsAt.value > 0) return Math.max(0, startsAt.value - nowMs.value)
    return pausedPrepMs.value
  })
  const inPrep = computed(() => timerStarted.value && prepRemainingMs.value > 0)
  // Restzeit des Satzes selbst, ohne den Countdown.
  const remainingMs = computed(() => {
    if (endsAt.value > 0) return Math.max(0, endsAt.value - Math.max(nowMs.value, startsAt.value))
    return Math.max(0, pausedRemainingMs.value - pausedPrepMs.value)
  })

  // Workout, zu dem der Satz-Timer gehört (setzt die Workout-Ansicht); verhindert, dass ein Timer in ein anderes
  // Workout oder Konto "wandert" (Satzschlüssel wie "0:0" wiederholen sich in jedem Workout).
  let ownerWorkoutId = ''
  function bindWorkout(id) {
    ownerWorkoutId = String(id || '')
    if (timerStarted.value) persistTimer()
  }

  function persistTimer(hadTimer = false) {
    try {
      if (!timerKey.value || (endsAt.value <= 0 && pausedRemainingMs.value <= 0 && !countUp.value)) {
        // Ein leerer Speicher-Zustand löscht den gemerkten Timer NICHT: ein suspendierter Timer eines anderen
        // Workouts muss andere Ansichten (close()) überleben. Gelöscht wird über removeSavedTimer() bzw. clearTimer().
        if (hadTimer) localStorage.removeItem(timerStateKey())
        return
      }
      localStorage.setItem(timerStateKey(), JSON.stringify({
        uid: getActiveUid(),
        savedAt: Date.now(),
        workoutId: ownerWorkoutId,
        timerKey: timerKey.value,
        durationSec: durationSec.value,
        endsAt: endsAt.value,
        startsAt: startsAt.value,
        pausedRemainingMs: pausedRemainingMs.value,
        pausedPrepMs: pausedPrepMs.value,
        countUp: countUp.value,
        upTargetSec: upTargetSec.value,
        upAccumMs: upAccumMs.value,
        upStartedAt: upStartedAt.value
      }))
    } catch {}
  }

  /** Workout wirklich beendet/abgebrochen: gemerkten Timer entfernen (auch den eines suspendierten Timers). */
  function removeSavedTimer() {
    cancelAwayEndSignal()
    try { localStorage.removeItem(timerStateKey()) } catch {}
  }

  /**
   * Beim Öffnen des Workouts: laufenden bzw. pausierten Satz-Timer wiederherstellen. Abgelaufene Timer, Timer eines
   * anderen Kontos oder Workouts und Timer zu einem Satz, den es nicht (mehr) gibt, werden verworfen.
   */
  function restoreTimer(workoutId = '', workoutKeyOk = () => true) {
    if (timerKey.value) return timerStarted.value
    try {
      const saved = JSON.parse(localStorage.getItem(timerStateKey()) || 'null')
      if (saved && !(Date.now() - Number(saved.savedAt) <= TIMER_STATE_MAX_AGE_MS)) {
        localStorage.removeItem(timerStateKey())
        return false
      }
      // Stoppuhr: läuft über den Startzeitpunkt weiter (auch während die Ansicht weg war), kein automatisches Ende.
      if (saved && saved.countUp) {
        if (!belongsToActiveAccount(saved) || !saved.timerKey) {
          localStorage.removeItem(timerStateKey())
          return false
        }
        if (String(saved.workoutId || '') !== String(workoutId || '') || !workoutKeyOk(saved.timerKey)) return false
        cancelAwayEndSignal()
        ownerWorkoutId = String(saved.workoutId || '')
        timerKey.value = String(saved.timerKey)
        countUp.value = true
        upTargetSec.value = Math.max(0, Number(saved.upTargetSec) || 0)
        upAccumMs.value = Math.max(0, Number(saved.upAccumMs) || 0)
        upStartedAt.value = Number(saved.upStartedAt) > 0 ? Number(saved.upStartedAt) : 0
        // Pause im Vorlauf: Rest des Vorlaufs mit wiederherstellen; läuft der Vorlauf, auch seinen Startzeitpunkt (Zähltöne)
        pausedPrepMs.value = upStartedAt.value > 0 ? 0 : Math.max(0, Number(saved.pausedPrepMs) || 0)
        startsAt.value = upStartedAt.value > 0 ? upStartedAt.value : 0
        nowMs.value = Date.now()
        // Während der Abwesenheit abgelaufen: Satz gilt als gemacht (wie beim Haltezeit-Timer), kein Neustart.
        if (upTargetSec.value > 0 && upElapsedMs.value >= upTargetSec.value * 1000) {
          const target = upTargetSec.value
          localStorage.removeItem(timerStateKey())
          resetStopwatch()
          timerKey.value = ''
          durationSec.value = target
          finishedKey.value = String(saved.timerKey)
          return false
        }
        finishedKey.value = ''
        if (upStartedAt.value > 0) startTick()
        return true
      }
      const running = saved && saved.endsAt > Date.now()
      const paused = saved && !saved.endsAt && saved.pausedRemainingMs > 0
      // Während der Abwesenheit abgelaufen: Satz gilt als gemacht (Abschluss über finishedKey), kein Neustart.
      if (
        saved && belongsToActiveAccount(saved) && saved.timerKey && saved.endsAt > 0 && saved.endsAt <= Date.now() &&
        String(saved.workoutId || '') === String(workoutId || '') && workoutKeyOk(saved.timerKey)
      ) {
        cancelAwayEndSignal()
        localStorage.removeItem(timerStateKey())
        durationSec.value = Number(saved.durationSec) || 0
        finishedKey.value = String(saved.timerKey)
        return false
      }
      if (!saved) return false
      // Defekt oder ohne Restzeit: wegräumen. Gehört er nur zu einem anderen Workout/Satz/Konto: stehen lassen,
      // damit eine fremde Ansicht den Timer des eigentlichen Workouts nicht löscht.
      const expiredOther = saved.endsAt > 0 && saved.endsAt <= Date.now() && belongsToActiveAccount(saved) && !!saved.timerKey
      if (expiredOther) return false
      if (!belongsToActiveAccount(saved) || !saved.timerKey || !(running || paused)) {
        localStorage.removeItem(timerStateKey())
        return false
      }
      if (String(saved.workoutId || '') !== String(workoutId || '') || !workoutKeyOk(saved.timerKey)) return false
      cancelAwayEndSignal()
      ownerWorkoutId = String(saved.workoutId || '')
      timerKey.value = String(saved.timerKey)
      durationSec.value = Number(saved.durationSec) || 0
      endsAt.value = running ? Number(saved.endsAt) : 0
      startsAt.value = running ? Number(saved.startsAt) || 0 : 0
      pausedRemainingMs.value = paused ? Number(saved.pausedRemainingMs) : 0
      pausedPrepMs.value = paused ? Number(saved.pausedPrepMs) || 0 : 0
      finishedKey.value = ''
      lastPrepSecond = null
      if (running) startTick()
      return true
    } catch {
      return false
    }
  }

  function stopTick() {
    if (tickId) {
      clearInterval(tickId)
      tickId = null
    }
  }

  function tick() {
    nowMs.value = Date.now()
    if (countUp.value) {
      if (startsAt.value > 0 && upStartedAt.value > 0) emitPrepSignals()
      // Herunterzählen (wie der Timer im Dashboard): Zähltöne 3-2-1, am Ziel Endsignal und der Satz ist beendet.
      if (upTargetSec.value > 0) {
        const targetMs = upTargetSec.value * 1000
        const leftSec = Math.ceil((targetMs - upElapsedMs.value) / 1000)
        if (leftSec >= 1 && leftSec <= 3 && leftSec !== lastUpCueSecond) {
          lastUpCueSecond = leftSec
          emitTimerSignal({
            eventKey: `set-up-countdown-${timerKey.value}-${upStartedAt.value}-${leftSec}`,
            soundEnabled: true,
            kind: `countdown-${leftSec}`,
            dueAt: nowMs.value + (targetMs - upElapsedMs.value) - leftSec * 1000
          })
        }
        if (upElapsedMs.value >= targetMs) finishStopwatch()
      }
      return
    }
    if (endsAt.value > 0 && nowMs.value >= endsAt.value) {
      finishTimer()
      return
    }
    if (endsAt.value > 0) emitPrepSignals()
  }

  // Zähltöne 3-2-1 am Ende des Countdowns, dann das Startsignal.
  function emitPrepSignals() {
    const left = Math.ceil((startsAt.value - nowMs.value) / 1000)
    if (left === lastPrepSecond) return
    const prev = lastPrepSecond
    lastPrepSecond = left
    const key = timerKey.value
    if (left >= 1 && left <= 3) {
      emitTimerSignal({
        eventKey: `set-prep-${key}-${startsAt.value}-${left}`,
        soundEnabled: true,
        kind: `countdown-${left}`,
        dueAt: startsAt.value - left * 1000
      })
    } else if (left <= 0 && prev !== null && prev > 0) {
      emitTimerSignal({
        eventKey: `set-start-${key}-${startsAt.value}`,
        soundEnabled: true,
        kind: 'round-start',
        dueAt: startsAt.value
      })
    }
  }

  function startTick() {
    nowMs.value = Date.now()
    if (tickId) return
    tickId = setInterval(tick, 250)
  }

  function finishTimer() {
    const key = timerKey.value
    // Geplantes Satzende: kam die App erst später aus dem Hintergrund zurück, bleibt der verspätete Ton aus
    const dueAt = endsAt.value || null
    endsAt.value = 0
    startsAt.value = 0
    pausedRemainingMs.value = 0
    pausedPrepMs.value = 0
    stopTick()
    removeSavedTimer()
    finishedKey.value = key
    emitTimerSignal({ eventKey: `set-end-${key}-${Date.now()}`, soundEnabled: true, kind: 'rest-end', dueAt })
  }

  function open() {
    active.value = true
    minimized.value = false
  }

  function minimize() {
    minimized.value = true
  }

  function expand() {
    if (active.value) minimized.value = false
  }

  function close() {
    active.value = false
    minimized.value = false
    clearTimer()
  }

  /**
   * Ansicht verlassen (Seitenwechsel): Großansicht schließen, den Satz-Timer aber im Speicher des Geräts behalten
   * (er läuft über endsAt weiter). Im Arbeitsspeicher wird er geleert; `restoreTimer` prüft Konto, Workout und Satz.
   */
  // Endet der Satz, während die Ansicht weg ist (Menüwechsel), bleibt der Ton nicht aus: ein einmaliger Timer meldet
  // das Satzende; die Rückkehr (restoreTimer) wertet den Satz dann als beendet.
  let awayEndHandle = null
  function cancelAwayEndSignal() {
    if (awayEndHandle) {
      clearTimeout(awayEndHandle)
      awayEndHandle = null
    }
  }
  function scheduleAwayEndSignal() {
    cancelAwayEndSignal()
    // Stoppuhr mit Ziel: Endsignal zum Ziel auch bei Menüwechsel (gleicher Schlüssel wie finishStopwatch)
    if (countUp.value && upTargetSec.value > 0 && upStartedAt.value > 0) {
      const stopAt = upStartedAt.value + Math.max(0, upTargetSec.value * 1000 - upAccumMs.value)
      const swKey = timerKey.value
      awayEndHandle = setTimeout(() => {
        awayEndHandle = null
        emitTimerSignal({ eventKey: `set-up-end-${swKey}-${stopAt}`, soundEnabled: true, kind: 'session-end', dueAt: stopAt })
      }, Math.max(0, stopAt - Date.now()))
      return
    }
    if (endsAt.value <= 0) return
    const dueAt = endsAt.value
    const key = timerKey.value
    awayEndHandle = setTimeout(() => {
      awayEndHandle = null
      emitTimerSignal({ eventKey: `set-end-${key}-${dueAt}`, soundEnabled: true, kind: 'rest-end', dueAt })
    }, Math.max(0, dueAt - Date.now()))
  }

  function suspend() {
    active.value = false
    minimized.value = false
    persistTimer()
    stopTick()
    scheduleAwayEndSignal()
    timerKey.value = ''
    durationSec.value = 0
    endsAt.value = 0
    startsAt.value = 0
    pausedRemainingMs.value = 0
    pausedPrepMs.value = 0
    resetStopwatch()
    lastPrepSecond = null
    finishedKey.value = ''
  }

  /** Ziel der Stoppuhr erreicht: Endsignal, der Satz zählt mit der Zielzeit als beendet (Abschluss über finishedKey). */
  function finishStopwatch() {
    const key = timerKey.value
    const target = upTargetSec.value
    stopTick()
    removeSavedTimer()
    resetStopwatch()
    durationSec.value = target
    finishedKey.value = key
    emitTimerSignal({ eventKey: `set-up-end-${key}-${Date.now()}`, soundEnabled: true, kind: 'session-end', dueAt: null })
  }

  function resetStopwatch() {
    countUp.value = false
    upTargetSec.value = 0
    upAccumMs.value = 0
    upStartedAt.value = 0
    lastUpCueSecond = null
  }

  /** Stoppuhr starten (ohne Vorlauf). `targetSeconds` > 0: Herunterzählen mit Ziel, 0: offen hochzählen. */
  function startStopwatch(key, targetSeconds = 0) {
    cancelAwayEndSignal()
    ensureAudioUnlocked()
    timerKey.value = String(key)
    endsAt.value = 0
    startsAt.value = 0
    pausedRemainingMs.value = 0
    pausedPrepMs.value = 0
    durationSec.value = 0
    finishedKey.value = ''
    countUp.value = true
    upTargetSec.value = Math.max(0, Math.round(Number(targetSeconds) || 0))
    upAccumMs.value = 0
    lastUpCueSecond = null
    nowMs.value = Date.now()
    // Wie bei der Haltezeit läuft vor dem Start ein 10-Sekunden-Vorlauf (Jim 26.12.): die Uhr beginnt erst danach.
    startsAt.value = nowMs.value + PREP_SECONDS * 1000
    upStartedAt.value = startsAt.value
    lastPrepSecond = null
    startTick()
    persistTimer()
    emitPrepSignals()
  }

  function startTimer(key, seconds) {
    resetStopwatch()
    cancelAwayEndSignal()
    const sec = Math.max(1, Math.round(Number(seconds) || 0))
    ensureAudioUnlocked()
    timerKey.value = String(key)
    durationSec.value = sec
    pausedRemainingMs.value = 0
    finishedKey.value = ''
    pausedPrepMs.value = 0
    nowMs.value = Date.now()
    startsAt.value = nowMs.value + PREP_SECONDS * 1000
    endsAt.value = startsAt.value + sec * 1000
    lastPrepSecond = null
    startTick()
    persistTimer()
    emitPrepSignals()
  }

  function pauseTimer() {
    if (countUp.value) {
      if (upStartedAt.value <= 0) return
      const nowPause = Date.now()
      // Pause im Vorlauf: Rest des Vorlaufs merken, beim Weiter läuft er zu Ende
      pausedPrepMs.value = Math.max(0, upStartedAt.value - nowPause)
      upAccumMs.value = upAccumMs.value + Math.max(0, nowPause - upStartedAt.value)
      upStartedAt.value = 0
      startsAt.value = 0
      stopTick()
      persistTimer()
      return
    }
    if (endsAt.value <= 0) return
    const now = Date.now()
    pausedRemainingMs.value = Math.max(0, endsAt.value - now)
    pausedPrepMs.value = Math.max(0, startsAt.value - now)
    endsAt.value = 0
    stopTick()
    persistTimer()
  }

  function resumeTimer() {
    if (countUp.value) {
      if (upStartedAt.value > 0 || !timerKey.value) return
      nowMs.value = Date.now()
      upStartedAt.value = nowMs.value + pausedPrepMs.value
      startsAt.value = pausedPrepMs.value > 0 ? upStartedAt.value : 0
      pausedPrepMs.value = 0
      lastPrepSecond = null
      startTick()
      persistTimer()
      return
    }
    if (endsAt.value > 0 || pausedRemainingMs.value <= 0) return
    nowMs.value = Date.now()
    endsAt.value = nowMs.value + pausedRemainingMs.value
    startsAt.value = nowMs.value + pausedPrepMs.value
    pausedRemainingMs.value = 0
    pausedPrepMs.value = 0
    startTick()
    persistTimer()
  }

  /** Zeit während des Satzes anpassen (+/- Sekunden). Mindestens 1 s Restzeit bleibt. */
  function adjustTimer(deltaSec) {
    if (countUp.value) {
      // Nur mit Ziel: Ziel verschieben (mindestens 10 Sekunden).
      if (upTargetSec.value > 0) {
        upTargetSec.value = Math.max(10, upTargetSec.value + Math.round(Number(deltaSec) || 0))
        nowMs.value = Date.now()
        lastUpCueSecond = null
        persistTimer()
      }
      return
    }
    const delta = Math.round(Number(deltaSec) || 0) * 1000
    if (endsAt.value > 0) {
      endsAt.value = Math.max(Math.max(Date.now(), startsAt.value) + 1000, endsAt.value + delta)
      durationSec.value = Math.max(1, durationSec.value + Math.round(delta / 1000))
      nowMs.value = Date.now()
    } else if (pausedRemainingMs.value > 0) {
      pausedRemainingMs.value = Math.max(pausedPrepMs.value + 1000, pausedRemainingMs.value + delta)
      durationSec.value = Math.max(1, durationSec.value + Math.round(delta / 1000))
    }
    persistTimer()
  }

  function clearTimer() {
    const hadTimer = !!timerKey.value
    stopTick()
    timerKey.value = ''
    durationSec.value = 0
    endsAt.value = 0
    startsAt.value = 0
    pausedRemainingMs.value = 0
    pausedPrepMs.value = 0
    resetStopwatch()
    lastPrepSecond = null
    finishedKey.value = ''
    persistTimer(hadTimer)
  }

  function consumeFinished() {
    const key = finishedKey.value
    finishedKey.value = ''
    return key
  }

  return {
    active, minimized, visible,
    timerKey, durationSec, finishedKey, timerRunning, timerStarted, remainingMs, prepRemainingMs, inPrep,
    countUp, upTargetSec, upElapsedMs, startStopwatch,
    open, minimize, expand, close, suspend, restoreTimer, bindWorkout, removeSavedTimer,
    startTimer, pauseTimer, resumeTimer, adjustTimer, clearTimer, consumeFinished, tick
  }
})
