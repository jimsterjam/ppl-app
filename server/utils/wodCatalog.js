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
  'wod-12': 'rounds',
  'wod-13': 'rounds',
  'wod-14': 'rounds',
  'wod-15': 'rounds',
  'wod-16': 'rounds',
  'wod-17': 'rounds',
  'wod-18': 'none',
  'wod-19': 'none',
  'wod-20': 'none',
  'wod-21': 'none',
  'wod-22': 'none',
  'wod-23': 'time',
  'wod-24': 'time',
  'wod-25': 'time',
  'wod-26': 'time',
  'wod-27': 'none',
  'wod-28': 'none',
  'wod-29': 'none',
  'wod-30': 'none'
});

export const WOD_IDS = Object.freeze(Object.keys(WOD_RESULT_TYPE_BY_ID));

// Freie Workouts (Absprache 10.12.): drei feste, ohne Gerät, je ein anderes Format. Alle übrigen sind Pro.
// Muss mit FREE_WOD_IDS im Client (client/src/data/wods.js) übereinstimmen (Test wodCatalog.test.js).
export const FREE_WOD_IDS = Object.freeze(['wod-13', 'wod-28', 'wod-18']);

export function isFreeWodId(id) {
  return FREE_WOD_IDS.includes(id);
}
