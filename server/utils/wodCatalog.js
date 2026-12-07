// Feste Liste der Tages-Workouts ("Your Workout of the Day") auf dem Server: Der Server speichert nur
// Ergebnisse zu Workouts aus dieser Liste (Werte aus fester Liste, nie ungeprüft vom Client – siehe
// CLAUDE.md, "Wo kein Freitext nötig ist").
//
// Die Inhalte selbst (Übungen, Mengen, Texte) liegen im Client (client/src/data/wods.js). Hier stehen
// nur die IDs und die Ergebnisart. Der Test utils/__tests__/wodCatalog.test.js gleicht beide Listen ab,
// damit sie nicht auseinanderlaufen. Neue Workouts: erst hier und im Client eintragen, IDs nie wiederverwenden.
//
// Ergebnisart: 'rounds' = Runden (AMRAP), 'time' = Zeit in Sekunden (auf Zeit), 'none' = nur "erledigt"
// (EMOM, Tabata).
export const WOD_RESULT_TYPE_BY_ID = Object.freeze({
  'wod-01': 'rounds',
  'wod-02': 'none',
  'wod-03': 'time',
  'wod-04': 'none',
  'wod-05': 'rounds',
  'wod-06': 'time',
  'wod-07': 'time',
  'wod-08': 'time',
  'wod-09': 'none',
  'wod-10': 'time',
  'wod-11': 'time',
  'wod-12': 'rounds'
});

export const WOD_IDS = Object.freeze(Object.keys(WOD_RESULT_TYPE_BY_ID));
