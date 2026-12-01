import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFirstLookOutlook, applyFirstLookOutlook, isFirstLook, FIRST_LOOK_COMPARISON_MIN } from '../firstLookOutlook.js'
import { getFirstLookDirectiveText, getCoachSystemPromptText } from '../../services/OpenAIProvider.js'
import { getVerifierChecklistText } from '../../services/feedbackVerificationService.js'
import Workout from '../../models/Workout.js'

// Absprache Jimmy 29.10.: Erste Einordnung bei den ersten 3 gleichen Workouts, ab dem 4. das vergleichende Feedback.
test('Schwelle: 1.-3. gleiches Workout = Erste Einordnung, ab dem 4. Vergleich', () => {
  assert.equal(FIRST_LOOK_COMPARISON_MIN, 4)
  assert.equal(isFirstLook(1), true)
  assert.equal(isFirstLook(3), true)
  assert.equal(isFirstLook(4), false)
  assert.equal(isFirstLook(8), false)
})

test('Hinweis (fester App-Text): nur die Eigenverantwortung bei der Ausführung, keine Ankündigung von Empfehlungen (Absprache 01.12.)', () => {
  const de = buildFirstLookOutlook('de')
  assert.match(de, /Achte immer auf saubere Ausführung/)
  assert.match(de, /Die App kann das nicht prüfen/)
  assert.match(de, /Verantwortung/)
  // Gegenprobe: die frühere Ankündigung ist weg (Empfehlungen, Zahlenbeispiel, Vergleich ab dem 4. Workout, "So geht es weiter")
  for (const old of [/So geht es weiter/, /gibt dir die App Empfehlungen/, /3×10 auf 3×11/, /Ab dem 4\. gleichen Workout/]) assert.doesNotMatch(de, old)
  assert.equal(de.includes('\n'), false, 'ein einziger Absatz')
  const en = buildFirstLookOutlook('en')
  assert.match(en, /Always keep your form clean/)
  assert.match(en, /cannot check that/)
  assert.match(en, /responsibility/)
  for (const old of [/What comes next/, /gives you recommendations/, /3×10 to 3×11/, /4th identical workout/]) assert.doesNotMatch(en, old)
  assert.equal(buildFirstLookOutlook('fr'), de)
})

test('Hinweis wird nach dem KI-Text angehängt; ohne KI-Text steht er allein', () => {
  const text = applyFirstLookOutlook('Starker Start! 💪', 'de')
  assert.ok(text.startsWith('Starker Start! 💪\n\nAchte immer auf saubere Ausführung'))
  assert.ok(applyFirstLookOutlook('', 'de').startsWith('Achte immer auf saubere Ausführung'))
})

test('Prompt-Modus: keine Vergleiche, keine Empfehlungen, keine Ausführungsaussagen; Vorrang vor dem Output-Format', () => {
  const directive = getFirstLookDirectiveText()
  assert.match(directive, /feedback_mode: "first_look"/)
  assert.match(directive, /VORRANG VOR DEM OUTPUT-FORMAT/)
  assert.match(directive, /KEINE Vergleiche mit früheren Einheiten/)
  assert.match(directive, /KEINE Empfehlung zu Gewicht oder Wiederholungen/)
  assert.match(directive, /KEINE Aussage zur Ausführung/)
  // Der Standard-Prompt bleibt unverändert (Modus nur bei first_look angehängt)
  assert.doesNotMatch(getCoachSystemPromptText(), /feedback_mode: "first_look"/)
})

test('Prüf-KI kennt die Erste Einordnung (Regel 26)', () => {
  const checklist = getVerifierChecklistText()
  assert.match(checklist, /26\. ERSTE EINORDNUNG/)
  assert.match(checklist, /first_look/)
})

test('Workout.ai_feedback_kind: nur bekannte Werte, sonst null', () => {
  assert.equal(new Workout({ userId: 'u', ai_feedback_kind: 'first_look' }).ai_feedback_kind, 'first_look')
  assert.equal(new Workout({ userId: 'u', ai_feedback_kind: 'comparison' }).ai_feedback_kind, 'comparison')
  assert.equal(new Workout({ userId: 'u', ai_feedback_kind: 'x' }).ai_feedback_kind, null)
  assert.equal(new Workout({ userId: 'u' }).ai_feedback_kind, null)
})
