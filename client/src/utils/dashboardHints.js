// Hinweiszeile für Neueinsteiger im Dashboard („Wähle, was du heute trainierst: Push = Drücken …“).
// Sie entfällt, sobald ein Plan da ist: die Karte „Heute“ sagt dann schon, was zu tun ist, und die Zeile (~76 px) ließ das
// Dashboard mit „Workout des Tages“ auf einem iPhone 13 um ca. 54 px scrollen (Copilot-Fund zu PR 234, Freigabe Jimmy 07.12.).

/**
 * @param {{ isFirstUse: boolean, hasTodayPlan: boolean }} state
 * @returns {boolean}
 */
export function showFirstUseHint({ isFirstUse, hasTodayPlan } = {}) {
  return Boolean(isFirstUse) && !hasTodayPlan
}
