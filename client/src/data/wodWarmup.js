// Warm-up zu den Tages-Workouts (Absprache Jimmy 13.12.): kurz und passend zu den Übungen des Workouts.
//
// Aufbau, immer gleich:
//   1. Cardio, mindestens 3 Minuten (Cardio-Gerät, sonst Cardio ohne Gerät)
//   2. höchstens 3 leichte Vorbereitungsübungen, passend zu den Bewegungen des Workouts
//      (z. B. Bodyweight Squats vor Jump Squats, Knee Push-ups vor Push-ups)
//
// Jede Workout-Übung (Katalog-ID) verweist auf eine oder mehrere Vorbereitungen (Schlüssel → Texte in i18n:
// wod.warmup.prep.<Schlüssel>.{name,amount,how}). Der Test wodWarmup.test.js stellt sicher, dass jede Übung
// jedes Workouts hier einen Eintrag hat – wer ein Workout mit einer neuen Übung ergänzt, muss sie hier eintragen.

export const WARMUP_CARDIO_MIN = 3
export const WARMUP_MAX_PREP = 3
const MINUTES_PER_PREP = 1
const LOADED_EQUIPMENT = Object.freeze(['kettlebell', 'dumbbell', 'barbell'])

export const WARMUP_PREP_KEYS = Object.freeze([
  'squat', 'kneePushUp', 'hinge', 'lunge', 'overheadReach', 'hang', 'deadBug', 'inchworm', 'climber', 'calfBounce'
])

// Katalog-ID der Workout-Übung → Vorbereitungen (in der Reihenfolge ihrer Bedeutung)
export const WARMUP_PREP_BY_EXERCISE = Object.freeze({
  '0001': ['deadBug'], // 3/4 sit-up
  '0032': ['hinge'], // barbell deadlift
  '0431': ['lunge'], // dumbbell step-up
  '0459': ['deadBug'], // flutter kicks
  '0471': ['kneePushUp', 'overheadReach'], // handstand push-up
  '0514': ['squat'], // jump squat
  '0533': ['squat'], // front squat kettlebell
  '0534': ['squat'], // kettlebell goblet squat
  '0548': ['hinge'], // kettlebell sumo high pull
  '0549': ['hinge'], // kettlebell swing
  '0550': ['squat', 'overheadReach'], // kettlebell thruster
  '0630': ['climber'], // mountain climber
  '0648': ['hinge'], // power clean
  '0652': ['hang'], // pull-up
  '0662': ['kneePushUp'], // push-up
  '0687': ['deadBug'], // russian twist
  '1160': ['inchworm'], // burpee
  '1460': ['lunge'], // walking lunge
  '1700': ['overheadReach'], // dumbbell push press
  '2133': ['hinge'], // farmers walk
  '2612': ['calfBounce'], // jump rope
  '3223': ['squat'], // star jump
  '3305': ['squat', 'overheadReach'], // barbell thruster
  '3533': ['squat'], // bodyweight squat
  '9019': ['deadBug'], // plank
  '9024': ['squat'] // wall sit
})

function movementsOf(wod) {
  return [...(wod?.movements || []), ...(wod?.minutes || []).flat()]
}

/**
 * Warm-up für ein Workout: { cardioMin, prep: [Schlüssel, …], loaded, totalMin }.
 * Die Vorbereitungen folgen der Reihenfolge der Übungen im Workout, ohne Doppelte, höchstens WARMUP_MAX_PREP.
 * `loaded`: das Workout nutzt Gewichte (Kettlebell, Kurzhantel, Langhantel) → Hinweis „leicht beginnen“.
 */
export function buildWodWarmup(wod) {
  if (!wod) return null
  // Bewusst nur die ersten WARMUP_MAX_PREP verschiedenen Vorbereitungen in Reihenfolge der Übungen: lieber kurz als vollständig (Jimmy 13.12.)
  const prep = []
  for (const mv of movementsOf(wod)) {
    for (const key of WARMUP_PREP_BY_EXERCISE[mv.exerciseId] || []) {
      if (!prep.includes(key) && prep.length < WARMUP_MAX_PREP) prep.push(key)
    }
  }
  const loaded = (wod.equipment || []).some((e) => LOADED_EQUIPMENT.includes(e))
  return { cardioMin: WARMUP_CARDIO_MIN, prep, loaded, totalMin: WARMUP_CARDIO_MIN + prep.length * MINUTES_PER_PREP }
}
