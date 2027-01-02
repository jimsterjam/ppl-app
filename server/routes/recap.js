/**
 * Rückblick-Diashow (Pro)
 *
 * GET /api/recap - fällige Rückblicke (3/6/12 Monate ab dem ersten Workout) mit ihren Zahlen und der nächste Zeitpunkt
 *
 * Schutz (wie routes/monthlyReports.js):
 * - nur Pro (403 pro_required), auf dem Server geprüft
 * - Anfragen pro Nutzer und Stunde begrenzt (429), geprüft vor jedem Datenbankzugriff
 * - Eingaben: keine. Gelesen werden nur die eigenen Workouts (userId in jeder Abfrage), ausgegeben nur, was
 *   utils/progressRecap.js selbst berechnet - nie ein Text des Nutzers außer dem Übungsnamen (Anzeige nur über {{ }}).
 * - Nichts wird gespeichert; "gesehen" merkt sich der Client je Konto.
 */
import express from 'express';
import Workout from '../models/Workout.js';
import UserProfile from '../models/UserProfile.js';
import { buildRecapOverview, addMonthsUtc, RECAP_MONTHS } from '../utils/progressRecap.js';
import { createUserRateLimiter } from '../utils/userRateLimit.js';
import { resolvePlan, storedPlanOf } from '../utils/entitlements.js';
import { logger } from '../utils/logger.js';

export const MAX_RECAP_WORKOUTS = 1200;
const RATE_LIMIT_MAX = Math.max(1, Number(process.env.RECAP_RATE_LIMIT_MAX) || 30);
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

const WORKOUT_FIELDS = 'date completedAt deload exercises.exerciseId exercises.name ' +
  'exercises.setDetails.reps exercises.setDetails.weight exercises.setDetails.isWarmup exercises.setDetails.done';

// Login-Prüfung erst beim ersten Aufruf laden (siehe routes/monthlyReports.js).
async function lazyFirebaseAuth(req, res, next) {
  const { firebaseAuthMiddleware } = await import('../middleware/firebaseAuth.js');
  return firebaseAuthMiddleware(req, res, next);
}

const defaultDeps = {
  auth: lazyFirebaseAuth,
  async loadProfile(userId) {
    const profile = await UserProfile.findOne({ uid: userId }).select('subscription').lean();
    return { paid: resolvePlan(storedPlanOf(profile?.subscription), userId).paid };
  },
  async loadFirstWorkoutDate(userId) {
    const first = await Workout.findOne({ userId, completed: true }).sort({ date: 1 }).select('date').lean();
    return first?.date || null;
  },
  async loadWorkouts(userId, from, to) {
    return Workout.find({ userId, completed: true, date: { $gte: from, $lte: to } })
      .select(WORKOUT_FIELDS)
      .sort({ date: 1 })
      .limit(MAX_RECAP_WORKOUTS)
      .lean();
  },
  now: () => new Date()
};

export function createRecapRouter(overrides = {}) {
  const deps = { ...defaultDeps, ...overrides };
  const checkLimit = deps.limiter || createUserRateLimiter({ windowMs: RATE_LIMIT_WINDOW_MS, max: RATE_LIMIT_MAX });
  const router = express.Router();

  router.get('/', deps.auth, async (req, res) => {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'unauthorized' });
    const limit = checkLimit(userId);
    if (!limit.allowed) {
      res.set('Retry-After', String(limit.retryAfterSec));
      return res.status(429).json({ error: 'rate_limited', retryAfter: limit.retryAfterSec });
    }
    try {
      const profile = await deps.loadProfile(userId);
      if (!profile.paid) return res.status(403).json({ error: 'pro_required', locked: true });

      const now = deps.now();
      const first = await deps.loadFirstWorkoutDate(userId);
      if (!first) return res.json({ recaps: [], next: null });

      // Nur so weit laden, wie der früheste noch nicht abgelaufene bzw. der letzte Zeitraum reicht
      const lastEnd = addMonthsUtc(first, Math.max(...RECAP_MONTHS));
      const to = new Date(Math.min(now.getTime(), lastEnd.getTime()));
      const workouts = await deps.loadWorkouts(userId, new Date(first), to);
      const overview = buildRecapOverview(workouts, { firstWorkoutDate: first, now });
      return res.json(overview);
    } catch (error) {
      logger.error('[recap] Fehler', { error: error?.message });
      return res.status(500).json({ error: 'recap_failed' });
    }
  });

  return router;
}

export default createRecapRouter();
