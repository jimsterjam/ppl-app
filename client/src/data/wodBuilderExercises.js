// Übungen für den Baukasten "Eigenes Workout" (Pro): die Übungen der fertigen Workouts (Bild, deutscher Du-Text, Warm-up-Zuordnung)
// mit festen Einheiten und Startmengen. Übungen darüber hinaus siehe unten (Katalog).
// Muss mit WOD_BUILDER_EXERCISES in server/utils/wodCatalog.js übereinstimmen (Test wodCatalog.test.js).
//
//   exerciseId   Katalog-ID
//   exercise     englischer Name (wie im Katalog, Anzeige über wodExerciseLabel)
//   unit         'reps' | 'seconds' | 'meters'
//   equipment    'none' | 'kettlebell' | 'dumbbell' | 'barbell' | 'pullUpBar' | 'rope'
//   start        Vorschlag für die Menge, wenn die Übung neu hinzugefügt wird (aus den fertigen Workouts)
//   step         Schrittweite der Plus-/Minus-Knöpfe

export const WOD_AMOUNT_LIMITS = Object.freeze({
  reps: Object.freeze({ min: 1, max: 200, step: 1 }),
  seconds: Object.freeze({ min: 5, max: 600, step: 5 }),
  meters: Object.freeze({ min: 5, max: 500, step: 5 })
})

const e = (exerciseId, exercise, unit, equipment, start) => Object.freeze({ exerciseId, exercise, unit, equipment, start })

export const WOD_BUILDER_EXERCISES = Object.freeze([
  e('1160', 'burpee', 'reps', 'none', 8),
  e('3533', 'bodyweight squat', 'reps', 'none', 12),
  e('0514', 'jump squat', 'reps', 'none', 12),
  e('1460', 'walking lunge', 'reps', 'none', 12),
  e('0662', 'push-up', 'reps', 'none', 10),
  e('0471', 'handstand push-up', 'reps', 'none', 4),
  e('0630', 'mountain climber', 'reps', 'none', 16),
  e('3223', 'star jump (male)', 'reps', 'none', 15),
  e('0001', '3/4 sit-up', 'reps', 'none', 10),
  e('0459', 'flutter kicks', 'reps', 'none', 20),
  e('0687', 'russian twist', 'reps', 'none', 16),
  e('9019', 'plank', 'seconds', 'none', 30),
  e('9024', 'wall sit', 'seconds', 'none', 30),
  e('0652', 'pull-up', 'reps', 'pullUpBar', 6),
  e('0549', 'kettlebell swing', 'reps', 'kettlebell', 12),
  e('0534', 'kettlebell goblet squat', 'reps', 'kettlebell', 8),
  e('0550', 'kettlebell thruster', 'reps', 'kettlebell', 8),
  e('0533', 'front squat kettlebell', 'reps', 'kettlebell', 10),
  e('0548', 'kettlebell sumo high pull', 'reps', 'kettlebell', 8),
  e('0431', 'dumbbell step-up', 'reps', 'dumbbell', 10),
  e('1700', 'dumbbell push press', 'reps', 'dumbbell', 8),
  e('2133', 'farmers walk', 'meters', 'dumbbell', 20),
  e('0032', 'barbell deadlift', 'reps', 'barbell', 10),
  e('3305', 'barbell thruster', 'reps', 'barbell', 8),
  e('0648', 'power clean', 'reps', 'barbell', 3),
  e('2612', 'jump rope', 'seconds', 'rope', 40)
])

const byId = new Map(WOD_BUILDER_EXERCISES.map((x) => [x.exerciseId, x]))

// Alle anderen Übungen der App kommen aus dem Katalog (Absprache 20.12.: der Baukasten hat die ganze Übungsliste).
// Dieses Modul bleibt frei von Vue und JSON (der Server-Test importiert es); die Katalog-Anbindung meldet sich über
// setBuilderCatalogResolver an (utils/wodBuilderCatalog.js). Die 26 oben haben Vorrang (Einheit, Startmenge).
let catalogResolver = () => null
export function setBuilderCatalogResolver(fn) {
  catalogResolver = typeof fn === 'function' ? fn : () => null
}
export const builderExerciseById = (id) => byId.get(id) || catalogResolver(id)
