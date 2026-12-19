import express from 'express';
import WodCustom from '../models/WodCustom.js';
import WodLog from '../models/WodLog.js';
import { logger } from '../utils/logger.js';
import { createUserRateLimiter } from '../utils/userRateLimit.js';
import { isCustomWodId } from '../utils/wodCatalog.js';
import { validateWodCustomInput, WOD_CUSTOM_LIMITS } from '../utils/wodCustom.js';
import { createFullAccessCheck } from './wodLogs.js';

// Eigene Workouts aus dem Baukasten ("Your Workout of the Day", Pro): laden, anlegen/ändern, löschen.
//
// Zugang (Absprache 19.12.): Anlegen und Ändern nur Konten mit vollem Zugang (Admin oder bezahlter Plan, 403
// PRO_REQUIRED). Eigene Einträge ansehen und löschen bleibt immer möglich (z. B. nach einem Wechsel zurück zu Free).
// Beim Löschen eines Workouts werden auch seine Ergebnisse gelöscht (sie wären ohne das Workout nicht mehr lesbar).
function publicShape(doc) {
  if (!doc) return null;
  const out = {
    wodId: doc.wodId,
    name: doc.name,
    format: doc.format,
    resultType: doc.resultType,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
  for (const key of ['durationMin', 'timeCapMin', 'rounds', 'movements', 'minutes']) {
    if (doc[key] !== undefined && doc[key] !== null) out[key] = doc[key];
  }
  return out;
}

const defaultStore = {
  async list(userId) {
    return WodCustom.find({ userId }).sort({ createdAt: 1 }).limit(WOD_CUSTOM_LIMITS.maxPerUser).lean();
  },
  async count(userId) {
    return WodCustom.countDocuments({ userId });
  },
  async exists(userId, wodId) {
    return Boolean(await WodCustom.exists({ userId, wodId }));
  },
  async upsert(userId, wodId, value) {
    // Felder, die dieses Format nicht hat, beim Ändern entfernen (Format kann wechseln)
    const unset = {};
    for (const key of ['durationMin', 'timeCapMin', 'rounds', 'movements', 'minutes']) if (!(key in value)) unset[key] = '';
    const update = Object.keys(unset).length ? { $set: value, $unset: unset } : { $set: value };
    return WodCustom.findOneAndUpdate({ userId, wodId }, update, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }).lean();
  },
  async removeOnly(userId, wodId) {
    await WodCustom.deleteOne({ userId, wodId });
  },
  async resultTypeOf(userId, wodId) {
    const doc = await WodCustom.findOne({ userId, wodId }).select('resultType').lean();
    return doc ? doc.resultType : null;
  },
  async remove(userId, wodId) {
    // Erst die Ergebnisse, dann das Workout: schlägt der zweite Schritt fehl, räumt ein Wiederholen auf
    if (!(await WodCustom.exists({ userId, wodId }))) return null;
    await WodLog.deleteMany({ userId, wodId });
    return WodCustom.findOneAndDelete({ userId, wodId });
  }
};

async function lazyFirebaseAuth(req, res, next) {
  const { firebaseAuthMiddleware } = await import('../middleware/firebaseAuth.js');
  return firebaseAuthMiddleware(req, res, next);
}

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 60;

export function createWodCustomRouter(overrides = {}) {
  const auth = overrides.auth || lazyFirebaseAuth;
  const fullAccess = overrides.fullAccess || createFullAccessCheck();
  const store = overrides.store || defaultStore;
  const checkLimit = overrides.limiter || createUserRateLimiter({ windowMs: RATE_LIMIT_WINDOW_MS, max: RATE_LIMIT_MAX });
  const router = express.Router();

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
      const docs = await store.list(req.auth.userId);
      res.json(docs.map(publicShape));
    } catch (err) {
      logger.error('[GET /api/wod-custom] Fehler', { message: err?.message });
      res.status(500).json({ error: 'Failed to load workouts' });
    }
  });

  // Anlegen ODER ändern (Upsert nach wodId): erneutes Senden erzeugt nie einen Doppel-Eintrag.
  router.put('/:wodId', auth, limited, async (req, res) => {
    try {
      const { userId } = req.auth;
      const wodId = String(req.params.wodId || '');
      if (!isCustomWodId(wodId)) return res.status(400).json({ error: 'invalid wodId' });
      if (!(await fullAccess(userId))) return res.status(403).json({ error: 'Pro required', code: 'PRO_REQUIRED' });
      const checked = validateWodCustomInput(req.body);
      if (checked.error) return res.status(400).json({ error: checked.error });

      const existed = await store.exists(userId, wodId);
      // Die Ergebnisart eines vorhandenen Workouts bleibt: sonst passen die gespeicherten Ergebnisse nicht mehr
      if (existed && store.resultTypeOf) {
        const current = await store.resultTypeOf(userId, wodId);
        if (current && current !== checked.value.resultType) return res.status(409).json({ error: 'Format locked', code: 'FORMAT_LOCKED' });
      }
      if (!existed && (await store.count(userId)) >= WOD_CUSTOM_LIMITS.maxPerUser) {
        return res.status(409).json({ error: 'Limit reached', code: 'LIMIT_REACHED' });
      }
      let saved;
      try {
        saved = await store.upsert(userId, wodId, checked.value);
      } catch (err) {
        if (err?.code !== 11000) throw err;
        saved = await store.upsert(userId, wodId, checked.value);
      }
      // Zwei Geräte gleichzeitig können die Vorprüfung beide bestehen: nach dem Anlegen nachzählen und überzählige zurücknehmen
      if (!existed && (await store.count(userId)) > WOD_CUSTOM_LIMITS.maxPerUser) {
        await store.removeOnly(userId, wodId);
        return res.status(409).json({ error: 'Limit reached', code: 'LIMIT_REACHED' });
      }
      res.status(existed ? 200 : 201).json(publicShape(saved));
    } catch (err) {
      logger.error('[PUT /api/wod-custom/:wodId] Fehler', { message: err?.message });
      res.status(500).json({ error: 'Failed to save workout' });
    }
  });

  router.delete('/:wodId', auth, limited, async (req, res) => {
    try {
      const removed = await store.remove(req.auth.userId, String(req.params.wodId || ''));
      if (!removed) return res.status(404).json({ error: 'Not found' });
      res.json({ success: true });
    } catch (err) {
      logger.error('[DELETE /api/wod-custom/:wodId] Fehler', { message: err?.message });
      res.status(500).json({ error: 'Failed to delete workout' });
    }
  });

  return router;
}

export default createWodCustomRouter();
