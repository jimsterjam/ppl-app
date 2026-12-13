// Der Plan-Knopf im Dashboard (Absprache Jimmy 12.12.): ohne Plan „Trainingsplan anlegen“ (-> Neuer Plan), mit Plan „Meine
// Trainingspläne“ (-> Planliste).
export function planEntryTarget(hasAnyPlan) {
  return hasAnyPlan
    ? { route: 'plans', labelKey: 'dashboard.myPlans' }
    : { route: 'plan-new', labelKey: 'dashboard.createPlan' }
}
