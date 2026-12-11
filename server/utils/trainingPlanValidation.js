import { clampText } from './textLimits.js';

// Prüfung und Bereinigung von Trainingsplänen (client/src/utils/trainingPlan.js ist das Gegenstück). Bewusst als
// reine Funktionen ohne Express/MongoDB, damit sie ohne Server testbar sind. Es werden nur bekannte Felder
// übernommen - nie der Request-Body ungeprüft (siehe CLAUDE.md, "Regeln für Texteingaben").
export const PLAN_LIMITS = Object.freeze({
  maxPlans: 3, maxDays: 7, maxName: 40, maxLabel: 24, maxId: 64,
  // Übungen direkt im Plan-Tag (Vorlagen-Pläne verweisen nicht mehr auf Favoriten)
  maxExercises: 12, maxSets: 10, maxExerciseName: 80, maxMuscleGroup: 40
});
export const PLAN_LEVELS = Object.freeze(['beginner', 'advanced']);
export const PLAN_DAY_TYPES = Object.freeze(['push', 'pull', 'legs', 'fullbody']);
export const PLAN_GOALS = Object.freeze(['hypertrophy', 'strength']);
// Messart einer Plan-Übung (wie client/src/utils/measureMode.js); Gewicht ist der Standard und wird nicht gespeichert.
export const PLAN_MEASURE_MODES = Object.freeze(['time', 'repsTime']);
// Startgewicht einer Plan-Übung (Plan-Import, Absprache 11.12.): nur als vorbelegter Wert fürs erste Training, nie als Vorschlag.
export const PLAN_MAX_START_WEIGHT = 500;

/** Startgewicht in kg: Zahl zwischen 0 (ausschließlich) und 500, auf 0,5 gerundet; sonst null (= kein Feld). */
export function sanitizeStartWeight(value) {
  const number = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || number <= 0 || number > PLAN_MAX_START_WEIGHT) return null;
  return Math.round(number * 2) / 2 || null;
}

function cleanLine(value, max) {
  // Erst Steuerzeichen/Leerraum bereinigen, dann kürzen - sonst zählen führende Leerzeichen gegen die Länge.
  const cleaned = String(clampText(String(value ?? '').replace(/[<>]/g, ''), 10000)).replace(/\s+/g, ' ').trim();
  return String(clampText(cleaned, max)).trim();
}

function cleanId(value) {
  const id = String(value ?? '').trim();
  return id && id.length <= PLAN_LIMITS.maxId && /^[A-Za-z0-9_.:-]+$/.test(id) ? id : '';
}

/** Plan-/Tag-Verweis am Workout: nur eine gültige ID, sonst null (Setter darf das Speichern nie scheitern lassen). */
export function sanitizePlanRef(value) {
  return cleanId(value) || null;
}

/** Übungen eines Plan-Tages: nur bekannte Felder, Sätze als ganze Zahl 1-10, höchstens 12 Übungen. */
export function sanitizePlanExercises(value) {
  const list = Array.isArray(value) ? value : [];
  const out = [];
  for (const raw of list.slice(0, PLAN_LIMITS.maxExercises)) {
    if (!raw || typeof raw !== 'object') continue;
    const name = cleanLine(raw.name, PLAN_LIMITS.maxExerciseName);
    const exerciseId = cleanId(raw.exerciseId);
    if (!name || !exerciseId) continue;
    const sets = Number.parseInt(raw.sets, 10);
    out.push({
      exerciseId,
      name,
      muscleGroup: cleanLine(raw.muscleGroup, PLAN_LIMITS.maxMuscleGroup),
      sets: Number.isInteger(sets) ? Math.min(PLAN_LIMITS.maxSets, Math.max(1, sets)) : 3,
      // Messart nur bei Zeit-Übungen; sonst kein Feld (Gewicht ist der Standard, ältere Pläne haben es nie).
      ...(PLAN_MEASURE_MODES.includes(raw.measureMode) ? { measureMode: raw.measureMode } : {}),
      // Startgewicht nur bei Gewicht-Übungen und nur wenn gültig; sonst kein Feld (ältere Pläne haben es nie).
      ...(!PLAN_MEASURE_MODES.includes(raw.measureMode) && sanitizeStartWeight(raw.startWeight) !== null
        ? { startWeight: sanitizeStartWeight(raw.startWeight) }
        : {})
    });
  }
  return out;
}

export function sanitizePlanLevel(value) {
  return PLAN_LEVELS.includes(value) ? value : 'beginner';
}

function cleanDate(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time) : null;
}

/**
 * @param {object} body - Request-Body von POST /api/training-plans
 * @returns {{ value?: object, error?: string }} bereinigte Felder oder ein Fehlertext
 */
export function sanitizePlanPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Ungültiger Plan' };
  const clientId = cleanId(body.clientId);
  if (!clientId) return { error: 'clientId ist erforderlich' };
  const name = cleanLine(body.name, PLAN_LIMITS.maxName);
  if (!name) return { error: 'name ist erforderlich' };
  if (!Array.isArray(body.days) || !body.days.length) return { error: 'days muss mindestens einen Tag enthalten' };

  const seen = new Set();
  const days = [];
  for (const raw of body.days.slice(0, PLAN_LIMITS.maxDays)) {
    if (!raw || typeof raw !== 'object') continue;
    const id = cleanId(raw.id);
    const favoriteId = cleanId(raw.favoriteId);
    const exercises = sanitizePlanExercises(raw.exercises);
    // Ein Tag braucht Übungen im Plan oder (ältere Pläne) einen Favoriten.
    if (!id || (!favoriteId && !exercises.length) || seen.has(id)) continue;
    seen.add(id);
    days.push({
      id,
      label: cleanLine(raw.label, PLAN_LIMITS.maxLabel),
      favoriteId,
      type: PLAN_DAY_TYPES.includes(raw.type) ? raw.type : 'fullbody',
      goal: PLAN_GOALS.includes(raw.goal) ? raw.goal : 'hypertrophy',
      exercises,
      lastDoneAt: cleanDate(raw.lastDoneAt)
    });
  }
  if (!days.length) return { error: 'days enthält keinen gültigen Tag' };

  const index = Number.parseInt(body.activeDayIndex, 10);
  return {
    value: {
      clientId,
      name,
      days,
      level: sanitizePlanLevel(body.level),
      templateId: cleanId(body.templateId).slice(0, 24),
      activeDayIndex: Number.isInteger(index) && index >= 0 && index < days.length ? index : 0,
      active: body.active === true
    }
  };
}

/** `existingCount` = Pläne des Nutzers OHNE den gerade zu schreibenden. */
export function isPlanLimitExceeded(existingCount) {
  return Number(existingCount || 0) >= PLAN_LIMITS.maxPlans;
}
