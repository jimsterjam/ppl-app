import express from 'express';
import WodLog from '../models/WodLog.js';
import { parseAdminUids } from '../middleware/adminAuth.js';
import UserProfile from '../models/UserProfile.js';
import { resolvePlan, storedPlanOf } from '../utils/entitlements.js';
import { logger } from '../utils/logger.js';
import { createUserRateLimiter } from '../utils/userRateLimit.js';
import { validateWodLogInput, WOD_LOG_LIMITS } from '../utils/wodLog.js';
import WodCustom from '../models/WodCustom.js';
import { WOD_IDS, isCustomWodId, isFreeWodId } from '../utils/wodCatalog.js';

// "Your Workout of the Day": Ergebnisse speichern und laden (kein KI-Aufruf, kein Einfluss auf Workouts/Statistik).
//
// Zugang (Absprache 10.12.): Die freien Workouts (FREE_WOD_IDS in utils/wodCatalog.js) darf jedes angemeldete Konto
// laden und speichern. Alle anderen nur Konten mit vollem Zugang: Admin (ADMIN_UIDS) oder bezahlter Plan. Der Client
// zeigt gesperrte Workouts nur mit Titel; dies ist die Prüfung dahinter (Antwort 403, nichts wird gespeichert).
// Eigene Einträge ansehen und löschen bleibt immer möglich (z. B. nach einem Wechsel zurück zu Free).
async function loadStoredPlan(userId) {
  const profile = await UserProfile.findOne({ uid: userId }).select('subscription').lean();
  return storedPlanOf(profile?.subscription);
}

// Austauschbar für Tests (Profil-Suche und Umgebung). Fehler der Suche werden nicht verschluckt: Die Route antwortet dann 500.
export function createFullAccessCheck({ loadPlan = loadStoredPlan, env = process.env } = {}) {
  return async (userId) => {
    if (!userId) return false;
    if (parseAdminUids(env.ADMIN_UIDS).has(userId)) return true;
    return resolvePlan(await loadPlan(userId), userId, env).paid;
  };
}
const defaultFullAccess = createFullAccessCheck();

// Die Firebase-Anmeldung wird erst beim ersten Aufruf geladen (wie routes/monthlyReports.js): Das Admin-SDK
// verlangt beim Laden Zugangsdaten, die in Tests nicht vorhanden sind.
async function lazyFirebaseAuth(req, res, next) {
  const { firebaseAuthMiddleware } = await import('../middleware/firebaseAuth.js');
  return firebaseAuthMiddleware(req, res, next);
}

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 60;

function publicShape(doc) {
  if (!doc) return null;
  return {
    clientId: doc.clientId,
    wodId: doc.wodId,
    date: doc.date,
    rounds: doc.rounds ?? null,
    timeSeconds: doc.timeSeconds ?? null,
    note: doc.note || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
}

const defaultStore = {
  async list(userId, { wodId } = {}) {
    const query = { userId };
    if (wodId) query.wodId = wodId;
    // Alle Einträge des Kontos (höchstens maxLogsPerUser): so geht bei langer Nutzung nie Verlauf verloren.
    return WodLog.find(query).sort({ date: -1, createdAt: -1 }).limit(WOD_LOG_LIMITS.maxLogsPerUser).lean();
  },
  async count(userId) {
    return WodLog.countDocuments({ userId });
  },
  async exists(userId, clientId) {
    return Boolean(await WodLog.exists({ userId, clientId }));
  },
  async upsert(userId, value) {
    const { clientId, ...fields } = value;
    return WodLog.findOneAndUpdate(
      { userId, clientId },
      { $set: fields },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    ).lean();
  },
  async remove(userId, clientId) {
    return WodLog.findOneAndDelete({ userId, clientId });
  },
  // Ergebnisart eines eigenen Workouts des Kontos (null, wenn es nicht existiert)
  async customResultType(userId, wodId) {
    const doc = await WodCustom.findOne({ userId, wodId }).select('resultType').lean();
    return doc?.resultType || null;
  }
};

export function createWodLogsRouter(overrides = {}) {
  const auth = overrides.auth || lazyFirebaseAuth;
  const fullAccess = overrides.fullAccess || defaultFullAccess;
  // Darf dieses Konto dieses Workout nutzen? Freie Workouts immer, die übrigen nur mit vollem Zugang.
  const mayUse = async (userId, wodId) => isFreeWodId(wodId) || (await fullAccess(userId));
  const store = overrides.store || defaultStore;
  const now = overrides.now || (() => new Date());
  const checkLimit = overrides.limiter || createUserRateLimiter({ windowMs: RATE_LIMIT_WINDOW_MS, max: RATE_LIMIT_MAX });

  const router = express.Router();

  // Gemeinsamer Vorspann für alle Aufrufe: Anfragen pro Konto begrenzen, bevor etwas aus der Datenbank gelesen oder
  // geschrieben wird.
  function limited(req, res, next) {
    const limit = checkLimit(req.auth?.userId);
    if (!limit.allowed) {
      res.set('Retry-After', String(limit.retryAfterSec));
      return res.status(429).json({ error: 'Too many requests' });
    }
    next();
  }

  router.get('/', auth, limited, async (req, res) => {
    try {
      const { userId } = req.auth;
      const wodId = typeof req.query.wodId === 'string' ? req.query.wodId : '';
      if (wodId && !WOD_IDS.includes(wodId) && !isCustomWodId(wodId)) return res.status(400).json({ error: 'invalid wodId' });
      if (wodId && !(await mayUse(userId, wodId))) return res.status(403).json({ error: 'Pro required', code: 'PRO_REQUIRED' });
      const logs = await store.list(userId, { wodId: wodId || undefined });
      res.json(logs.map(publicShape));
    } catch (err) {
      logger.error('[GET /api/wod-logs] Fehler', { message: err?.message });
      res.status(500).json({ error: 'Failed to load results' });
    }
  });

  // Anlegen ODER ändern (Upsert nach clientId): erneutes Senden erzeugt nie einen Doppel-Eintrag.
  router.post('/', auth, limited, async (req, res) => {
    try {
      const { userId } = req.auth;

      const bodyWodId = typeof req.body?.wodId === 'string' ? req.body.wodId : '';
      const customResultType = isCustomWodId(bodyWodId) ? await store.customResultType(userId, bodyWodId) : null;
      const checked = validateWodLogInput(req.body, { now, customResultType });
      if (checked.error) return res.status(400).json({ error: checked.error });
      if (!(await mayUse(userId, checked.value.wodId))) return res.status(403).json({ error: 'Pro required', code: 'PRO_REQUIRED' });

      // Weiche Grenze (Missbrauchsschutz, kein Abrechnungszähler): Bei gleichzeitigen Anfragen verschiedener clientIds kann sie
      // um wenige Einträge überschritten werden. Das Anfrage-Limit je Minute begrenzt die Abweichung; eine exakte,
      // atomare Zählung wäre hier unverhältnismäßig.
      const existed = await store.exists(userId, checked.value.clientId);
      if (!existed && (await store.count(userId)) >= WOD_LOG_LIMITS.maxLogsPerUser) {
        return res.status(409).json({ error: 'Limit reached', code: 'LIMIT_REACHED' });
      }

      let saved;
      try {
        saved = await store.upsert(userId, checked.value);
      } catch (err) {
        // Zwei gleichzeitige Anfragen mit derselben clientId: eine legt an, die andere stößt auf den eindeutigen
        // Index. Dann einfach noch einmal als Änderung speichern.
        if (err?.code !== 11000) throw err;
        saved = await store.upsert(userId, checked.value);
      }
      res.status(existed ? 200 : 201).json(publicShape(saved));
    } catch (err) {
      logger.error('[POST /api/wod-logs] Fehler', { message: err?.message });
      res.status(500).json({ error: 'Failed to save result' });
    }
  });

  router.delete('/:clientId', auth, limited, async (req, res) => {
    try {
      const { userId } = req.auth;
      const removed = await store.remove(userId, String(req.params.clientId || ''));
      if (!removed) return res.status(404).json({ error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      logger.error('[DELETE /api/wod-logs/:clientId] Fehler', { message: err?.message });
      res.status(500).json({ error: 'Failed to delete result' });
    }
  });

  return router;
}

export default createWodLogsRouter();
