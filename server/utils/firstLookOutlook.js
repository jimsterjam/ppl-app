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
