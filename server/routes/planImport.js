import express from 'express';
import { parseAdminUids } from '../middleware/adminAuth.js';
import UserProfile from '../models/UserProfile.js';
import { resolvePlan, storedPlanOf } from '../utils/entitlements.js';
import { logger } from '../utils/logger.js';
import { createUserRateLimiter } from '../utils/userRateLimit.js';
import { classifyAiError, parseJsonSafely, withAiRetry } from '../utils/aiUtils.js';
import { createOpenAIClient, ensureRelayAwake, markRelayContact } from '../utils/aiClientFactory.js';
import { logAiUsage } from '../utils/aiUsageLog.js';
import {
  buildImportMessages,
  checkImportText,
  normalizeImportResult,
  sanitizeImportMode,
  sanitizeImportLanguage,
  sanitizeImportText
} from '../utils/planImport.js';
import { sanitizeTermReports, TERM_LIMITS } from '../utils/unmappedTerms.js';
import { claimPlanImportSlot, nextPlanImportReset, readPlanImportLimit, releasePlanImportSlot } from '../utils/planImportQuota.js';

// Plan-Import: Text eines Trainingsplans -> Vorschau (Tage, Übungen, Sätze, Startgewichte). Speichert nichts; der Client legt
// den Plan nach dem Bestätigen über die bestehende Plan-Speicherung an.
//
// Zugang (Absprache 11.12., Pro 14.12.): Admin (ADMIN_UIDS) und bezahlte Konten (Pro, gültig bis Ablaufdatum, wie
// routes/wodLogs.js); Free-Konten bekommen 403 ohne KI-Aufruf. Kontingent: 30 Importe je Konto und
// Monat (utils/planImportQuota.js, Absprache Jimmy 11.12.); Admin ist ausgenommen. Verbraucht wird nur bei einer Vorschau.

const MODEL = 'gpt-4o-mini';
// Obergrenze 60 s: Relay-Wake (15 s) + KI-Aufruf bleibt auch bei großem AI_OPENAI_TIMEOUT_MS unter dem 90-s-Limit des Clients.
export const AI_TIMEOUT_MS = Math.min(60000, Math.max(5000, Number(process.env.AI_OPENAI_TIMEOUT_MS) || 15000) * 2);
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 6;

async function loadStoredPlan(userId) {
  const profile = await UserProfile.findOne({ uid: userId }).select('subscription').lean();
  return storedPlanOf(profile?.subscription);
}

// Austauschbar für Tests. Fehler der Profil-Suche werden nicht verschluckt: die Route antwortet dann 500 (nie "offen").
export function createPlanImportAccess({ env = process.env, loadPlan = loadStoredPlan } = {}) {
  return async (userId) => {
    if (!userId) return false;
    if (parseAdminUids(env.ADMIN_UIDS).has(userId)) return true;
    return resolvePlan(await loadPlan(userId), userId, env).paid;
  };
}

// Die Firebase-Anmeldung und die Einwilligungsprüfung werden erst beim ersten Aufruf geladen (wie routes/wodLogs.js): beide
// verlangen beim Laden Zugangsdaten bzw. eine Datenbank, die in Tests nicht vorhanden sind.
async function lazyFirebaseAuth(req, res, next) {
  const { firebaseAuthMiddleware } = await import('../middleware/firebaseAuth.js');
  return firebaseAuthMiddleware(req, res, next);
}
async function lazyAiConsent(req, res, next) {
  const { requireAiConsent } = await import('../middleware/requireAiConsent.js');
  return requireAiConsent(req, res, next);
}

const RELEASE_ATTEMPTS = 3;

async function defaultClaim(uid) {
  const { default: UserProfile } = await import('../models/UserProfile.js');
  return claimPlanImportSlot({ model: UserProfile, uid, limit: readPlanImportLimit() });
}
async function defaultRelease(uid, claim) {
  const { default: UserProfile } = await import('../models/UserProfile.js');
  return releasePlanImportSlot({ model: UserProfile, uid, claim });
}

// Meldung unbekannter Begriffe: Zähler hochsetzen (Upsert je Name), Katalogziel mitzählen (höchstens 5 je Begriff).
async function defaultRecordTerms(reports) {
  const { default: Term } = await import('../models/UnmappedExerciseTerm.js');
  const now = new Date();
  for (const { term, targetId } of reports) {
    await Term.updateOne({ term }, { $inc: { count: 1 }, $set: { lastSeenAt: now } }, { upsert: true });
    if (!targetId) continue;
    const bumped = await Term.updateOne({ term, 'targets.id': targetId }, { $inc: { 'targets.$.count': 1 } });
    if (!bumped.matchedCount) {
      await Term.updateOne(
        { term, 'targets.id': { $ne: targetId }, [`targets.${TERM_LIMITS.maxTargets - 1}`]: { $exists: false } },
        { $push: { targets: { id: targetId, count: 1 } } }
      );
    }
  }
}

async function defaultRunModel(messages, { requestId }) {
  const client = createOpenAIClient({ timeoutMs: AI_TIMEOUT_MS });
  await ensureRelayAwake({ maxWaitMs: 15000 });
  const completion = await withAiRetry(async () => client.chat.completions.create({
    model: MODEL,
    messages,
    temperature: 0,
    max_tokens: 6000,
    response_format: { type: 'json_object' }
  }, { timeout: AI_TIMEOUT_MS }), { attempts: 0 }); // ein Versuch: Wake (15 s) + höchstens 60 s bleibt unter dem 90-s-Limit des Clients
  markRelayContact();
  if (completion?.choices?.[0]?.finish_reason === 'length') {
    const truncated = new Error('AI response truncated');
    truncated.code = 'AI_TRUNCATED';
    throw truncated;
  }
  logAiUsage('plan-import', completion?.usage, { model: MODEL, requestId });
  return parseJsonSafely(completion?.choices?.[0]?.message?.content || '', { requestId, context: 'plan-import' });
}

export function createPlanImportRouter(overrides = {}) {
  const auth = overrides.auth || lazyFirebaseAuth;
  const consent = overrides.consent || lazyAiConsent;
  const hasAccess = overrides.access || createPlanImportAccess();
  const runModel = overrides.runModel || defaultRunModel;
  const recordTerms = overrides.recordTerms || defaultRecordTerms;
  const checkTermLimit = overrides.termLimiter || createUserRateLimiter({ windowMs: RATE_LIMIT_WINDOW_MS, max: 20 });
  const claimSlot = overrides.claim || defaultClaim;
  const releaseSlot = overrides.release || defaultRelease;
  const releaseRetryDelayMs = overrides.releaseRetryDelayMs ?? 300;
  const isExempt = overrides.exempt || ((uid) => Boolean(uid) && parseAdminUids(process.env.ADMIN_UIDS).has(uid));
  const checkLimit = overrides.limiter || createUserRateLimiter({ windowMs: RATE_LIMIT_WINDOW_MS, max: RATE_LIMIT_MAX });

  const router = express.Router();

  // Zugang vor allem anderen: Konten ohne Freigabe erfahren nichts und lösen keinen KI-Aufruf aus.
  async function allowed(req, res, next) {
    try {
      if (!(await hasAccess(req.auth?.userId))) {
        return res.status(403).json({ error: 'Plan import is not available for this account', code: 'PLAN_IMPORT_NOT_ALLOWED' });
      }
      next();
    } catch (err) {
      logger.error('[POST /api/plan-import/parse] Zugangsprüfung fehlgeschlagen', { message: err?.message });
      res.status(500).json({ error: 'Failed to check access' });
    }
  }

  function limited(req, res, next) {
    const limit = checkLimit(req.auth?.userId);
    if (!limit.allowed) {
      res.set('Retry-After', String(limit.retryAfterSec));
      return res.status(429).json({ error: 'Too many requests', code: 'AI_RATE_LIMITED', retryAfter: limit.retryAfterSec });
    }
    next();
  }

  router.post('/parse', auth, allowed, limited, consent, async (req, res) => {
    const requestId = `plan_import_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let giveBack = async () => {};
    try {
      const text = sanitizeImportText(req.body?.text);
      const textError = checkImportText(text);
      if (textError) return res.status(400).json({ error: 'Text too short', code: textError });
      const language = sanitizeImportLanguage(req.body?.language);
      const mode = sanitizeImportMode(req.body?.mode);

      // Kontingent atomar beanspruchen, BEVOR die KI aufgerufen wird; ohne Ergebnis wird der Platz zurückgegeben.
      const uid = req.auth?.userId;
      let claim = null;
      if (!(await isExempt(uid))) {
        try {
          claim = await claimSlot(uid);
        } catch (error) {
          logger.warn('⚠️ Plan-Import: Kontingent konnte nicht beansprucht werden', { requestId, message: error?.message });
          return res.status(503).json({ error: 'Quota check failed', code: 'QUOTA_CHECK_FAILED' });
        }
        if (!claim?.claimed && claim?.reason === 'no_profile') {
          return res.status(503).json({ error: 'Quota check failed', code: 'QUOTA_CHECK_FAILED' });
        }
        if (!claim?.claimed) {
          return res.status(429).json({
            error: 'Monthly plan import limit reached',
            code: 'PLAN_IMPORT_LIMIT',
            limit: readPlanImportLimit(),
            resetsAt: nextPlanImportReset().toISOString()
          });
        }
      }
      giveBack = async () => {
        if (!claim) return;
        // Mehrere Versuche: ein kurzer Datenbank-Aussetzer soll den Platz nicht dauerhaft verbrauchen.
        for (let attempt = 1; attempt <= RELEASE_ATTEMPTS; attempt += 1) {
          try { await releaseSlot(uid, claim); return; } catch (error) {
            logger.warn('⚠️ Plan-Import: Kontingent konnte nicht zurückgegeben werden', { requestId, attempt, message: error?.message });
            if (attempt < RELEASE_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, releaseRetryDelayMs * attempt));
          }
        }
      };

      let parsed;
      try {
        parsed = await runModel(buildImportMessages(text, language, mode), { requestId });
      } catch (error) {
        await giveBack();
        if (error?.code === 'AI_NOT_CONFIGURED') {
          return res.status(503).json({ error: 'AI not configured', code: 'AI_NOT_CONFIGURED' });
        }
        logger.error('❌ Plan-Import: KI-Aufruf fehlgeschlagen', { requestId, message: error?.message, errorType: classifyAiError(error) });
        return res.status(502).json({ error: 'AI request failed', code: 'AI_FAILED' });
      }

      const result = normalizeImportResult(parsed, { mode });
      if (mode === 'workout') {
        // Prüfhilfe (keine Nutzertexte): kam der Modus an, und lieferte die KI Wiederholungen?
        const list = Array.isArray(parsed?.days?.[0]?.exercises) ? parsed.days[0].exercises : [];
        logger.info('[plan-import] Modus workout', { requestId, exercises: list.length, withReps: list.filter((e) => Number.isInteger(e?.reps)).length });
      }
      if (!result.ok) {
        await giveBack();
        return res.status(422).json({ error: 'No training plan found in text', code: result.code });
      }
      return res.json({ plan: result.plan });
    } catch (error) {
      await giveBack();
      logger.error('[POST /api/plan-import/parse] Fehler', { requestId, message: error?.message });
      return res.status(500).json({ error: 'Plan import failed' });
    }
  });

  // Unbekannte Begriffe melden (kein KI-Aufruf, keine Einwilligung nötig: nur Name + Katalog-ID, kein Konto-Bezug).
  // Antwort immer 204, damit der Client nichts wiederholt; Fehler werden nur protokolliert.
  router.post('/terms', auth, allowed, (req, res) => {
    const limit = checkTermLimit(req.auth?.userId);
    if (!limit.allowed) return res.status(429).json({ error: 'Too many requests', code: 'RATE_LIMITED' });
    const reports = sanitizeTermReports(req.body);
    if (!reports.length) return res.status(204).end();
    res.status(204).end();
    Promise.resolve(recordTerms(reports)).catch((error) => {
      logger.warn('[POST /api/plan-import/terms] Speichern fehlgeschlagen', { message: error?.message });
    });
  });

  return router;
}

export default createPlanImportRouter();
