// Kurzinhalt eines Workouts für die Liste: zeigt, was drinsteckt, ohne das Workout zu öffnen.
// Nur für freigeschaltete Workouts verwenden – gesperrte zeigen in der Liste nur den Namen (Absprache Jimmy 19.12.).
// `t` ist die Übersetzungsfunktion (vue-i18n), so bleibt alles ohne Komponente testbar.
import { wodAmountText, wodExerciseLabel, wodScopeText } from '@/utils/wodDisplay'

function movementText(movement, t) {
  const amount = wodAmountText(movement, t)
  const label = wodExerciseLabel(movement.exercise)
  return amount ? `${amount} ${label}` : label
}

/** "15× Star Jump · 8× Push-up", EMOM: "Min 1: 12× Jump Squat · Min 2: …", Tabata: "Star Jump / Jump Squat · 20 s Belastung, 10 s Pause". */
export function wodPreviewText(wod, t) {
  if (wod.format === 'emom') {
    return wod.minutes
      .map((moves, i) => t('wod.preview.emomMinute', { n: i + 1, what: moves.map((mv) => movementText(mv, t)).join(' + ') }))
      .join(' · ')
  }
  if (wod.format === 'tabata') {
    const moves = wod.movements.map((mv) => wodExerciseLabel(mv.exercise)).join(' / ')
    return t('wod.preview.tabata', { moves, work: wod.tabata.workSec, rest: wod.tabata.restSec })
  }
  const moves = wod.movements.map((mv) => movementText(mv, t)).join(' · ')
  if (wod.format === 'forTime' && wod.ladder) return `${wodScopeText(wod, t)}: ${moves}`
  return moves
}
