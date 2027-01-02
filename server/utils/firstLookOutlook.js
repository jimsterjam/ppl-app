// "Erste Einordnung" (Absprache Jimmy 29.10.): Solange es weniger als FIRST_LOOK_COMPARISON_MIN gleiche Workouts gibt,
// fehlt die Vergleichsbasis. Die KI ordnet dann nur diese eine Einheit ein; der Hinweis darunter ist FESTER Text der
// App (nicht von der KI): Er erinnert daran, dass die Ausführung in Eigenverantwortung liegt - die App kann sie nicht
// prüfen. Die frühere Ankündigung der Empfehlungen entfällt (Absprache 01.12.: unnötig und lästig; die Steigerungsregel
// steht im Hinweis über den Sätzen und in der FAQ).

// Ab dieser Anzahl gleicher Workouts (inkl. des aktuellen) gibt es das vergleichende Feedback.
export const FIRST_LOOK_COMPARISON_MIN = 4;

const OUTLOOK = {
  de: ['Achte immer auf saubere Ausführung und darauf, nicht zu schummeln. Die App kann das nicht prüfen – das liegt in deiner Verantwortung.'],
  en: ['Always keep your form clean and do not cheat on reps. The app cannot check that – it is your own responsibility.']
};

/** @param {'de'|'en'} language */
export function buildFirstLookOutlook(language = 'de') {
  return (OUTLOOK[language === 'en' ? 'en' : 'de']).join('\n\n');
}

// Ab dieser Anzahl gleicher Workouts gibt es einen reinen Vergleich mit dem letzten Mal (Absprache Jimmy 02.01.):
// nur Fakten (mehr/gleich/weniger), KEINE Wertung, KEINE Empfehlung. Bewertung und Empfehlungen erst ab FIRST_LOOK_COMPARISON_MIN.
export const EARLY_COMPARISON_MIN = 2;

const EARLY_OUTLOOK = {
  de: ['Das ist nur ein Vergleich mit dem letzten Mal, noch keine Bewertung. Ob es vorangeht, lässt sich erst nach mindestens 4 gleichen Workouts sagen. Bis dahin: einfach so weitermachen. Achte dabei immer auf saubere Ausführung – das kann die App nicht prüfen.'],
  en: ['This is only a comparison with last time, not a rating yet. Whether you are progressing can only be judged after at least 4 identical workouts. Until then, simply keep going. Always keep your form clean – the app cannot check that.']
};

/**
 * Art des Feedbacks je Anzahl gleicher Workouts (inkl. des aktuellen):
 * 'first_look' (unter EARLY_COMPARISON_MIN), 'early_comparison' (bis vor `judgeMin`), sonst 'comparison'.
 */
export function feedbackKindForCount(matchingCount, judgeMin = FIRST_LOOK_COMPARISON_MIN) {
  const n = Number(matchingCount);
  if (n >= judgeMin) return 'comparison';
  return n >= EARLY_COMPARISON_MIN ? 'early_comparison' : 'first_look';
}

/** Hängt den festen Hinweis für den reinen Vergleich an (ohne Wertung, ohne Empfehlung). */
export function applyEarlyComparisonOutlook(text, language = 'de') {
  const outlook = EARLY_OUTLOOK[language === 'en' ? 'en' : 'de'].join('\n\n');
  const base = String(text || '').trim();
  return base ? `${base}\n\n${outlook}` : outlook;
}

/** Hängt den Ausblick an den Feedback-Text (nach der „Nächstes Mal“-Zeile). */
export function applyFirstLookOutlook(text, language = 'de') {
  const outlook = buildFirstLookOutlook(language);
  const base = String(text || '').trim();
  return base ? `${base}\n\n${outlook}` : outlook;
}

/** Erste Einordnung, solange weniger als FIRST_LOOK_COMPARISON_MIN gleiche Workouts vorliegen. */
export function isFirstLook(matchingCount, min = FIRST_LOOK_COMPARISON_MIN) {
  return Number(matchingCount) < min;
}
