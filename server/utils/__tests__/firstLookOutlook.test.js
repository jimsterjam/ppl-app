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

// Absprache Jimmy 02.01.: ab dem 2. gleichen Workout nur vergleichen (ohne Wertung/Empfehlung), Bewertung erst ab dem 4.
test('Art des Feedbacks je Anzahl gleicher Workouts', async () => {
  const { feedbackKindForCount, EARLY_COMPARISON_MIN } = await import('../firstLookOutlook.js')
  assert.equal(EARLY_COMPARISON_MIN, 2)
  assert.equal(feedbackKindForCount(1), 'first_look')
  assert.equal(feedbackKindForCount(2), 'early_comparison')
  assert.equal(feedbackKindForCount(3), 'early_comparison')
  // Gegenannahme: ab dem 4. wird bewertet, nie schon vorher
  assert.equal(feedbackKindForCount(4), 'comparison')
  assert.equal(feedbackKindForCount(8), 'comparison')
  // Env-Schwelle <= 2: kein früher Vergleich
  assert.equal(feedbackKindForCount(2, 2), 'comparison')
})

test('Früher Vergleich: fester Hinweis (DE/EN), Prompt verbietet Wertung und Empfehlung, Modell kennt den Wert', async () => {
  const { applyEarlyComparisonOutlook } = await import('../firstLookOutlook.js')
  const { getEarlyComparisonDirectiveText } = await import('../../services/OpenAIProvider.js')
  const de = applyEarlyComparisonOutlook('Text', 'de')
  assert.match(de, /nur ein Vergleich mit dem letzten Mal, noch keine Bewertung/)
  assert.match(de, /mindestens 4 gleichen Workouts/)
  assert.match(applyEarlyComparisonOutlook('Text', 'en'), /at least 4 identical workouts/)
  const directive = getEarlyComparisonDirectiveText()
  assert.match(directive, /early_comparison/)
  assert.match(directive, /KEINE Wertung/)
  assert.match(directive, /KEINE Empfehlung/)
  assert.match(getVerifierChecklistText(), /early_comparison/)
  const w = new Workout({ ai_feedback_kind: 'early_comparison' })
  assert.equal(w.ai_feedback_kind, 'early_comparison')
})
