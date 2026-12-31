// Unbekannte Übungsbegriffe aus dem Plan-Import (Absprache Jimmy 31.12.): Der Client meldet nach dem Anlegen, welche Namen
// keinen Katalogtreffer hatten (und was der Nutzer stattdessen gewählt hat). Gespeichert wird NUR Name + Zähler, kein Konto,
// kein Zeitverlauf je Person, kein Plantext. Der Admin liest die Liste und nimmt häufige Begriffe gezielt in die
// Alias-Liste auf; nichts wird automatisch übernommen (Missbrauchsschutz).

export const TERM_LIMITS = Object.freeze({ maxTerm: 60, maxPerReport: 30, maxTargets: 5 });
const TARGET_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Klein, Steuerzeichen und < > raus, Leerzeichen vereinheitlicht, gekürzt. Leer = nicht brauchbar (kein Buchstabe). */
export function normalizeTerm(value) {
  if (typeof value !== 'string') return '';
  const cleaned = value
    // eslint-disable-next-line no-control-regex -- Steuerzeichen sind hier gerade der Zweck
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, TERM_LIMITS.maxTerm)
    .trim();
  return /\p{L}/u.test(cleaned) ? cleaned : '';
}

/** Meldung des Clients prüfen: nur Name + optional Katalog-ID aus einem festen Muster, höchstens 30, je Name einmal. */
export function sanitizeTermReports(body) {
  const list = Array.isArray(body?.terms) ? body.terms.slice(0, TERM_LIMITS.maxPerReport) : [];
  const seen = new Map();
  for (const item of list) {
    const term = normalizeTerm(item?.name);
    if (!term || seen.has(term)) continue;
    const targetId = typeof item?.targetId === 'string' && TARGET_ID.test(item.targetId) ? item.targetId : null;
    seen.set(term, { term, targetId });
  }
  return [...seen.values()];
}
