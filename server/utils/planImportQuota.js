// Monatskontingent für den Plan-Import (Absprache Jimmy 11.12.): höchstens 30 Importe je Konto und Kalendermonat (UTC, wie
// utils/aiQuota.js). Eigener Zähler (`planImportUsage`), getrennt vom KI-Feedback-Kontingent. Admin ist ausgenommen (Route).
// Prüfen und Erhöhen passieren in EINER bedingten Update-Anweisung (wie utils/aiQuotaClaim.js): zwei gleichzeitige Anfragen
// können nicht beide den letzten Platz sehen. Verbraucht wird nur bei einem Ergebnis: sonst `releasePlanImportSlot`.
import { startOfMonth } from './workoutMetrics.js';

export const PLAN_IMPORT_MONTHLY_LIMIT = 30;

export function readPlanImportLimit(env = process.env) {
  const parsed = Number.parseInt(String(env.PLAN_IMPORT_MONTHLY_LIMIT ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 1000 ? parsed : PLAN_IMPORT_MONTHLY_LIMIT;
}

/** Erster Tag des Folgemonats (UTC): ab dann gilt das Kontingent wieder neu. */
export function nextPlanImportReset(now = new Date()) {
  const start = startOfMonth(now);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1, 0, 0, 0, 0));
}

/** @returns {Promise<{ claimed: boolean, windowStart?: Date }>} */
export async function claimPlanImportSlot({ model, uid, limit = readPlanImportLimit(), now = new Date() }) {
  if (!uid || !(limit > 0)) return { claimed: false };
  const windowStart = startOfMonth(now);
  const options = { new: true };
  const sameWindow = () => model.findOneAndUpdate(
    { uid, 'planImportUsage.monthWindowStart': windowStart, 'planImportUsage.count': { $lt: limit } },
    { $inc: { 'planImportUsage.count': 1 } },
    options
  );
  let profile = await sameWindow();
  if (!profile) {
    // Neuer Monat (oder noch kein Fenster): Fenster setzen und mit 1 beginnen; nur EINE gleichzeitige Anfrage kommt durch.
    profile = await model.findOneAndUpdate(
      { uid, 'planImportUsage.monthWindowStart': { $ne: windowStart } },
      { $set: { 'planImportUsage.monthWindowStart': windowStart, 'planImportUsage.count': 1 } },
      options
    );
  }
  if (!profile) profile = await sameWindow();
  if (profile) return { claimed: true, windowStart };
  // Kein Treffer: Kontingent voll ODER kein Profil vorhanden (dann ist es kein "erschöpft", sondern ein wiederholbarer Fehler)
  const hasProfile = typeof model.exists === 'function' ? Boolean(await model.exists({ uid })) : true;
  return { claimed: false, reason: hasProfile ? 'limit' : 'no_profile' };
}

export async function releasePlanImportSlot({ model, uid, claim }) {
  if (!uid || !claim?.claimed) return null;
  return model.findOneAndUpdate(
    { uid, 'planImportUsage.monthWindowStart': claim.windowStart, 'planImportUsage.count': { $gt: 0 } },
    { $inc: { 'planImportUsage.count': -1 } },
    { new: true }
  );
}
