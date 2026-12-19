// "Your Workout of the Day" – eigene Tages-Workouts im Stil von AMRAP / EMOM / auf Zeit / Tabata.
//
// Absprache 07.12.: eigene Workouts, keine Übernahme fremder Programme und keine Namen von
// Benchmark- oder Hero-Workouts anderer Anbieter. Die Inhalte wurden gegen die Girls-Liste und die
// Hero-Liste abgeglichen (siehe wod.test.js, "Benchmark-Wächter"). Beim Ergänzen neuer Workouts
// diesen Test laufen lassen und die Liste einmal von einer Person gegenlesen lassen.
//
// Aufbau je Workout:
//   id            stabil, wird später am Konto gespeichert – nie umbenennen oder wiederverwenden
//   key           Schlüssel für die Texte (i18n: wod.items.<key>.name / .easier / .harder)
//   format        'amrap' | 'emom' | 'forTime' | 'tabata'
//   resultType    'rounds' (AMRAP: Runden eintragen), 'time' (auf Zeit: Zeit eintragen),
//                 'none' (EMOM und Tabata: nur „erledigt“)
//   durationMin   Dauer in Minuten (AMRAP/EMOM/Tabata)
//   timeCapMin    Zeitlimit in Minuten (nur auf Zeit)
//   rounds        Runden (auf Zeit ohne Leiter)
//   ladder        Wiederholungen je Stufe (auf Zeit als Leiter; die Übungen haben dann keine reps)
//   minutes       EMOM: Aufgaben je Minute, wiederholen sich der Reihe nach
//   tabata        { workSec, restSec, rounds, betweenBlocksSec }
//   movements     { exerciseId (Katalog-ID), exercise (name_en aus dem Katalog), reps | seconds | meters }
//   equipment     'none' | 'kettlebell' | 'dumbbell' | 'barbell' | 'pullUpBar' | 'rope'
//
// Übungsnamen sind in der App immer englisch (Katalog-Name), die Anzeige läuft später über
// getTranslatedExerciseName. Texte (Namen, leichter/schwerer) stehen in client/src/i18n/index.js.

export const WOD_FORMATS = Object.freeze(['amrap', 'emom', 'forTime', 'tabata'])
export const WOD_RESULT_TYPES = Object.freeze(['rounds', 'time', 'none'])
export const WOD_EQUIPMENT = Object.freeze(['none', 'kettlebell', 'dumbbell', 'barbell', 'pullUpBar', 'rope'])

const m = (exerciseId, exercise, amount = {}) => Object.freeze({ exerciseId, exercise, ...amount })

export const WODS = Object.freeze([
  {
    id: 'wod-01', key: 'wod01', format: 'amrap', resultType: 'rounds', durationMin: 12, equipment: ['none'],
    movements: [m('1160', 'burpee', { reps: 8 }), m('3533', 'bodyweight squat', { reps: 12 }), m('0630', 'mountain climber', { reps: 16 })]
  },
  {
    id: 'wod-02', key: 'wod02', format: 'emom', resultType: 'none', durationMin: 12, equipment: ['kettlebell'],
    minutes: [
      [m('0549', 'kettlebell swing', { reps: 12 })],
      [m('1160', 'burpee', { reps: 6 })],
      [m('0001', '3/4 sit-up', { reps: 10 })]
    ]
  },
  {
    id: 'wod-03', key: 'wod03', format: 'forTime', resultType: 'time', rounds: 4, timeCapMin: 15, equipment: ['none'],
    movements: [m('0662', 'push-up', { reps: 15 }), m('0514', 'jump squat', { reps: 12 }), m('0687', 'russian twist', { reps: 20 }), m('9019', 'plank', { seconds: 40 })]
  },
  {
    id: 'wod-04', key: 'wod04', format: 'tabata', resultType: 'none', durationMin: 9, equipment: ['none'],
    tabata: { workSec: 20, restSec: 10, rounds: 8, betweenBlocksSec: 60 },
    movements: [m('1160', 'burpee'), m('0514', 'jump squat')]
  },
  {
    id: 'wod-05', key: 'wod05', format: 'amrap', resultType: 'rounds', durationMin: 10, equipment: ['kettlebell'],
    movements: [m('0549', 'kettlebell swing', { reps: 10 }), m('0534', 'kettlebell goblet squat', { reps: 8 }), m('0662', 'push-up', { reps: 6 })]
  },
  {
    id: 'wod-06', key: 'wod06', format: 'forTime', resultType: 'time', ladder: [10, 8, 6, 4, 2], timeCapMin: 8, equipment: ['kettlebell'],
    movements: [m('0550', 'kettlebell thruster'), m('1160', 'burpee')]
  },
  {
    id: 'wod-07', key: 'wod07', format: 'forTime', resultType: 'time', rounds: 5, timeCapMin: 20, equipment: ['dumbbell'],
    movements: [m('2133', 'farmers walk', { meters: 40 }), m('0431', 'dumbbell step-up', { reps: 10 }), m('0662', 'push-up', { reps: 8 })]
  },
  {
    id: 'wod-08', key: 'wod08', format: 'forTime', resultType: 'time', rounds: 3, timeCapMin: 18, equipment: ['barbell'],
    movements: [m('0032', 'barbell deadlift', { reps: 10 }), m('0662', 'push-up', { reps: 10 }), m('3305', 'barbell thruster', { reps: 10 })]
  },
  {
    id: 'wod-09', key: 'wod09', format: 'emom', resultType: 'none', durationMin: 10, equipment: ['barbell'],
    minutes: [
      [m('0648', 'power clean', { reps: 3 })],
      [m('1160', 'burpee', { reps: 6 })]
    ]
  },
  {
    id: 'wod-10', key: 'wod10', format: 'forTime', resultType: 'time', rounds: 4, timeCapMin: 20, equipment: ['kettlebell', 'pullUpBar'],
    movements: [m('0533', 'front squat kettlebell', { reps: 10 }), m('0652', 'pull-up', { reps: 6 }), m('1460', 'walking lunge', { reps: 10 })]
  },
  {
    id: 'wod-11', key: 'wod11', format: 'forTime', resultType: 'time', rounds: 5, timeCapMin: 15, equipment: ['rope'],
    movements: [m('2612', 'jump rope', { seconds: 60 }), m('3533', 'bodyweight squat', { reps: 10 }), m('0662', 'push-up', { reps: 6 })]
  },
  {
    id: 'wod-12', key: 'wod12', format: 'amrap', resultType: 'rounds', durationMin: 10, equipment: ['none'],
    movements: [m('0471', 'handstand push-up', { reps: 4 }), m('0514', 'jump squat', { reps: 12 }), m('0459', 'flutter kicks', { reps: 20 })]
  },
  {
    id: 'wod-13', key: 'wod13', format: 'amrap', resultType: 'rounds', durationMin: 8, equipment: ['none'],
    movements: [m('3223', 'star jump (male)', { reps: 15 }), m('0662', 'push-up', { reps: 8 }), m('0630', 'mountain climber', { reps: 16 })]
  },
  {
    id: 'wod-14', key: 'wod14', format: 'amrap', resultType: 'rounds', durationMin: 10, equipment: ['dumbbell'],
    movements: [m('1700', 'dumbbell push press', { reps: 8 }), m('0431', 'dumbbell step-up', { reps: 10 }), m('2133', 'farmers walk', { meters: 20 })]
  },
  {
    id: 'wod-15', key: 'wod15', format: 'amrap', resultType: 'rounds', durationMin: 11, equipment: ['none'],
    movements: [m('1460', 'walking lunge', { reps: 12 }), m('0514', 'jump squat', { reps: 10 }), m('9024', 'wall sit', { seconds: 30 })]
  },
  {
    id: 'wod-16', key: 'wod16', format: 'amrap', resultType: 'rounds', durationMin: 9, equipment: ['kettlebell'],
    movements: [m('0548', 'kettlebell sumo high pull', { reps: 8 }), m('0534', 'kettlebell goblet squat', { reps: 8 }), m('0630', 'mountain climber', { reps: 20 })]
  },
  {
    id: 'wod-17', key: 'wod17', format: 'amrap', resultType: 'rounds', durationMin: 8, equipment: ['none'],
    movements: [m('0459', 'flutter kicks', { reps: 20 }), m('0687', 'russian twist', { reps: 16 }), m('9019', 'plank', { seconds: 30 })]
  },
  {
    id: 'wod-18', key: 'wod18', format: 'emom', resultType: 'none', durationMin: 12, equipment: ['none'],
    minutes: [
      [m('0514', 'jump squat', { reps: 12 })],
      [m('0662', 'push-up', { reps: 10 })],
      [m('0630', 'mountain climber', { reps: 20 })]
    ]
  },
  {
    id: 'wod-19', key: 'wod19', format: 'emom', resultType: 'none', durationMin: 10, equipment: ['kettlebell'],
    minutes: [
      [m('0549', 'kettlebell swing', { reps: 15 })],
      [m('0534', 'kettlebell goblet squat', { reps: 8 })]
    ]
  },
  {
    id: 'wod-20', key: 'wod20', format: 'emom', resultType: 'none', durationMin: 15, equipment: ['dumbbell'],
    minutes: [
      [m('1700', 'dumbbell push press', { reps: 6 })],
      [m('0431', 'dumbbell step-up', { reps: 8 })],
      [m('2133', 'farmers walk', { meters: 20 })]
    ]
  },
  {
    id: 'wod-21', key: 'wod21', format: 'emom', resultType: 'none', durationMin: 12, equipment: ['barbell', 'pullUpBar'],
    minutes: [
      [m('0652', 'pull-up', { reps: 5 })],
      [m('0032', 'barbell deadlift', { reps: 6 })],
      [m('1160', 'burpee', { reps: 6 })]
    ]
  },
  {
    id: 'wod-22', key: 'wod22', format: 'emom', resultType: 'none', durationMin: 10, equipment: ['rope'],
    minutes: [
      [m('2612', 'jump rope', { seconds: 40 })],
      [m('0662', 'push-up', { reps: 10 })]
    ]
  },
  {
    id: 'wod-23', key: 'wod23', format: 'forTime', resultType: 'time', rounds: 5, timeCapMin: 18, equipment: ['none'],
    movements: [m('3223', 'star jump (male)', { reps: 10 }), m('1160', 'burpee', { reps: 8 }), m('1460', 'walking lunge', { reps: 12 })]
  },
  {
    id: 'wod-24', key: 'wod24', format: 'forTime', resultType: 'time', rounds: 3, timeCapMin: 15, equipment: ['dumbbell'],
    movements: [m('1700', 'dumbbell push press', { reps: 10 }), m('0431', 'dumbbell step-up', { reps: 12 }), m('2133', 'farmers walk', { meters: 30 })]
  },
  {
    id: 'wod-25', key: 'wod25', format: 'forTime', resultType: 'time', ladder: [12, 9, 6, 3], timeCapMin: 8, equipment: ['kettlebell'],
    movements: [m('0549', 'kettlebell swing'), m('0662', 'push-up')]
  },
  {
    id: 'wod-26', key: 'wod26', format: 'forTime', resultType: 'time', rounds: 4, timeCapMin: 20, equipment: ['barbell'],
    movements: [m('3305', 'barbell thruster', { reps: 8 }), m('0662', 'push-up', { reps: 12 }), m('0514', 'jump squat', { reps: 12 })]
  },
  {
    id: 'wod-27', key: 'wod27', format: 'tabata', resultType: 'none', durationMin: 9, equipment: ['none'],
    tabata: { workSec: 20, restSec: 10, rounds: 8, betweenBlocksSec: 60 },
    movements: [m('0630', 'mountain climber'), m('0459', 'flutter kicks')]
  },
  {
    id: 'wod-28', key: 'wod28', format: 'tabata', resultType: 'none', durationMin: 9, equipment: ['none'],
    tabata: { workSec: 20, restSec: 10, rounds: 8, betweenBlocksSec: 60 },
    movements: [m('3223', 'star jump (male)'), m('0514', 'jump squat')]
  },
  {
    id: 'wod-29', key: 'wod29', format: 'tabata', resultType: 'none', durationMin: 9, equipment: ['none'],
    tabata: { workSec: 20, restSec: 10, rounds: 8, betweenBlocksSec: 60 },
    movements: [m('0662', 'push-up'), m('9024', 'wall sit')]
  },
  {
    id: 'wod-30', key: 'wod30', format: 'tabata', resultType: 'none', durationMin: 9, equipment: ['kettlebell'],
    tabata: { workSec: 20, restSec: 10, rounds: 8, betweenBlocksSec: 60 },
    movements: [m('0549', 'kettlebell swing'), m('0534', 'kettlebell goblet squat')]
  }
])

// Freies Workout (Absprache 19.12., vorher drei): genau eines, ohne Equipment. Alles andere ist Pro. Keine Rotation –
// so bleibt der Rest ein Grund für Pro. Muss mit FREE_WOD_IDS in server/utils/wodCatalog.js
// übereinstimmen (Test wodCatalog.test.js). IDs nie ändern, sonst verlieren Nutzer den Zugang zu ihrem Verlauf.
export const FREE_WOD_IDS = Object.freeze(['wod-13'])
export const FREE_WODS = Object.freeze(FREE_WOD_IDS.map((id) => WODS.find((w) => w.id === id)))
export const isFreeWod = (id) => FREE_WOD_IDS.includes(id)

// Eigene Workouts aus dem Baukasten (Pro) liegen je Konto im Speicher (utils/customWodRegistry.js, stores/wodCustomStore.js).
// Dieses Modul bleibt frei von Vue und Speicher (der Server-Test und die Website laden es direkt); die Registry meldet sich hier an.
let customResolver = () => null
export function setCustomWodResolver(fn) {
  customResolver = typeof fn === 'function' ? fn : () => null
}

export function getWodById(id) {
  return WODS.find((w) => w.id === id) || customResolver(id) || null
}
