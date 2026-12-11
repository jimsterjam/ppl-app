import express from 'express';
import { parseAdminUids } from '../middleware/adminAuth.js';
import { logger } from '../utils/logger.js';
import { createUserRateLimiter } from '../utils/userRateLimit.js';
import { classifyAiError, parseJsonSafely, withAiRetry } from '../utils/aiUtils.js';
import { createOpenAIClient, ensureRelayAwake, markRelayContact } from '../utils/aiClientFactory.js';
import { logAiUsage } from '../utils/aiUsageLog.js';
import {
  buildImportMessages,
  checkImportText,
  normalizeImportResult,
  sanitizeImportLanguage,
  sanitizeImportText
} from '../utils/planImport.js';

// Plan-Import: Text eines Trainingsplans -> Vorschau (Tage, Übungen, Sätze, Startgewichte). Speichert nichts; der Client legt
// den Plan nach dem Bestätigen über die bestehende Plan-Speicherung an.
//
// Zugang (Absprache 11.12.): zunächst NUR Admin (ADMIN_UIDS). Bezahlte Konten kommen später dazu - dann hier
// `createPlanImportAccess` um `resolvePlan(...).paid` erweitern (wie routes/wodLogs.js). Kontingent: Admin und bezahlte Konten
// haben kein KI-Limit, deshalb wird hier kein Platz im Kontingent beansprucht; öffnet man den Import für Free-Konten, muss
// vorher claimAiQuotaSlot/releaseAiQuotaSlot (utils/aiQuotaClaim.js) eingebaut werden.

const MODEL = 'gpt-4o-mini';
const AI_TIMEOUT_MS = Math.max(5000, Number(process.env.AI_OPENAI_TIMEOUT_MS) || 15000) * 2;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 6;

export function createPlanImportAccess({ env = process.env } = {}) {
  return async (userId) => Boolean(userId) && parseAdminUids(env.ADMIN_UIDS).has(userId);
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

async function defaultRunModel(messages, { requestId }) {
  const client = createOpenAIClient({ timeoutMs: AI_TIMEOUT_MS });
  await ensureRelayAwake({ maxWaitMs: 15000 });
  const completion = await withAiRetry(async () => client.chat.completions.create({
    model: MODEL,
    messages,
    temperature: 0,
    max_tokens: 6000,
    response_format: { type: 'json_object' }
  }, { timeout: AI_TIMEOUT_MS }), { attempts: 0 }); // ein Versuch: Wake (15 s) + 30 s bleibt unter dem 90-s-Limit des Clients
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
    try {
      const text = sanitizeImportText(req.body?.text);
      const textError = checkImportText(text);
      if (textError) return res.status(400).json({ error: 'Text too short', code: textError });
      const language = sanitizeImportLanguage(req.body?.language);

      let parsed;
      try {
        parsed = await runModel(buildImportMessages(text, language), { requestId });
      } catch (error) {
        if (error?.code === 'AI_NOT_CONFIGURED') {
          return res.status(503).json({ error: 'AI not configured', code: 'AI_NOT_CONFIGURED' });
        }
        logger.error('❌ Plan-Import: KI-Aufruf fehlgeschlagen', { requestId, message: error?.message, errorType: classifyAiError(error) });
        return res.status(502).json({ error: 'AI request failed', code: 'AI_FAILED' });
      }

      const result = normalizeImportResult(parsed);
      if (!result.ok) return res.status(422).json({ error: 'No training plan found in text', code: result.code });
      return res.json({ plan: result.plan });
    } catch (error) {
      logger.error('[POST /api/plan-import/parse] Fehler', { requestId, message: error?.message });
      return res.status(500).json({ error: 'Plan import failed' });
    }
  });

  return router;
}

export default createPlanImportRouter();
