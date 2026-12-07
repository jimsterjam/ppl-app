// Zeitlogik des Workout-Timers bei "Your Workout of the Day" (Absprache 07.12.). Rein rechnerisch, ohne Uhr und ohne Ton:
// aus dem Workout und der verstrichenen Zeit ergibt sich, wo man gerade ist. Die Uhr (Zeitstempel) steckt im Speicher
// stores/wodTimerStore.js, damit der Timer im Hintergrund oder bei geschlossenem Fenster richtig weiterläuft.
//
//   AMRAP     Countdown über die ganze Dauer
//   For time  Stoppuhr aufwärts, Zeitlimit (Time Cap) als Obergrenze
//   EMOM      Countdown, jede Minute ein neuer Abschnitt mit der Aufgabe der Minute (reihum)
//   Tabata    Arbeit/Pause je Runde, zwischen den Blöcken eine längere Pause

export const PREP_SEC = 10 // Vorlauf vor dem Start (Absprache 07.12.)
export const MIN_DURATION_MIN = 1
export const MAX_DURATION_MIN = 60

/** Voreingestellte Dauer in Sekunden (Dauer des Workouts bzw. Time Cap). */
export function defaultDurationSec(wod) {
  if (!wod) return 0
  if (wod.format === 'forTime') return (Number(wod.timeCapMin) || 0) * 60
  if (wod.format === 'tabata') return tabataTotalSec(wod)
  return (Number(wod.durationMin) || 0) * 60
}

/** Anpassen der Dauer per Plus/Minus: bei Tabata fest (feste Intervalle). */
export function isDurationAdjustable(wod) {
  return !!wod && wod.format !== 'tabata'
}

export function clampDurationSec(sec) {
  const minutes = Math.round((Number(sec) || 0) / 60)
  return Math.max(MIN_DURATION_MIN, Math.min(MAX_DURATION_MIN, minutes)) * 60
}

function tabataParts(wod) {
  const t = wod?.tabata || {}
  const work = Number(t.workSec) || 20
  const rest = Number(t.restSec) || 10
  const rounds = Number(t.rounds) || 8
  const between = Number(t.betweenBlocksSec) || 0
  const blockLen = rounds * (work + rest)
  const total = (Number(wod?.durationMin) || 0) * 60
  // So viele Blöcke, wie in die vorgegebene Dauer passen (9 Min = 2 Blöcke à 4 Min + 1 Min Pause)
  const blocks = Math.max(1, Math.floor((total + between) / (blockLen + between)))
  return { work, rest, rounds, between, blockLen, blocks }
}

export function tabataTotalSec(wod) {
  const { blockLen, blocks, between } = tabataParts(wod)
  return blocks * blockLen + (blocks - 1) * between
}

/** @returns {'up'|'down'} For time läuft aufwärts, alle anderen abwärts */
export function timerDirection(wod) {
  return wod?.format === 'forTime' ? 'up' : 'down'
}

/**
 * Abschnitt zur Sekunde `t` (ab Start, ohne Vorlauf).
 * @returns {{ key: string, type: 'run'|'minute'|'work'|'rest'|'blockRest', minute?: number, minutes?: number, slot?: number,
 *   round?: number, rounds?: number, block?: number, blocks?: number, untilNextSec: number }}
 */
export function segmentAt(wod, durationSec, t) {
  const sec = Math.max(0, Number(t) || 0)
  if (wod?.format === 'emom') {
    const minute = Math.floor(sec / 60)
    const slots = wod.minutes?.length || 1
    return {
      key: `minute:${minute}`, type: 'minute', startSec: minute * 60, lengthSec: 60, minute: minute + 1, minutes: Math.round(durationSec / 60),
      slot: minute % slots, untilNextSec: 60 - (sec - minute * 60)
    }
  }
  if (wod?.format === 'tabata') {
    const p = tabataParts(wod)
    const period = p.blockLen + p.between
    const block = Math.min(p.blocks - 1, Math.floor(sec / period))
    const within = sec - block * period
    if (within >= p.blockLen) {
      return { key: `blockRest:${block}`, type: 'blockRest', startSec: block * period + p.blockLen, lengthSec: p.between, block: block + 1, blocks: p.blocks, untilNextSec: period - within }
    }
    const round = Math.floor(within / (p.work + p.rest))
    const inRound = within - round * (p.work + p.rest)
    const working = inRound < p.work
    return {
      key: `${working ? 'work' : 'rest'}:${block}:${round}`, type: working ? 'work' : 'rest',
      startSec: block * period + round * (p.work + p.rest) + (working ? 0 : p.work),
      lengthSec: working ? p.work : p.rest,
      round: round + 1, rounds: p.rounds, block: block + 1, blocks: p.blocks,
      untilNextSec: working ? p.work - inRound : p.work + p.rest - inRound
    }
  }
  return { key: 'run', type: 'run', startSec: 0, lengthSec: durationSec, untilNextSec: Math.max(0, durationSec - sec) }
}

/**
 * Anzeige zum Zeitpunkt `now`.
 * @param {object} wod
 * @param {{ status: string, startedAt: number, pausedAt: number|null, durationSec: number, finalElapsedMs?: number }} state
 *   startedAt = Zeitpunkt, an dem der Vorlauf endet und die Zeit zu zählen beginnt (ms seit 1970)
 * @returns {{ phase: 'idle'|'prep'|'running'|'paused'|'done', prepRemainingSec: number, elapsedSec: number, remainingSec: number,
 *   displaySec: number, direction: 'up'|'down', segment: object|null, endAt: number|null, timedOut: boolean }}
 */
export function describeTimer(wod, state, now) {
  const direction = timerDirection(wod)
  const durationSec = Number(state?.durationSec) || defaultDurationSec(wod)
  const base = { prepRemainingSec: 0, elapsedSec: 0, remainingSec: durationSec, displaySec: direction === 'down' ? durationSec : 0, direction, segment: null, endAt: null, timedOut: false }
  if (!state || state.status === 'idle') return { phase: 'idle', ...base }
  if (state.status === 'done') {
    const elapsed = Math.max(0, Math.min(durationSec, Math.floor((Number(state.finalElapsedMs) || 0) / 1000)))
    return {
      ...base, phase: 'done', elapsedSec: elapsed, remainingSec: Math.max(0, durationSec - elapsed),
      displaySec: direction === 'down' ? Math.max(0, durationSec - elapsed) : elapsed, timedOut: (Number(state.finalElapsedMs) || 0) >= durationSec * 1000
    }
  }
  const at = state.pausedAt ?? now
  const elapsedMs = at - state.startedAt
  const endAt = state.startedAt + durationSec * 1000
  if (elapsedMs < 0) {
    // Auch pausiert im Vorlauf zeigt die Anzeige die Vorlauf-Sekunden (nicht die volle Dauer)
    const prepRemainingSec = Math.ceil(-elapsedMs / 1000)
    return { ...base, phase: state.pausedAt ? 'paused' : 'prep', prepRemainingSec, displaySec: prepRemainingSec, endAt, segment: null }
  }
  const elapsedSec = Math.min(durationSec, elapsedMs / 1000)
  const remainingSec = Math.max(0, durationSec - elapsedSec)
  return {
    ...base,
    phase: state.pausedAt ? 'paused' : 'running',
    elapsedSec: Math.floor(elapsedSec),
    remainingSec: Math.ceil(remainingSec),
    displaySec: direction === 'down' ? Math.ceil(remainingSec) : Math.floor(elapsedSec),
    segment: segmentAt(wod, durationSec, elapsedSec),
    endAt,
    timedOut: elapsedMs >= durationSec * 1000
  }
}

/** "12:05" bzw. "1:02:03". */
export function formatClock(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/**
 * Anteil des Rings (0..1, 1 = voller Ring) – wie beim Pausentimer läuft der Ring ringsherum um die Zeit:
 * Countdown-Formate zeigen den Rest der aktuellen Phase (EMOM: der Minute, Tabata: von Arbeit/Pause), AMRAP den Rest der
 * Gesamtzeit, For time den Anteil des Zeitlimits, der schon vorbei ist; im Vorlauf zählt der Ring die 10 Sekunden herunter.
 * @param {object} wod
 * @param {ReturnType<typeof describeTimer>} view
 * @param {number} durationSec
 */
export function ringShare(wod, view, durationSec) {
  const clamp = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0))
  if (!view) return 0
  if (view.phase === 'prep' || (view.phase === 'paused' && view.prepRemainingSec > 0)) return clamp(view.prepRemainingSec / PREP_SEC)
  // Fertig: For time zeigt weiter den vergangenen Anteil des Zeitlimits (springt nicht auf voll), Countdown-Formate sind voll
  if (view.phase === 'done') return timerDirection(wod) === 'up' ? clamp(view.elapsedSec / (durationSec || 1)) : 1
  if (view.phase !== 'running' && view.phase !== 'paused') return 1
  if (timerDirection(wod) === 'up') return clamp(view.elapsedSec / (durationSec || 1))
  const seg = view.segment
  if ((wod?.format === 'emom' || wod?.format === 'tabata') && seg?.lengthSec) return clamp(seg.untilNextSec / seg.lengthSec)
  return clamp(view.remainingSec / (durationSec || 1))
}
