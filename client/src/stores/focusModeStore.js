import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { emitTimerSignal, ensureAudioUnlocked } from '@/utils/timerAudio'

// Fokus-Modus im laufenden Workout (Absprache Jimmy 19.10.): Großansicht, die Satz für Satz durch das Workout führt.
// Dieser Store hält nur den Zustand der Ansicht (aktiv/minimiert) und den Satz-Timer für Zeitübungen
// (z. B. Plank 120 s). Die Pause zwischen den Sätzen bleibt im restTimerStore.
// Vor jedem Zeit-Satz läuft immer ein 10-Sekunden-Countdown (Absprache Jimmy 18.12.), damit man sich in Position
// bringen kann. Die Satzzeit beginnt erst danach.
export const PREP_SECONDS = 10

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
  const nowMs = ref(Date.now())
  let tickId = null

  const visible = computed(() => active.value && !minimized.value)
  const timerRunning = computed(() => endsAt.value > 0)
  const timerStarted = computed(() => endsAt.value > 0 || pausedRemainingMs.value > 0)
  // Restzeit des Countdowns vor dem Satz (0, sobald der Satz läuft).
  const prepRemainingMs = computed(() => {
    if (endsAt.value > 0) return Math.max(0, startsAt.value - nowMs.value)
    return pausedPrepMs.value
  })
  const inPrep = computed(() => timerStarted.value && prepRemainingMs.value > 0)
  // Restzeit des Satzes selbst, ohne den Countdown.
  const remainingMs = computed(() => {
    if (endsAt.value > 0) return Math.max(0, endsAt.value - Math.max(nowMs.value, startsAt.value))
    return Math.max(0, pausedRemainingMs.value - pausedPrepMs.value)
  })

  function stopTick() {
    if (tickId) {
      clearInterval(tickId)
      tickId = null
    }
  }

  function tick() {
    nowMs.value = Date.now()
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

  function startTimer(key, seconds) {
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
    emitPrepSignals()
  }

  function pauseTimer() {
    if (endsAt.value <= 0) return
    const now = Date.now()
    pausedRemainingMs.value = Math.max(0, endsAt.value - now)
    pausedPrepMs.value = Math.max(0, startsAt.value - now)
    endsAt.value = 0
    stopTick()
  }

  function resumeTimer() {
    if (endsAt.value > 0 || pausedRemainingMs.value <= 0) return
    nowMs.value = Date.now()
    endsAt.value = nowMs.value + pausedRemainingMs.value
    startsAt.value = nowMs.value + pausedPrepMs.value
    pausedRemainingMs.value = 0
    pausedPrepMs.value = 0
    startTick()
  }

  /** Zeit während des Satzes anpassen (+/- Sekunden). Mindestens 1 s Restzeit bleibt. */
  function adjustTimer(deltaSec) {
    const delta = Math.round(Number(deltaSec) || 0) * 1000
    if (endsAt.value > 0) {
      endsAt.value = Math.max(Math.max(Date.now(), startsAt.value) + 1000, endsAt.value + delta)
      durationSec.value = Math.max(1, durationSec.value + Math.round(delta / 1000))
      nowMs.value = Date.now()
    } else if (pausedRemainingMs.value > 0) {
      pausedRemainingMs.value = Math.max(pausedPrepMs.value + 1000, pausedRemainingMs.value + delta)
      durationSec.value = Math.max(1, durationSec.value + Math.round(delta / 1000))
    }
  }

  function clearTimer() {
    stopTick()
    timerKey.value = ''
    durationSec.value = 0
    endsAt.value = 0
    startsAt.value = 0
    pausedRemainingMs.value = 0
    pausedPrepMs.value = 0
    lastPrepSecond = null
    finishedKey.value = ''
  }

  function consumeFinished() {
    const key = finishedKey.value
    finishedKey.value = ''
    return key
  }

  return {
    active, minimized, visible,
    timerKey, durationSec, finishedKey, timerRunning, timerStarted, remainingMs, prepRemainingMs, inPrep,
    open, minimize, expand, close,
    startTimer, pauseTimer, resumeTimer, adjustTimer, clearTimer, consumeFinished, tick
  }
})
