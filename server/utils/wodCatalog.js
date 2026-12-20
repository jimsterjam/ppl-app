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

// Freies Workout (Absprache 19.12., vorher drei): genau eines, ohne Equipment. Alle übrigen sind Pro.
// Muss mit FREE_WOD_IDS im Client (client/src/data/wods.js) übereinstimmen (Test wodCatalog.test.js).
export const FREE_WOD_IDS = Object.freeze(['wod-13']);

export function isFreeWodId(id) {
  return FREE_WOD_IDS.includes(id);
}

// Baukasten für eigene Workouts (Pro): Die 26 Übungen der fertigen Workouts haben feste Werte (Einheit, hier gelistet);
// alle übrigen Übungen des Katalogs löst utils/wodCustom.js (resolveBuilderExercise) auf (Absprache 20.12.: ganze
// Übungsliste). Der Server setzt den Namen immer selbst (nie vom Client). Einheit je Übung: 'reps' (Wiederholungen), 'seconds' (Sekunden), 'meters' (Meter).
// Muss mit WOD_BUILDER_EXERCISES im Client (client/src/data/wodBuilderExercises.js) übereinstimmen (Test wodCatalog.test.js).
export const WOD_BUILDER_EXERCISES = Object.freeze({
  '0001': Object.freeze({ name: '3/4 sit-up', unit: 'reps' }),
  '0032': Object.freeze({ name: 'barbell deadlift', unit: 'reps' }),
  '0431': Object.freeze({ name: 'dumbbell step-up', unit: 'reps' }),
  '0459': Object.freeze({ name: 'flutter kicks', unit: 'reps' }),
  '0471': Object.freeze({ name: 'handstand push-up', unit: 'reps' }),
  '0514': Object.freeze({ name: 'jump squat', unit: 'reps' }),
  '0533': Object.freeze({ name: 'front squat kettlebell', unit: 'reps' }),
  '0534': Object.freeze({ name: 'kettlebell goblet squat', unit: 'reps' }),
  '0548': Object.freeze({ name: 'kettlebell sumo high pull', unit: 'reps' }),
  '0549': Object.freeze({ name: 'kettlebell swing', unit: 'reps' }),
  '0550': Object.freeze({ name: 'kettlebell thruster', unit: 'reps' }),
  '0630': Object.freeze({ name: 'mountain climber', unit: 'reps' }),
  '0648': Object.freeze({ name: 'power clean', unit: 'reps' }),
  '0652': Object.freeze({ name: 'pull-up', unit: 'reps' }),
  '0662': Object.freeze({ name: 'push-up', unit: 'reps' }),
  '0687': Object.freeze({ name: 'russian twist', unit: 'reps' }),
  '1160': Object.freeze({ name: 'burpee', unit: 'reps' }),
  '1460': Object.freeze({ name: 'walking lunge', unit: 'reps' }),
  '1700': Object.freeze({ name: 'dumbbell push press', unit: 'reps' }),
  '2133': Object.freeze({ name: 'farmers walk', unit: 'meters' }),
  '2612': Object.freeze({ name: 'jump rope', unit: 'seconds' }),
  '3223': Object.freeze({ name: 'star jump (male)', unit: 'reps' }),
  '3305': Object.freeze({ name: 'barbell thruster', unit: 'reps' }),
  '3533': Object.freeze({ name: 'bodyweight squat', unit: 'reps' }),
  '9019': Object.freeze({ name: 'plank', unit: 'seconds' }),
  '9024': Object.freeze({ name: 'wall sit', unit: 'seconds' })
});

// IDs eigener Workouts: vom Client erzeugt ("cwod_" + Zufallszeichen), je Konto eindeutig.
export const CUSTOM_WOD_ID = /^cwod_[A-Za-z0-9]{10,40}$/;
export const isCustomWodId = (id) => typeof id === 'string' && CUSTOM_WOD_ID.test(id);

/** Ergebnisart nach Format (wie bei den fertigen Workouts). */
export const RESULT_TYPE_BY_FORMAT = Object.freeze({ amrap: 'rounds', forTime: 'time', emom: 'none', tabata: 'none' });
