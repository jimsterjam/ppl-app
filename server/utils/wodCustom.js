// Prüfung und Bereinigung eines eigenen Workouts (Baukasten, Pro). Reine Funktion, ohne Datenbank.
//
// Regeln (CLAUDE.md, "Regeln für Texteingaben"):
// - Der Name ist der einzige Freitext: Steuerzeichen raus, auf TEXT_LIMITS.wodCustomName kürzen statt ablehnen.
// - Übungen nur aus WOD_BUILDER_EXERCISES (feste Werte) oder dem Übungskatalog des Servers (Absprache 20.12.: ganze
//   Übungsliste); der Name der Übung kommt vom Server, nie vom Client.
// - Mengen müssen zur Einheit der Übung passen und werden auf feste Grenzen begrenzt; ungültiger Aufbau (falsches
//   Format, unbekannte Übung, leere Liste) wird abgelehnt (400), weil der Client nur geprüfte Werte schickt.
import { clampText, TEXT_LIMITS } from './textLimits.js';
import catalog from '../data/exercises.js';
import { logger } from './logger.js';
import { CUSTOM_WOD_ID, RESULT_TYPE_BY_FORMAT, WOD_BUILDER_EXERCISES } from './wodCatalog.js';

export const WOD_CUSTOM_LIMITS = Object.freeze({
  maxPerUser: 30,
  maxMovements: 8,
  maxTabataMovements: 6,
  maxEmomSlots: 10,
  maxMovesPerSlot: 2,
  minDurationMin: 1,
  maxDurationMin: 60,
  maxRounds: 20,
  amount: Object.freeze({ reps: [1, 200], seconds: [5, 600], meters: [5, 500] })
});

export const WOD_CUSTOM_FORMATS = Object.freeze(Object.keys(RESULT_TYPE_BY_FORMAT));

const whole = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const inRange = (n, min, max) => n !== null && n >= min && n <= max;

let catalogById = null;
const catalogCache = new Map();

/** Übung zur ID: feste Werte der fertigen Workouts, sonst aus dem Katalog (Name = name_en, Sekunden bei measureMode 'time'). */
export function resolveBuilderExercise(exerciseId) {
  if (typeof exerciseId !== 'string' || !exerciseId || exerciseId.length > 40) return null;
  if (Object.prototype.hasOwnProperty.call(WOD_BUILDER_EXERCISES, exerciseId)) return WOD_BUILDER_EXERCISES[exerciseId];
  if (catalogCache.has(exerciseId)) return catalogCache.get(exerciseId);
  if (!catalogById) {
    catalogById = new Map((Array.isArray(catalog) ? catalog : []).map((e) => [String(e.id), e]));
    // Ohne lesbaren Katalog bleiben nur die 26 festen Übungen speicherbar: das soll im Log stehen, nicht nur als 400 beim Nutzer
    if (!catalogById.size) logger.error('[wod-custom] Übungskatalog leer oder nicht lesbar: nur die festen Übungen sind speicherbar');
  }
  const entry = catalogById.get(exerciseId);
  const name = entry && typeof entry.name_en === 'string' ? entry.name_en.trim() : '';
  const result = name ? Object.freeze({ name, unit: entry.measureMode === 'time' ? 'seconds' : 'reps' }) : null;
  catalogCache.set(exerciseId, result);
  return result;
}

function cleanMovement(raw, { withAmount }) {
  const exerciseId = typeof raw?.exerciseId === 'string' ? raw.exerciseId : '';
  const known = resolveBuilderExercise(exerciseId);
  if (!known) return null;
  const movement = { exerciseId, exercise: known.name };
  if (!withAmount) return movement;
  const [min, max] = WOD_CUSTOM_LIMITS.amount[known.unit];
  const n = whole(raw?.[known.unit]);
  if (!inRange(n, min, max)) return null;
  movement[known.unit] = n;
  return movement;
}

function cleanList(list, { withAmount, max }) {
  if (!Array.isArray(list) || list.length < 1 || list.length > max) return null;
  const out = [];
  for (const raw of list) {
    const movement = cleanMovement(raw, { withAmount });
    if (!movement) return null;
    out.push(movement);
  }
  return out;
}

/** Gesamtdauer eines Tabata: Blöcke à 8 × 30 s (4 Min), dazwischen 1 Min Pause. */
export function tabataDurationMin(movementCount) {
  return movementCount * 4 + (movementCount - 1);
}

/**
 * @param {object} body Request-Body
 * @returns {{ error: string } | { value: { name, format, resultType, durationMin?, timeCapMin?, rounds?, movements?, minutes? } }}
 */
export function validateWodCustomInput(body) {
  const input = body && typeof body === 'object' ? body : {};

  const name = typeof input.name === 'string' ? String(clampText(input.name, TEXT_LIMITS.wodCustomName)).trim() : '';
  if (!name) return { error: 'invalid name' };

  const format = typeof input.format === 'string' ? input.format : '';
  if (!WOD_CUSTOM_FORMATS.includes(format)) return { error: 'invalid format' };
  const { minDurationMin, maxDurationMin } = WOD_CUSTOM_LIMITS;
  const value = { name, format, resultType: RESULT_TYPE_BY_FORMAT[format] };

  if (format === 'amrap' || format === 'forTime') {
    const movements = cleanList(input.movements, { withAmount: true, max: WOD_CUSTOM_LIMITS.maxMovements });
    if (!movements) return { error: 'invalid movements' };
    value.movements = movements;
    if (format === 'amrap') {
      const d = whole(input.durationMin);
      if (!inRange(d, minDurationMin, maxDurationMin)) return { error: 'invalid duration' };
      value.durationMin = d;
    } else {
      const cap = whole(input.timeCapMin);
      const rounds = whole(input.rounds);
      if (!inRange(cap, minDurationMin, maxDurationMin)) return { error: 'invalid time cap' };
      if (!inRange(rounds, 1, WOD_CUSTOM_LIMITS.maxRounds)) return { error: 'invalid rounds' };
      value.timeCapMin = cap;
      value.rounds = rounds;
    }
  } else if (format === 'emom') {
    const d = whole(input.durationMin);
    if (!inRange(d, minDurationMin, maxDurationMin)) return { error: 'invalid duration' };
    if (!Array.isArray(input.minutes) || input.minutes.length < 1 || input.minutes.length > WOD_CUSTOM_LIMITS.maxEmomSlots) {
      return { error: 'invalid minutes' };
    }
    const minutes = [];
    for (const slot of input.minutes) {
      const moves = cleanList(slot, { withAmount: true, max: WOD_CUSTOM_LIMITS.maxMovesPerSlot });
      if (!moves) return { error: 'invalid minutes' };
      minutes.push(moves);
    }
    value.durationMin = d;
    value.minutes = minutes;
  } else {
    const movements = cleanList(input.movements, { withAmount: false, max: WOD_CUSTOM_LIMITS.maxTabataMovements });
    if (!movements) return { error: 'invalid movements' };
    value.movements = movements;
    // Dauer ergibt sich aus der Zahl der Übungen, nie vom Client
    value.durationMin = tabataDurationMin(movements.length);
  }
  return { value };
}

export { CUSTOM_WOD_ID };
