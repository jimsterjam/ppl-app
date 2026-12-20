// Welcher Plan gilt für einen Nutzer? Gleiche Regeln wie getEntitlements in routes/workouts.js und
// resolveEffectivePlan in routes/subscription.js: in Produktion immer der gespeicherte Plan, außerhalb
// von Produktion optional per SUBSCRIPTION_FORCE_PLAN überschrieben (alle oder Allowlist).

import { parseAdminUids } from '../middleware/adminAuth.js';

const PLANS = ['free', 'pro', 'elite'];

// Admin-Konten (ADMIN_UIDS) haben immer vollen Zugang. Ohne das überschreibt ein Test-Kauf (Sandbox, Ablauf per Webhook)
// das von Hand gesetzte Pro des Admin-Kontos mit "free". Leere/fehlende Liste = niemand (nie offen).
export function isAdminUser(userId = '', env = process.env) {
  return Boolean(userId) && parseAdminUids(env.ADMIN_UIDS).has(String(userId));
}

// Gespeicherter Plan, für Admin-Konten mindestens "pro" (Elite bleibt Elite).
export function planWithAdminAccess(plan = 'free', userId = '', env = process.env) {
  return plan === 'free' && isAdminUser(userId, env) ? 'pro' : plan;
}

export function isPaidPlan(plan = 'free') {
  return plan === 'pro' || plan === 'elite';
}

// Bezahlter Plan aus einem App-Store-Abo (source 'revenuecat'): gilt nur bis zum Ablaufdatum plus Karenzzeit. Die
// Karenzzeit deckt verspätete Webhooks ab (RevenueCat wiederholt Zustellungen bis zu ca. 80 Minuten). Fehlt das
// Ablaufdatum oder stammt der Plan nicht aus einem Kauf (Altdaten, Admin-Handarbeit), gilt der gespeicherte Plan unverändert.
export const SUBSCRIPTION_EXPIRY_GRACE_MS = 24 * 60 * 60 * 1000;

export function storedPlanOf(subscription, now = Date.now()) {
  const plan = PLANS.includes(subscription?.plan) ? subscription.plan : 'free';
  if (!isPaidPlan(plan) || subscription?.source !== 'revenuecat' || !subscription?.expiresAt) return plan;
  const expiresAtMs = new Date(subscription.expiresAt).getTime();
  if (!Number.isFinite(expiresAtMs)) return 'free';
  return expiresAtMs + SUBSCRIPTION_EXPIRY_GRACE_MS < now ? 'free' : plan;
}

function readEnv(env) {
  return {
    forcePlan: String(env.SUBSCRIPTION_FORCE_PLAN || '').trim().toLowerCase(),
    forceScope: String(env.SUBSCRIPTION_FORCE_SCOPE || 'all').trim().toLowerCase(),
    allowlist: String(env.SUBSCRIPTION_FORCE_ALLOWLIST || '').split(',').map((e) => e.trim()).filter(Boolean),
    isProduction: env.NODE_ENV === 'production'
  };
}

/**
 * @returns {{ plan: 'free'|'pro'|'elite', paid: boolean, planSource: 'db'|'override' }}
 */
export function resolvePlan(profilePlan = 'free', userId = '', env = process.env) {
  const stored = planWithAdminAccess(PLANS.includes(profilePlan) ? profilePlan : 'free', userId, env);
  const { forcePlan, forceScope, allowlist, isProduction } = readEnv(env);
  const forced = PLANS.includes(forcePlan) ? forcePlan : '';
  const overrideApplies = !isProduction && forced &&
    (forceScope !== 'allowlist' || (userId && allowlist.includes(userId)));
  const plan = overrideApplies ? forced : stored;
  return { plan, paid: isPaidPlan(plan), planSource: overrideApplies ? 'override' : 'db' };
}
