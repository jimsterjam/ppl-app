// Hinweiskarte „Noch kein Trainingsplan?“ im Dashboard (Absprache Jimmy 12.12.): Neueinsteiger sollen erfahren, dass es Pläne gibt
// und wo man sie anlegt (Vorlage, selbst bauen, Text übernehmen). Sie erscheint nur, solange das Konto keinen Plan hat und die
// Karte nicht weggetippt wurde; ein laufendes Workout (Entwurf) hat Vorrang.
export const PLAN_NUDGE_DISMISSED_KEY = 'ppl_plan_nudge_dismissed_v1'

/**
 * @param {{ plansLoaded: boolean, hasAnyPlan: boolean, dismissed: boolean, hasDraft: boolean }} state
 */
export function showNoPlanNudge({ plansLoaded, hasAnyPlan, dismissed, hasDraft } = {}) {
  return Boolean(plansLoaded) && !hasAnyPlan && !dismissed && !hasDraft
}
