// Prüfung und Bereinigung eines Eintrags "Workout erledigt" (WodLog). Reine Funktion, ohne Datenbank.
//
// Regeln (siehe CLAUDE.md, "Regeln für Texteingaben"):
// - Werte aus fester Liste (wodId) nur annehmen, wenn sie in der Liste stehen; sonst ablehnen (kein Freitext).
// - Notiz: Steuerzeichen raus und auf TEXT_LIMITS.wodNote kürzen statt ablehnen (Nachsenden nach Netzfehler
//   würde sonst endlos scheitern).
// - Ergebnis, das nicht zur Ergebnisart des Workouts passt (z. B. Runden bei "auf Zeit"), wird still
//   verworfen statt abgelehnt. Zahlen außerhalb des sinnvollen Bereichs werden begrenzt.
import { clampText, TEXT_LIMITS } from './textLimits.js';
import { WOD_RESULT_TYPE_BY_ID, isCustomWodId } from './wodCatalog.js';

export const WOD_LOG_LIMITS = Object.freeze({
  maxRounds: 999,
  maxTimeSeconds: 6 * 60 * 60,
  maxLogsPerUser: 5000,
  earliestDate: '2026-01-01'
});

const CLIENT_ID = /^[A-Za-z0-9_-]{8,64}$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isRealDate(text) {
  const m = DATE.exec(text);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
}

function toWholeNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/**
 * @param {object} body Request-Body
 * @param {{ now?: () => Date, customResultType?: 'rounds'|'time'|'none'|null }} [options]
 *   customResultType: Ergebnisart des eigenen Workouts (Baukasten), das die Route zu body.wodId gefunden hat; ohne sie
 *   wird eine eigene wodId abgelehnt (das Workout gehört nicht zum Konto oder gibt es nicht mehr).
 * @returns {{ error: string } | { value: { clientId, wodId, date, rounds, timeSeconds, note } }}
 */
export function validateWodLogInput(body, { now = () => new Date(), customResultType = null } = {}) {
  const input = body && typeof body === 'object' ? body : {};

  const clientId = typeof input.clientId === 'string' ? input.clientId : '';
  if (!CLIENT_ID.test(clientId)) return { error: 'invalid clientId' };

  const wodId = typeof input.wodId === 'string' ? input.wodId : '';
  const isFixed = Object.prototype.hasOwnProperty.call(WOD_RESULT_TYPE_BY_ID, wodId);
  if (!isFixed && !(isCustomWodId(wodId) && customResultType)) return { error: 'invalid wodId' };

  const date = typeof input.date === 'string' ? input.date : '';
  if (!isRealDate(date)) return { error: 'invalid date' };
  // Nicht vor Einführung und nicht mehr als einen Tag in der Zukunft (Zeitzonen-Unterschied).
  const latest = new Date(now().getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (date < WOD_LOG_LIMITS.earliestDate || date > latest) return { error: 'date out of range' };

  const type = isFixed ? WOD_RESULT_TYPE_BY_ID[wodId] : customResultType;
  let rounds = null;
  let timeSeconds = null;
  if (type === 'rounds') {
    const n = toWholeNumber(input.rounds);
    if (n !== null && n >= 0) rounds = Math.min(n, WOD_LOG_LIMITS.maxRounds);
  } else if (type === 'time') {
    const n = toWholeNumber(input.timeSeconds);
    if (n !== null && n >= 1) timeSeconds = Math.min(n, WOD_LOG_LIMITS.maxTimeSeconds);
  }

  const note = String(clampText(input.note ?? '', TEXT_LIMITS.wodNote, { multiline: true })).trim();

  return { value: { clientId, wodId, date, rounds, timeSeconds, note } };
}
