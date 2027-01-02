// ---------------------------------------------------------------------------
// Rückblick-Diashow (Pro): nach 3, 6 und 12 Monaten ab dem ersten abgeschlossenen Workout.
//
// Rein deterministisch, keine KI, keine erfundenen Zahlen (Absprache Jimmy 02.01.2027): alles, was die Diashow
// zeigt, rechnet diese Datei aus den abgeschlossenen Workouts des Nutzers. Der Text dazu kommt vom Client (DE/EN).
//
// Zeitraum eines Rückblicks: [erstes Workout, erstes Workout + N Monate]. Er ändert sich nicht mehr, sobald er fällig
// ist - wer ihn später noch einmal ansieht, sieht dieselben Zahlen.
//
// Verbesserung: je Übung das schwerste Arbeitssatz-Gewicht der ersten zwei gegen die letzten zwei Einheiten (ohne
// Deload-Workouts, ohne Aufwärm- und nicht abgehakte Sätze). Mindestens 4 Einheiten der Übung, damit sich beide
// Gruppen nicht überschneiden. Gewählt wird die Übung mit dem größten relativen Gewinn (mindestens MIN_GAIN_RATIO).
// Ohne so eine Übung gibt es keine Verbesserungs-Folie und keinen Daumen hoch.
// ---------------------------------------------------------------------------

import { getProgressionEngine } from './nextSessionFocus.js';
import { exerciseKey, workoutDate, MIN_GAIN_RATIO } from './stagnationDiagnosis.js';

export const RECAP_VERSION = 1;
export const RECAP_MONTHS = Object.freeze([3, 6, 12]);
// Weniger Einheiten im Zeitraum: kein Rückblick (zu wenig, um etwas zu zeigen).
export const RECAP_MIN_SESSIONS = 6;
// Mindestens so viele Einheiten einer Übung, damit "Anfang" (erste 2) und "Jetzt" (letzte 2) getrennt sind.
export const RECAP_MIN_EXERCISE_SESSIONS = 4;
export const RECAP_COMPARE_SESSIONS = 2;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

function toDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function round(value, digits = 2) {
  const f = 10 ** digits;
  return Math.round((Number(value) || 0) * f) / f;
}

/** Kalendermonate addieren (UTC). Fehlt der Tag im Zielmonat (31. + 1 Monat), gilt der letzte Tag des Zielmonats. */
export function addMonthsUtc(date, months) {
  const start = toDate(date);
  if (!start) return null;
  const target = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1,
    start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds(), start.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  return target;
}

/** Zeitraum eines Rückblicks. */
export function recapWindow(firstWorkoutDate, months) {
  const start = toDate(firstWorkoutDate);
  if (!start || !RECAP_MONTHS.includes(months)) return null;
  return { start, end: addMonthsUtc(start, months) };
}

/** Welche Zeitpunkte sind erreicht (Zeitraum abgelaufen), und welcher kommt als Nächstes? */
export function recapMilestones(firstWorkoutDate, now) {
  const due = [];
  let next = null;
  for (const months of RECAP_MONTHS) {
    const window = recapWindow(firstWorkoutDate, months);
    if (!window) return { due: [], next: null };
    if (window.end.getTime() <= now.getTime()) due.push(months);
    else if (!next) next = { months, dueAt: window.end.toISOString() };
  }
  return { due, next };
}

/** Arbeitssätze je Übung eines Workouts (ohne Aufwärmsätze und nicht abgehakte Sätze). */
function workingSetsOf(exercise, engine) {
  return engine.getWorkingSets(exercise);
}

function weekIndexOf(date, windowStart, totalWeeks) {
  const index = Math.floor((date.getTime() - windowStart.getTime()) / MS_PER_WEEK);
  return Math.max(0, Math.min(index, totalWeeks - 1));
}

/** Bestes Gewicht (und Wiederholungen bei diesem Gewicht) einer Einheit. null = kein Satz mit Gewicht. */
function bestOfSession(sets) {
  let weight = 0;
  let reps = 0;
  for (const set of sets) {
    if (set.weight > weight) { weight = set.weight; reps = set.reps; }
    else if (set.weight === weight && set.reps > reps) reps = set.reps;
  }
  return weight > 0 ? { weight, reps } : null;
}

function bestImprovement(sessions, windowStart, totalWeeks) {
  let best = null;
  for (const entry of sessions.values()) {
    const list = entry.sessions.sort((a, b) => a.date - b.date);
    if (list.length < RECAP_MIN_EXERCISE_SESSIONS) continue;
    const first = list.slice(0, RECAP_COMPARE_SESSIONS);
    const last = list.slice(-RECAP_COMPARE_SESSIONS);
    const startKg = Math.max(...first.map((s) => s.weight));
    const endKg = Math.max(...last.map((s) => s.weight));
    if (!(startKg > 0) || endKg <= startKg) continue;
    const ratio = (endKg - startKg) / startKg;
    if (ratio < MIN_GAIN_RATIO) continue;
    const reps = Math.max(...last.filter((s) => s.weight === endKg).map((s) => s.reps));
    const candidate = { name: entry.name, startKg: round(startKg), endKg: round(endKg), gainKg: round(endKg - startKg), reps, ratio, sessions: list.length };
    if (!best
      || candidate.ratio > best.ratio
      || (candidate.ratio === best.ratio && candidate.gainKg > best.gainKg)
      || (candidate.ratio === best.ratio && candidate.gainKg === best.gainKg && candidate.sessions > best.sessions)) {
      best = { ...candidate, list };
    }
  }
  if (!best) return null;
  // Kurve: bestes Gewicht je Woche mit Einheit (älteste zuerst)
  const byWeek = new Map();
  for (const session of best.list) {
    const week = weekIndexOf(session.date, windowStart, totalWeeks);
    byWeek.set(week, Math.max(byWeek.get(week) || 0, session.weight));
  }
  const points = [...byWeek.entries()].sort((a, b) => a[0] - b[0]).map(([week, kg]) => ({ week, kg: round(kg) }));
  return {
    name: best.name,
    startKg: best.startKg,
    endKg: best.endKg,
    gainKg: best.gainKg,
    reps: best.reps,
    points: points.length >= 2 ? points : []
  };
}

/**
 * Zahlen eines Rückblicks.
 * @returns {null | object} null = zu wenig Daten (weniger als RECAP_MIN_SESSIONS Einheiten) oder kein Zeitraum.
 */
export function buildProgressRecap(workouts, { firstWorkoutDate, months, engine = getProgressionEngine() } = {}) {
  const window = recapWindow(firstWorkoutDate, months);
  if (!window || !engine) return null;
  const totalWeeks = Math.max(1, Math.floor((window.end.getTime() - window.start.getTime()) / MS_PER_WEEK));

  const activeWeeks = new Set();
  const exercises = new Map();
  let sessionCount = 0;

  for (const workout of Array.isArray(workouts) ? workouts : []) {
    if (workout?.completed === false) continue;
    const date = workoutDate(workout);
    if (!date || date < window.start || date > window.end) continue;
    const entries = [];
    for (const ex of Array.isArray(workout?.exercises) ? workout.exercises : []) {
      const key = exerciseKey(ex);
      const sets = key ? workingSetsOf(ex, engine) : [];
      if (sets.length) entries.push({ key, name: String(ex?.name || ''), sets });
    }
    // Zählt als Einheit: Workout mit mindestens einem Arbeitssatz (wie beim Monatsbericht). Deload-Workouts zählen mit.
    if (!entries.length) continue;
    sessionCount += 1;
    activeWeeks.add(weekIndexOf(date, window.start, totalWeeks));
    if (workout.deload === true) continue; // leichtere Woche: nicht als Vergleichswert
    for (const entry of entries) {
      const best = bestOfSession(entry.sets);
      if (!best) continue;
      if (!exercises.has(entry.key)) exercises.set(entry.key, { name: entry.name, sessions: [] });
      const target = exercises.get(entry.key);
      if (!target.name && entry.name) target.name = entry.name;
      target.sessions.push({ date, weight: best.weight, reps: best.reps });
    }
  }

  if (sessionCount < RECAP_MIN_SESSIONS) return null;
  const improvement = bestImprovement(exercises, window.start, totalWeeks);
  return {
    version: RECAP_VERSION,
    months,
    periodStart: window.start.toISOString(),
    periodEnd: window.end.toISOString(),
    workouts: sessionCount,
    activeWeeks: activeWeeks.size,
    totalWeeks,
    // Eine Stelle je Woche des Zeitraums: 1 = mindestens eine Einheit (für die Strichliste)
    weekFlags: Array.from({ length: totalWeeks }, (_, week) => (activeWeeks.has(week) ? 1 : 0)),
    improvement,
    positive: improvement !== null
  };
}

/** Alle fälligen Rückblicke (mit genug Daten) und der nächste Zeitpunkt. */
export function buildRecapOverview(workouts, { firstWorkoutDate, now = new Date(), engine = getProgressionEngine() } = {}) {
  const { due, next } = recapMilestones(firstWorkoutDate, now);
  const recaps = [];
  for (const months of due) {
    const facts = buildProgressRecap(workouts, { firstWorkoutDate, months, engine });
    if (facts) recaps.push(facts);
  }
  return { recaps, next };
}
