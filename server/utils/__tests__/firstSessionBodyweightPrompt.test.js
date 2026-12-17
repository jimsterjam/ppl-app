import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWorkoutProgression, structureAnalysisForAI } from '../../services/trainingAnalysisService.js';
import { OpenAIProvider } from '../../services/OpenAIProvider.js';

process.env.OPENAI_API_KEY ||= 'test-key';

function promptFor(exercises) {
  const workout = { _id: 'w1', date: new Date(), exercises };
  const structured = structureAnalysisForAI(analyzeWorkoutProgression(workout, [], {}), {});
  return { structured, prompt: new OpenAIProvider().buildPrompt(structured) };
}

const bodyweightSets = [1, 2, 3].map(() => ({ reps: 10, weight: 0, done: true }));

describe('Erste Session einer Körpergewicht-Übung (Fehler 16.12.)', () => {
  test('3x10 ohne Gewicht: Sätze stehen im Prompt, nicht "Keine Satzdaten erfasst"', () => {
    const { structured, prompt } = promptFor([{ name: 'Diamond Push-Up', weight: 0, reps: 10, setDetails: bodyweightSets }]);
    assert.equal(structured.exercises[0].current_sets_list.length, 3);
    assert.ok(!prompt.includes('Keine Satzdaten erfasst'));
    assert.match(prompt, /Körpergewicht \(ohne Zusatzgewicht\) × 10 Wdh\./);
  });


  test('unveränderte Übung steht nicht in beiden Volumen-Listen', () => {
    const { structured } = promptFor([{ name: 'Diamond Push-Up', weight: 0, reps: 10, setDetails: bodyweightSets }]);
    assert.equal(structured.top_improvements.length, 0);
    assert.equal(structured.top_declines.length, 0);
  });
});

describe('Gegenannahmen zur ersten Session', () => {
  test('mit Gewicht: Satzgewicht steht im Prompt, Verifier erlaubt die Zahlen', async () => {
    const sets = [{ reps: 8, weight: 60, done: true }, { reps: 0, weight: 60, done: true }];
    const { structured, prompt } = promptFor([{ name: 'Bench Press', weight: 60, reps: 8, setDetails: sets }]);
    assert.equal(structured.exercises[0].current_sets_list.length, 1, 'Satz mit 0 Wdh. zählt nicht');
    assert.match(prompt, /Satz 1: 60kg × 8 Wdh\./);
    const { collectAllowedNumbers } = await import('../../services/feedbackVerificationService.js');
    {
      const allowed = collectAllowedNumbers(structured);
      assert.ok([...allowed].includes(480));
    }
  });

  test('mit früherer Session gibt es den Satzvergleich und KEINE current_sets_list', () => {
    const prev = { _id: 'w0', completed: true, date: new Date(Date.now() - 7 * 864e5), exercises: [{ name: 'Diamond Push-Up', weight: 0, reps: 10, setDetails: bodyweightSets }] };
    const cur = { _id: 'w1', date: new Date(), exercises: [{ name: 'Diamond Push-Up', weight: 0, reps: 10, setDetails: bodyweightSets }] };
    const structured = structureAnalysisForAI(analyzeWorkoutProgression(cur, [prev], {}), {});
    assert.ok(structured.exercises[0].sets_comparison?.length > 0);
    assert.equal(structured.exercises[0].current_sets_list, undefined);
  });
});
